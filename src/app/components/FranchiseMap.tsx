/**
 * 260928 가맹점 지도 — 보증 섹션(WarrantySection) 아래.
 * 시안: 01. 홈페이지/260928 가맹점 지도 시안/가맹점지도_시안.html
 * 데이터: /api/franchise/list (ERP 업체 마스터 vendors, type=franchise). 상호는 ERP 이름을 그대로 쓴다 (261008).
 * 핀·목록은 선택이 서로 연동되고, 카드를 누르면 "인증 가맹점" 인증서가 뜬다 (261002).
 * 공개 항목은 사업자등록번호·담당 지역뿐 — 연락처·주소·대표자는 싣지 않는다(data/franchises.ts 참고).
 * 261207 — 대리점 / 가맹점 탭 두 개로 나눔(목록·핀이 탭을 따른다). 프로필 사진은 더 보이지 않는다.
 *   구분은 data/franchises.ts 의 kindOf: ERP 구분 값(kind)이 오면 그 값, 없으면 상호로 임시 판정
 *   (「청암홈윈도우 N호점」 = 가맹점, 그 밖의 개인 상호 = 대리점).
 *
 * 지도는 남쪽에서 북쪽을 내려다보는 40° 원근 + 두께(흰 입체).
 * d3-geo 를 새로 들이지 않도록 경로는 미리 계산해 둔 franchise-map.json 을 쓰고
 * (시안 페이지에서 추출), 핀 좌표만 아래 project() 로 같은 계산을 한다.
 * 각도·크기를 바꾸려면 시안에서 다시 추출해야 한다.
 */
import { useEffect, useMemo, useRef, useState, useLayoutEffect } from "react";
import { BadgeCheck, Check, ChevronDown, Minus, Plus, Search } from "lucide-react";
import certBg from "@/assets/franchise-cert-bg.webp"; // 261210 그레이 톤·메달 시도 모두 접고 대리점과 같은 골드 원본 배경으로 되돌림(사용자 지시). 변환 스크립트는 01. 홈페이지/261123 대리점 명칭 변경/
import dealerCertBg from "@/assets/dealer-cert-bg.webp"; // 261123 대리점 인증서 (가맹점 양식에서 문구만 바꿈 — 01. 홈페이지/261123 대리점 명칭 변경/make_cert.py)
import { useScrollLock } from "@/lib/useScrollLock";
import { SAMPLE_FRANCHISES, maskName, kindOf, type Franchise, type StoreKind } from "../data/franchises";

/** 탭 순서 — 전체(기본) → 대리점 → 가맹점. 대리점이 먼저(전환 방향·표기 순서와 같다) */
type Tab = "all" | StoreKind;
const KIND_TABS: { kind: Tab; label: string }[] = [
  { kind: "all", label: "전체" },
  { kind: "dealer", label: "대리점" },
  { kind: "franchise", label: "가맹점" },
];
const kindLabel = (f: Franchise) => (kindOf(f) === "dealer" ? "대리점" : "가맹점");

interface MapData {
  W: number;
  H: number;
  depth: number;
  tiltDeg: number;
  proj: { scale: number; translate: [number, number]; cx: number; baseY: number; D: number; k: number; tx: number; ty: number };
  land: string;
  provInner: string;
  muniInner: string;
  labels: { name: string; x: number; y: number }[];
  centers: Record<string, [number, number]>;
}

/** 지도가 실제로 차지하는 영역만 보이게 자른 viewBox — 육지 x 88~551, y 30~595 + 위쪽 핀·아래 두께/그림자 여백.
 *  (640×640 전체를 쓰면 좌우·위아래 빈 공간 때문에 지도가 작아 보였다) */
const VIEW = [80, 0, 480, 632] as const;
const PIN_SCALE = 1.3;
const PIN_SCALE_ON = 1.7; // 선택된 핀
const PIN_H = 34;          // 핀 높이(배율 1 기준, 끝~머리 위)
const PIN_GAP = 19;        // 같은 지역 핀이 겹칠 때 뒤 번호를 미는 가로 간격(번호가 보일 만큼)

/* ── 261209 지도 확대 (휴대폰에서 붙어 있는 핀을 집기 어려워서) ──
   지도 그림(svg)을 감싼 칸에 CSS transform 을 건다. 위치는 지도 칸 크기에 대한 비율(fx·fy)로 들고 있어서
   칸 크기가 바뀌어도 그대로 맞는다: 화면 비율 = 지도 비율 × z + f.
   · ＋/− 버튼(가운데 기준), 빈 곳 두 번 톡(그 자리 기준), 두 손가락 벌리기
   · 확대한 뒤에는 한 손가락으로 끌어 옮긴다. 확대 전(z=1)에는 끌기를 안 받는다 — 페이지 스크롤이 먼저다
   · 손가락이 움직이는 동안은 React 를 거치지 않고 DOM 에 바로 쓴다(매번 다시 그리면 휴대폰에서 끊긴다).
     손을 떼면 그 값을 state 로 옮겨, 핀 크기 보정(pinShrink)·안내판 위치가 따라온다. */
const ZOOM_STEPS = [1, 1.8, 3];
const ZOOM_MAX = ZOOM_STEPS[ZOOM_STEPS.length - 1];
const ZOOM_EASE = "transform .28s cubic-bezier(.3,.7,.2,1)";
/** 확대할 때 핀이 지도 단위로 줄어드는 비율. 화면에서 핀 크기는 z × 이 값 = √z 배 —
 *  지도만큼 다 커지면 붙은 핀이 그대로 붙어 있고, 전혀 안 커지면 확대한 느낌이 없어서 그 중간으로 잡았다.
 *  (1.8배 확대 → 핀 약 1.34배, 3배 확대 → 약 1.73배. 핀 사이 간격은 그보다 더 벌어진다) */
const pinShrink = (z: number) => 1 / Math.sqrt(z);
type MapView = { z: number; fx: number; fy: number };
const VIEW_HOME: MapView = { z: 1, fx: 0, fy: 0 };
const viewCss = (v: MapView) => `translate(${(v.fx * 100).toFixed(3)}%, ${(v.fy * 100).toFixed(3)}%) scale(${v.z.toFixed(4)})`;
/** 배율은 1~최대, 위치는 지도가 칸을 벗어나 빈 곳이 보이지 않는 범위로 */
const clampView = (z: number, fx: number, fy: number): MapView => {
  const zz = Math.min(ZOOM_MAX, Math.max(1, z));
  if (zz <= 1.001) return VIEW_HOME;
  return { z: zz, fx: Math.min(0, Math.max(1 - zz, fx)), fy: Math.min(0, Math.max(1 - zz, fy)) };
};

