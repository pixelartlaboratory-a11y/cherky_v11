import type { ReactNode } from "react";
import { fold } from "../lib/boardSearch";

/** a text with the searched words marked (the marks sit on the very same characters: `fold` keeps the length of a text) */
export default function Marked({ text, terms }: { text: string; terms: string[] }) {
  if (!terms.length) return <>{text}</>;
  const f = fold(text);
  const on = new Array<boolean>(text.length).fill(false);
  for (const term of terms) {
    let i = f.indexOf(term);
    while (i >= 0) {
      for (let j = i; j < i + term.length; j++) on[j] = true;
      i = f.indexOf(term, i + term.length);
    }
  }
  const parts: ReactNode[] = [];
  let s = 0;
  while (s < text.length) {
    let e = s;
    while (e < text.length && on[e] === on[s]) e++;
    const seg = text.slice(s, e);
    parts.push(
      on[s] ? (
        <mark key={s} className="rounded-[3px] px-px" style={{ background: "rgba(227,209,165,0.95)", color: "#474440" }}>
          {seg}
        </mark>
      ) : (
        <span key={s}>{seg}</span>
      ),
    );
    s = e;
  }
  return <>{parts}</>;
}
