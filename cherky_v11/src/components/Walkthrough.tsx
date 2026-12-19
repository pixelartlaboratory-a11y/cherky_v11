import { useEffect, useRef, useState, type ReactNode } from "react";
import { dirOf, t, useLang } from "../lib/i18n";

/**
 * The walkthrough: a short, animated tour of the controls. Every step is a little looping scene (a drawing that plays itself) with a
 * title and one line under it.
 * The scenes are SVG with SMIL animation, so they need no scripts, and they are still pictures when the system asks for less motion.
 */


const INK = "#474440";
const CARD = "#D8D5CC";
const RED = "#E34234";
const SOFT = "rgba(71,68,64,0.4)";

/* ---------------------------------------------------------------------------------------------------------------------------
 * a tiny way to write timelines: a list of [time (0…1 of the loop), value]; the value glides from one key to the next
 * ------------------------------------------------------------------------------------------------------------------------- */

type K = [number, number | string][];

/** a timeline always starts at 0 and ends at 1 */
function norm(k: K): K {
  const a = k.slice();
  if (a[0][0] > 0) a.unshift([0, a[0][1]]);
  if (a[a.length - 1][0] < 1) a.push([1, a[a.length - 1][1]]);
  return a;
}

function An({ a, k, d, ease = true }: { a: string; k: K; d: number; ease?: boolean }) {
  const n = norm(k);
  return (
    <animate
      attributeName={a}
      values={n.map((p) => p[1]).join(";")}
      keyTimes={n.map((p) => p[0]).join(";")}
      dur={`${d}s`}
      repeatCount="indefinite"
      calcMode={ease ? "spline" : "linear"}
      keySplines={ease ? Array(n.length - 1).fill(".4 0 .2 1").join(";") : undefined}
    />
  );
}

function Tr({ type, k, d, ease = true }: { type: "translate" | "scale" | "rotate"; k: K; d: number; ease?: boolean }) {
  const n = norm(k);
  return (
    <animateTransform
      attributeName="transform"
      type={type}
      values={n.map((p) => p[1]).join(";")}
      keyTimes={n.map((p) => p[0]).join(";")}
      dur={`${d}s`}
      repeatCount="indefinite"
      calcMode={ease ? "spline" : "linear"}
      keySplines={ease ? Array(n.length - 1).fill(".4 0 .2 1").join(";") : undefined}
    />
  );
}

const Fade = ({ k, d, children }: { k: K; d: number; children: ReactNode }) => (
  <g opacity={norm(k)[0][1]}>
    <An a="opacity" k={k} d={d} ease={false} />
    {children}
  </g>
);

const Move = ({ k, d, children }: { k: K; d: number; children: ReactNode }) => (
  <g>
    <Tr type="translate" k={k} d={d} />
    {children}
  </g>
);

/** every scene fades in at the start of its loop and out at the end */
const Scene = ({ d, children }: { d: number; children: ReactNode }) => (
  <Fade d={d} k={[[0, 0], [0.025, 1], [0.94, 1], [1, 0]]}>{children}</Fade>
);

/* ---------------------------------------------------------------------------------------------------------------------------
 * the pieces the scenes are made of
 * ------------------------------------------------------------------------------------------------------------------------- */

const Card = ({ x, y, w = 84, h = 54, text = true }: { x: number; y: number; w?: number; h?: number; text?: boolean }) => (
  <g transform={`translate(${x} ${y})`}>
    <rect y="2.5" width={w} height={h} rx="10" fill="rgba(71,68,64,0.16)" />
    <rect width={w} height={h} rx="10" fill={CARD} />
    {text && (
      <>
        <rect x="10" y="14" width={w * 0.55} height="4" rx="2" fill={SOFT} />
        <rect x="10" y="24" width={w * 0.4} height="4" rx="2" fill={SOFT} />
        {h > 56 && <rect x="10" y="34" width={w * 0.48} height="4" rx="2" fill={SOFT} />}
      </>
    )}
  </g>
);

