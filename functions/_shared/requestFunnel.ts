import type { LeadSheetRow } from './leadSheet';

export const REQUEST_BODY_LIMIT = 32 * 1024;

export class RequestInputError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 400, code = 'INVALID_PAYLOAD') {
    super(message);
    this.name = 'RequestInputError';
    this.status = status;
    this.code = code;
  }
}

type JsonRecord = Record<string, unknown>;

const FLOW_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PHONE_RE = /^01\d{8,9}$/;

function record(value: unknown): JsonRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new RequestInputError('요청 형식이 올바르지 않습니다.');
  }
  return value as JsonRecord;
}

function text(value: unknown, field: string, max: number, required = false): string {
  if (value == null || value === '') {
    if (required) throw new RequestInputError(`${field} 값이 필요합니다.`);
    return '';
  }
  if (typeof value !== 'string') throw new RequestInputError(`${field} 형식이 올바르지 않습니다.`);
  const normalized = value.trim();
  if (required && !normalized) throw new RequestInputError(`${field} 값이 필요합니다.`);
  if (normalized.length > max) throw new RequestInputError(`${field} 값이 너무 깁니다.`);
  return normalized;
}

function nullableInt(value: unknown, field: string, min: number, max: number): number | null {
  if (value == null || value === '') return null;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new RequestInputError(`${field} 형식이 올바르지 않습니다.`);
  }
  return value;
}

function phoneDigits(value: unknown): string {
  const normalized = text(value, '연락처', 20, true).replace(/\D/g, '');
  if (!PHONE_RE.test(normalized)) throw new RequestInputError('연락처 형식이 올바르지 않습니다.', 400, 'INVALID_TEL');
  return normalized;
}

function flowId(value: unknown): string {
  const normalized = text(value, 'flowId', 64, true);
  if (!FLOW_ID_RE.test(normalized)) throw new RequestInputError('flowId 형식이 올바르지 않습니다.');
  return normalized;
}

function submittedAt(value: unknown): string {
  const normalized = text(value, '접수시각', 40, true);
  if (!/^\d{4}-\d{2}-\d{2}T/.test(normalized) || Number.isNaN(Date.parse(normalized))) {
    throw new RequestInputError('접수시각 형식이 올바르지 않습니다.');
  }
  return normalized;
}

/** 상담 방법. 모르는 값은 버리고 빈칸으로 둔다 — 접수 자체를 막지 않는다. */
export const CONSULT_TYPES = ['방문상담', '일반상담'] as const;
function consultType(value: unknown): string {
  return typeof value === 'string' && (CONSULT_TYPES as readonly string[]).includes(value) ? value : '';
}

const UTM_LIMITS: Record<string, number> = {
  inflowMedia: 100,
  inflowChannelText: 100,
  utm_source: 200,
  utm_medium: 200,
  utm_campaign: 200,
  utm_content: 200,
  utm_term: 200,
  visit_id: 200,
  landing_path: 500,
  referrer: 500,
};

function normalizeUtm(value: unknown): Record<string, string> {
  if (value == null) return {};
  const input = record(value);
  const output: Record<string, string> = {};
  for (const [key, limit] of Object.entries(UTM_LIMITS)) {
    const normalized = text(input[key], key, limit);
    if (normalized) output[key] = normalized;
  }
  return output;
}

/** 개발/테스트용 우회 번호+인증번호. 실제 문자 없이도 접수 흐름을 끝까지(운영 ERP까지)
 *  확인할 수 있게 한다 — 프론트(app.js)는 손대지 않고 send.ts/verify.ts 에서만 가로챈다.
 *  이 상수는 클라이언트 번들에 안 들어가는 서버 전용 코드에만 있어 소스를 봐도 알 수 없다.
 *  값 자체를 비밀로 지키기보다 "010-9999-9999로 들어온 접수는 테스트"로 걸러 쓰는 걸 권한다. */
export const DEV_BYPASS_PHONE = '01099999999';
/** 견적 퍼널(public/request, 6자리)용 우회 코드. */
export const DEV_BYPASS_CODE = '999999';
/** 메인 접수 본인확인(src/lib/phoneVerify.ts, 2자리)용 우회 코드 — 같은 번호에 둘 다 허용. */
export const DEV_BYPASS_CODE_SHORT = '99';
/** verify 통과 시 내려주는 토큰 — normalizeLead() 의 최소 길이(16자) 조건을 만족해야 최종 접수도 통과한다. */
export const DEV_BYPASS_TOKEN_PREFIX = 'DEV-BYPASS-TOKEN-';

