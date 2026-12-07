/**
 * 260928 가맹점 지도 — 가맹점 목록 데이터.
 *
 * 실제 운영: 시공후기처럼 ERP 업체 마스터(vendors, type=franchise) → `/api/franchise/list` 로 공개 필드만 받는다.
 * 응답이 없으면(개발 서버 등) 아래 SAMPLE 을 쓴다. SAMPLE 은 예시값이라 운영에 나가면 안 된다.
 *
 * 261002 공개 항목 정리 (한승우 과장 결정):
 *  - 연락처·주소·대표자는 싣지 않는다.
 *    · 가맹점 번호가 노출되면 고객이 본사를 거치지 않고 직접 연락 → 본사 DB 수집 구조와 어긋남
 *    · 자택·아파트로 사업자를 낸 가맹점이 많아 주소 공개가 부담
 *    · 가맹점 대표는 "대표"로 소개되기를 원하지 않음
 *  - 대신 사업자등록번호 · 담당 지역을 보여 주고 (프로필 사진은 261207 부터 안 보임),
 *    카드를 누르면 본사 양식의 "가맹점 인증서"를 띄운다 (상호·대표자·사업자등록번호). 인증기간은 관리가 어려워 넣지 않는다(261008).
 *
 * 261207 대리점 / 가맹점 구분 (탭 두 개):
 *  - 가맹점 = 상호가 「청암홈윈도우 N호점」, 대리점 = 개인사업자 상호를 그대로 씀. 이것이 가장 큰 차이.
 *  - ERP 업체 마스터에 구분 값이 생기기 전까지는 상호로 임시 판정한다(kindOf). ERP 값(kind)이 오면 그 값이 우선.
 */
export type StoreKind = "dealer" | "franchise";

/** 「청암홈윈도우 N호점」 꼴이면 가맹점 */
const FRANCHISE_NAME = /청암\s*홈\s*윈도우\s*\d+\s*호점/;

/** 대리점인지 가맹점인지 — ERP 구분 값이 있으면 그 값, 없으면 상호로 임시 판정 */
export function kindOf(f: { kind?: StoreKind; name: string }): StoreKind {
  return f.kind ?? (FRANCHISE_NAME.test(f.name) ? "franchise" : "dealer");
}

export interface Franchise {
  id: string;           // ERP 업체 문서 id (선택·키 용도)
  name: string;         // 상호 — ERP 업체 이름 그대로 (예: "청암홈윈도우 1호점")
  no?: number;          // 호점 번호 — 상호의 "N호점"에서 뽑음. 핀 숫자·정렬용 (없으면 핀에 •)
  kind?: StoreKind;     // ERP 구분 값 — 없으면 kindOf 가 상호로 임시 판정. 탭·인증서 그림이 갈림
  bizNo?: string;       // 사업자등록번호 (000-00-00000)
  region?: string;      // 카드에 보이는 지역 (주소의 시·도 + 시·군, 예: "경기 남양주")
  area?: string;        // 핀 위치용 지역명 (시·군 또는 광역시명 — franchise-map.json centers 키). 없으면 핀 없음
  rep?: string;         // 대표자 — 인증서에만, 두 번째 글자를 가려서 표시 (API 에서 가려 옴)
  lat?: number;         // 좌표가 있으면 area 대신 이것으로 핀을 찍는다
  lng?: number;
}

/** 개발 서버용 더미 — 가맹점(N호점) 9곳 + 대리점(개인 상호, 지어낸 이름) 8곳. 구분 값(kind) 없이 상호로 판정되는지 보려고 일부러 비워 둠 */
export const SAMPLE_FRANCHISES: Franchise[] = [
  { id: "sample-f1", name: "청암홈윈도우 1호점", no: 1, bizNo: "000-00-00001", region: "경기 남양주", area: "남양주시", rep: "김민수" },
  { id: "sample-f2", name: "청암홈윈도우 2호점", no: 2, bizNo: "000-00-00002", region: "경기 의왕", area: "의왕시", rep: "이영호" },
  { id: "sample-f3", name: "청암홈윈도우 3호점", no: 3, bizNo: "000-00-00003", region: "강원 춘천", area: "춘천시", rep: "박지훈" },
  { id: "sample-f4", name: "청암홈윈도우 4호점", no: 4, bizNo: "000-00-00004", region: "부산", area: "부산광역시", rep: "최성민" },
  { id: "sample-f5", name: "청암홈윈도우 5호점", no: 5, bizNo: "000-00-00005", region: "전북 완주", area: "완주군", rep: "정우진" },
  { id: "sample-f6", name: "청암홈윈도우 6호점", no: 6, bizNo: "000-00-00006", region: "경기 용인", area: "용인시", rep: "강동원" },
  { id: "sample-f7", name: "청암홈윈도우 7호점", no: 7, bizNo: "000-00-00007", region: "강원 동해", area: "동해시", rep: "조현우" },
  { id: "sample-f8", name: "청암홈윈도우 8호점", no: 8, bizNo: "000-00-00008", region: "대전", area: "대전광역시", rep: "윤재석" },
  { id: "sample-f9", name: "청암홈윈도우 9호점", no: 9, bizNo: "000-00-00009", region: "충북 증평", area: "증평군", rep: "장민호" },
  { id: "sample-d1", name: "한빛창호", bizNo: "000-00-00101", region: "경기 의정부", area: "의정부시", rep: "임태경" },
  { id: "sample-d2", name: "새솔샤시", bizNo: "000-00-00102", region: "경기 수원", area: "수원시", rep: "한상철" },
  { id: "sample-d3", name: "다온창호", bizNo: "000-00-00103", region: "인천", area: "인천광역시", rep: "오세훈" },
  { id: "sample-d4", name: "가온윈도우", bizNo: "000-00-00104", region: "충북 청주", area: "청주시", rep: "서준영" },
  { id: "sample-d5", name: "늘봄하우징", bizNo: "000-00-00105", region: "대전", area: "대전광역시", rep: "신동욱" },
  { id: "sample-d6", name: "푸른창호", bizNo: "000-00-00106", region: "대구", area: "대구광역시", rep: "권혁진" },
  { id: "sample-d7", name: "해솔샤시", bizNo: "000-00-00107", region: "경남 창원", area: "창원시", rep: "문지호" },
  { id: "sample-d8", name: "미래창호", bizNo: "000-00-00108", region: "부산", area: "부산광역시", rep: "배성훈" },
];

/** 대표자명 두 번째 글자 가리기 — 홍길동 → 홍○동, 김수 → 김○ (261008 한승우 과장 지시) */
export function maskName(name?: string): string {
  if (!name) return "";
  const ch = [...name.trim()];
  if (ch.length < 2) return name.trim();
  ch[1] = "○";
  return ch.join("");
}
