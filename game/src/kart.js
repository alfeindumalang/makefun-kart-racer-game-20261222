// Racers and kart physics: an arcade model where velocity is split into
// forward/lateral parts relative to the kart's heading. Lateral velocity
// bleeds off through grip (less grip while steering hard at speed = drift),
// grass caps the top speed, and boost/star raise it again.
import { approach, clamp } from "./rng.js";

// Original field of eight: the player plus seven rivals with their own
// colours and skill. Skill scales top speed and cornering commitment.
export const RACER_DEFS = [
  { name: "Senja", color: "#ff7a3c", accent: "#ffe66d", skill: 1.0, isPlayer: true },
  { name: "Bara", color: "#e63946", accent: "#ffd6dd", skill: 0.985 },
  { name: "Laras", color: "#2a9d8f", accent: "#c8f4ec", skill: 0.975 },
  { name: "Dimas", color: "#4361ee", accent: "#cdd8ff", skill: 0.965 },
  { name: "Sinta", color: "#f15bb5", accent: "#ffe0f2", skill: 0.96 },
  { name: "Raka", color: "#7209b7", accent: "#e3c8ff", skill: 0.955 },
  { name: "Nadia", color: "#06d6a0", accent: "#d2fff0", skill: 0.95 },
  { name: "Gilang", color: "#ffb703", accent: "#5a3a00", skill: 0.945 },
];

export function makeRacers(rng) {
  return RACER_DEFS.map((def, i) => ({
    ...def,
    grid: i,
    x: 0, y: 0, angle: 0, vx: 0, vy: 0,
    prog: 0, lastIndex: 0, lateral: 0, offroad: false,
    lap: 1, position: i + 1,
    finished: false, finishTime: null,
    item: null, itemDelay: 0,
    boostT: 0, shieldT: 0, starT: 0, spinT: 0, ghostT: 0,
    wheelSpin: 0, steerVis: 0, drift: 0,
    laneOffset: (rng() - 0.5) * 56, // preferred racing line offset
    aggression: 0.85 + rng() * 0.3,
    wobblePhase: rng() * Math.PI * 2,
  }));
}

export const BASE_TOP_SPEED = 336;

/** Forward speed (px/s) along the kart's heading. */
export function forwardSpeed(k) {
  return k.vx * Math.cos(k.angle) + k.vy * Math.sin(k.angle);
}

/**
 * Advance one kart. control = {throttle, brake, steer(-1..1)}.
 * speedFactor lets AI rubber-banding scale its top speed.
 */
export function stepKart(k, control, dt, speedFactor = 1) {
  const fx = Math.cos(k.angle);
  const fy = Math.sin(k.angle);
  const rx = -fy;
  const ry = fx;
  let vf = k.vx * fx + k.vy * fy;
  let vr = k.vx * rx + k.vy * ry;

  const spinning = k.spinT > 0;
  if (spinning) {
    k.spinT -= dt;
    k.angle += 11 * dt;
    vf = approach(vf, 0, 340 * dt);
    vr = approach(vr, 0, 340 * dt);
  } else {
    // Steering bites harder at moderate speed, softens at the top end.
    const speedFrac = clamp(Math.abs(vf) / BASE_TOP_SPEED, 0, 1.25);
    const turnRate = 2.75 - speedFrac * 0.55;
    const steerAuthority = clamp(vf / 130, -1, 1);
    k.angle += control.steer * turnRate * steerAuthority * dt;
    k.steerVis = approach(k.steerVis, control.steer, 7 * dt);

    let top = BASE_TOP_SPEED * k.skill * speedFactor;
    if (k.boostT > 0) top = Math.max(top, 486);
    if (k.starT > 0) top = Math.max(top, 452);
    if (k.offroad && k.starT <= 0) top = Math.min(top, 158);

    let target = 0;
    let rate = 105; // coasting drag
    if (control.throttle) { target = top; rate = k.boostT > 0 ? 520 : 300; }
    if (control.brake) {
      if (vf > 24) { target = 0; rate = 520; }
      else { target = -118; rate = 260; }
    }
    if (k.boostT > 0 && vf < top) { target = top; rate = Math.max(rate, 520); }
    vf = approach(vf, target, rate * dt);

    // Grip: hard steering at speed breaks the rear loose (drift + smoke).
    const drifting = Math.abs(control.steer) > 0.72 && vf > 235;
    k.drift = approach(k.drift, drifting ? 1 : 0, 5 * dt);
    const grip = drifting ? 2.6 : 8.5;
    vr *= Math.exp(-grip * dt);
  }

  if (k.boostT > 0) k.boostT -= dt;
  if (k.shieldT > 0) k.shieldT -= dt;
  if (k.starT > 0) k.starT -= dt;
  if (k.ghostT > 0) k.ghostT -= dt;

  const nfx = Math.cos(k.angle);
  const nfy = Math.sin(k.angle);
  k.vx = nfx * vf + (-nfy) * vr;
  k.vy = nfy * vf + nfx * vr;
  k.x += k.vx * dt;
  k.y += k.vy * dt;
  k.wheelSpin += (vf * dt) / 9;
  return { vf, vr };
}