function useMapZoom(boxRef: React.RefObject<HTMLDivElement | null>, layerRef: React.RefObject<HTMLDivElement | null>, onGesture: () => void) {
  const [view, setView] = useState<MapView>(VIEW_HOME);
  const [busy, setBusy] = useState(false); // 손가락으로 끌거나 벌리는 중
  const live = useRef<MapView>(VIEW_HOME); // 지금 화면에 걸려 있는 값
  const st = useRef({
    pts: new Map<number, { x: number; y: number }>(),
    kind: "" as "" | "pan" | "pinch",
    p0: { x: 0, y: 0 },
    v0: VIEW_HOME,
    d0: 1,
    u: 0,
    v: 0,
    busy: false,
    moved: false,
    endedAt: 0,
    tapAt: 0,
    tapX: 0,
    tapY: 0,
  });

  const rectOf = () => boxRef.current!.getBoundingClientRect();
  const apply = (v: MapView) => {
    live.current = v;
    if (layerRef.current) layerRef.current.style.transform = viewCss(v);
  };
  const begin = () => {
    const s = st.current;
    if (s.busy) return;
    s.busy = true;
    if (layerRef.current) layerRef.current.style.transition = "none";
    setBusy(true);
    onGesture();
  };
  /** (x, y) = 지도 칸 안의 비율 위치. 그 자리를 붙잡은 채 배율만 바꾼다 */
  const zoomAt = (x: number, y: number, z: number) => {
    const c = live.current;
    const next = clampView(z, x - ((x - c.fx) / c.z) * z, y - ((y - c.fy) / c.z) * z);
    live.current = next;
    setView(next);
    onGesture();
  };
  const startPinch = () => {
    const s = st.current;
    const [a, b] = [...s.pts.values()];
    const r = rectOf();
    const mx = ((a.x + b.x) / 2 - r.left) / r.width;
    const my = ((a.y + b.y) / 2 - r.top) / r.height;
    s.kind = "pinch";
    s.v0 = live.current;
    s.d0 = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
    s.u = (mx - s.v0.fx) / s.v0.z;
    s.v = (my - s.v0.fy) / s.v0.z;
    begin();
  };

  const handlers = {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      const s = st.current;
      s.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (s.pts.size === 1) {
        s.kind = "pan";
        s.p0 = { x: e.clientX, y: e.clientY };
        s.v0 = live.current;
        s.moved = false;
      } else if (s.pts.size === 2) startPinch();
    },
    onPointerMove: (e: React.PointerEvent) => {
      const s = st.current;
      if (!s.pts.has(e.pointerId)) return;
      s.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const r = rectOf();
      if (s.kind === "pinch" && s.pts.size >= 2) {
        const [a, b] = [...s.pts.values()];
        const z = Math.min(ZOOM_MAX, Math.max(1, (s.v0.z * Math.hypot(a.x - b.x, a.y - b.y)) / s.d0));
        const mx = ((a.x + b.x) / 2 - r.left) / r.width;
        const my = ((a.y + b.y) / 2 - r.top) / r.height;
        s.moved = true;
        apply(clampView(z, mx - s.u * z, my - s.v * z));
      } else if (s.kind === "pan" && s.pts.size === 1) {
        const dx = e.clientX - s.p0.x;
        const dy = e.clientY - s.p0.y;
        if (!s.moved && Math.hypot(dx, dy) < 6) return;
        s.moved = true;
        if (s.v0.z <= 1) return; // 확대 전에는 끌어 옮기지 않는다
        if (!s.busy) {
          begin();
          try {
            (e.currentTarget as Element).setPointerCapture(e.pointerId);
          } catch {
            /* 이미 풀린 손가락 */
          }
        }
        apply(clampView(s.v0.z, s.v0.fx + dx / r.width, s.v0.fy + dy / r.height));
      }
    },
    onPointerUp: (e: React.PointerEvent) => end(e, true),
    onPointerCancel: (e: React.PointerEvent) => end(e, false),
    /* 끌거나 벌린 직후의 click 은 핀·지도에 전달하지 않는다 */
    onClickCapture: (e: React.MouseEvent) => {
      if (performance.now() - st.current.endedAt < 350) {
        e.stopPropagation();
        e.preventDefault();
      }
    },
  };
  function end(e: React.PointerEvent, up: boolean) {
    const s = st.current;
    if (!s.pts.delete(e.pointerId)) return;
    if (s.pts.size === 1 && s.kind === "pinch") {
      /* 두 손가락 중 하나를 뗐다 — 남은 손가락으로 이어서 끈다 */
      const [p] = [...s.pts.values()];
      s.kind = "pan";
      s.p0 = p;
      s.v0 = live.current;
      return;
    }
    if (s.pts.size > 0) return;
    const now = performance.now();
    if (s.busy) {
      s.busy = false;
      s.endedAt = now;
      setBusy(false);
      setView(live.current);
    } else if (up && !s.moved && e.pointerType !== "mouse" && !(e.target as Element).closest?.(".fm-pin, button")) {
      /* 빈 곳을 두 번 톡 — 그 자리를 한 단계 확대, 끝까지 확대돼 있으면 원래대로 */
      if (now - s.tapAt < 320 && Math.hypot(e.clientX - s.tapX, e.clientY - s.tapY) < 28) {
        const r = rectOf();
        const z = live.current.z;
        zoomAt((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, z >= ZOOM_MAX - 0.01 ? 1 : (ZOOM_STEPS.find((v) => v > z + 0.01) ?? ZOOM_MAX));
        s.tapAt = 0;
      } else {
        s.tapAt = now;
        s.tapX = e.clientX;
        s.tapY = e.clientY;
      }
    }
    s.kind = "";
  }
  const step = (dir: 1 | -1) => {
    const z = live.current.z;
    const next = dir > 0 ? (ZOOM_STEPS.find((v) => v > z + 0.01) ?? ZOOM_MAX) : ([...ZOOM_STEPS].reverse().find((v) => v < z - 0.01) ?? 1);
    zoomAt(0.5, 0.5, next);
  };
  return { view, busy, handlers, zoomIn: () => step(1), zoomOut: () => step(-1) };
}

