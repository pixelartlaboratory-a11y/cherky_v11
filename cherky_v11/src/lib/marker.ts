/**
 * The little triangle mark of a card.
 *
 * Resting (not activated): it hangs just above the TOP RIGHT corner of the card, pointing down.
 * Activated (a tap on it): it turns 45° about the CENTRE of that corner's fillet (the rounded part), which is one radius in from the
 * card's rectangular bounding corner. It then sits above the corner on its diagonal, still pointing at the fillet's centre, and it is red.
 * Resting or activated, it is the very same triangle — only its colour changes.
 *
 * The mark is RIGID with its card: its place is worked out in card pixels, so when the board is zoomed it keeps exactly the same place
 * against the card it belongs to (the board's own layer does the scaling). Only the drawn triangle is kept from getting unreadably
 * small / absurdly big on the screen: see `markGlyphScale`.
 *
 * The radius here must stay the same as the `borderRadius` of a card in CardView (20 card px).
 */

/** how far the tip of the triangle hangs above the card's edge (card px) */
export const MARKER_GAP = 8;
/** half the height of the triangle: the distance from its centre to its tip (card px) */
export const MARKER_TIP = 5;
/** how long the turn about the corner takes (ms) */
export const MARKER_TURN_MS = 420;
/** how far an activated mark is turned about the corner (degrees) */
export const MARKER_TURN_DEG = 45;
/** the colour of a mark that is on */
export const MARKER_COLOR = "#E34234";
/** a card's corner radius in card px (see CardView) */
const CARD_RADIUS = 20;
/** the second place along the top edge (the "there are marked cards inside" triangle of a closed group) is this far left of the first */
const MARK_STEP = 19;
/** the drawn triangle is never smaller than this (zoomed far out) nor bigger than that (zoomed far in), as a share of its size at 100% */
const GLYPH_MIN = 0.6;
const GLYPH_MAX = 1.5;

/**
 * How much the drawn triangle (and its hit area) is scaled about its own centre, on top of the board's zoom, so that it stays readable
 * and easy to hit when the board is far out — its CENTRE does not move: that stays in its place against the card.
 */
export const markGlyphScale = (zoom: number) => Math.min(GLYPH_MAX, Math.max(GLYPH_MIN, zoom)) / Math.max(zoom, 0.0001);

export interface MarkerCard {
  /** the card's centre (world) */
  cx: number;
  cy: number;
  width: number;
  height: number;
  /** the card's own scale */
  scale: number;
  /** the card's rotation, radians */
  rotation: number;
}

export interface MarkerView {
  zoom: number;
  panX: number;
  panY: number;
}

/**
 * Where a mark's corner (its pivot) and its centre are.
 *
 *   · resting: the centre hangs above the corner, MARKER_GAP clear of the card's edge; `slot` 1 is the place just LEFT of that one;
 *   · activated (slot 0 only): the same point turned MARKER_TURN_DEG clockwise about the pivot, so the pivot itself never moves.
 *
 * `px`, `py` and `x`, `y` are screen pixels; `ox`, `oy` are the offset of the resting centre from the pivot in CARD px (before the turn),
 * `s` the card's own scale. Everything is worked out from the card's own rotation, so a card that is turned takes its mark with it.
 */
export function markerGeometry(card: MarkerCard, view: MarkerView, marked: boolean, slot = 0) {
  const s = card.scale;
  const radius = Math.min(CARD_RADIUS, card.width / 2, card.height / 2);
  const cos = Math.cos(card.rotation);
  const sin = Math.sin(card.rotation);
  // the fillet centre, relative to the card's centre, in world px before the card's rotation
  const localX = (card.width / 2 - radius) * s;
  const localY = -(card.height / 2 - radius) * s;
  // … and after it, on the screen
  const px = view.panX + (card.cx + localX * cos - localY * sin) * view.zoom;
  const py = view.panY + (card.cy + localX * sin + localY * cos) * view.zoom;

  // where the triangle's centre hangs, relative to the pivot, before the turn (card px)
  const ox = -slot * MARK_STEP;
  const oy = -(radius + MARKER_GAP + MARKER_TIP);
  const turned = marked && slot === 0;
  const a = turned ? (MARKER_TURN_DEG * Math.PI) / 180 : 0;
  // a clockwise turn (on a screen, y down) takes (ox, oy) to (ox·cos − oy·sin, ox·sin + oy·cos)
  const dx = (ox * Math.cos(a) - oy * Math.sin(a)) * s * view.zoom;
  const dy = (ox * Math.sin(a) + oy * Math.cos(a)) * s * view.zoom;

  return {
    px,
    py,
    ox,
    oy,
    s,
    rotation: (card.rotation * 180) / Math.PI,
    turned,
    x: px + dx * cos - dy * sin,
    y: py + dx * sin + dy * cos,
  };
}
