import { useEffect, useState, type ReactNode } from "react";
import type { Engine } from "../lib/engine";
import { COLORS } from "../lib/theme";
import { t, toggleLang, useLang } from "../lib/i18n";
import { metrics, safe, useCompact } from "../lib/ui";

interface Props {
  engine: Engine;
  onGuide: () => void;
  /** the boards, with a search bar (the round button between dark mode and undo: a magnifying glass) */
  onBoards: () => void;
  /** take the board back by one change (the round undo button under the menu) */
  onUndo: () => void;
  onChange: () => void;
}

/** a minimal gear: six soft teeth round a small hole */
const GEAR = (
  <>
    <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
    <circle cx="12" cy="12" r="3" />
  </>
);

const svg = (children: ReactNode, w = 20) => (
  <svg width={w} height={w} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {children}
  </svg>
);

/** one button of the drop-down */
interface Item {
  key: string;
  label: string;
  icon: ReactNode;
  onClick: () => void;
  /** a switch that is on */
  on?: boolean;
  toggle?: boolean;
  disabled?: boolean;
}

/**
 * Four circular buttons in a column at the top right: the settings (a gear), and under it dark mode (a moon), the search of the boards (a
 * magnifying glass) and undo (a curved arrow). The gear drops down, in the place of the ones under it, as ONE horizontal row of separate round buttons with minimal
 * icons — tidy up, archive, the language, and then, at the very end, the guide (the microphone is the fourth
 * button of the column, and only while a writing mode is on). The zoom buttons live at the bottom
 * right of the page (see ZoomControls), the walkthrough is started from the guide, and the way back to the main menu is the
 * "cherky" at the top left of the board.
 */
