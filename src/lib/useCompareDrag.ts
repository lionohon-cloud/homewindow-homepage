import { useRef } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent, RefObject } from 'react';

/**
 * 좌우 비교 슬라이더(Before-After) 끌기 — 세 군데(강화유리 파손 · 유리 투과율 · 안전방충망)가 같이 쓴다.
 *
 * 261207 모바일 오조작 방지
 *   예전: 손잡이 띠에 touch-none 이 걸려 있어, 화면을 내리려고 쓸어 올리던 손가락이 띠에 닿으면
 *         스크롤이 멈추고 막대가 잡혔다. 더 내리려면 띠를 피해서 다시 쓸어야 했다.
 *         (유리 투과율 · 안전방충망은 사진 전체가 그랬다)
 *   지금: · 터치 — 손잡이 띠를 잡고 "가로로" 밀 때만 움직인다. 세로로 쓸면 띠 위에서도 페이지가 내려간다.
 *                  (touch-action: pan-y — 세로는 브라우저 스크롤, 가로만 우리가 받는다)
 *                  가로로 6px 넘게 밀기 전에는 막대가 움직이지 않아, 스치기만 해도 튀는 일이 없다.
 *         · 마우스 — 사진 아무 곳이나 누르고 끌면 움직인다.
 *         · 키보드 — 화면에 안 보이는 range 입력(sr-only)으로 ←/→.
 */
export function useCompareDrag(
  rootRef: RefObject<HTMLElement | null>,
  setPosition: (percent: number) => void,
  /** 사용자가 실제로 움직이기 시작했을 때 한 번 (안내 애니메이션을 멈추는 용도) */
  onGrab?: () => void,
) {
  const drag = useRef<{ id: number; x: number; y: number; on: boolean } | null>(null);

  const moveTo = (clientX: number) => {
    const root = rootRef.current;
    if (!root) return;
    const r = root.getBoundingClientRect();
    if (r.width <= 0) return;
    setPosition(Math.min(100, Math.max(0, ((clientX - r.left) / r.width) * 100)));
  };

  /* 포인터를 잡아 두면 손가락·마우스가 밖으로 나가도 계속 따라온다.
     이동·끝 이벤트는 거품으로 루트에 올라오므로 루트에서만 처리한다. */
  const begin = (e: ReactPointerEvent<HTMLElement>, now: boolean) => {
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, on: now };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* 포인터를 못 잡아도(드문 브라우저) 루트 위에서는 그대로 끌린다 */
    }
    if (now) {
      onGrab?.();
      moveTo(e.clientX);
    }
  };
  const end = () => {
    drag.current = null;
  };

  /** 사진 전체(루트)에 펼친다 */
  const rootProps = {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (e.pointerType !== 'mouse') return; // 터치는 손잡이 띠에서만 시작한다
      begin(e, true);
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      if (!d.on) {
        const dx = Math.abs(e.clientX - d.x);
        const dy = Math.abs(e.clientY - d.y);
        if (dx < 6 || dx <= dy) return; // 아직 가로로 민 게 아니다
        d.on = true;
        onGrab?.();
      }
      moveTo(e.clientX);
    },
    onPointerUp: end,
    onPointerCancel: end, // 세로로 쓸어 브라우저가 스크롤을 가져가면 여기로 온다
    onDragStart: (e: { preventDefault: () => void }) => e.preventDefault(),
  };

  /** 손잡이 띠(디바이더를 따라다니는 투명 영역)에 펼친다 */
  const grabProps = {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      e.stopPropagation();
      begin(e, e.pointerType === 'mouse');
    },
    style: { touchAction: 'pan-y' } as CSSProperties,
  };

  return { rootProps, grabProps };
}
