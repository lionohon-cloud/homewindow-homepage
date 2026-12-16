/* ============================================================
   청암홈윈도우 그린리모델링·BRP 전용 랜딩(/green/) 스크립트
   261216 B안(public/request-b/app.js)에서 추적·문자 인증·접수 부분만 가져왔습니다.
   ============================================================ */

/* ── 설정 ── */
const REDIRECT_URL = 'https://homewindow.kr/';  // 접수 후 최종 이동 주소
const REDIRECT_SEC = 3;                          // 땡큐페이지 대기 초. 0이면 즉시 이동
const LEAD_API = '/api/request/lead';             // same-origin Pages Function
const SMS_API  = '/api/request';                  // same-origin Pages Functions
const NOW = 2026;
const TEL = '1661-4830';   /* 대표번호 — 표기는 각 페이지 마크업에 직접 들어 있습니다 */

const FLOW_ID_KEY = 'cah_request_flow_id';
const ATTRIBUTION_KEY = 'cah_request_attribution';
const ATTRIBUTION_FIELDS = [
  'inflowMedia','inflowChannelText','utm_source','utm_medium','utm_campaign',
  'utm_content','utm_term','visit_id'
];

function createFlowId(){
  if(window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  window.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, b=>b.toString(16).padStart(2,'0')).join('');
  return hex.slice(0,8)+'-'+hex.slice(8,12)+'-'+hex.slice(12,16)+'-'+hex.slice(16,20)+'-'+hex.slice(20);
}

function readSessionJson(key){
  try{ return JSON.parse(sessionStorage.getItem(key) || 'null'); }catch(e){ return null; }
}

function getFlowId(){
  let value = '';
  try{ value = sessionStorage.getItem(FLOW_ID_KEY) || ''; }catch(e){}
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)){
    value = createFlowId();
    try{ sessionStorage.setItem(FLOW_ID_KEY, value); }catch(e){}
  }
  return value;
}

const HOME_UTM_KEYS = ['utm_source','utm_medium','utm_campaign','utm_content','utm_term'];

function readCookie(name){
  const m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
  if(!m) return '';
  try{ return decodeURIComponent(m[1]); }catch(e){ return m[1]; }
}

/* 홈페이지(React, src/lib/utm.ts)가 저장해 둔 유입값을 "한 묶음"으로 읽는다.
   - 같은 탭에서 넘어왔으면 sessionStorage 에 이번 방문 값이 있다 → 5개 모두 sessionStorage 에서만 읽는다.
     (빈 값이어도 쿠키로 채우지 않는다. 쿠키에는 예전 방문 값이 남아 있을 수 있다)
   - sessionStorage 가 비었을 때만(새 탭 등) 쿠키에서 읽는다. */
function readHomeAttribution(){
  const out = {};
  let fromSession = false;
  try{ fromSession = !!sessionStorage.getItem('hw_utm_source'); }catch(e){}

  HOME_UTM_KEYS.forEach(key=>{
    let v = '';
    if(fromSession){
      try{ v = sessionStorage.getItem('hw_' + key) || ''; }catch(e){}
    }else{
      v = readCookie('hw_' + key);
    }
    v = v.trim();
    if(v) out[key] = v.slice(0,200);
  });

  try{
    const visit = (sessionStorage.getItem('hw_visit_id') || '').trim();
    if(visit) out.visit_id = visit.slice(0,200);
  }catch(e){}
  return out;
}

