// A board as a Markdown (.md) file — and back.
//
// The file reads like a normal note: a front-matter block, the board's title, and the text of every card, with the groups as
// headings. Everything that is not text (where a card is, its colour, its layer, which deck it is in, the highlights, the links
// between cards, the view) is kept in HTML comments, which a Markdown viewer does not show. Text that is edited by hand in the file
// is loaded as it is. A plain Markdown file without those comments can be opened too: each paragraph becomes a card.

export interface CardData {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  fontSize: number;
  layer: "fg" | "bg";
  color: string;
  groupId: string | null;
  stack: number;
  z: number;
  marks: [number, number][];
  /** the card carries the little red triangle */
  mark?: boolean;
}

export interface BoardData {
  cards: CardData[];
  ver: number;
  rel?: [string, string][];
  names: Record<string, string>;
  view: { zoom: number; panX: number; panY: number };
  zc: number;
  /** groups that are expanded (their cards laid out in a frame): group id → number of columns */
  exp?: Record<string, number>;
}

export interface ParsedBoard {
  title: string;
  data: BoardData;
  /** the file was an ordinary Markdown note (no cherky comments): its paragraphs became cards */
  plain: boolean;
}

const FORMAT = 1;
const CARD_W = 210;
const CARD_MIN_H = 56;
const MAX_CARDS = 60;

/** JSON that is safe inside an HTML comment (no "<" or ">") */
const j = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c").replace(/>/g, "\\u003e");
/** a card's text must not be able to open or close a comment of ours */
const hide = (t: string) => t.replace(/<!--/g, "<!\u200b--");
const show = (t: string) => t.replace(/<!\u200b--/g, "<!--");
const cpLen = (t: string) => Array.from(t).length;

const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);

/** a file name that every system accepts, from a board's title */
export function fileNameFor(title: string): string {
  const base = title
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return `${base || "Untitled"}.md`;
}

/* ---- board → Markdown ------------------------------------------------------------------------------------------------- */

function cardBlock(c: CardData): string {
  const meta = {
    id: c.id,
    x: Math.round(c.x * 10) / 10,
    y: Math.round(c.y * 10) / 10,
    w: c.w,
    h: c.h,
    fontSize: c.fontSize,
    layer: c.layer,
    color: c.color,
    groupId: c.groupId,
    stack: c.stack,
    z: Math.round(c.z * 1000) / 1000,
    marks: c.marks,
    ...(c.mark ? { mark: true } : {}),
  };
  return `<!-- cholo:card ${j(meta)} -->\n${hide(c.text)}\n<!-- /cholo:card -->`;
}

export function boardToMarkdown(title: string, d: BoardData, savedAt: Date = new Date()): string {
  const name = title.trim() || "Untitled";
  const byPos = (a: CardData, b: CardData) => a.y - b.y || a.x - b.x;
  const loose = d.cards.filter((c) => !c.groupId).sort(byPos);
  const groups = new Map<string, CardData[]>();
  for (const c of d.cards) if (c.groupId) groups.set(c.groupId, [...(groups.get(c.groupId) ?? []), c]);
  const decks = [...groups.entries()]
    .map(([id, m]) => ({ id, cards: m.slice().sort((a, b) => a.stack - b.stack) }))
    .sort((a, b) => byPos(a.cards[0], b.cards[0]));

  const out: string[] = [];
  out.push("---", "app: cherky", `format: ${FORMAT}`, `title: ${JSON.stringify(name)}`, `saved: ${JSON.stringify(savedAt.toISOString())}`, `cards: ${d.cards.length}`, "---", "");
  out.push(`<!-- cholo:board ${j({ ver: d.ver, zc: d.zc, view: d.view, rel: d.rel, ...(d.exp && Object.keys(d.exp).length ? { exp: d.exp } : {}) })} -->`, "");
  out.push(`# ${name.replace(/\n+/g, " ")}`, "");
  if (!d.cards.length) out.push("_This board has no cards yet._", "");
  if (loose.length) {
    out.push("## Cards", "");
    for (const c of loose) out.push(cardBlock(c), "");
  }
  for (const g of decks) {
    const gname = (d.names[g.id] ?? "").trim();
    out.push(`## Group${gname ? ` · ${gname.replace(/\n+/g, " ")}` : ""}`, "");
    out.push(`<!-- cholo:group ${j({ id: g.id, name: gname })} -->`, "");
    for (const c of g.cards) out.push(cardBlock(c), "");
  }
  return out.join("\n");
}

