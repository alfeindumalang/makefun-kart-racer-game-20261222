// The circuit: a closed Catmull-Rom spline through hand-placed control
// points, sampled into a centerline with tangents, normals and arc length.
// Progress along the spline (not raw position) decides laps and standings,
// which makes cutting across the infield useless: a kart's progress only
// advances through samples near where it already was.

export const WORLD_W = 2400;
export const WORLD_H = 1600;
export const TRACK_HALF = 84; // half the asphalt width, px
export const GRASS_HALF = 168; // hedge line: karts cannot pass this offset

// Senja circuit layout: the start/finish line sits on the southern straight
// along the rice terraces (s = 0 at the first control point, grid behind it
// to the west), then a fast sweep up the east side, a lantern hairpin in the
// north-west hills, and a flowing S back down to the line.
const CONTROL = [
  [900, 1325], [1380, 1275], [1830, 1115], [1985, 815],
  [1830, 515], [1475, 615], [1175, 425], [815, 295],
  [465, 375], [295, 675], [425, 975], [430, 1265],
];

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export class Track {
  constructor() {
    const per = 80; // samples per control segment
    const pts = [];
    const n = CONTROL.length;
    for (let i = 0; i < n; i++) {
      const p0 = CONTROL[(i - 1 + n) % n];
      const p1 = CONTROL[i];
      const p2 = CONTROL[(i + 1) % n];
      const p3 = CONTROL[(i + 2) % n];
      for (let j = 0; j < per; j++) pts.push(catmull(p0, p1, p2, p3, j / per));
    }
    this.samples = [];
    let length = 0;
    for (let i = 0; i < pts.length; i++) {
      const [x, y] = pts[i];
      const [nx, ny] = pts[(i + 1) % pts.length];
      const [px, py] = pts[(i - 1 + pts.length) % pts.length];
      if (i > 0) length += Math.hypot(x - pts[i - 1][0], y - pts[i - 1][1]);
      let tx = nx - px;
      let ty = ny - py;
      const m = Math.hypot(tx, ty) || 1;
      tx /= m; ty /= m;
      this.samples.push({ x, y, tx, ty, nx: -ty, ny: tx, s: length });
    }
    const last = this.samples[this.samples.length - 1];
    const first = this.samples[0];
    this.length = length + Math.hypot(first.x - last.x, first.y - last.y);
  }

  /** Sample nearest to arc position s (wraps around the lap). */
  sampleAt(s) {
    const L = this.length;
    const wrapped = ((s % L) + L) % L;
    // Binary search over cumulative arc length.
    let lo = 0;
    let hi = this.samples.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.samples[mid].s <= wrapped) lo = mid;
      else hi = mid - 1;
    }
    return { sample: this.samples[lo], index: lo };
  }

  /** World position at arc position s, shifted `lateral` px from center. */
  pointAt(s, lateral = 0) {
    const { sample, index } = this.sampleAt(s);
    return {
      x: sample.x + sample.nx * lateral,
      y: sample.y + sample.ny * lateral,
      angle: Math.atan2(sample.ty, sample.tx),
      index,
      sample,
    };
  }

  /**
   * Nearest centerline sample to (x, y), searching only a window around the
   * kart's previous index. The window is what stops progress teleporting
   * when the track folds near itself or a kart cuts the infield.
   */
  nearest(x, y, hintIndex) {
    const n = this.samples.length;
    const window = 90;
    let best = hintIndex;
    let bestD = Infinity;
    for (let k = -window; k <= window; k++) {
      const i = (((hintIndex + k) % n) + n) % n;
      const sm = this.samples[i];
      const d = (sm.x - x) * (sm.x - x) + (sm.y - y) * (sm.y - y);
      if (d < bestD) { bestD = d; best = i; }
    }
    const sm = this.samples[best];
    const lateral = (x - sm.x) * sm.nx + (y - sm.y) * sm.ny;
    return { index: best, sample: sm, dist: Math.sqrt(bestD), lateral };
  }

  /** Signed arc-length delta from a to b, wrapped to half a lap. */
  deltaS(a, b) {
    const L = this.length;
    let d = (b - a) % L;
    if (d > L / 2) d -= L;
    if (d < -L / 2) d += L;
    return d;
  }

  /** How sharply the road bends over the next `ahead` px from s (radians). */
  bendAhead(s, ahead) {
    const a = this.sampleAt(s).sample;
    const b = this.sampleAt(s + ahead).sample;
    const angA = Math.atan2(a.ty, a.tx);
    const angB = Math.atan2(b.ty, b.tx);
    let d = angB - angA;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return Math.abs(d);
  }
}
