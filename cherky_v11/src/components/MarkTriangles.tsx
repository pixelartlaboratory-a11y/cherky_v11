import type { Bubble } from "../lib/engine";
import { t } from "../lib/i18n";
import { MARKER_COLOR, MARKER_TURN_DEG, MARKER_TURN_MS, markGlyphScale } from "../lib/marker";

interface View {
  zoom: number;
  panX: number;
  panY: number;
}

interface Props {
  spots: Bubble[];
  ink: string;
  view: View;
  /** the z-index of the layer (above every card of the world it is drawn in) */
  z: number;
  onPress: (b: Bubble) => void;
}

/**
 * One triangle. It is drawn pointing DOWN, hanging just above the top right corner of its card — and a wrapper that sits exactly on the
 * CENTRE of that corner's fillet turns it: 45° clockwise takes it round the corner onto the diagonal, where (it being a turn of
 * everything in the wrapper) it points back at that centre. A transition does the turning, so pressing a triangle turns it and pressing
 * it again turns it back.
 *
 * The triangles live INSIDE the board's own layer (the one that is panned and zoomed by the browser), in card pixels, pinned to the
 * corner they belong to — so zooming or moving the board can never pull one away from its card, nor change its place against it. Only
 * the drawn glyph is kept readable (see markGlyphScale), about its own centre.
 *
 * Resting or activated it is the SAME triangle, the same size, the same shape, with the same hairline white border (a fraction of a pixel, whatever the zoom) (so that it can be seen
 * where it lies over another card): the only thing that changes is the fill — the colour of its card (at full strength) while it is only offered, red
 * once the mark is on.
 */
function Tri({ b, ink, view, z, onPress }: { b: Bubble; ink: string; view: View; z: number; onPress: (b: Bubble) => void }) {
  const on = !!b.marked;
  const px = ((b.px ?? b.x) - view.panX) / view.zoom;
  const py = ((b.py ?? b.y) - view.panY) / view.zoom;
  const ox = b.ox ?? 0;
  const oy = b.oy ?? 0;
  const turn = (b.rotation ?? 0) + (b.turned ? MARKER_TURN_DEG : 0);
  const g = markGlyphScale(view.zoom);

  const shape = (
    <svg width="16" height="14" viewBox="0 0 16 14" aria-hidden style={{ overflow: "visible" }}>
      <path
        d="M1.7 2h12.6L8 12z"
        fill={on ? MARKER_COLOR : b.cardColor ?? ink}
        stroke="#ffffff"
        strokeWidth="0.7"
        vectorEffect="non-scaling-stroke"
        strokeLinejoin="round"
        paintOrder="stroke"
      />
    </svg>
  );
  const box: React.CSSProperties = { left: ox - 22, top: oy - 22, width: 44, height: 44, transformOrigin: "50% 50%", ["--g" as string]: g };

  return (
    <div
      className="pointer-events-none absolute"
      style={{ left: px, top: py, width: 0, height: 0, zIndex: z, transformOrigin: "0 0", transform: `scale(${b.s ?? 1})` }}
    >
      <div
        className="mark-orbit pointer-events-none absolute"
        style={{
          left: 0,
          top: 0,
          width: 0,
          height: 0,
          transformOrigin: "0 0",
          transform: `rotate(${turn}deg)`,
          transitionDuration: `${MARKER_TURN_MS}ms`,
        }}
      >
        {b.group ? (
          // the deck's "there are marked cards inside" triangle: only shown, it is not pressed
          <div aria-hidden className="mark-glyph absolute flex items-center justify-center" style={box}>
            {shape}
          </div>
        ) : (
          <button
            type="button"
            data-ui
            aria-label={on ? t("Remove the mark") : t("Mark")}
            title={on ? t("Remove the mark") : t("Mark")}
            aria-pressed={on}
            onClick={(e) => { e.stopPropagation(); onPress(b); }}
            onMouseDown={(e) => e.preventDefault()}
            className={`mark-glyph mark-btn pointer-events-auto absolute flex items-center justify-center ${on ? "on" : ""}`}
            style={{ ...box, padding: 0, border: 0, background: "transparent", color: on ? MARKER_COLOR : ink }}
          >
            {shape}
          </button>
        )}
      </div>
    </div>
  );
}

/** Every triangle on the board. The one that is merely OFFERED belongs to whichever card is selected right now; a red one stays on the page. */
export default function MarkTriangles({ spots, ink, view, z, onPress }: Props) {
  return (
    <>
      {spots.map((b) => (
        <Tri key={`mark-${b.id}`} b={b} ink={ink} view={view} z={z} onPress={onPress} />
      ))}
    </>
  );
}
