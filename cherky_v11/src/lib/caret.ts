// Text caret helpers: where every character of a card's text sits on the card, and which character a
// fingertip is pointing at. Pure maths + one DOM measuring helper, so the maths can be tested on its own.

export interface CaretLayout {
  id: string;
  /** the text runs right to left (Farsi / Arabic) */
  rtl: boolean;
  /** card-local px; one entry per character (code point) plus a final end-of-text entry */
  x: number[];
  y: number[];
  w: number[];
  h: number[];
  /** a caret placed *after* this entry would land on another line (newline, wrapped space, end of text) */
  brk: boolean[];
}

export interface Measured {
  x: number[];
  y: number[];
  w: number[];
  h: number[];
  brk: boolean[];
}

/** number of characters, counting an emoji as one */
export const cpLen = (s: string) => Array.from(s).length;

/** code-point index -> UTF-16 index (what a <textarea> selection uses) */
export function cpToUnit(s: string, cp: number): number {
  let u = 0;
  let i = 0;
  for (const ch of s) {
    if (i >= cp) break;
    u += ch.length;
    i++;
  }
  return u;
}

/** UTF-16 index -> code-point index */
export function unitToCp(s: string, unit: number): number {
  let u = 0;
  let i = 0;
  for (const ch of s) {
    if (u >= unit) break;
    u += ch.length;
    i++;
  }
  return i;
}

/** like dir="auto": the first strongly-directional letter decides */
export function isRtlText(s: string): boolean {
  for (const ch of s) {
    if (/[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/.test(ch)) return true;
    if (/[A-Za-z\u00C0-\u024F]/.test(ch)) return false;
  }
  return false;
}

/**
 * Measures every character of `text` inside `mirror`, an invisible copy of the card's text box that holds
 * exactly one text node (the text followed by a zero-width space). Using one text node and Range rects, rather
 * than a span per character, keeps kerning and Arabic letter joining identical to the real text box.
 * Coordinates come back in card pixels: (ox, oy) is where the mirror's top-left sits on the card.
 */
export function measureText(mirror: HTMLElement, text: string, ox: number, oy: number, rtl: boolean): Measured {
  const chars = Array.from(text);
  const n = chars.length + 1;
  const out: Measured = {
    x: new Array<number>(n).fill(ox),
    y: new Array<number>(n).fill(oy),
    w: new Array<number>(n).fill(0),
    h: new Array<number>(n).fill(20),
    brk: new Array<boolean>(n).fill(false),
  };
  const node = mirror.firstChild;
  if (!node || node.nodeType !== 3) {
    out.brk[n - 1] = true;
    return out;
  }
  const mr = mirror.getBoundingClientRect();
  // the card is scaled by the zoom: rects come back scaled, our coordinates are card pixels
  const sx = mirror.offsetWidth ? mr.width / mirror.offsetWidth : 1;
  const sy = mirror.offsetHeight ? mr.height / mirror.offsetHeight : 1;
  const range = document.createRange();
  let u = 0;
  for (let i = 0; i < n; i++) {
    const len = i < chars.length ? chars[i].length : 1;
    range.setStart(node, u);
    range.setEnd(node, u + len);
    const rects = range.getClientRects();
    const r = rects.length ? rects[0] : null;
    if (r && (r.width > 0 || r.height > 0)) {
      out.x[i] = ox + (r.left - mr.left) / sx;
      out.y[i] = oy + (r.top - mr.top) / sy;
      out.w[i] = r.width / sx;
      out.h[i] = r.height / sy || 20;
    } else if (i > 0) {
      // a newline has no box of its own: it sits where the previous character ended
      out.x[i] = rtl ? out.x[i - 1] : out.x[i - 1] + out.w[i - 1];
      out.y[i] = out.y[i - 1];
      out.h[i] = out.h[i - 1];
      out.w[i] = 0;
    } else {
      out.x[i] = rtl ? ox + mirror.offsetWidth : ox;
    }
    u += len;
  }
  for (let i = 0; i < n; i++) {
    if (i === n - 1 || chars[i] === "\n") out.brk[i] = true;
    else if (/\s/.test(chars[i]) && out.y[i + 1] - out.y[i] > out.h[i] * 0.5) out.brk[i] = true;
  }
  return out;
}

/** the character boundary (0..length) closest to a point given in card pixels */
export function caretAt(l: CaretLayout, lx: number, ly: number): number {
  const n = l.x.length;
  if (n === 0) return 0;
  // 1. the nearest line
  let line = 0;
  let bd = Infinity;
  for (let i = 0; i < n; i++) {
    const d = Math.abs(l.y[i] + l.h[i] / 2 - ly);
    if (d < bd) {
      bd = d;
      line = i;
    }
  }
  const cy = l.y[line] + l.h[line] / 2;
  // 2. the nearest boundary on that line
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < n; i++) {
    if (Math.abs(l.y[i] + l.h[i] / 2 - cy) > l.h[i] * 0.5) continue;
    const before = l.rtl ? l.x[i] + l.w[i] : l.x[i];
    const after = l.rtl ? l.x[i] : l.x[i] + l.w[i];
    let d = Math.abs(before - lx);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
    if (!l.brk[i]) {
      d = Math.abs(after - lx);
      if (d < bestD) {
        bestD = d;
        best = i + 1;
      }
    }
  }
  return best;
}

/** where the caret is drawn for a boundary index, in card pixels */
export function caretXY(l: CaretLayout, idx: number): { x: number; y: number; h: number } | null {
  if (!l.x.length) return null;
  const k = Math.min(Math.max(idx, 0), l.x.length - 1);
  return { x: l.rtl ? l.x[k] + l.w[k] : l.x[k], y: l.y[k], h: l.h[k] };
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** one rectangle per line covering characters [a, b): what a highlight or a selection paints */
export function rangeRects(l: { x: number[]; y: number[]; w: number[]; h: number[] }, a: number, b: number): Box[] {
  const out: Box[] = [];
  const n = l.x.length - 1; // the last entry is the end-of-text marker
  let cur: Box | null = null;
  for (let i = Math.max(a, 0); i < b && i < n; i++) {
    if (l.w[i] <= 0) continue; // a newline has nothing to paint
    if (!cur || Math.abs(l.y[i] - cur.y) > l.h[i] * 0.5) {
      cur = { x: l.x[i], y: l.y[i], w: l.w[i], h: l.h[i] };
      out.push(cur);
    } else {
      const right = Math.max(cur.x + cur.w, l.x[i] + l.w[i]);
      cur.x = Math.min(cur.x, l.x[i]);
      cur.w = right - cur.x;
    }
  }
  return out;
}
