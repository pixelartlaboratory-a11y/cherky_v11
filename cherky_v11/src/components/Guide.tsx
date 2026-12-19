import { useEffect, useState } from "react";
import { dirOf, t, useLang } from "../lib/i18n";

interface Item {
  /** what you do */
  name: string;
  /** what happens */
  how: string;
}
interface Section {
  title: string;
  items: Item[];
}

/** every function — on a phone first, and the same with a mouse and a keyboard */
const TOUCH: Section[] = [
  {
    title: "Cards",
    items: [
      { name: "Tap a card", how: "Select · buttons appear" },
      { name: "Double-tap a single card (mobile)", how: "Type" },
      { name: "Hold the text while typing", how: "Use device editing tools" },
      { name: "Swipe while typing", how: "Pan the board to look at other cards · the keyboard stays open" },
      { name: "A button, under a card", how: "Text size · slide to change" },
      { name: "Hold a card or deck, then drag", how: "Move it · a garbage can shows at the bottom: drop it there to delete" },
      { name: "Drag the canvas", how: "Pan" },
      { name: "Double-tap the canvas", how: "New card" },
      { name: "Buttons under a card", how: "Bin: deletes it at once (undo brings it back) · colour · text size · duplicate · copy its text" },
      { name: "Triangle, top right of a card", how: "Tap: it turns 45° and goes red · tap again to remove" },
      { name: "Hold a card until it buzzes", how: "Ready to move · drag it" },
      { name: "Tap empty canvas", how: "Leave type mode · deselect" },
    ],
  },
  {
    title: "Decks",
    items: [
      { name: "Tap a deck", how: "Select it" },
      { name: "Tap a selected deck: right half · left half", how: "Next card · previous card" },
      { name: "Hold the selected deck · Enter", how: "Type into its top card" },
      { name: "Title, above the deck", how: "Tap the title to rename it" },
      { name: "Buttons under the deck", how: "Take out · ungroup · expand · duplicate · copy the text of its cards" },
      { name: "Red triangle, left of the top corner", how: "Cards inside the deck are marked" },
    ],
  },
  {
    title: "Open groups",
    items: [
      { name: "Tap a card", how: "Selects the group · its buttons appear" },
      { name: "Tap a card again (group selected)", how: "That card's own buttons appear" },
      { name: "Double-tap a card (mobile)", how: "Type in that card" },
      { name: "Hold a card, let go", how: "Pick it · tap more to pick several" },
      { name: "Buttons of the picked cards", how: "Send out of the group · bin · colour" },
      { name: "Hold a card, drag it out", how: "Takes it out of the group" },
      { name: "Drop a card inside the frame", how: "Adds it to the group" },
      { name: "Tap inside the frame", how: "Select the group itself" },
      { name: "Expand", how: "Cards around it move aside to make room" },
    ],
  },
  {
    title: "Several cards",
    items: [
      { name: "Tap anywhere else while a card is selected", how: "Only lets go of it" },
      { name: "Hold a card or deck, let go", how: "Pick it" },
      { name: "Hold the canvas, then drag", how: "A dashed frame picks the cards it touches" },
      { name: "Bar at the bottom", how: "Bin · colour · group · copy the text of all of them" },
    ],
  },
  {
    title: "Voice",
    items: [
      { name: "Microphone, top right", how: "Only while you write · tap to dictate" },
      { name: "Microphone · hold", how: "EN ⇄ فارسی" },
    ],
  },
  {
    title: "View",
    items: [
      { name: "Two fingers · mouse wheel", how: "Zoom · pan" },
      { name: "Trackpad: two fingers", how: "Pan · pinch to zoom" },
      { name: "cherky, top left", how: "Back to the main menu" },
      { name: "Title box, top", how: "Name the board" },
      { name: "Moon · magnifier · undo arrow, top right", how: "Dark mode · search and open your boards · take back the last change" },
      { name: "Gear, top right", how: "Tidy up · archive · language · guide" },
      { name: "Round buttons, bottom right", how: "Zoom · the % button: 100%, centred on your cards" },
      { name: "Open boards · search", how: "Open Markdown files from the device · find a board by its title or its text" },
      { name: "A board in the list: tap · hold · double-tap its title", how: "Open it · pick it (then delete, send or copy it) · rename it" },
      { name: "Send, with boards picked", how: "Your phone's share sheet opens: send the .md files by mail, Telegram …" },
      { name: "Copy, with boards picked", how: "Only the cards' text, board by board — each board's name as a header" },
      { name: "Empty space in the main menu", how: "Back to your board" },
    ],
  },
];