export interface SmsSendPayload {
  tel: string;
  flowId: string;
  /** 260921 — 메인 접수·가맹모집(src/lib/phoneVerify.ts)만 보냄. 안 보내면(견적 퍼널) ERP가 기존대로 6자리. */
  codeLength?: 2 | 6;
}

export interface SmsVerifyPayload extends SmsSendPayload {
  code: string;
}

function codeLength(value: unknown): 2 | 6 | undefined {
  if (value == null) return undefined;
  if (value !== 2 && value !== 6) throw new RequestInputError('codeLength 형식이 올바르지 않습니다.');
  return value;
}

export function normalizeSmsSend(input: unknown): SmsSendPayload {
  const body = record(input);
  const length = codeLength(body.codeLength);
  return {
    tel: phoneDigits(body.tel ?? body.phone),
    flowId: flowId(body.flowId),
    ...(length ? { codeLength: length } : {}),
  };
}

export function normalizeSmsVerify(input: unknown): SmsVerifyPayload {
  const body = record(input);
  const base = normalizeSmsSend(body);
  // 홈페이지 상담 폼은 2자리(codeLength: 2), 견적 퍼널은 6자리 — 둘 다 여기서 받는다.
  const code = text(body.code, '인증번호', 6, true);
  if (!/^\d{2}$|^\d{6}$/.test(code)) {
    throw new RequestInputError('인증번호 형식이 올바르지 않습니다.', 400, 'CODE_MISMATCH');
  }
  return { ...base, code };
}

/**
 * ERP 에 저장되는 inflowChannel.label 이자, 유입고객 추적 시트 D열(유입채널)에 찍히는 값이다.
 * 두 곳이 갈라지면 시트에서 랜딩퍼널 접수를 걸러낼 수 없으므로 한 상수에서 가져다 쓴다.
 */
export const REQUEST_FUNNEL_CHANNEL_LABEL = '홈페이지 견적 퍼널';
/**
 * 261204 B안(/request-b/) 접수는 시트 D열만 이 값으로 찍는다(사용자 요청).
 * B안 화면은 헤드라인 칸에 'B안'·'B안-D' 를 보내고 A안(/request/)은 'A'·'C' 같은 값만 보내므로 그걸로 가른다.
 * ERP inflowChannel.label 은 통계 묶음(inbound-intake-group)이 정확한 이름으로 맞추므로 그대로 둔다.
 */
export const REQUEST_FUNNEL_B_SHEET_LABEL = '홈페이지 견적 퍼널 B';
/**
 * 261216 그린리모델링·BRP 전용 랜딩(/green/) 접수는 시트 D열을 이 값으로 찍는다(사용자 요청).
 * 그 화면은 헤드라인 칸을 '그린 · BRP 대상 · 2011년 이전' 처럼 '그린'으로 시작하게 보낸다.
 */
export const REQUEST_FUNNEL_GREEN_SHEET_LABEL = '랜딩퍼널-G';

function sheetEntryForm(body: Record<string, unknown>): string {
  const headline = typeof body['헤드라인'] === 'string' ? body['헤드라인'].trim() : '';
  if (headline.startsWith('그린')) return REQUEST_FUNNEL_GREEN_SHEET_LABEL;
  return headline.startsWith('B안') ? REQUEST_FUNNEL_B_SHEET_LABEL : REQUEST_FUNNEL_CHANNEL_LABEL;
}

export interface ErpLeadPayload {
  phone: string;
  intakeRequestId: string;
  phoneVerificationToken?: string;
  consultFieldText?: string;
  consultType?: string;
  address: string;
  inflowChannel: { type: 'auto'; code: 'WEB_FORM'; label: '홈페이지 견적 퍼널' };
  consultField: 'WINDOW_REPLACE';
  utm: Record<string, string>;
  requestFunnelSnap?: {
    residenceType: string;
    path: string;
    region: string;
    legalDong?: string;
    complexName?: string;
    completionYear?: number;
    buildingAge?: number;
    householdCount?: number;
    buildingCount?: number;
    maxFloor?: number;
    corridorType?: string;
    heatingType?: string;
    builder?: string;
    windowGeneration?: string;
    windowTypeEstimate?: string;
    insulationEstimate?: string;
    areaPyeong?: string;
    replacementScope?: string;
    replacementTiming?: string;
    /** 상담 방법 '방문상담' | '일반상담' — ERP 는 string(100) 으로 받는다 (cahwindow-Quote#6471). */
    consultType?: string;
    headlineVariant?: string;
    consentMethod: string;
    consentVersion: string;
    submittedAt: string;
  };
}

