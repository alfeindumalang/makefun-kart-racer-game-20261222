// Deterministic helpers: a seeded RNG (mulberry32) so item rolls, AI quirks
// and scenery are identical on every run with the same seed, plus the small
// math utilities every other module shares.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;

/** Wrap an angle to [-PI, PI]. */
export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** Move `v` toward `target` by at most `step`. */
export function approach(v, target, step) {
  if (v < target) return Math.min(target, v + step);
  return Math.max(target, v - step);
}

/** Seconds -> "1:23.45" (or "23.45" under a minute). */
export function fmtTime(sec) {
  if (!Number.isFinite(sec) || sec == null) return "--:--.--";
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  const ss = s.toFixed(2).padStart(5, "0");
  return m > 0 ? `${m}:${ss}` : ss;
}

/** Ordinal label for a finishing position, Indonesian style. */
export function posLabel(n) {
  return `P${n}`;
}