/* ---- Markdown → board ------------------------------------------------------------------------------------------------- */

const unquote = (s: string) => {
  const t = s.trim();
  if (t.startsWith('"')) {
    try {
      return String(JSON.parse(t));
    } catch {
      /* fall through */
    }
  }
  return t.replace(/^'(.*)'$/, "$1");
};

const parseJson = (s: string): Record<string, unknown> | null => {
  try {
    const v = JSON.parse(s);
    return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

const stem = (name: string) => name.replace(/\.(md|markdown|txt)$/i, "").trim();

export function markdownToBoard(source: string, fileName = ""): ParsedBoard | null {
  const md = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");

  // front matter: the title
  let title = "";
  let body = md;
  let appIsCherky = false;
  const fm = /^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(md);
  if (fm) {
    body = md.slice(fm[0].length);
    const t = /^title:[ \t]*(.*)$/m.exec(fm[1]);
    if (t) title = unquote(t[1]);
    // (files written before the app was renamed say "cholo"; both are read the same way)
    appIsCherky = /^app:[ \t]*["']?(?:cherky|cholo)["']?[ \t]*$/m.test(fm[1]);
  }

  const hasMarkers = /<!--\s*cholo:(card|board|group)\b/.test(body);
  if (hasMarkers || appIsCherky) {
    // ---- a board saved by cherky
    const cards: CardData[] = [];
    const seen = new Set<string>();
    const cardRe = /<!--\s*cholo:card\s+(\{[^\n]*?\})\s*-->\n?([\s\S]*?)\n?<!--\s*\/cholo:card\s*-->/g;
    let m: RegExpExecArray | null;
    let n = 0;
    while ((m = cardRe.exec(body)) && cards.length < MAX_CARDS) {
      const meta = parseJson(m[1]);
      if (!meta) continue;
      const text = show(m[2]);
      let id = typeof meta.id === "string" && meta.id ? meta.id : `c${Date.now().toString(36)}i${n}`;
      while (seen.has(id)) id += "x";
      seen.add(id);
      n++;
      const len = cpLen(text);
      const marks: [number, number][] = [];
      if (Array.isArray(meta.marks)) {
        for (const mk of meta.marks) {
          if (!Array.isArray(mk)) continue;
          const a = Math.max(0, Math.min(len, Math.floor(num(mk[0], 0))));
          const b = Math.max(0, Math.min(len, Math.floor(num(mk[1], 0))));
          if (b > a) marks.push([a, b]);
        }
      }
      cards.push({
        id,
        x: num(meta.x, 0),
        y: num(meta.y, 0),
        w: Math.max(80, num(meta.w, CARD_W)),
        h: Math.max(60, num(meta.h, CARD_MIN_H)),
        text,
        fontSize: Math.max(8, Math.min(60, num(meta.fontSize, 17))),
        layer: meta.layer === "bg" ? "bg" : "fg",
        color: typeof meta.color === "string" ? meta.color : "#D8D5CC",
        groupId: typeof meta.groupId === "string" && meta.groupId ? meta.groupId : null,
        stack: Math.max(0, Math.floor(num(meta.stack, 0))),
        z: num(meta.z, n),
        marks,
        ...(meta.mark === true ? { mark: true } : {}),
      });
    }

    // groups: their names, and a deck of one card is not a deck
    const names: Record<string, string> = {};
    const groupRe = /<!--\s*cholo:group\s+(\{[^\n]*?\})\s*-->/g;
    while ((m = groupRe.exec(body))) {
      const g = parseJson(m[1]);
      if (g && typeof g.id === "string" && typeof g.name === "string" && g.name.trim()) names[g.id] = g.name.slice(0, 40);
    }
    const members = new Map<string, CardData[]>();
    for (const c of cards) if (c.groupId) members.set(c.groupId, [...(members.get(c.groupId) ?? []), c]);
    for (const [gid, ms] of members) {
      if (ms.length < 2) {
        // (a card in a deck is held by its top edge; on its own it is held by its centre)
        for (const c of ms) {
          c.y += (c.h * (c.layer === "bg" ? 0.5 : 1)) / 2;
          c.groupId = null;
          c.stack = 0;
        }
        delete names[gid];
      } else {
        ms.sort((a, b) => a.stack - b.stack).forEach((c, i) => (c.stack = i));
      }
    }
    for (const k of Object.keys(names)) if (!members.has(k) || (members.get(k) as CardData[]).length < 2) delete names[k];

    // the board's own comment: the view, the links
    let view = { zoom: 1, panX: 0, panY: 0 };
    let rel: [string, string][] = [];
    let zc = 1;
    let exp: Record<string, number> | undefined;
    const bm = /<!--\s*cholo:board\s+(\{[^\n]*?\})\s*-->/.exec(body);
    const meta = bm ? parseJson(bm[1]) : null;
    if (meta) {
      const v = meta.view as { zoom?: unknown; panX?: unknown; panY?: unknown } | undefined;
      if (v && typeof v.zoom === "number") view = { zoom: Math.min(3, Math.max(0.25, v.zoom)), panX: num(v.panX, 0), panY: num(v.panY, 0) };
      zc = num(meta.zc, 1);
      if (meta.exp && typeof meta.exp === "object") {
        exp = {};
        for (const [k, v] of Object.entries(meta.exp as Record<string, unknown>)) if (members.has(k) && typeof v === "number") exp[k] = v;
      }
      if (Array.isArray(meta.rel)) {
        rel = (meta.rel as unknown[]).filter((r): r is [string, string] => Array.isArray(r) && typeof r[0] === "string" && typeof r[1] === "string" && seen.has(r[0]) && seen.has(r[1]));
      }
    }

    if (!title) {
      const h = /^#[ \t]+(.+)$/m.exec(body.replace(/<!--[\s\S]*?-->/g, ""));
      title = h ? h[1].trim() : "";
    }
    return { title: title || stem(fileName) || "Untitled", data: { cards, ver: 2, rel, names, view, zc, exp }, plain: false };
  }

  // ---- an ordinary Markdown note: every paragraph is a card (a heading goes with the paragraph under it)
  let text = body.replace(/<!--[\s\S]*?-->/g, "");
  const h1 = /^#[ \t]+(.+)$/m.exec(text);
  if (h1) {
    if (!title) title = h1[1].trim();
    text = text.replace(h1[0], "");
  }
  const blocks: string[] = [];
  let carry = "";
  for (const raw of text.split(/\n{2,}/)) {
    const b = raw.trim();
    if (!b || /^(-{3,}|\*{3,}|_{3,})$/.test(b)) continue;
    if (/^#{1,6}[ \t].*$/.test(b) && !b.includes("\n")) {
      carry = carry ? `${carry}\n${b}` : b;
      continue;
    }
    blocks.push(carry ? `${carry}\n\n${b}` : b);
    carry = "";
  }
  if (carry) blocks.push(carry);
  if (!blocks.length) return null;
  const cols = 4;
  const cards: CardData[] = blocks.slice(0, MAX_CARDS).map((t, i) => ({
    id: `c${Date.now().toString(36)}p${i}`,
    x: 160 + (i % cols) * 270,
    y: 180 + Math.floor(i / cols) * 360,
    w: CARD_W,
    h: CARD_MIN_H,
    text: t,
    fontSize: 17,
    layer: "fg" as const,
    color: "#D8D5CC",
    groupId: null,
    stack: 0,
    z: i + 1,
    marks: [],
  }));
  return { title: title || stem(fileName) || "Untitled", data: { cards, ver: 2, rel: [], names: {}, view: { zoom: 1, panX: 0, panY: 0 }, zc: cards.length + 1 }, plain: true };
}