/**
 * @param opts.allowNoToken 261123 — 문자 발송 장애 중(smsOutage.isSmsDown)일 때만 true.
 *   그때는 인증토큰 없이 받고, ERP 가 requestFunnelSnap 에 토큰을 요구하므로 퍼널 답변을 consultFieldText 글로 보낸다.
 */
export function normalizeLead(input: unknown, opts: { allowNoToken?: boolean } = {}): ErpLeadPayload {
  const body = record(input);
  const region = text(body['상담권역'], '상담권역', 100, true);
  const legalDong = text(body['법정동'], '법정동', 100);
  const residenceType = text(body['거주형태'], '거주형태', 20, true);
  const path = text(body['경로'], '경로', 20, true);
  if (!['apt', 'house', 'none'].includes(path)) {
    throw new RequestInputError('경로 형식이 올바르지 않습니다.');
  }
  const complexName = text(body['단지명'], '단지명', 150, path === 'apt');
  const token = text(body['인증토큰'], '인증토큰', 4096, !opts.allowNoToken);
  if (token && token.length < 16) throw new RequestInputError('인증토큰 형식이 올바르지 않습니다.');
  // 261204 마스터키(테스트 번호 + 우회 인증번호)가 받은 DEV-BYPASS 토큰은 ERP 서명이 아니라
  //   requestFunnelSnap 과 함께 보내면 ERP 가 401 로 막는다. 메인 홈페이지 폼처럼 토큰·snap 없이
  //   답변을 글로 보내 접수가 끝까지(ERP·시트) 가게 한다. 이 번호일 때만.
  const masterKey = token.startsWith(DEV_BYPASS_TOKEN_PREFIX) && phoneDigits(body['연락처']) === DEV_BYPASS_PHONE;

  const snapshot: NonNullable<ErpLeadPayload['requestFunnelSnap']> = {
    residenceType,
    path,
    region,
    consentMethod: text(body['동의방식'], '동의방식', 100, true),
    consentVersion: text(body['동의문구버전'], '동의문구버전', 30, true),
    submittedAt: submittedAt(body['접수시각']),
  };

  const optionalStrings = {
    legalDong,
    complexName,
    corridorType: text(body['복도유형'], '복도유형', 50),
    heatingType: text(body['난방방식'], '난방방식', 50),
    builder: text(body['시공사'], '시공사', 100),
    windowGeneration: text(body['창호세대'], '창호세대', 50),
    windowTypeEstimate: text(body['창호종류'], '창호종류', 100),
    insulationEstimate: text(body['단열성능'], '단열성능', 100),
    areaPyeong: text(body['평형'], '평형', 50),
    replacementScope: text(body['교체범위'], '교체범위', 100),
    replacementTiming: text(body['교체시기'], '교체시기', 50),
    headlineVariant: text(body['헤드라인'], '헤드라인', 100),
  };
  for (const [key, value] of Object.entries(optionalStrings)) {
    if (value) snapshot[key as keyof typeof optionalStrings] = value;
  }

  const optionalNumbers = {
    completionYear: nullableInt(body['준공연도'], '준공연도', 1900, 2100),
    buildingAge: nullableInt(body['연차'], '연차', 0, 300),
    householdCount: nullableInt(body['세대수'], '세대수', 0, 1_000_000),
    buildingCount: nullableInt(body['동수'], '동수', 0, 10_000),
    maxFloor: nullableInt(body['최고층'], '최고층', 0, 500),
  };
  for (const [key, value] of Object.entries(optionalNumbers)) {
    if (value !== null) snapshot[key as keyof typeof optionalNumbers] = value;
  }

  const consult = consultType(body['상담방식']);
  if (consult) snapshot.consultType = consult;

  const address = [region, legalDong, complexName].filter(Boolean).join(' ').slice(0, 300);
  const base = {
    phone: phoneDigits(body['연락처']),
    intakeRequestId: flowId(body.flowId),
    address,
    inflowChannel: { type: 'auto', code: 'WEB_FORM', label: REQUEST_FUNNEL_CHANNEL_LABEL },
    consultField: 'WINDOW_REPLACE',
    utm: normalizeUtm(body.utm),
  } as const;
  if (token && !masterKey) return { ...base, phoneVerificationToken: token, requestFunnelSnap: snapshot };

  // 문자 장애 중 인증 없이 받은 접수 — 퍼널 답변을 사람이 읽을 글로 남긴다.
  const LABELS: Record<string, string> = {
    residenceType: '거주형태', region: '상담권역', legalDong: '법정동', complexName: '단지명',
    completionYear: '준공연도', buildingAge: '연차', householdCount: '세대수', buildingCount: '동수',
    maxFloor: '최고층', corridorType: '복도유형', heatingType: '난방방식', builder: '시공사',
    windowGeneration: '창호세대', windowTypeEstimate: '창호종류', insulationEstimate: '단열성능',
    areaPyeong: '평형', replacementScope: '교체범위', replacementTiming: '교체시기', consultType: '상담방식',
    headlineVariant: '헤드라인',
  };
  const heading = masterKey
    ? '[견적 퍼널 · 테스트 번호(마스터키) 접수]'
    : '[견적 퍼널 · 문자 발송 장애로 인증 없이 접수]';
  const lines = Object.entries(LABELS)
    .filter(([k]) => snapshot[k as keyof typeof snapshot] !== undefined && snapshot[k as keyof typeof snapshot] !== '')
    .map(([k, label]) => `${label}: ${snapshot[k as keyof typeof snapshot]}`);
  return {
    ...base,
    ...(snapshot.consultType ? { consultType: snapshot.consultType } : {}),
    consultFieldText: `${heading}\n${lines.join('\n')}`.slice(0, 2000),
  };
}

