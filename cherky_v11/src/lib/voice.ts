// Voice capture (speech to text) in English and Farsi, built on the Web Speech API.
//
//  - asks for the microphone itself, with a clear message if it is blocked
//  - runs on the device (works offline) when the browser has the language pack installed,
//    otherwise falls back to the browser's online recogniser
//  - keeps listening: browsers end a recognition session every so often, so it restarts by itself
import type { Lang } from "./i18n";

export type VoiceState = "off" | "asking" | "listening" | "error";

/** what the voice controller reports back (the engine implements this) */
export interface VoiceSink {
  state(s: VoiceState, note?: string): void;
  interim(text: string): void;
  final(text: string): void;
  hearing(on: boolean): void;
}

/** what the engine asks of a voice controller */
export interface VoiceCtl {
  readonly supported: boolean;
  start(lang: Lang): void;
  stop(): void;
  setLang(lang: Lang): void;
  /** download the offline voice packs — only a real click may start a download, so this runs from one */
  preload(langs: Lang[]): void;
}

const CODE: Record<Lang, string> = { en: "en-US", fa: "fa-IR" };
const MOBILE = typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

interface Rec {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  processLocally?: boolean;
  start(): void;
  abort(): void;
  [k: string]: unknown;
}
type RecCtor = {
  new (): Rec;
  available?: (o: { langs: string[]; processLocally: boolean }) => Promise<string>;
  install?: (o: { langs: string[]; processLocally: boolean }) => Promise<boolean>;
  prototype: object;
};

