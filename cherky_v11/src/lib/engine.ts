import {
  BG_OPACITY,
  BG_SCALE,
  CARD_COLORS,
  CARD_H,
  CARD_W,
  COLORS,
  DEFAULT_FONT,
  MAX_FONT,
  MAX_H,
  MIN_FONT,
  MIN_H,
  TITLE_GAP,
  TITLE_H,
} from "./theme";
import { caretXY, cpLen, type CaretLayout } from "./caret";
import { joinTexts, readingOrder, textsOfBoard } from "./copy";
import type { Lang } from "./i18n";
import type { VoiceCtl, VoiceState } from "./voice";
import type { Sfx } from "./sound";
import { boardKey, boardMetaName, DEFAULT_NAME, listBoards, lastBoardId, migrateLegacy, newBoardId, readBoardRaw, removeBoardData, renameBoardMeta, saveMeta, setLastBoard, type BoardMeta } from "./boards";
import { boardToMarkdown, type BoardData } from "./markdown";
import { t } from "./i18n";
import { markerGeometry } from "./marker";

export type Layer = "fg" | "bg";
/** The main pointer pans, selects and creates; with Shift / Ctrl held ("second") a drag draws a selection frame and a tap adds to the selection. */
export type Role = "main" | "second";

export interface Card {
  id: string;
  /** animated centre (world) */
  x: number;
  y: number;
  /** target centre (world) */
  tx: number;
  ty: number;
  w: number;
  h: number;
  text: string;
  fontSize: number;
  layer: Layer;
  /** layer previewed while dragging */
  preview: Layer | null;
  color: string;
  groupId: string | null;
  /** position inside its stack (0 = front) */
  stack: number;
  /** animated stack position (drives the diagonal offset) */
  st: number;
  /** animated scale / opacity */
  s: number;
  o: number;
  z: number;
  dragging: boolean;
  /** highlighter marks: [from, to) ranges of characters */
  marks: [number, number][];
  /** the card carries the little red triangle (a flag the person put on it: see `markBubbles`) */
  mark: boolean;
  /** animated offset (unscaled card px) from the deck while its group is expanded: where the card sits in the frame */
  ox: number;
  oy: number;
  /** dropped on the garbage can: it is being sucked in (it shrinks into the can and is deleted when it is gone) */
  dying?: boolean;
  /** how far the garbage can has the card in its pull right now (0 = not at all … 1 = all the way in): animated, rounds the card into a little circle */
  suck?: number;
  /** a copy that has just been made: it keeps a faint shadow along its bottom edge until it is picked up (see CardView) */
  lifted?: boolean;
}

/** an expanded group: where each card sits relative to the deck (its centre x, its top edge) and the frame around them (unscaled card px) */
export interface ExpLayout {
  pos: Record<string, { dx: number; dy: number }>;
  fx: number;
  fy: number;
  fw: number;
  fh: number;
}

/** The round buttons under the selected card / group / multi-selection (screen pixels): the bin, the colour button, the two layer arrows, the group button (or a group's take-the-top-card-out button), the swatches when open; while the delete question is open: ✓ and ✕. */
export interface Bubble {
  kind: "trash" | "color" | "swatch" | "yes" | "no" | "group" | "out" | "ungroup" | "expand" | "duplicate" | "copy" | "mark" | "font";
  x: number;
  y: number;
  r: number;
  color?: string;
  /** a mark (the little triangle): the card it belongs to, and whether it is on (red) or only offered (hollow outline) */
  id?: string;
  marked?: boolean;
  /** a mark: its card is selected (the triangle has been offered on it), the centre of the corner fillet it turns about, and where its
   *  centre hangs while it is not turned — its centre relative to that pivot (x, y are where its centre is NOW, turned or not) */
  sel?: boolean;
  /** a mark: the one triangle of a CLOSED group that says "there are marked cards inside" (it is only shown, never pressed) */
  group?: boolean;
  /** a mark: the scale of the card it belongs to */
  s?: number;
  px?: number;
  py?: number;
  ox?: number;
  oy?: number;
  /** the card's own rotation, in degrees: the whole mark is turned with it */
  rotation?: number;
  /** the mark has been put on: it has made its quarter turn about the pivot */
  turned?: boolean;
  /** a mark: the colour of the card it belongs to — while the mark is only offered the triangle is filled with it, at 20% */
  cardColor?: string;
  /** a button that has nothing to do right now (a layer arrow when everything is on that layer already, the group button with fewer than two cards): drawn dim */
  off?: boolean;
}

/** All cards put away in a tiny pile at the left of the screen (the Archive button of the menu). */
interface Stash {
  homes: Record<string, Home>;
  /** 0 = the card that was on top */
  rank: Record<string, number>;
  since: number;
  /** where the cards first gather (world) */
  gx: number;
  gy: number;
}


interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The delete question: nothing is deleted without it. */
export interface Confirm {
  ids: string[];
  since: number;
}

export interface Toast {
  id: number;
  text: string;
  until: number;
}

export interface Placement {
  cx: number;
  cy: number;
  rot: number;
  s: number;
  /** a card of a closed deck hangs this far (card px) below the deck's top edge — the group's title and counter cancel it, so they never move */
  drop: number;
  /** how far the garbage can pulls this card in (0 … 1): the card rounds off into a little circle and fades */
  k: number;
}

export interface Hit {
  card: Card;
}

/** where a button bar's buttons are (screen px): a line under / over a card, or a column beside it — and the box the whole bar takes up */
interface BarRow {
  r: number;
  xs: number[];
  ys: number[];
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** a column (beside a card that is taller than it is wide) rather than a line, and the side of the card it is on */
  vertical: boolean;
  side: "right" | "left";
}

/** Selection frame, in screen coordinates. */
export interface Marquee {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export type MouseDownResult =
  | { type: "card"; card: Card; wasActive: boolean }
  | { type: "void" }
  | null;


interface XY {
  x: number;
  y: number;
}





interface Grab {
  kind: "move" | "pan" | "marquee";
  /** cards of an open group that leave it as soon as they really move */
  leave?: string[];
  /** the drag has really started (the finger has moved a little): the garbage can shows */
  moved?: boolean;
  ids: string[];
  anchorId: string;
  offX: number;
  offY: number;
  /** per-card offsets when several selected cards are moved together */
  offs: Record<string, XY> | null;
  /** moving a multi-selection (no stacking on drop) */
  multi: boolean;
  startLayer: Layer;
  pending: Layer;
  baseDepth: number;
  startedAt: number;
  /** pan / marquee: screen position where the pinch started */
  sx0: number;
  sy0: number;
  /** pan: view offset when the pinch started */
  px0: number;
  py0: number;
  /** move: where the cards were picked up, so that a "keep" at the delete question can put them back */
  home: Record<string, Home> | null;
}

interface Home {
  tx: number;
  ty: number;
  layer: Layer;
}

export interface Pointer {
  id: string;
  sx: number;
  sy: number;
  depth: number;
  role: Role;
  grab: Grab | null;
}


// (the storage keys keep their first names, so that boards and settings saved by earlier versions are still found)
const DARK_KEY = "airboard:dark";
/** a frame smaller than this (screen px) counts as a click on empty canvas */
const MIN_FRAME = 8;
/**
 * The round buttons around cards sit in ONE line under the card / group / (imaginary frame around the) multi-selection. They are
 * sized so that the line fits inside the width of that frame — never bigger than BUB_MAX_D, never smaller than BUB_MIN_D — with
 * BUB_GAP between them. The small colour circles are a second line under it, sized the same way.
 */
const BUB_MAX_D = 46;
const BUB_MIN_D = 24;
const BUB_GAP = 8;
/** the button bar sits this far below the card / group it belongs to */
const BAR_ABOVE = 16;
const SW_MAX_D = 28;
const SW_MIN_D = 18;
const SW_GAP = 6;
/** the group-name field is not put higher than this (under the menu buttons at the top of the screen) */
const BUB_TOP = 64;
/** touch / mouse mode: the multi-selection's button bar sits this far above the bottom edge of the page */
const BAR_BOTTOM = 18;
/** touch / mouse mode: hold a press this long (ms) without moving and it becomes a "pick" (on a card) or a frame (on empty canvas) */
export const HOLD_MS = 380;
/**
 * The garbage can's pull: it starts the moment the FINGER (or the cursor) that is carrying the cards comes within this many can-DIAMETERS
 * of the can's button (measured from the button's edge), and grows as the finger comes closer, until it is on the button.
 * (It was 2 and it followed the cards' own edge — the field is now 80% narrower, and it follows the finger.)
 */
const BIN_FIELD = 0.4;
/** the pull has to be this strong (0 … 1) for a drop to count as a drop on the can: the card is nearly its little circle by then */
const BIN_HOT = 0.7;
/**
 * A card that is all the way in the can's pull has become a little circle, SUCK_DOT can-radii wide on the screen (whatever the size
 * and the zoom of the card it was — they all end up the same tiny dot), and almost see-through (SUCK_OPACITY of its strength).
 */
const SUCK_DOT = 0.55;
const SUCK_OPACITY = 0.18;
/** how quickly (ms, the time constant) a card closes into its little circle — and opens out again — and how quickly it shrinks with it */
const SUCK_MS = 45;
/**
 * The card's opacity lets go far faster than its shape does (ms, the time constant): it falls off along an exponential curve, so the
 * card loses its strength at once when it comes into the area — while the circle it closes into takes its time.
 */
const SUCK_FADE_MS = 10;
/** (touch, a phone) a card (or a group's title) that is typed in is brought up at 100% when the board is at this zoom (%) or less */
const TYPE_ZOOM_BELOW = 60;
/** the group-name field above the selected deck (screen px): as wide as the group, between NAME_MIN_W and NAME_W */
const NAME_MIN_W = 96;
const NAME_W = 150;
const NAME_H = 28;
const NAME_MAX = 40;

/** the cards gather for this long before they fly to the pile */
const GATHER_MS = 520;
/** the pile on the left of the screen: on-screen scale of a card, and where it sits (px from the left edge) */
const PILE_SCALE = 0.17;
const PILE_X = 54;
/** a pile card is fanned out this much further than a card in a group */
const PILE_FAN = 2.2;
const MAX_CARDS = 60;
/**
 * A deck: the front card is at the TOP, and every card behind it hangs below the card in front of it, overlapping it by
 * DECK_OVERLAP (90%) — so only the bottom tenth of each card shows, as a thin edge under the card resting on top of it.
 */
const DECK_OVERLAP = 0.9;
/** only this many cards behind the front one are laid out one below the other (any others are hidden behind the last) */
const DECK_SHOWN = 10;
/** a copy of a card (or of a deck) is put in the free room next to the original, this far from its edge (world px) */
const DUP_GAP = 28;
/** a card behind the front card of a deck is drawn at this strength (the front card's is full) */
export const BEHIND_OPACITY = 0.5;
/** snapping: a dragged card's edge (or middle) sticks to another card's when it is this close (screen px) */
const SNAP_PX = 7;
const SNAP_KEY = "cholo:snap";
/** the pile of put-away cards is fanned out by this much per card (before its tiny scale) */
const PILE_DY = 10;
/** an expanded group: the space between its cards, the room between them and the frame, and the room above for the title.
 *  All three are the same number: the space is equal between cards side by side, between cards one above the other, and to the frame. */
const EXP_GAP = 16;
const EXP_PAD = 16;
const EXP_PAD_TOP = 16;

/** the texts of the cards the board used to start with (every version of them) */
const DEFAULT_TEXTS = new Set<string>([
  "Make a fist over me to select me. Show the rock sign to open the keyboard and type.\n\nHold your index finger up on empty canvas to create a new card.",
  "Pinch to move me. Pinch my bottom line to change my height.\n\nPinch empty canvas to pan.",
  "Make a fist over me to select me. Then pinch my text and drag to highlight, copy or paste it. Show the rock sign to open the keyboard and type.\n\nHold your index finger up on empty canvas to create a new card.",
  "Pinch to move me (while I'm not selected). Pinch my bottom line to change my height.\n\nPinch empty canvas to pan. Drop me on the bin to delete me — I'll ask first.",
  "Pinch to move me (while I'm not selected). Pinch me with one hand and another card with your other hand to link us.\n\nPinch empty canvas to pan. Drop me on the bin to delete me — I'll ask first.",
]);

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** a soft start and a soft end: 0 → 0, 1 → 1 */
const suckEase = (k: number) => {
  const x = clamp(k, 0, 1);
  return x * x * (3 - 2 * x);
};

/** the places a card that landed on another one is tried at, nearest first (world px, a grid of 30) */
let settleGrid: { dx: number; dy: number }[] | null = null;
function settleOffsets() {
  if (settleGrid) return settleGrid;
  const R = 36;
  const a: { dx: number; dy: number }[] = [];
  for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) if (i || j) a.push({ dx: i * 30, dy: j * 30 });
  // (a little preference for going down rather than up)
  const d = (o: { dx: number; dy: number }) => o.dx * o.dx + o.dy * o.dy + (o.dy < 0 ? 1 : 0);
  a.sort((p, q) => d(p) - d(q));
  settleGrid = a;
  return a;
}

/** a text edit replaced characters [p, p+removed) by `inserted` new ones: where does a highlight go? */
function shiftMark(m: [number, number], p: number, removed: number, inserted: number): [number, number] | null {
  const delta = inserted - removed;
  const nx = m[0] < p ? m[0] : m[0] >= p + removed ? m[0] + delta : p + inserted;
  const ny = m[1] <= p ? m[1] : m[1] >= p + removed ? m[1] + delta : p;
  return ny > nx ? [nx, ny] : null;
}

function mergeMarks(ms: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const m of ms.slice().sort((a, b) => a[0] - b[0])) {
    const l = out[out.length - 1];
    if (l && m[0] <= l[1]) l[1] = Math.max(l[1], m[1]);
    else out.push([m[0], m[1]]);
  }
  return out;
}


export class Engine {
  cards: Card[] = [];
  /** the board that is open (the boards are kept in this browser: see boards.ts) */
  boardId = "";
  /** its title: shown in a small text box at the top of the screen, and the name of its .md file */
  boardName = DEFAULT_NAME;
  /** called after the board has been saved in the browser (the app writes the .md file then, when there is one) */
  onFlush: (() => void) | null = null;
  /**
   * Cards that were pinched together (the second was put below the first). Never drawn and never a group: it only makes
   * them move together when something else has to push them out of the way.
   */
  /** names of groups, by group id (shown above the deck; typed in the field under the ✕ circle) */
  groupNames: Record<string, string> = {};
  /**
   * A group's title has to become a text box: `"new"` = the group has just been made (its own text box, with its text selected),
   * `"point"` = a hand pointed at the title (or it was tapped): the title itself becomes editable where it is.
   */
  nameWant: "new" | "point" | null = null;
  /** the delete question that is open right now (null = none) */
  confirm: Confirm | null = null;
  /** cards put away in a pile at the left of the screen */
  private stash: Stash | null = null;
  /** the colour swatches above the selected card are open */
  paletteOpen = false;
  /** the buttons around the selected card are shown */
  controlsOn = false;
  /** a tap selects a card and shows its buttons at once (always on: cherky is made for a phone first, and works the same with a mouse) */
  touchUi = true;
  /** snapping: dragged cards stick to the edges and middles of the other cards (a switch above the zoom buttons) */
  snapOn = true;
  /** the thin guide lines that show what a dragged card has snapped to (world px) */
  guides: { v: { x: number; y0: number; y1: number }[]; h: { y: number; x0: number; x1: number }[] } | null = null;
  /** groups that are expanded (their cards laid out in a frame), with the number of columns each was opened with */
  expanded = new Map<string, number>();
  /** the columns of a group that is closing (its frame is still gliding shut) */
  private expCols = new Map<string, number>();
  /** how far each group is open: 0 = a closed deck, 1 = fully open (see `expAmt`) */
  private expP: Record<string, number> = {};
  private expMemo = new Map<string, { key: string; lay: ExpLayout }>();
  private deckMemo = new Map<string, { key: string; offs: number[] }>();
  /** mouse: whether the buttons were showing on the card that has just been pressed */
  private downControls = false;
  /** touch / mouse: the link button was pressed — these cards (a card or a whole deck) go under the next card that is picked */
  /** (touch / mouse) the text-size slider under the selected card's buttons is open */
  fontOpen = false;
  /** the slider is being dragged: every other button is hidden until the finger lets go */
  fontSliding = false;
  /** touch: the card that was just made for typing — it takes the device keyboard (a phone does not open it for a plain selection) */
  kbWant: string | null = null;
  view = { zoom: 1, panX: 0, panY: 0 };
  W: number;
  H: number;
  activeId: string | null = null;
  selectedGroup: string | null = null;
  toasts: Toast[] = [];
  /** cards in the multi-selection (a hold, a frame, Shift-click) */
  multi = new Set<string>();
  /** the selection frame being drawn right now (screen coordinates) */
  marquee: Marquee | null = null;
  /** cards the frame would select if released now */
  marqueeHits = new Set<string>();
  /** the view is gliding towards this target (after "tidy up") */
  viewAnim: { zoom: number; panX: number; panY: number } | null = null;
  /** how quickly the view glides to `viewAnim` (ms of the easing): the board slides up softly for a phone's keyboard */
  private viewTau = 140;
  /** dark mode */
  dark = false;
  kbLang: Lang = "en";
  /** where the active (last) line of the typed card is, in card pixels – the card is fed up like typewriter paper */
  private lineY: { id: string; y: number } | null = null;
  /** typing sounds (set by the app) */
  sound: ((k: Sfx) => void) | null = null;
  /** the view as it was before a typing mode (keyboard / voice) zoomed in on a card */
  private savedView: { zoom: number; panX: number; panY: number } | null = null;
  /* voice capture */
  voiceOn = false;
  voiceState: VoiceState = "off";
  voiceNote = "";
  voiceInterim = "";
  voiceHearing = false;
  /** the speech recogniser (set by the app) */
  voiceCtl: VoiceCtl | null = null;
  /* text caret of the card being typed in (a character boundary, 0..length) */
  caret = 0;
  private caretFor: string | null = null;
  caretLayout: CaretLayout | null = null;
  /* text selection: the other end of the selection (the caret is the moving end) */
  selAnchor: number | null = null;
  dirty = true;

  private mouse: Pointer = { id: "mouse", sx: 0, sy: 0, depth: 1, role: "main", grab: null };
  private zc = 1;
  private idc = 1;
  private toastId = 1;
  private lastNow = 0;
  private saveDirty = false;
  /** undo: the board as it was after each finished change (a drag, a typing burst, a button …), oldest first */
  private undoStack: { key: string; json: string }[] = [];
  /** … and as it is at the last finished change */
  private baseline: { key: string; json: string } = { key: "", json: "" };
  private histDirty = false;
  /** the garbage can that shows at the bottom of the screen while cards are dragged (screen px: where the app drew it) */
  bin: { x: number; y: number; r: number } | null = null;
  /** where the garbage can was last seen (it is taken off the page the moment the drag ends, while a card is still gliding back out of its pull) */
  private binMem: { x: number; y: number; r: number } | null = null;
  /** the finger that drags the cards is over the garbage can: dropping them now throws them away */
  binHot = false;
  /** how strongly the garbage can pulls the dragged cards right now (0 = out of its reach … 1 = on the can): set while a card is dragged */
  pull = 0;
  /**
   * TYPE MODE is on (a card, or a group's title, has the phone's keyboard). From the moment it has been entered — the card is brought up
   * above the keyboard once — the board's zoom and the card's place are NOT changed any more, whatever happens or is done: typing, a
   * card that grows, a keyboard that changes its height, a pinch, a drag, a button of the menu. Leaving type mode ends it.
   * Only two things move the VIEW while it lasts: a swipe of the person's own (to look at the other cards), and `followCaret` (a line
   * of text that would go under the keyboard brings itself back into sight).
   */
  private typeLocked = false;
  private histAt = 0;

  constructor(W: number, H: number) {
    this.W = W;
    this.H = H;
    try {
      this.dark = localStorage.getItem(DARK_KEY) === "1";
      this.snapOn = localStorage.getItem(SNAP_KEY) !== "0";
    } catch {
      /* ignore */
    }
    migrateLegacy();
    this.boardId = lastBoardId() ?? newBoardId();
    this.load();
    this.resetHistory();
  }

  /* ------------------------------------------------------------------ */
  /* basics                                                              */
  /* ------------------------------------------------------------------ */

  resize(W: number, H: number) {
    this.W = W;
    this.H = H;
    this.dirty = true;
  }

  touch() {
    this.dirty = true;
    this.saveDirty = true;
    this.histDirty = true;
    this.histAt = performance.now();
  }

