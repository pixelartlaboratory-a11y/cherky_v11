// Boards: every board is kept in this browser's localStorage under its own key, with a small index for the "Load boards" list.

export interface BoardMeta {
  id: string;
  name: string;
  /** when it was last saved (ms) */
  updated: number;
  /** how many cards it has */
  cards: number;
}

const INDEX = "cholo:boards";
const LAST = "cholo:last";
/** the single board earlier versions kept */
const LEGACY = "airboard:v1";

export const boardKey = (id: string) => `cholo:board:${id}`;

function read(): BoardMeta[] {
  try {
    const a = JSON.parse(localStorage.getItem(INDEX) ?? "[]");
    return Array.isArray(a) ? a.filter((b): b is BoardMeta => !!b && typeof b.id === "string" && typeof b.name === "string") : [];
  } catch {
    return [];
  }
}

function write(list: BoardMeta[]) {
  try {
    localStorage.setItem(INDEX, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}

export function newBoardId(): string {
  return `b${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

export function setLastBoard(id: string) {
  try {
    localStorage.setItem(LAST, id);
  } catch {
    /* ignore */
  }
}

/** the board that was open last (null = there is none yet) */
export function lastBoardId(): string | null {
  const list = read();
  try {
    const id = localStorage.getItem(LAST);
    if (id && list.some((b) => b.id === id)) return id;
  } catch {
    /* ignore */
  }
  return list.slice().sort((a, b) => b.updated - a.updated)[0]?.id ?? null;
}

/** the one board of earlier versions becomes the first entry of the list */
export function migrateLegacy() {
  try {
    if (read().length) return;
    const raw = localStorage.getItem(LEGACY);
    if (!raw) return;
    const d = JSON.parse(raw);
    const n = Array.isArray(d.cards) ? d.cards.length : 0;
    if (!n) return;
    const id = newBoardId();
    localStorage.setItem(boardKey(id), raw);
    write([{ id, name: "My board", updated: Date.now(), cards: n }]);
    setLastBoard(id);
    localStorage.removeItem(LEGACY);
  } catch {
    /* ignore */
  }
}

export const DEFAULT_NAME = "Untitled";

const cleanName = (name: string) => name.trim().slice(0, 60) || DEFAULT_NAME;

/** a board was saved: its entry in the list is made / brought up to date (the name is the board's own title) */
export function saveMeta(id: string, name: string, cards: number) {
  const list = read();
  const i = list.findIndex((b) => b.id === id);
  const n = cleanName(name);
  if (i >= 0) list[i] = { ...list[i], name: n, updated: Date.now(), cards };
  else list.push({ id, name: n, updated: Date.now(), cards });
  write(list);
  setLastBoard(id);
}

/** the title a saved board has in the list (undefined = it is not in the list) */
export function boardMetaName(id: string): string | undefined {
  return read().find((b) => b.id === id)?.name;
}

/** a saved board as it is stored (JSON text), or null */
export function readBoardRaw(id: string): string | null {
  try {
    return localStorage.getItem(boardKey(id));
  } catch {
    return null;
  }
}

/** every piece of text a saved board holds — the text of its cards and the names of its groups — for searching inside the files */
export function boardTexts(id: string): string[] {
  const raw = readBoardRaw(id);
  if (!raw) return [];
  try {
    const d = JSON.parse(raw) as { cards?: { text?: unknown }[]; names?: Record<string, unknown> };
    const out: string[] = [];
    for (const c of Array.isArray(d.cards) ? d.cards : []) if (c && typeof c.text === "string" && c.text.trim()) out.push(c.text);
    for (const n of Object.values(d.names ?? {})) if (typeof n === "string" && n.trim()) out.push(n);
    return out;
  } catch {
    return [];
  }
}

/** the saved boards, the newest first. Boards with no cards are not kept (except the one that is open). */
export function listBoards(currentId: string): BoardMeta[] {
  const list = read();
  // (a board with no cards is kept when it has been given a title)
  const keep = list.filter((b) => b.cards > 0 || b.id === currentId || b.name !== DEFAULT_NAME);
  if (keep.length !== list.length) {
    for (const b of list) if (!keep.includes(b)) removeBoardData(b.id, false);
    write(keep);
  }
  return keep.slice().sort((a, b) => b.updated - a.updated);
}

export function removeBoardData(id: string, updateIndex = true) {
  try {
    localStorage.removeItem(boardKey(id));
  } catch {
    /* ignore */
  }
  if (updateIndex) write(read().filter((b) => b.id !== id));
}

export function renameBoardMeta(id: string, name: string) {
  const t = name.trim().slice(0, 60);
  if (!t) return;
  write(read().map((b) => (b.id === id ? { ...b, name: t } : b)));
}
