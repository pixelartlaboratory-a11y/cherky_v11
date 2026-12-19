import { useEffect } from "react";
import { dirOf, t, useLang } from "../lib/i18n";

interface Props {
  onStart: () => void;
  onSkip: () => void;
}

/**
 * The first time cherky is opened it offers a walkthrough of the controls, in the middle of the screen. It can be skipped or closed at once
 * (Esc skips it too).
 */
export default function WalkthroughOffer({ onStart, onSkip }: Props) {
  const lang = useLang();
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onSkip();
      }
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [onSkip]);

  return (
    <div data-ui dir={dirOf(lang)} className="menu-backdrop fixed inset-0 z-[65] flex items-center justify-center bg-white/55 p-5 backdrop-blur-[3px]">
      <div
        role="dialog"
        aria-label={t("Walkthrough")}
        className="menu-panel menu-panel-dark relative flex w-full max-w-[320px] flex-col items-center gap-5 rounded-[28px] px-7 pb-6 pt-8 text-center text-card"
        style={{ background: "#474440", boxShadow: "0 2px 4px rgba(71,68,64,0.25), 0 30px 60px -20px rgba(71,68,64,0.65)" }}
      >
        <button aria-label={t("Close")} onClick={onSkip} className="absolute right-3.5 top-3.5 flex h-8 w-8 items-center justify-center rounded-full text-[20px] leading-none text-sand hover:bg-white/10">
          ×
        </button>
        <div>
          <div className="text-[18px] font-semibold tracking-tight">{t("New here?")}</div>
          <div className="mt-1.5 text-[13px] leading-snug text-sand">{t("Take a short, animated walkthrough of the controls.")}</div>
        </div>
        <div className="flex w-full flex-col gap-2">
          <button onClick={onStart} className="h-11 w-full rounded-full bg-card text-[13.5px] font-semibold text-ink hover:bg-white">
            {t("Start walkthrough")}
          </button>
          <button onClick={onSkip} className="h-10 w-full rounded-full text-[13px] font-medium text-card hover:bg-white/10">
            {t("Skip")}
          </button>
        </div>
      </div>
    </div>
  );
}
