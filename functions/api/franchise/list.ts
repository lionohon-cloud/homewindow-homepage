/**
 * GET /api/franchise/list — 홈페이지 가맹점 지도·목록·인증서용 공개 조회 (261008).
 *
 * 데이터 출처: ERP 업체 마스터(Firestore `vendors`, 화면 /admin/vendors). 시공후기(api/review/list.ts)와
 *   같은 방식으로 ERP Firestore 를 직접 읽는다.
 *   가져오는 업체 = 종류(type)가 'franchise'(가맹점) 또는 'contractDistributor'(계약대리점)인 업체 전부
 *   — 업체 마스터의 「가맹점」·「계약대리점」 탭에 보이는 목록과 같다 (261008 · 261210 한승우 과장 결정). 그중 계약상태가 「계약완료」(contractStatus === 'active')이고 활성인 업체만 내보낸다
 *   — 전자계약 서명이 끝나지 않은 지점(계약대기)은 숨김 (261029 한승우 과장 결정). 서명이 끝나면 업체 마스터에서
 *   계약상태를 「계약완료」로 바꿔야 홈페이지에 나온다.
 *   'franchise' 종류는 ERP PR(가맹점 종류 + 탭) 반영 후 생긴다 — 그 전에는 0건 → 화면은 블록을 숨긴다.
 *   - 읽기 권한: vendors 는 익명이 아닌 로그인 사용자만 읽을 수 있다 →
 *     SYSTEM_AUTH_EMAIL / SYSTEM_AUTH_PASSWORD 가 설정돼 있어야 한다(없으면 익명 → 권한 오류 → 500).
 *
 * 대리점·가맹점 구분(kind) — 홈페이지 목록이 탭 두 개로 갈린다 (261123 · 261207 · 261210):
 *   ERP 업체 종류 그대로 — type 'franchise' = 가맹점, type 'contractDistributor'(계약대리점) = 홈페이지 「대리점」.
 *   예외: 계약대리점이어도 상호가 아직 「청암홈윈도우 N호점」이면 가맹점으로 둔다 (261210 한승우 과장 —
 *    9호점은 계약대리점으로 바뀌는 중이라 서류 처리가 남음). ERP 에서 상호를 대리점 상호로 바꾸면 저절로 대리점으로 옮겨진다.
 *   화면 쪽 src/app/data/franchises.ts kindOf 의 상호 판정은 kind 가 없는 예시 데이터에만 쓰인다.
 *   호점 번호(no)는 가맹점에서만 뽑는다(번호 없으면 핀에 •). 정렬: 가맹점은 번호순, 대리점은 이름순.
 * 응답은 화이트리스트로만 만든다: name · no · kind · rep(두 번째 글자 가림) · bizNo · region · area.
 *   프로필 사진 주소(photo)는 261207 부터 내보내지 않는다(화면에서 안 씀).
 *   상세 주소(동·호수)·연락처·계좌·이메일·메모 등은 내보내지 않는다.
 *   주소는 시·도 + 시·군까지만 잘라서 region/area 로 바꾼 뒤 버린다.
 * 5분 캐시.
 */
import { jsonResponse, errorResponse, corsHeaders } from '../../_shared/cors';
import { getRestSession, restQueryByField, decodeFields } from '../../_shared/firestoreRest';
import type { FirebaseEnv } from '../../_shared/firebaseEnv';

interface PublicFranchise {
  id: string;
  name: string;
  no?: number;
  kind: 'dealer' | 'franchise';
  rep?: string;
  bizNo?: string;
  region?: string;
  area?: string;
}

/** 가맹점 상호 「청암홈윈도우 N호점」 — 계약대리점으로 바뀌는 중인 업체도 상호가 바뀌기 전까지는 가맹점으로 둔다 */
const FRANCHISE_NAME = /청암\s*홈\s*윈도우\s*\d+\s*호점/;

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

/** 대표자명 두 번째 글자 가리기 (홍길동 → 홍○동) — 실명 전체가 공개 응답에 실리지 않게 */
const maskName = (v?: string) => {
  if (!v) return undefined;
  const ch = [...v];
  if (ch.length >= 2) ch[1] = '○';
  return ch.join('');
};

/** 사업자등록번호 표시 형식 맞추기 — ERP 에 하이픈 없이(7802002548) 저장된 것도 780-20-02548 로.
 *  숫자가 10자리가 아니면 손대지 않는다. ERP 데이터는 그대로 둔다(261012 한승우 과장 결정). */