  /** the sizes of the round buttons around cards and groups: smaller in the touch / mouse mode */
  private get bub() {
    return this.touchUi
      ? { max: 30, min: 22, gap: 6, above: 12, swMax: 20, swMin: 15, swGap: 5, bar: 36, nameH: 24, nameW: 128, nameMinW: 84 }
      : { max: BUB_MAX_D, min: BUB_MIN_D, gap: BUB_GAP, above: BAR_ABOVE, swMax: SW_MAX_D, swMin: SW_MIN_D, swGap: SW_GAP, bar: BUB_MAX_D, nameH: NAME_H, nameW: NAME_W, nameMinW: NAME_MIN_W };
  }

  private uid() {
    return `c${Date.now().toString(36)}${(this.idc++).toString(36)}`;
  }

  card(id: string): Card | undefined {
    return this.cards.find((c) => c.id === id);
  }

  membersOf(gid: string): Card[] {
    return this.cards.filter((c) => c.groupId === gid).sort((a, b) => a.stack - b.stack);
  }

  private groupOf(card: Card): Card[] {
    return card.groupId ? this.membersOf(card.groupId) : [card];
  }


  scaleOf(layer: Layer) {
    return layer === "bg" ? BG_SCALE : 1;
  }

  worldOf(sx: number, sy: number): XY {
    return { x: (sx - this.view.panX) / this.view.zoom, y: (sy - this.view.panY) / this.view.zoom };
  }

  get activeCard(): Card | undefined {
    return this.activeId ? this.card(this.activeId) : undefined;
  }

  /** type mode is on: the view and the card being typed in are held exactly where they are (see `typeLocked`) */
  get viewLocked(): boolean {
    return this.typeLocked;
  }

  /** cards are really being dragged (the finger has moved): the garbage can is shown */
  get dragActive(): boolean {
    const g = this.mouse.grab;
    return !!g && g.kind === "move" && !!g.moved;
  }

  /** cards that were dropped on the garbage can are still being sucked in */
  get sucking(): boolean {
    return this.cards.some((c) => c.dying);
  }

  /** cards dropped on the garbage can: they are sucked into it, and gone */
  private sendToBin(cards: Card[]) {
    for (const c of cards) {
      c.dying = true;
      c.dragging = false;
      c.preview = null;
    }
    this.multi.clear();
    this.setActive(null);
    this.selectedGroup = null;
    this.paletteOpen = false;
    this.fontOpen = false;
    this.sfx("back");
    this.touch();
  }

  /** a hand (or the mouse) is dragging cards around */
  get moving(): boolean {
    return this.mouse.grab?.kind === "move";
  }


  toast(text: string) {
    this.toasts.push({ id: this.toastId++, text: t(text), until: performance.now() + 2800 });
    if (this.toasts.length > 3) this.toasts.shift();
    this.dirty = true;
  }



  /* ------------------------------------------------------------------ */
  /* persistence                                                         */
  /* ------------------------------------------------------------------ */

  private makeCard(x: number, y: number, text = ""): Card {
    this.zc++;
    return {
      id: this.uid(),
      x,
      y,
      tx: x,
      ty: y,
      w: CARD_W,
      h: MIN_H,
      text,
      fontSize: DEFAULT_FONT,
      layer: "fg",
      preview: null,
      color: COLORS.card,
      groupId: null,
      stack: 0,
      st: 0,
      s: 1,
      o: 1,
      z: this.zc,
      dragging: false,
      marks: [],
      mark: false,
      ox: 0,
      oy: 0,
    };
  }

  /** the whole board, as it is saved (in the browser and in the .md file) */
  snapshot(): BoardData {
    return {
      cards: this.cards.map((c) => ({
        id: c.id,
        // cards that are put away are saved where they belong, not where the pile is
        x: this.stash?.homes[c.id]?.tx ?? c.tx,
        y: this.stash?.homes[c.id]?.ty ?? c.ty,
        w: c.w,
        h: c.h,
        text: c.text,
        fontSize: c.fontSize,
        layer: c.layer,
        color: c.color,
        groupId: c.groupId,
        stack: c.stack,
        z: c.z,
        marks: c.marks,
        ...(c.mark ? { mark: true } : {}),
      })),
      ver: 2,
      names: this.groupNames,
      view: this.savedView ?? this.view,
      zc: this.zc,
      exp: Object.fromEntries(this.expanded),
    };
  }

  flush() {
    if (!this.saveDirty) return;
    this.saveDirty = false;
    try {
      localStorage.setItem(boardKey(this.boardId), JSON.stringify(this.snapshot()));
      saveMeta(this.boardId, this.boardName, this.cards.length);
    } catch {
      /* ignore */
    }
    this.onFlush?.();
  }

  /** the board as the text of a .md file */
  markdown(): string {
    return boardToMarkdown(this.boardName, this.snapshot());
  }

  /** the .md text of any saved board (not only the open one), with its title */
  markdownOf(id: string): { name: string; md: string } | null {
    if (id === this.boardId) return { name: this.boardName, md: this.markdown() };
    const raw = readBoardRaw(id);
    if (!raw) return null;
    try {
      const name = boardMetaName(id) ?? DEFAULT_NAME;
      return { name, md: boardToMarkdown(name, JSON.parse(raw) as BoardData) };
    } catch {
      return null;
    }
  }

  /** the text of every card of a saved board (the open one included), in reading order — for copying boards as plain text */
  cardTextsOf(id: string): string[] {
    let data: BoardData | null = null;
    if (id === this.boardId) data = this.snapshot();
    else {
      const raw = readBoardRaw(id);
      if (raw) {
        try {
          data = JSON.parse(raw) as BoardData;
        } catch {
          data = null;
        }
      }
    }
    return data ? textsOfBoard(data) : [];
  }

  private load(): boolean {
    this.boardName = boardMetaName(this.boardId) ?? DEFAULT_NAME;
    try {
      const raw = localStorage.getItem(boardKey(this.boardId));
      if (!raw) return false;
      return this.applyData(JSON.parse(raw));
    } catch {
      return false;
    }
  }

  /** puts a saved board (from the browser, or from a .md file) in place of what is on the screen. false = it had no cards. */
  private applyData(d: BoardData, allowEmpty = false, keepHistory = false): boolean {
    try {
      if (!Array.isArray(d.cards)) return false;
      // the explanation cards the board used to start with are not wanted any more
      d.cards = d.cards.filter((c: { text?: string }) => !DEFAULT_TEXTS.has(c.text ?? ""));
      if (d.cards.length === 0 && !allowEmpty) return false;
      this.cards = d.cards.map((c: Partial<Card> & { id: string }) => {
        // (there is only one layer now: a card saved in the background comes back on it with everything else)
        const layer: Layer = "fg";
        return {
          id: c.id,
          x: c.x ?? 0,
          y: c.y ?? 0,
          tx: c.x ?? 0,
          ty: c.y ?? 0,
          w: c.w ?? CARD_W,
          h: c.h ?? CARD_H,
          text: c.text ?? "",
          fontSize: c.fontSize ?? DEFAULT_FONT,
          layer,
          preview: null,
          color: CARD_COLORS.includes(c.color as string) ? (c.color as string) : COLORS.card,
          groupId: c.groupId ?? null,
          stack: c.stack ?? 0,
          st: c.stack ?? 0,
          s: this.scaleOf(layer),
          o: 1,
          z: c.z ?? 1,
          dragging: false,
          marks: Array.isArray(c.marks) ? c.marks : [],
          mark: c.mark === true,
          ox: 0,
          oy: 0,
        } as Card;
      });
      // (boards saved before decks were positioned by their top edge stored their centre)
      if ((d.ver ?? 1) < 2) {
        for (const c of this.cards) {
          if (!c.groupId) continue;
          const dy = (c.h * this.scaleOf(c.layer)) / 2;
          c.y -= dy;
          c.ty -= dy;
        }
      }
      const gids = new Set(this.cards.map((c) => c.groupId).filter(Boolean) as string[]);
      this.groupNames = {};
      if (d.names && typeof d.names === "object") {
        for (const k of Object.keys(d.names)) if (gids.has(k) && typeof d.names[k] === "string") this.groupNames[k] = d.names[k];
      }
      if (d.view && typeof d.view.zoom === "number") this.view = { ...d.view };
      // (groups that were left expanded stay expanded: each card goes straight to its place in the frame)
      this.expanded.clear();
      this.expCols.clear();
      this.expP = {};
      this.expMemo.clear();
      if (d.exp && typeof d.exp === "object") {
        for (const k of Object.keys(d.exp)) {
          const n = Math.round(Number(d.exp[k]));
          if (gids.has(k) && this.membersOf(k).length > 1 && n >= 1 && n <= 12) {
            this.expanded.set(k, n);
            this.expCols.set(k, n);
            this.expP[k] = 1;
          }
        }
        for (const [gid] of this.expanded) {
          const lay = this.expLayout(gid);
          if (lay) for (const c of this.membersOf(gid)) {
            c.ox = lay.pos[c.id]?.dx ?? 0;
            c.oy = lay.pos[c.id]?.dy ?? 0;
          }
        }
      }
      this.zc = Math.max(d.zc ?? 1, ...this.cards.map((c) => c.z)) + 1;
      // (a deck always has a title: it reads "Untitled" until it is given one)
      for (const gid of gids) if (!(gid in this.groupNames) && this.membersOf(gid).length > 1) this.groupNames[gid] = DEFAULT_NAME;
      if (!keepHistory) this.resetHistory();
      return true;
    } catch {
      return false;
    }
  }

  /** everything in memory goes back to an empty board (nothing is saved or deleted here) */
  private resetState() {
    this.stopVoice();
    this.cards = [];
    this.groupNames = {};
    this.nameWant = null;
    this.activeId = null;
    this.selectedGroup = null;
    this.stash = null;
    this.paletteOpen = false;
    this.controlsOn = false;
    this.confirm = null;
    this.kbWant = null;
    this.savedView = null;
    this.typeLocked = false;
    this.viewAnim = null;
    this.expanded.clear();
    this.expCols.clear();
    this.expP = {};
    this.expMemo.clear();
    this.multi.clear();
    this.marquee = null;
    this.marqueeHits.clear();
    this.selAnchor = null;
    this.view = { zoom: 1, panX: 0, panY: 0 };
    this.dirty = true;
  }

  clearAll() {
    // (resetting the board is a change like any other: it can be undone)
    this.commitHistory();
    this.resetState();
    this.touch();
  }

  /* ---- undo ------------------------------------------------------------------------------------------------------- */

  /** what the board looks like, for the history: the cards, their groups and places (not where the board is looking, nor the stacking) */
  private historyEntry(): { key: string; json: string } {
    const snap = this.snapshot() as unknown as Record<string, unknown>;
    const cards = (snap.cards as Record<string, unknown>[]).map((c) => {
      const { z: _z, ...rest } = c;
      void _z;
      return rest;
    });
    const key = JSON.stringify({ cards, rel: snap.rel, names: snap.names, exp: snap.exp });
    delete snap.view;
    return { key, json: JSON.stringify(snap) };
  }

  private resetHistory() {
    this.undoStack = [];
    this.baseline = this.historyEntry();
    this.histDirty = false;
  }

  /** a change is finished (nothing has been touched for a moment, nothing is being dragged): it becomes one step of the history */
  private commitHistory() {
    this.histDirty = false;
    const e = this.historyEntry();
    if (e.key === this.baseline.key) {
      this.baseline = e; // (nothing that can be undone changed: only keep the newest stacking order)
      return;
    }
    this.undoStack.push(this.baseline);
    if (this.undoStack.length > 80) this.undoStack.shift();
    this.baseline = e;
  }

  /** there is something to undo */
  get canUndo(): boolean {
    return this.undoStack.length > 0 || (this.histDirty && this.historyEntry().key !== this.baseline.key);
  }

  /** takes the board back by one finished change (or by what has been done since the last one, if that is not finished yet) */
  undo(): boolean {
    if (this.stash) this.restoreAll(true);
    let target: { key: string; json: string } | undefined;
    if (this.historyEntry().key !== this.baseline.key) target = this.baseline;
    else target = this.undoStack.pop();
    if (!target) {
      this.toast("Nothing to undo");
      return false;
    }
    const was = new Map(this.cards.map((c) => [c.id, c]));
    this.clearAllSelection();
    this.kbWant = null;
    if (!this.applyData(JSON.parse(target.json), true, true)) return false;
    // the cards that were there stay where they are on the screen and glide to their places; the ones that come back grow in
    for (const c of this.cards) {
      const o = was.get(c.id);
      if (o && o.groupId === c.groupId) {
        c.x = o.x;
        c.y = o.y;
        c.st = o.st;
        c.ox = o.ox;
        c.oy = o.oy;
        c.s = o.s;
        c.o = o.o;
      } else {
        c.s = 0.6;
        c.o = 0;
      }
    }
    this.baseline = this.historyEntry();
    this.histDirty = false;
    this.sfx("paper");
    this.toast("Undone");
    this.touch();
    this.histDirty = false;
    return true;
  }

  /* boards ----------------------------------------------------------------- */

  /** the saved boards (the one that is open is saved first so that it is in the list) */
  boards(): BoardMeta[] {
    this.flush();
    return listBoards(this.boardId);
  }

  /** an empty board, called "Untitled": the one that was open is saved as it is */
  newBoard() {
    this.flush();
    this.boardId = newBoardId();
    this.resetState();
    this.boardName = DEFAULT_NAME;
    setLastBoard(this.boardId);
    this.resetHistory();
  }

  /** opens a saved board: the one that was open is saved as it is */
  openBoard(id: string) {
    if (id === this.boardId) return;
    this.flush();
    this.boardId = id;
    this.resetState();
    this.load();
    setLastBoard(id);
    this.resetHistory();
  }

  /** a board that came from a .md file becomes a board of its own (the one that was open is saved as it is) */
  importBoard(title: string, data: BoardData) {
    this.flush();
    this.boardId = newBoardId();
    this.resetState();
    this.applyData(data, true);
    this.boardName = title.trim().slice(0, 60) || DEFAULT_NAME;
    setLastBoard(this.boardId);
    this.touch();
    this.flush();
  }

  removeBoard(id: string) {
    removeBoardData(id);
    if (id === this.boardId) {
      this.boardId = newBoardId();
      this.resetState();
      this.boardName = DEFAULT_NAME;
    }
  }

  /** the title of the open board (typed in the small box at the top of the screen) */
  setBoardName(name: string) {
    const t = name.slice(0, 60);
    if (t === this.boardName) return;
    this.boardName = t;
    this.touch();
  }

  renameBoard(id: string, name: string) {
    if (id === this.boardId) this.setBoardName(name.trim() || DEFAULT_NAME);
    renameBoardMeta(id, name);
  }

  /* ------------------------------------------------------------------ */
  /* geometry                                                            */
  /* ------------------------------------------------------------------ */

  place(c: Card): Placement {
    const stashed = this.isStashed(c);
    // A deck: the cards are lined up exactly on each other (same width, no tilt) and a deck is positioned by its TOP
    // edge, so cards of different heights hang from the same line. Every card further down sits a little lower: the
    // top card rises above the rest. (An expanded group: each card glides from the deck to its place in the frame.)
    const deck = !!c.groupId && !stashed;
    let k = 1;
    if (deck) k *= 1 - this.expAmt(c.groupId);
    const drop = deck ? this.deckDrop(c) * k : 0;
    const down = stashed ? Math.min(c.st, 5) * PILE_FAN * PILE_DY : drop;
    let cx = c.x + (stashed ? 0 : c.ox * c.s);
    let cy = c.y + (stashed ? 0 : c.oy * c.s) + (deck ? (c.h * c.s) / 2 : 0) + down * c.s;
    // The garbage can has GRAVITY: what is carried into its pull is DRAWN towards the can's middle — the stronger the pull, the further —
    // so several cards that were far apart close in on each other (and on the can) as they come near it, and at the end they lie on one
    // point. Only what is SEEN is drawn there; where the card really is (it follows the finger) is not touched. On the way each card
    // closes into a little circle and fades (the pull, k, is passed on: CardView turns it into that circle).
    const sucked = stashed ? 0 : c.suck ?? 0;
    const bin = this.bin ?? this.binMem;
    const g = suckEase(sucked);
    if (g > 0.001 && bin) {
      const b = this.worldOf(bin.x, bin.y);
      cx += (b.x - cx) * g;
      cy += (b.y - cy) * g;
    }
    return { cx, cy, rot: 0, s: c.s, drop, k: sucked };
  }

  /** how small (of its normal size) a card is when the can has all of it: a dot of the same size on the screen, whatever the card */
  private dotScale(c: Card): number {
    const bin = this.bin ?? this.binMem;
    const side = Math.min(c.w, c.h) * this.view.zoom;
    const dot = (bin ? bin.r : 22) * SUCK_DOT;
    return clamp(dot / Math.max(1, side), 0.02, 1);
  }

  /* ---- expansion: all the cards of a group laid out in a frame, to be seen at one glance ------------------------- */

  /** how far a group is open right now: 0 = a closed deck, 1 = fully open in its frame (it glides between) */
  expAmt(gid: string | null): number {
    return gid ? (this.expP[gid] ?? 0) : 0;
  }

  /** the group is expanded (or opening) */
  isExpanded(gid: string | null): boolean {
    return !!gid && this.expanded.has(gid);
  }

  /** where the cards of an expanded group sit, and the frame around them */
  expLayout(gid: string): ExpLayout | null {
    const cols = this.expanded.get(gid) ?? this.expCols.get(gid);
    if (!cols) return null;
    const m = this.membersOf(gid);
    if (m.length < 2) return null;
    const key = `${cols}|${m.map((c) => `${c.id}:${Math.round(c.h)}:${c.w}`).join(",")}`;
    const hit = this.expMemo.get(gid);
    if (hit && hit.key === key) return hit.lay;
    const nc = Math.max(1, Math.min(cols, m.length));
    const colW = Math.max(...m.map((c) => c.w));
    const totalW = nc * colW + (nc - 1) * EXP_GAP;
    const pos: Record<string, { dx: number; dy: number }> = {};
    // Each column is stacked on its own, card under card with exactly EXP_GAP between them — cards are as tall as their text, so rows
    // of cards of different heights would leave gaps of different sizes under the shorter ones. (Reading order: left to right, then on.)
    const colY: number[] = new Array(nc).fill(0);
    m.forEach((c, i) => {
      const k = i % nc;
      pos[c.id] = { dx: -totalW / 2 + k * (colW + EXP_GAP) + colW / 2, dy: colY[k] };
      colY[k] += c.h + EXP_GAP;
    });
    const y = Math.max(...colY);
    const lay: ExpLayout = { pos, fx: -totalW / 2 - EXP_PAD, fy: -EXP_PAD_TOP, fw: totalW + 2 * EXP_PAD, fh: EXP_PAD_TOP + (y - EXP_GAP) + EXP_PAD };
    this.expMemo.set(gid, { key, lay });
    return lay;
  }

  /** the frame of an expanded group (world px, as it is right now: it grows out of the closed deck); null = the group is closed */
  expFrame(gid: string): { x: number; y: number; w: number; h: number; e: number } | null {
    const e = this.expAmt(gid);
    if (e < 0.004) return null;
    const lay = this.expLayout(gid);
    const a = this.membersOf(gid)[0];
    if (!lay || !a) return null;
    // (the frame grows out of the closed deck: its edges slide from the deck's to their own)
    const bottom0 = this.deckBottom(gid);
    const x0 = -a.w / 2;
    const w0 = a.w;
    const x = x0 + (lay.fx - x0) * e;
    const y = lay.fy * e;
    const w = w0 + (lay.fw - w0) * e;
    const bottom = bottom0 + (lay.fy + lay.fh - bottom0) * e;
    return { x: a.x + x * a.s, y: a.y + y * a.s, w: w * a.s, h: (bottom - y) * a.s, e };
  }

  /** where each card of a closed deck hangs, below the front card's top edge (unscaled px), by the place it has in the deck */
  private deckOffsets(gid: string): number[] {
    const m = this.membersOf(gid);
    const key = m.map((c) => `${c.id}:${Math.round(c.h)}`).join("|");
    const hit = this.deckMemo.get(gid);
    if (hit && hit.key === key) return hit.offs;
    const offs = [0];
    // (each card hangs DECK_OVERLAP of the one above it: only its bottom 10% reaches below it)
    for (let i = 1; i < m.length; i++) offs.push(i <= DECK_SHOWN ? offs[i - 1] + m[i - 1].h * (1 - DECK_OVERLAP) : offs[i - 1]);
    this.deckMemo.set(gid, { key, offs });
    return offs;
  }