/** a finger (or the mouse) on the screen */
function Touch({ d, show, path, press }: { d: number; show: K; path: K; press: K }) {
  return (
    <Fade d={d} k={show}>
      <Move d={d} k={path}>
        <g>
          <Tr type="scale" d={d} k={press} />
          <circle r="11" fill="rgba(71,68,64,0.13)" stroke={INK} strokeWidth="1.6" />
        </g>
      </Move>
    </Fade>
  );
}

/** the ring that opens when something is tapped */
/** the ring that grows while a press is held */
const Check = ({ x, y, t, d }: { x: number; y: number; t: number; d: number }) => (
  <g transform={`translate(${x} ${y})`}>
    <g opacity="0">
      <An a="opacity" d={d} ease={false} k={[[0, 0], [t, 0], [t + 0.01, 1]]} />
      <Tr type="scale" d={d} k={[[0, 0], [t, 0], [t + 0.04, 1.25], [t + 0.08, 1]]} />
      <circle r="8" fill={INK} />
      <path d="M-3.5 0.3l2.5 2.5 4.5-5" stroke="#fff" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  </g>
);

const Outline = ({ x, y, w, h, t, d, off }: { x: number; y: number; w: number; h: number; t: number; d: number; off?: number }) => (
  <rect x={x - 4} y={y - 4} width={w + 8} height={h + 8} rx="14" fill="none" stroke={INK} strokeWidth="2.5" opacity="0">
    <An a="opacity" d={d} ease={false} k={off ? [[0, 0], [t, 0], [t + 0.04, 1], [off, 1], [off + 0.05, 0]] : [[0, 0], [t, 0], [t + 0.04, 1]]} />
  </rect>
);

/* ---------------------------------------------------------------------------------------------------------------------------
 * touch & mouse
 * ------------------------------------------------------------------------------------------------------------------------- */

/** double-tap on empty canvas: a card appears */
function PNew() {
  const D = 4.6;
  const cx = 150;
  const cy = 86;
  return (
    <Scene d={D}>
      <Touch d={D} show={[[0.05, 0], [0.1, 1], [0.44, 1], [0.54, 0]]} path={[[0, `${cx} ${cy}`]]} press={[[0, 1], [0.14, 1], [0.17, 0.76], [0.21, 1], [0.3, 1], [0.33, 0.76], [0.37, 1]]} />
      <g transform={`translate(${cx} ${cy})`}>
        <g opacity="0">
          <An a="opacity" d={D} ease={false} k={[[0, 0], [0.4, 0], [0.46, 1]]} />
          <Tr type="scale" d={D} k={[[0, 0.4], [0.4, 0.4], [0.52, 1]]} />
          <Card x={-42} y={-27} />
        </g>
      </g>
    </Scene>
  );
}

/** Select a card, then double-tap it to type on mobile. */
function PSelect() {
  const D = 6;
  const X = 102;
  const Y = 46;
  const W = 96;
  const H = 62;
  const cx = X + W / 2;
  return (
    <Scene d={D}>
      <Card x={X} y={Y} w={W} h={H} text={false} />
      <Fade d={D} k={[[0, 0.35], [0.58, 0.35], [0.62, 0]]}>
        <rect x={X + 12} y={Y + 20} width="44" height="4" rx="2" fill={INK} />
      </Fade>
      <rect x={X + 12} y={Y + 20} height="4" rx="2" fill={INK} fillOpacity="0.5" width="0">
        <An a="width" d={D} k={[[0, 0], [0.6, 0], [0.76, 58]]} />
      </rect>
      <rect x={X + 12} y={Y + 33} height="4" rx="2" fill={INK} fillOpacity="0.5" width="0">
        <An a="width" d={D} k={[[0, 0], [0.76, 0], [0.88, 40]]} />
      </rect>
      {/* the cursor */}
      <Fade d={D} k={[[0, 0], [0.56, 0], [0.58, 1], [0.93, 1], [0.96, 0]]}>
        <g>
          <animate attributeName="opacity" values="1;0" calcMode="discrete" dur="0.9s" repeatCount="indefinite" />
          <rect width="2" height="11" rx="1" fill={INK}>
            <An a="x" d={D} k={[[0, X + 12], [0.6, X + 12], [0.76, X + 72], [0.77, X + 12], [0.88, X + 54]]} />
            <An a="y" d={D} k={[[0, Y + 17], [0.76, Y + 17], [0.77, Y + 30]]} ease={false} />
          </rect>
        </g>
      </Fade>
      <Outline x={X} y={Y} w={W} h={H} t={0.27} d={D} />
      <Touch
        d={D}
        show={[[0, 0], [0.04, 1], [0.62, 1], [0.68, 0]]}
        path={[[0, "236 142"], [0.05, "236 142"], [0.22, `${cx} 72`], [0.36, `${cx} 72`], [0.5, "128 86"]]}
        press={[[0, 1], [0.23, 1], [0.26, 0.76], [0.3, 1], [0.51, 1], [0.53, 0.76], [0.55, 1], [0.58, 0.76], [0.6, 1]]}
      />
    </Scene>
  );
}

