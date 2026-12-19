// Copying the text of cards as plain, clean text: only what was written, one card after the other. No Markdown comments, no ids, no
// positions — whatever app it is pasted into, it reads like a note.

import type { BoardData } from "./markdown";

/** what lies between two cards when their text is copied: an empty line, a line, an empty line */
export const CARD_SEP = "\n\n---\n\n";

/** what lies between two boards when their text is copied */
const BOARD_SEP = "\n\n\n";

/**
 * Things in reading order: row by row from the top, each row from left to right. `x` is the middle of a thing and `y` its top edge
 * (board px). Things whose tops are within `tol` px of the first one of a row are in the same row.
 */
export function readingOrder<T>(things: { x: number; y: number; item: T }[], tol = 80): T[] {
  const sorted = things.slice().sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: { top: number; cells: typeof sorted }[] = [];
  for (const th of sorted) {
    const last = rows[rows.length - 1];
    if (last && Math.abs(th.y - last.top) <= tol) last.cells.push(th);
    else rows.push({ top: th.y, cells: [th] });
  }
  return rows.flatMap((r) => r.cells.sort((a, b) => a.x - b.x).map((c) => c.item));
}

/** the texts joined with an empty line, a line and an empty line between them (cards with nothing written are left out) */
export function joinTexts(texts: string[]): string {
  return texts
    .map((t) => t.trim())
    .filter(Boolean)
    .join(CARD_SEP);
}

/** every card's text of a saved board, in reading order (a deck's cards one after the other, the front card first) */
export function textsOfBoard(d: BoardData): string[] {
  const cards = Array.isArray(d.cards) ? d.cards : [];
  const decks = new Map<string, typeof cards>();
  const things: { x: number; y: number; item: string[] }[] = [];
  for (const c of cards) {
    if (!c || typeof c.text !== "string") continue;
    if (c.groupId) decks.set(c.groupId, [...(decks.get(c.groupId) ?? []), c]);
    // (a card on its own is placed by its middle; a card of a deck by its top edge)
    else things.push({ x: c.x ?? 0, y: (c.y ?? 0) - (c.h ?? 0) / 2, item: [c.text] });
  }
  for (const m of decks.values()) {
    const ordered = m.slice().sort((a, b) => (a.stack ?? 0) - (b.stack ?? 0));
    things.push({ x: ordered[0].x ?? 0, y: ordered[0].y ?? 0, item: ordered.map((c) => c.text) });
  }
  return readingOrder(things).flat();
}

/** several boards as one text: each board's name as a header, then its cards. Boards with nothing written are left out. */
export function formatBoards(boards: { name: string; texts: string[] }[]): string {
  return boards
    .map((b) => ({ name: b.name, body: joinTexts(b.texts) }))
    .filter((b) => b.body)
    .map((b) => `${b.name}\n\n${b.body}`)
    .join(BOARD_SEP);
}
