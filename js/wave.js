// The Rolify wave: the one curve behind the logo, the hero, the volume tiles
// and the mix cover. Same points as utils/wave-path.ts in the app; keep in sync.
// Pure, so it can be tested in Node.
//
// [a, b]: distance from the edge's x, and height, in a 100-unit tall box. The
// first and last points continue past the box so a drifting wave shows no end.
const POINTS = [
  [-20.8, -8], [0, 0], [26, 10], [26, 38], [4, 50], [-10, 58],
  [-10, 66], [0, 76], [8, 84], [13, 92], [15, 100], [17, 108],
];

/** How far the curve reaches either side of its edge, in units. */
export const REACH_RIGHT = 26;
export const REACH_LEFT = 10;

const round = (n) => Math.round(n * 10) / 10;

/** The edge alone, from top to bottom of a box `height` tall. */
export function waveLine(height, x, strength = 1) {
  const s = height / 100;
  const p = POINTS.map(([a, b]) => `${round(x + a * s * strength)} ${round(b * s)}`);
  return `M${p[0]}L${p[1]}C${p[2]} ${p[3]} ${p[4]}C${p[5]} ${p[6]} ${p[7]}C${p[8]} ${p[9]} ${p[10]}L${p[11]}`;
}

/** Everything left of the edge. `far` is how far left the fill reaches. */
export function waveLeft(height, x, strength = 1, far = height * 2) {
  const left = round(Math.min(0, x) - far);
  return `${waveLine(height, x, strength)}L${left} ${round(height * 1.08)}L${left} ${round(-height * 0.08)}Z`;
}

/** Edge for a level of 0..1: 0 is truly empty and 1 truly full. */
export function levelToEdge(level, width, height, strength = 1) {
  const unit = (height / 100) * strength;
  const empty = -REACH_RIGHT * unit;
  const full = width + REACH_LEFT * unit;
  return empty + (full - empty) * level;
}

/** Right edges of the bands of a mix cover, in % of its width, by number of sounds. */
const BAND_EDGES = { 1: [], 2: [52], 3: [36, 62], 4: [26, 48, 70] };
const HIDDEN = -60;
const FULL = 160;

/**
 * Right edge, in %, of every sound's band. A silent sound collapses onto the
 * band before it, so edges can be animated as sounds come and go.
 */
export function mixEdges(playing) {
  const total = playing.filter(Boolean).length;
  const inner = BAND_EDGES[total] ?? [];
  let seen = 0;
  let previous = HIDDEN;
  return playing.map((on) => {
    if (on) {
      seen += 1;
      previous = seen === total ? FULL : inner[seen - 1];
    }
    return previous;
  });
}