/** select a card, then tap more: they are picked and a bar appears */
function PPick() {
  const D = 6.4;
  return (
    <Scene d={D}>
      <Card x={34} y={34} />
      <Card x={182} y={34} />
      {/* a hold on the first card picks it … */}
      <Outline x={34} y={34} w={84} h={54} t={0.38} d={D} />
      <Check x={34} y={34} t={0.38} d={D} />
      {/* … and a tap on the second one adds it */}
      <Outline x={182} y={34} w={84} h={54} t={0.66} d={D} />
      <Check x={182} y={34} t={0.66} d={D} />
      <Touch
        d={D}
        show={[[0, 0], [0.05, 1], [0.72, 1], [0.78, 0]]}
        path={[[0, "76 62"], [0.44, "76 62"], [0.58, "224 62"]]}
        press={[[0, 1], [0.1, 1], [0.14, 0.76], [0.37, 0.76], [0.41, 1], [0.62, 1], [0.65, 0.76], [0.7, 1]]}
      />
    </Scene>
  );
}

/** hold empty canvas, then drag a frame round two cards: the frame clears both of them by the same room on every side */
function PFrame() {
  const D = 6.4;
  const cw = 84;
  const ch = 52;
  // the room between the frame and the cards — the same at the left, the right, the top and the bottom (the selection outlines take 4 of it)
  const P = 22;
  // the two cards are close together, and the whole picture sits in the middle of the scene
  const ax = 56;
  const ay = 39;
  const bx = ax + 104;
  const by = ay + 40;
  const fx = ax - P;
  const fy = ay - P;
  const fw = bx + cw + P - fx;
  const fh = by + ch + P - fy;
  return (
    <Scene d={D}>
      <Card x={ax} y={ay} w={cw} h={ch} />
      <Card x={bx} y={by} w={cw} h={ch} />
      <Outline x={ax} y={ay} w={cw} h={ch} t={0.46} d={D} />
      <Outline x={bx} y={by} w={cw} h={ch} t={0.6} d={D} />
      <Check x={ax} y={ay} t={0.46} d={D} />
      <Check x={bx} y={by} t={0.6} d={D} />
      <Fade d={D} k={[[0, 0], [0.31, 0], [0.33, 1], [0.64, 1], [0.7, 0]]}>
        <rect x={fx} y={fy} rx="6" fill="rgba(71,68,64,0.06)" stroke={INK} strokeWidth="1.6" strokeDasharray="5 4" width="0" height="0">
          <An a="width" d={D} k={[[0, 0], [0.32, 0], [0.62, fw]]} />
          <An a="height" d={D} k={[[0, 0], [0.32, 0], [0.62, fh]]} />
        </rect>
      </Fade>
      <Touch
        d={D}
        show={[[0, 0], [0.05, 1], [0.66, 1], [0.72, 0]]}
        path={[[0, `${fx} ${fy}`], [0.32, `${fx} ${fy}`], [0.62, `${fx + fw} ${fy + fh}`]]}
        press={[[0, 1], [0.09, 1], [0.12, 0.76], [0.64, 0.76], [0.68, 1]]}
      />
    </Scene>
  );
}