/**
 * ERP 저장값 기준으로 전화번호를 대시 표준포맷으로 맞춘다.
 * ERP 는 toStandardPhone() 으로 하이픈을 붙여 저장하므로, 시트 B열도 같은 표기로 넣어야
 * 부사장님이 ERP 목록과 시트를 번호로 대조하실 때 어긋나지 않는다.
 */
function toDashedPhone(digits: string): string {
  if (digits.length === 11) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  return digits;
}

/**
 * 유입고객 추적 시트에 넣을 한 행을 이번 요청의 원본 body 에서 만든다.
 *
 * ERP 에 저장된 문서를 되읽지 않고 원본 body 를 쓰는 이유가 있다. 재접수 고객은 ERP 가 기존
 * 고객 문서에 병합하는데, 그때 utm 필드는 갱신되지 않아 과거 최초 유입의 값이 그대로 남는다.
 * 저장값을 되읽으면 이번 광고가 아니라 예전 유입이 시트에 찍힌다.
 *
 * 값이 없는 항목도 키를 생략하지 않고 빈 문자열로 채운다(부사장님 요청 2026-08-22).
 */
export function buildLeadSheetRow(input: unknown): LeadSheetRow {
  const body = record(input);
  const utm = normalizeUtm(body.utm);
  const pick = (key: string) => utm[key] ?? '';

  return {
    phone: toDashedPhone(phoneDigits(body['연락처'])),
    channel_media: pick('inflowMedia'), // C열 — 랜딩퍼널은 대부분 공란이며 의도된 결과다.
    entry_form: sheetEntryForm(body), // D열 — B안은 '홈페이지 견적 퍼널 B'
    utm_source: pick('utm_source'),
    utm_medium: pick('utm_medium'),
    utm_campaign: pick('utm_campaign'),
    utm_content: pick('utm_content'),
    utm_term: pick('utm_term'),
    visit_id: pick('visit_id'),
    landing_path: pick('landing_path'),
    referrer: pick('referrer'),
    region: '', // 시트 열 구성을 기존 홈페이지와 동일하게 유지하기 위한 자리다.
    consult_field: '',
    consult_type: consultType(body['상담방식']),
    timestamp: submittedAt(body['접수시각']),
  };
}

export async function readLimitedJson(request: Request, maxBytes = REQUEST_BODY_LIMIT): Promise<unknown> {
  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > maxBytes) throw new RequestInputError('요청 데이터가 너무 큽니다.', 413, 'PAYLOAD_TOO_LARGE');
  if (!request.body) throw new RequestInputError('JSON 요청 본문이 필요합니다.');

  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let source = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new RequestInputError('요청 데이터가 너무 큽니다.', 413, 'PAYLOAD_TOO_LARGE');
    }
    source += decoder.decode(value, { stream: true });
  }
  source += decoder.decode();
  try {
    return JSON.parse(source);
  } catch {
    throw new RequestInputError('JSON 형식 오류', 400, 'INVALID_JSON');
  }
}

export function erpEndpoint(base: string, path: string): string {
  const url = new URL(path, `${base.replace(/\/$/, '')}/`);
  if (url.protocol !== 'https:' && url.hostname !== 'localhost') {
    throw new Error('ERP_API_BASE는 HTTPS 주소여야 합니다.');
  }
  return url.toString();
}

export async function forwardErp(
  fetcher: typeof fetch,
  target: string,
  apiKey: string,
  payload: unknown,
  clientIp?: string,
): Promise<Response> {
  const headers = new Headers({
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
  });
  if (clientIp) headers.set('X-Request-Client-IP', clientIp.slice(0, 80));
  return fetcher(target, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
}
