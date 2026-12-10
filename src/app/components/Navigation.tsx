import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { useNavigate, useLocation } from "react-router";
import { Phone, Handshake } from "lucide-react";
import { ConsultationModal } from "./ConsultationModal";
import {
  closeConsultBar,
  openConsultBar,
  useConsultBarEntry,
  useConsultBarOpen,
} from "@/lib/consultBar";
import { useDday } from "@/lib/dday";
import { scrollToSection as scrollToEl } from "@/lib/scrollToSection";
import logo from "@/assets/logo-gnb.svg";
import { useScrollLock } from "@/lib/useScrollLock";

interface NavigationProps {
  onMenuClick?: () => void;
}

/* 화면에 나오는 순서와 같아야 한다 — 현재 섹션 감지가 뒤에서부터 "화면 가운데를 지난 첫 섹션" 을 찾는다.
   260911 통합안: 강화유리가 히어로 바로 다음(why-basic "강화유리가 드물었던 이유")으로 올라왔다.
   그 아래 강화유리 본문(01~06)·번호 접수까지 따로 항목이 없으므로 이벤트 배너 전까지 "강화유리" 가 켜진다.
   예전 자리(자재품질 ~ 단열유리 사이, id "tempered")의 티저 섹션은 통합안에서 빠졌다. */
const sections = [
  { id: "hero", label: "처음으로" },
  { id: "why-basic", label: "강화유리" },
  { id: "event", label: "이벤트" },
  { id: "awards", label: "수상내역" },
  { id: "production", label: "자동화 제조 공장" },
  { id: "brands", label: "취급 브랜드" },
  { id: "materials", label: "자재품질" },
  { id: "glass", label: "단열유리" },
  { id: "safety", label: "방충망" },
  { id: "installation", label: "원데이 시공" },
  { id: "warranty", label: "업계 최장 15년 보증" },
  /* 261209 — 15년 보증 섹션 안에 있는 지도·목록을 메뉴에서는 따로 한 섹션으로 친다(화면은 그대로 한 섹션).
     id 는 FranchiseMap 의 바깥 칸. 운영에서 목록이 비어 그 칸이 없으면 누를 때 15년 보증으로 간다(scrollToSection) */
  { id: "franchise-list", label: "대리점·가맹점 찾기" },
  { id: "review", label: "시공 후기" },
  { id: "corporate", label: "사회공헌활동" },
];

// 데스크톱 GNB 메뉴 항목
// type 'section' = 같은 페이지 앵커 스크롤, type 'route' = 별도 페이지 이동
type DesktopMenuItem =
  | { type: "section"; id: string; label: string }
  | { type: "route"; href: string; label: string };

// 시공후기 운영 토글 — docs/REVIEW_GO_LIVE.md 참조
// OFF: GNB 메뉴 + /review 리스트/상세 페이지 숨김 (작성 진입은 EventSection 의 CTA로 살아있음)
// ON : VITE_REVIEW_SECTION_LIVE=1
const REVIEW_LIVE = import.meta.env.VITE_REVIEW_SECTION_LIVE === "1";

// 260714 상단 메뉴 개편: 이벤트·제작공장·15년보증·시공후기·FAQ 5개 균등 정렬 (+파트너스)
// 260715 AS접수 복원: 개편 때 데스크톱 GNB에서 누락된 것 FAQ 오른쪽 끝에 재추가 (부사장님 지시)
const desktopMenuItems: DesktopMenuItem[] = [
  { type: "section", id: "event", label: "이벤트" },
  { type: "section", id: "production", label: "제작공장" },
  { type: "section", id: "warranty", label: "15년보증" },
  { type: "section", id: "franchise-list", label: "대리점·가맹점 찾기" }, // 261209
  ...(REVIEW_LIVE
    ? [{ type: "section" as const, id: "review", label: "시공후기" }]
    : []),
  { type: "route", href: "/faq", label: "FAQ" },
  { type: "route", href: "/as", label: "AS접수" },
];