/** group: hold a card, drag it onto another card and let go — they become one deck (the dragged card in front, the other behind it) */
function PGroup() {
  const D = 7;
  const cw = 84;
  const ch = 54;
  const cy = 58;
  const dragX = 40; // the card that is dragged …
  const dropX = 176; // … and the card it is dropped on
  const dcx = dragX + cw / 2;
  const dcy = cy + ch / 2;
  const fy = dcy + 6; // the finger holds the card a little below its middle
  const behind = ch * 0.1; // in a deck only the bottom tenth of the card behind shows
  const shift = dropX - dragX;
  return (
    <Scene d={D}>
      {/* the card that is dropped on: it ends up behind, with only its bottom edge showing */}
      <Move d={D} k={[[0, "0 0"], [0.5, "0 0"], [0.57, `0 ${behind}`]]}>
        <Fade d={D} k={[[0, 1], [0.5, 1], [0.57, 0.55]]}>
          <Card x={dropX} y={cy} w={cw} h={ch} />
        </Fade>
      </Move>
      {/* the card that is held, lifted a little, dragged over the other one and dropped on it */}
      <Move d={D} k={[[0, "0 0"], [0.32, "0 0"], [0.48, `${shift} 0`]]}>
        <g transform={`translate(${dcx} ${dcy})`}>
          <g>
            <Tr type="scale" d={D} k={[[0, 1], [0.28, 1], [0.33, 1.07], [0.5, 1.07], [0.56, 1]]} />
            <g transform={`translate(${-dcx} ${-dcy})`}>
              <Card x={dragX} y={cy} w={cw} h={ch} />
            </g>
          </g>
        </g>
      </Move>
      {/* the count of the deck */}
      <Fade d={D} k={[[0, 0], [0.54, 0], [0.6, 1]]}>
        <g transform={`translate(${dropX + cw - 1.5} ${cy + 17})`}>
          <g>
            <Tr type="scale" d={D} k={[[0, 0.3], [0.54, 0.3], [0.62, 1.15], [0.66, 1]]} />
            <circle r="6" fill={INK} stroke="#fff" strokeWidth="1.4" />
            <text y="2.5" fontSize="7.5" fontWeight="700" textAnchor="middle" fill={CARD} fontFamily="inherit">
              {t("{n}", { n: 2 })}
            </text>
          </g>
        </g>
      </Fade>
      {/* the ring that closes while the card is held */}
      <circle cx={dcx} cy={fy} r="17" fill="none" stroke={INK} strokeWidth="2.5" pathLength="100" strokeDasharray="100" strokeDashoffset="100" strokeLinecap="round" opacity="0" transform={`rotate(-90 ${dcx} ${fy})`}>
        <An a="stroke-dashoffset" d={D} ease={false} k={[[0, 100], [0.16, 100], [0.28, 0]]} />
        <An a="opacity" d={D} ease={false} k={[[0, 0], [0.155, 0], [0.16, 1], [0.3, 1], [0.32, 0]]} />
      </circle>
      <Touch
        d={D}
        show={[[0, 0], [0.04, 1], [0.6, 1], [0.66, 0]]}
        path={[[0, "120 134"], [0.05, "120 134"], [0.12, `${dcx} ${fy}`], [0.32, `${dcx} ${fy}`], [0.48, `${dcx + shift} ${fy}`]]}
        press={[[0, 1], [0.13, 1], [0.16, 0.76], [0.5, 0.76], [0.54, 1]]}
      />
    </Scene>
  );
}

/** a round button of the bar that hangs under a selected card (its icon is drawn in a 24 × 24 box) */
const BarBtn = ({ x, y, children }: { x: number; y: number; children: ReactNode }) => (
  <g transform={`translate(${x} ${y})`}>
    <circle r="11" fill={CARD} stroke={INK} strokeWidth="1.2" />
    <g transform="translate(-6.2 -6.2) scale(0.52)" fill="none" stroke={INK} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </g>
  </g>
);