export default function ControlMenu({ engine, onGuide, onBoards, onUndo, onChange }: Props) {
  const lang = useLang();
  const fa = lang === "fa";
  const u = metrics(useCompact());
  const sa = safe(u.edge);
  const [open, setOpen] = useState(false);
  const dark = engine.dark;
  const ink = dark ? COLORS.card : COLORS.umber;
  const panel = dark ? "#26262a" : "#ffffff";
  const edge = dark ? COLORS.card : COLORS.umber;

  // Esc closes the menu first (the board's own Esc, which lets go of the selection, must not run as well)
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [open]);

  const run = (fn: () => void, keepOpen = false) => () => {
    fn();
    onChange();
    if (!keepOpen) setOpen(false);
  };

  const noCards = engine.cards.length === 0;
  const ic = u.btn < 40 ? 16 : 18;

  const items: Item[] = [
    {
      key: "tidy",
      label: t("Tidy up"),
      icon: svg(<><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /></>, ic),
      onClick: run(() => engine.arrangeAll()),
      disabled: engine.typing || engine.viewLocked || noCards,
    },
    {
      key: "away",
      label: t("Archive"),
      // (a minimal archive box: the lid, the box under it and the little handle)
      icon: svg(<><rect x="3" y="4.5" width="18" height="4" rx="1.2" /><path d="M5 8.5V18a1.8 1.8 0 0 0 1.8 1.8h10.4A1.8 1.8 0 0 0 19 18V8.5M10 12.5h4" /></>, ic),
      onClick: run(() => engine.hideAll()),
      disabled: noCards || engine.stashed,
    },
  ];
  // (the language: it shows the one it switches to, as the button of the main menu does — in a thin, small hand)
  const langBtn: Item = {
    key: "lang",
    label: fa ? t("Switch to English") : t("Switch to Farsi"),
    icon: (
      <span
        dir="ltr"
        className="leading-none"
        style={fa ? { fontSize: 10, fontWeight: 500, fontFamily: "Inter, sans-serif" } : { fontSize: 12, fontWeight: 300, fontFamily: "Estedad, Inter, sans-serif" }}
      >
        {fa ? "EN" : "فا"}
      </span>
    ),
    onClick: run(toggleLang, true),
  };
  // (the guide: the question mark on its own — no ring around it)
  const guide: Item = { key: "guide", label: t("Guide"), icon: svg(<path d="M9.6 9.4a2.5 2.5 0 1 1 3.6 2.2c-.8.5-1.2 1-1.2 2M12 17h.01" />, ic), onClick: run(onGuide) };
  // (the guide is the last of the row, whatever else the row holds)
  const all = [...items, langBtn, guide];

  /** a round button of the drop-down: the same circle as the three at the top, a little smaller */
  const dropBtn = (it: Item, i: number) => {
    const lit = !!it.on;
    return (
      <button
        key={it.key}
        type="button"
        role="menuitem"
        aria-label={it.label}
        title={it.label}
        aria-pressed={it.toggle ? lit : undefined}
        disabled={it.disabled}
        onClick={it.onClick}
        className="drop-in flex shrink-0 items-center justify-center rounded-full transition-transform active:scale-95 disabled:opacity-35"
        style={{
          width: u.drop,
          height: u.drop,
          animationDelay: `${i * 16}ms`,
          background: lit ? (dark ? COLORS.card : COLORS.umber) : panel,
          color: lit ? (dark ? COLORS.ink : COLORS.card) : ink,
          border: `1.5px solid ${edge}`,
          boxShadow: "0 8px 18px -10px rgba(71,68,64,0.5)",
        }}
      >
        {it.icon}
      </button>
    );
  };

  /** the round buttons under the menu button: the same circle as the menu button */
  const round = (key: string, label: string, icon: ReactNode, onClick: () => void, on = false, disabled = false) => (
    <button
      key={key}
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={key === "dark" ? on : undefined}
      onClick={onClick}
      disabled={disabled}
      className="relative flex shrink-0 items-center justify-center rounded-full transition-[transform,opacity] active:scale-95"
      style={{
        width: u.btn,
        height: u.btn,
        // (while the menu is open, its row of buttons takes the place of these two)
        opacity: open ? 0 : disabled ? 0.38 : 1,
        pointerEvents: open ? "none" : "auto",
        background: on ? (dark ? COLORS.card : COLORS.umber) : panel,
        color: on ? (dark ? COLORS.ink : COLORS.card) : ink,
        border: `1.5px solid ${edge}`,
      }}
    >
      {icon}
    </button>
  );

  const big = u.btn < 40 ? 18 : 20;

  return (
    <>
      {open && <div data-ui className="fixed inset-0 z-[49]" onPointerDown={(e) => { e.stopPropagation(); setOpen(false); }} />}
      <div data-ui className="fixed z-50 flex flex-col items-center" style={{ right: sa.right, top: sa.top, gap: u.gap }}>
        <div className="relative">
          <button
            type="button"
            aria-label={t("Settings")}
            title={t("Settings")}
            aria-haspopup="true"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
            className="relative flex items-center justify-center rounded-full transition-transform active:scale-95"
            style={{
              width: u.btn,
              height: u.btn,
              background: open ? (dark ? COLORS.card : COLORS.umber) : panel,
              color: open ? (dark ? COLORS.ink : COLORS.card) : ink,
              border: `1.5px solid ${edge}`,
            }}
          >
            {open ? svg(<path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />, big) : svg(GEAR, big)}
          </button>

          {open && (
            // (the icons are laid out left to right whatever the language reads)
            <div role="menu" dir="ltr" className="absolute right-0 flex w-max flex-col items-end" style={{ top: u.btn + u.gap, maxWidth: `calc(100vw - ${2 * u.edge}px)` }}>
              <div className="flex flex-wrap justify-end" style={{ gap: Math.max(5, u.gap - 1) }}>{all.map(dropBtn)}</div>
            </div>
          )}
        </div>

        {/* dark mode: a moon (it stays pressed while the board is dark) */}
        {round("dark", dark ? t("Light mode") : t("Dark mode"), svg(<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />, big), () => { engine.toggleDark(); onChange(); }, dark)}
        {/* the boards: a magnifying glass — it opens the list of saved boards, with its search bar */}
        {round("boards", t("Search"), svg(<><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></>, big), () => { onBoards(); onChange(); })}
        {/* undo: the board goes back by one finished change (nothing to undo: the button is dim) */}
        {round("undo", t("Undo"), svg(<path d="M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />, big), () => { onUndo(); onChange(); }, false, !engine.canUndo)}
      </div>
    </>
  );
}