  /** how far below the front card's top edge a card of a closed deck hangs (it glides as the card changes its place in the deck) */
  private deckDrop(c: Card): number {
    const offs = this.deckOffsets(c.groupId as string);
    const p = Math.min(Math.max(c.st, 0), DECK_SHOWN);
    const lo = Math.min(Math.floor(p), offs.length - 1);
    const hi = Math.min(Math.ceil(p), offs.length - 1);
    return offs[lo] + (offs[hi] - offs[lo]) * (p - Math.floor(p));
  }

  /** how far down a closed deck reaches below the front card's top edge (unscaled px) */
  private deckBottom(gid: string): number {
    const offs = this.deckOffsets(gid);
    let b = 0;
    this.membersOf(gid).forEach((c, i) => {
      b = Math.max(b, offs[i] + c.h);
    });
    return b;
  }

  /** an expanded group: its title sits this far above the front card (card px) — above the frame, not in it */
  titleUp(c: Card): number {
    if (!c.groupId || c.stack !== 0 || this.isStashed(c)) return 0;
    return EXP_PAD_TOP * this.expAmt(c.groupId);
  }

  /** how many columns an opening group gets: as square as it can be, as many as fit across the screen */
  private pickCols(m: Card[]): number {
    const n = m.length;
    const s = this.scaleOf(m[0].layer);
    const colW = Math.max(...m.map((c) => c.w));
    const room = (this.W / this.view.zoom) * 0.94 / s - 2 * EXP_PAD;
    const fit = Math.max(1, Math.floor((room + EXP_GAP) / (colW + EXP_GAP)));
    const want = n <= 3 ? n : Math.ceil(Math.sqrt(n));
    return Math.max(1, Math.min(want, fit));
  }

  /** the eye button: open the group's cards in a frame (they all show at once) — or close them back into a deck */
  toggleExpand(gid?: string | null) {
    const id = gid ?? this.selectedGroup;
    if (!id) return;
    const m = this.membersOf(id);
    if (m.length < 2) return;
    this.paletteOpen = false;
    if (this.expanded.has(id)) {
      this.expanded.delete(id);
      // (a card that was typed in, and would be hidden in the deck, is let go of)
      if (this.activeCard?.groupId === id && this.activeCard.stack !== 0) this.setActive(null);
      this.toast("Group closed");
    } else {
      // as many columns as fit across the screen: whatever lies in the way is moved aside while the group opens (see clearAround)
      const cols = this.pickCols(m);
      this.expanded.set(id, cols);
      this.expCols.set(id, cols);
      this.bringToFront(m);
      // the frame must be on the screen and should not lie on other cards: it moves a little if it has to — and if there is no free place
      // close by, it simply opens where it is
      const box = this.unitBox(m);
      // (the group's button bar sits on top of it, over its title: the frame is kept that much lower; the bottom is free now)
      const tl = this.worldOf(8, 70 + this.bub.max + this.bub.above);
      const br = this.worldOf(this.W - 8, this.H - 56);
      let dx = 0;
      let dy = 0;
      if (box.w <= br.x - tl.x) dx = box.x < tl.x ? tl.x - box.x : box.x + box.w > br.x ? br.x - box.x - box.w : 0;
      if (box.h <= br.y - tl.y) dy = box.y < tl.y ? tl.y - box.y : box.y + box.h > br.y ? br.y - box.y - box.h : 0;
      if (dx || dy) for (const c of m) {
        c.tx += dx;
        c.ty += dy;
      }
      this.clearAround(id);
      this.toast("Group expanded");
    }
    this.sfx("paper");
    this.touch();
  }

  /** the y of a card's centre / top edge, whatever kind of position it has (a card in a deck is held by its top edge) */
  private centreY(c: Card): number {
    return c.groupId && !this.isStashed(c) ? c.ty + (c.h * this.scaleOf(c.layer)) / 2 : c.ty;
  }
  private topY(c: Card): number {
    return c.groupId && !this.isStashed(c) ? c.ty : c.ty - (c.h * this.scaleOf(c.layer)) / 2;
  }
  /** a card leaves its deck: its top edge becomes its centre again, without a jump on the screen. Call BEFORE clearing groupId. */
  private leaveDeck(c: Card) {
    c.ty += (c.h * this.scaleOf(c.layer)) / 2;
    c.y += (c.h * c.s) / 2;
  }

  order(): Card[] {
    const rank = (c: Card) => (c.dragging ? 2 : c.layer === "fg" ? 1 : 0);
    return this.cards.slice().sort((a, b) => rank(a) - rank(b) || a.z - b.z);
  }

  hitTest(
    wx: number,
    wy: number,
    opts: { filter?: (c: Card) => boolean; margin?: number } = {},
  ): Hit | null {
    const margin = opts.margin ?? 10;
    const ord = this.order();
    for (let i = ord.length - 1; i >= 0; i--) {
      const c = ord[i];
      if (opts.filter && !opts.filter(c)) continue;
      if (this.isStashed(c) || c.dying) continue;
      const p = this.place(c);
      const dx = wx - p.cx;
      const dy = wy - p.cy;
      const cos = Math.cos(-p.rot);
      const sin = Math.sin(-p.rot);
      const lx = dx * cos - dy * sin;
      const ly = dx * sin + dy * cos;
      const hw = (c.w / 2) * p.s;
      const hh = (c.h / 2) * p.s;
      // (the room round a card of an open group is the group's own frame: a tap there is a tap on the frame, not on the card)
      const mg = this.inOpenGroup(c) ? Math.min(margin, 2) : margin;
      if (Math.abs(lx) <= hw + mg && Math.abs(ly) <= hh + mg) return { card: c };
    }
    return null;
  }