/** pinch: the board zooms. Then the text size: the A button under a card opens a slider, and sliding it makes the text bigger or smaller */
function PZoom() {
  const D = 9;
  // the card of the second half, the bar of round buttons under it, and the slider under the bar
  const X = 92;
  const Y = 12;
  const W = 116;
  const H = 74;
  const by = Y + H + 8 + 11;
  const sy = by + 11 + 6;
  const sm = sy + 8.5; // the middle line of the slider
  const tl = X + 14;
  const tw = W - 28;
  const h0 = tl + tw * 0.15; // the handle: small text …
  const h1 = tl + tw * 0.92; // … big text …
  const h2 = tl + tw * 0.58; // … and where it is let go
  return (
    <Scene d={D}>
      {/* the board zooms */}
      <Fade d={D} k={[[0, 1], [0.36, 1], [0.41, 0]]}>
        <g transform="translate(150 85)">
          <g>
            <Tr type="scale" d={D} k={[[0, 1], [0.12, 1], [0.29, 1.4]]} />
            <Card x={-92} y={-34} w={76} h={46} />
            <Card x={12} y={-8} w={76} h={46} />
          </g>
        </g>
        <Touch d={D} show={[[0, 0], [0.04, 1], [0.32, 1], [0.37, 0]]} path={[[0, "122 85"], [0.12, "122 85"], [0.29, "78 85"]]} press={[[0, 1], [0.07, 1], [0.1, 0.8], [0.31, 0.8], [0.35, 1]]} />
        <Touch d={D} show={[[0, 0], [0.04, 1], [0.32, 1], [0.37, 0]]} path={[[0, "178 85"], [0.12, "178 85"], [0.29, "222 85"]]} press={[[0, 1], [0.07, 1], [0.1, 0.8], [0.31, 0.8], [0.35, 1]]} />
      </Fade>
      {/* the text size */}
      <Fade d={D} k={[[0, 0], [0.41, 0], [0.46, 1]]}>
        <Card x={X} y={Y} w={W} h={H} text={false} />
        <Outline x={X} y={Y} w={W} h={H} t={0} d={D} />
        <text x={X + W / 2} y={Y + H / 2} textAnchor="middle" dominantBaseline="central" fontWeight="600" fill={INK} fontFamily="inherit" fontSize="18">
          {t("Aa")}
          <An a="font-size" d={D} k={[[0, 18], [0.7, 18], [0.8, 38], [0.82, 38], [0.86, 30]]} />
        </text>
        {/* the bar under the card: bin · colour · text size · duplicate · copy — while the slider is slid, only the A stays */}
        <Fade d={D} k={[[0, 1], [0.7, 1], [0.72, 0], [0.88, 0], [0.91, 1]]}>
          <BarBtn x={108} y={by}>
            <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 10v6M14 10v6" />
          </BarBtn>
          <BarBtn x={136} y={by}>
            <path d="M12 3.2c3.5 4.3 5.8 7.4 5.8 10.4a5.8 5.8 0 0 1-11.6 0c0-3 2.3-6.1 5.8-10.4z" />
          </BarBtn>
          <BarBtn x={192} y={by}>
            <rect x="4" y="4" width="16" height="16" rx="4" />
            <path d="M12 8.5v7M8.5 12h7" />
          </BarBtn>
        </Fade>
        <BarBtn x={164} y={by}>
          <path d="M5 19.5L12 4.5l7 15M8.5 14.2h7" />
        </BarBtn>
        <circle cx="164" cy={by} r="11" fill="none" stroke={INK} strokeWidth="2.4" opacity="0">
          <An a="opacity" d={D} ease={false} k={[[0, 0], [0.56, 0], [0.57, 1]]} />
        </circle>
        {/* the slider that opens under the bar: a small A, a big A and a handle between them */}
        <Fade d={D} k={[[0, 0], [0.56, 0], [0.6, 1]]}>
          <rect x={X} y={sy} width={W} height="17" rx="8.5" fill="#fff" stroke={INK} strokeWidth="1.1" />
          <text x={X + 6} y={sm} dominantBaseline="central" fontSize="5.5" fontWeight="600" fill={INK} fillOpacity="0.75" fontFamily="inherit">
            A
          </text>
          <text x={X + W - 5} y={sm} dominantBaseline="central" textAnchor="end" fontSize="9" fontWeight="600" fill={INK} fillOpacity="0.75" fontFamily="inherit">
            A
          </text>
          <rect x={tl} y={sm - 0.5} width={tw} height="1" rx="0.5" fill={INK} opacity="0.25" />
          <rect x={tl} y={sm - 0.5} width={h0 - tl} height="1" rx="0.5" fill={INK} opacity="0.8">
            <An a="width" d={D} k={[[0, h0 - tl], [0.7, h0 - tl], [0.8, h1 - tl], [0.82, h1 - tl], [0.86, h2 - tl]]} />
          </rect>
          <circle cx={h0} cy={sm} r="4.5" fill={INK} stroke="#fff" strokeWidth="1.4">
            <An a="cx" d={D} k={[[0, h0], [0.7, h0], [0.8, h1], [0.82, h1], [0.86, h2]]} />
          </circle>
        </Fade>
        <Touch
          d={D}
          show={[[0, 0], [0.47, 0], [0.49, 1], [0.91, 1], [0.94, 0]]}
          path={[[0, "238 150"], [0.48, "238 150"], [0.55, `164 ${by}`], [0.6, `164 ${by}`], [0.68, `${h0} ${sm}`], [0.7, `${h0} ${sm}`], [0.8, `${h1} ${sm}`], [0.82, `${h1} ${sm}`], [0.86, `${h2} ${sm}`]]}
          press={[[0, 1], [0.55, 1], [0.57, 0.76], [0.6, 1], [0.69, 1], [0.71, 0.76], [0.88, 0.76], [0.9, 1]]}
        />
      </Fade>
    </Scene>
  );
}

