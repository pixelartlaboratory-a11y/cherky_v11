import { useEffect, useRef, useState } from "react";
import type { Engine } from "../lib/engine";
import { COLORS } from "../lib/theme";
import { t, useLang } from "../lib/i18n";
import { metrics, safe, useCompact } from "../lib/ui";

interface Props {
  engine: Engine;
  onChange: () => void;
}

/** how long the button is held (ms) to switch the language */
const HOLD = 450;

/**
 * The microphone of the touch / mouse mode: a round button under the undo button, in the TOP-RIGHT corner of the page — never
 * beside a card any more. It is only there while a writing mode is on (a card is being written in, or a group's top card has been
 * brought up for writing), so the corner stays clear while the board is merely being looked at.
 *   tap  = dictate into the card (tap again to stop)
 *   hold = switch the voice language, English ⇄ فارسی
 * The words that are heard are shown under the button, reaching to the left.
 */
export default function VoiceInput({ engine, onChange }: Props) {
  useLang();
  const u = metrics(useCompact());
  const sa = safe(u.edge);
  const timer = useRef(0);
  const held = useRef(false);
  const down = useRef(false);
  const [pressing, setPressing] = useState(false);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  // only while a writing mode is on (a card, or the top card of a group — the latter activates it too) and nothing is being asked
  const writing = !!engine.activeId || engine.voiceOn;
  if (!writing || engine.confirm) return null;

  const dark = engine.dark;
  const fa = engine.kbLang === "fa";
  const on = engine.voiceOn;
  const asking = on && engine.voiceState === "asking";
  const hearing = on && engine.voiceHearing && !asking;
  const size = u.btn;
  const text = asking ? t("Allow the microphone…") : on ? engine.voiceInterim || t(fa ? "Listening · فارسی" : "Listening · English") : "";

  // top-right corner: the fourth button of the column (menu · dark mode · undo · microphone)
  // (the fifth round button of the column at the top right: the menu, the moon, the boards and undo come before it)
  const place: React.CSSProperties = { right: sa.right, top: `calc(${sa.top} + ${4 * (u.btn + u.gap)}px)` };
  // the words that are heard sit under the button, growing to the left
  const caption: React.CSSProperties = { right: sa.right, top: `calc(${sa.top} + ${4 * (u.btn + u.gap) + size + 8}px)` };

  const clear = () => {
    window.clearTimeout(timer.current);
    timer.current = 0;
    setPressing(false);
  };

  const onDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    down.current = true;
    held.current = false;
    setPressing(true);
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = 0;
      held.current = true;
      setPressing(false);
      engine.sound?.("hold"); // (the press has been held long enough)
      engine.toggleLang(); // (the voice listens in the other language from now on)
      navigator.vibrate?.(18);
      onChange();
    }, HOLD);
  };
  const onUp = () => {
    if (!down.current) return;
    down.current = false;
    const wasHeld = held.current;
    clear();
    if (wasHeld) return; // the hold already switched the language
    engine.toggleVoice();
    onChange();
  };
  const onCancel = () => {
    down.current = false;
    clear();
  };

  const fg = on || dark ? COLORS.ink : COLORS.card;
  const bg = on ? COLORS.gold : dark ? COLORS.card : COLORS.umber;

  return (
    <>
      {text && (
        <div className="pointer-events-none fixed z-[47] flex justify-end" style={caption}>
          <div
            dir="auto"
            className="rise max-w-[min(300px,calc(100vw-96px))] truncate rounded-full px-3.5 py-1.5 text-[12px] font-medium"
            style={{
              background: dark ? "#26262a" : "#ffffff",
              color: dark ? COLORS.card : COLORS.umber,
              border: `1px solid ${dark ? "rgba(216,213,204,0.25)" : "rgba(71,68,64,0.2)"}`,
              boxShadow: "0 8px 20px -10px rgba(71,68,64,0.5)",
              fontFamily: fa ? '"Estedad", "Inter", sans-serif' : undefined,
            }}
          >
            {text}
          </div>
        </div>
      )}
      <button
        key={engine.activeId}
        type="button"
        data-ui
        tabIndex={-1}
        aria-label={on ? t("Stop voice input") : t("Voice input — tap to dictate, hold to switch language")}
        aria-pressed={on}
        title={t("Voice input · tap to dictate · hold to switch language (now {lang})", { lang: fa ? "فارسی" : t("English") })}
        onPointerDown={onDown}
        onPointerUp={onUp}
        onPointerCancel={onCancel}
        // (a press on the button must not take the keyboard focus away from the card: the phone's keyboard would close)
        onMouseDown={(e) => e.preventDefault()}
        onContextMenu={(e) => e.preventDefault()}
        className="voice-pop fixed z-[47] flex touch-none select-none items-center justify-center rounded-full"
        style={{
          ...place,
          width: size,
          height: size,
          background: bg,
          color: fg,
          border: `1.5px solid ${dark ? COLORS.card : COLORS.umber}`,
          boxShadow: "0 2px 4px rgba(71,68,64,0.2), 0 12px 24px -12px rgba(71,68,64,0.5)",
          transform: pressing ? "scale(0.94)" : "none",
          transition: "transform .12s ease, background .2s ease",
          WebkitTapHighlightColor: "transparent",
        }}
      >
        {on && !asking && (
          <span
            aria-hidden
            className="mic-pulse pointer-events-none absolute inset-0 rounded-full"
            style={{ background: COLORS.gold, animationDuration: hearing ? "0.7s" : "2s" }}
          />
        )}
        <svg width={size * 0.44} height={size * 0.44} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="relative" aria-hidden>
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M5.5 11a7 7 0 0 0 14 0M12 18v3" />
        </svg>
        {/* the ring that closes while the button is held */}
        {pressing && (
          <svg aria-hidden className="pointer-events-none absolute -inset-[5px]" viewBox="0 0 100 100" style={{ width: size + 10, height: size + 10 }}>
            <circle
              className="hold-ring"
              style={{ ["--hold-ms" as string]: `${HOLD}ms` }}
              cx="50"
              cy="50"
              r="47"
              fill="none"
              stroke={dark ? COLORS.gold : COLORS.clay}
              strokeWidth="4"
              strokeLinecap="round"
              pathLength={1}
              strokeDasharray="1 1"
              transform="rotate(-90 50 50)"
            />
          </svg>
        )}
        {/* the language this voice listens in */}
        <span
          aria-hidden
          className="pointer-events-none absolute -bottom-1 -right-1 flex h-[21px] min-w-[21px] items-center justify-center rounded-full px-1 text-[9.5px] font-bold leading-none"
          style={{
            background: dark ? "#26262a" : "#ffffff",
            color: dark ? COLORS.card : COLORS.umber,
            border: `1.5px solid ${dark ? COLORS.card : COLORS.umber}`,
            fontFamily: fa ? '"Estedad", "Inter", sans-serif' : undefined,
          }}
        >
          {fa ? "فا" : "EN"}
        </span>
      </button>
    </>
  );
}
