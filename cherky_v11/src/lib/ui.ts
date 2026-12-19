import { useSyncExternalStore } from "react";

/**
 * Small screens (a phone, or anything short, like a phone held sideways) get smaller round buttons and tighter spacing. One rule for
 * the whole interface, so that every corner of the page stays in line with the others.
 */
const QUERY = "(max-width: 520px), (max-height: 520px)";

export const isCompact = () => typeof window !== "undefined" && !!window.matchMedia?.(QUERY).matches;

function subscribe(cb: () => void) {
  const m = window.matchMedia?.(QUERY);
  m?.addEventListener?.("change", cb);
  return () => m?.removeEventListener?.("change", cb);
}

/** true on a small screen (it renders again when the screen turns, or the window is resized across the limit) */
export function useCompact(): boolean {
  return useSyncExternalStore(subscribe, isCompact, () => false);
}

export interface UiMetrics {
  /** the round buttons at the corners of the page */
  btn: number;
  /** their distance from the edge of the page */
  edge: number;
  /** the space between two of them */
  gap: number;
  /** the small round buttons (zoom) */
  mini: number;
  /** the round buttons of the menu's drop-down */
  drop: number;
}

export const metrics = (compact: boolean): UiMetrics => (compact ? { btn: 38, edge: 12, gap: 6, mini: 28, drop: 34 } : { btn: 44, edge: 16, gap: 8, mini: 32, drop: 40 });

/** the distance from each edge: at least `edge`, and never under a notch / a rounded corner / the home bar */
export const safe = (edge: number) => ({
  top: `max(${edge}px, env(safe-area-inset-top))`,
  right: `max(${edge}px, env(safe-area-inset-right))`,
  bottom: `max(${edge}px, env(safe-area-inset-bottom))`,
  left: `max(${edge}px, env(safe-area-inset-left))`,
});

/**
 * A phone or a tablet: a touch screen (a coarse pointer) or a phone-sized window. There the device's own text selection (its Copy /
 * Paste menu and handles) is used, so the board shows no Copy / Cut / Paste menu of its own.
 */
const MOBILE = "(pointer: coarse), (max-width: 600px)";

export const isMobileUi = () => typeof window !== "undefined" && !!window.matchMedia?.(MOBILE).matches;

function subscribeMobile(cb: () => void) {
  const m = window.matchMedia?.(MOBILE);
  m?.addEventListener?.("change", cb);
  return () => m?.removeEventListener?.("change", cb);
}

export function useMobileUi(): boolean {
  return useSyncExternalStore(subscribeMobile, isMobileUi, () => false);
}
