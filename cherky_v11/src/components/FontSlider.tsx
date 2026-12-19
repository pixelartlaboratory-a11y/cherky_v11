import { useRef } from "react";
import type { Engine } from "../lib/engine";
import { COLORS } from "../lib/theme";

interface Props {
  engine: Engine;
  onChange: () => void;
}

/** room at both ends of the pill for the small and the big "A" */
const END = 28;

/**
 * The text-size slider: a thin pill that drops down right under the button bar of the selected card, with a small "A" at one end and
 * a big "A" at the other. Slide the round handle to change the text size of the card. While it is being slid the rest of the bar is
 * hidden (see Engine.fontSliding), and it comes back when the finger lets go. Like the bar, the slider goes with its card.
 */
export default function FontSlider({ engine, onChange }: Props) {
  const drag = useRef<number | null>(null);
  const g = engine.fontSliderGeom();
  if (!g) return null;

  const ink = engine.dark ? COLORS.card : COLORS.umber;
  const trackL = g.x + END;
  const trackW = g.w - END * 2;
  const k = (g.value - g.min) / (g.max - g.min);

  // (only the horizontal place of the finger counts: the card grows downwards while its text grows, and the slider with it)
  const apply = (clientX: number) => {
    const t = Math.min(1, Math.max(0, (clientX - trackL) / trackW));
    engine.setCardFont(g.id, g.min + t * (g.max - g.min));
    onChange();
  };
  const end = () => {
    if (drag.current === null) return;
    drag.current = null;
    engine.fontSliding = false;
    onChange();
  };

  return (
    <div
      data-ui
      role="slider"
      aria-label="Text size"
      aria-valuemin={g.min}
      aria-valuemax={g.max}
      aria-valuenow={g.value}
      className="fixed z-[46] touch-none select-none"
      style={{
        left: g.x,
        top: g.y,
        width: g.w,
        height: g.h,
        borderRadius: 999,
        border: `1.3px solid ${ink}`,
        background: engine.dark ? "#26262a" : "#ffffff",
        boxShadow: "0 8px 18px -10px rgba(71,68,64,0.45)",
        color: ink,
        cursor: "ew-resize",
      }}
      // (a press on the slider must not take the keyboard focus away from a card that is being typed in)
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        drag.current = e.pointerId;
        engine.fontSliding = true;
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        apply(e.clientX);
      }}
      onPointerMove={(e) => {
        if (drag.current === e.pointerId) apply(e.clientX);
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
    >
      <span aria-hidden className="pointer-events-none absolute left-[9px] top-1/2 -translate-y-1/2 font-semibold leading-none" style={{ fontSize: 10, opacity: 0.75 }}>
        A
      </span>
      <span aria-hidden className="pointer-events-none absolute right-[8px] top-1/2 -translate-y-1/2 font-semibold leading-none" style={{ fontSize: 17, opacity: 0.75 }}>
        A
      </span>
      {/* the track, filled up to the handle */}
      <div aria-hidden className="pointer-events-none absolute" style={{ left: END, width: trackW, top: "50%", height: 2, marginTop: -1, borderRadius: 2, background: ink, opacity: 0.25 }} />
      <div aria-hidden className="pointer-events-none absolute" style={{ left: END, width: trackW * k, top: "50%", height: 2, marginTop: -1, borderRadius: 2, background: ink, opacity: 0.8 }} />
      <div
        aria-hidden
        className="pointer-events-none absolute"
        style={{
          left: END + trackW * k - 9,
          top: "50%",
          width: 18,
          height: 18,
          marginTop: -9,
          borderRadius: 999,
          background: ink,
          boxShadow: `0 0 0 3px ${engine.dark ? "#26262a" : "#ffffff"}`,
        }}
      />
    </div>
  );
}
