import { ChevronRight } from "lucide-react";

/**
 * 그린리모델링·BRP 전용 랜딩(/green/)으로 보내는 얇은 띠배너 (261216).
 *
 * 그린·BRP 문의는 메인 접수에 선택지를 늘리지 않고, 이벤트처럼 전용 랜딩으로 뺀다.
 * 메인에서는 이 띠 하나로만 연결한다. 자격 확인·설명·접수는 전부 랜딩 쪽에서 한다.
 *
 * /green/ 은 public/green 정적 폴더라 SPA 라우터가 아니라 일반 링크로 넘어간다.
 * 문구는 두 제도 모두 접수 기간이 열려 있지 않을 수 있어 "신청" 대신 "대상 확인" 으로 둔다.
 */
const GREEN_LANDING = "/green/";

/**
 * PC 에서 좌우 끝을 바로 위 이벤트 배너의 내용 상자(왼쪽 유리 카드 왼끝 ~ 오른쪽 영상 오른끝)에 맞춘다.
 * 이벤트 배너 PC 그림은 폭 max(100%,1700px)·최대 2716px 로 가운데 정렬되고,
 * 내용 상자는 그 그림 폭의 30.52% ~ 69.48% (가운데 기준 38.96%) 다. EventPromoBanner 의 PC_VIDEO_BOX 참고.
 * 이벤트 배너를 바꾸면 이 값도 같이 고친다.
 */
const PC_LINE = "md:w-[calc(min(max(100%,1700px),2716px)*0.3896)]";

export function GreenLoanStrip() {
  return (
    <section className="w-full bg-[#eef5ef] border-y border-[#dbe8dd]">
      <a
        href={GREEN_LANDING}
        className={`group mx-auto px-[6%] md:px-0 ${PC_LINE} py-3.5 md:py-4 flex items-center gap-3 md:gap-4 no-underline`}
      >
        {/* 모바일은 뱃지를 본문 위로 올린다. sm 부터 옆으로. */}
        <span className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3 md:gap-4">
          <span className="self-start sm:self-auto shrink-0 rounded-full bg-[#2f6b45] text-white text-[11px] md:text-[12px] font-bold px-2.5 py-1 leading-none">
            정부지원제도
          </span>
          <span className="min-w-0 text-[17px] sm:text-[14px] md:text-[16px] font-bold sm:font-semibold text-[#1f3527] leading-snug break-keep whitespace-nowrap sm:whitespace-normal">
            {/* 모바일은 글자를 키워 한 줄로 — 짧은 문구를 따로 둔다 */}
            <span className="sm:hidden">그린리모델링·BRP 지원 대상일까요?</span>
            <span className="hidden sm:inline">창호 교체, 그린리모델링·BRP 지원 대상인지 확인해 보세요</span>
            <span className="hidden min-[1800px]:inline font-normal text-[#4d6655]"> · 이자 지원, 저금리 융자</span>
          </span>
        </span>
        <span className="shrink-0 inline-flex items-center gap-0.5 text-[13px] md:text-[14px] font-bold text-[#2f6b45] group-hover:gap-1.5 transition-all">
          <span className="hidden sm:inline">지원대상 확인</span>
          <ChevronRight className="w-4 h-4" aria-hidden />
        </span>
      </a>
    </section>
  );
}
