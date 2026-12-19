import type { BoardMeta } from "./boards";

/** a saved board together with all the text it holds, ready to be searched */
export interface Indexed {
  meta: BoardMeta;
  texts: string[];
}

/** a board found by what is written INSIDE it: the first card that matches, cut down to a line, and how many more cards match */
export interface ContentHit {
  meta: BoardMeta;
  snippet: string;
  /** the snippet starts / ends in the middle of the text (it is shown with an ellipsis) */
  cutBefore: boolean;
  cutAfter: boolean;
  more: number;
}

export interface Found {
  /** what was looked for, as separate, folded words (every one of them has to be there) */
  terms: string[];
  /** boards whose NAME matches: shown first */
  names: BoardMeta[];
  /** boards with a match in their CONTENTS (the boards already listed by name are not listed again): shown after */
  contents: ContentHit[];
}

/**
 * Writes a text the way it is compared: lower case, one form of the Persian ی / ک (Arabic keyboards type ي / ك) and the half-space as a
 * space. The result is ALWAYS exactly as long as the text, character for character, so a place found in it is the same place in the
 * original.
 */
export function fold(s: string): string {
  let out = "";
  for (const ch of s) {
    let c = ch.toLowerCase();
    if (c.length !== ch.length) c = ch;
    if (c === "ي") c = "ی";
    else if (c === "ك") c = "ک";
    else if (c === "\u200c") c = " ";
    out += c;
  }
  return out;
}

/** every word of the query has to be in the text */
const hasAll = (folded: string, terms: string[]) => terms.every((t) => folded.includes(t));

const BEFORE = 26;
const AFTER = 64;

/**
 * Searches the boards. The NAMES come first; the boards that only match by what is inside them come after. `nameOf` gives the name as it is
 * shown on the screen (a board called "Untitled" shows its name in the language of the interface), which is what is searched.
 * Returns null while there is nothing to look for.
 */
export function searchBoards(entries: Indexed[], query: string, nameOf: (m: BoardMeta) => string): Found | null {
  const terms = fold(query).split(/\s+/).filter(Boolean);
  if (!terms.length) return null;

  const named = entries.filter((e) => hasAll(fold(nameOf(e.meta)), terms));
  // (a name that STARTS with the first word is the best match; after that the most recent board is first)
  const starts = (e: Indexed) => (fold(nameOf(e.meta)).startsWith(terms[0]) ? 0 : 1);
  named.sort((a, b) => starts(a) - starts(b) || b.meta.updated - a.meta.updated);
  const taken = new Set(named.map((e) => e.meta.id));

  const contents: ContentHit[] = [];
  for (const e of entries) {
    if (taken.has(e.meta.id)) continue;
    let first: { flat: string; at: number } | null = null;
    let matches = 0;
    for (const raw of e.texts) {
      const flat = raw.replace(/\s+/g, " ").trim();
      const f = fold(flat);
      if (!hasAll(f, terms)) continue;
      matches++;
      if (!first) first = { flat, at: Math.min(...terms.map((t) => f.indexOf(t))) };
    }
    if (!first) continue;
    const from = Math.max(0, first.at - BEFORE);
    const to = Math.min(first.flat.length, first.at + AFTER);
    contents.push({
      meta: e.meta,
      snippet: first.flat.slice(from, to),
      cutBefore: from > 0,
      cutAfter: to < first.flat.length,
      more: matches - 1,
    });
  }
  contents.sort((a, b) => b.meta.updated - a.meta.updated);

  return { terms, names: named.map((e) => e.meta), contents };
}

/* ---------------------------------------------------------------------------------------------------------------------------
 * the alphabet: Farsi and English titles are kept apart
 * ------------------------------------------------------------------------------------------------------------------------- */

export type Script = "fa" | "en";

const ARABIC = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

/** the script a title is written in: its first letter decides (a title with no letters — digits, symbols — counts as English) */
export function scriptOf(name: string): Script {
  const m = name.match(/\p{L}/u);
  return m && ARABIC.test(m[0]) ? "fa" : "en";
}

/**
 * The boards in alphabetical order, one list for each script (an empty one is left out). The script of the interface comes first.
 * Numbers inside a title are sorted as numbers ("Note 2" comes before "Note 10").
 */
export function alphaGroups(metas: BoardMeta[], nameOf: (m: BoardMeta) => string, faFirst: boolean): { script: Script; items: BoardMeta[] }[] {
  const by: Record<Script, BoardMeta[]> = { en: [], fa: [] };
  for (const m of metas) by[scriptOf(nameOf(m))].push(m);
  const order: Script[] = faFirst ? ["fa", "en"] : ["en", "fa"];
  return order
    .map((script) => {
      const c = new Intl.Collator(script === "fa" ? "fa" : "en", { numeric: true, sensitivity: "base" });
      return { script, items: by[script].slice().sort((a, b) => c.compare(nameOf(a), nameOf(b))) };
    })
    .filter((g) => g.items.length > 0);
}