  /** cards (whole stacks) touched by a screen-space frame */
  private cardsInFrame(m: Marquee): Set<string> {
    const a = this.worldOf(Math.min(m.x0, m.x1), Math.min(m.y0, m.y1));
    const b = this.worldOf(Math.max(m.x0, m.x1), Math.max(m.y0, m.y1));
    const out = new Set<string>();
    for (const c of this.cards) {
      const p = this.place(c);
      const hw = (c.w / 2) * p.s;
      const hh = (c.h / 2) * p.s;
      if (this.isStashed(c) || p.cx + hw < a.x || p.cx - hw > b.x || p.cy + hh < a.y || p.cy - hh > b.y) continue;
      // (a deck is picked whole; the cards of an open group are picked one by one)
      if (c.groupId && !this.inOpenGroup(c)) for (const g of this.membersOf(c.groupId)) out.add(g.id);
      else out.add(c.id);
    }
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* card operations                                                     */
  /* ------------------------------------------------------------------ */

  bringToFront(cards: Card[]) {
    this.zc++;
    for (const c of cards) c.z = this.zc - c.stack * 0.001;
  }

  addCard(sx: number, sy: number, opts: { text?: string; activate?: boolean } = {}): Card | null {
    if (this.cards.length >= MAX_CARDS) {
      this.toast("Card limit reached");
      return null;
    }
    const w = this.worldOf(sx, sy);
    const c = this.makeCard(w.x, w.y, opts.text ?? "");
    c.s = 0.6;
    c.o = 0;
    this.cards.push(c);
    this.multi.clear();
    if (opts.activate !== false) {
      this.selectedGroup = null;
      this.setActive(c.id);
      this.controlsOn = this.touchUi; // (a new card never inherits the buttons of the one that was selected before)
    }
    this.touch();
    return c;
  }

  /**
   * A card is exactly as tall as its text needs (the card reports how tall that is). The top edge stays where it is
   * and the card grows / shrinks downwards; a card in a deck keeps its centre so that the deck stays together.
   */
  setCardHeight(id: string, h: number): boolean {
    const c = this.card(id);
    if (!c) return false;
    const nh = clamp(Math.round(h), MIN_H, MAX_H);
    if (Math.abs(nh - c.h) < 0.5) return false;
    // (a card that is being written in grows over what lies below it: where it was is noted first, to push that away)
    const unit = this.unitCards(c);
    const before = nh > c.h && id === this.activeId && !this.inOpenGroup(c) && !this.isStashed(c) ? this.unitBox(unit) : null;
    if (!c.groupId) {
      c.ty += ((nh - c.h) * this.scaleOf(c.layer)) / 2;
      c.y += ((nh - c.h) * c.s) / 2;
    }
    c.h = nh;
    if (this.inOpenGroup(c)) {
      this.expMemo.clear();
      this.clearAround(c.groupId as string);
    }
    if (before) this.pushDown(unit, before);
    this.touch();
    return true;
  }

  /**
   * A card (or deck) that has grown taller — its text got longer — must not cover what lies under it: its bottom edge pushes every card,
   * deck or open group below it down, to a small gap under the new edge. What was pushed pushes what is under it in turn, so a whole
   * column makes room. Only what lay BELOW the old edge is moved (cards that were already overlapping are left as the person put them),
   * and nothing is ever pulled back up when the text gets shorter again.
   */
  private pushDown(unit: Card[], before: Box) {
    const GAP = 16;
    const grown = this.unitBox(unit);
    if (grown.y + grown.h - (before.y + before.h) < 0.5) return;
    const mine = new Set(unit.map((c) => c.id));
    const others: { cards: Card[]; box: Box }[] = [];
    const seen = new Set(mine);
    for (const c of this.cards) {
      if (seen.has(c.id) || this.isStashed(c) || c.dying || c.dragging) continue;
      const u = this.unitCards(c);
      for (const x of u) seen.add(x.id);
      others.push({ cards: u, box: this.unitBox(u) });
    }
    // each edge that moved: the box it belongs to now, and where its bottom was before
    const queue = [{ box: grown, was: before.y + before.h }];
    for (let guard = 0; queue.length && guard < 400; guard++) {
      const p = queue.shift() as { box: Box; was: number };
      const edge = p.box.y + p.box.h;
      for (const o of others) {
        const b = o.box;
        const across = b.x < p.box.x + p.box.w - 2 && b.x + b.w > p.box.x + 2;
        if (!across || b.y < p.was - 2) continue; // (beside it, or above the old edge: not under it)
        const need = edge + GAP - b.y;
        if (need <= 0.5) continue;
        const oldBottom = b.y + b.h;
        for (const m of o.cards) m.ty += need;
        o.box = { ...b, y: b.y + need };
        queue.push({ box: o.box, was: oldBottom });
      }
    }
    this.dirty = true;
  }

  /**
   * Type mode: the line that is being typed on must stay in sight. When it has gone under the keyboard (`bottom`: where the keyboard's top
   * is on the screen), or up under the buttons at the top (`top`), the board glides — softly, a line at a time — until it is in sight again.
   * It never zooms, and it never moves the card on the board: it is the view that follows the text cursor.
   */
  followCaret(top: number, bottom: number) {
    const c = this.activeCard;
    const l = this.caretLayout;
    if (!c || !l || l.id !== c.id || this.isStashed(c)) return;
    const xy = caretXY(l, this.caretPos(c));
    if (!xy) return;
    const s = this.scaleOf(c.layer);
    // where the card is going to be (world px): its own place in the frame of an open group, from its top edge in a deck, from its middle otherwise
    const box = this.inOpenGroup(c) ? this.openCardBox(c) : { x: c.tx - (c.w * s) / 2, y: c.groupId ? c.ty : c.ty - (c.h * s) / 2, w: c.w * s, h: c.h * s };
    const v = this.viewAnim ?? this.view;
    const lineTop = v.panY + v.zoom * (box.y + xy.y * s);
    const lineBottom = lineTop + v.zoom * xy.h * s;
    const lineX = v.panX + v.zoom * (box.x + xy.x * s);
    let dy = 0;
    if (lineBottom > bottom) dy = bottom - lineBottom;
    else if (lineTop < top) dy = top - lineTop;
    let dx = 0;
    if (lineX < 24) dx = 24 - lineX;
    else if (lineX > this.W - 24) dx = this.W - 24 - lineX;
    if (Math.abs(dy) < 1 && Math.abs(dx) < 1) return;
    this.viewTau = 200;
    this.viewAnim = { zoom: v.zoom, panX: v.panX + dx, panY: v.panY + dy };
    this.dirty = true;
  }

  /** the text box changed (physical keyboard): keep the highlights where they belong */
  setText(id: string, text: string, caret?: number) {
    const c = this.card(id);
    if (!c) return;
    if (c.text !== text) {
      if (c.marks.length) {
        const a = Array.from(c.text);
        const b = Array.from(text);
        const m = Math.min(a.length, b.length);
        let p = 0;
        while (p < m && a[p] === b[p]) p++;
        let sfx = 0;
        while (sfx < m - p && a[a.length - 1 - sfx] === b[b.length - 1 - sfx]) sfx++;
        const removed = a.length - p - sfx;
        const inserted = b.length - p - sfx;
        c.marks = mergeMarks(c.marks.map((mk) => shiftMark(mk, p, removed, inserted)).filter((mk): mk is [number, number] => !!mk));
      }
      c.text = text;
    }
    if (id === this.activeId) {
      this.caretFor = id;
      this.caret = caret ?? cpLen(text);
      this.selAnchor = null;
    }
    this.touch();
  }

  setActive(id: string | null) {
    if (this.activeId === id) return;
    this.activeId = id;
    if (id !== this.kbWant) this.kbWant = null;
    this.confirm = null; // (selecting something else drops the question)
    this.controlsOn = false;
    this.paletteOpen = false;
    this.fontOpen = false;
    this.fontSliding = false;
    this.selAnchor = null;
    if (this.voiceOn && !id) this.stopVoice();
    this.dirty = true;
  }


  /** Removes the cards for good (only ever called once the "delete?" question was answered with yes). */
  private deleteCards(ids: string[]) {
    const set = new Set(ids);
    const gids = new Set(this.cards.filter((c) => set.has(c.id) && c.groupId).map((c) => c.groupId as string));
    this.cards = this.cards.filter((c) => !set.has(c.id));
    if (this.stash) {
      for (const id of ids) delete this.stash.homes[id];
      if (!Object.keys(this.stash.homes).length) this.stash = null;
    }
    gids.forEach((g) => this.normalizeGroup(g));
    if (this.activeId && set.has(this.activeId)) this.setActive(null);
    for (const id of ids) this.multi.delete(id);
    this.syncGroupState();
    this.touch();
  }

  /** The bin circle above the selected card. */
  private normalizeGroup(gid: string) {
    const m = this.membersOf(gid);
    m.forEach((c, i) => (c.stack = i));
    if (m.length <= 1) {
      delete this.groupNames[gid];
      m.forEach((c) => {
        this.leaveDeck(c);
        c.groupId = null;
        c.stack = 0;
      });
    }
  }

  private syncGroupState() {
    if (this.selectedGroup && this.membersOf(this.selectedGroup).length < 2) this.selectedGroup = null;
    for (const gid of [...this.expanded.keys()]) if (this.membersOf(gid).length < 2) this.expanded.delete(gid);
  }

  private merge(dragged: Card[], target: Card) {
    const targetMembers = this.groupOf(target);
    const anchor = targetMembers[0];
    const isNew = !target.groupId;
    const gid = target.groupId ?? `g${this.uid()}`;
    // a group keeps its name when it is put onto another card (the one that has a name wins)
    if (!this.groupNames[gid]) {
      for (const d of dragged) {
        if (d.groupId && d.groupId !== gid && this.groupNames[d.groupId]) {
          this.groupNames[gid] = this.groupNames[d.groupId];
          break;
        }
      }
    }
    for (const d of dragged) if (d.groupId && d.groupId !== gid) delete this.groupNames[d.groupId];
    // the target stays exactly where it is: the deck hangs from its top edge
    const top = this.topY(anchor);
    const front = dragged.slice().sort((a, b) => a.stack - b.stack);
    const open = this.expanded.has(gid);
    // (into an open group the new cards come last: the ones that are there keep their places)
    const order = open ? [...targetMembers, ...front] : [...front, ...targetMembers];
    // a card that joins a deck is held by its top edge from now on (no jump on the screen)
    for (const c of order) if (!c.groupId) c.y -= (c.h * c.s) / 2;
    order.forEach((c, i) => {
      c.groupId = gid;
      c.stack = i;
      c.layer = anchor.layer;
      c.tx = anchor.tx;
      c.ty = top;
    });
    this.bringToFront(order);
    this.syncGroupState();
    this.sfx("paper");
    if (open) {
      // the group has grown: whatever is in the way of its frame is moved aside
      this.toast("Added to the group");
      this.expMemo.clear();
      this.clearAround(gid);
    } else {
      this.toast(`Stacked · ${order.length} cards`);
      // the new deck must not lie on (or cover) another card
      this.settle([order]);
    }
    // a brand-new group is called "Untitled", is selected at once, and its name is selected in the name field: typing replaces it
    if (isNew) {
      if (!this.groupNames[gid]) this.groupNames[gid] = "Untitled";
      this.selectGroup(gid, true);
      this.nameWant = "new";
    }
  }

  groupName(gid: string | null): string {
    return gid ? (this.groupNames[gid] ?? "").trim() : "";
  }

  setGroupName(gid: string, text: string) {
    const t = text.slice(0, NAME_MAX);
    if (t.trim()) this.groupNames[gid] = t;
    else delete this.groupNames[gid];
    this.touch();
  }

  /* groups: select / browse / expand ------------------------------------ */

  selectGroup(gid: string, quiet = false) {
    if (this.membersOf(gid).length < 2) return;
    this.selectedGroup = gid;
    this.setActive(null);
    this.bringToFront(this.membersOf(gid));
    if (this.touchUi) this.panRoom(gid);
    if (!quiet) this.toast("Group selected · tap: next card · hold or Enter: type");
    this.dirty = true;
  }


  /** (touch / mouse) a deck that has just been selected is slid down, softly, if it is so high that its title / link row would not be on the screen */
  private panRoom(gid: string) {
    if (this.typeLocked) return;
    const front = this.membersOf(gid)[0];
    if (!front) return;
    // (an open group has its button bar on top, over the title: that needs room too)
    const need = 96 + (this.expanded.has(gid) ? this.bub.max + this.bub.above : 0);
    const shift = this.viewAnim ? this.viewAnim.panY - this.view.panY : 0;
    // (where the top of the deck is going to be: the cards behind the front one rise above it, an expanded group's frame too)
    const up = this.expanded.has(gid) ? EXP_PAD_TOP : 0;
    const top = this.view.panY + shift + this.view.zoom * (front.ty - up * this.scaleOf(front.layer));
    if (top >= need) return;
    const base = this.viewAnim ?? this.view;
    this.viewTau = 260;
    this.viewAnim = { zoom: base.zoom, panX: base.panX, panY: base.panY + (need - top) };
    this.dirty = true;
  }

  /**
   * (touch / mouse) the selected deck's top card is typed in: a hold on the deck, or Enter on a computer. With a phone it opens the keyboard.
   * false = there is no deck selected.
   */
  typeInGroup(sound: Sfx = "key"): boolean {
    const gid = this.selectedGroup;
    if (!gid) return false;
    const top = this.membersOf(gid)[0];
    if (!top) return false;
    this.setActive(top.id);
    this.kbWant = top.id;
    this.sfx(sound);
    return true;
  }


  /** The front card leaves the selected group and slides out beside it. */
  takeOutTop() {
    const gid = this.selectedGroup;
    if (!gid) return;
    const m = this.membersOf(gid);
    if (m.length < 2) return;
    const top = m[0];
    this.leaveDeck(top);
    top.groupId = null;
    top.stack = 0;
    top.tx += top.w * this.scaleOf(top.layer) + 36;
    this.normalizeGroup(gid);
    this.syncGroupState();
    const rest = this.membersOf(gid);
    if (rest.length > 1) this.bringToFront(rest);
    this.bringToFront([top]);
    this.settle([[top]]);
    this.toast(rest.length > 1 ? "Taken out of the group" : "Taken out · the group is gone (one card left)");
    this.sfx("paper");
    this.touch();
  }

  /**
   * Where the cards of a deck go when it is ungrouped: one column going DOWN from the top of the deck (the top card
   * stays where it is), the next card under it and so on. Only when the column cannot fit on the screen does it go on in
   * a second column beside the first. Each entry is the card's centre x and its top edge (world).
   */
  private ungroupLayout(m: Card[]): Record<string, { tx: number; top: number }> {
    const gap = 26;
    const s = this.scaleOf(m[0].layer);
    const anchor = m[0];
    const colW = Math.max(...m.map((c) => c.w)) * s;
    const tl = this.worldOf(0, 90);
    const br = this.worldOf(this.W, this.H - 20);
    const availH = Math.max(br.y - tl.y, 160);
    // fill a column from the top; start the next one when the card would not fit any more
    const cols: Card[][] = [[]];
    let used = 0;
    for (const c of m) {
      const h = c.h * s;
      const cur = cols[cols.length - 1];
      if (cur.length && used + gap + h > availH) {
        cols.push([]);
        used = 0;
      }
      const col = cols[cols.length - 1];
      used += (col.length ? gap : 0) + h;
      col.push(c);
    }
    const totalW = cols.length * colW + (cols.length - 1) * gap;
    const left = clamp(anchor.tx - totalW / 2, tl.x + 16, Math.max(tl.x + 16, br.x - totalW - 16));
    const out: Record<string, { tx: number; top: number }> = {};
    cols.forEach((col, k) => {
      const colH = col.reduce((a, c) => a + c.h * s, 0) + (col.length - 1) * gap;
      // the first card keeps the top edge of the deck unless the column would run off the bottom of the screen
      let y = clamp(anchor.ty, tl.y, Math.max(tl.y, br.y - colH));
      for (const c of col) {
        out[c.id] = { tx: left + k * (colW + gap) + colW / 2, top: y };
        y += c.h * s + gap;
      }
    });
    return out;
  }

  /** the cards that move as one: a deck counts as one */
  private unitCards(c: Card): Card[] {
    return c.groupId ? this.membersOf(c.groupId) : [c];
  }

  /** the space a card (or a deck) takes up, in world px, where it is going to be (its target position) */
  private unitBox(cards: Card[]): Box {
    const a = cards[0];
    const s = this.scaleOf(a.layer);
    const f = this.footprint(cards);
    return { x: a.tx + f.x * s, y: this.topY(a) + f.y * s, w: f.w * s, h: f.h * s };
  }

  /** the room a card / deck / expanded group takes up (unscaled px), relative to its centre x and its top edge */
  private footprint(cards: Card[]): { x: number; y: number; w: number; h: number } {
    const a = cards[0];
    if (cards.length > 1 && a.groupId) {
      const lay = this.expanded.has(a.groupId) ? this.expLayout(a.groupId) : null;
      if (lay) return { x: lay.fx, y: lay.fy, w: lay.fw, h: lay.fh };
      return { x: -a.w / 2, y: 0, w: a.w, h: this.deckBottom(a.groupId) };
    }
    return { x: -a.w / 2, y: 0, w: a.w, h: Math.max(...cards.map((x) => x.h)) };
  }





  /**
   * Whatever lies where `clear` is going to be used is moved to the nearest free place that is on the screen. A deck counts
   * as one card, and cards that were pinched together (related) move together, keeping their places next to each other.
   * `exclude` = cards that are not to be moved, `obstacles` = places to keep away from besides `clear` and the other cards.
   * Only cards on `layer` are in the way (and have to find free space); related cards on the other layer just go along.
   * Returns where each moved card is now and where it goes.
   */
  private makeRoom(clear: Box[], exclude: Set<string>, layer: Layer, obstacles: Box[] = []): Record<string, { fx: number; fy: number; tx: number; ty: number }> {
    const GAP = 24;
    const overlaps = (a: Box, b: Box) => a.x < b.x + b.w + GAP && a.x + a.w + GAP > b.x && a.y < b.y + b.h + GAP && a.y + a.h + GAP > b.y;
    const out: Record<string, { fx: number; fy: number; tx: number; ty: number }> = {};
    if (!clear.length) return out;
    // every card that may be moved, deck by deck
    const seen = new Set(exclude);
    const units: { cards: Card[]; box: Box; layer: Layer }[] = [];
    for (const c of this.cards) {
      if (seen.has(c.id) || this.isStashed(c) || c.dragging) continue;
      const cards = this.unitCards(c).filter((x) => !exclude.has(x.id));
      for (const u of cards) {
        seen.add(u.id);
      }
      units.push({ cards, box: this.unitBox(cards), layer: cards[0].layer });
    }
    const clusters = units.map((_, i) => [i]);
    const inLayer = (i: number) => units[i].layer === layer;
    const moving = clusters.filter((cl) => cl.some((i) => inLayer(i) && clear.some((e) => overlaps(units[i].box, e))));
    if (!moving.length) return out;
    const movingSet = new Set(moving.flat());
    const fixed: Box[] = [...clear, ...obstacles, ...units.filter((_, i) => inLayer(i) && !movingSet.has(i)).map((u) => u.box)];
    const centre = (Math.min(...clear.map((e) => e.x)) + Math.max(...clear.map((e) => e.x + e.w))) / 2;
    const tl = this.worldOf(8, 80);
    const br = this.worldOf(this.W - 8, this.H - 8);
    // how far a box sticks out of the screen (0 = fully on it)
    const overflow = (b: Box) => Math.max(0, tl.x - b.x) + Math.max(0, b.x + b.w - br.x) + Math.max(0, tl.y - b.y) + Math.max(0, b.y + b.h - br.y);
    const roomR = br.x - Math.max(...clear.map((e) => e.x + e.w));
    const roomL = Math.min(...clear.map((e) => e.x)) - tl.x;
    const union = (bs: Box[]): Box => {
      const x0 = Math.min(...bs.map((b) => b.x));
      const y0 = Math.min(...bs.map((b) => b.y));
      return { x: x0, y: y0, w: Math.max(...bs.map((b) => b.x + b.w)) - x0, h: Math.max(...bs.map((b) => b.y + b.h)) - y0 };
    };
    const left = (cl: number[]) => Math.min(...cl.filter(inLayer).map((i) => units[i].box.x));
    moving.sort((a, b) => left(a) - left(b));
    for (const cl of moving) {
      const mem = cl.filter(inLayer).map((i) => units[i].box);
      const ub = union(mem);
      // The nearest free place that is on the screen: sideways (towards the side the card is already on, or the one with
      // more room) or up / down, whichever is closer. Only if nothing on the screen is free does it go off the screen.
      const own = ub.x + ub.w / 2 - centre;
      const sign = Math.abs(own) > 20 ? (own > 0 ? 1 : -1) : roomR >= roomL ? 1 : -1;
      // on the screen means: not sticking out any further than it already did
      const base = overflow(ub);
      const free = (dx: number, dy: number, view: boolean) => {
        const moved = mem.map((b) => ({ ...b, x: b.x + dx, y: b.y + dy }));
        return (!view || overflow(union(moved)) <= base + 0.5) && !moved.some((b) => fixed.some((f) => overlaps(b, f)));
      };
      const search = (view: boolean): { dx: number; dy: number } | null => {
        let side: { dx: number; dy: number } | null = null;
        let vert: { dx: number; dy: number } | null = null;
        for (let k = 1; k <= 80 && !side; k++) for (const dir of [sign, -sign]) if (!side && free(dir * k * 40, 0, view)) side = { dx: dir * k * 40, dy: 0 };
        for (let k = 1; k <= 80 && !vert; k++) for (const dir of [1, -1]) if (!vert && free(0, dir * k * 40, view)) vert = { dx: 0, dy: dir * k * 40 };
        if (side && vert) return Math.abs(vert.dy) < Math.abs(side.dx) ? vert : side;
        return side ?? vert;
      };
      const spot = search(true) ?? search(false) ?? { dx: 0, dy: 0 };
      for (const b of mem) fixed.push({ ...b, x: b.x + spot.dx, y: b.y + spot.dy });
      for (const i of cl) for (const c of units[i].cards) out[c.id] = { fx: c.tx, fy: c.ty, tx: c.tx + spot.dx, ty: c.ty + spot.dy };
    }
    return out;
  }

  /** makeRoom for a deck that is about to be opened into `layout` */
  private roomForGroup(m: Card[], layout: Record<string, { tx: number; top: number }>) {
    const s = this.scaleOf(m[0].layer);
    const clear: Box[] = m.map((c) => ({ x: layout[c.id].tx - (c.w * s) / 2, y: layout[c.id].top, w: c.w * s, h: c.h * s }));
    return this.makeRoom(clear, new Set(m.map((c) => c.id)), m[0].layer);
  }

  /** Ungroups the selected group: its cards open out into a column going down, and whatever was there is moved aside. */
  ungroup() {
    const gid = this.selectedGroup;
    if (!gid) return;
    const m = this.membersOf(gid);
    if (m.length < 2) return;
    const layout = this.ungroupLayout(m);
    const moves = this.roomForGroup(m, layout);
    delete this.groupNames[gid];
    for (const c of m) {
      const l = layout[c.id];
      this.leaveDeck(c);
      c.groupId = null;
      c.stack = 0;
      c.tx = l.tx;
      c.ty = l.top + (c.h * this.scaleOf(c.layer)) / 2;
    }
    for (const id of Object.keys(moves)) {
      const c = this.card(id);
      if (c) {
        c.tx = moves[id].tx;
        c.ty = moves[id].ty;
      }
    }
    this.selectedGroup = null;
    this.bringToFront(m);
    this.settle([m]);
    this.toast(`Ungrouped · ${m.length} cards`);
    this.sfx("paper");
    this.touch();
  }

  clearSelection() {
    this.confirm = null;
    this.paletteOpen = false;
    this.fontOpen = false;
    this.fontSliding = false;
    const was = this.selectedGroup;
    this.selectedGroup = null;
    this.nameWant = null;
    this.multi.clear();
    // (a title that was erased while the group was open goes back to the default: a group always has something to read)
    if (was && !(this.groupNames[was] ?? "").trim() && this.membersOf(was).length > 1) this.groupNames[was] = DEFAULT_NAME;
    this.dirty = true;
  }

  /** deselect everything: typing card, selected stack and multi-selection */
  clearAllSelection() {
    this.setActive(null);
    this.clearSelection();
  }

  /* multi-selection ------------------------------------------------------ */

  /** Add / remove one card (or its whole collapsed stack) from the multi-selection. */
  toggleMulti(card: Card) {
    // whatever was selected before becomes part of the selection
    if (this.multi.size === 0) {
      if (this.activeId) this.multi.add(this.activeId);
      const sg = this.selectedGroup;
      // (a card of the open group that is selected is picked on its own; any other card picked takes the group along)
      if (sg && !(this.expanded.has(sg) && card.groupId === sg)) for (const m of this.membersOf(sg)) this.multi.add(m.id);
    }
    this.setActive(null);
    this.selectedGroup = null;
    this.paletteOpen = false;
    this.fontOpen = false;
    this.fontSliding = false;
    // (a card of an open group is picked on its own: the others stay as they are)
    const unit = card.groupId && !this.inOpenGroup(card) ? this.membersOf(card.groupId) : [card];
    const on = unit.every((u) => this.multi.has(u.id));
    for (const u of unit) {
      if (on) this.multi.delete(u.id);
      else this.multi.add(u.id);
    }
    this.dirty = true;
  }

  /** cards in the multi-selection, grouped into units (a stack counts once) */
  private multiUnits(): Card[][] {
    const seen = new Set<string>();
    const units: Card[][] = [];
    for (const id of this.multi) {
      const c = this.card(id);
      if (!c || seen.has(id)) continue;
      const unit = c.groupId && !this.inOpenGroup(c) ? this.membersOf(c.groupId) : [c];
      for (const u of unit) seen.add(u.id);
      units.push(unit);
    }
    return units;
  }

  deleteSelected() {
    const ids = [...this.multi];
    if (!ids.length) return;
    this.askDelete(ids);
  }

  /** Merge the multi-selection into one stack. */
  stackSelected() {
    const part = this.multiCards().filter((c) => this.inOpenGroup(c));
    if (part.length) {
      const byGroup = new Map<string, number>();
      for (const c of part) byGroup.set(c.groupId as string, (byGroup.get(c.groupId as string) ?? 0) + 1);
      const only = this.multiUnits().length < 2 || [...byGroup.entries()].some(([g, n]) => n === this.membersOf(g).length && this.multiUnits().length < 2);
      if (only) {
        this.toast("Select at least two cards to stack them");
        return;
      }
      this.detach(part);
    }
    const units = this.multiUnits();
    if (units.length < 2) {
      this.toast("Select at least two cards to stack them");
      return;
    }
    // the card that is most in front stays where it is, the others slide underneath it
    const topUnit = units.slice().sort((a, b) => b[0].z - a[0].z)[0];
    const target = topUnit[0];
    const dragged = units.filter((u) => u !== topUnit).flat();
    this.multi.clear();
    this.merge(dragged, target);
    this.touch();
  }


  /** dir 1 = next card comes up, -1 = previous */
  cycle(gid: string, dir: 1 | -1) {
    const m = this.membersOf(gid);
    if (m.length < 2 || this.expanded.has(gid)) return; // (an expanded group shows every card already)
    if (dir === 1) {
      const front = m[0];
      for (let i = 1; i < m.length; i++) m[i].stack = i - 1;
      front.stack = m.length - 1;
    } else {
      const back = m[m.length - 1];
      for (let i = 0; i < m.length - 1; i++) m[i].stack = i + 1;
      back.stack = 0;
    }
    this.bringToFront(m);
    // (a card of the deck that was being typed in is not on top any more)
    if (this.activeCard?.groupId === gid) this.setActive(null);
    this.sfx("paper");
    this.touch();
  }

  /**
   * Tidy up: every card top-aligned in a row with some space between them, and the view zooms to fit all of them.
   */
  arrangeAll() {
    if (this.typeLocked) return; // (type mode: neither the cards nor the view are moved)
    this.restoreAll(true);
    if (!this.cards.length) return;
    interface Unit {
      cards: Card[];
      /** a deck (positioned by its top edge) rather than one card (positioned by its centre) */
      deck: boolean;
      s: number;
      w: number;
      h: number;
      /** how far the unit reaches above the top edge of its deck (an expanded group's frame has room for the title) */
      top: number;
    }
    const seen = new Set<string>();
    const fg: Unit[] = [];
    const bg: Unit[] = [];
    for (const c of this.cards) {
      if (seen.has(c.id)) continue;
      const cards = c.groupId ? this.membersOf(c.groupId) : [c];
      for (const u of cards) seen.add(u.id);
      const a = cards[0];
      const s = this.scaleOf(a.layer);
      const f = this.footprint(cards);
      (a.layer === "fg" ? fg : bg).push({ cards, deck: cards.length > 1, s, w: f.w * s, h: f.h * s, top: -f.y * s });
    }
    // reading order: top to bottom, then left to right
    const reading = (a: Unit, b: Unit) =>
      Math.round(a.cards[0].ty / 240) - Math.round(b.cards[0].ty / 240) || a.cards[0].tx - b.cards[0].tx;
    fg.sort(reading);
    bg.sort(reading);

    const GAP_X = 44;
    const GAP_Y = 56;
    const SECTION = 96;
    const flow = (units: Unit[], cols: number) => {
      const pos: { u: Unit; x: number; y: number }[] = [];
      let y = 0;
      let w = 0;
      for (let i = 0; i < units.length; i += cols) {
        const row = units.slice(i, i + cols);
        let x = 0;
        for (const u of row) {
          pos.push({ u, x, y });
          x += u.w + GAP_X;
        }
        w = Math.max(w, x - GAP_X);
        y += Math.max(...row.map((u) => u.h)) + GAP_Y;
      }
      return { pos, w, h: units.length ? y - GAP_Y : 0 };
    };
    const build = (cols: number) => {
      const a = flow(fg, cols);
      const b = flow(bg, cols);
      const gapSec = a.h && b.h ? SECTION : 0;
      const w = Math.max(a.w, b.w);
      const h = a.h + gapSec + b.h;
      const zoom = clamp(Math.min((this.W * 0.92) / w, (this.H * 0.8) / h), 0.25, 1);
      return { a, b, w, h, gapSec, zoom };
    };
    // one row if it stays readable, otherwise as few rows as it takes
    const maxCols = Math.max(fg.length, bg.length, 1);
    let best = build(maxCols);
    for (let c = maxCols - 1; c >= 1 && best.zoom < 0.45; c--) {
      const t = build(c);
      if (t.zoom > best.zoom) best = t;
    }

    let ox = Infinity;
    let oy = Infinity;
    for (const u of [...fg, ...bg]) {
      const a = u.cards[0];
      ox = Math.min(ox, a.tx - (a.w * u.s) / 2);
      oy = Math.min(oy, this.topY(a));
    }
    const put = (list: { u: Unit; x: number; y: number }[], offY: number) => {
      for (const { u, x, y } of list) {
        const a = u.cards[0];
        const tx = ox + x + (a.w * u.s) / 2;
        const ty = oy + offY + y + u.top + (u.deck ? 0 : (a.h * u.s) / 2);
        for (const c of u.cards) {
          c.tx = tx;
          c.ty = ty;
        }
      }
    };
    put(best.a.pos, 0);
    put(best.b.pos, best.a.h + best.gapSec);

    const z = best.zoom;
    this.viewAnim = { zoom: z, panX: this.W / 2 - z * (ox + best.w / 2), panY: this.H * 0.54 - z * (oy + best.h / 2) };
    this.toast("Cards tidied up");
    this.touch();
  }

  /* ------------------------------------------------------------------ */
  /* virtual keyboard                                                    */
  /* ------------------------------------------------------------------ */


  private sfx(k: Sfx) {
    this.sound?.(k);
  }

  /* ------------------------------------------------------------------ */
  /* text caret + voice capture                                          */
  /* ------------------------------------------------------------------ */

  /** true while the keyboard or voice capture is on: the screen is about typing into one card */
  get typing(): boolean {
    // (touch / mouse: dictation is just another way to type into the selected card — the board stays as it is)
    return this.voiceOn && !this.touchUi;
  }

  /** the caret of the card being typed in; a card that has just become active starts with it at the end */
  private caretPos(c: Card): number {
    const n = cpLen(c.text);
    if (this.caretFor !== c.id) {
      this.caretFor = c.id;
      this.caret = n;
      this.selAnchor = null;
    }
    if (this.caret > n) this.caret = n;
    if (this.caret < 0) this.caret = 0;
    return this.caret;
  }

  /** caret index to draw for a card (-1 = this card is not being typed in) */
  caretOf(id: string): number {
    const c = id === this.activeId ? this.card(id) : undefined;
    return c ? this.caretPos(c) : -1;
  }

  /** where each character of the active card sits (reported by the card whenever its text is laid out) */
  setCaretLayout(l: CaretLayout | null) {
    this.caretLayout = l;
  }

  /** replaces characters [p, p+removed) of a card's text by `ins`, keeping its highlights where they belong */
  private applyEdit(c: Card, p: number, removed: number, ins: string[]) {
    const chars = Array.from(c.text);
    chars.splice(p, removed, ...ins);
    c.text = chars.join("");
    if (c.marks.length) {
      c.marks = mergeMarks(c.marks.map((m) => shiftMark(m, p, removed, ins.length)).filter((m): m is [number, number] => !!m));
    }
    this.touch();
  }

  /** the selected range [from, to) of the card being typed in, or null when nothing is selected */
  selRange(): [number, number] | null {
    const c = this.activeCard;
    if (!c || this.selAnchor === null) return null;
    const n = cpLen(c.text);
    const a = Math.min(Math.max(this.selAnchor, 0), n);
    const b = this.caretPos(c);
    return a === b ? null : [Math.min(a, b), Math.max(a, b)];
  }

  /** the text box reports a selection of its own (mouse, physical keyboard) */
  setNativeSelection(id: string, start: number, end: number) {
    const c = this.card(id);
    if (!c || id !== this.activeId) return;
    const n = cpLen(c.text);
    const a = Math.min(Math.max(start, 0), n);
    const b = Math.min(Math.max(end, 0), n);
    this.caretFor = id;
    if (a === b) {
      if (this.selAnchor === null && this.caret === a) return;
      this.selAnchor = null;
      this.caret = a;
    } else {
      const r = this.selRange();
      if (r && r[0] === a && r[1] === b) return;
      this.selAnchor = a;
      this.caret = b;
    }
    this.dirty = true;
  }

  /** typed / dictated / pasted text goes in at the cursor, replacing the selection if there is one */
  insertAtCaret(s: string): void {
    const c = this.activeCard;
    if (!c || !s) return;
    const here = this.caretPos(c);
    const [from, to] = this.selRange() ?? [here, here];
    const ins = Array.from(s);
    this.applyEdit(c, from, to - from, ins);
    this.caret = from + ins.length;
    this.selAnchor = null;
  }








  toggleVoice() {
    if (this.voiceOn) this.stopVoice();
    else this.startVoice();
  }

  startVoice() {
    if (this.voiceOn) return;
    this.confirm = null;
    const viaGroup = !this.activeCard && !!this.selectedGroup;
    if (!this.activeCard) this.activateGroupTop();
    if (!this.activeCard) {
      this.toast("Select a card first, then press the microphone");
      return;
    }
    const ctl = this.voiceCtl;
    if (!ctl || !ctl.supported) {
      if (viaGroup) this.setActive(null); // (the deck's top card was only activated for this)
      this.toast("Voice capture isn't supported in this browser — try Chrome, Edge or Safari");
      return;
    }
    this.voiceOn = true;
    this.voiceState = "asking";
    this.voiceNote = "";
    this.voiceInterim = "";
    this.voiceHearing = false;
    ctl.start(this.kbLang);
    this.dirty = true;
  }

  stopVoice() {
    if (!this.voiceOn) return;
    this.voiceOn = false;
    this.voiceState = "off";
    this.voiceInterim = "";
    this.voiceHearing = false;
    this.voiceCtl?.stop();
    this.dirty = true;
  }

  /* the speech recogniser reports back through these */
  voiceStatus(state: VoiceState, note?: string) {
    if (state === "error") {
      this.voiceOn = false;
      this.voiceState = "off";
      this.voiceInterim = "";
      this.voiceHearing = false;
      this.toast(note ?? "Voice capture stopped");
    } else if (this.voiceOn) {
      this.voiceState = state;
      if (note !== undefined) this.voiceNote = note;
    }
    this.dirty = true;
  }

  voiceInterimText(t: string) {
    if (t === this.voiceInterim) return;
    this.voiceInterim = t;
    this.dirty = true;
  }

  voiceHeard(on: boolean) {
    if (on === this.voiceHearing) return;
    this.voiceHearing = on;
    this.dirty = true;
  }

  /** A finished phrase: it goes in at the cursor, with a space on either side only where one is needed. */
  voiceFinal(raw: string) {
    const text = raw.trim();
    const c = this.activeCard;
    if (!text || !c || !this.voiceOn) return;
    const chars = Array.from(c.text);
    const here = this.caretPos(c);
    const [from, to] = this.selRange() ?? [here, here];
    const prev = chars[from - 1];
    const next = chars[to];
    const lead = prev !== undefined && !/\s/.test(prev) ? " " : "";
    const tail = next !== undefined && !/[\s.,;:!?،؛؟)\]]/.test(next) ? " " : "";
    this.insertAtCaret(lead + text + tail);
    if (tail) this.caret -= 1; // the cursor stays at the end of what was just said
    this.voiceInterim = "";
    this.sfx("key");
  }



  /** with a group selected, the card on top of the deck becomes the active card (to type or dictate into) */
  private activateGroupTop() {
    const gid = this.selectedGroup;
    if (!gid || this.activeCard) return;
    const top = this.membersOf(gid)[0];
    if (top) this.setActive(top.id);
  }








  /**
   * (touch, a phone) A single card goes into TYPE MODE — a double tap on it. It is selected (with its buttons round it) and it is the card
   * that takes the device's keyboard (`kbWant`). false = it is not a single card: a deck is typed in by holding it (see `typeInGroup`).
   */
  typeInCard(card: Card): boolean {
    if ((card.groupId && !this.inOpenGroup(card)) || this.isStashed(card)) return false;
    this.multi.clear();
    if (this.activeId !== card.id) this.setActive(card.id);
    this.selectedGroup = this.inOpenGroup(card) ? card.groupId : null;
    this.controlsOn = true;
    this.kbWant = card.id; // (set after the card was selected: selecting it cleared any older wish)
    this.dirty = true;
    return true;
  }

  /**
   * TYPE MODE is entered: the card being typed in (or a group's title) is brought up above the keyboard — ONCE. A card that is small on the
   * screen (the board at 60% or less) is brought up at 100%, and is put in the middle of the room that the keyboard leaves free.
   * From then on the board is locked (see `typeLocked`): the zoom and the position of the view, and the place of the card, stay exactly as
   * they are until the typing is over — whatever the keyboard, the text or the person does. (And when it is over, they are kept too.)
   */
  typeFocus(limit: number, gid?: string) {
    if (this.stash || this.typeLocked) return;
    const c = gid ? undefined : this.activeCard;
    let box: Box;
    let above = 8; // (a deck has its title above it)
    let below = 46; // the round buttons under the card
    if (gid) {
      // a group's TITLE is being written: the top of the group, with its title above it, has to be in sight
      const m = this.membersOf(gid);
      if (m.length < 2) return;
      const b = this.unitBox(m);
      box = { x: b.x, y: b.y, w: Math.min(b.w, 220), h: Math.min(b.h, 40) };
      above = 44;
      below = 8;
    } else {
      if (!c) return;
      if (this.inOpenGroup(c)) {
        // a card of an open group is brought up like any other card: it is the CARD that has to be in sight, not the whole group
        box = this.openCardBox(c);
      } else {
        const unit = this.unitCards(c);
        box = this.unitBox(unit); // (where it is going to be)
        above = unit.length > 1 ? 44 : 8;
      }
    }
    const now = this.view;
    const areaTop = 72; // (under the buttons at the top of the screen)
    const areaBottom = limit - 6;
    const room = areaBottom - areaTop;
    let z = now.zoom;
    // the board is at 60% or less (as the zoom buttons show it): the text is brought up at 100%
    if (Math.round(now.zoom * 100) <= TYPE_ZOOM_BELOW) z = 1;
    const blockH = z * box.h + above + below;
    // the middle of the free room — a tall card keeps its top edge in sight
    const centred = (blockH >= room ? areaTop : areaTop + (room - blockH) / 2) + above - z * box.y;
    this.typeLocked = true;
    this.viewTau = 150;
    this.viewAnim = { zoom: z, panX: this.W / 2 - z * (box.x + box.w / 2), panY: centred };
    this.dirty = true;
  }

  /** where a card of an open group is going to be (world px): its own place in the frame, not the group's */
  private openCardBox(c: Card): Box {
    const s = this.scaleOf(c.layer);
    const pos = this.expLayout(c.groupId as string)?.pos[c.id];
    return { x: c.tx + ((pos?.dx ?? 0) - c.w / 2) * s, y: c.ty + (pos?.dy ?? 0) * s, w: c.w * s, h: c.h * s };
  }

  /**
   * (touch, a phone) the typing is over — the card was deselected, or the keyboard was put away. The board is free again, and it STAYS
   * where it is: the zoom and the position that type mode brought the card up to are kept (the board does not zoom back out).
   */
  typeRelease() {
    this.typeLocked = false;
  }

  /** called by the card being typed in: where its active line is (card pixels) */
  setLineY(id: string, y: number) {
    if (this.lineY && this.lineY.id === id && Math.abs(this.lineY.y - y) < 0.5) return;
    this.lineY = { id, y };
  }



  toggleLang() {
    this.kbLang = this.kbLang === "en" ? "fa" : "en";
    this.sfx("lang");
    const fa = this.kbLang === "fa";
    if (this.voiceOn) {
      this.voiceInterim = "";
      this.voiceCtl?.setLang(this.kbLang);
    }
    this.toast(fa ? "گفتار فارسی · Farsi voice" : "English voice");
    this.dirty = true;
  }




  toggleDark() {
    this.dark = !this.dark;
    try {
      localStorage.setItem(DARK_KEY, this.dark ? "1" : "0");
    } catch {
      /* ignore */
    }
    this.toast(this.dark ? "Dark mode on" : "Dark mode off");
    this.dirty = true;
  }

  /* ------------------------------------------------------------------ */
  /* the circles above the selected card: bin + colours                    */
  /* ------------------------------------------------------------------ */

  /** the left / right / top edges of a card on the screen */
  private screenEdges(c: Card) {
    const p = this.place(c);
    const z = this.view.zoom;
    return {
      left: this.view.panX + z * (p.cx - (c.w / 2) * p.s),
      right: this.view.panX + z * (p.cx + (c.w / 2) * p.s),
      top: this.view.panY + z * (p.cy - (c.h / 2) * p.s),
    };
  }

  /** the bottom edge of a card on the screen */
  private screenBottom(c: Card): number {
    const p = this.place(c);
    return this.view.panY + this.view.zoom * (p.cy + (c.h / 2) * p.s);
  }

  /** the cards of the multi-selection that are on the board (not put away in the pile) */
  private multiCards(): Card[] {
    return [...this.multi].map((id) => this.card(id)).filter((c): c is Card => !!c && !this.isStashed(c));
  }

  /** the imaginary frame around some cards (a card, a stack, a multi-selection), in screen pixels */
  private multiBox(cards: Card[]): { left: number; right: number; top: number; bottom: number } {
    let left = Infinity;
    let right = -Infinity;
    let top = Infinity;
    let bottom = -Infinity;
    for (const c of cards) {
      const e = this.screenEdges(c);
      left = Math.min(left, e.left);
      right = Math.max(right, e.right);
      top = Math.min(top, e.top);
      bottom = Math.max(bottom, this.screenBottom(c));
    }
    // (an expanded group: its frame is part of it — when all of its cards are in)
    const framed = new Set<string>();
    for (const c of cards) {
      if (!c.groupId || framed.has(c.groupId)) continue;
      framed.add(c.groupId);
      if (this.membersOf(c.groupId).some((m) => !cards.includes(m))) continue;
      const f = this.expFrame(c.groupId);
      if (!f) continue;
      const z = this.view.zoom;
      left = Math.min(left, this.view.panX + z * f.x);
      right = Math.max(right, this.view.panX + z * (f.x + f.w));
      top = Math.min(top, this.view.panY + z * f.y);
      bottom = Math.max(bottom, this.view.panY + z * (f.y + f.h));
    }
    return { left, right, top, bottom };
  }

  /**
   * A line of `n` round buttons next to each other, as big as the frame's width allows — so that the whole line fits inside it —
   * within BUB_MIN_D … BUB_MAX_D. By default the line is centred under the frame, BAR_ABOVE px below it (a card / a group);
   * with `top` it is centred at the top of the screen instead (the multi-selection's bar), whatever is selected.
   * With `over` it is centred ABOVE the frame instead — and above the group's title, which sits on the frame (an expanded group).
   * A card or group that is TALLER than it is wide has its buttons in a column instead, down its RIGHT side (the same distance from it as
   * the line is under a card) — centred on the part of it that is on the screen; if there is no room on the right, on the left.
   * Returns the radius and the centre of every button (and the box the whole bar takes up).
   */
  private buttonRow(frame: { left: number; right: number; top: number; bottom: number }, n: number, top = false, over = false, scale = 1): BarRow {
    const b = this.bub;
    const fw = frame.right - frame.left;
    const fh = frame.bottom - frame.top;
    if (!top && fh > fw) {
      const d = clamp((fh - (n - 1) * b.gap) / n, b.min, b.max);
      const total = n * d + (n - 1) * b.gap;
      let side: "right" | "left" = "right";
      let x = frame.right + b.above + d / 2;
      if (x + d / 2 > this.W - 4 && frame.left - b.above - d >= 4) {
        side = "left";
        x = frame.left - b.above - d / 2;
      }
      // (centred on what is seen of the card; a bar that is longer than the card is simply centred on it)
      const seen0 = Math.max(frame.top, 8);
      const seen1 = Math.min(frame.bottom, this.H - 8);
      const mid = seen1 > seen0 ? (seen0 + seen1) / 2 : (frame.top + frame.bottom) / 2;
      let y0 = mid - total / 2;
      if (fh >= total) y0 = clamp(y0, frame.top, frame.bottom - total);
      const ys = Array.from({ length: n }, (_, i) => y0 + d / 2 + i * (d + b.gap));
      return { r: d / 2, xs: ys.map(() => x), ys, left: x - d / 2, right: x + d / 2, top: y0, bottom: y0 + total, vertical: true, side };
    }
    // (the multi-selection's bar always has the full size: it does not depend on the selection)
    const d = top ? b.bar : clamp((fw - (n - 1) * b.gap) / n, b.min, b.max);
    const total = n * d + (n - 1) * b.gap;
    const cx = top ? this.W / 2 : (frame.left + frame.right) / 2;
    // (touch / mouse: the bar of a card or a deck belongs to it — it is never pushed back onto the screen, it moves with the card)
    const attached = this.touchUi && !top;
    const left = attached ? cx - total / 2 : clamp(cx - total / 2, 8, Math.max(8, this.W - 8 - total));
    // the multi-selection's bar: at the top of the screen with the hands, at the BOTTOM of the page with touch / mouse
    let y = top ? (this.touchUi ? this.H - BAR_BOTTOM - d / 2 : BUB_TOP + d / 2) : frame.bottom + b.above + d / 2;
    // an expanded group: the bar sits on top, over the title that is over the frame
    if (over && !top) y = frame.top - this.titleRoom(scale) - b.above - d / 2;
    else if (!attached && y + d / 2 > this.H - 8) y = this.H - 8 - d / 2;
    const xs = Array.from({ length: n }, (_, i) => left + d / 2 + i * (d + b.gap));
    return { r: d / 2, xs, ys: xs.map(() => y), left, right: left + total, top: y - d / 2, bottom: y + d / 2, vertical: false, side: "right" };
  }

  /** the room a group's title takes above its frame on the screen: the gap, then the title itself (screen px) */
  private titleRoom(scale = 1): number {
    return TITLE_GAP + TITLE_H * this.view.zoom * scale;
  }

  /**
   * the small colour circles: a second line, centred on the button bar and fitting the frame's width; above the buttons when there is no
   * room under them. Beside a bar that is a column they are a column too — on its outer side.
   */
  private swatchLine(centre: number, width: number, row: BarRow, fixed = false): Bubble[] {
    const b = this.bub;
    const n = CARD_COLORS.length;
    if (row.vertical && !fixed) {
      const d = clamp((row.bottom - row.top - (n - 1) * b.swGap) / n, b.swMin, b.swMax);
      const total = n * d + (n - 1) * b.swGap;
      const out = row.side === "right" ? row.right + b.gap + d / 2 : row.left - b.gap - d / 2;
      const inner = row.side === "right" ? row.left - b.gap - d / 2 : row.right + b.gap + d / 2;
      // (no room on the outer side of the screen: they go on the other side of the bar, next to the card)
      const x = out - d / 2 < 4 || out + d / 2 > this.W - 4 ? inner : out;
      const y0 = (row.top + row.bottom) / 2 - total / 2;
      return CARD_COLORS.map((color, i) => ({ kind: "swatch" as const, x, y: y0 + d / 2 + i * (d + b.swGap), r: d / 2, color }));
    }
    const d = fixed ? b.swMax : clamp((width - (n - 1) * b.swGap) / n, b.swMin, b.swMax);
    const total = n * d + (n - 1) * b.swGap;
    const attached = this.touchUi && !fixed;
    const left = attached ? centre - total / 2 : clamp(centre - total / 2, 8, Math.max(8, this.W - 8 - total));
    // (a multi-selection's bar in the touch / mouse mode sits on a pill: the colours keep clear of it)
    const gap = b.gap + (fixed && this.touchUi ? 8 : 0);
    let y = row.bottom + gap + d / 2;
    if (!attached && y + d / 2 > this.H - 8) y = row.top - gap - d / 2;
    return CARD_COLORS.map((color, i) => ({ kind: "swatch" as const, x: left + d / 2 + i * (d + b.swGap), y, r: d / 2, color }));
  }

  /** ✓ and ✕ for the delete question: a checkmark to confirm and an ✕ to cancel, side by side where the bin was; for other cards at the bottom centre (a multi-selection's question is at the top-centre, like its bar) */
  private confirmBubbles(): Bubble[] {
    const cf = this.confirm;
    if (!cf) return [];
    const multi = this.multi.size > 0 && cf.ids.every((id) => this.multi.has(id));
    const c = !multi && cf.ids.length === 1 ? this.card(cf.ids[0]) : undefined;
    const cards = multi ? this.multiCards() : c && !this.isStashed(c) ? [c] : [];
    if (cards.length) {
      // (two circles, centred on the line the normal buttons sit on)
      const row = this.buttonRow(this.multiBox(cards), 2, multi);
      return [
        { kind: "yes", x: row.xs[0], y: row.ys[0], r: row.r },
        { kind: "no", x: row.xs[1], y: row.ys[1], r: row.r },
      ];
    }
    const r = this.bub.bar / 2;
    const y = this.H - 78;
    return [
      { kind: "yes", x: this.W / 2 - r - 6, y, r },
      { kind: "no", x: this.W / 2 + r + 6, y, r },
    ];
  }

  /** the buttons of the multi-selection's bar, in order (the touch / mouse mode adds a link button; a tap on empty canvas lets go of them all) */
  private multiKinds(): Bubble["kind"][] {
    // (cards of an open group can be sent out of it)
    const out: Bubble["kind"][] = this.multiCards().some((c) => this.inOpenGroup(c)) ? ["out"] : [];
    return [...out, "trash", "color", "group", "copy"];
  }

  /** the buttons of a single selected card: a card of an open group can also be sent out of it */
  private singleKinds(c: Card): Bubble["kind"][] {
    // (type mode: the card stays where it is, so it cannot be sent out of its group)
    return this.inOpenGroup(c) && !this.typeLocked ? ["out", "trash", "color", "font", "duplicate", "copy"] : ["trash", "color", "font", "duplicate", "copy"];
  }

  /**
   * The round buttons around what is selected — ONE line, sized to fit inside the width of what they belong to. Under the card and
   * under the group (a little below them); for a multi-selection the line sits at the TOP-CENTRE of the screen with the hands, and at
   * the BOTTOM of the page with touch / mouse, whatever is selected:
   *   a card that has been selected twice:   bin · colours (a drop)
   *   a selected group:                      take the top card out · ungroup · expand / close
   *   a multi-selection (any way):           bin · colours · make a group   (all act on every selected card together)
   * Touch / mouse only: the line also holds the LINK button — the next card that is picked is the one this goes under — and a
   * multi-selection's bar has one too. The small colour circles, when open, are a second line under that.
   * The line is drawn on the page itself, above every card, so it is never covered by a card that lies next to the one it belongs to.
   */
  cardBubbles(): Bubble[] {
    if (this.confirm) return this.confirmBubbles();
    if (this.typing || this.marquee || this.moving) return [];
    const multi = this.multi.size > 0;
    const c = this.activeCard;
    const single = !multi && !!c && (!c.groupId || this.inOpenGroup(c)) && this.controlsOn;
    const group = !multi && !single && !!this.selectedGroup;
    if (!multi && !single && !group) return [];
    const cards = multi ? this.multiCards() : single ? [c as Card] : this.membersOf(this.selectedGroup as string);
    if (!cards.length || cards.some((x) => this.isStashed(x))) return [];
    const frame = this.multiBox(cards);
    let kinds: Bubble["kind"][] = multi
      ? this.multiKinds()
      : single
        ? this.singleKinds(c as Card)
        : this.touchUi
          ? ["out", "ungroup", "expand", "duplicate", "copy"]
          : ["out", "expand", "duplicate", "copy"];
    // (type mode — a group's title is being written: what would move the cards, or the board, is not offered)
    if (this.typeLocked) kinds = kinds.filter((k) => k !== "out" && k !== "ungroup" && k !== "expand");
    // a group that is open: its bar sits on TOP of it (over its title) — a deck that is closed has it below, like a card
    const onTop = group && this.expanded.has(this.selectedGroup as string);
    const row = this.buttonRow(frame, kinds.length, multi, onTop, cards[0].s || 1);
    const out: Bubble[] = kinds.map((kind, i) => {
      const bb: Bubble = { kind, x: row.xs[i], y: row.ys[i], r: row.r };
      if (kind === "group") bb.off = this.multiUnits().length < 2;
      return bb;
    });
    // the text-size slider is being dragged: only the A button stays, the rest of the bar is out of the way until the finger lets go
    if (this.touchUi && single && this.fontSliding) return out.filter((x) => x.kind === "font");
    if (this.paletteOpen && !group) {
      const centre = (row.xs[0] + row.xs[row.xs.length - 1]) / 2;
      out.push(...this.swatchLine(centre, frame.right - frame.left, row, multi));
    }
    return out;
  }

  /**
   * The colours of what the button bar belongs to — the selected card, the selected group, the multi-selection, or the cards the delete
   * question is about — so that the buttons can be filled with them. Only cards that are SEEN count: of a closed deck, the front card.
   * One colour for most selections; more than one when the selected cards are of different colours (in the order they come).
   */
  barColors(): string[] {
    let cards: Card[] = [];
    if (this.confirm) cards = this.confirm.ids.map((id) => this.card(id)).filter((c): c is Card => !!c);
    else if (this.multi.size) cards = this.multiCards();
    else {
      const c = this.activeCard;
      if (c && (!c.groupId || this.inOpenGroup(c)) && this.controlsOn) cards = [c];
      else if (this.selectedGroup) cards = this.membersOf(this.selectedGroup);
    }
    const out: string[] = [];
    for (const c of cards) {
      if (this.isStashed(c) || c.dying) continue;
      if (c.groupId && c.stack !== 0 && this.expAmt(c.groupId) < 0.5) continue; // (inside a closed deck: not seen)
      if (!out.includes(c.color)) out.push(c.color);
    }
    return out;
  }

  /** the same cards, deck by deck (a deck counts once) */
  private unitsOf(cards: Card[]): Card[][] {
    const seen = new Set<string>();
    const out: Card[][] = [];
    for (const c of cards) {
      if (seen.has(c.id)) continue;
      const u = this.unitCards(c);
      for (const x of u) seen.add(x.id);
      out.push(u);
    }
    return out;
  }

  /**
   * After cards have changed (grouped, taken out of a group, ungrouped …) they must not lie on another card or cover one.
   * Each cluster (cards that move rigidly together) that does is moved to the nearest free place, on the screen if there is one.
   * Other cards never move for this.
   */
  private settle(clusters: Card[][], maxDist = Infinity, onScreenOnly = false) {
    const GAP = 10;
    const hit = (a: Box, b: Box) => a.x < b.x + b.w + GAP && a.x + a.w + GAP > b.x && a.y < b.y + b.h + GAP && a.y + a.h + GAP > b.y;
    const tl = this.worldOf(8, 70);
    const br = this.worldOf(this.W - 8, this.H - 8);
    const overflow = (b: Box) => Math.max(0, tl.x - b.x) + Math.max(0, b.x + b.w - br.x) + Math.max(0, tl.y - b.y) + Math.max(0, b.y + b.h - br.y);
    const over = (bs: Box[]) => bs.reduce((a, b) => a + overflow(b), 0);
    for (const cl of clusters) {
      if (!cl.length) continue;
      const mine = new Set(cl.map((c) => c.id));
      const mem = this.unitsOf(cl).map((u) => this.unitBox(u));
      const others: Box[] = [];
      const seen = new Set(mine);
      for (const c of this.cards) {
        if (seen.has(c.id) || this.isStashed(c) || c.dragging) continue;
        const u = this.unitCards(c).filter((x) => !mine.has(x.id));
        for (const x of u) seen.add(x.id);
        if (u.length) others.push(this.unitBox(u));
      }
      if (!mem.some((m) => others.some((o) => hit(m, o)))) continue;
      const base = over(mem);
      const free = (dx: number, dy: number, view: boolean) => {
        const moved = mem.map((m) => ({ ...m, x: m.x + dx, y: m.y + dy }));
        return (!view || over(moved) <= base + 0.5) && !moved.some((m) => others.some((o) => hit(m, o)));
      };
      let spot: { dx: number; dy: number } | null = null;
      for (const view of onScreenOnly ? [true] : [true, false]) {
        spot = settleOffsets().find((o) => Math.hypot(o.dx, o.dy) <= maxDist && free(o.dx, o.dy, view)) ?? null;
        if (spot) break;
      }
      if (!spot) continue;
      for (const c of cl) {
        c.tx += spot.dx;
        c.ty += spot.dy;
      }
    }
    this.touch();
  }



  /** (touch / mouse) a press held on a card: it is picked for the multi-selection, the drag the press had begun is dropped. false = nothing to do. */
  holdPick(card: Card): boolean {
    if (this.multi.size > 0 && this.multi.has(card.id)) return false; // already picked: a drag may still follow
    this.cancelMouse();
    this.toggleMulti(card);
    this.sfx("hold");
    return true;
  }

  /** the text size of a card (11 – 44), set by the slider under its buttons */
  setCardFont(id: string, size: number) {
    const c = this.card(id);
    if (!c || !Number.isFinite(size)) return;
    const n = clamp(Math.round(size), MIN_FONT, MAX_FONT);
    if (n === c.fontSize) return;
    c.fontSize = n;
    this.touch();
  }

  /**
   * Where the text-size slider sits: a thin pill right under the button bar of the selected card (it goes with the card, like the bar).
   * null = it is not open (or there is no single selected card with its buttons).
   */
  fontSliderGeom(): { x: number; y: number; w: number; h: number; min: number; max: number; value: number; id: string } | null {
    if (!this.touchUi || !this.fontOpen || this.confirm || this.multi.size || this.moving || this.marquee) return null;
    const c = this.activeCard;
    if (!c || (c.groupId && !this.inOpenGroup(c)) || !this.controlsOn || this.isStashed(c)) return null;
    const frame = this.multiBox([c]);
    const row = this.buttonRow(frame, this.singleKinds(c).length, false);
    const w = Math.max(160, Math.min(240, frame.right - frame.left));
    // (under a bar that is a column the slider hangs from the column's outer edge instead of being centred under the card)
    const x = row.vertical
      ? clamp(row.side === "right" ? row.left : row.right - w, 6, Math.max(6, this.W - 6 - w))
      : clamp((frame.left + frame.right) / 2 - w / 2, 6, Math.max(6, this.W - 6 - w));
    const y = Math.min(row.bottom + this.bub.gap + 2, Math.max(6, this.H - 6 - 34));
    return { x, y, w, h: 34, min: MIN_FONT, max: MAX_FONT, value: c.fontSize, id: c.id };
  }

  /** (touch / mouse) a press held on the selected deck: its top card is typed in (device keyboard / microphone). false = not that. */
  holdType(card: Card): boolean {
    // (a card of an open group is not typed in by a hold: a hold picks it, for the multi-selection of that group)
    if (!card.groupId || card.groupId !== this.selectedGroup || this.expanded.has(card.groupId)) return false;
    this.cancelMouse();
    return this.typeInGroup("hold");
  }

  /** (touch / mouse) a press held on empty canvas: the drag that follows draws a selection frame instead of panning */
  holdFrame(sx: number, sy: number, now: number) {
    if (this.typeLocked) return; // (type mode: the board is not touched)
    const m = this.mouse;
    this.cancelMouse();
    m.sx = sx;
    m.sy = sy;
    m.role = "second";
    this.beginVoid(m, now);
    this.sfx("hold");
  }

  /* ------------------------------------------------------------------ */
  /* duplicate, and the little triangle marks                            */
  /* ------------------------------------------------------------------ */

  /**
   * The place for a copy of `src` (a card, or a whole deck): the free room NEXT TO the original, found by looking round its edges in this
   * order — above, to the right, to the left, below. The room has to be empty (no other card, deck or open group in it) and, when there is
   * such a place, in sight. When none of the four is in sight the first empty one wins; when all four are taken the copy goes above and is
   * moved to the nearest free place (`free: false`).
   */
  private copySpot(src: Card[], single: boolean, gid: string | null): { dx: number; dy: number; free: boolean } {
    const a = src[0];
    const sc = this.scaleOf(a.layer);
    // what the original takes up (an open group: its whole frame), and what the copy will take up (a deck is shut when it is copied)
    const frame = this.unitBox(src);
    const closed: Box = single ? frame : { x: a.tx - (a.w * sc) / 2, y: this.topY(a), w: a.w * sc, h: this.deckBottom(gid as string) * sc };
    // (a deck has its title above it: room for the copy's title, and for the original's, has to be left)
    const title = single ? 0 : 36;
    const mine = new Set(src.map((c) => c.id));
    const others: Box[] = [];
    const seen = new Set(mine);
    for (const c of this.cards) {
      if (seen.has(c.id) || this.isStashed(c)) continue;
      const u = this.unitCards(c).filter((x) => !mine.has(x.id));
      for (const x of u) seen.add(x.id);
      if (u.length) others.push(this.unitBox(u));
    }
    const cx = frame.x + (frame.w - closed.w) / 2;
    const sides = [
      { x: cx, y: frame.y - title - DUP_GAP - closed.h }, // above
      { x: frame.x + frame.w + DUP_GAP, y: frame.y }, // to the right
      { x: frame.x - DUP_GAP - closed.w, y: frame.y }, // to the left
      { x: cx, y: frame.y + frame.h + title + DUP_GAP }, // below
    ];
    const M = 8;
    const hit = (p: Box, o: Box) => p.x < o.x + o.w + M && p.x + p.w + M > o.x && p.y < o.y + o.h + M && p.y + p.h + M > o.y;
    const tl = this.worldOf(8, 70); // (under the buttons at the top of the screen)
    const br = this.worldOf(this.W - 8, this.H - 8);
    const inView = (r: Box) => r.x >= tl.x && r.y >= tl.y && r.x + r.w <= br.x && r.y + r.h <= br.y;
    // (the room a copy claims includes its own title)
    const claims = sides.map((s) => ({ x: s.x, y: s.y - title, w: closed.w, h: closed.h + title }));
    const empty = claims.map((c) => !others.some((o) => hit(c, o)));
    let at = empty.findIndex((free, i) => free && inView(claims[i]));
    if (at < 0) at = empty.findIndex((free) => free);
    const pick = at < 0 ? 0 : at;
    return { dx: sides[pick].x - closed.x, dy: sides[pick].y - closed.y, free: at >= 0 };
  }

  /**
   * The duplicate button: the selected card — or the whole selected deck — is copied. The copy slides out from under the original into the
   * free room beside it (see copySpot: above first, then right, left, below), and keeps a faint shadow along its bottom edge. Nothing is
   * selected afterwards (the copy is not in selected mode).
   */
  duplicateSelected() {
    if (this.multi.size || this.confirm) return;
    const c = this.activeCard;
    const single = !!c && !c.groupId && this.controlsOn;
    const gid = this.selectedGroup;
    const src = single ? [c as Card] : gid ? this.membersOf(gid) : [];
    if (!src.length || src.some((x) => this.isStashed(x))) return;
    if (this.cards.length + src.length > MAX_CARDS) {
      this.toast("Card limit reached");
      return;
    }
    const spot = this.copySpot(src, single, gid);
    const newGid = !single && gid ? `g${this.uid()}` : null;
    const copies: Card[] = src.map((k) => ({
      ...k,
      id: this.uid(),
      marks: k.marks.map(([a, b]) => [a, b] as [number, number]),
      mark: false, // (the copy starts without the red triangle)
      groupId: newGid,
      // (it begins exactly where the original is — x and y are left alone — and glides to the free room beside it)
      tx: k.tx + spot.dx,
      ty: k.ty + spot.dy,
      ox: 0,
      oy: 0,
      s: k.s * 0.92,
      o: 0, // (it fades in, like a new card)
      dragging: false,
      preview: null,
      lifted: true,
    }));
    this.cards.push(...copies);
    if (newGid && gid && this.groupNames[gid]) this.groupNames[newGid] = this.groupNames[gid];
    this.bringToFront(copies);
    this.sfx("paper");
    // the copy is NOT selected when it is made — and neither is anything else: it simply lies there, ready to be picked up
    this.clearAllSelection();
    // (every side was taken: it is moved to the nearest free place instead)
    if (!spot.free) this.settle([copies]);
    this.touch();
  }

  /** the card the selected card's / deck's triangle button acts on: a single card, or only the TOP card of a deck. null = none.
   *  (A selected card always has its triangle — also while it is being typed in or dragged, and without its buttons being up.) */
  private markTarget(): Card | null {
    if (this.multi.size || this.confirm || this.marquee) return null;
    const c = this.activeCard;
    if (c && (!c.groupId || this.expAmt(c.groupId) > 0.5)) return this.isStashed(c) ? null : c;
    const gid = this.selectedGroup;
    // (an open group that is selected has no triangle on it: only a card that is selected itself is offered one)
    if (gid && this.expAmt(gid) > 0.5) return null;
    const top = gid ? this.membersOf(gid)[0] : undefined;
    return top && !this.isStashed(top) ? top : null;
  }

  /** put the little red triangle on a card, or take it off */
  toggleMark(id: string) {
    const c = this.card(id);
    if (!c) return;
    c.mark = !c.mark;
    // (a very light "pin" sound: the mark is pinned on, or taken off again)
    this.sfx(c.mark ? "pin" : "unpin");
    this.touch();
  }

  /**
   * The little triangles at the top right corner of a card or a group:
   *   · a card that is selected is offered a triangle just ABOVE its top right corner, pointing down, with no border, filled with the
   *     card's own colour (at full strength) — it does not fade in or out;
   *   · pressing it (a tap, or the keyboard) activates it: it turns 45° about the CENTRE of that corner's fillet, so it sits above the
   *     corner on the diagonal, still pointing at the fillet's centre — and it is filled red (#E34234). It is animated, see MarkTriangles;
   *   · a card that is marked keeps its red triangle wherever it is, also when nothing is selected — an open group shows the marks of every
   *     card that has one, each on its own card;
   *   · a CLOSED group shows the mark of its top card only; when cards further down are marked, ONE red triangle waits just left of the
   *     place of the top card's own, pointing down. It belongs to the deck (not to the card that happens to be on top), so it stays where
   *     it is when the cards are cycled, and when the board is zoomed or moved;
   *   · pressing a red triangle takes it off (and it turns back above the corner).
   */
  markBubbles(): Bubble[] {
    if (this.confirm || this.marquee) return [];
    const target = this.markTarget();
    const out: Bubble[] = [];
    for (const c of this.cards) {
      if (this.isStashed(c)) continue;
      const closed = !!c.groupId && this.expAmt(c.groupId) < 0.5;
      // (a card under the front card of a closed deck has no triangle of its own: the deck shows one for all of them, below)
      if (closed && c.stack > 0) continue;
      const sel = target?.id === c.id;
      const inside = closed ? this.membersOf(c.groupId as string).some((m) => m.stack > 0 && m.mark) : false;
      if (!c.mark && !sel && !inside) continue;
      // the corner it turns about. A closed deck's corner is the deck's own (not where the front card is on its way to), so that
      // the triangles do not wander when the cards are cycled
      const p = this.place(c);
      const fixed = closed && this.expAmt(c.groupId) < 0.004;
      const corner = {
        cx: fixed ? c.x : p.cx,
        cy: fixed ? c.y + (c.h * c.s) / 2 : p.cy,
        width: c.w,
        height: c.h,
        scale: p.s,
        rotation: p.rot,
      };
      const spot = (g: ReturnType<typeof markerGeometry>) => ({
        s: g.s,
        px: g.px,
        py: g.py,
        ox: g.ox,
        oy: g.oy,
        rotation: g.rotation,
        turned: g.turned,
        x: g.x,
        y: g.y,
        r: 18,
      });
      if (c.mark || sel) {
        out.push({ kind: "mark", id: c.id, marked: c.mark, sel, cardColor: c.color, ...spot(markerGeometry(corner, this.view, c.mark, 0)) });
      }
      if (inside) {
        out.push({ kind: "mark", id: `group:${c.groupId}`, group: true, marked: true, sel: false, cardColor: c.color, ...spot(markerGeometry(corner, this.view, false, 1)) });
      }
    }
    return out;
  }


  pressBubble(b: Bubble) {
    switch (b.kind) {
      case "trash": {
        // (no question any more: the button bar's bin throws the card away at once — the undo button brings it back)
        const ids = (this.multi.size ? [...this.multi] : this.activeId ? [this.activeId] : []).filter((id) => this.card(id));
        if (!ids.length) break;
        this.paletteOpen = false;
        this.fontOpen = false;
        this.deleteCards(ids);
        this.toast(ids.length > 1 ? `Deleted ${ids.length} cards` : "Card deleted");
        this.dirty = true;
        break;
      }
      case "yes":
        this.answerDelete(true);
        break;
      case "no":
        this.answerDelete(false);
        break;
      case "duplicate":
        this.duplicateSelected();
        break;
      case "copy":
        // (the app puts selectionText() on the clipboard: that is asynchronous)
        break;
      case "mark":
        if (b.id) this.toggleMark(b.id);
        break;
      case "group":
        if (!b.off) this.stackSelected();
        break;
      case "out":
        if (this.multi.size) this.takeOutCards(this.multiCards());
        else if (this.activeCard && this.inOpenGroup(this.activeCard)) this.takeOutCards([this.activeCard]);
        else this.takeOutTop();
        break;
      case "ungroup":
        this.ungroup();
        break;
      case "expand":
        this.toggleExpand();
        break;
      case "color":
        this.paletteOpen = !this.paletteOpen;
        this.fontOpen = false;
        this.dirty = true;
        break;
      case "font":
        this.fontOpen = !this.fontOpen;
        this.fontSliding = false;
        this.paletteOpen = false;
        this.dirty = true;
        break;
      default:
        if (b.color) this.setCardColor(b.color);
    }
  }

  /* ------------------------------------------------------------------ */
  /* the delete question: ✓ or ✕, chosen by pinching, no words             */
  /* ------------------------------------------------------------------ */

  /**
   * Nothing is deleted without asking. Two circles take the bin's place: ✓ and ✕. With a hand, pinch one of them (a pinch
   * anywhere else cancels, like a click elsewhere does). With the mouse: click one (Enter deletes, Esc cancels).
   */
  askDelete(ids: string[]) {
    const live = ids.filter((id) => this.card(id));
    if (!live.length) return;
    this.paletteOpen = false;
    this.confirm = { ids: live, since: this.lastNow };
    this.dirty = true;
  }

  answerDelete(yes: boolean) {
    const c = this.confirm;
    if (!c) return;
    this.confirm = null;
    if (yes) {
      this.deleteCards(c.ids);
      this.toast(c.ids.length > 1 ? `Deleted ${c.ids.length} cards` : "Card deleted");
      this.sfx("back");
    }
    this.dirty = true;
  }



  /** where a card, a deck or an open group's card is, for reading order: its middle x and its top edge (world px) */
  private unitSpot(u: Card[]): { x: number; y: number } {
    const b = u.length === 1 && this.inOpenGroup(u[0]) ? this.openCardBox(u[0]) : this.unitBox(u);
    return { x: b.x + b.w / 2, y: b.y };
  }

  /**
   * The cards of what is selected — a card, a deck or an open group, or several cards — one after the other: a card on its own is just
   * itself, a deck is its cards front to back, and several picked cards are read like a page (row by row, left to right).
   */
  selectedCardsInOrder(): Card[] {
    if (this.multi.size) {
      const things = this.multiUnits().map((u) => ({ ...this.unitSpot(u), item: u.slice().sort((a, b) => a.stack - b.stack) }));
      return readingOrder(things).flat();
    }
    const c = this.activeCard;
    if (c && (!c.groupId || this.inOpenGroup(c))) return [c];
    return this.selectedGroup ? this.membersOf(this.selectedGroup) : [];
  }

  /** the text of everything that is selected, as clean as it gets: the cards' texts with an empty line, a line and an empty line between them */
  selectionText(): string {
    return joinTexts(this.selectedCardsInOrder().map((c) => c.text));
  }

  /** the colour all the selected cards share (null when they differ or nothing is selected) */
  selectionColor(): string | null {
    const cs = this.multi.size ? this.multiCards() : this.activeCard ? [this.activeCard] : [];
    return cs.length && cs.every((c) => c.color === cs[0].color) ? cs[0].color : null;
  }

  setCardColor(color: string) {
    const cs = this.multi.size ? this.multiCards() : this.activeCard ? [this.activeCard] : [];
    if (!cs.length) return;
    for (const c of cs) c.color = color;
    this.paletteOpen = false;
    this.sfx("key");
    this.touch();
  }

  /* ------------------------------------------------------------------ */
  /* covering the face: every card goes into a tiny pile on the left      */
  /* ------------------------------------------------------------------ */

  isStashed(c: Card): boolean {
    return !!this.stash?.homes[c.id];
  }

  /** every card, on both layers, gathers into one pile and flies to the left of the screen, tiny */
  hideAll() {
    if (this.stash || !this.cards.length) return;
    this.setActive(null);
    this.clearSelection();
    const homes: Record<string, Home> = {};
    const rank: Record<string, number> = {};
    this.cards
      .slice()
      .sort((a, b) => b.z - a.z)
      .forEach((c, i) => {
        homes[c.id] = { tx: c.tx, ty: c.ty, layer: c.layer };
        rank[c.id] = i;
      });
    const n = this.cards.length;
    const gx = this.cards.reduce((a, c) => a + c.tx, 0) / n;
    const gy = this.cards.reduce((a, c) => a + this.centreY(c), 0) / n;
    // (in the pile every card is placed by its centre: a card of a deck keeps what is on the screen)
    for (const c of this.cards) if (c.groupId) c.y += (c.h * c.s) / 2;
    this.stash = { homes, rank, since: this.lastNow, gx, gy };
    this.toast(`${n} card${n > 1 ? "s" : ""} archived · click the pile to bring them back`);
    this.sfx("papers");
    this.dirty = true;
  }

  /** the pile pops up again: every card flies back to where it was */
  restoreAll(quiet = false) {
    const st = this.stash;
    if (!st) return;
    // (not in the first moments: the hands that put them away are still up)
    if (!quiet && this.lastNow - st.since < 900) return;
    this.stash = null;
    for (const id of Object.keys(st.homes)) {
      const c = this.card(id);
      const h = st.homes[id];
      if (!c || !h) continue;
      if (c.groupId) c.y -= (c.h * c.s) / 2; // back to being held by its top edge
      c.tx = h.tx;
      c.ty = h.ty;
      c.layer = h.layer;
    }
    if (!quiet) this.toast("Cards are back");
    this.sfx("papers");
    this.touch();
  }

  /** where the pile is on the screen, once the cards have gathered */
  pileRect(): { x: number; y: number; w: number; h: number; count: number } | null {
    const st = this.stash;
    if (!st || this.lastNow - st.since < GATHER_MS) return null;
    const cards = Object.keys(st.homes)
      .map((id) => this.card(id))
      .filter((c): c is Card => !!c);
    if (!cards.length) return null;
    const w = CARD_W * PILE_SCALE + 44;
    const h = Math.max(...cards.map((c) => c.h)) * PILE_SCALE + 44;
    return { x: PILE_X - w / 2, y: this.H / 2 - h / 2, w, h, count: cards.length };
  }


  /* view -------------------------------------------------------------- */

  zoomAt(sx: number, sy: number, factor: number) {
    if (this.typeLocked) return; // (type mode: the zoom stays as it is)
    this.viewAnim = null;
    const v = this.view;
    const z = clamp(v.zoom * factor, 0.25, 3);
    v.panX = sx - ((sx - v.panX) * z) / v.zoom;
    v.panY = sy - ((sy - v.panY) * z) / v.zoom;
    v.zoom = z;
    this.touch();
  }


  /**
   * The zoom button: the board goes back to 100% — and it is put where the cards are. Everything the person has made is centred on the
   * screen if it fits; if it is more than one screen at 100%, the place where most of it can be seen at once is shown. Never an empty board.
   */
  fitView() {
    if (this.typeLocked) return; // (type mode: the view stays as it is)
    const boxes: Box[] = [];
    const seen = new Set<string>();
    for (const c of this.cards) {
      if (seen.has(c.id) || this.isStashed(c) || c.dying) continue;
      const u = this.unitCards(c);
      for (const x of u) seen.add(x.id);
      boxes.push(this.unitBox(u));
    }
    this.viewTau = 260;
    if (!boxes.length) {
      this.viewAnim = { zoom: 1, panX: 0, panY: 0 };
      this.dirty = true;
      return;
    }
    // the part of the screen that is free: under the buttons at the top, above the zoom buttons / bars at the bottom
    const left = 10;
    const top = 76;
    const uw = this.W - 20;
    const uh = Math.max(120, this.H - top - 70);
    const union = (bs: Box[]): Box => {
      const x0 = Math.min(...bs.map((b) => b.x));
      const y0 = Math.min(...bs.map((b) => b.y));
      const x1 = Math.max(...bs.map((b) => b.x + b.w));
      const y1 = Math.max(...bs.map((b) => b.y + b.h));
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    };
    let pick = boxes;
    const all = union(boxes);
    if (all.w > uw || all.h > uh) {
      // more than one screen: the window that holds the most cards whole (then the most card area)
      let best = { n: -1, area: -1, x: 0, y: 0 };
      for (const a of boxes) {
        for (const b of boxes) {
          const x0 = a.x - 12;
          const y0 = b.y - 12;
          let n = 0;
          let area = 0;
          for (const q of boxes) {
            const ix = Math.max(0, Math.min(x0 + uw, q.x + q.w) - Math.max(x0, q.x));
            const iy = Math.max(0, Math.min(y0 + uh, q.y + q.h) - Math.max(y0, q.y));
            area += ix * iy;
            if (ix >= q.w - 0.5 && iy >= q.h - 0.5) n++;
          }
          if (n > best.n || (n === best.n && area > best.area)) best = { n, area, x: x0, y: y0 };
        }
      }
      const inside = boxes.filter((q) => q.x >= best.x - 0.5 && q.y >= best.y - 0.5 && q.x + q.w <= best.x + uw + 0.5 && q.y + q.h <= best.y + uh + 0.5);
      pick = inside.length ? inside : boxes.filter((q) => q.x < best.x + uw && q.x + q.w > best.x && q.y < best.y + uh && q.y + q.h > best.y);
      if (!pick.length) pick = boxes;
    }
    const pb = union(pick);
    // (something bigger than the screen keeps its top left in sight)
    const panX = pb.w <= uw ? left + uw / 2 - (pb.x + pb.w / 2) : left - pb.x;
    const panY = pb.h <= uh ? top + uh / 2 - (pb.y + pb.h / 2) : top - pb.y;
    this.viewAnim = { zoom: 1, panX, panY };
    this.dirty = true;
  }

  /* ------------------------------------------------------------------ */
  /* grabbing / pinching                                                 */
  /* ------------------------------------------------------------------ */

  private blankGrab(kind: Grab["kind"], ids: string[], anchor: Card, p: Pointer, now: number): Grab {
    return {
      kind,
      ids,
      anchorId: anchor.id,
      offX: 0,
      offY: 0,
      offs: null,
      multi: false,
      startLayer: anchor.layer,
      pending: anchor.layer,
      baseDepth: p.depth,
      startedAt: now,
      sx0: 0,
      sy0: 0,
      px0: 0,
      py0: 0,
      home: null,
    };
  }

  /** a pinch that started on empty canvas (pan or selection frame) */
  private voidGrab(kind: "pan" | "marquee", p: Pointer, now: number): Grab {
    return {
      kind,
      ids: [],
      anchorId: "",
      offX: 0,
      offY: 0,
      offs: null,
      multi: false,
      startLayer: "fg",
      pending: "fg",
      baseDepth: p.depth,
      startedAt: now,
      sx0: p.sx,
      sy0: p.sy,
      px0: this.view.panX,
      py0: this.view.panY,
      home: null,
    };
  }

  /** Pressing empty canvas: a drag pans, a drag after a hold (or with Shift held) draws a selection frame. */
  private beginVoid(p: Pointer, now: number) {
    if (p.role === "main") {
      p.grab = this.voidGrab("pan", p, now);
      this.dirty = true;
      return;
    }
    p.grab = this.voidGrab("marquee", p, now);
    this.marquee = { x0: p.sx, y0: p.sy, x1: p.sx, y1: p.sy };
    this.marqueeHits = new Set();
    this.dirty = true;
  }


  /** a card of an open (expanded) group */
  private inOpenGroup(c: Card): boolean {
    return !!c.groupId && this.expanded.has(c.groupId);
  }

  private beginPinch(p: Pointer, now: number) {
    // the delete question is open: only its two circles answer it
    if (this.confirm) return;
    // type mode: nothing can be picked up, dragged or framed, and a tap still ends it (see the app) — but a swipe on the empty board pans it,
    // so that the other cards can be looked at while a card is being typed in
    if (this.typeLocked) {
      const at = this.worldOf(p.sx, p.sy);
      if (p.role === "main" && !this.hitTest(at.x, at.y)) this.beginVoid(p, now);
      return;
    }
    const w = this.worldOf(p.sx, p.sy);
    const hit = this.hitTest(w.x, w.y);
    if (!hit) {
      this.beginVoid(p, now);
      return;
    }
    const card = hit.card;

    // pressing a card that belongs to the multi-selection moves the whole selection; a card of an open group moves on its own
    const asMulti = this.multi.size > 1 && this.multi.has(card.id);
    const members: Card[] = asMulti ? this.cards.filter((c) => this.multi.has(c.id)) : this.inOpenGroup(card) ? [card] : this.groupOf(card);
    // cards of an open group leave it as soon as they really start to move (a hold that is let go of again leaves them where they are)
    const whole = (gid: string) => this.membersOf(gid).every((m) => members.includes(m));
    const leaving = members.filter((m) => this.inOpenGroup(m) && !whole(m.groupId as string));
    const anchor = asMulti ? card : members[0];
    if (this.activeId && members.some((m) => m.id === this.activeId)) this.setActive(null);
    for (const m of members) {
      m.dragging = true;
      m.lifted = false; // (a copy that is picked up is no longer "fresh": it only has a shadow where it covers something)
      m.preview = m.layer;
    }
    this.bringToFront(members);
    const g = this.blankGrab(
      "move",
      members.map((m) => m.id),
      anchor,
      p,
      now,
    );
    // (a card that is about to leave an open group is carried by where it is SEEN, not by the deck's own coordinates)
    const seen = (m: Card) => (leaving.includes(m) ? this.place(m) : null);
    const av = seen(anchor);
    g.offX = (av ? av.cx : anchor.x) - w.x;
    g.offY = (av ? av.cy : anchor.y) - w.y;
    g.sx0 = p.sx;
    g.sy0 = p.sy;
    g.leave = leaving.map((m) => m.id);
    // remember where everything was picked up: if it is dropped on the bin and the answer is "keep", it goes back
    g.home = {};
    for (const m of members) g.home[m.id] = { tx: m.tx, ty: m.ty, layer: m.layer };
    if (asMulti) {
      g.multi = true;
      g.offs = {};
      for (const m of members) {
        const v = seen(m);
        g.offs[m.id] = { x: (v ? v.cx : m.x) - w.x, y: (v ? v.cy : m.y) - w.y };
      }
    }
    p.grab = g;
    this.dirty = true;
  }

  /** cards leave their groups where they stand (nothing jumps on the screen); a group that is left with one card is gone */
  private detach(cards: Card[]) {
    const gids = new Set<string>();
    for (const c of cards) {
      if (!c.groupId) continue;
      const pl = this.place(c);
      gids.add(c.groupId);
      c.groupId = null;
      c.stack = 0;
      c.st = 0;
      c.ox = 0;
      c.oy = 0;
      c.x = c.tx = pl.cx;
      c.y = c.ty = pl.cy;
    }
    for (const gid of gids) this.normalizeGroup(gid);
    this.syncGroupState();
    this.expMemo.clear();
    this.dirty = true;
  }

  /** the open group whose frame lies under a world point (null = none) */
  frameAt(wx: number, wy: number): string | null {
    for (const gid of this.expanded.keys()) {
      const f = this.expFrame(gid);
      if (f && f.e > 0.5 && wx >= f.x && wx <= f.x + f.w && wy >= f.y && wy <= f.y + f.h) return gid;
    }
    return null;
  }

  /**
   * An open group needs room: whatever lies in (or too close to) its frame is pushed aside — the cards glide away as the group opens. A card
   * that is pushed into another one pushes that one on, in the same direction, so nothing ends up on top of anything else.
   */
  private clearAround(gid: string) {
    const m = this.membersOf(gid);
    if (m.length < 2) return;
    const GAP = 18;
    const mine = new Set(m.map((c) => c.id));
    const fb = this.unitBox(m);
    const up = 38 / this.view.zoom; // (the group's title sits above its frame)
    const frame: Box = { x: fb.x, y: fb.y - up, w: fb.w, h: fb.h + up };
    interface U {
      cards: Card[];
      box: Box;
      x0: number;
      y0: number;
      dir: XY | null;
    }
    const units: U[] = [];
    const seen = new Set(mine);
    for (const c of this.cards) {
      if (seen.has(c.id) || this.isStashed(c) || c.dragging) continue;
      const u = this.unitCards(c).filter((x) => !mine.has(x.id));
      for (const x of u) seen.add(x.id);
      if (!u.length) continue;
      const box = this.unitBox(u);
      units.push({ cards: u, box, x0: box.x, y0: box.y, dir: null });
    }
    const hit = (a: Box, b: Box) => a.x < b.x + b.w + GAP && a.x + a.w + GAP > b.x && a.y < b.y + b.h + GAP && a.y + a.h + GAP > b.y;
    for (let iter = 0; iter < 80; iter++) {
      let changed = false;
      for (const u of units) {
        const pushers: { box: Box; dir: XY | null }[] = [{ box: frame, dir: null }, ...units.filter((o) => o !== u && o.dir).map((o) => ({ box: o.box, dir: o.dir }))];
        for (const q of pushers) {
          if (!hit(u.box, q.box)) continue;
          const way = {
            left: { x: q.box.x - GAP - (u.box.x + u.box.w), y: 0 },
            right: { x: q.box.x + q.box.w + GAP - u.box.x, y: 0 },
            up: { x: 0, y: q.box.y - GAP - (u.box.y + u.box.h) },
            down: { x: 0, y: q.box.y + q.box.h + GAP - u.box.y },
          };
          let best: XY;
          if (q.dir) {
            // pushed by a card that was itself pushed: on in the same direction
            best = q.dir.x < 0 ? way.left : q.dir.x > 0 ? way.right : q.dir.y < 0 ? way.up : way.down;
          } else {
            // pushed by the frame: the shortest way out, away from the middle of the frame
            const cx = u.box.x + u.box.w / 2 - (frame.x + frame.w / 2);
            const cy = u.box.y + u.box.h / 2 - (frame.y + frame.h / 2);
            const opts = [way.left, way.right, way.up, way.down].filter((o) => (o.x ? Math.sign(o.x) === Math.sign(cx) : Math.sign(o.y) === Math.sign(cy)));
            best = (opts.length ? opts : [way.left, way.right, way.up, way.down]).sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y))[0];
          }
          u.box = { ...u.box, x: u.box.x + best.x, y: u.box.y + best.y };
          u.dir = u.dir ?? { x: Math.sign(best.x), y: Math.sign(best.y) };
          changed = true;
        }
      }
      if (!changed) break;
    }
    let any = false;
    for (const u of units) {
      const dx = u.box.x - u.x0;
      const dy = u.box.y - u.y0;
      if (!dx && !dy) continue;
      any = true;
      for (const c of u.cards) {
        c.tx += dx;
        c.ty += dy;
      }
    }
    if (any) this.touch();
  }

  /** (an open group) the cards are sent out of it: they slide out beside its frame */
  takeOutCards(cards: Card[]) {
    const ins = cards.filter((c) => this.inOpenGroup(c));
    if (!ins.length) return;
    const gid = ins[0].groupId as string;
    const f = this.expFrame(gid);
    const m0 = this.membersOf(gid)[0];
    const s0 = this.scaleOf(m0.layer);
    this.detach(ins);
    // (a column to the right of the frame)
    let y = f ? f.y : ins[0].ty;
    const x = f ? f.x + f.w + 36 * 0.6 : ins[0].tx + 240;
    for (const c of ins) {
      const sc = this.scaleOf(c.layer);
      c.tx = x + (c.w * sc) / 2;
      c.ty = y + (c.h * sc) / 2;
      y += c.h * sc + 16;
    }
    void s0;
    this.multi.clear();
    this.setActive(null);
    this.selectedGroup = null;
    this.bringToFront(ins);
    this.settle([ins]);
    this.toast(ins.length > 1 ? "Taken out of the group" : "Taken out of the group");
    this.sfx("paper");
    this.touch();
  }


  private movePinch(p: Pointer, _now: number) {
    const g = p.grab;
    if (!g) return;

    // empty canvas: the canvas follows the finger
    if (g.kind === "pan") {
      // (type mode too: the board follows a swiping finger — only its zoom is held)
      this.viewAnim = null;
      this.view.panX = g.px0 + (p.sx - g.sx0);
      this.view.panY = g.py0 + (p.sy - g.sy0);
      this.touch();
      return;
    }
    // second hand on empty canvas: draw the selection frame
    if (g.kind === "marquee") {
      this.marquee = { x0: g.sx0, y0: g.sy0, x1: p.sx, y1: p.sy };
      this.marqueeHits = this.cardsInFrame(this.marquee);
      this.dirty = true;
      return;
    }

    const w = this.worldOf(p.sx, p.sy);

    // the drag has really begun once the finger has moved a little: the garbage can shows, and the cards can be dropped on it
    if (!g.moved && Math.hypot(p.sx - g.sx0, p.sy - g.sy0) >= 8) {
      g.moved = true;
      this.dirty = true;
    }
    // the first real movement takes the cards of an open group out of it, right where they stand
    if (g.leave?.length) {
      if (Math.hypot(p.sx - g.sx0, p.sy - g.sy0) < 7) return;
      const gone = g.leave.map((id) => this.card(id)).filter((c): c is Card => !!c);
      g.leave = [];
      this.detach(gone);
      for (const c of gone) if (g.home) g.home[c.id] = { tx: c.tx, ty: c.ty, layer: c.layer };
    }
    const members = g.ids.map((id) => this.card(id)).filter(Boolean) as Card[];
    for (const m of members) {
      const o = g.offs?.[m.id];
      m.tx = w.x + (o ? o.x : g.offX);
      m.ty = w.y + (o ? o.y : g.offY);
    }
    this.snapMove(members);
    this.updateBinPull(g, p, members);
    // (there is one layer only: a push or a pull while dragging no longer moves a card between two of them)
    this.dirty = true;
  }

  /**
   * The garbage can: how strongly it pulls what is being carried. It begins the moment the FINGER (or the cursor) that is carrying the
   * cards comes within BIN_FIELD can-diameters of the can's button — the cards themselves may be anywhere — and grows as the finger
   * comes closer, until it is on the button. The animation runs on that same curve. Dropped there the cards are thrown away.
   */
  private updateBinPull(g: Grab, p: Pointer, members: Card[]) {
    const bin = this.bin;
    if (bin) this.binMem = bin;
    let hot = false;
    let pull = 0;
    if (g.moved && bin && members.length) {
      const d = Math.hypot(p.sx - bin.x, p.sy - bin.y); // (where the finger is — not where the cards dangle)
      const full = bin.r + 4; // (the finger is on the button)
      const reach = bin.r + BIN_FIELD * bin.r * 2;
      pull = d >= reach ? 0 : d <= full ? 1 : (reach - d) / (reach - full);
      // (the field is narrow now: a drop counts once the card has nearly closed into its circle)
      hot = pull >= BIN_HOT;
    }
    if (hot !== this.binHot) {
      this.binHot = hot;
      this.dirty = true;
    }
    if (Math.abs(pull - this.pull) > 0.001) {
      this.pull = pull;
      this.dirty = true;
    }
  }

  /**
   * Snapping: while cards are dragged, each of their edges (and their middle) sticks to an edge (or middle) of another card that is
   * within a few pixels, so cards line up. A thin line shows what it snapped to. (A deck counts as one card, an expanded group as its frame.)
   */
  private snapMove(members: Card[]) {
    this.guides = null;
    if (!this.snapOn || !members.length) return;
    const ids = new Set(members.map((c) => c.id));
    const mine = this.unitsOf(members).map((u) => this.unitBox(u));
    const others: Box[] = [];
    const seen = new Set(ids);
    for (const c of this.cards) {
      if (seen.has(c.id) || this.isStashed(c)) continue;
      const u = this.unitCards(c).filter((x) => !ids.has(x.id));
      for (const x of u) seen.add(x.id);
      if (u.length) others.push(this.unitBox(u));
    }
    if (!others.length) return;
    const th = SNAP_PX / this.view.zoom;
    const xs = (b: Box) => [b.x, b.x + b.w / 2, b.x + b.w];
    const ys = (b: Box) => [b.y, b.y + b.h / 2, b.y + b.h];
    const pull = (pts: (b: Box) => number[]) => {
      let best: number | null = null;
      for (const m of mine) for (const mp of pts(m)) for (const o of others) for (const op of pts(o)) {
        const d = op - mp;
        if (Math.abs(d) <= th && (best === null || Math.abs(d) < Math.abs(best))) best = d;
      }
      return best ?? 0;
    };
    const dx = pull(xs);
    const dy = pull(ys);
    if (dx || dy) for (const c of members) {
      c.tx += dx;
      c.ty += dy;
    }
    // the guide lines: every edge / middle that now lines up with another card's
    const v: { x: number; y0: number; y1: number }[] = [];
    const h: { y: number; x0: number; x1: number }[] = [];
    for (const m0 of mine) {
      const m = { x: m0.x + dx, y: m0.y + dy, w: m0.w, h: m0.h };
      for (const o of others) {
        for (const mp of xs(m)) for (const op of xs(o)) {
          if (Math.abs(op - mp) < 0.6) v.push({ x: op, y0: Math.min(m.y, o.y), y1: Math.max(m.y + m.h, o.y + o.h) });
        }
        for (const mp of ys(m)) for (const op of ys(o)) {
          if (Math.abs(op - mp) < 0.6) h.push({ y: op, x0: Math.min(m.x, o.x), x1: Math.max(m.x + m.w, o.x + o.w) });
        }
      }
    }
    this.guides = v.length || h.length ? { v, h } : null;
  }

  /** the snapping switch (above the zoom buttons) */
  toggleSnap() {
    this.snapOn = !this.snapOn;
    if (!this.snapOn) this.guides = null;
    try {
      localStorage.setItem(SNAP_KEY, this.snapOn ? "1" : "0");
    } catch {
      /* ignore */
    }
    this.toast(this.snapOn ? "Snapping on" : "Snapping off");
    this.dirty = true;
  }

  private endPinch(p: Pointer) {
    const g = p.grab;
    p.grab = null;
    this.guides = null;
    this.pull = 0;
    if (!g) {
      this.binHot = false;
      return;
    }
    if (g.kind === "marquee") {
      this.commitMarquee();
      return;
    }
    if (g.kind !== "move") {
      this.touch();
      return;
    }
    const members = g.ids.map((id) => this.card(id)).filter(Boolean) as Card[];
    for (const m of members) {
      m.dragging = false;
      m.preview = null;
    }
    // a card of an open group that was pressed but never really moved is still in its group: nothing happens
    if (g.leave?.length) {
      for (const m of members) {
        const h = g.home?.[m.id];
        if (h) {
          m.tx = h.tx;
          m.ty = h.ty;
        }
      }
      this.touch();
      return;
    }
    // dropped on the garbage can: the cards are sucked into it
    if (this.binHot) {
      this.binHot = false;
      this.sendToBin(members);
      return;
    }
    for (const m of members) m.layer = g.pending;

    // a moved multi-selection stays a loose set of cards (use "Stack" to merge them) — unless it is dropped onto a group: then it joins it
    const wDrop = this.worldOf(p.sx, p.sy);
    const into = this.frameAt(wDrop.x, wDrop.y);
    if (into && !g.leave?.length && members.every((m) => m.groupId !== into)) {
      // dropped inside the frame of an open group: it is added to the group
      this.multi.clear();
      this.merge(members, this.membersOf(into)[0]);
      this.touch();
      return;
    }
    if (g.multi) {
      const w0 = this.worldOf(p.sx, p.sy);
      const onGroup = this.hitTest(w0.x, w0.y, { filter: (c) => !g.ids.includes(c.id) && c.layer === g.pending && !!c.groupId, margin: 0 });
      if (onGroup) {
        this.multi.clear();
        this.merge(members, onGroup.card);
        this.touch();
        return;
      }
      this.bringToFront(members);
      this.touch();
      return;
    }

    const w = this.worldOf(p.sx, p.sy);
    const filter = (c: Card) => !g.ids.includes(c.id) && c.layer === g.pending;
    let hit = this.hitTest(w.x, w.y, { filter, margin: 0 });
    if (!hit) {
      const a = this.card(g.anchorId);
      if (a) hit = this.hitTest(a.tx, a.ty, { filter, margin: 0 });
    }
    if (hit) this.merge(members, hit.card);
    else this.bringToFront(members);

    this.touch();
  }

  /* ------------------------------------------------------------------ */
  /* mouse / touch fallback                                              */
  /* ------------------------------------------------------------------ */

  /**
   * Mouse press. On a card it starts a drag (or the height handle on the bottom line);
   * on empty canvas a plain drag pans and a Shift-drag (or a hold, then drag) draws a frame.
   */
  pointerDown(sx: number, sy: number, now: number, second = false, deferCard = false): MouseDownResult {
    const m = this.mouse;
    m.sx = sx;
    m.sy = sy;
    m.depth = 1;
    m.role = second ? "second" : "main";
    const w = this.worldOf(sx, sy);
    const hit = this.hitTest(w.x, w.y);
    // (pressing on a selected card lets go of it, as the press may start dragging it: so what it was is noted first)
    const wasActive = !!hit && this.activeId === hit.card.id;
    this.downControls = wasActive && this.controlsOn;
    // (touch) a press on a card does not pick it up: it has to be held first (see liftCard) — nothing moves under a single touch
    if (!(deferCard && hit)) this.beginPinch(m, now);
    if (!hit) return { type: "void" };
    return { type: "card", card: hit.card, wasActive };
  }

  /** (touch) a press on a card has been held: it is lifted, and the finger now carries it (the whole selection, if it is part of one) */
  liftCard(sx: number, sy: number, now: number): boolean {
    const m = this.mouse;
    m.sx = sx;
    m.sy = sy;
    m.depth = 1;
    m.role = "main";
    if (!m.grab) this.beginPinch(m, now);
    return !!m.grab && m.grab.kind === "move";
  }

  /** (touch) a single finger began to drag from a card before it was held: the board is panned, the card stays where it is */
  panFromPress(sx: number, sy: number, now: number) {
    const m = this.mouse;
    this.cancelMouse();
    m.sx = sx;
    m.sy = sy;
    m.depth = 1;
    m.role = "main";
    this.beginVoid(m, now);
  }


  /**
   * (touch) a card that has just been selected must have its buttons in reach: the bar is bound to the card, so a card near the bottom
   * of the screen has its bar below the screen. The board glides up — only as far as it takes, and never past the card's own top.
   */
  private panBarRoom(c: Card) {
    if (this.typeLocked) return;
    const b = this.bub;
    const frame = this.multiBox([c]);
    if (frame.bottom - frame.top > frame.right - frame.left) return; // (a tall card has its bar beside it, not below it)
    const base = this.viewAnim ?? this.view;
    const shift = base.panY - this.view.panY;
    const bottom = frame.bottom + shift + b.above + b.max + 8 + 44; // (the bar, and a line of colours / the slider under it)
    const limit = this.H - 10;
    if (bottom <= limit) return;
    const dy = Math.min(bottom - limit, Math.max(0, frame.top + shift - 84));
    if (dy < 4) return;
    this.viewTau = 260;
    this.viewAnim = { zoom: base.zoom, panX: base.panX, panY: base.panY - dy };
    this.dirty = true;
  }

  /** Releases a selection frame: whatever it touched becomes the multi-selection. */
  private commitMarquee() {
    const m = this.marquee;
    const hits = this.marqueeHits;
    this.marquee = null;
    this.marqueeHits = new Set();
    this.dirty = true;
    if (!m) return;
    // a frame that is hardly a frame is just a tap on empty canvas: it must not change the selection
    if (Math.abs(m.x1 - m.x0) < MIN_FRAME && Math.abs(m.y1 - m.y0) < MIN_FRAME) return;
    this.setActive(null);
    this.selectedGroup = null;
    this.paletteOpen = false;
    // a frame adds to the selection, so frames and picks can be combined freely
    this.multi = new Set([...this.multi, ...hits]);
    const n = this.multi.size;
    if (hits.size) this.toast(`${n} card${n > 1 ? "s" : ""} selected · drag one to move them all`);
    else this.toast("Nothing in the frame");
  }

  pointerMove(sx: number, sy: number, now: number) {
    const m = this.mouse;
    m.sx = sx;
    m.sy = sy;
    if (m.grab) this.movePinch(m, now);
  }

  /** (touch) a second finger landed: what the first one had begun (a drag, a frame) is dropped, not completed — it was a pinch */
  cancelMouse() {
    const g = this.mouse.grab;
    this.guides = null;
    if (!g) return;
    this.mouse.grab = null;
    this.binHot = false;
    this.pull = 0;
    if (g.kind === "move") {
      for (const id of g.ids) {
        const c = this.card(id);
        if (!c) continue;
        c.dragging = false;
        c.preview = null;
        const h = g.home?.[id];
        if (h) {
          c.tx = h.tx;
          c.ty = h.ty;
          c.layer = h.layer;
        }
      }
    }
    this.marquee = null;
    this.marqueeHits = new Set();
    this.dirty = true;
  }

  /** pans the view by a few screen pixels (two-finger drag) */
  panBy(dx: number, dy: number) {
    // (type mode too: two fingers, or a trackpad, can look around the board while a card is typed in — only the zoom is held)
    this.viewAnim = null;
    this.view.panX += dx;
    this.view.panY += dy;
    this.touch();
  }

  /** zoom in / out around the middle of the screen (the menu's + and −) */
  zoomStep(dir: 1 | -1) {
    this.zoomAt(this.W / 2, this.H / 2, dir > 0 ? 1.25 : 0.8);
  }



  /** the pile of put-away cards is out */
  get stashed(): boolean {
    return !!this.stash;
  }

  pointerUp() {
    if (this.mouse.grab) this.endPinch(this.mouse);
  }

  /** while a card is being dragged the wheel does nothing (there are no layers to flip between any more); otherwise it zooms */
  wheel(sx: number, sy: number, deltaY: number) {
    if (this.mouse.grab?.kind === "move") return;
    this.zoomAt(sx, sy, Math.exp(-deltaY * 0.0015));
  }

  /** A click is the mouse version of pointing at a card. */
  clickCard(card: Card, wasActive: boolean, wx?: number) {
    this.pointCard(card, wasActive, wx);
  }

  /** a card that belongs to what is selected right now: the selected card, the selected group, or — in an open group — a card of it */
  isInSelection(c: Card): boolean {
    if (this.activeId === c.id) return true;
    if (this.selectedGroup && c.groupId === this.selectedGroup) return true;
    const ac = this.activeCard;
    return !!ac?.groupId && c.groupId === ac.groupId && this.expanded.has(ac.groupId);
  }

  private pointCard(c: Card, wasActive?: boolean, wx?: number) {
    // something is selected and a card outside of it is tapped: the tap only lets go of the selection — it never selects the other card
    if (this.multi.size === 0 && (this.activeId || this.selectedGroup) && !this.isInSelection(c)) {
      this.clearAllSelection();
      return;
    }
    this.multi.clear();
    if (c.groupId) {
      if (this.expanded.has(c.groupId)) {
        // an open group: a tap on any of its cards first selects the GROUP (the group's buttons show). Once the group is selected, a tap on
        // one of its cards selects THAT card — its own buttons show, and the triangle of every card that is not selected goes. (A double tap
        // types in the card, a hold picks it.)
        const gid = c.groupId;
        if (this.selectedGroup !== gid && this.activeCard?.groupId !== gid) {
          this.setActive(null);
          this.selectGroup(gid, true);
          return;
        }
        if (this.activeId !== c.id) this.setActive(c.id);
        this.selectedGroup = gid;
        this.controlsOn = true;
        this.panBarRoom(c);
        this.dirty = true;
        return;
      }
      // a deck that is selected: a tap on the right half of its cards brings the next card up, on the left half the previous one — as if a
      // vertical line ran down the middle of the deck. (The first tap only selects the deck.)
      if (this.selectedGroup === c.groupId) {
        const mid = this.place(this.membersOf(c.groupId)[0] ?? c).cx;
        this.cycle(c.groupId, wx !== undefined && wx < mid ? -1 : 1);
      } else this.selectGroup(c.groupId);
      return;
    }
    // A plain card: the first tap selects it, a second one on the selected card keeps its buttons up
    // ("double selection"), a third lets go of it.
    const isActive = wasActive === undefined ? this.activeId === c.id : wasActive;
    const hadControls = wasActive === undefined ? this.controlsOn : this.downControls;
    if (!isActive) {
      this.setActive(c.id);
      if (this.touchUi) {
        this.controlsOn = true; // touch: its buttons show at once
        this.panBarRoom(c);
      }
    } else if (!hadControls) {
      if (this.activeId !== c.id) this.setActive(c.id); // (the mouse press had let go of it)
      this.controlsOn = true;
      this.dirty = true;
    } else if (this.touchUi) {
      // touch: tapping the selected card again keeps it selected (tap empty canvas to let go of it)
      if (this.activeId !== c.id) this.setActive(c.id);
      this.controlsOn = true;
      this.dirty = true;
    } else this.setActive(null);
    if (this.activeId === c.id) this.selectedGroup = null;
  }

  /** (mouse: double-click) select the card and show the buttons around it at once; a group shows its buttons when selected */
  showControls(card: Card) {
    this.multi.clear();
    if (card.groupId && !this.inOpenGroup(card)) {
      if (this.selectedGroup !== card.groupId) this.selectGroup(card.groupId);
      return;
    }
    if (this.activeId !== card.id) this.setActive(card.id);
    this.selectedGroup = this.inOpenGroup(card) ? card.groupId : null;
    this.controlsOn = true;
    this.dirty = true;
  }




  /* ------------------------------------------------------------------ */
  /* frame step                                                          */
  /* ------------------------------------------------------------------ */

  step(now: number): boolean {
    const dt = clamp(now - (this.lastNow || now - 16), 1, 64);
    this.lastNow = now;
    // the cards the question is about are gone: the question is too
    if (this.confirm && !this.confirm.ids.some((id) => this.card(id))) this.confirm = null;
    if (this.voiceOn && !this.activeCard) this.stopVoice();
    if (this.histDirty && !this.mouse.grab && now - this.histAt > 450) this.commitHistory();
    this.animate(dt, now);
    const d = this.dirty;
    this.dirty = false;
    return d;
  }

  private animate(dt: number, now: number) {
    let moving = false;
    const va = this.viewAnim;
    if (va) {
      const kv = 1 - Math.exp(-dt / this.viewTau);
      const v = this.view;
      v.zoom += (va.zoom - v.zoom) * kv;
      v.panX += (va.panX - v.panX) * kv;
      v.panY += (va.panY - v.panY) * kv;
      if (Math.abs(va.zoom - v.zoom) < 0.002 && Math.abs(va.panX - v.panX) < 0.5 && Math.abs(va.panY - v.panY) < 0.5) {
        v.zoom = va.zoom;
        v.panX = va.panX;
        v.panY = va.panY;
        this.viewAnim = null;
        this.viewTau = 140;
      }
      this.saveDirty = true;
      moving = true;
    }
    const kDrag = 1 - Math.exp(-dt / 32);
    const kSlow = 1 - Math.exp(-dt / 130);
    const kScale = 1 - Math.exp(-dt / 110);
    const kStack = 1 - Math.exp(-dt / 90);
    const kPull = 1 - Math.exp(-dt / SUCK_MS);
    const kFade = 1 - Math.exp(-dt / SUCK_FADE_MS);
    const stash = this.stash;
    const pile = stash ? this.worldOf(PILE_X, this.H / 2) : null;
    // expanded groups: how far each is open, and where its cards go
    const kExp = 1 - Math.exp(-dt / 100);
    const counts = new Map<string, number>();
    for (const c of this.cards) if (c.groupId) counts.set(c.groupId, (counts.get(c.groupId) ?? 0) + 1);
    for (const gid of [...this.expanded.keys()]) if ((counts.get(gid) ?? 0) < 2) this.expanded.delete(gid);
    const lays = new Map<string, ExpLayout | null>();
    for (const gid of new Set([...this.expanded.keys(), ...Object.keys(this.expP)])) {
      const open = this.expanded.has(gid);
      if (open) lays.set(gid, this.expLayout(gid));
      const to = open ? 1 : 0;
      const cur = this.expP[gid] ?? 0;
      if (Math.abs(to - cur) > 0.003) {
        this.expP[gid] = cur + (to - cur) * kExp;
        moving = true;
      } else if (cur !== to || (!open && gid in this.expP)) {
        if (open) this.expP[gid] = 1;
        else {
          delete this.expP[gid];
          this.expCols.delete(gid);
          this.expMemo.delete(gid);
        }
        moving = true;
      }
    }
    for (const c of this.cards) {
      const lay = c.groupId ? lays.get(c.groupId) : null;
      const tox = lay?.pos[c.id]?.dx ?? 0;
      const toy = lay?.pos[c.id]?.dy ?? 0;
      if (Math.abs(tox - c.ox) > 0.05 || Math.abs(toy - c.oy) > 0.05) {
        c.ox += (tox - c.ox) * kExp;
        c.oy += (toy - c.oy) * kExp;
        moving = true;
      } else if (c.ox !== tox || c.oy !== toy) {
        c.ox = tox;
        c.oy = toy;
        moving = true;
      }
    }
    for (const c of this.cards) {
      // put away: gather first, then fly to the pile on the left of the screen, tiny (the pile stays fixed on the screen)
      const stashed = !!stash && !!stash.homes[c.id];
      let stashTs: number | null = null;
      if (stash && pile && stashed) {
        if (now - stash.since < GATHER_MS) {
          c.tx = stash.gx;
          c.ty = stash.gy;
        } else {
          c.tx = pile.x;
          c.ty = pile.y;
          stashTs = PILE_SCALE / this.view.zoom;
          if (now - stash.since > GATHER_MS + 800) {
            c.x = c.tx;
            c.y = c.ty;
            c.s = stashTs;
          }
        }
      }
      // (a card that was dropped on the garbage can stays where the finger left it — the can's gravity draws it in (see place), it
      // closes into a little circle and fades — see CardView — and then it is gone)
      const k = c.dying || c.dragging ? kDrag : kSlow;
      const dx = c.tx - c.x;
      const dy = c.ty - c.y;
      if (Math.abs(dx) > 0.05 || Math.abs(dy) > 0.05) {
        c.x += dx * k;
        c.y += dy * k;
        moving = true;
      } else if (dx !== 0 || dy !== 0) {
        c.x = c.tx;
        c.y = c.ty;
        moving = true;
      }
      // the garbage can's pull on this card: a card that is dragged near it is pulled in (the closer, the more), and one that was thrown
      // into it is all the way in. It slowly follows what is wanted, so that the card rounds off into its little circle — and back out
      // again — smoothly.
      const wantSuck = stashed ? 0 : c.dying ? 1 : c.dragging ? this.pull : 0;
      const haveSuck = c.suck ?? 0;
      if (Math.abs(wantSuck - haveSuck) > 0.003) {
        c.suck = haveSuck + (wantSuck - haveSuck) * kPull;
        moving = true;
      } else if (haveSuck !== wantSuck) {
        c.suck = wantSuck;
        moving = true;
      }
      const sk = suckEase(wantSuck);
      const layer = c.preview ?? c.layer;
      // the dot a card closes into: always the same small size on the screen (see dotScale)
      const dot = wantSuck > 0 || haveSuck > 0.003 ? this.dotScale(c) : 1;
      const ts = c.dying ? dot * 0.6 : stashTs ?? (layer === "bg" ? BG_SCALE : 1) * (1 - (1 - dot) * sk);
      // while the keyboard is up only the card being typed in stays visible
      const to = c.dying ? 0 : stashed ? 1 : this.typing && c.id !== this.activeId ? 0.05 : (layer === "bg" ? BG_OPACITY : 1) * (1 - (1 - SUCK_OPACITY) * sk);
      // (a card the can has hold of shrinks with its circle at the circle's own pace, but lets go of its opacity at once: the fade is
      // an exponential one, much faster than the morph — so the card loses its strength while the shape is still closing in)
      const held = c.dying || wantSuck > 0 || haveSuck > 0.003;
      const kS = held ? kPull : kScale;
      // (losing strength: the fast exponential one. Gaining it back — the finger moving away again — keeps the ordinary pace, and so
      // does the dimming of the cards while the keyboard is up, which has nothing to do with the can)
      const kO = held && to < c.o ? kFade : kScale;
      if (Math.abs(ts - c.s) > 0.002 || Math.abs(to - c.o) > 0.002) {
        c.s += (ts - c.s) * kS;
        c.o += (to - c.o) * kO;
        moving = true;
      } else if (c.s !== ts || c.o !== to) {
        c.s = ts;
        c.o = to;
        moving = true;
      }
      const tst = stash && stashed ? Math.min(stash.rank[c.id] ?? 0, 5) : c.stack;
      if (Math.abs(tst - c.st) > 0.01) {
        c.st += (tst - c.st) * kStack;
        moving = true;
      } else if (c.st !== tst) {
        c.st = tst;
        moving = true;
      }
    }
    // what has been sucked in is gone
    // (gone once it has faded out — its size is not a sign any more: the dot is tiny from the start)
    const gone = this.cards.filter((c) => c.dying && c.o < 0.04);
    if (gone.length) {
      this.deleteCards(gone.map((c) => c.id));
      this.toast(gone.length > 1 ? `Deleted ${gone.length} cards` : "Card deleted");
      moving = true;
    }
    if (!this.dragActive && this.binHot) this.binHot = false;
    if (!this.dragActive && this.pull) this.pull = 0;
    const before = this.toasts.length;
    this.toasts = this.toasts.filter((t) => t.until > now);
    if (before !== this.toasts.length) moving = true;
    if (moving) this.dirty = true;
  }
}