function findCtor(): RecCtor | null {
  const w = window as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

type Mic = { ok: true } | { ok: false; msg: string };

/** Triggers the browser's microphone permission prompt (and reports why it failed if it did). */
async function askMic(): Promise<Mic> {
  if (!window.isSecureContext) {
    return { ok: false, msg: "The microphone needs a secure page: open the app over https:// (or localhost)." };
  }
  const md = navigator.mediaDevices;
  if (!md?.getUserMedia) return { ok: true }; // the recogniser will ask by itself
  try {
    const s = await md.getUserMedia({ audio: true });
    s.getTracks().forEach((t) => t.stop());
    return { ok: true };
  } catch (e) {
    const name = (e as DOMException).name;
    if (name === "NotAllowedError" || name === "SecurityError") {
      return { ok: false, msg: "Microphone blocked — allow it from the lock icon in the address bar, then try again." };
    }
    if (name === "NotFoundError" || name === "OverconstrainedError") return { ok: false, msg: "No microphone was found." };
    if (name === "NotReadableError") return { ok: false, msg: "The microphone is being used by another app." };
    return { ok: false, msg: "Could not open the microphone." };
  }
}

export class Voice implements VoiceCtl {
  readonly supported: boolean;
  private Ctor: RecCtor | null;
  private sink: VoiceSink;
  private rec: Rec | null = null;
  private wanted = false;
  private lang: Lang = "en";
  private fails = 0;
  private timer = 0;
  private session = 0;
  /** per language: true = an on-device pack is installed */
  private local = new Map<string, boolean>();
  /** languages where on-device recognition failed and we stay online */
  private online = new Set<string>();

  constructor(sink: VoiceSink) {
    this.sink = sink;
    this.Ctor = typeof window === "undefined" ? null : findCtor();
    this.supported = !!this.Ctor;
  }

  start(lang: Lang) {
    if (!this.Ctor) {
      this.sink.state("error", "Voice capture isn't supported in this browser — try Chrome, Edge or Safari.");
      return;
    }
    this.wanted = true;
    this.lang = lang;
    this.fails = 0;
    const session = ++this.session;
    // a real click lets the browser start an offline-pack download; a hand gesture does not count as one
    const click = !!(navigator as unknown as { userActivation?: { isActive: boolean } }).userActivation?.isActive;
    this.sink.state("asking", "Waiting for microphone permission…");
    void askMic().then((m) => {
      if (!this.wanted || session !== this.session) return;
      if (!m.ok) {
        this.wanted = false;
        this.sink.state("error", m.msg);
        return;
      }
      void this.begin(click);
    });
  }

  stop() {
    this.wanted = false;
    this.session++;
    window.clearTimeout(this.timer);
    const r = this.rec;
    this.rec = null;
    if (r) {
      try {
        r.abort();
      } catch {
        /* already stopped */
      }
    }
    this.sink.hearing(false);
    this.sink.interim("");
    this.sink.state("off");
  }

  setLang(lang: Lang) {
    this.lang = lang;
    if (!this.wanted) return;
    this.sink.interim("");
    const r = this.rec;
    this.rec = null; // events of the old recogniser are ignored from here on
    if (r) {
      try {
        r.abort();
      } catch {
        /* already stopped */
      }
    }
    this.restart(80);
  }

  private restart(delay = 250) {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      if (this.wanted && !this.rec) void this.begin(false);
    }, delay + this.fails * 400);
  }

  /** is an on-device model usable for this language? (and, from a real click, start fetching it) */
  private async useLocal(code: string, click: boolean): Promise<boolean> {
    const C = this.Ctor;
    if (!C || this.online.has(code)) return false;
    const known = this.local.get(code);
    if (known !== undefined) return known;
    if (typeof C.available !== "function" || !("processLocally" in C.prototype)) {
      this.local.set(code, false);
      return false;
    }
    try {
      const st = await C.available({ langs: [code], processLocally: true });
      if (st === "unavailable") {
        this.local.set(code, false);
        return false;
      }
      if (st === "available") {
        this.local.set(code, true);
        return true;
      }
      // "downloadable" is not evidence that the pack is missing: browsers deliberately mask this answer
      // (they report "downloadable" even when the pack is already installed, so a page cannot fingerprint a
      // device). Try offline anyway — if the recogniser refuses the language we fall back to online.
      if (click && typeof C.install === "function") {
        // only a real click may begin the download; a hand gesture is not one
        void C.install({ langs: [code], processLocally: true })
          .then((ok) => {
            if (ok) {
              this.local.set(code, true);
              this.online.delete(code);
            }
          })
          .catch(() => undefined);
      }
      this.local.set(code, true);
      return true;
    } catch {
      /* fall through to online */
    }
    return false;
  }

  /** Called from a real click (the app's start buttons): fetch the offline packs in the background. */
  preload(langs: Lang[]) {
    const C = this.Ctor;
    if (!C || typeof C.install !== "function") return;
    for (const l of langs) {
      const code = CODE[l];
      if (this.local.get(code) === true) continue;
      // one call per language: a language the browser does not offer must not stop the other from installing
      this.online.delete(code);
      void this.useLocal(code, true);
    }
  }

  private async begin(click: boolean) {
    const C = this.Ctor;
    if (!C || !this.wanted) return;
    const lang = this.lang;
    const code = CODE[lang];
    const local = await this.useLocal(code, click);
    if (!this.wanted) return;
    if (lang !== this.lang) {
      void this.begin(false); // the language changed while we were checking
      return;
    }
    const rec = new C();
    rec.lang = code;
    // One long session everywhere. (Phones used to listen one phrase at a time: after every phrase and every silence the recogniser was
    // started again, and the phone's browser plays its own "listening" tone each time it starts — that was the beeping. Phones repeat
    // results in this mode, so every result is put in only once: see `seen`.)
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    if (local) rec.processLocally = true;
    this.rec = rec;
    const born = performance.now();
    let got = false;
    /** the finished phrases that are in already: a phone's browser delivers the same finished result again with the next one */
    const seen = new Set<string>();
    let lastLen = 0;
    const mine = () => rec === this.rec;
    const note = local ? "on-device · works offline" : "online";

    rec.onstart = () => {
      if (mine()) this.sink.state("listening", note);
    };
    rec.onspeechstart = () => {
      if (mine()) this.sink.hearing(true);
    };
    rec.onspeechend = () => {
      if (mine()) this.sink.hearing(false);
    };
    rec.onresult = (e: unknown) => {
      if (!mine()) return;
      const ev = e as { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> };
      let interim = "";
      // (the list of results started over: what was said before may be said again)
      if (ev.results.length < lastLen) seen.clear();
      lastLen = ev.results.length;
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const r = ev.results[i];
        if (r.isFinal) {
          got = true;
          this.fails = 0;
          const key = `${i}:${r[0].transcript}`;
          if (seen.has(key)) continue;
          seen.add(key);
          this.sink.final(r[0].transcript);
        } else {
          interim += r[0].transcript;
        }
      }
      this.sink.interim(interim);
    };
    rec.onerror = (e: unknown) => {
      if (!mine()) return;
      this.onError((e as { error?: string }).error ?? "", local, code);
    };
    rec.onend = () => {
      if (!mine()) return;
      this.rec = null;
      this.sink.hearing(false);
      this.sink.interim("");
      if (!this.wanted) return;
      // ending straight after starting, without a result, means something is wrong: slow down and give up
      if (!got && performance.now() - born < 600) this.fails++;
      if (this.fails > (MOBILE ? 12 : 6)) {
        this.wanted = false;
        this.sink.state("error", "Speech recognition keeps stopping — check the microphone and your connection.");
        return;
      }
      this.restart();
    };
    try {
      rec.start();
    } catch {
      this.rec = null;
      this.fails++;
      this.restart(400);
    }
  }

  private onError(err: string, local: boolean, code: string) {
    switch (err) {
      case "no-speech":
      case "aborted":
        return; // normal: the session ends and onend restarts it
      case "not-allowed":
      case "service-not-allowed":
      case "language-not-supported":
        if (local) {
          // the on-device pack is missing or refused: drop it and carry on online for this language.
          // Restarting explicitly rather than waiting for "end" matters: not every browser fires it after an
          // error, and then voice capture would sit there doing nothing.
          this.online.add(code);
          this.local.set(code, false);
          this.swapOut(150);
          return;
        }
        this.fail(
          err === "language-not-supported"
            ? "This browser can't recognise that language."
            : "Speech recognition isn't allowed — check the microphone permission for this site.",
        );
        return;
      case "network":
        if (local) return; // an on-device pack that cannot reach the network is still an odd error: retry it
        this.fail(
          "Online speech recognition isn't reachable right now, and this browser has no offline pack for it yet. Press Voice once to download the offline pack.",
        );
        return;
      case "audio-capture":
        this.fail("No microphone was found, or it is in use by another app.");
        return;
      default:
        this.fails++;
        if (local) {
          // something unexpected went wrong while trying the on-device pack: do not loop on it
          this.online.add(code);
          this.local.set(code, false);
          this.swapOut(300);
        }
    }
  }

  /** Stops the current recogniser and starts a fresh one shortly — used to switch language mode after an error. */
  private swapOut(delay: number) {
    const r = this.rec;
    this.rec = null;
    if (r) {
      try {
        r.abort();
      } catch {
        /* already stopped */
      }
    }
    this.restart(delay);
  }

  private fail(msg: string) {
    this.wanted = false;
    this.session++;
    window.clearTimeout(this.timer);
    this.rec = null;
    this.sink.hearing(false);
    this.sink.interim("");
    this.sink.state("error", msg);
  }
}

export function createVoice(sink: VoiceSink): VoiceCtl {
  return new Voice(sink);
}
