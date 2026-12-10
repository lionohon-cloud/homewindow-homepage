import { motion } from "motion/react";
import { MoveHorizontal } from "lucide-react";
import { useRef, useState } from "react";
import { useCompareDrag } from "@/lib/useCompareDrag";
import normalNetImage from "figma:asset/4159d646b2a30533f2a364fc900f770ac476620e.webp";
import safetyNetCompareImage from "figma:asset/82cf8e9dee5ab3705f7f4c0d5b273aa39f4d363d.webp";

function NetComparisonSlider() {
  const [position, setPosition] = useState(50);
  /* 261207 — 예전엔 투명한 range 입력이 사진 전체를 덮고 touch-none 이라, 사진 위에서는 페이지가 안 내려가고
     닿은 자리로 막대가 튀었다. 이제 터치는 막대를 잡고 가로로 밀 때만 움직인다(useCompareDrag). */
  const rootRef = useRef<HTMLDivElement>(null);
  const { rootProps, grabProps } = useCompareDrag(rootRef, setPosition);

  return (
    <div
      ref={rootRef}
      className="relative w-full h-[250px] md:h-[350px] rounded-xl overflow-hidden shadow-lg border border-[#eee] select-none mb-4"
      {...rootProps}
    >
      {/* Base Layer: 일반 방충망 (왼쪽) — 라벨이 오른쪽 레이어 위로 새어 나오지 않게 같은 기준선으로 클립 */}
      <div
        className="absolute inset-0 flex"
        style={{ clipPath: `polygon(0 0, ${position}% 0, ${position}% 100%, 0 100%)` }}
      >
        <img
          src={normalNetImage}
          alt="일반 방충망"
          className="absolute w-full object-cover max-w-none h-[calc(100%+80px)] top-[-80px] translate-y-[80px] md:h-[calc(100%+280px)] md:top-[-280px] md:translate-y-[280px]"
          loading="lazy"
          decoding="async"
        />
        {/* Overall darken overlay - 10% */}
        <div className="absolute inset-0 bg-black/30" />
        {/* Gradient overlay - bottom 30% only */}
        <div className="absolute inset-0" style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.7) 0%, transparent 30%)' }} />
        <div className="absolute left-4 bottom-4 z-10 text-white drop-shadow-md">
          <p className="text-[16px] md:text-[18px] font-bold">일반 방충망</p>
        </div>
      </div>
      
      {/* Overlay Layer: 안전방충망 (오른쪽) */}
      <div 
        className="absolute inset-0 overflow-hidden"
        style={{ clipPath: `polygon(${position}% 0, 100% 0, 100% 100%, ${position}% 100%)` }}
      >
        <img src={safetyNetCompareImage} alt="안전방충망" className="absolute inset-0 w-full h-full object-cover" loading="lazy" decoding="async" />
        {/* Gradient overlay - bottom 30% only */}
        <div className="absolute inset-0" style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.7) 0%, transparent 30%)' }} />
        <div className="absolute right-4 bottom-4 z-10 text-white drop-shadow-md">
          <p className="text-[16px] md:text-[18px] font-bold text-[#fff]">청암홈윈도우 안전방충망</p>
        </div>
      </div>

      {/* Slider Divider Line */}
      <div 
        className="absolute top-0 bottom-0 w-1 bg-white drop-shadow-sm pointer-events-none"
        style={{ left: `calc(${position}% - 2px)` }}
      >
        {/* Custom Thumb */}
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-8 md:w-10 md:h-10 bg-white rounded-full shadow-[0_2px_8px_rgba(0,0,0,0.3)] flex items-center justify-center pointer-events-none">
          <MoveHorizontal size={20} color="#d22727" />
        </div>
      </div>
      
      {/* 잡는 띠 — 막대를 따라다니는 폭 48px 투명 영역. 터치는 여기서만 시작한다 */}
      <div
        data-slider-grab
        aria-hidden="true"
        className="absolute top-0 bottom-0 w-12 -translate-x-1/2 z-20 cursor-ew-resize"
        {...grabProps}
        style={{ ...grabProps.style, left: `${position}%` }}
      />

      {/* 키보드·스크린리더용 — 화면에는 안 보이고 포인터도 받지 않는다 */}
      <input
        type="range"
        min={0}
        max={100}
        value={Math.round(position)}
        aria-label="안전방충망 비교"
        onChange={(e) => setPosition(Number(e.target.value))}
        className="sr-only"
      />
    </div>
  );
}

