import type { ReactNode } from "react";
import type { Engine } from "../lib/engine";
import { COLORS } from "../lib/theme";
import { t, useLang } from "../lib/i18n";
import { metrics, safe, useCompact } from "../lib/ui";

interface Props {
  engine: Engine;
  onChange: () => void;
}

const icon = (children: ReactNode, w: number) => (
  <svg width={w} height={w} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {children}
  </svg>
);

/**
 * Zoom in · the zoom level (press it to reset the view) · zoom out: three round buttons in a column at the bottom right of the page,
 * the same size as the round buttons at the top right and on the same vertical line, the same distance from the bottom edge as those
 * are from the top. The zoom level is set in a small, thin hand, in the middle of its circle. Above them: the snapping switch
 * (dragged cards stick to the edges of the others; it is lit while it is on).
 */
export default function ZoomControls({ engine, onChange }: Props) {
  useLang();
  const u = metrics(useCompact());
  const sa = safe(u.edge);
  const dark = engine.dark;
  const ink = dark ? COLORS.card : COLORS.umber;
  const pct = Math.round(engine.view.zoom * 100);
  // type mode: the zoom is held where it is (see Engine.viewLocked), so the zoom buttons rest
  const held = engine.viewLocked;

  const style: React.CSSProperties = {
    width: u.btn,
    height: u.btn,
    padding: 0,
    background: dark ? "#26262a" : "#ffffff",
    color: ink,
    border: `1.5px solid ${ink}`,
  };
  const act = (fn: () => void) => () => {
    fn();
    onChange();
  };
  // (a press on these buttons must not take the keyboard focus away from a card that is being typed in)
  const keep = (e: React.MouseEvent) => e.preventDefault();
  const base = "flex shrink-0 items-center justify-center rounded-full transition-transform active:scale-95";
  const ic = u.btn < 40 ? 16 : 18;
  const snap = engine.snapOn;
  // (the snapping switch has nothing to do with the view: it stays as it is)
  const viewStyle: React.CSSProperties = held ? { ...style, opacity: 0.4 } : style;
  const snapStyle: React.CSSProperties = snap
    ? { ...style, background: dark ? "rgba(227,209,165,0.16)" : "rgba(227,209,165,0.45)", borderColor: dark ? COLORS.gold : "#b8892b", color: dark ? COLORS.gold : COLORS.ink }
    : style;

  return (
    <div data-ui className="fixed z-[31] flex flex-col items-center" style={{ right: sa.right, bottom: sa.bottom, width: u.btn, gap: u.gap }}>
      <button type="button" aria-label={t("Snap cards to each other")} title={t("Snap cards to each other")} aria-pressed={snap} onMouseDown={keep} onClick={act(() => engine.toggleSnap())} className={base} style={snapStyle}>
        {/* a grid, like a hashtag */}
        {icon(<path d="M8.5 3.5v17M15.5 3.5v17M3.5 8.5h17M3.5 15.5h17" />, ic)}
      </button>
      <button type="button" aria-label={t("Zoom in")} title={t("Zoom in")} disabled={held} onMouseDown={keep} onClick={act(() => engine.zoomStep(1))} className={base} style={viewStyle}>
        {icon(<path d="M12 5v14M5 12h14" />, ic)}
      </button>
      <button type="button" aria-label={t("Reset view")} title={t("Reset view")} disabled={held} onMouseDown={keep} onClick={act(() => engine.fitView())} className={`${base} leading-none`} style={{ ...viewStyle, display: "grid", placeItems: "center", textAlign: "center", fontSize: u.btn < 40 ? 8.5 : 9.5, fontWeight: 300, letterSpacing: 0, fontFamily: "Inter, Estedad, sans-serif", fontVariantNumeric: "tabular-nums" }}>
        <span dir="ltr" className="block text-center leading-none" style={{ marginLeft: "0.5px" }}>{t("{pct}%", { pct })}</span>
      </button>
      <button type="button" aria-label={t("Zoom out")} title={t("Zoom out")} disabled={held} onMouseDown={keep} onClick={act(() => engine.zoomStep(-1))} className={base} style={viewStyle}>
        {icon(<path d="M5 12h14" />, ic)}
      </button>
    </div>
  );
}