/** mark: select a card, tap the little triangle above its top right corner — it turns round the corner and goes red, and stays */
function PMark() {
  const D = 7;
  const X = 96;
  const Y = 56;
  const W = 108;
  const H = 64;
  const R = 10; // a card's corner radius in these scenes
  // the triangle hangs above the CENTRE of the corner's rounded part and turns about it
  const px = X + W - R;
  const py = Y + R;
  const up = R + 7 + 2.5;
  return (
    <Scene d={D}>
      <Card x={X} y={Y} w={W} h={H} />
      <Outline x={X} y={Y} w={W} h={H} t={0.25} d={D} off={0.76} />
      {/* offered (in the colour of the card) once the card is selected; red once it has been tapped */}
      <Fade d={D} k={[[0, 0], [0.26, 0], [0.31, 1]]}>
        <g transform={`translate(${px} ${py})`}>
          <g>
            <Tr type="rotate" d={D} k={[[0, 0], [0.47, 0], [0.6, 45]]} />
            <path transform={`translate(0 ${-up})`} d="M-4.7 -3.75h9.4L0 3.75z" fill={CARD} stroke="#fff" strokeWidth="0.8" strokeLinejoin="round" paintOrder="stroke">
              <An a="fill" d={D} ease={false} k={[[0, CARD], [0.47, CARD], [0.52, RED]]} />
            </path>
          </g>
        </g>
      </Fade>
      <Touch
        d={D}
        show={[[0, 0], [0.05, 1], [0.84, 1], [0.9, 0]]}
        path={[[0, "250 140"], [0.06, "250 140"], [0.2, `${X + W / 2} ${Y + H / 2 + 6}`], [0.3, `${X + W / 2} ${Y + H / 2 + 6}`], [0.42, `${px} ${py - up}`], [0.56, `${px} ${py - up}`], [0.7, "56 136"]]}
        press={[[0, 1], [0.21, 1], [0.24, 0.76], [0.28, 1], [0.44, 1], [0.47, 0.76], [0.51, 1], [0.72, 1], [0.74, 0.76], [0.78, 1]]}
      />
    </Scene>
  );
}

interface Step {
  title: string;
  text: string;
  dur: number;
  scene: () => ReactNode;
}