const formatBizNo = (v?: string) => {
  if (!v) return undefined;
  const d = v.replace(/\D/g, '');
  return d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 5)}-${d.slice(5)}` : v;
};

const SIDO_SHORT: [RegExp, string][] = [
  [/^서울/, '서울'], [/^부산/, '부산'], [/^대구/, '대구'], [/^인천/, '인천'], [/^광주/, '광주'],
  [/^대전/, '대전'], [/^울산/, '울산'], [/^세종/, '세종'], [/^경기/, '경기'], [/^강원/, '강원'],
  [/^충청북|^충북/, '충북'], [/^충청남|^충남/, '충남'], [/^전라북|^전북/, '전북'], [/^전라남|^전남/, '전남'],
  [/^경상북|^경북/, '경북'], [/^경상남|^경남/, '경남'], [/^제주/, '제주'],
];
/** 광역·특별시 → 지도 데이터(franchise-map.json centers)의 정식 이름 */
const METRO_FULL: Record<string, string> = {
  서울: '서울특별시', 부산: '부산광역시', 대구: '대구광역시', 인천: '인천광역시',
  광주: '광주광역시', 대전: '대전광역시', 울산: '울산광역시', 세종: '세종특별자치시',
};

/**
 * 주소에서 시·도 + 시·군만 뽑는다. 나머지(구·동·번지·호수)는 버린다.
 *   "경기도 양주시 옥정동로 …"   → { region: "경기 양주", area: "양주시" }
 *   "경기도 수원시 권선구 …"     → { region: "경기 수원", area: "수원시" }
 *   "부산광역시 사상구 학장동 …" → { region: "부산", area: "부산광역시" }
 */
export function areaFromAddress(address?: string): { region: string; area: string } | null {
  if (!address) return null;
  const toks = address.trim().split(/\s+/);
  const sido = SIDO_SHORT.find(([re]) => re.test(toks[0] ?? ''))?.[1];
  if (!sido) return null;
  if (METRO_FULL[sido]) return { region: sido, area: METRO_FULL[sido] };
  // "수원시권선구" 처럼 붙어 있어도 시·군까지만
  const m = (toks[1] ?? '').match(/^(.+?[시군])/);
  if (!m) return null;
  const sigun = m[1];
  return { region: `${sido} ${sigun.replace(/[시군]$/, '')}`, area: sigun };
}

export const onRequestOptions: PagesFunction<FirebaseEnv> = async () =>
  new Response(null, { status: 204, headers: corsHeaders });

export const onRequestGet: PagesFunction<FirebaseEnv> = async ({ env }) => {
  let session;
  try {
    session = await getRestSession(env);
  } catch (e) {
    console.error('[franchise/list] signIn 실패:', e);
    return errorResponse('서버 설정 오류', 500);
  }

  let docs;
  try {
    const [fr, dl] = await Promise.all([
      restQueryByField(session, 'vendors', 'type', 'franchise', 200),
      restQueryByField(session, 'vendors', 'type', 'contractDistributor', 200),
    ]);
    docs = [...fr, ...dl];
  } catch (e) {
    console.error('[franchise/list] vendors 조회 실패:', e);
    return errorResponse('대리점·가맹점 목록을 불러오지 못했습니다', 500);
  }

  const items: PublicFranchise[] = docs
    .map((d) => {
      const f = decodeFields(d.fields) as Record<string, unknown>;
      // 비활성·계약종료 업체는 숨긴다
      // 계약완료(active)만 — 계약대기(pending)·계약취소(canceled)·비활성은 숨긴다
      if (f.active === false || f.contractStatus !== 'active') return null;
      const name = str(f.name);
      if (!name) return null;
      // 사업자등록번호가 아직 없는 업체(계약 진행 중 등)는 홈페이지에 내보내지 않는다 (261013 한승우 과장 결정)
      const bizNo = formatBizNo(str(f.businessNumber));
      if (!bizNo) return null;
      const loc = areaFromAddress(str(f.address));
      const kind: PublicFranchise['kind'] =
        f.type === 'franchise' || FRANCHISE_NAME.test(name) ? 'franchise' : 'dealer';
      const noMatch = kind === 'franchise' ? name.match(/(\d+)\s*호점/) : null;
      const item: PublicFranchise = {
        id: d.name.split('/').pop()!,
        name,
        no: noMatch ? Number(noMatch[1]) : undefined,
        kind,
        rep: maskName(str(f.ceoName)),
        bizNo,
        region: loc?.region ?? str(f.region),
        area: loc?.area,
      };
      return item;
    })
    .filter((x): x is PublicFranchise => !!x)
    // 가맹점(호점 번호순) → 대리점(이름순)
    .sort(
      (a, b) =>
        (a.kind === b.kind ? 0 : a.kind === 'franchise' ? -1 : 1) ||
        (a.no ?? 1e9) - (b.no ?? 1e9) ||
        a.name.localeCompare(b.name, 'ko'),
    );

  return jsonResponse({ items }, { headers: { 'Cache-Control': 'public, max-age=300' } });
};