/** 위경도 → 화면 좌표 (메르카토르 → 40° 기울기 → 화면 맞춤). 시안 build() 와 같은 계산 */
function project(m: MapData, lng: number, lat: number): [number, number] {
  const { scale, translate, cx, baseY, D, k, tx, ty } = m.proj;
  const x = translate[0] + scale * (lng * Math.PI) / 180;
  const y = translate[1] - scale * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
  const th = (m.tiltDeg * Math.PI) / 180;
  const dy = baseY - y;
  const s = D / (D + dy * Math.sin(th));
  const px = cx + (x - cx) * s;
  const py = baseY - dy * Math.cos(th) * s;
  return [tx + px * k, ty + py * k];
}

const shortProv = (n: string) =>
  n
    .replace(/(특별자치도|특별자치시|특별시|광역시)$/, "")
    .replace(/^충청북도$/, "충북").replace(/^충청남도$/, "충남")
    .replace(/^전라북도$/, "전북").replace(/^전라남도$/, "전남")
    .replace(/^경상북도$/, "경북").replace(/^경상남도$/, "경남")
    .replace(/^경기도$/, "경기").replace(/^강원도$/, "강원");

/** 가맹점 목록: 운영은 /api/franchise/list, 개발 서버에서만 예시 데이터로 대체 */
function useFranchises() {
  const [list, setList] = useState<Franchise[] | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/franchise/list")
      .then((r) => (r.ok && r.headers.get("content-type")?.includes("json") ? r.json() : Promise.reject()))
      .then((d: { items?: Franchise[] }) => alive && setList(d.items ?? []))
      .catch(() => alive && setList(import.meta.env.DEV ? SAMPLE_FRANCHISES : []));
    return () => {
      alive = false;
    };
  }, []);
  return list;
}

