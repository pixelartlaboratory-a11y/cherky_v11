// Sending boards on: a board's Markdown file goes out through the device's own share sheet (it lists the mail and chat apps, Telegram among
// them) where the device can share files. Everywhere else a mail and a Telegram link carry the text of the board.

import { fileNameFor } from "./markdown";

export interface ShareItem {
  name: string;
  md: string;
}

/** the boards as .md files for the share sheet — null where this device cannot share files */
export function shareFiles(items: ShareItem[]): File[] | null {
  if (typeof navigator === "undefined" || typeof navigator.share !== "function" || typeof navigator.canShare !== "function") return null;
  // (some browsers only take a few kinds of file: a .md that is declared as plain text goes through where "markdown" does not)
  for (const type of ["text/markdown", "text/plain"]) {
    const files = items.map((i) => new File([i.md], fileNameFor(i.name), { type }));
    try {
      if (navigator.canShare({ files })) return files;
    } catch {
      /* the next kind */
    }
  }
  return null;
}

/** opens the share sheet. Closing it without choosing anything is not an error. */
export async function nativeShare(files: File[], title: string): Promise<void> {
  try {
    await navigator.share({ files, title });
  } catch (e) {
    if ((e as { name?: string })?.name === "AbortError") return;
    throw e;
  }
}

/**
 * Send the boards on: the phone's own share sheet pops up (mail, Telegram, WhatsApp … whatever is installed) with the boards' .md files
 * in it. Where a device can share but will not take files, the text of the boards goes through the same sheet instead.
 * Resolves to false when this device has no share sheet at all — the caller then offers a mail and a Telegram link.
 * (The sheet has to be opened straight from the tap: nothing is awaited before it.)
 */
export async function shareBoards(items: ShareItem[]): Promise<boolean> {
  if (typeof navigator === "undefined" || typeof navigator.share !== "function" || !items.length) return false;
  const title = items.length === 1 ? items[0].name : "cherky";
  const files = shareFiles(items);
  if (files) {
    try {
      await nativeShare(files, title);
      return true;
    } catch {
      /* the text below */
    }
  }
  try {
    await navigator.share({ title, text: joined(items, 60000) });
    return true;
  } catch (e) {
    return (e as { name?: string })?.name === "AbortError";
  }
}

const joined = (items: ShareItem[], max: number) => {
  const text = items.map((i) => i.md).join("\n\n---\n\n");
  return text.length > max ? `${text.slice(0, max).trimEnd()}\n…` : text;
};

/** a new mail with the board in it (a link cannot carry a file: the text goes in the message) */
export const mailHref = (items: ShareItem[]) => `mailto:?subject=${encodeURIComponent(items.length === 1 ? items[0].name : "cherky")}&body=${encodeURIComponent(joined(items, 1800))}`;

/** Telegram's own "choose a chat" page, with the board in the message */
export const telegramHref = (items: ShareItem[]) => `https://t.me/share/url?url=%20&text=${encodeURIComponent(joined(items, 3500))}`;