export function SafetyNetSection() {
  return (
    <section className="w-full py-16 md:py-24 bg-white">
      <div className="max-w-screen-md mx-auto">
        {/* Keyword */}
        <motion.p
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-200px" }}
          transition={{ duration: 0.5 }}
          className="px-6 md:px-10 text-[#999] text-[16px] font-medium mb-3"
        >안전방충망</motion.p>

        {/* Main Title */}
        <motion.h2
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-200px" }}
          transition={{ duration: 0.5, delay: 0.1 }}
          className="px-6 md:px-10 text-[28px] md:text-[36px] font-extrabold text-[#333] leading-[1.3] mb-5 break-keep"
        >벌레만 막는 방충망이 아닙니다,<br /><span className="text-[#D22727]">추락까지 막는</span> 안전방충망</motion.h2>

        {/* Subtitle */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-200px" }}
          transition={{ duration: 0.5, delay: 0.2 }}
          className="px-6 md:px-10 text-[#999] text-[16px] md:text-[18px] leading-[26px] break-keep mb-8"
        >
          <p>일반 망보다 훨씬 굵고 튼튼한 망으로,<br />아이와 반려동물이 있는 집이라면 창호 교체와 함께 선택하실 수 있습니다.</p>
        </motion.div>

        {/* Net Comparison Slider */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-200px" }}
          transition={{ duration: 0.5, delay: 0.3 }}
          className="px-6 md:px-10 mb-12 md:mb-16"
        >
          <NetComparisonSlider />
          <p className="text-[#999] text-[12px] md:text-[13px] text-center mt-3 md:mb-8">좌우로 스와이프하여 안전방충망의 차이를 확인해보세요.</p>
        </motion.div>

        {/* Image Placeholder */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-200px" }}
          transition={{ duration: 0.5, delay: 0.4 }}
          /* 영상은 16:9 라 md:aspect-[21/9] 를 쓰면 위아래가 잘린다 */
          className="px-6 md:px-10 w-full max-w-[800px] mx-auto mb-16 md:mb-24"
        >
          {/* 260901: 강아지 이미지 → 방충망 강도 테스트 영상 (기존 이벤트2 섹션에 있던 것)
              261204: 강화유리 공장 영상(8yyIPg5SuJc)으로 교체 — 사용자 지시 */}
          <div className="w-full aspect-video rounded-[10px] overflow-hidden bg-black">
            <iframe
              className="w-full h-full"
              src="https://www.youtube.com/embed/8yyIPg5SuJc"
              title="창호 회사가 60억짜리 기계를 산 이유 | 강화유리 공장 입고부터 생산까지"
              frameBorder="0"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
            />
          </div>
        </motion.div>

        {/* Copy Title */}
        <motion.h3
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-200px" }}
          transition={{ duration: 0.5, delay: 0.5 }}
          className="px-6 md:px-10 text-xl md:text-2xl font-bold text-[#111] mb-3 md:mb-4"
        >
          굵고 튼튼한 망, 빈틈없는 안전
        </motion.h3>

        {/* Copy Content */}
        <motion.p
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-200px" }}
          transition={{ duration: 0.5, delay: 0.6 }}
          className="px-6 md:px-10 text-base md:text-lg text-[#666] leading-relaxed mb-10"
        >
          일반 망보다 훨씬 견고해 강한 충격이나 하중에도 쉽게 훼손되지 않습니다. 저층 세대에서는 방범살 대신 쓰기도 합니다.
        </motion.p>
      </div>
    </section>
  );
}