interface Props {
  open: boolean;
  onClose: () => void;
  onClear: () => void;
  /** play the animated walkthrough */
  onTour: () => void;
}

/** The gestures, as plain text: what you do, and what it does. */
export default function Guide({ open, onClose, onClear, onTour }: Props) {
  const lang = useLang();
  /** "Reset board" is asked for first: a checkmark to go ahead, an ✕ to leave everything as it is */
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);

  if (!open) return null;
  const sections = TOUCH;

  return (
    <div data-ui dir={dirOf(lang)} className="menu-backdrop fixed inset-0 z-[70] flex items-center justify-center bg-white/85 p-4 backdrop-blur-md" onClick={onClose}>
      <div
        className="menu-panel rise flex max-h-full w-full max-w-[600px] flex-col overflow-hidden"
        style={{
          borderRadius: 30,
          background: "#d8d5cc",
          boxShadow: "0 2px 4px rgba(71,68,64,0.18), 0 40px 80px -30px rgba(71,68,64,0.55)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2.5 px-6 pb-3 pt-5">
          <div className="text-[18px] font-semibold tracking-tight text-ink">{t("Guide")}</div>
          <button
            className="flex h-8 w-8 items-center justify-center rounded-full text-[20px] leading-none text-umber hover:bg-white/50"
            onClick={onClose}
            aria-label={t("Close guide")}
          >
            ×
          </button>
        </div>

        <div className="flex flex-col gap-3.5 overflow-y-auto px-6 pb-4">
          {/* the animated tour of the controls */}
          <button
            type="button"
            onClick={onTour}
            className="flex h-11 w-full shrink-0 items-center justify-center gap-2.5 rounded-full bg-umber px-5 text-[13px] font-semibold text-card transition hover:bg-ink"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <circle cx="12" cy="12" r="9" />
              <path d="M10 8.5l5.5 3.5L10 15.5z" />
            </svg>
            {t("Take the walkthrough")}
          </button>
          {sections.map((sec) => (
            <section key={sec.title}>
              <h3 className="mb-1.5 text-[11.5px] font-semibold text-clay">{t(sec.title)}</h3>
              <dl className="overflow-hidden rounded-2xl bg-white/60">
                {sec.items.map((it, i) => (
                  <div
                    key={it.name}
                    className="grid grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] items-baseline gap-x-4 px-4 py-2"
                    style={{ borderTop: i ? "1px solid rgba(71,68,64,0.1)" : "none" }}
                  >
                    <dt className="text-[12.5px] font-semibold leading-snug text-ink">{t(it.name)}</dt>
                    <dd className="text-[12.5px] leading-snug text-umber">{t(it.how)}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/50 px-6 py-3">
          <div className="text-[11.5px] text-clay">{t("Esc · deselect")}</div>
          {asking ? (
            <div className="flex items-center gap-2">
              <span className="text-[12px] font-medium text-umber">{t("Reset board?")}</span>
              <button
                type="button"
                aria-label={t("Confirm delete")}
                title={t("Confirm delete")}
                className="flex h-7 w-7 items-center justify-center rounded-full bg-umber text-card transition hover:bg-ink active:scale-95"
                onClick={() => { setAsking(false); onClear(); }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M5 12.5l4.5 4.5L19 7.5" />
                </svg>
              </button>
              <button
                type="button"
                aria-label={t("Cancel")}
                title={t("Cancel")}
                className="flex h-7 w-7 items-center justify-center rounded-full text-umber transition hover:bg-white/60 active:scale-95"
                onClick={() => setAsking(false)}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
                </svg>
              </button>
            </div>
          ) : (
            <button className="text-[12px] font-medium text-clay underline-offset-2 hover:underline" onClick={() => setAsking(true)}>
              {t("Reset board")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