function getAttribution(currentFlowId){
  let saved = readSessionJson(ATTRIBUTION_KEY);
  if(!saved || typeof saved !== 'object'){
    const search = new URLSearchParams(location.search);
    saved = {};
    ATTRIBUTION_FIELDS.forEach(key=>{
      const value = (search.get(key) || '').trim();
      if(value) saved[key] = value.slice(0,200);
    });

    /* 주소에 utm 이 없으면(홈페이지 안의 링크로 넘어온 경우) 홈페이지 값을 묶음째 이어받는다 */
    const home = readHomeAttribution();
    if(!saved.utm_source){
      HOME_UTM_KEYS.forEach(key=>{ if(home[key]) saved[key] = home[key]; });
    }
    if(!saved.visit_id && home.visit_id) saved.visit_id = home.visit_id;

    saved.landing_path = (location.pathname + location.search).slice(0,500);
    saved.referrer = (document.referrer || '').slice(0,500);
  }
  if(!saved.visit_id) saved.visit_id = currentFlowId;
  try{ sessionStorage.setItem(ATTRIBUTION_KEY, JSON.stringify(saved)); }catch(e){}
  return saved;
}

const FLOW_ID = getFlowId();
const ATTRIBUTION = getAttribution(FLOW_ID);

/* 기존 사이트의 GA4·Clarity 프로젝트로 각 정적 단계의 이벤트를 전송합니다. */
function initAnalytics(){
  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function(){ window.dataLayer.push(arguments); };
  window.gtag('js', new Date());
  window.gtag('config', 'G-KS2RBMP7L0', {send_page_view:true});
  if(!document.querySelector('script[data-request-ga]')){
    const ga = document.createElement('script');
    ga.async = true; ga.dataset.requestGa = 'true';
    ga.src = 'https://www.googletagmanager.com/gtag/js?id=G-KS2RBMP7L0';
    document.head.appendChild(ga);
  }

  if(!window.clarity){
    const queue = function(){ queue.q.push(arguments); };
    queue.q = []; window.clarity = queue;
  }
  if(!document.querySelector('script[data-request-clarity]')){
    const clarity = document.createElement('script');
    clarity.async = true; clarity.dataset.requestClarity = 'true';
    clarity.src = 'https://www.clarity.ms/tag/w8vyyzdyut';
    document.head.appendChild(clarity);
  }
}
initAnalytics();

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const qs = k => new URLSearchParams(location.search).get(k) || '';

/* ── 로컬 테스트 ──
   localhost·사설 IP 로 띄웠을 때만 문자 인증과 접수를 흉내 냅니다.
   로컬 개발 서버(vite)에는 Pages Functions 가 없어 인증번호를 받을 수 없기 때문입니다.
   인증번호는 화면 위쪽 검은 띠에 보여주고, 접수 본문은 콘솔에만 찍고 서버로 보내지 않습니다.
   운영 도메인(homewindow.kr)과 Pages 미리보기 도메인에서는 켜지지 않습니다. */
