import { Fragment, useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import { flushSync } from "react-dom";
import CardView from "./components/CardView";
import ControlMenu from "./components/ControlMenu";
import FontSlider from "./components/FontSlider";
import MarkTriangles from "./components/MarkTriangles";
import Guide from "./components/Guide";
import StartScreen from "./components/StartScreen";
import ZoomControls from "./components/ZoomControls";
import VoiceInput from "./components/VoiceInput";
import Walkthrough from "./components/Walkthrough";
import WalkthroughOffer from "./components/WalkthroughOffer";
import { Engine, HOLD_MS, type Bubble, type Card } from "./lib/engine";
import { createVoice } from "./lib/voice";
import { haptic } from "./lib/haptics";
import type { CaretLayout } from "./lib/caret";
import { COLORS, TITLE_GAP, contrastWith, isDark, textColorFor } from "./lib/theme";
import { textWidth } from "./lib/textWidth";
import { openMarkdownFiles, writeFile, type FileHandleLike } from "./lib/files";
import { copyText } from "./lib/clipboard";
import { canWriteQuietly, ensureWrite, forgetHandle, recallHandle, rememberHandle, renameFile, type DeviceFile } from "./lib/handles";
import { fileNameFor, markdownToBoard } from "./lib/markdown";
import { getLang, t, useLang } from "./lib/i18n";
import { metrics, safe, useCompact, useMobileUi } from "./lib/ui";

type Phase = "intro" | "touch";

const DOUBLE_TAP_MS = 340;
const DOUBLE_TAP_SLOP = 26;
const TAP_SLOP = 10;
const CREATE_COOLDOWN_MS = 750;

interface Down {
  pointerId: number;
  x: number;
  y: number;
  t: number;
  /** null = the press started on empty canvas (pan / frame) */
  card: Card | null;
  wasActive: boolean;
  /** Shift / Ctrl / Cmd held = "second hand" behaviour */
  second: boolean;
  /** the press was held (touch / mouse): it picked the card, or it is drawing a selection frame — it is not a click */
  held: boolean;
  moved: boolean;
  /** a finger (not a mouse): a press on a card carries nothing until it has been held */
  touch: boolean;
  /** the hold has lifted the card: the finger carries it now */
  lifted: boolean;
  /** the finger began to drag before the hold: it pans the board */
  panning: boolean;
}

export default function App() {
  const [engine] = useState(() => new Engine(window.innerWidth, window.innerHeight));
  const lang = useLang();
  const fa = lang === "fa";
  const u = metrics(useCompact());
  const mobile = useMobileUi();
  const sa = safe(u.edge);
  const [, force] = useReducer((n: number) => n + 1, 0);
  const downRef = useRef<Down | null>(null);
  /**
   * The way back to the board that was open when the main menu was called up (null = no board has been opened yet). The menu is meant
   * to be a short visit: a click on any empty place of it goes straight back to the board.
   */
  const boardBack = useRef<(() => void) | null>(null);

  const [phase, setPhase] = useState<Phase>("intro");
  const [guide, setGuide] = useState(false);
  const guideRef = useRef(false);
  guideRef.current = guide;
  // the search panel (the boards, with the search bar: the search button under dark mode): while it is open the board's own keys are not for the board
  const [boardsOpen, setBoardsOpen] = useState(false);
  const boardsRef = useRef(false);
  boardsRef.current = boardsOpen;
  // touch / mouse mode: the fingers that are down, a pinch in progress, the last tap (for double-tap), a press being held
  const touchPts = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{ d: number; cx: number; cy: number } | null>(null);
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null);
  /** a phone: the last tap that selected a single card (a second one on the same card, soon after, is a double tap = type mode) */
  const lastCardTap = useRef<{ t: number; x: number; y: number; id: string } | null>(null);
  const lastTouchUp = useRef(-Infinity);
  /** type mode: a finger that went down on the text being typed in — a tap is the device's, a quick swipe pans the board */
  const textSwipe = useRef<{ pointerId: number; x: number; y: number; t: number; panning: boolean; from: number; to: number } | null>(null);
  /** a short word at the top of the screen ("Copied") */
  const [flash, setFlash] = useState<string | null>(null);
  const flashTimer = useRef(0);
  const say = (text: string) => {
    setFlash(text);
    window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlash(null), 1800);
  };
  useEffect(() => () => window.clearTimeout(flashTimer.current), []);
  const createAfter = useRef(0);
  // A completed board touch must not click a button or select text that moved under it.
  const boardTouch = useRef(false);
  // a phone / tablet: a card that is selected does not pop the device keyboard up by itself (double-tap it to type)
  const [coarse] = useState(() => typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches);
  // the board is open (a phone first — and it works with a mouse and a keyboard on a computer, too)
  const pointerMode = phase === "touch";
  const mobilePointer = pointerMode && mobile;
  const pointerRef = useRef(false);
  pointerRef.current = pointerMode;
  const holdTimer = useRef(0);
  // a phone: TYPE MODE — the card whose text box has the keyboard (null = no card is being typed in)
  const [typeId, setTypeId] = useState<string | null>(null);
  /**
   * The group whose title is a text box right now (null = none). It is the title itself that turns into the text box, where it sits —
   * when the group has just been made, and whenever its title is tapped afterwards. Same size, same line, same corners as the title.
   */
  const [editGid, setEditGid] = useState<string | null>(null);
  // the first time: an offer of a walkthrough of the controls
  const [walk, setWalk] = useState(false);
  // the walkthrough itself (it is played from the offer, or from the menu)
  const [tour, setTour] = useState(false);
  // the board's title box at the top of the screen
  const titleRef = useRef<HTMLInputElement>(null);
  const [titleFocus, setTitleFocus] = useState(false);
  /** counts the boards made with "New board": the title box takes the focus (on a computer) so that the title can be typed at once */
  const [titleAsk, setTitleAsk] = useState(0);
  /** the walkthrough was offered (the very first time): the title is asked for once the person has skipped it or watched it */
  const titleAfterWalk = useRef(false);
  /** the .md file each board is linked to (a file the person chose): it is written to again, quietly, whenever the board is saved */
  const fileHandles = useRef(new Map<string, FileHandleLike>());

  /* main loop: engine -> render ------------------------------------------ */
  useEffect(() => {
    let raf = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (engine.step(now)) force();
    };
    raf = requestAnimationFrame(loop);
    const save = window.setInterval(() => engine.flush(), 1500);
    const onResize = () => {
      engine.resize(window.innerWidth, window.innerHeight);
      force();
    };
    const onUnload = () => engine.flush();
    const onKey = (e: KeyboardEvent) => {
      // the list of previous boards is open: it has its own keys (Esc is taken before it gets here)
      if (boardsRef.current) return;
      // the delete question comes first: Enter says yes, Esc says no, and nothing is typed meanwhile
      if (engine.confirm) {
        if (e.key === "Enter" || e.key === "Escape") {
          e.preventDefault();
          engine.answerDelete(e.key === "Enter");
          force();
        } else if (!e.ctrlKey && !e.metaKey && !e.altKey) e.preventDefault();
        return;
      }
      // touch / mouse, a computer: Enter on a selected deck goes into writing mode (its top card is typed in), like holding the deck
      if (e.key === "Enter" && pointerRef.current && engine.selectedGroup && !engine.activeId && !engine.multi.size && !guideRef.current && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
        const f = document.activeElement as HTMLElement | null;
        if (!(f && (f.tagName === "INPUT" || f.tagName === "TEXTAREA" || f.tagName === "BUTTON" || f.isContentEditable))) {
          e.preventDefault();
          if (engine.typeInGroup()) force();
          return;
        }
      }
      // A selected card can always be typed into with the device's own keyboard: when its text box has lost the focus
      // (a click on a button, a card that has just appeared …) the next typing key brings the focus back to it.
      const act = engine.activeId ? document.querySelector<HTMLTextAreaElement>(`[data-card="${engine.activeId}"] textarea`) : null;
      const ae = document.activeElement as HTMLElement | null;
      const inOtherField = !!ae && (ae.tagName === "INPUT" || ae.isContentEditable || (ae.tagName === "TEXTAREA" && ae !== act));
      const k = e.key;
      const typingKey =
        !e.ctrlKey && !e.metaKey && !e.altKey && (k.length === 1 || k === "Enter" || k === "Backspace" || k === "Delete" || k.startsWith("Arrow") || k === "Home" || k === "End");
      if (act && !act.readOnly && ae !== act && !inOtherField && !guideRef.current && typingKey) act.focus({ preventScroll: true });
      const tag = document.activeElement?.tagName;
      const typing = tag === "TEXTAREA" || tag === "INPUT";
      if ((e.key === "z" || e.key === "Z") && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && !typing && !guideRef.current) {
        e.preventDefault();
        engine.undo();
        force();
      } else if (e.key === "Escape") {
        engine.restoreAll();
        engine.clearAllSelection();
        setGuide(false);
        force();
      } else if ((e.key === "Delete" || e.key === "Backspace") && engine.multi.size && !typing) {
        e.preventDefault();
        engine.deleteSelected();
        force();
      } else if (
        (e.key === "ArrowLeft" || e.key === "ArrowRight") &&
        engine.selectedGroup &&
        !typing
      ) {
        engine.cycle(engine.selectedGroup, e.key === "ArrowRight" ? 1 : -1);
        force();
      }
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("beforeunload", onUnload);
    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(save);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("beforeunload", onUnload);
      window.removeEventListener("keydown", onKey);
    };
  }, [engine]);

  /* the engine shows a card's buttons at once, makes them smaller and puts the multi-selection's bar at the bottom */
  useEffect(() => {
    engine.touchUi = true;
    engine.dirty = true;
  }, [engine]);

  /* a phone's own keyboard: how tall it is. It slides up over a few hundred ms and reports itself many times on the way: only where it has
     come to rest counts (a moment after the last report). How tall it turned out to be is remembered, so that the next time type mode is
     entered the card is put in the right place at once. (The board itself never chases the keyboard: type mode is entered ONCE, and from
     then on the zoom, the position of the view and the place of the card are left alone — see Engine.typeFocus.) */
  const kbHeight = useRef(0);
  useEffect(() => {
    try {
      kbHeight.current = Number(localStorage.getItem("cherky:kbh")) || 0;
    } catch {
      /* ignore */
    }
  }, []);
  const kbGuess = () => Math.round(window.innerHeight - (kbHeight.current || window.innerHeight * 0.4));
  useEffect(() => {
    const vv = window.visualViewport;
    if (!mobilePointer || !vv) return;
    let timer = 0;
    const settle = () => {
      const bottom = vv.offsetTop + vv.height;
      const kb = window.innerHeight - bottom;
      if (kb > 110) {
        kbHeight.current = Math.round(kb);
        try {
          localStorage.setItem("cherky:kbh", String(kbHeight.current));
        } catch {
          /* ignore */
        }
        // (the keyboard has come up for good: a line that it covers is brought into sight)
        followRef.current();
      }
    };
    const upd = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(settle, 110);
    };
    settle();
    vv.addEventListener("resize", upd);
    vv.addEventListener("scroll", upd);
    return () => {
      window.clearTimeout(timer);
      vv.removeEventListener("resize", upd);
      vv.removeEventListener("scroll", upd);
    };
  }, [mobilePointer]);
  const activeNow = engine.activeId;
  const typeOn = mobilePointer && !!activeNow && typeId === activeNow;
  const typeOnRef = useRef(false);
  typeOnRef.current = typeOn;
  // TYPE MODE: the card is put in place before the first paint after the text box took the focus, in one glide — and that is the ONLY
  // time the view is moved for it: while type mode lasts the zoom, the position of the view and the card stay exactly as they are,
  // whatever is typed, whatever the keyboard does (the engine holds them: Engine.viewLocked). Leaving type mode keeps the view as it is:
  // the board does not zoom back out.
  useLayoutEffect(() => {
    if (!typeOn) return;
    engine.typeFocus(kbGuess());
    return () => engine.typeRelease();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, typeOn, activeNow]);
  // TYPE MODE: the line that is being typed on stays in sight. When it goes under the keyboard (a new line, a card that grows …) the board
  // glides up, a line at a time — the card itself is not moved. It only follows when the text or the cursor changes, never while the person is
  // swiping the board around to look at other cards. (`kbTop`: where the keyboard begins; with no keyboard on the screen, the screen's bottom.)
  const followNow = () => {
    if (!typeOnRef.current) return;
    const vv = window.visualViewport;
    const bottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
    const kbTop = window.innerHeight - bottom > 110 ? bottom : window.innerHeight;
    engine.followCaret((vv ? vv.offsetTop : 0) + 80, kbTop - 16);
  };
  const followRef = useRef(followNow);
  followRef.current = followNow;
  const typedCard = typeOn ? engine.activeCard : undefined;
  const followKey = typedCard ? `${typedCard.id}|${typedCard.text}|${engine.caret}|${Math.round(typedCard.h)}` : "";
  useLayoutEffect(() => {
    if (followKey) followRef.current();
  }, [followKey]);
  const titleOn = mobilePointer && !!editGid;
  useLayoutEffect(() => {
    if (!titleOn || !editGid) return;
    engine.typeFocus(kbGuess(), editGid);
    return () => engine.typeRelease();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, titleOn, editGid]);
  useEffect(() => () => window.clearTimeout(holdTimer.current), []);

  /* the engine wants a group's title to become a text box: the group has just been made, or the title was pointed at with a hand */
  useEffect(() => {
    if (!engine.nameWant) return;
    engine.nameWant = null;
    const gid = engine.selectedGroup;
    if (!gid) return;
    setEditGid(gid);
    force();
  });

  /* a new board asks for its title — and so does the very first board, but only once the walkthrough is out of the way: skipped, or watched to its end */
  useEffect(() => {
    if (!titleAsk || !pointerMode || walk || tour) return;
    // (on a phone the keyboard is not brought up for a new board — except this once, because the person has just been told what to do)
    if (coarse && !titleAfterWalk.current) return;
    const t = window.setTimeout(() => {
      if (!engine.activeId && !engine.selectedGroup) titleRef.current?.focus({ preventScroll: true }); // (its text is selected: typing replaces it)
      titleAfterWalk.current = false;
      setTitleAsk(0); // (once: opening a board later on does not ask again)
    }, 80);
    return () => window.clearTimeout(t);
  }, [engine, titleAsk, pointerMode, coarse, walk, tour]);

  /* the board's .md file: a file that was chosen is written again, a moment after the board has been saved */
  /** the boards that are known to have no file on the device (so that they are not looked up again and again) */
  const noHandle = useRef(new Set<string>());
  /** the file on the device a board was opened from: the one in memory, or the one the browser remembers from an earlier visit */
  const handleFor = async (id: string): Promise<DeviceFile | null> => {
    const mem = fileHandles.current.get(id);
    if (mem) return mem as DeviceFile;
    if (noHandle.current.has(id)) return null;
    const h = await recallHandle(id);
    if (h) {
      fileHandles.current.set(id, h);
      return h;
    }
    noHandle.current.add(id);
    return null;
  };
  useEffect(() => {
    const timers = new Map<string, number>();
    engine.onFlush = () => {
      const id = engine.boardId;
      if (noHandle.current.has(id)) return;
      const md = engine.markdown(); // (the board as it is now, even if another one is opened before the timer is up)
      window.clearTimeout(timers.get(id));
      timers.set(
        id,
        window.setTimeout(async () => {
          timers.delete(id);
          const h = await handleFor(id);
          // (a file from an earlier visit has to be allowed again first — that is asked for when the board is renamed, never behind the person's back)
          if (!h || !(await canWriteQuietly(h))) return;
          try {
            await writeFile(h, md);
          } catch {
            fileHandles.current.delete(id);
            engine.toast(t("The .md file could not be updated — save it again"));
          }
        }, 600),
      );
    };
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      engine.onFlush = null;
    };
  }, [engine]);

  /**
   * The walkthrough is offered (once) in the very same render that opens a board — no timer, no waiting: the notification is on the
   * screen together with the board. It is called wherever a board is opened.
   */
  const offerWalk = () => {
    try {
      if (localStorage.getItem("cholo:walkthrough") === "seen") return;
    } catch {
      /* ignore */
    }
    titleAfterWalk.current = true;
    setWalk(true);
  };
  const closeWalk = () => {
    setWalk(false);
    // (skipped, or about to be watched: either way the title is next — once the walkthrough is over)
    if (titleAfterWalk.current) setTitleAsk((n) => n || 1);
    try {
      localStorage.setItem("cholo:walkthrough", "seen");
    } catch {
      /* ignore */
    }
  };

  const onLine = useCallback((id: string, y: number) => engine.setLineY(id, y), [engine]);
  const onFit = useCallback((id: string, h: number) => { if (engine.setCardHeight(id, h)) force(); }, [engine]);
  const onLayout = useCallback((l: CaretLayout) => engine.setCaretLayout(l), [engine]);
  const onNativeSelect = useCallback((id: string, a: number, b: number) => {
    engine.setNativeSelection(id, a, b);
    force();
  }, [engine]);
  const onEditingEnd = useCallback((id: string) => {
    setTypeId((current) => current === id ? null : current);
    if (engine.kbWant === id) engine.kbWant = null;
  }, [engine]);

  /* dark mode: the page behind the board follows */
  useEffect(() => {
    const r = document.documentElement;
    r.style.background = engine.dark ? "#171719" : "#ffffff";
    r.style.colorScheme = engine.dark ? "dark" : "light";
    r.classList.toggle("dark-ui", engine.dark);
  }, [engine.dark]);

  /* voice capture: the recogniser reports back into the engine */
  useEffect(() => {
    engine.voiceCtl = createVoice({
      state: (s, note) => engine.voiceStatus(s, note),
      interim: (t) => engine.voiceInterimText(t),
      final: (t) => engine.voiceFinal(t),
      hearing: (h) => engine.voiceHeard(h),
    });
    return () => {
      engine.stopVoice();
      engine.voiceCtl = null;
    };
  }, [engine]);

  /* the board's .md file ------------------------------------------------------ */
  /**
   * The main menu: choose .md files on the device and open them as boards. One file opens at once; several are added to the list of
   * boards (the menu stays). Resolves to a message when that did not work, or to say what was added.
   */
  const openFiles = async (): Promise<string | null> => {
    let files;
    try {
      files = await openMarkdownFiles();
    } catch {
      return "That file could not be opened.";
    }
    if (!files.length) return null;
    let added = 0;
    let last: { name: string; plain: boolean } | null = null;
    for (const f of files) {
      const r = markdownToBoard(f.text, f.name);
      if (!r) continue;
      engine.importBoard(r.title, r.data);
      // (a file made by cherky keeps being updated — and the link is remembered; an ordinary note is only read: it is never written over)
      if (f.handle && !r.plain) {
        fileHandles.current.set(engine.boardId, f.handle);
        noHandle.current.delete(engine.boardId);
        void rememberHandle(engine.boardId, f.handle);
      }
      added++;
      last = { name: f.name, plain: r.plain };
    }
    if (!last) return "There is nothing to load in that file — it needs some text.";
    if (added > 1) return `Added ${added} boards`;
    startPointer();
    engine.toast(last.plain ? `Opened · ${last.name} · each paragraph is a card` : `Opened · ${last.name}`);
    return null;
  };
  /** the main menu: a board got a new name — in the app, and in the file on the device it was opened from (its title inside, and its name where the browser allows) */
  const renameBoardEverywhere = async (id: string, name: string) => {
    engine.renameBoard(id, name);
    const h = await handleFor(id);
    const m = engine.markdownOf(id);
    if (!h || !m) return;
    if (!(await ensureWrite(h))) return;
    try {
      await writeFile(h, m.md);
      await renameFile(h, fileNameFor(m.name));
    } catch {
      engine.toast(t("The .md file could not be updated — save it again"));
    }
  };
  /** the main menu: boards are thrown away (the app's copies; a file on the device stays where it is) */
  const removeBoards = (ids: string[]) => {
    for (const id of ids) {
      engine.removeBoard(id);
      fileHandles.current.delete(id);
      noHandle.current.add(id);
      void forgetHandle(id);
    }
  };

  /* a board in touch / mouse mode, and the way back to the main menu --------- */
  const startPointer = () => {
    engine.voiceCtl?.preload(["en", "fa"]);
    boardBack.current = startPointer;
    offerWalk();
    setPhase("touch");
    force();
  };
  const goMenu = () => {
    engine.flush();
    setPhase("intro");
  };

  /* a pinch zooms the board — except in type mode, when the zoom is held where it is (the size of a card's text is set with the A button
     under it) */
  const boardRef = useRef<HTMLDivElement>(null);
  // the garbage can: where it is drawn is where the engine takes a drop to be on it
  const binRef = useRef<HTMLDivElement>(null);
  const binWas = useRef(false);
  useLayoutEffect(() => {
    const el = binRef.current;
    if (!el) {
      engine.bin = null;
      return;
    }
    const r = el.offsetWidth / 2;
    const bottom = parseFloat(getComputedStyle(el).bottom);
    engine.bin = { x: window.innerWidth / 2, y: window.innerHeight - (Number.isFinite(bottom) ? bottom : 30) - r, r };
  });
  // a small tick under the finger when the cards come over the can
  useEffect(() => {
    if (engine.binHot && !binWas.current) haptic(12);
    binWas.current = engine.binHot;
  });
  useEffect(() => {
    const el = boardRef.current;
    if (!el) return;
    const inUi = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.("[data-ui]");
    // A pinch on a trackpad arrives as a wheel event with Ctrl held (so does Ctrl + the wheel of a mouse). The page itself must not zoom.
    const onPinchWheel = (e: WheelEvent) => {
      if (!e.ctrlKey || inUi(e.target)) return;
      e.preventDefault();
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      const f = Math.exp(-dy * (Math.abs(dy) >= 40 ? 0.0012 : 0.01)); // (a trackpad sends small steps, the notch of a wheel a big one)
      engine.zoomAt(e.clientX, e.clientY, f);
      force();
    };
    // Safari on a computer reports a trackpad pinch as gesture events. (On a phone the two fingers are handled by the board itself.)
    const desktop = !window.matchMedia?.("(pointer: coarse)").matches;
    let last = 1;
    const gStart = (e: Event) => {
      if (inUi(e.target)) return;
      e.preventDefault();
      last = 1;
    };
    const gChange = (e: Event) => {
      if (inUi(e.target)) return;
      e.preventDefault();
      const g = e as unknown as { scale: number; clientX?: number; clientY?: number };
      const f = g.scale / last;
      last = g.scale;
      engine.zoomAt(g.clientX ?? window.innerWidth / 2, g.clientY ?? window.innerHeight / 2, f);
      force();
    };
    el.addEventListener("wheel", onPinchWheel, { passive: false });
    // A browser scrolls an overflow:hidden box to bring a focused text box into view — that would shift the whole board by itself.
    const noScroll = () => {
      if (el.scrollTop || el.scrollLeft) {
        el.scrollTop = 0;
        el.scrollLeft = 0;
      }
      if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
    };
    el.addEventListener("scroll", noScroll);
    window.addEventListener("scroll", noScroll);
    if (desktop) {
      el.addEventListener("gesturestart", gStart);
      el.addEventListener("gesturechange", gChange);
    }
    return () => {
      el.removeEventListener("wheel", onPinchWheel);
      el.removeEventListener("scroll", noScroll);
      window.removeEventListener("scroll", noScroll);
      el.removeEventListener("gesturestart", gStart);
      el.removeEventListener("gesturechange", gChange);
    };
  }, [engine]);

  /* mouse / touch fallback ---------------------------------------------- */
  const clearHold = () => {
    window.clearTimeout(holdTimer.current);
    holdTimer.current = 0;
  };
  const resetTaps = () => {
    lastTap.current = null;
    lastCardTap.current = null;
  };
  const focusMobileText = (card: Card) => {
    const end = Array.from(card.text).length;
    engine.setNativeSelection(card.id, end, end);
    // Render and focus inside the original gesture, not a delayed keyboard proxy.
    flushSync(() => { setTypeId(card.id); force(); });
    const input = document.querySelector<HTMLTextAreaElement>(`[data-card="${card.id}"] textarea`);
    if (!input) return;
    input.focus({ preventScroll: true });
    input.setSelectionRange(input.value.length, input.value.length);
    // A double tap is also the browser's "select this word" gesture, which lands a moment after the tap: for the first instants of type
    // mode the selection is kept collapsed, so that only the blinking caret shows (a long press later still selects, as it always did).
    const id = card.id;
    const until = performance.now() + 800;
    const collapse = () => {
      const el = document.querySelector<HTMLTextAreaElement>(`[data-card="${id}"] textarea`);
      if (!el || document.activeElement !== el || el.selectionStart === el.selectionEnd) return;
      el.setSelectionRange(el.value.length, el.value.length);
      const n = Array.from(el.value).length;
      engine.setNativeSelection(id, n, n);
      force();
    };
    const onSel = () => { if (performance.now() < until) collapse(); };
    document.addEventListener("selectionchange", onSel);
    [0, 30, 90, 180, 320, 500, 720].forEach((ms) => window.setTimeout(collapse, ms));
    window.setTimeout(() => document.removeEventListener("selectionchange", onSel), 860);
  };
  /** TYPE MODE is over: whatever text box has the keyboard lets go of it. true = one was open. */
  const leaveTypeMode = () => {
    const f = document.activeElement as HTMLElement | null;
    const field = !!f && (f.tagName === "TEXTAREA" || f.tagName === "INPUT");
    const was = field || typeOnRef.current || !!editGid || titleFocus;
    if (field) f?.blur();
    setTypeId(null);
    setEditGid(null);
    engine.kbWant = null;
    return was;
  };
  const createFromGesture = (x: number, y: number) => {
    const now = performance.now();
    if (now < createAfter.current) return;
    createAfter.current = now + CREATE_COOLDOWN_MS;
    resetTaps();
    const card = engine.addCard(x, y);
    if (card && mobilePointer) focusMobileText(card);
  };
  const armHold = () => {
    clearHold();
    holdTimer.current = window.setTimeout(() => {
      holdTimer.current = 0;
      const d = downRef.current;
      if (!d || d.held || d.moved || pinchRef.current) return;
      if (d.card) {
        if (d.touch) {
          // (a finger) the press on the card has been held: the card is lifted — from now on the finger carries it
          if (!engine.liftCard(d.x, d.y, performance.now())) return;
          d.lifted = true;
        } else if (engine.holdType(d.card)) {
          if (mobilePointer && engine.activeCard) focusMobileText(engine.activeCard);
        } else if (!engine.holdPick(d.card)) return;
      } else engine.holdFrame(d.x, d.y, performance.now());
      d.held = true;
      resetTaps();
      haptic(24); // the card is ready to be moved: a tick under the finger
      force();
    }, HOLD_MS);
  };
  const onPointerDownCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    const ui = !!(e.target as HTMLElement).closest("textarea, input, [data-ui]");
    if (e.isPrimary) boardTouch.current = e.pointerType === "touch" && !ui;
    if (ui) resetTaps();
  };
  const swallowTouchMouse = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!boardTouch.current || e.detail === 0) return;
    e.preventDefault();
    e.stopPropagation();
  };
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const el = e.target as HTMLElement;
    if (el.closest("[data-ui]")) return;
    if (engine.confirm) {
      engine.answerDelete(false);
      resetTaps();
      force();
      return;
    }
    const onText = !!el.closest("textarea");
    if (e.pointerType === "touch") {
      touchPts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touchPts.current.size === 2) {
        clearHold();
        engine.cancelMouse();
        downRef.current = null;
        textSwipe.current = null;
        resetTaps();
        boardTouch.current = true;
        const [a, b] = [...touchPts.current.values()];
        pinchRef.current = { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
        e.preventDefault();
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        force();
        return;
      }
      if (touchPts.current.size > 2) return;
    }
    if (onText) {
      // Native text taps and long presses belong to the device. But in TYPE MODE a quick swipe of a finger — also one that starts on the text
      // being typed in — pans the board, to look at the other cards: it is followed from here (see onPointerMove).
      const ta = el.closest("textarea") as HTMLTextAreaElement;
      if (e.pointerType === "touch" && mobilePointer && typeOnRef.current && touchPts.current.size === 1) {
        textSwipe.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), panning: false, from: ta.selectionStart, to: ta.selectionEnd };
      }
      return;
    }
    if (e.pointerType === "touch") e.preventDefault();
    const second = e.shiftKey || e.ctrlKey || e.metaKey;
    const now = performance.now();
    const touch = e.pointerType === "touch";
    // (a finger) a press on a card picks nothing up: the card has to be held first (see armHold), so a touch never moves a card by accident
    const r = engine.pointerDown(e.clientX, e.clientY, now, second, touch && !second);
    const base = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, t: now, second, held: false, moved: false, touch, lifted: false, panning: false };
    downRef.current = r?.type === "card"
      ? { ...base, card: r.card, wasActive: r.wasActive }
      : { ...base, card: null, wasActive: false };
    if (pointerMode && !second) armHold();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    force();
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "touch" && touchPts.current.has(e.pointerId)) {
      touchPts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const pr = pinchRef.current;
      if (pr && touchPts.current.size >= 2) {
        const [a, b] = [...touchPts.current.values()];
        const d = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
        const cx = (a.x + b.x) / 2;
        const cy = (a.y + b.y) / 2;
        engine.zoomAt(pr.cx, pr.cy, d / pr.d);
        engine.panBy(cx - pr.cx, cy - pr.cy);
        pr.d = d;
        pr.cx = cx;
        pr.cy = cy;
        force();
        return;
      }
    }
    const ts = textSwipe.current;
    if (ts && ts.pointerId === e.pointerId) {
      if (!ts.panning) {
        if (Math.hypot(e.clientX - ts.x, e.clientY - ts.y) <= TAP_SLOP) return;
        // (a finger that was held on the text first and then moved is the device's own gesture — the cursor, a selection: not a swipe)
        if (performance.now() - ts.t > 380) {
          textSwipe.current = null;
          return;
        }
        ts.panning = true;
        engine.panFromPress(ts.x, ts.y, performance.now());
      }
      engine.pointerMove(e.clientX, e.clientY, performance.now());
      force();
      return;
    }
    const d = downRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > TAP_SLOP) {
      d.moved = true;
      clearHold();
      resetTaps();
      // a finger that starts to drag on a card before it was held pans the board — the card stays where it is
      if (d.touch && d.card && !d.lifted && !d.panning) {
        d.panning = true;
        engine.panFromPress(d.x, d.y, performance.now());
      }
    }
    engine.pointerMove(e.clientX, e.clientY, performance.now());
  };
  /** a swipe that began on the text ends: the board stays where it was swiped to, and the text cursor where it was */
  const endTextSwipe = (ts: NonNullable<typeof textSwipe.current>) => {
    textSwipe.current = null;
    if (!ts.panning) return;
    engine.pointerUp();
    const ta = engine.activeId ? document.querySelector<HTMLTextAreaElement>(`[data-card="${engine.activeId}"] textarea`) : null;
    if (ta) {
      // (a swipe is not a tap: whatever the device did with the lift of the finger, the cursor goes back to where it was)
      [0, 50, 150].forEach((ms) =>
        window.setTimeout(() => {
          if (document.activeElement === ta && (ta.selectionStart !== ts.from || ta.selectionEnd !== ts.to)) ta.setSelectionRange(ts.from, ts.to);
        }, ms),
      );
    }
    force();
  };
  const onPointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (textSwipe.current?.pointerId === e.pointerId) endTextSwipe(textSwipe.current);
    clearHold();
    resetTaps();
    touchPts.current.delete(e.pointerId);
    if (touchPts.current.size < 2) pinchRef.current = null;
    if (downRef.current?.pointerId === e.pointerId) {
      downRef.current = null;
      engine.cancelMouse();
    }
    force();
  };
  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    clearHold();
    const now = performance.now();
    if (e.pointerType === "touch") {
      lastTouchUp.current = now;
      touchPts.current.delete(e.pointerId);
      if (pinchRef.current) {
        if (touchPts.current.size < 2) pinchRef.current = null;
        downRef.current = null;
        force();
        return;
      }
    }
    if (textSwipe.current?.pointerId === e.pointerId) {
      endTextSwipe(textSwipe.current);
      return;
    }
    const d = downRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    downRef.current = null;
    if (e.pointerType === "touch") e.preventDefault();
    const tap = !d.held && !d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < TAP_SLOP && now - d.t < 500;
    if (!tap) {
      if (d.lifted && !d.moved && d.card) {
        // held and let go without moving: a selected deck is typed in, anything else is picked
        if (engine.holdType(d.card)) {
          if (mobilePointer && engine.activeCard) focusMobileText(engine.activeCard);
        } else if (!engine.holdPick(d.card)) engine.pointerUp();
      } else engine.pointerUp();
      resetTaps();
      force();
      return;
    }
    engine.cancelMouse();
    if (!d.card) {
      lastCardTap.current = null;
      if (e.pointerType === "touch" && now < createAfter.current) { force(); return; }
      // a tap on empty board ends TYPE MODE, wherever the text was being typed: a card, a group's title or the board's title
      const wasTyping = leaveTypeMode();
      const wp = engine.worldOf(e.clientX, e.clientY);
      const frameGid = wasTyping || d.second ? null : engine.frameAt(wp.x, wp.y);
      engine.clearAllSelection();
      // a tap inside the frame of an open group (not on one of its cards) selects the group: its own buttons show
      if (frameGid) engine.selectGroup(frameGid, true);
      if (e.pointerType === "touch" && !d.second) {
        const lt = lastTap.current;
        if (lt && now - lt.t < DOUBLE_TAP_MS && Math.hypot(e.clientX - lt.x, e.clientY - lt.y) < DOUBLE_TAP_SLOP) {
          createFromGesture(e.clientX, e.clientY);
        } else lastTap.current = { t: now, x: e.clientX, y: e.clientY };
      }
    } else if (d.second || (pointerMode && engine.multi.size > 0)) {
      resetTaps();
      engine.toggleMulti(d.card);
    } else {
      // type mode is on, or a text box has the keyboard (a card, a group's title, the board's title), and ANOTHER card is tapped: the tap only
      // ends it — the other card is not selected. (Whatever else is selected is let go of in the same way: see Engine.pointCard.)
      const f = document.activeElement as HTMLElement | null;
      const typingNow = typeOnRef.current || !!editGid || titleFocus || (!!f && (f.tagName === "TEXTAREA" || f.tagName === "INPUT"));
      if (typingNow && engine.activeId !== d.card.id && !d.wasActive) {
        leaveTypeMode();
        engine.clearAllSelection();
        resetTaps();
        force();
        return;
      }
      // (the side of a deck that was tapped decides which way its cards are turned: see Engine.pointCard)
      engine.clickCard(d.card, d.wasActive, engine.worldOf(e.clientX, e.clientY).x);
      lastTap.current = null;
      if (e.pointerType === "touch" && mobilePointer && (!d.card.groupId || engine.isExpanded(d.card.groupId))) {
        const lt = lastCardTap.current;
        if (lt && lt.id === d.card.id && now - lt.t < DOUBLE_TAP_MS && Math.hypot(e.clientX - lt.x, e.clientY - lt.y) < DOUBLE_TAP_SLOP) {
          lastCardTap.current = null;
          if (engine.typeInCard(d.card)) focusMobileText(d.card);
        } else lastCardTap.current = { t: now, x: e.clientX, y: e.clientY, id: d.card.id };
      } else lastCardTap.current = null;
    }
    force();
  };
  const onDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (performance.now() - lastTouchUp.current < 700 || boardTouch.current) {
      e.preventDefault();
      return;
    }
    const el = e.target as HTMLElement;
    if (el.closest("[data-ui], textarea") || engine.confirm) return;
    const w = engine.worldOf(e.clientX, e.clientY);
    const onCard = engine.hitTest(w.x, w.y, { margin: 4 });
    if (onCard) {
      if (!(pointerMode && engine.multi.size > 0)) engine.showControls(onCard.card);
    } else createFromGesture(e.clientX, e.clientY);
    force();
  };
  /**
   * A trackpad's two-finger scroll and a mouse wheel both arrive as wheel events (a pinch arrives with Ctrl held and is handled above).
   * A mouse wheel clicks in whole steps — 100 / 120 px on a computer, or whole lines — and never sideways; a trackpad sends many small,
   * often fractional steps, in both directions. The wheel zooms (as it always did); two fingers on a trackpad pan the board.
   */
  const lastPad = useRef(0);
  const onWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey) return; // (a pinch: see the listener above)
    if ((e.target as HTMLElement).closest("[data-ui]")) return;
    const wd = (e.nativeEvent as unknown as { wheelDeltaY?: number }).wheelDeltaY;
    const notch =
      e.deltaMode !== 0 ||
      (e.deltaX === 0 && Number.isInteger(e.deltaY) && Math.abs(e.deltaY) >= 40 && typeof wd === "number" && wd !== 0 && wd % 120 === 0);
    const now = performance.now();
    // (a trackpad's flick ends in a tail of events: they stay a pan even when one of them happens to look like a notch)
    const pad = !notch || now - lastPad.current < 160;
    if (pad) {
      lastPad.current = now;
      engine.panBy(-e.deltaX, -e.deltaY);
    } else engine.wheel(e.clientX, e.clientY, e.deltaY);
    force();
  };

  /** the copy button of a selected card, deck or several cards: all the text in them goes on the clipboard (clean: only what is written) */
  const copySelection = async () => {
    const text = engine.selectionText();
    if (!text) {
      say(t("Nothing to copy"));
      return;
    }
    say((await copyText(text)) ? t("Copied") : t("Could not copy"));
  };

  /* render --------------------------------------------------------------- */
  const v = engine.view;
  const order = engine.order();
  // A card that lies over another one — and a copy that has just been made — shows a faint shadow along its bottom edge only, like the cards
  // of a deck (which have their own). `order` runs from the back to the front, so a card covers whatever comes before it.
  const lifted = new Set<string>();
  {
    const at = order.map((c) => {
      const pl = engine.place(c);
      const w = c.w * pl.s;
      const h = c.h * pl.s;
      return { c, l: pl.cx - w / 2, r: pl.cx + w / 2, t: pl.cy - h / 2, b: pl.cy + h / 2, on: !engine.isStashed(c) && !c.dying && c.o > 0.25 };
    });
    at.forEach((a, i) => {
      if (a.c.lifted) lifted.add(a.c.id);
      if (!a.on || a.c.groupId) return;
      for (let j = 0; j < i; j++) {
        const b = at[j];
        if (b.on && a.l < b.r - 2 && a.r > b.l + 2 && a.t < b.b - 2 && a.b > b.t + 2) {
          lifted.add(a.c.id);
          return;
        }
      }
    });
  }
  /**
   * The selected deck whose card counter has to be drawn ABOVE its selection outline — the outline is drawn over every card, so the
   * badge on the front card is lifted into its own layer on top of it. Only while the deck is shut: an open group has no outline.
   */
  const liftGid = engine.selectedGroup && engine.multi.size === 0 && engine.expAmt(engine.selectedGroup) <= 0.004 ? engine.selectedGroup : null;
  const bubbles = engine.cardBubbles();
  /** the garbage can: it shows while cards are dragged (and while what was dropped on it is being sucked in) */
  const binOn = pointerMode && !tour && (engine.dragActive || engine.sucking);
  const binLit = engine.binHot || engine.sucking;
  /** the little triangles: a mark on a card (see Engine.markBubbles) */
  const markSpots = engine.markBubbles();
  const pile = engine.pileRect();
  const framed = new Set<string>();
  // the board's title box: as wide as its words, under "cherky" at the top left, within the room before the menu buttons (on the right)
  const boardShown = engine.boardName === "Untitled" ? t("Untitled") : engine.boardName;
  const slashW = 8;
  // the room the title may have: from where it starts to the round buttons at the right
  const titleRoom = Math.min(300, engine.W - 2 * u.edge - u.btn - 14 - slashW);
  const titleText = textWidth(boardShown || t("Untitled"), 12.5, fa) + 8;
  const titleInputW = Math.max(40, Math.min(Math.max(titleText, titleFocus ? 140 : 0), titleRoom));
  // a phone: only the card that is in type mode takes touches on its text — for every other card a tap is a tap on the card (select it;
  // a double tap types). Nothing is faded while a card is being typed in: every other card keeps its full strength.
  const lockText = mobile;
  /** what a card's title is: the reading title, or the title itself as a text box (it is only ever the front card of a deck that has one) */
  const titleMode = (c: Card): "tag" | "edit" => (c.stack === 0 && !!c.groupId && editGid === c.groupId ? "edit" : "tag");
  // touch / mouse: the multi-selection's buttons sit on a pill at the bottom of the page
  const barParts = pointerMode && engine.multi.size > 0 ? bubbles.filter((b) => b.kind !== "swatch") : [];
  const pill = barParts.length
    ? {
        left: Math.min(...barParts.map((b) => b.x - b.r)) - 9,
        right: Math.max(...barParts.map((b) => b.x + b.r)) + 9,
        top: Math.min(...barParts.map((b) => b.y - b.r)) - 7,
        bottom: Math.max(...barParts.map((b) => b.y + b.r)) + 7,
      }
    : null;
  const bubbleLabel = (b: Bubble) =>
    t(
      b.kind === "trash" ? "Delete"
      : b.kind === "color" ? "Change colour"
      : b.kind === "yes" ? "Confirm delete"
      : b.kind === "duplicate" ? "Duplicate"
      : b.kind === "copy" ? "Copy the text"
      : b.kind === "font" ? "Text size"
      : b.kind === "group" ? "Make a group of the selected cards"
      : b.kind === "out" ? "Take the top card out of the group"
      : b.kind === "ungroup" ? "Ungroup"
      : b.kind === "expand" ? (engine.isExpanded(engine.selectedGroup) ? "Close the group back into a deck" : "Expand the group: see all its cards at once")
      : "Cancel",
    );
  // The round buttons around cards are filled with the colour of the card(s) they belong to — fully (a selection of cards of different
  // colours: all of them, side by side — see Engine.barColors). Their line and their icon are the colour of the app's card palette that
  // stands out best from that fill, so they are always readable on it.
  const ink = engine.dark ? COLORS.card : COLORS.umber;
  const barColors = pointerMode && !tour ? engine.barColors() : [];
  // (cards of different colours — several picked cards, an open group: the bar is not filled with any of them. It is white, with the app's dark
  // colour for its line and its icons — in the dark mode the other way round)
  const barMixed = barColors.length > 1;
  const barInk = barColors.length === 0 || barMixed ? ink : contrastWith(barColors);
  const barFill = barColors.length === 0 ? "transparent" : barMixed ? (engine.dark ? "#26262a" : "#ffffff") : barColors[0];
  const ring = (on: boolean): React.CSSProperties => ({
    background: barFill,
    color: barInk,
    borderStyle: "solid",
    // (a button that is switched on — the colours are open, the group is open — shows it with a heavier line)
    borderWidth: on ? 2.6 : 1.3,
    borderColor: barInk,
  });

  return (
    <div
      ref={boardRef}
      className="fixed inset-0 touch-none select-none overflow-hidden"
      style={{
        // dark mode: only the white background turns into the colour of the text; cards keep their colours
        background: engine.dark ? "#171719" : "#ffffff",
        transition: "background .45s ease",
      }}
      onPointerDownCapture={onPointerDownCapture}
      onMouseDownCapture={swallowTouchMouse}
      onMouseUpCapture={swallowTouchMouse}
      onClickCapture={swallowTouchMouse}
      onPointerDown={onPointerDown}
      // (a press on the bare board must not take the keyboard focus away from the card that is being typed in — the phone's keyboard
      // would close. The engine itself lets go of the focus when a card is deselected.)
      onMouseDown={(e) => {
        if (!(e.target as HTMLElement).closest("textarea, input, [data-ui]")) {
          e.preventDefault();
          // A click on the bare board must let go of whatever was holding the focus: a button (so that the next Enter is not
          // swallowed), the board's title, or a group's title. The text of a card keeps it — the phone's keyboard stays open.
          const f = document.activeElement as HTMLElement | null;
          const typingInCard = f?.tagName === "TEXTAREA" && !!f.closest("[data-card]");
          if (f && !typingInCard) f.blur();
        }
      }}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onDoubleClick={onDoubleClick}
      onWheel={onWheel}
    >
      {/* world */}
      <div
        className="absolute left-0 top-0"
        style={{
          transform: `translate(${v.panX}px, ${v.panY}px) scale(${v.zoom})`,
          transformOrigin: "0 0",
        }}
      >
        {order.map((c, i) => {
          // an expanded group: its frame is drawn right under the first of its cards (above everything that is behind the group)
          let frame: React.ReactNode = null;
          if (c.groupId && !framed.has(c.groupId)) {
            framed.add(c.groupId);
            const f = engine.expFrame(c.groupId);
            if (f) {
              const sel = engine.selectedGroup === c.groupId;
              const bw = Math.max(1.5, 1.5 / v.zoom);
              frame = (
                <div
                  key={`frame-${c.groupId}`}
                  aria-hidden
                  className="pointer-events-none absolute"
                  style={{
                    left: f.x,
                    top: f.y,
                    width: f.w,
                    height: f.h,
                    zIndex: i,
                    opacity: Math.min(1, f.e * 1.8),
                    boxSizing: "border-box",
                    borderRadius: 26 * (c.s || 1),
                    // (selected: a solid line in the same colour and weight as a selected card's; not selected: a thin, faint one)
                    border: sel ? `${Math.max(2.5, 1.5 / v.zoom)}px solid ${engine.dark ? COLORS.gold : COLORS.clay}` : `${bw}px solid ${engine.dark ? "rgba(216,213,204,0.34)" : "rgba(71,68,64,0.3)"}`,
                    background: engine.dark ? "rgba(216,213,204,0.05)" : "rgba(71,68,64,0.04)",
                    transition: "border-color .2s, background-color .2s",
                  }}
                />
              );
            }
          }
          const pl = engine.place(c);
          // everything on a card is drawn at zoom × the card's own scale: the title's gap is worked out in card px so that it is
          // TITLE_GAP screen px at every zoom level
          const kk = v.zoom * pl.s;
          return (
          <Fragment key={c.id}>
          {frame}
          <CardView
            card={c}
            place={pl}
            titleGap={TITLE_GAP / kk}
            z={i + 1}
            active={engine.activeId === c.id}
            openness={engine.expAmt(c.groupId)}
            lifted={lifted.has(c.id)}
            titleUp={engine.titleUp(c)}
            boardBg={engine.dark ? "#171719" : "#ffffff"}
            nativeSelect={pointerMode}
            mobileInput={mobilePointer}
            picked={engine.multi.has(c.id) && (!c.groupId || c.stack === 0 || engine.expAmt(c.groupId) > 0.5)}
            sel={c.id === engine.activeId ? engine.selRange() : null}
            marked={engine.marqueeHits.has(c.id) && (!c.groupId || c.stack === 0 || engine.expAmt(c.groupId) > 0.5)}
            caret={engine.caretOf(c.id)}
            onLayout={onLayout}
            onLine={onLine}
            onSelect={onNativeSelect}
            onEditingEnd={onEditingEnd}
            onFit={onFit}
            autoFocus={!mobile && pointerMode}
            textLocked={lockText && !(typeOn && c.id === typeId)}
            groupName={
              c.stack === 0 && c.groupId && !engine.isStashed(c)
                ? titleMode(c) === "edit"
                  ? engine.groupNames[c.groupId] ?? "" // (as it is while typing, spaces included)
                  : engine.groupName(c.groupId)
                : ""
            }
            titleMode={titleMode(c)}
            titleInk={ink}
            onRename={() => {
              // after the group has been made, the ONLY way in is a tap exactly on its title: the title becomes a text box where it is
              setEditGid(c.groupId);
              force();
            }}
            onRenameEnd={() => {
              setEditGid((g) => (g === c.groupId ? null : g));
              // (a title that was erased goes back to the default: there is always a reading title)
              if (!(engine.groupNames[c.groupId as string] ?? "").trim()) engine.setGroupName(c.groupId as string, "Untitled");
              force();
            }}
            onTitle={(t) => { engine.setGroupName(c.groupId as string, t); force(); }}
            // (the selected deck's counter is drawn above the selection outline instead — see below)
            count={c.stack === 0 && c.groupId && c.groupId !== liftGid ? engine.membersOf(c.groupId).length : 1}
            onText={(id, t, caret) => { engine.setText(id, t, caret); force(); }}
          />
          </Fragment>
          );
        })}
        {/* a selected deck: one solid line round the whole deck (the front card and the edges of the cards under it), right on its
            edge — the same line, weight and colour as a selected card's. (An open group's frame is its own outline: see above.) */}
        {(() => {
          const gid = engine.selectedGroup;
          // (while the garbage can has cards in its pull they are closing into little circles: the deck's line would be left round nothing)
          if (!gid || engine.multi.size || engine.sucking || engine.pull > 0.004 || engine.expAmt(gid) > 0.004) return null;
          const mem = engine.membersOf(gid).filter((m) => !engine.isStashed(m));
          if (!mem.length) return null;
          let l = Infinity;
          let r = -Infinity;
          let tp = Infinity;
          let b = -Infinity;
          for (const m of mem) {
            const p = engine.place(m);
            l = Math.min(l, p.cx - (m.w * p.s) / 2);
            r = Math.max(r, p.cx + (m.w * p.s) / 2);
            // (the deck's top line: a card that is on its way to the front hangs lower for a moment — the outline does not follow it down)
            tp = Math.min(tp, p.cy - (m.h * p.s) / 2 - p.drop * p.s);
            b = Math.max(b, p.cy + (m.h * p.s) / 2);
          }
          const front = mem[0];
          return (
            <div
              aria-hidden
              className="pointer-events-none absolute"
              style={{
                left: l,
                top: tp,
                width: r - l,
                height: b - tp,
                zIndex: order.length + 2,
                opacity: front.o,
                borderRadius: 20 * front.s,
                outline: `2.5px solid ${isDark(front.color) ? COLORS.gold : COLORS.clay}`,
                outlineOffset: 0,
              }}
            />
          );
        })()}
        {/* the selected deck's card counter: the same badge as on the front card, in its own layer above the selection outline, so
            that the line never runs through it */}
        {liftGid &&
          (() => {
            const mem = engine.membersOf(liftGid);
            const front = mem[0];
            if (!front || mem.length < 2) return null;
            const p = engine.place(front);
            const w = front.w * p.s;
            const h = front.h * p.s;
            return (
              <div
                aria-hidden
                className="pointer-events-none absolute"
                style={{ left: p.cx - w / 2, top: p.cy - h / 2 - p.drop * p.s, width: w, height: h, zIndex: order.length + 4, opacity: front.o }}
              >
                <div
                  className="absolute flex items-center justify-center rounded-full font-bold"
                  style={{
                    right: -7 * p.s,
                    top: 24 * p.s,
                    minWidth: 20 * p.s,
                    height: 20 * p.s,
                    padding: `0 ${5 * p.s}px`,
                    fontSize: 10 * p.s,
                    lineHeight: 1,
                    background: textColorFor(front.color),
                    color: front.color,
                    boxShadow: `0 0 0 ${2.5 * p.s}px #ffffff`,
                    fontFamily: getLang() === "fa" ? '"Estedad", "Inter", sans-serif' : undefined,
                  }}
                >
                  {t("{n}", { n: mem.length })}
                </div>
              </div>
            );
          })()}
        {/* the marks: little triangles at the top right corner of their card, or of their group — drawn inside the board's own layer, so
            that they are pinned to the corner whatever the zoom or the position of the board. See MarkTriangles. */}
        {!tour && <MarkTriangles spots={markSpots} ink={ink} view={v} z={order.length + 6} onPress={(b) => { engine.pressBubble(b); force(); }} />}
        {/* snapping: thin guide lines (very faint) show what the dragged card has snapped to */}
        {engine.guides && engine.moving && (
          <>
            {engine.guides.v.map((g, i) => (
              <div
                key={`gv${i}`}
                aria-hidden
                className="pointer-events-none absolute"
                style={{ left: g.x - 0.5 / v.zoom, top: g.y0 - 14 / v.zoom, width: 1 / v.zoom, height: g.y1 - g.y0 + 28 / v.zoom, zIndex: order.length + 3, background: engine.dark ? COLORS.card : COLORS.umber, opacity: 0.22 }}
              />
            ))}
            {engine.guides.h.map((g, i) => (
              <div
                key={`gh${i}`}
                aria-hidden
                className="pointer-events-none absolute"
                style={{ top: g.y - 0.5 / v.zoom, left: g.x0 - 14 / v.zoom, height: 1 / v.zoom, width: g.x1 - g.x0 + 28 / v.zoom, zIndex: order.length + 3, background: engine.dark ? COLORS.card : COLORS.umber, opacity: 0.22 }}
              />
            ))}
          </>
        )}
      </div>

      {/* the selection frame: drawn while a hold on empty board is dragged (or Shift + drag) round the cards to pick; the cards it touches are
          outlined as picked meanwhile */}
      {engine.marquee && (
        <div
          aria-hidden
          className="pointer-events-none fixed z-[34]"
          style={{
            left: Math.min(engine.marquee.x0, engine.marquee.x1),
            top: Math.min(engine.marquee.y0, engine.marquee.y1),
            width: Math.abs(engine.marquee.x1 - engine.marquee.x0),
            height: Math.abs(engine.marquee.y1 - engine.marquee.y0),
            borderRadius: 10,
            background: engine.dark ? "rgba(227,209,165,0.14)" : "rgba(227,209,165,0.22)",
            border: `2px dashed ${engine.dark ? COLORS.gold : COLORS.umber}`,
          }}
        />
      )}

      {/* chrome: top-left — "cherky" is the way back to the main menu */}
      {pointerMode && (
        <button
          type="button"
          data-ui
          onClick={goMenu}
          aria-label={t("Main menu")}
          title={t("Main menu")}
          className={`fixed z-30 cursor-pointer rounded-2xl p-1.5 text-left transition active:scale-95 ${engine.dark ? "hover:bg-white/10" : "hover:bg-black/5"}`}
          style={{ left: `calc(${sa.left} - 6px)`, top: `calc(${sa.top} - 6px)` }}
        >
          {/* (the name keeps its own font and size in Farsi too) */}
          <div dir="ltr" className={`keep-latin keep-latin-tight font-semibold leading-none tracking-tight ${engine.dark ? "text-card" : "text-ink"}`} style={{ fontSize: u.btn < 40 ? 14 : 15 }}>cherky</div>
        </button>
      )}

      {/* the board's title: just its name, written as "/name" — no box, no line. A phone: under "cherky"; a wider screen: at the top, in the
          middle. "Untitled" until it is changed; it is also the name of the .md file */}
      {pointerMode && (
        <label
          data-ui
          dir="ltr"
          className="fixed z-[48] flex cursor-text items-center rounded-lg px-1.5"
          style={{
            height: 24,
            left: `calc(${sa.left} - 6px)`,
            top: `calc(${sa.top} + 19px)`,
            color: ink,
            background: titleFocus ? (engine.dark ? "rgba(216,213,204,0.1)" : "rgba(71,68,64,0.07)") : "transparent",
            transition: "background-color .15s ease",
          }}
        >
          <span aria-hidden className="select-none text-[12.5px] font-semibold opacity-45" style={{ width: slashW }}>/</span>
          <input
            ref={titleRef}
            aria-label={t("Board title")}
            title={t("Board title")}
            dir="auto"
            autoComplete="off"
            spellCheck={false}
            maxLength={60}
            placeholder={t("Untitled")}
            value={boardShown}
            onChange={(e) => { engine.setBoardName(e.target.value); force(); }}
            onFocus={(e) => {
              e.currentTarget.select();
              setTitleFocus(true);
              engine.clearAllSelection(); // (typing a title is not typing into a card)
              force();
            }}
            onBlur={() => {
              setTitleFocus(false);
              engine.setBoardName(engine.boardName.trim() || "Untitled");
              force();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === "Escape") {
                e.preventDefault();
                e.currentTarget.blur();
              }
              e.stopPropagation(); // (the board's own keys — Delete, Enter, D … — are not for this box)
            }}
            className="min-w-0 border-0 bg-transparent p-0 text-[12.5px] font-semibold outline-none placeholder:opacity-50"
            style={{ width: titleInputW, color: ink, textAlign: "left" }}
          />
        </label>
      )}

      {/* chrome: top-right — one circular button; everything the top bar used to hold is in its drop-down */}
      {pointerMode && (
      <ControlMenu
        engine={engine}
        onGuide={() => setGuide((g) => !g)}
        onBoards={() => { leaveTypeMode(); setBoardsOpen(true); }}
        onUndo={() => { leaveTypeMode(); engine.undo(); }}
        onChange={force}
      />
      )}

      {/* the search panel: the main menu's own page (its list, its search bar, its picking of boards with delete / send / copy), without its New
          board and Open boards buttons and the description at the end */}
      {boardsOpen && (
        <StartScreen
          panel
          onLoad={(id) => {
            setBoardsOpen(false);
            // (the board that is open stays as it is; any other one replaces it — the open one is saved first)
            if (id !== engine.boardId) {
              leaveTypeMode();
              engine.openBoard(id);
              force();
            }
          }}
          boards={() => engine.boards()}
          onRename={renameBoardEverywhere}
          onRemove={removeBoards}
          fileOf={(id) => engine.markdownOf(id)}
          textsOf={(id) => engine.cardTextsOf(id)}
          onDismiss={() => setBoardsOpen(false)}
        />
      )}

      <Guide
        open={guide}
        onClose={() => setGuide(false)}
        onTour={() => { setGuide(false); setTour(true); }}
        onClear={() => { engine.clearAll(); force(); }}
      />

      {/* The round buttons are ONE line, next to each other, sized to fit inside the width of what they belong to, with the icons
          scaled to match: right under the card (once it has been selected twice) and right under the group (selected once) — an OPEN
          group has its line on TOP, over its title — and at the BOTTOM of the page for a multi-selection (second-hand pinches, a frame,
          shift-clicks) — whatever is selected. A card or group that is TALLER than it is wide has its buttons in a column down its right
          side instead.
            card:  bin · colours (a drop) · text size · duplicate
            group: take the top card out · ungroup · expand · duplicate
            several cards: bin · colours · make a group — each acts on every selected card together
          While the delete question is open the first two are ✓ and ✕; the small colour circles are a second line under the buttons.
          Every button is filled with the colour of the selected card(s) — and its line and icon contrast with it.
          This line is drawn on the page itself, ABOVE EVERYTHING else of the board (cards, frames, titles, marks, the voice / zoom / text-size
          controls, the garbage can, the menu — z 54 / 55; only the full-page screens are higher), so it is never covered by anything lying
          next to the card or group it belongs to. Nothing here moves or animates, and there are no words. */}
      {pill && !tour && (
        <div
          data-ui
          className="fixed z-[54] rounded-full"
          style={{
            left: pill.left,
            top: pill.top,
            width: pill.right - pill.left,
            height: pill.bottom - pill.top,
            background: engine.dark ? "#26262a" : "#ffffff",
            border: `1px solid ${engine.dark ? "rgba(216,213,204,0.22)" : "rgba(71,68,64,0.16)"}`,
            boxShadow: "0 2px 6px rgba(71,68,64,0.14), 0 14px 28px -14px rgba(71,68,64,0.45)",
          }}
        />
      )}
      {(tour ? [] : bubbles).map((b) => {
        const hot = false;
        if (b.kind === "swatch") {
          return (
            <button
              key={b.color}
              data-ui
              aria-label={t("Colour {color}", { color: b.color ?? "" })}
              onClick={() => { engine.pressBubble(b); force(); }}
              onMouseDown={(e) => e.preventDefault()}
              className={`fixed z-[55] rounded-full ${pointerMode ? "hit-pad" : ""}`}
              style={{
                left: b.x - b.r,
                top: b.y - b.r,
                width: b.r * 2,
                height: b.r * 2,
                background: b.color,
                boxShadow: `inset 0 0 0 1px rgba(71,68,64,0.35), 0 0 0 ${engine.selectionColor() === b.color ? 3 : 2}px ${hot ? COLORS.gold : engine.dark ? "#171719" : "#ffffff"}`,
              }}
            />
          );
        }
        const label = bubbleLabel(b);
        // the icon grows and shrinks with its button (24 px in a 46 px button)
        const ic = (k: number) => Math.max(12, Math.round(b.r * 1.04 * k));
        const sw = { fill: "none", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round" } as const;
        return (
          <button
            key={b.kind}
            data-ui
            aria-label={label}
            title={label}
            disabled={b.off}
            onClick={() => {
              if (b.kind === "copy") {
                void copySelection();
                return;
              }
              engine.pressBubble(b);
              force();
            }}
            onMouseDown={(e) => e.preventDefault()}
            className={`fixed z-[55] flex items-center justify-center rounded-full ${pointerMode ? "hit-pad" : ""}`}
            style={{
              left: b.x - b.r,
              top: b.y - b.r,
              width: b.r * 2,
              height: b.r * 2,
              opacity: b.off ? 0.32 : 1,
              ...ring((hot && !b.off) || (b.kind === "color" && engine.paletteOpen) || (b.kind === "font" && engine.fontOpen) || (b.kind === "expand" && engine.isExpanded(engine.selectedGroup))),
            }}
          >
            {b.kind === "trash" && (
              <svg width={ic(1)} height={ic(1)} viewBox="0 0 24 24" {...sw} strokeWidth="1.8" aria-hidden>
                <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 10v6M14 10v6" />
              </svg>
            )}
            {b.kind === "color" && (
              /* a drop */
              <svg width={ic(1)} height={ic(1)} viewBox="0 0 24 24" {...sw} strokeWidth="1.8" aria-hidden>
                <path d="M12 3.2c3.5 4.3 5.8 7.4 5.8 10.4a5.8 5.8 0 0 1-11.6 0c0-3 2.3-6.1 5.8-10.4z" />
              </svg>
            )}
            {b.kind === "font" && (
              /* a capital A */
              <svg width={ic(1.02)} height={ic(1.02)} viewBox="0 0 24 24" {...sw} strokeWidth="2" aria-hidden>
                <path d="M5 19.5L12 4.5l7 15M8 14.2h8" />
              </svg>
            )}
            {b.kind === "yes" && (
              <svg width={ic(1.1)} height={ic(1.1)} viewBox="0 0 24 24" {...sw} strokeWidth="2.2" aria-hidden>
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            )}
            {b.kind === "no" && (
              <svg width={ic(0.92)} height={ic(0.92)} viewBox="0 0 24 24" {...sw} strokeWidth="2.2" aria-hidden>
                <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
              </svg>
            )}
            {b.kind === "duplicate" && (
              /* a square card, with round corners, with a plus on it */
              <svg width={ic(1.05)} height={ic(1.05)} viewBox="0 0 24 24" {...sw} strokeWidth="1.8" aria-hidden>
                <rect x="4" y="4" width="16" height="16" rx="4" />
                <path d="M12 8.5v7M8.5 12h7" />
              </svg>
            )}
            {b.kind === "copy" && (
              /* two square cards with round corners, one behind the other */
              <svg width={ic(1.05)} height={ic(1.05)} viewBox="0 0 24 24" {...sw} strokeWidth="1.8" aria-hidden>
                <rect x="8.5" y="8.5" width="11.5" height="11.5" rx="3" />
                <path d="M15.5 8.5V7a3 3 0 0 0-3-3H7a3 3 0 0 0-3 3v5.5a3 3 0 0 0 3 3h1.5" />
              </svg>
            )}
            {b.kind === "group" && (
              /* two upright cards, one stacked on the other */
              <svg width={ic(1.1)} height={ic(1.1)} viewBox="0 0 24 24" {...sw} strokeWidth="1.8" aria-hidden>
                <defs>
                  <mask id="group-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
                    <rect width="24" height="24" fill="white" />
                    <rect x="2.6" y="7.6" width="12.8" height="15.8" rx="3.4" fill="black" />
                  </mask>
                </defs>
                <g mask="url(#group-mask)">
                  <rect x="8.5" y="2.5" width="11" height="13" rx="2.2" />
                </g>
                <rect x="4" y="9" width="11" height="12.5" rx="2.2" />
              </svg>
            )}
            {b.kind === "out" && (
              /* the top card of a deck, pulled part of the way out: most of the card behind is still in the deck */
              <svg width={ic(1.1)} height={ic(1.1)} viewBox="0 0 24 24" {...sw} strokeWidth="1.8" aria-hidden>
                <defs>
                  <mask id="card-out-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
                    <rect width="24" height="24" fill="white" />
                    <rect x="2.6" y="8.1" width="13.8" height="15.8" rx="3.4" fill="black" />
                  </mask>
                </defs>
                <g mask="url(#card-out-mask)">
                  <rect x="7.4" y="3.2" width="10.6" height="13.2" rx="2" transform="rotate(14 12.7 9.8)" />
                </g>
                <rect x="4" y="9.6" width="11" height="12.4" rx="2.2" />
              </svg>
            )}
            {b.kind === "expand" && (
              /* an eye */
              <svg width={ic(1.1)} height={ic(1.1)} viewBox="0 0 24 24" {...sw} strokeWidth="1.8" aria-hidden>
                <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            )}
            {b.kind === "ungroup" && (
              /* a cross inside a circle */
              <svg width={ic(1.05)} height={ic(1.05)} viewBox="0 0 24 24" {...sw} strokeWidth="1.9" aria-hidden>
                <circle cx="12" cy="12" r="8.6" />
                <path d="M9.1 9.1l5.8 5.8M14.9 9.1l-5.8 5.8" />
              </svg>
            )}
          </button>
        );
      })}

      {/* every card put away (covered face): the tiny pile on the left. Tap it to bring them back */}
      {pile && (
        <button
          data-ui
          aria-label={t("Bring the cards back")}
          onClick={() => { engine.restoreAll(); force(); }}
          className="fixed z-[48] rounded-2xl transition hover:bg-black/5"
          style={{ left: pile.x, top: pile.y, width: pile.w, height: pile.h }}
        >
          <span className="kbd absolute left-1/2 top-full mt-1 -translate-x-1/2">
            {pile.count === 1 ? t("1 card") : t("{n} cards", { n: pile.count })}
          </span>
        </button>
      )}
      {/* zoom: at the bottom right, in line with the buttons at the top right. (Not while the multi-selection's bar is at the bottom, the
          delete question is open or the walkthrough is playing.) */}
      {pointerMode && !tour && !pill && !engine.confirm && <ZoomControls engine={engine} onChange={force} />}
      {!tour && <FontSlider engine={engine} onChange={force} />}
      {pointerMode && <VoiceInput engine={engine} onChange={force} />}
      {/* the garbage can: the same round button as the others, at the bottom in the middle, while cards are dragged. Drop them on it and they
          are sucked in, and gone (the undo button brings them back). The bin in a card's button bar is still there too. */}
      {binOn && (
        <div
          ref={binRef}
          aria-hidden
          className="bin-in pointer-events-none fixed z-[46]"
          style={{ left: "50%", marginLeft: -u.btn / 2, bottom: `calc(${sa.bottom} + 18px)`, width: u.btn, height: u.btn }}
        >
          <div
            className="flex h-full w-full items-center justify-center rounded-full"
            style={{
              background: binLit ? (engine.dark ? "#3a3628" : "#f3ead0") : engine.dark ? "#26262a" : "#ffffff",
              border: `1.5px solid ${binLit ? (engine.dark ? COLORS.gold : "#b8892b") : ink}`,
              color: binLit ? (engine.dark ? COLORS.gold : COLORS.ink) : ink,
              // (the can swells a little as a card is pulled towards it, and a bit more once the card is on it)
              transform: `scale(${binLit ? 1.24 : (1 + 0.2 * engine.pull).toFixed(3)})`,
              transition: "transform .1s ease-out, background-color .1s ease-out, border-color .1s ease-out",
              boxShadow: "0 8px 18px -10px rgba(71,68,64,0.5)",
            }}
          >
            <svg width={u.btn < 40 ? 16 : 18} height={u.btn < 40 ? 16 : 18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 10v6M14 10v6" />
            </svg>
          </div>
        </div>
      )}

      {phase === "intro" && (
        <StartScreen
          onNew={() => { engine.newBoard(); setTitleAsk((n) => n + 1); startPointer(); }}
          onLoad={(id) => { engine.openBoard(id); startPointer(); }}
          boards={() => engine.boards()}
          onRename={renameBoardEverywhere}
          onRemove={removeBoards}
          onOpenFiles={openFiles}
          fileOf={(id) => engine.markdownOf(id)}
          textsOf={(id) => engine.cardTextsOf(id)}
          // (a board is open and the menu was only visited for a moment: a click on empty space goes back to it)
          onDismiss={boardBack.current ?? undefined}
        />
      )}

      {/* a short word at the top of the screen: "Copied" */}
      {flash && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed z-[56] rounded-full px-4 py-1.5 text-[12px] font-medium"
          style={{
            left: "50%",
            top: `calc(${sa.top} + 6px)`,
            transform: "translateX(-50%)",
            maxWidth: "56vw",
            color: ink,
            background: engine.dark ? "#26262a" : "#ffffff",
            border: `1px solid ${engine.dark ? "rgba(216,213,204,0.22)" : "rgba(71,68,64,0.16)"}`,
            boxShadow: "0 2px 6px rgba(71,68,64,0.14), 0 14px 28px -14px rgba(71,68,64,0.45)",
          }}
        >
          {flash}
        </div>
      )}

      {walk && phase !== "intro" && (
        <WalkthroughOffer
          onStart={() => { closeWalk(); setTour(true); }}
          onSkip={closeWalk}
        />
      )}

      {tour && <Walkthrough onClose={() => setTour(false)} />}
    </div>
  );
}