export function FranchiseMap() {
  const [map, setMap] = useState<MapData | null>(null);
  // 지도가 화면에 들어오면 1호점부터 차례로 핀이 꽂힌다 (한 번만)
  const mapBoxRef = useRef<HTMLDivElement>(null);
  /* 261210 PC — 지도는 그림 역할이라 오른쪽 끝(국토 동쪽 끝)을 한 줄 설명의 오른쪽 끝에 맞추고 왼쪽으로 민다.
     왼쪽 본문 줄을 넘어가도 된다(사용자 지시). 국토가 칸 폭에서 차지하는 비율은 처음 한 번(확대 전) 재 둔다. */
  const subRef = useRef<HTMLParagraphElement>(null);
  const landFrac = useRef<number | null>(null);
  const [inView, setInView] = useState(false);
  // 등장 애니메이션이 끝나면 꺼 둔다 — 선택한 핀을 맨 앞으로 옮길 때(DOM 순서 변경)
  // 브라우저가 옮겨진 핀들의 애니메이션을 처음부터 다시 재생하던 문제 (260928)
  const [dropDone, setDropDone] = useState(false);
  useEffect(() => {
    const el = mapBoxRef.current;
    if (!el || inView) return;
    const io = new IntersectionObserver(
      (es) => {
        if (es.some((e) => e.isIntersecting)) {
          setInView(true);
          io.disconnect();
        }
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [inView, map]);
  const franchises = useFranchises();
  // 261207 대리점 / 가맹점 탭. 261209 기본은 둘을 합쳐 보는 "전체" — 지도에 핀이 가장 많이 보이는 쪽이 첫 화면
  const [tabPick, setTabPick] = useState<Tab | null>(null);
  const counts = useMemo(() => {
    const c: Record<StoreKind, number> = { dealer: 0, franchise: 0 };
    (franchises ?? []).forEach((f) => c[kindOf(f)]++);
    return c;
  }, [franchises]);
  const hasBoth = counts.dealer > 0 && counts.franchise > 0;
  // 한쪽만 있으면 탭이 없으니 그쪽 이름으로(검색창 안내 문구 등), 둘 다 있으면 고른 탭 — 고르기 전엔 전체
  const tab: Tab = !hasBoth ? (counts.dealer ? "dealer" : "franchise") : (tabPick ?? "all");
  const tabWord = tab === "all" ? "대리점·가맹점" : tab === "dealer" ? "대리점" : "가맹점";
  // 지금 탭의 점포만 — 핀·목록·꽂히는 순서가 모두 이것을 쓴다. 전체는 대리점 먼저, 그다음 가맹점(각각 API 가 준 순서 그대로)
  const shown = useMemo(() => {
    const all = franchises ?? [];
    if (tab !== "all") return all.filter((f) => kindOf(f) === tab);
    return [...all.filter((f) => kindOf(f) === "dealer"), ...all.filter((f) => kindOf(f) === "franchise")];
  }, [franchises, tab]);
  // 261207 지역은 드롭다운으로 거르고, 검색창은 상호(대리점명·가맹점명)만 찾는다
  const [query, setQuery] = useState("");
  const [province, setProvince] = useState(""); // "" = 전체 지역
  const provinces = useMemo(() => {
    const n = new Map<string, number>();
    shown.forEach((f) => {
      const p = provinceOf(f);
      if (p) n.set(p, (n.get(p) ?? 0) + 1);
    });
    const rank = (p: string) => {
      const i = PROVINCE_ORDER.indexOf(p);
      return i < 0 ? PROVINCE_ORDER.length : i;
    };
    return [...n].map(([name, count]) => ({ name, count })).sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name, "ko"));
  }, [shown]);
  const [selected, setSelected] = useState<string | null>(null); // 선택한 가맹점 id
  const listRef = useRef<HTMLDivElement>(null);
  const [cert, setCert] = useState<Franchise | null>(null); // 인증서 모달

  // 지도 경로(약 90KB)는 필요할 때 따로 불러온다 — 첫 화면 번들에 넣지 않음
  useEffect(() => {
    import("@/assets/franchise-map.json").then((m) => setMap(m.default as unknown as MapData));
  }, []);

  const pins = useMemo(() => {
    if (!map || !franchises) return [];
    return shown
      .map((f) => {
        const ll = f.lat != null && f.lng != null ? ([f.lng, f.lat] as [number, number]) : f.area ? map.centers[f.area] : undefined;
        if (!ll) return null;
        const [x, y] = project(map, ll[0], ll[1]);
        return { f, x, y };
      })
      .filter((p): p is { f: Franchise; x: number; y: number } => !!p)
      // 같은 시·군 가맹점은 좌표가 똑같아 핀이 포개진다 → 앞 번호는 제자리, 뒤 번호를 오른쪽으로 조금씩 밀어
      // 뒤에 살짝 겹쳐 보이게 한다(번호가 보일 만큼)
      .map((p, i, all) => {
        const before = all.slice(0, i).filter((q) => Math.abs(q.x - p.x) < 1 && Math.abs(q.y - p.y) < 1).length;
        return before ? { ...p, x: p.x + before * PIN_GAP, stack: before } : { ...p, stack: 0 };
      })
      // 먼(북쪽) 핀부터 → 가까운 핀이 위에. 겹친 핀은 앞 번호가 위에
      .sort((a, b) => a.y - b.y || b.stack - a.stack);
  }, [map, franchises, shown]);

  const selectedPin = pins.find((p) => p.f.id === selected) ?? null;
  // 261209 지도 확대 — 손으로 옮기기 시작하면 핀 안내판은 닫는다(지도와 따로 놀지 않게)
  const zoomLayerRef = useRef<HTMLDivElement>(null);
  const zoom = useMapZoom(mapBoxRef, zoomLayerRef, () => setSelected(null));
  const zoomed = zoom.view.z > 1 || zoom.busy;
  useEffect(() => {
    if (!inView || !pins.length) return;
    const t = setTimeout(() => setDropDone(true), 150 + pins.length * 110 + 900);
    return () => clearTimeout(t);
  }, [inView, pins.length]);
  // 꽂히는 순서 = 목록 순서(호점 번호순 → 번호 없는 업체는 이름순, API 에서 정렬해 온다)
  const orderOf = useMemo(() => new Map(shown.map((f, i) => [f.id, i])), [shown]);

  const rows = useMemo(() => {
    // 띄어쓰기·대소문자는 무시하고 상호에서만 찾는다 ("3호점", "청암 홈윈도우3호점" 모두 걸리게)
    const q = squeeze(query);
    return shown.filter((f) => (!province || provinceOf(f) === province) && (!q || squeeze(f.name).includes(q)));
  }, [shown, query, province]);

  // 운영에서 데이터가 없으면 블록 자체를 숨긴다
  useLayoutEffect(() => {
    const box = mapBoxRef.current;
    const sub = subRef.current;
    if (!box || !sub || !map) return;
    const mq = window.matchMedia("(min-width: 768px)");
    const fit = () => {
      if (!mq.matches) {
        box.style.translate = "";
        return;
      }
      const b = box.getBoundingClientRect();
      if (!b.width) return;
      if (landFrac.current == null) {
        const land = [...box.querySelectorAll("svg path")]
          .filter((e) => !e.closest(".fm-pin"))
          .map((e) => e.getBoundingClientRect())
          .filter((r) => r.width > 0);
        if (!land.length) return;
        landFrac.current = (Math.max(...land.map((r) => r.right)) - b.left) / b.width;
      }
      const rg = document.createRange();
      rg.selectNodeContents(sub);
      const shift = Math.max(0, landFrac.current * b.width - rg.getBoundingClientRect().width);
      box.style.translate = `${-Math.round(shift)}px 0`;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    ro.observe(sub);
    mq.addEventListener("change", fit);
    document.fonts?.ready.then(fit);
    return () => {
      ro.disconnect();
      mq.removeEventListener("change", fit);
    };
  }, [map]);

  if (franchises && franchises.length === 0) return null;

  const squash = Math.max(0.25, Math.cos(((map?.tiltDeg ?? 40) * Math.PI) / 180) * 0.55);
  // 핀 ↔ 목록 선택 연동
  const pick = (f: Franchise, fromMap: boolean) => {
    const next = selected === f.id ? null : f.id;
    setSelected(next);
    if (!fromMap || next == null) return;
    // 핀으로 고르면 목록에서 그 카드가 보이게 — 검색어·지역 필터가 그 점포를 가리고 있으면 풀고, 목록 안에서만 스크롤
    if (query) setQuery("");
    if (province && provinceOf(f) !== province) setProvince("");
    requestAnimationFrame(() => {
      const box = listRef.current;
      const card = box?.querySelector<HTMLElement>(`[data-id="${f.id}"]`);
      if (box && card) box.scrollTo({ top: card.offsetTop - box.offsetTop - 4, behavior: "smooth" });
    });
  };

  /* 261207 대리점 / 가맹점 탭 — 한쪽만 있으면 탭 없이 그 목록만 보인다.
     개수는 적지 않는다 — 아직 내세울 만큼 많지 않아서, 한눈에 몇 곳인지 세어지는 숫자는 다 뺐다
     (탭 옆 숫자 · 지역 드롭다운의 (N) · 목록 위 "N곳"). */
  const kindTabs = (
    <div role="tablist" aria-label="대리점·가맹점 구분" className="relative grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[#232325] border border-[#333]">
      {/* 261209 흰 칸(하이라이트)이 스위치처럼 옆으로 미끄러진다. 칸 폭 = (전체 − 안쪽 여백 8 − 사이 간격 8) / 3,
          한 칸 옮길 때마다 칸 폭 + 간격(4px)만큼 오른쪽으로. 움직임 줄이기 설정이면 바로 바뀐다. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-1 bottom-1 left-1 w-[calc((100%-16px)/3)] rounded-xl bg-white shadow-[0_1px_4px_rgba(0,0,0,.25)] transition-transform duration-300 ease-[cubic-bezier(.3,.7,.2,1)] motion-reduce:transition-none"
        style={{ transform: `translateX(calc((100% + 4px) * ${KIND_TABS.findIndex((t) => t.kind === tab)}))` }}
      />
      {KIND_TABS.map(({ kind, label }) => {
        const on = tab === kind;
        return (
          <button
            key={kind}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => {
              if (on) return;
              setTabPick(kind);
              setSelected(null);
              setQuery("");
              setProvince("");
              listRef.current?.scrollTo({ top: 0 });
            }}
            className={`relative z-[1] h-11 rounded-xl text-[15px] font-bold cursor-pointer transition-colors duration-300 flex items-center justify-center ${
              on ? "text-[#222]" : "text-[#9a9aa0] hover:text-[#ddd]"
            }`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );

  return (
    /* id: 개인정보처리방침 「가맹점 목록 보기」 링크가 여기로 온다 (261116) */
    <div id="franchise-list" className="mt-12 md:mt-16 scroll-mt-20" aria-label="전국 대리점·가맹점">
      {/* 261210 PC 배열(사용자 지시): 왼쪽 칸 = 제목 → 한 줄 설명 → 지도, 오른쪽 칸 = 필터·목록.
          필터 윗줄은 한 줄 설명 윗줄에 맞추고 지도 아래끝까지 내려간다. 그래서 제목과 설명을 따로 칸에 둔다.
          휴대폰은 한 줄로 제목 → 설명 → 지도 → 필터·목록 (사용자 지시, 261210 지도 아래 → 지도 위로 다시 옮김) */}
      <div className="grid md:grid-cols-[1.08fr_.92fr] gap-8 md:gap-x-5 md:gap-y-4 md:items-stretch">
      {/* 지도 위 제목 — 위 15년 보증 제목과 같은 크기·색(휴대폰 28/16px 가운데, PC 36/18px 왼쪽) */}
      <h3 className="order-1 md:order-none md:col-start-1 md:row-start-1 -mb-2 md:mb-0 text-[28px] md:text-[36px] font-extrabold text-white leading-[1.3] break-keep text-center md:text-left">청암홈윈도우<br />대리점·가맹점 찾기</h3>
      <p ref={subRef} className="order-2 md:order-none md:col-start-1 md:row-start-2 -mt-3 md:mt-0 -mb-2 md:mb-0 text-[#999] text-[16px] md:text-[18px] leading-[26px] break-keep text-center md:text-left">본사 인증을 받은 공식 매장만 모았습니다.</p>
      {/* 지도 — 261210 휴대폰은 10% 작게(폭 90%, 최대 480→432px, 사용자 지시) */}
      <div
        ref={mapBoxRef}
        className={`order-3 md:order-none md:col-start-1 md:row-start-3 relative w-[90%] md:w-full max-w-[432px] mx-auto md:max-w-none select-none ${inView ? "fm-in" : ""} ${dropDone ? "fm-done" : ""}`}
        /* 확대 전에는 위아래 쓸기를 페이지 스크롤로 넘기고(pan-y), 확대한 뒤에는 지도가 손가락을 다 받는다 */
        style={{ aspectRatio: `${VIEW[2]} / ${VIEW[3]}`, touchAction: zoomed ? "none" : "pan-y" }}
        {...zoom.handlers}
      >
        {/* 확대했을 때만 칸 밖을 자른다 — 평소엔 맨 위 핀이 떨어지는 연출이 칸 위로 나가야 해서 열어 둔다 */}
        <div className={`absolute inset-0 rounded-2xl ${zoomed ? "overflow-hidden" : ""}`}>
        <div ref={zoomLayerRef} className="absolute inset-0" style={{ transform: viewCss(zoom.view), transformOrigin: "0 0", transition: zoom.busy ? "none" : ZOOM_EASE }}>
        {map && (
          <svg viewBox={VIEW.join(" ")} className="w-full h-full overflow-visible" role="img" aria-label={`전국 ${tabWord} 지도`}>
            <defs>
              {/* 윗면 원근감: 먼 북쪽은 밝은 회색 → 가까운 남쪽(남해안·제주)은 흰색.
                  화면 좌표 기준(userSpaceOnUse) — 북쪽 끝 y≈30, 남해안 y≈470 */}
              <linearGradient id="fm-top" gradientUnits="userSpaceOnUse" x1="0" y1="30" x2="0" y2="470">
                <stop offset="0" stopColor="#dcdce1" />
                <stop offset=".5" stopColor="#efeff2" />
                <stop offset="1" stopColor="#ffffff" />
              </linearGradient>
              <radialGradient id="fm-glow">
                <stop offset="0" stopColor="#ff2a2a" stopOpacity=".75" />
                <stop offset="1" stopColor="#ff2a2a" stopOpacity="0" />
              </radialGradient>
              <filter id="fm-shadow" x="-20%" y="-20%" width="140%" height="140%">
                <feGaussianBlur stdDeviation="9" />
              </filter>
              <path id="fm-land" d={map.land} />
            </defs>
            {/* 바닥 그림자 → 옆면(1px 씩 쌓은 두께) → 윗면 */}
            <use href="#fm-land" transform={`translate(0,${map.depth + 10})`} fill="#000" opacity=".55" filter="url(#fm-shadow)" />
            {Array.from({ length: map.depth }, (_, i) => {
              const n = map.depth - i; // 아래(두꺼운 쪽)부터 그린다
              const t = 1 - n / map.depth;
              const c = Math.round(141 + (201 - 141) * t);
              return <use key={n} href="#fm-land" transform={`translate(0,${n})`} fill={`rgb(${c},${c},${c + 6})`} />;
            })}
            <use href="#fm-land" fill="url(#fm-top)" />
            <path d={map.muniInner} fill="none" stroke="#e0e0e4" strokeWidth=".5" />
            <path d={map.provInner} fill="none" stroke="#c4c4cb" strokeWidth=".8" strokeLinejoin="round" />
            {map.labels
              .filter((l) => !/^(서울|인천|대전|광주|대구|울산|부산|세종)/.test(l.name))
              .map((l) => (
                <text key={l.name} x={l.x} y={l.y} textAnchor="middle" className="fill-[#8b8b93] font-semibold pointer-events-none" style={{ fontSize: 11 / Math.sqrt(zoom.view.z) }}>
                  {shortProv(l.name)}
                </text>
              ))}

            {[...pins].sort((a, b) => (a.f.id === selected ? 1 : 0) - (b.f.id === selected ? 1 : 0)).map(({ f, x, y, stack }) => {
              const on = selected === f.id;
              const inv = pinShrink(zoom.view.z); // 핀은 지도보다 덜 커진다 → 커지면서도 붙어 있던 핀이 벌어진다
              const order = orderOf.get(f.id) ?? 0; // 꽂히는 순서
              return (
                <g
                  key={f.id}
                  /* 같은 자리 핀을 옆으로 민 간격(PIN_GAP)도 핀과 같이 줄인다 */
                  transform={`translate(${x - stack * PIN_GAP * (1 - inv)},${y})`}
                  className="fm-pin cursor-pointer"
                  /* 지역을 고르면 다른 지역 핀은 흐리게 (눌러서 고를 수는 있다 — 그러면 필터가 풀린다) */
                  opacity={province && provinceOf(f) !== province ? 0.22 : 1}
                  style={{ transition: "opacity .25s", ["--d" as string]: `${-(((order + 1) * 0.37) % 2.6).toFixed(2)}s`, ["--i" as string]: order }}
                  onClick={() => pick(f, true)}
                >
                  <g style={{ transform: `scale(${inv})`, transformOrigin: "0 0", transition: ZOOM_EASE }}>
                  {/* 바닥(빛·파동·흰 점)은 핀이 꽂힌 뒤 퍼지며 나타난다 */}
                  <g className="fm-ground">
                    <ellipse className="fm-glow" rx="13" ry={13 * squash} fill="url(#fm-glow)" />
                    <ellipse className="fm-ripple" rx="9" ry={9 * squash} fill="none" stroke="#ff3b3b" strokeWidth={on ? 1.6 : 1.2} />
                    <ellipse rx="4.5" ry={4.5 * squash} fill="#fff" opacity=".95" />
                  </g>
                  {/* 핀 몸통 — 위에서 떨어져 꽂힌다 */}
                  <g className="fm-drop">
                  {/* 핀 크기 1.3배 (260928). CSS 애니메이션이 fm-drop 의 transform 을 쓰므로 크기는 안쪽 g 에서 */}
                  <g style={{ transform: `scale(${on ? PIN_SCALE_ON : PIN_SCALE})`, transformOrigin: "0 0", transition: "transform .28s cubic-bezier(.3,1.6,.5,1)" }}>
                  <path
                    d="M0,0 C-3,-7 -12,-12 -12,-22 A12,12 0 1 1 12,-22 C12,-12 3,-7 0,0Z"
                    fill={on ? "#D22727" : "#2a2a2e"}
                    stroke="#fff"
                    strokeWidth="1.2"
                    className="transition-colors"
                  />
                  {/* 손가락으로 집기 쉽게 — 핀 머리 둘레에 보이지 않는 누름 영역 */}
                  <circle cy="-19" r="17" fill="transparent" />
                  <circle cy="-22" r="7.5" fill="#fff" />
                  {/* 261207 핀 가운데는 로고의 시그니처 H — logo-gnb.svg 의 "HOME" 첫 글자 도형 그대로(오른쪽 위 붉은 조각 포함).
                      대리점·가맹점 핀 디자인을 통일했다(가맹점 호점 번호는 목록의 상호에 있다). 원 지름 15 안에 높이 약 9 로 가운데 맞춤 */}
                  <g transform="translate(0,-22) scale(.52) translate(-498.66,-380.63)" aria-hidden="true">
                    <polygon
                      fill="#2a2a2e"
                      points="502.35 378.79 494.96 378.79 494.96 372.02 491.48 372.02 491.48 389.24 494.96 389.24 494.96 381.8 502.35 381.8 502.35 389.24 505.84 389.24 505.84 376.45 502.35 376.45 502.35 378.79"
                    />
                    <rect fill="#f06466" x="502.35" y="372.02" width="3.48" height="2.91" />
                  </g>
                  </g>
                  </g>
                  </g>
                  <title>{f.name}</title>
                </g>
              );
            })}
          </svg>
        )}
        </div>
        </div>
        {map && selectedPin && <PinPlate pin={selectedPin} view={zoom.view} onClose={() => setSelected(null)} onCert={() => setCert(selectedPin.f)} />}
        {/* 확대 버튼 — 휴대폰에서만. PC 는 지도가 커서 핀을 집기 쉽다 */}
        {map && (
          <div className="md:hidden absolute right-0 bottom-3 z-10 flex flex-col rounded-xl overflow-hidden border border-[#4a4a50] bg-[#2b2b2d]/95 shadow-[0_6px_18px_rgba(0,0,0,.4)]">
            <button type="button" onClick={zoom.zoomIn} disabled={zoom.view.z >= ZOOM_MAX - 0.01} aria-label="지도 확대" className="w-10 h-10 flex items-center justify-center text-white disabled:text-[#666] active:bg-[#3b3b40] cursor-pointer disabled:cursor-default">
              <Plus className="w-[18px] h-[18px]" strokeWidth={2.4} aria-hidden="true" />
            </button>
            <span className="h-px bg-[#4a4a50]" aria-hidden="true" />
            <button type="button" onClick={zoom.zoomOut} disabled={zoom.view.z <= 1.01} aria-label="지도 축소" className="w-10 h-10 flex items-center justify-center text-white disabled:text-[#666] active:bg-[#3b3b40] cursor-pointer disabled:cursor-default">
              <Minus className="w-[18px] h-[18px]" strokeWidth={2.4} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {/* 목록 — PC 는 지도 오른쪽, 지도 높이에 맞춰 목록만 스크롤 */}
      <div className="order-4 md:order-none md:relative md:col-start-2 md:row-start-2 md:row-span-2">
        <div className="md:absolute md:inset-0 flex flex-col min-h-0">
        {/* 탭은 목록 칸 맨 위 — PC 는 지도 오른쪽, 휴대폰은 지도 아래(261209: 지도 위에 있던 것을 내림) */}
        {hasBoth && <div className="mb-3">{kindTabs}</div>}
        {/* 261207 지역 드롭다운 + 상호 검색창 */}
        <div className="flex gap-2 mb-3">
          <RegionSelect
            value={province}
            options={provinces.map((p) => p.name)}
            onChange={(v) => {
              setProvince(v);
              setSelected(null);
              listRef.current?.scrollTo({ top: 0 });
            }}
          />
          <div className="relative flex-1 min-w-0">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#777]" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tab === "all" ? "상호로 찾기" : tab === "dealer" ? "대리점명으로 찾기" : "가맹점명으로 찾기 (예: 3호점)"}
              aria-label={tab === "all" ? "대리점·가맹점 상호로 찾기" : `${tabWord}명으로 찾기`}
              className="w-full bg-[#2b2b2b] border border-[#3a3a3a] focus:border-[#666] outline-none text-[#eee] placeholder:text-[#777] rounded-xl pl-10 pr-4 py-3 md:py-2.5 text-[14px] md:text-[13px] [&::-webkit-search-cancel-button]:appearance-none"
            />
          </div>
        </div>
        <div ref={listRef} className="relative flex flex-col gap-2 max-h-[276px] md:max-h-none md:flex-1 md:min-h-0 overflow-y-auto pr-1 fm-scroll">
          {rows.length === 0 && (
            <div className="rounded-xl border border-dashed border-[#3a3a3a] px-4 py-8 text-center text-[13.5px] text-[#888] leading-[1.6]">
              조건에 맞는 {tab === "all" ? "곳" : tabWord}이 없습니다.
              <br />
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setProvince("");
                }}
                className="mt-2 text-[#ddd] font-semibold underline underline-offset-4 cursor-pointer"
              >
                전체 보기
              </button>
            </div>
          )}
          {rows.map((f) => (
            <button
              key={f.id}
              data-id={f.id}
              type="button"
              onClick={() => {
                setSelected(f.id);
                setCert(f);
              }}
              className={`group text-left rounded-xl border px-3.5 py-3 cursor-pointer transition-colors flex items-center gap-3 ${
                selected === f.id ? "border-[#D22727] bg-[#2f2626]" : "border-[#333] bg-[#2b2b2b] hover:border-[#555]"
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-[15px] font-bold text-white">{f.name}</span>
                  <BadgeCheck className="w-4 h-4 text-[#D22727] shrink-0" aria-label={`인증 ${kindLabel(f)}`} />
                  {f.region && <span className="ml-auto pl-2 shrink-0 text-[12px] font-semibold text-[#888]">{f.region}</span>}
                </div>
                {/* 전체 탭에서는 대리점인지 가맹점인지 카드에 적어 둔다(탭을 고르면 탭이 말해 주니 뺀다) */}
                <div className="flex items-center mt-0.5">
                  {f.bizNo && <p className="text-[12.5px] text-[#999] tabular-nums whitespace-nowrap">사업자등록번호 {f.bizNo}</p>}
                  {tab === "all" && <span className="ml-auto pl-2 shrink-0 text-[12px] font-semibold text-[#888]">{kindLabel(f)}</span>}
                </div>
              </div>
            </button>
          ))}
        </div>
        </div>
      </div>
      </div>

      <CertModal f={cert} onClose={() => setCert(null)} />
    </div>
  );
}

/** 시·도 — 카드 지역("경기 남양주" · "부산")의 첫 낱말 */
/** 261209 지역 고르기 — 브라우저 기본 선택 상자(운영체제 모양 목록) 대신 직접 그린 목록.
 *  칸을 누르면 아래로 펼쳐지고, 고른 지역은 붉은 체크로 표시한다. 바깥을 누르거나 Esc 로 닫힌다.
 *  키보드: ↑↓ 로 옮기고 Enter·Space 로 고른다(Home·End 는 처음·끝). 화면 낭독기에는 목록 상자(listbox)로 읽힌다. */
function RegionSelect({ value, options, onChange }: { value: string; options: string[]; onChange: (v: string) => void }) {
  const items = useMemo(() => [{ v: "", label: "전체 지역" }, ...options.map((o) => ({ v: o, label: o }))], [options]);
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0); // 키보드·마우스가 가리키는 항목
  const [up, setUp] = useState(false); //     아래에 자리가 없으면 위로 펼친다
  const boxRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const current = Math.max(0, items.findIndex((it) => it.v === value));

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  // 가리키는 항목이 목록 밖이면 보이게 민다
  useEffect(() => {
    if (open) listRef.current?.children[cursor]?.scrollIntoView({ block: "nearest" });
  }, [open, cursor]);

  const choose = (i: number) => {
    onChange(items[i].v);
    setOpen(false);
  };
  /* 펼칠 때 — 화면 아래 고정 상담 바(약 110px)에 가려질 것 같으면 위로 펼친다 */
  const show = () => {
    const r = boxRef.current?.getBoundingClientRect();
    if (r) {
      const need = Math.min(272, items.length * 40 + 10) + 8;
      const below = window.innerHeight - r.bottom - 110;
      setUp(below < need && r.top - 70 > below);
    }
    setCursor(current);
    setOpen(true);
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        show();
      }
      return;
    }
    const last = items.length - 1;
    if (e.key === "Escape") setOpen(false);
    else if (e.key === "ArrowDown") setCursor((c) => Math.min(last, c + 1));
    else if (e.key === "ArrowUp") setCursor((c) => Math.max(0, c - 1));
    else if (e.key === "Home") setCursor(0);
    else if (e.key === "End") setCursor(last);
    else if (e.key === "Enter" || e.key === " ") choose(cursor);
    else if (e.key === "Tab") return setOpen(false);
    else return;
    e.preventDefault();
  };

  return (
    <div ref={boxRef} className="relative shrink-0 w-[124px] md:w-[116px]">
      <button
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls="fm-region-list"
        aria-activedescendant={open ? `fm-region-${cursor}` : undefined}
        aria-label={`지역 고르기, 지금 ${items[current].label}`}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
        className={`w-full h-full flex items-center gap-1 bg-[#2b2b2b] border outline-none rounded-xl pl-4 pr-3 py-3 md:py-2.5 text-[14px] md:text-[13px] cursor-pointer transition-colors focus-visible:border-[#888] ${
          open ? "border-[#777]" : "border-[#3a3a3a] hover:border-[#555]"
        } ${value ? "text-white font-semibold" : "text-[#eee]"}`}
      >
        <span className="truncate">{items[current].label}</span>
        <ChevronDown className={`ml-auto shrink-0 w-4 h-4 text-[#999] transition-transform duration-200 ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {open && (
        <ul
          ref={listRef}
          id="fm-region-list"
          role="listbox"
          aria-label="지역"
          className={`fm-menu fm-scroll absolute left-0 right-0 z-30 max-h-[272px] ${up ? "bottom-full mb-1.5 fm-menu-up" : "top-full mt-1.5"} overflow-y-auto overscroll-contain rounded-xl border border-[#44444a] bg-[#2d2d30] p-1 shadow-[0_14px_36px_rgba(0,0,0,.5)]`}
        >
          {items.map((it, i) => {
            const on = i === current;
            return (
              <li
                key={it.v || "all"}
                id={`fm-region-${i}`}
                role="option"
                aria-selected={on}
                onPointerMove={() => setCursor(i)}
                onClick={() => choose(i)}
                className={`flex items-center h-10 md:h-9 pl-3 pr-2 rounded-lg whitespace-nowrap text-[14px] md:text-[13.5px] cursor-pointer select-none transition-colors ${
                  i === cursor ? "bg-[#3b3b40]" : ""
                } ${on ? "text-white font-bold" : "text-[#c9c9cf]"}`}
              >
                {it.label}
                {on && <Check className="ml-auto w-4 h-4 text-[#ff5a5a]" strokeWidth={2.6} aria-hidden="true" />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function provinceOf(f: Franchise): string {
  return (f.region ?? "").trim().split(/\s+/)[0] ?? "";
}
/** 드롭다운에 나오는 순서 (수도권 → 강원 → 충청 → 호남 → 영남 → 제주) */
const PROVINCE_ORDER = ["서울", "경기", "인천", "강원", "충북", "충남", "대전", "세종", "전북", "전남", "광주", "경북", "경남", "대구", "울산", "부산", "제주"];
/** 검색 비교용 — 띄어쓰기를 없애고 소문자로 */
const squeeze = (v: string) => v.replace(/\s+/g, "").toLowerCase();

/** 가맹점 인증서 — 본사 인증서 양식(franchise-cert-bg.webp, 1333×2000) 위에 글자를 얹는다.
 *  위치는 양식 이미지 기준 %(가로 1333, 세로 2000), 글자 크기는 인증서 폭에 비례(cqw) */
const CERT_CEO = "권오환"; // 본사 대표이사

function CertModal({ f, onClose }: { f: Franchise | null; onClose: () => void }) {
  useScrollLock(!!f);
  useEffect(() => {
    if (!f) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [f, onClose]);
  if (!f) return null;

  const field = "absolute left-[39%] right-[13.5%] -translate-y-1/2 text-left font-semibold text-[#495055] truncate";
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pb-[116px] md:pb-[150px]" role="dialog" aria-modal="true" aria-label={`${kindLabel(f)} 인증서`}>
      <div className="absolute inset-0 bg-black/65" onClick={onClose} />
      {/* 인증서 + 아래 닫기 버튼 (폭은 화면 높이에 맞춰 줄어든다: 버튼 높이 46px 을 빼고 계산) */}
      <div className="relative fm-cert flex flex-col gap-2.5" style={{ width: "min(100%, 460px, calc((100vh - 2rem - 150px - 46px) * 0.6665))" }}>
      <div
        className="relative shadow-2xl rounded-md bg-white font-['Nanum_Myeongjo','Noto_Serif_KR','Batang','AppleMyungjo',serif]"
        style={{ aspectRatio: "1333 / 2000", width: "100%", containerType: "inline-size" }}
      >
        {/* 261109 본사 도장을 양식 이미지에 합쳐 구웠다(도장 원본은 저장소에 없음, 지름 150px).
            쉽게 저장되지 않게 우클릭·끌어서 저장을 막는다 */}
        <img
          src={kindOf(f) === "dealer" ? dealerCertBg : certBg}
          alt={`청암홈윈도우 ${kindLabel(f)} 인증서`}
          className="absolute inset-0 w-full h-full rounded-md select-none pointer-events-none"
          draggable={false}
        />
        <div className="absolute inset-0" onContextMenu={(e) => e.preventDefault()} />

        {/* 상호 · 대표자 · 사업자등록번호 (양식의 세로 구분선 오른쪽) */}
        <p className={field} style={{ top: "43.8%", fontSize: "3.7cqw" }}>{f.name}</p>
        <p className={field} style={{ top: "49.5%", fontSize: "3.7cqw" }}>{maskName(f.rep)}</p>
        <p className={`${field} tabular-nums`} style={{ top: "55%", fontSize: "3.7cqw" }}>{f.bizNo}</p>


        {/* 대표이사 성명 — 서명선 위 */}
        <p className="absolute left-[42%] w-[22.6%] -translate-y-full text-center font-bold text-[#495055]" style={{ top: "85.3%", fontSize: "4.2cqw", letterSpacing: "0.35em", paddingLeft: "0.35em" }}>
          {CERT_CEO}
        </p>
      </div>
        <button type="button" onClick={onClose} className="self-center h-9 px-7 rounded-md bg-white text-[#333] text-[13.5px] font-bold hover:bg-[#f1f1f1] cursor-pointer transition-colors">
          닫기
        </button>
      </div>
    </div>
  );
}

/** 모바일 전용: 선택한 핀 위에 뜨는 정보 플레이트.
 *  좌우 끝 핀은 판이 화면 밖으로 안 나가게 옆으로 비키고, 지도 위쪽(북쪽) 핀은 판을 핀 아래에 띄운다 */
function PinPlate({ pin, view, onClose, onCert }: { pin: { f: Franchise; x: number; y: number; stack: number }; view: MapView; onClose: () => void; onCert: () => void }) {
  const { f, y } = pin;
  /* 261209 확대 반영 — 지도 좌표 → 지도 칸 안의 비율 → 확대·이동을 거친 화면 비율(× z + f).
     핀은 지도보다 덜 커지므로(pinShrink) 지도 단위로는 높이·옆 간격이 그만큼 줄어 있다. */
  const inv = pinShrink(view.z);
  const x = pin.x - pin.stack * PIN_GAP * (1 - inv);
  const sx = (v: number) => (((v - VIEW[0]) / VIEW[2]) * view.z + view.fx) * 100;
  const sy = (v: number) => (((v - VIEW[1]) / VIEW[3]) * view.z + view.fy) * 100;
  const leftPct = sx(x);
  const pinPct = sy(y);
  if (leftPct < 0 || leftPct > 100 || pinPct < 0 || pinPct > 100) return null; // 옮겨서 핀이 칸 밖이면 안내판도 없다
  const headTop = sy(y - (PIN_H * PIN_SCALE_ON + 6) * inv); // 핀 머리 위
  const below = headTop < 24;                               // 위에 공간이 없으면 아래로
  const topPct = below ? sy(y + 10 * inv) : headTop;
  const shift = leftPct < 30 ? 18 : leftPct > 70 ? 82 : 50; // 판 안에서 꼬리 위치(%)
  return (
    <div
      key={f.id}
      className="md:hidden absolute z-10 w-[244px] fm-plate"
      style={{ left: `${leftPct}%`, top: `${topPct}%`, transform: `translate(-${shift}%, ${below ? "0" : "-100%"})` }}
    >
      <div className="relative bg-white rounded-xl shadow-[0_8px_24px_rgba(0,0,0,.35)] px-3 py-3 text-left">
        <button type="button" onClick={onClose} aria-label="닫기" className="absolute top-1 right-1 w-7 h-7 flex items-center justify-center text-[#999] text-[18px] leading-none cursor-pointer">×</button>
        <div className="flex items-center gap-2.5 pr-5">
          <div className="min-w-0">
            <p className="text-[14px] font-extrabold text-[#222] truncate">{f.name}</p>
            {f.bizNo && <p className="text-[11.5px] text-[#888] tabular-nums whitespace-nowrap">사업자등록번호 {f.bizNo}</p>}
          </div>
        </div>
        <button type="button" onClick={onCert} className="mt-2.5 w-full h-[34px] rounded-lg bg-[#222] text-white text-[12.5px] font-bold flex items-center justify-center gap-1 cursor-pointer">
          <BadgeCheck className="w-3.5 h-3.5" /> 인증서 보기
        </button>
        {/* 꼬리 — 판이 핀 위면 아래쪽, 핀 아래면 위쪽 */}
        <span className={`absolute ${below ? "-top-[6px]" : "-bottom-[6px]"} w-3 h-3 bg-white rotate-45 -translate-x-1/2`} style={{ left: `${shift}%` }} />
      </div>
    </div>
  );
}