export function Navigation({ onMenuClick }: NavigationProps) {
  const navigate = useNavigate();
  const dday = useDday(); // 종료일은 src/lib/dday.ts 의 PROMO_END 한 곳에서 관리
  const location = useLocation();
  const [showNav, setShowNav] = useState(true);
  /* 261209 — 직전 스크롤 위치는 state 가 아니라 ref. state 면 스크롤 한 프레임마다 메뉴 전체가 다시 그려지고
     스크롤 감지도 매번 떼었다 붙였다 해서 휴대폰에서 버벅였다. */
  const lastScrollY = useRef(0);
  const [activeSection, setActiveSection] = useState("hero");
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isEstimateModalOpen, setIsEstimateModalOpen] = useState(false);
  const [isNavigating, setIsNavigating] = useState(false);
  /* 접수 바는 화면에 하나뿐이다 — 히어로 버튼으로도 같은 바가 열린다.
     상태는 lib/consultBar.ts 에 있고, 그리는 건 여기(GNB)가 맡는다. */
  const isConsultationOpen = useConsultBarOpen();
  const consultEntry = useConsultBarEntry();

  // GNB가 숨겨지면 상담 모달도 닫기
  useEffect(() => {
    if (!showNav) {
      closeConsultBar();
    }
  }, [showNav]);

  /* 260911 — 접수 바가 열리면 GNB 를 다시 내린다.
     바는 GNB 가 보일 때만 그려진다(아래 isOpen={showNav && …}). 그래서 아래로 스크롤해
     GNB 가 접힌 상태에서 다른 버튼(히어로 스크롤 스토리 끝의 CTA 등)으로 열면
     "열림" 상태인데 화면에는 아무것도 안 뜨는 버그가 있었다.
     기준 스크롤 위치도 지금 자리로 맞춰, 열자마자 숨김 판정이 다시 걸리지 않게 한다.
     열린 뒤 아래로 스크롤하면 전처럼 GNB 와 함께 닫힌다. */
  useEffect(() => {
    if (!isConsultationOpen) return;
    setShowNav(true);
    lastScrollY.current = window.scrollY;
  }, [isConsultationOpen]);

  /* 261210 팝업이 떠 있는 동안 뒤 페이지 스크롤 잠금(사용자 지시: 모달 뜨면 뒤 스크롤 전부 막기) */
  useScrollLock(isMobileMenuOpen);
  // 모바일 사이드 메뉴 열려있는 동안 body 스크롤 잠금
  // (iOS Safari scroll chaining + 메뉴 바깥 터치 둘 다 차단)
  useEffect(() => {
    if (isMobileMenuOpen) {
      document.body.style.overflow = 'hidden';
      document.body.style.touchAction = 'none';
    } else {
      document.body.style.overflow = '';
      document.body.style.touchAction = '';
    }
    return () => {
      document.body.style.overflow = '';
      document.body.style.touchAction = '';
    };
  }, [isMobileMenuOpen]);

  useEffect(() => {
    // EstimateModal 상태 감지
    const checkModalState = () => {
      const isOpen = document.body.hasAttribute("data-estimate-modal-open");
      setIsEstimateModalOpen(isOpen);
    };

    // 초기 체크
    checkModalState();

    // MutationObserver로 attribute 변화 감지
    const observer = new MutationObserver(checkModalState);
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ["data-estimate-modal-open"],
    });

    return () => observer.disconnect();
  }, []);

  /* 스크롤 감지 — 261209 휴대폰 버벅임 정리.
     예전: 매 프레임 메뉴 다시 그리기(직전 위치 state) + 섹션 20여 개 getBoundingClientRect.
     히어로가 같은 프레임에 모양을 바꾼 직후에 위치를 재면 브라우저가 긴 페이지 전체 배치를 그 자리에서
     다시 계산해야 해서(강제 레이아웃) 휴대폰에서 프레임이 밀렸다.
     지금: 섹션 위치는 페이지 높이가 바뀔 때만 재 두고(문서 기준 top), 스크롤 땐 숫자 비교만 한다.
     show/active 는 값이 바뀔 때만 set 한다. */
  const isNavigatingRef = useRef(isNavigating);
  isNavigatingRef.current = isNavigating;
  const showNavRef = useRef(showNav); // 다른 곳(상담창 열기)에서 바꾼 값도 따라가게
  showNavRef.current = showNav;
  useEffect(() => {
    let ticking = false;
    let tops: { id: string; top: number }[] = [];
    let heroBottom = -1;
    let active = "hero";
    const measure = () => {
      const y = window.scrollY;
      tops = sections
        .map(({ id }) => {
          const el = document.getElementById(id);
          return el ? { id, top: el.getBoundingClientRect().top + y } : null;
        })
        .filter((v): v is { id: string; top: number } => !!v);
      const heroEl = window.location.pathname === "/" ? document.getElementById("hero") : null;
      heroBottom = heroEl ? heroEl.getBoundingClientRect().bottom + y : -1;
    };
    measure();
    const ro = new ResizeObserver(() => measure());
    ro.observe(document.body);

    const update = () => {
      const y = window.scrollY;
      /* 260917 — 히어로(스크롤 스토리)가 화면 맨 위를 덮고 있는 동안은 GNB 를 숨기지 않는다.
         히어로 아래끝이 GNB 높이(약 71px)보다 아래에 있으면 "히어로 안" 으로 본다.
         히어로를 지나 본문으로 가면 원래 규칙(내리면 숨김·올리면 보임)을 따른다. */
      const shown = showNavRef.current;
      let show = shown;
      if (heroBottom - y > 80) show = true;
      else if (!isNavigatingRef.current) show = !(y > lastScrollY.current && y > 100);
      if (show !== shown) {
        showNavRef.current = show;
        setShowNav(show);
      }
      lastScrollY.current = y;

      // 현재 활성 섹션 — 화면 가운데를 지난 섹션 중 가장 마지막 것
      const mid = y + window.innerHeight / 2;
      let cur = "hero";
      for (let i = tops.length - 1; i >= 0; i--) {
        if (tops[i].top <= mid) {
          cur = tops[i].id;
          break;
        }
      }
      if (cur !== active) {
        active = cur;
        setActiveSection(cur);
      }
      ticking = false;
    };
    const handleScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(update);
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      ro.disconnect();
      window.removeEventListener("scroll", handleScroll);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const scrollToSection = (id: string) => {
    // 메인 페이지가 아닌 곳에 있으면 메인으로 이동 후 스크롤
    if (window.location.pathname !== '/') {
      sessionStorage.setItem('hw_scroll_to', id);
      navigate('/');
      setIsMobileMenuOpen(false);
      return;
    }
    const element = document.getElementById(id) ?? (id === "franchise-list" ? document.getElementById("warranty") : null);
    if (element) {
      // 260928 — 가는 도중 위쪽 이미지가 불러와져 목표가 밀려도 끝까지 따라간다 (가끔 원데이에서 멈추던 문제)
      // 지도 칸은 위 여백이 없어서(섹션 중간) 상단 메뉴 높이만큼 띄워 맞춘다
      scrollToEl(element, { offset: element.id === "franchise-list" ? 88 : 0 });
      // 모바일 메뉴 닫기
      setIsMobileMenuOpen(false);
      // 네비게이션 중복 방지
      setIsNavigating(true);
      setTimeout(() => setIsNavigating(false), 3000);
    }
  };

  const goToRoute = (href: string) => {
    setIsMobileMenuOpen(false);
    navigate(href);
  };

  return (
    <>
      {/* 데스크톱 GNB */}
      <AnimatePresence>
        {showNav && (
          <motion.nav
            initial={{ y: -100 }}
            animate={{ y: 0 }}
            exit={{ y: -100 }}
            transition={{ duration: 0.3, ease: "easeInOut" }}
            className="hidden min-[1550px]:block fixed top-0 left-0 right-0 z-50 bg-white/95 border-b border-[#eaeaea] shadow-sm"
          >
            <div className="max-w-screen-xl mx-auto px-6 md:px-10">
              <div className="flex items-center justify-between h-[70px]">
                {/* 로고 */}
                <button
                  onClick={() => scrollToSection("hero")}
                  className="flex items-center hover:opacity-80 transition-opacity cursor-pointer"
                >
                  {/* 심볼 + 2줄 워드마크가 한 덩어리인 CI(비율 3.41).
                      HOME 글자가 이전 CI 의 워드마크와 같은 크기로 보이는 높이다. */}
                  <img src={logo} alt="청암홈윈도우" className="h-[34px] w-auto" loading="lazy" decoding="async" />
                </button>

                {/* 메뉴 항목 — 로고~버튼 사이 균등 간격 (260714) */}
                <div className="flex-1 flex items-center justify-evenly gap-2 px-4 md:px-8">
                  {desktopMenuItems.map((item) => {
                    if (item.type === "route") {
                      return (
                        <button
                          key={item.href}
                          onClick={() => goToRoute(item.href)}
                          className="text-[15px] font-medium transition-all text-[#666] hover:text-[#333] cursor-pointer"
                        >
                          {item.label}
                        </button>
                      );
                    }
                    return (
                      <button
                        key={item.id}
                        onClick={() => scrollToSection(item.id)}
                        className={`text-[15px] font-medium transition-all relative group ${
                          activeSection === item.id
                            ? "text-[#d22727]"
                            : "text-[#666] hover:text-[#333] cursor-pointer"
                        }`}
                      >
                        {item.label}
                        {/* 활성 상태 밑줄 */}
                        {activeSection === item.id && (
                          <motion.div
                            layoutId="desktopActiveMenu"
                            className="absolute -bottom-[23px] left-0 right-0 h-[3px] bg-[#d22727]"
                            initial={false}
                            transition={{ type: "spring", stiffness: 300, damping: 30 }}
                          />
                        )}
                      </button>
                    );
                  })}

                  {/* 대리점 문의 — 별도 정적 사이트(public/franchise)라 SPA 라우터가 아니라 하드 네비게이션으로 이동한다 */}
                  <button
                    onClick={() => { window.location.href = "/franchise"; }}
                    className="flex items-center gap-1.5 text-[#1f6fff] hover:underline transition cursor-pointer"
                  >
                    <Handshake className="w-4 h-4" />
                    <span className="font-semibold whitespace-nowrap text-[14.5px]">
                      대리점 문의
                    </span>
                  </button>
                </div>

                {/* 무료상담 전화번호 (단독 우측 CTA) — 재클릭 시 닫힘 (토글) */}
                <button
                  /* 토글이되, "GNB 가 연 바"에 대해서만이다.
                     바는 하나뿐이라 그냥 토글로 두면 히어로가 띄운 폼을 GNB 버튼이
                     닫아 버린다. 서로 다른 버튼이니 남이 연 건 건드리지 않는다.
                     (열려 있을 때 openConsultBar 는 아무 일도 안 한다 → 그대로 유지) */
                  onClick={() =>
                    isConsultationOpen && consultEntry === "GNB"
                      ? closeConsultBar()
                      : openConsultBar("GNB")
                  }
                  className="flex items-center gap-2 bg-[#d22727] text-white px-5 py-2.5 rounded-full hover:bg-[#b81f1f] transition-colors cursor-pointer"
                >
                  <Phone className="w-5 h-5" />
                  <span className="font-medium whitespace-nowrap text-[16px]">
                    무료상담접수 : 1661-4830
                  </span>
                </button>
              </div>
            </div>
          </motion.nav>
        )}
      </AnimatePresence>

      {/* 데스크톱 상담 모달 */}
      <ConsultationModal
        isOpen={showNav && isConsultationOpen}
        onClose={closeConsultBar}
        variant="top"
        entry={consultEntry}
      />

      {/* 모바일 네비게이션 */}
      <AnimatePresence>
        {showNav && (
          <motion.nav
            initial={{ y: -100 }}
            animate={{ y: 0 }}
            exit={{ y: -100 }}
            transition={{ duration: 0.3, ease: "easeInOut" }}
            className="min-[1550px]:hidden fixed top-0 left-0 right-0 z-50 bg-white/95 border-b border-[#eaeaea] shadow-sm"
          >
            <div className="flex items-center justify-between h-[60px] px-6">
              {/* 로고 */}
              <button
                onClick={() => scrollToSection("hero")}
                className="flex items-center"
              >
                <img src={logo} alt="청암홈윈도우" className="h-[28px] w-auto" loading="lazy" decoding="async" />
              </button>

              {/* 햄버거/X 버튼 */}
              <button
                onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                className="w-10 h-10 flex items-center justify-center rounded-lg active:bg-[#f8f8f8] transition-colors relative"
              >
                {/* 햄버거 -> X 애니메이션 */}
                <div className="relative w-6 h-5 flex flex-col justify-center gap-1.5">
                  <motion.span
                    animate={{
                      rotate: isMobileMenuOpen ? 45 : 0,
                      y: isMobileMenuOpen ? 8 : 0,
                    }}
                    transition={{ duration: 0.3 }}
                    className="w-full h-0.5 bg-[#333] rounded-full origin-center"
                  />
                  <motion.span
                    animate={{
                      opacity: isMobileMenuOpen ? 0 : 1,
                    }}
                    transition={{ duration: 0.2 }}
                    className="w-full h-0.5 bg-[#333] rounded-full"
                  />
                  <motion.span
                    animate={{
                      rotate: isMobileMenuOpen ? -45 : 0,
                      y: isMobileMenuOpen ? -8 : 0,
                    }}
                    transition={{ duration: 0.3 }}
                    className="w-full h-0.5 bg-[#333] rounded-full origin-center"
                  />
                </div>
              </button>
            </div>
          </motion.nav>
        )}
      </AnimatePresence>

      {/* 모바일 사이드 메뉴 */}
      <AnimatePresence>
        {isMobileMenuOpen && (
          <>
            {/* 반투명 오버레이 (30%) */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3 }}
              onClick={() => setIsMobileMenuOpen(false)}
              className="min-[1550px]:hidden fixed inset-0 bg-black/50 z-[60]"
            />

            {/* 메뉴 패널 (70%) */}
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 30, stiffness: 300 }}
              className="min-[1550px]:hidden fixed right-0 top-0 bottom-0 w-[70%] max-w-[420px] bg-white z-[70] shadow-2xl overflow-y-auto overscroll-contain"
            >
              {/* 메뉴 헤더 — 제목 오른쪽 빈자리에 프로모션 배지 하나.
                  패널이 좁아(70%, 375px 기준 263px) 문구와 D-day 를 한 알약에 담고
                  글자를 11px 로 잡아야 "메뉴" 옆 한 줄에 들어간다.
                  350px 미만(구형 소형기기)에서는 글자와 좌우 여백을 한 단계 줄여 맞춘다. */}
              <div className="sticky top-0 bg-white border-b border-[#eaeaea] px-6 py-4 z-10 flex items-center gap-2">
                <h2 className="text-lg font-bold text-[#333] shrink-0">메뉴</h2>
                <button
                  type="button"
                  onClick={() => scrollToSection("event")}
                  className="ml-auto shrink-0 inline-flex items-center gap-1.5 bg-[#d22727] rounded-full px-2 min-[350px]:px-2.5 py-1 text-[10px] min-[350px]:text-[11px] font-bold text-white whitespace-nowrap cursor-pointer active:opacity-80 transition-opacity"
                  aria-label="강화유리 이벤트 보기"
                >
                  {/* 260917 이벤트버전 — 추석맞이 할인 → 강화유리 무상 업그레이드 이벤트 (마감 10/31)
                      261030 상시 이벤트로 — 종료일이 없으면 D-day 대신 "진행중" */}
                  {dday ? (
                    <>
                      강화유리 이벤트 마감
                      <span className="font-extrabold tabular-nums">{dday}</span>
                    </>
                  ) : (
                    "강화유리 이벤트 진행중"
                  )}
                </button>
              </div>

              {/* 메뉴 아이템 리스트 */}
              <div className="py-4">
                {sections.map(({ id, label }, index) => (
                  <motion.button
                    key={id}
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: index * 0.03, duration: 0.3 }}
                    onClick={() => scrollToSection(id)}
                    className={`w-full text-left px-6 py-4 border-l-4 transition-all ${
                      activeSection === id
                        ? "border-[#d22727] bg-[#d22727]/5 text-[#d22727] font-bold"
                        : "border-transparent text-[#666] active:bg-[#f8f8f8]"
                    }`}
                  >
                    <span className="text-[15px]">{label}</span>
                  </motion.button>
                ))}

                {/* 시공후기 페이지 — REVIEW_LIVE flag 켤 때만 노출 */}
                {REVIEW_LIVE && (
                  <motion.button
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: sections.length * 0.03, duration: 0.3 }}
                    onClick={() => goToRoute('/review')}
                    className="w-full text-left px-6 py-4 border-l-4 border-transparent text-[#666] active:bg-[#f8f8f8] mt-2 border-t border-[#eee] pt-5"
                  >
                    <span className="text-[15px] font-semibold">시공 후기</span>
                  </motion.button>
                )}

                {/* 260503: Cloudflare 이관 완료 후 재개 */}
                <motion.button
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: (sections.length + 1) * 0.03, duration: 0.3 }}
                  onClick={() => goToRoute('/as')}
                  className={`w-full text-left px-6 py-4 border-l-4 border-transparent text-[#666] active:bg-[#f8f8f8] ${REVIEW_LIVE ? '' : 'mt-2 border-t border-[#eee] pt-5'}`}
                >
                  <span className="text-[15px] font-semibold">AS 접수</span>
                </motion.button>

                {/* FAQ — 업체 선택 가이드 (260714 신설, 데스크톱 메뉴와 동일) */}
                <motion.button
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: (sections.length + 2) * 0.03, duration: 0.3 }}
                  onClick={() => goToRoute('/faq')}
                  className="w-full text-left px-6 py-4 border-l-4 border-transparent text-[#666] active:bg-[#f8f8f8]"
                >
                  <span className="text-[15px] font-semibold">FAQ</span>
                </motion.button>

                {/* 대리점 문의 — 별도 정적 사이트(public/franchise)라 SPA 라우터가 아니라 하드 네비게이션으로 이동한다 */}
                <motion.button
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: (sections.length + 2) * 0.03, duration: 0.3 }}
                  onClick={() => { setIsMobileMenuOpen(false); window.location.href = "/franchise"; }}
                  className="w-full text-left px-6 py-4 border-l-4 border-transparent text-[#333] active:bg-[#f8f8f8] mt-2 border-t border-[#eee] pt-5 flex items-center gap-2"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-[#1f6fff]" />
                  <span className="text-[15px] font-semibold">대리점 문의</span>
                </motion.button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* PC 섹션 인디케이터 */}
      <AnimatePresence>
        {/* 히어로부터 상시 노출 (260714 — 부사장님 지시). 메인 페이지 전용 목차라 '/' 에서만 */}
        {location.pathname === "/" && !isEstimateModalOpen && (
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            transition={{ duration: 0.4 }}
            className="hidden min-[1550px]:block fixed left-8 top-1/2 -translate-y-1/2 z-[9999]"
          >
            <div className="flex flex-col gap-3 items-start relative">
              {/* 연결선 */}
              <div className="absolute left-[7px] top-[4px] bottom-[4px] w-[2px] bg-[#e0e0e0] -z-10" />

              {sections.map(({ id, label }) => (
                <button
                  key={id}
                  onClick={() => scrollToSection(id)}
                  className="group flex flex-row-reverse items-center gap-3 relative"
                >
                  {/* 섹션 라벨 - 항상 표시 */}
                  <span
                    className={`text-[13px] whitespace-nowrap transition-all duration-300 text-left ${
                      activeSection === id
                        ? "text-[#d22727] font-bold"
                        : "text-[#bbb] font-normal group-hover:text-[#666] cursor-pointer"
                    }`}
                  >
                    {label}
                  </span>

                  {/* 인디케이터 점 */}
                  <div className="relative flex items-center justify-center w-4 h-4">
                    {/* 실제 점 */}
                    <div
                      className={`relative z-10 transition-all duration-300 rounded-full ${
                        activeSection === id
                          ? "w-3 h-3 bg-[#d22727]"
                          : "w-2 h-2 bg-[#ccc] group-hover:bg-[#999]"
                      }`}
                    />
                    
                    {/* 활성화 하이라이트 효과 */}
                    {activeSection === id && (
                      <motion.div
                        layoutId="activeIndicator"
                        className="absolute inset-0 bg-[#d22727]/20 rounded-full z-0"
                        initial={false}
                        transition={{ type: "spring", stiffness: 300, damping: 30 }}
                      />
                    )}
                  </div>
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}