const POINTER: Step[] = [
  { title: "New card", text: "Double-tap (or double-click) empty canvas.", dur: 4.6, scene: PNew },
  { title: "Select and type", text: "Tap a card to select it. On mobile, double-tap a single card to type.", dur: 6, scene: PSelect },
  { title: "Pick several", text: "Hold a card until it buzzes and let go, then tap more cards to pick them.", dur: 6.4, scene: PPick },
  { title: "Frame select", text: "Hold empty canvas, then drag around the cards.", dur: 6.4, scene: PFrame },
  { title: "Group", text: "Hold a card, drag it onto another card and let go: they become one deck. Expand it to see every card.", dur: 7, scene: PGroup },
  { title: "Zoom and text size", text: "Pinch to zoom, or use the buttons at the bottom right. Tap A under a card and slide to set its text size.", dur: 9, scene: PZoom },
  { title: "Mark a card", text: "Tap the triangle above a selected card's corner: it turns red and stays. Tap it again to remove it.", dur: 7, scene: PMark },
];

/* ---------------------------------------------------------------------------------------------------------------------------
 * the window
 * ------------------------------------------------------------------------------------------------------------------------- */

interface Props {
  onClose: () => void;
}

export default function Walkthrough({ onClose }: Props) {
  const lang = useLang();
  const steps = POINTER;
  const [i, setI] = useState(0);
  const svgRef = useRef<SVGSVGElement>(null);
  const step = steps[i];
  const last = i === steps.length - 1;
  const Draw = step.scene;

  const next = () => (last ? onClose() : setI((n) => n + 1));
  const back = () => setI((n) => Math.max(0, n - 1));

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setI((n) => Math.min(steps.length - 1, n + 1));
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setI((n) => Math.max(0, n - 1));
      }
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [onClose, steps.length]);

  // with "reduce motion" the scenes stand still, at a moment where most of what happens can be seen
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    svg.pauseAnimations();
    svg.setCurrentTime(step.dur * 0.62);
  }, [i, step.dur]);

  return (
    <div data-ui dir={dirOf(lang)} role="dialog" aria-label={t("Walkthrough")} className="menu-backdrop fixed inset-0 z-[72] flex items-center justify-center bg-white/75 p-4 backdrop-blur-md" onClick={onClose}>
      <div
        className="menu-panel rise flex w-full max-w-[380px] flex-col overflow-hidden pb-5"
        style={{ borderRadius: 30, background: "#d8d5cc", boxShadow: "0 2px 4px rgba(71,68,64,0.18), 0 40px 80px -30px rgba(71,68,64,0.55)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 pb-3 pt-5">
          <div className="text-[12px] font-semibold tracking-[0.1em] text-clay" dir={lang === "fa" ? "rtl" : "ltr"}>
            {t("{a} / {b}", { a: i + 1, b: steps.length })}
          </div>
          <button className="flex h-8 w-8 items-center justify-center rounded-full text-[20px] leading-none text-umber hover:bg-white/50" onClick={onClose} aria-label={t("Close walkthrough")}>
            ×
          </button>
        </div>

        <div className="mx-5 overflow-hidden rounded-[20px]" style={{ background: "#fbfaf7" }}>
          <svg key={`pointer${i}`} ref={svgRef} viewBox="0 0 300 170" className="block w-full" style={{ direction: "ltr" }} data-dur={step.dur} role="img" aria-label={`${t(step.title)}: ${t(step.text)}`}>
            <Draw />
          </svg>
        </div>

        <div className="px-6 pt-4">
          <div className="text-[17px] font-semibold tracking-tight text-ink">{t(step.title)}</div>
          <div className="mt-1 min-h-[36px] text-[13px] leading-snug text-umber">{t(step.text)}</div>
        </div>

        <div className="mt-2 flex items-center justify-between px-6">
          <div className="flex items-center gap-1.5" dir={lang === "fa" ? "rtl" : "ltr"} aria-hidden>
            {steps.map((_, n) => (
              <span key={n} className="h-1.5 rounded-full transition-all" style={{ width: n === i ? 18 : 6, background: n === i ? INK : "rgba(71,68,64,0.25)" }} />
            ))}
          </div>
          <div className="flex items-center gap-2">
            <button onClick={i === 0 ? onClose : back} className="h-9 rounded-full px-4 text-[12.5px] font-medium text-umber hover:bg-white/50">
              {i === 0 ? t("Skip") : t("Back")}
            </button>
            <button onClick={next} className="h-9 rounded-full bg-umber px-5 text-[12.5px] font-semibold text-card hover:bg-ink">
              {last ? t("Done") : t("Next")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