const LOCAL_TEST = /^(localhost|127\.0\.0\.1|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/
  .test(location.hostname);
if(LOCAL_TEST){
  const realFetch = window.fetch.bind(window);
  let testCode = '';
  const reply = obj => new Response(JSON.stringify(obj), {status:200, headers:{'Content-Type':'application/json'}});
  const banner = html => {
    let el = document.getElementById('local-test-banner');
    if(!el){
      el = document.createElement('div');
      el.id = 'local-test-banner';
      el.style.cssText = 'position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:9999;'
        + 'padding:8px 14px;border-radius:999px;background:#111827;color:#fff;white-space:nowrap;'
        + 'font:600 13px/1.4 "Pretendard Variable",Pretendard,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.25)';
      document.body.appendChild(el);
    }
    el.innerHTML = html;
  };
  window.fetch = async (input, init) => {
    const url = String(input && input.url || input);
    const body = () => { try{ return JSON.parse(init && init.body || '{}'); }catch(e){ return {}; } };
    if(url.includes('/api/request/sms/send')){
      testCode = String(Math.floor(Math.random()*90 + 10));
      banner('로컬 테스트 · 인증번호 <b style="letter-spacing:.12em">' + testCode + '</b>');
      return reply({ok:true});
    }
    if(url.includes('/api/request/sms/verify')){
      const master = String(body().tel).replace(/\D/g,'') === '01099999999' && body().code === '99';
      if(body().code !== testCode && !master) return reply({ok:false, code:'CODE_MISMATCH'});
      banner('로컬 테스트 · 인증 완료');
      return reply({ok:true, token:'local-test-token-' + Date.now()});
    }
    if(url.includes('/api/request/lead')){
      console.log('[로컬 테스트] 접수 본문 — 서버로 보내지 않음', body());
      banner('로컬 테스트 · 접수는 서버로 보내지 않았습니다');
      return reply({ok:true, docId:'LOCAL-TEST', receiptNo:'TEST-' + String(Date.now()).slice(-6)});
    }
    return realFetch(input, init);
  };
}

/* ── 단지 정보를 주소에 실어 나르기 ──
   페이지가 나뉘어도 서버 없이 값이 넘어갑니다.
   순서: 단지명, 상담권역, 법정동, 준공연도, 세대수, 동수, 최고층, 복도유형, 난방방식, 단지분류, 시공사 */
function packDanji(arr){
  return btoa(unescape(encodeURIComponent(JSON.stringify(arr))))
    .replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
function unpackDanji(str){
  try{
    const b = str.replace(/-/g,'+').replace(/_/g,'/');
    return JSON.parse(decodeURIComponent(escape(atob(b))));
  }catch(e){ return null; }
}

/* 261204 페이지 이동 빠르게 ①: 서버(Pages)는 'search.html' 을 'search' 로 308 돌려보내 한 번 더 왕복한다.
   서버에서는 처음부터 .html 없는 주소로 갑니다. 로컬 개발 서버(vite)는 .html 이 있어야 해서 그대로. */
const PRETTY_URL = !location.port && !/^(localhost|127\.|10\.|192\.168\.)/.test(location.hostname);
function pageUrl(page){
  if(!PRETTY_URL) return page;
  return page.replace(/^index\.html(?=$|\?)/, './').replace(/\.html(?=$|\?)/, '');
}

/* 261204 페이지 이동 빠르게 ②: 누르는 즉시 다음 화면 모양의 스켈레톤(회색 뼈대)을 띄워
   흰 화면으로 기다리는 시간을 줄여 보이게 합니다. 아주 빨리 넘어가면 깜빡이지 않게 0.08초 뒤부터 보임. */
const SKEL = {
  search: ['t:12:24%','t:28:62%','t:28:44%','t:14:70%','box:58','t:12:52%'],
  danji:  ['hero:290','tabs','box:150','box:120'],
  form:   ['t:12:18%','t:26:58%','box:300','box:110'],
  done:   ['dot:64','t:24:56%','t:14:78%','t:14:64%','box:120'],
  home:   ['img:170','t:28:76%','t:28:50%','t:14:80%','box:330']
};
function showSkel(page){
  if(document.getElementById('skel')) return;
  const k = /search/.test(page) ? 'search' : /danji/.test(page) ? 'danji' : /quote|region/.test(page) ? 'form'
          : /thanks/.test(page) ? 'done' : 'home';
  const top = (document.querySelector('.hdr') || {getBoundingClientRect:()=>({bottom:0})}).getBoundingClientRect().bottom;
  const el = document.createElement('div');
  el.id = 'skel'; el.className = 'skel sk-' + k; el.setAttribute('aria-hidden','true');
  el.style.top = Math.max(0, top) + 'px';
  el.innerHTML = '<div class="sk-in">' + SKEL[k].map(x=>{
    const [t,h,w] = x.split(':');
    return '<i class="sk-' + t + '"' + (h||w ? ' style="' + (h?'height:'+h+'px;':'') + (w?'width:'+w:'') + '"' : '') + '></i>';
  }).join('') + '</div>';
  document.body.appendChild(el);
}
/* 뒤로 가기로 돌아왔을 때(브라우저가 이전 화면을 그대로 꺼내 줌) 스켈레톤이 남지 않게 */
window.addEventListener('pageshow', ()=>{ const s = document.getElementById('skel'); if(s) s.remove(); });
function navTo(url){ showSkel(url); location.href = pageUrl(url); }

/* 다음 단계로 이동 (A/B 문구 식별자와 거주 형태를 계속 물고 갑니다) */
function stepUrl(page, params){
  const u = new URLSearchParams();
  Object.entries(params||{}).forEach(([k,v])=>{ if(v) u.set(k,v); });
  const ab = qs('ab'); if(ab) u.set('ab', ab);
  if(!u.has('t')){ const t = qs('t'); if(t) u.set('t', t); }
  return page + (u.toString() ? '?'+u.toString() : '');
}
function goStep(page, params){ navTo(stepUrl(page, params)); }

/* ── 경로 ──
   apt   아파트 → 단지 검색 → 단지 확인 → 견적 요청 → 완료 (5단계)
   house 주택   → 지역·연락처 → 완료 (3단계)
   none  아파트인데 단지가 목록에 없음 → 지역·연락처 → 완료 (4단계) */
/* 261216 이 폴더(/green/)는 그린리모델링·BRP 전용 랜딩입니다. 분석 이벤트에는 funnel:'green' 이 붙습니다. */
const FUNNEL_VARIANT = 'green';
/* 접수 건의 헤드라인 칸은 index.html 에서 '그린 · BRP 대상 · …' 처럼 만들어 보냅니다(시트 D열 '랜딩퍼널-G' 구분 기준). */
const PATH = 'house';   /* 서버 검증(apt|house|none) 중 지역 선택 경로 */
const HOME_TYPE = '미확인';   /* 이 랜딩은 집 형태를 묻지 않습니다 */

/* ── 초성 변환 (단지 검색·지역 검색 공용) ── */
const CHO = ['ㄱ','ㄲ','ㄴ','ㄷ','ㄸ','ㄹ','ㅁ','ㅂ','ㅃ','ㅅ','ㅆ','ㅇ','ㅈ','ㅉ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'];
function toCho(str){
  let o='';
  for(const ch of str){
    const c=ch.charCodeAt(0);
    o += (c>=0xAC00&&c<=0xD7A3) ? CHO[Math.floor((c-0xAC00)/588)] : ch;
  }
  return o;
}


/* ── 추적 ── */
function track(name, data){
  data = Object.assign({funnel:FUNNEL_VARIANT}, data||{});
  try{
    if(window.clarity){
      window.clarity('event', name);
      if(data) Object.entries(data).forEach(([k,v])=>window.clarity('set',k,String(v)));
    }
    if(window.gtag) window.gtag('event', name, data||{});
    else if(window.dataLayer) window.dataLayer.push(Object.assign({event:name}, data||{}));
  }catch(e){}
}

function finishFlow(){
  try{
    sessionStorage.removeItem(FLOW_ID_KEY);
    sessionStorage.removeItem(ATTRIBUTION_KEY);
  }catch(e){}
}

async function submitLead(payload){
  const response = await fetch(LEAD_API, {
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify(Object.assign({}, payload, {
      flowId:FLOW_ID,
      utm:ATTRIBUTION
    }))
  });
  let result = {};
  try{ result = await response.json(); }catch(e){}
  if(!response.ok || !result.ok || typeof result.receiptNo !== 'string' || !result.receiptNo){
    const error = new Error(result.error || '상담 접수에 실패했습니다.');
    error.code = result.code || '';
    throw error;
  }
  return result;
}

function setSubmitState(button, busy, message){
  if(!button) return;
  if(!button.dataset.idleText) button.dataset.idleText = button.textContent;
  button.disabled = busy;
  button.textContent = busy ? '접수 중…' : button.dataset.idleText;
  let note = document.getElementById('submit-error');
  if(!note){
    note = document.createElement('p');
    note.id = 'submit-error';
    note.setAttribute('role','alert');
    note.style.cssText = 'margin:10px 0 0;color:#c52222;font-size:13px;text-align:center;word-break:keep-all';
    button.insertAdjacentElement('afterend', note);
  }
  note.textContent = message || '';
  showSubmitWait(busy);
}

/* 261203 접수에 몇 초 걸려 멈춘 것처럼 보이지 않게, 접수하는 동안 화면 전체에 안내를 띄웁니다.
   (라이브는 상담 방법 창 안에 같은 안내가 있었는데, 이 버전은 그 창이 없어 화면 위에 띄움) */
function showSubmitWait(on){
  let w = document.getElementById('submit-wait');
  if(!w){
    if(!on) return;
    w = document.createElement('div');
    w.id = 'submit-wait';
    w.setAttribute('role','status');
    w.setAttribute('aria-live','polite');
    w.innerHTML = '<span class="cs-spin" aria-hidden="true"></span><b>접수 중입니다</b><small>잠시만 기다려 주세요</small>';
    document.body.appendChild(w);
  }
  w.classList.toggle('on', !!on);
}
/* 완료 화면에서 뒤로 오면 브라우저가 보관한 화면에 안내가 남아 있을 수 있어 지웁니다 */
window.addEventListener('pageshow', e=>{ if(e.persisted) showSubmitWait(false); });

/* ============================================================
   연락처 문자 인증

   발송·검증은 전부 서버가 합니다. 팝빌 LinkID/SecretKey를 프런트에 두면
   누구나 그 계정으로 문자를 발송할 수 있으므로 절대 넣지 않습니다.
   서버가 지켜야 할 규칙은 문자인증_API_명세.md 참고.

   필요한 마크업
     #f-tel  > #i-tel  + #send-code
     #f-code > #i-code + #check-code + #code-note
   ============================================================ */
function initTelVerify(){
  /* 261203 인증번호 6자리 → 2자리 (메인 홈페이지 src/lib/phoneVerify.ts CODE_LENGTH 와 같게).
     발송 때 codeLength 를 보내야 ERP 가 2자리로 만든다. 안 보내면 기존대로 6자리.
     테스트 우회(010-9999-9999 + 99)는 번호·인증번호가 둘 다 맞을 때만 — 서버 sms/verify 와 같은 조건. */
  const SMS_CODE_LEN = 2;
  const telF = $('f-tel'), tel = $('i-tel'), send = $('send-code');
  const codeF = $('f-code'), code = $('i-code'), check = $('check-code'), note = $('code-note');
  if(!telF || !tel || !send || !codeF) return {isVerified:()=>true, token:()=>'', pendingField:()=>null};

  const label = telF.querySelector('label');
  const telError = telF.querySelector('.err');
  const defaultTelError = telError ? telError.textContent : '연락처를 다시 확인해 주세요.';
  const EXPIRE = 180;   /* 인증번호 유효 시간(초) — 서버 값과 맞춰야 합니다 */
  const RESEND = 30;    /* 재전송 허용까지 대기(초) */

  let verified = false, token = '', tick = null, left = 0, busy = false;

  const digits = () => tel.value.replace(/\D/g,'');
  const telOk  = () => digits().length >= 10 && digits().startsWith('01');
  const mmss   = s => Math.floor(s/60) + ':' + String(s%60).padStart(2,'0');
  const say    = html => { note.innerHTML = html; };

  if(telError){
    telError.setAttribute('role', 'alert');
    telError.setAttribute('aria-live', 'polite');
  }

  function clearTelError(){
    telF.classList.remove('bad');
    if(telError) telError.textContent = defaultTelError;
  }

  function showTelError(message){
    if(telError) telError.textContent = message || defaultTelError;
    telF.classList.add('bad');
  }

  function syncSend(){
    send.disabled = verified || busy || !telOk() || left > EXPIRE - RESEND;
  }

  /* 번호를 고치면 이전 인증은 무효입니다 */
  function invalidate(){
    verified = false; token = '';
    clearInterval(tick); tick = null; left = 0;
    codeF.classList.add('hidden');
    codeF.classList.remove('bad');
    clearTelError();
    telF.classList.remove('verified');
    tel.readOnly = false;
    const b = label.querySelector('.ok-badge'); if(b) b.remove();
    code.value = '';
    send.textContent = '인증번호 받기';
    say('');
    syncSend();
  }

  function startCountdown(){
    left = EXPIRE;
    clearInterval(tick);
    const paint = () => {
      if(left <= 0){
        clearInterval(tick); tick = null;
        say('인증번호가 만료되었습니다. 다시 받아주세요.');
        syncSend();
        return;
      }
      say('문자로 보냈습니다 · 남은 시간 <b>'+mmss(left)+'</b>');
      left--;
      syncSend();
    };
    paint();
    tick = setInterval(paint, 1000);
  }

  async function post(path, body){
    try{
      const res = await fetch(SMS_API.replace(/\/$/,'') + '/sms/' + path, {
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify(Object.assign({}, body, {flowId:FLOW_ID}))
      });
      let json = {};
      try{ json = await res.json(); }catch(e){}
      return Object.assign({ok:false, status:res.status}, json);
    }catch(e){
      return {ok:false, code:path === 'send' ? 'SEND_FAILED' : 'VERIFY_FAILED'};
    }
  }

  const ERRMSG = {
    INVALID_TEL:'번호를 다시 확인해 주세요.',
    RATE_LIMIT:'요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.',
    SEND_FAILED:'문자 발송에 실패했습니다. 잠시 후 다시 시도해 주세요.',
    CODE_MISMATCH:'인증번호가 맞지 않습니다.',
    CODE_EXPIRED:'인증번호가 만료되었습니다. 다시 받아주세요.',
    TOO_MANY_ATTEMPTS:'시도 횟수를 초과했습니다. 인증번호를 다시 받아주세요.'
  };
  const errText = r => ERRMSG[r.code] || '잠시 후 다시 시도해 주세요.';

  /* ── 인증번호 받기 ── */
  send.addEventListener('click', async ()=>{
    if(send.disabled) return;
    clearTelError();
    if(!telOk()){ showTelError(defaultTelError); tel.focus(); return; }

    busy = true; syncSend();
    const prev = send.textContent;
    send.textContent = '전송 중';
    track('sms_send', {});

    const r = await post('send', {tel:digits(), codeLength:SMS_CODE_LEN});
    busy = false;
    send.textContent = '재전송';

    if(!r.ok){
      /* 261123 문자 발송 장애(SEND_FAILED·5xx·연결 실패) — 고객을 막지 않고 인증 없이 번호만으로 진행한다.
         서버가 장애를 기록해 두어(30분) 접수(/api/request/lead)가 토큰 없이도 받아 준다. 번호 오류·과다 요청은 종전대로. */
      const outage = r.code !== 'INVALID_TEL' && r.code !== 'RATE_LIMIT' && (r.code === 'SEND_FAILED' || !r.status || r.status >= 500);
      if(outage){
        verified = true; token = '';
        codeF.classList.add('hidden');
        send.textContent = '번호 확인';
        send.disabled = true;
        if(note){ note.textContent = '문자 발송이 원활하지 않아 번호만으로 접수합니다.'; }
        track('sms_bypass', {});
        return;
      }
      send.textContent = prev;
      showTelError(errText(r));
      syncSend();
      return;
    }
    codeF.classList.remove('hidden');
    startCountdown();
    code.value = '';
    code.focus();
  });

  /* ── 인증번호 확인 ── */
  check.addEventListener('click', async ()=>{
    const v = code.value.replace(/\D/g,'');
    codeF.classList.remove('bad');
    /* 마스터키 — 010-9999-9999 는 인증번호 99 로 통과합니다 (서버 sms/verify 의 테스트 우회와 같은 값) */
    const master = digits() === '01099999999' && v === '99';
    if(v.length !== SMS_CODE_LEN && !master){ codeF.classList.add('bad'); code.focus(); return; }
    if(left <= 0){ say('인증번호가 만료되었습니다. 다시 받아주세요.'); return; }

    check.disabled = true;
    const r = await post('verify', {tel:digits(), code:v});
    check.disabled = false;

    if(!r.ok || !r.token){
      codeF.classList.add('bad');
      const el = codeF.querySelector('.err');
      if(el) el.textContent = errText(r) + (r.attemptsLeft != null ? ' (남은 시도 '+r.attemptsLeft+'회)' : '');
      track('sms_verify_fail', {code:r.code||''});
      return;
    }

    /* 통과 */
    verified = true; token = r.token || '';
    clearInterval(tick); tick = null; left = 0;
    codeF.classList.add('hidden');
    telF.classList.remove('bad');
    telF.classList.add('verified');
    tel.readOnly = true;
    if(!label.querySelector('.ok-badge')){
      const b = document.createElement('span');
      b.className = 'ok-badge'; b.textContent = '인증 완료';
      label.appendChild(b);
    }
    send.textContent = '인증 완료';
    say('');
    syncSend();
    /* 숨긴 칸에 포커스가 남으면 키패드·하단 버튼 숨김이 안 풀리는 브라우저가 있어 명시적으로 내립니다 */
    code.blur();
    track('sms_verified', {});
  });

  code.addEventListener('input', e=>{
    e.target.value = e.target.value.replace(/\D/g,'').slice(0,SMS_CODE_LEN);
    codeF.classList.remove('bad');
  });
  code.addEventListener('keydown', e=>{ if(e.key === 'Enter'){ e.preventDefault(); check.click(); } });

  tel.addEventListener('input', ()=>{
    clearTelError();
    if(verified || left > 0) invalidate();
    else syncSend();
  });

  syncSend();

  return {
    isVerified: () => verified,
    token: () => token,
    /* 미인증 상태에서 어느 칸으로 보내야 하는지 */
    pendingField: () => verified ? null : (codeF.classList.contains('hidden') ? 'f-tel' : 'f-code'),
    promptSend: () => { if(!send.disabled) send.click(); }
  };
}

/* ── 선택 버튼 그룹 (평형·교체 범위·희망 시기 공용) ──
   한 번 더 누르면 해제되는 라디오 그룹입니다. quote.html 에만 있던 것을
   region.html 도 쓰게 되어 공용부로 옮겼다(260907, 교체 희망 시기 추가). */
function initSeg(id){
  const box = $(id);
  if(!box) return;
  box.querySelectorAll('button').forEach(b=>{
    b.setAttribute('role','radio'); b.setAttribute('aria-checked','false');
    b.addEventListener('click', ()=>{
      const on = b.getAttribute('aria-checked')==='true';
      box.querySelectorAll('button').forEach(x=>x.setAttribute('aria-checked','false'));
      b.setAttribute('aria-checked', on?'false':'true');
      if(!on) setTimeout(()=>peekNext(box), 160);
    });
  });
}

/* 261202 선택을 마치면 아래에 다음 칸이 있다는 걸 알 수 있게 화면을 살짝 올립니다.
   다음 칸이 하단 고정 버튼에 가려 있을 때만 움직이고, 방금 고른 칸이 화면 위로 사라지지 않게 제한합니다. */
function peekNext(box){
  const field = box.closest('.field');
  if(!field) return;
  let next = field.nextElementSibling;
  while(next && !next.offsetParent) next = next.nextElementSibling;
  if(!next){
    const card = field.closest('.cd') || field.parentElement;
    next = card && card.nextElementSibling;
    while(next && !next.offsetParent) next = next.nextElementSibling;
  }
  if(!next) return;
  const cta = document.querySelector('.ctafix');
  const ctaH = cta && getComputedStyle(cta).display !== 'none' ? cta.offsetHeight : 0;
  const visBottom = window.innerHeight - ctaH - 16;
  const nr = next.getBoundingClientRect();
  /* 다음 칸 윗부분(최대 140px)만 드러나면 충분합니다 */
  const want = Math.min(nr.bottom, nr.top + 140) - visBottom;
  if(want <= 0) return;
  const room = field.getBoundingClientRect().top - 70;
  const by = Math.min(want, room);
  if(by > 8) window.scrollBy({top: by, behavior: 'smooth'});
}
const segValue = id => {
  const b = $(id) && $(id).querySelector('button[aria-checked="true"]');
  return b ? b.dataset.v : '';
};

/* ── 모달 열고 닫기 ── */
function bindModal(modalId, openId, closeId){
  const m = $(modalId), o = $(openId), c = $(closeId);
  if(!m || !o || !c) return;
  o.addEventListener('click', ()=>{ m.classList.remove('hidden'); c.focus(); });
  c.addEventListener('click', ()=>m.classList.add('hidden'));
  m.addEventListener('click', e=>{ if(e.target===m) m.classList.add('hidden'); });
  document.addEventListener('keydown', e=>{ if(e.key==='Escape') m.classList.add('hidden'); });
}

/* ============================================================
   261202 키패드가 올라올 때 입력칸 맞추기
   카카오톡 인앱·안드로이드 크롬에서 하단 고정 버튼(.ctafix)이 키패드 위로 따라 올라와
   연락처·인증번호 칸을 덮고, 포커스한 칸까지 스크롤도 안 되는 문제.
   입력하는 동안에는 하단 버튼을 숨기고, 실제로 보이는 영역(visualViewport) 기준으로
   입력칸을 가운데쯤에 맞춥니다.
   ============================================================ */
(function(){
  const isField = el => el && el.matches && el.matches('.field input');
  const vv = window.visualViewport;

  /* 261204 B안: 카톡 인앱(안드로이드)은 브라우저가 먼저 입력칸을 키패드 바로 위로 올려 주는데,
     예전 기준(아래 여유 24px)에 걸려 다시 화면 위쪽 35% 자리로 끌어올려 "쭉 올라가" 보였다.
     → 입력칸이 실제로 가려졌을 때만, 가려진 만큼만 움직인다. 인증 창(.modal) 안 칸은 창이 알아서 맞춘다. */
  function reveal(){
    const el = document.activeElement;
    if(!isField(el) || el.closest('.modal')) return;
    const r = el.getBoundingClientRect();
    const top = vv ? vv.offsetTop : 0;
    const h = vv ? vv.height : window.innerHeight;
    const HEAD = 64;   /* 위쪽 머리글에 가리지 않을 만큼 */
    if(r.top < top + HEAD) window.scrollTo({top: window.scrollY + r.top - top - HEAD - 12});
    else if(r.bottom > top + h - 8) window.scrollTo({top: window.scrollY + r.bottom - (top + h) + 72});
  }

  document.addEventListener('focusin', e=>{
    if(!isField(e.target)) return;
    document.body.classList.add('typing');
    /* 키패드가 다 올라온 뒤 크기가 정해지는 브라우저가 있어 몇 번 나눠 맞춥니다 */
    [60, 320, 650].forEach(t=>setTimeout(reveal, t));
  });
  document.addEventListener('focusout', ()=>{
    /* 연락처 → 인증번호처럼 칸을 옮겨 갈 때 버튼이 깜빡이지 않게 잠깐 기다립니다 */
    setTimeout(()=>{
      if(!isField(document.activeElement)) document.body.classList.remove('typing');
    }, 120);
  });
  if(vv) vv.addEventListener('resize', ()=>setTimeout(reveal, 30));
})();

/* 261202 하단 고정 버튼(.ctafix) 높이가 동의 문구 줄 수·기기 하단 여백에 따라 달라져
   고정값(144px)으로는 맨 아래 안내문이 버튼에 가렸습니다. 실제 높이를 재서 본문 아래 여백으로 씁니다. */
(function(){
  const cta = document.querySelector('.ctafix');
  if(!cta) return;
  const set = ()=>{
    const h = cta.offsetHeight;
    if(h) document.documentElement.style.setProperty('--cta-h', h + 'px');
  };
  set();
  if(window.ResizeObserver) new ResizeObserver(set).observe(cta);
  else window.addEventListener('resize', set);
})();
