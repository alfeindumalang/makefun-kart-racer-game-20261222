// Rival driving: each AI aims at a point on its racing line a little ahead,
// lifts or brakes when the road bends sharply, sidesteps karts and banana
// peels in front of it, and fires items when the moment looks useful.
// A gentle rubber-band keeps the pack together without making winning
// impossible: leaders ease off a touch, trailers find a little extra pace.
import { clamp, wrapAngle } from "./rng.js";
import { forwardSpeed } from "./kart.js";

/**
 * Returns {control, speedFactor, useItem} for one AI racer.
 * ctx: {track, racers, hazards, playerProg, time, rng}
 */
export function aiDrive(k, ctx) {
  const { track, racers, hazards, playerProg, time } = ctx;
  const speed = Math.abs(forwardSpeed(k));
  const lookahead = 105 + speed * 0.42;

  // Lane choice: personal offset plus a slow weave, adjusted to dodge
  // whatever is directly ahead (kart or peel).
  let lane = k.laneOffset + Math.sin(time * 0.35 + k.wobblePhase) * 14;
  for (const other of racers) {
    if (other === k) continue;
    const gap = other.prog - k.prog;
    if (gap > 0 && gap < 95 && Math.abs(other.lateral - lane) < 42) {
      lane += lane <= other.lateral ? -52 : 52;
    }
  }
  for (const hz of hazards) {
    const gap = hz.prog - k.prog;
    if (gap > 0 && gap < 120 && Math.abs(hz.lateral - lane) < 40) {
      lane += lane <= hz.lateral ? -56 : 56;
    }
  }
  lane = clamp(lane, -58, 58);

  const target = track.pointAt(k.prog + lookahead, lane);
  const desired = Math.atan2(target.y - k.y, target.x - k.x);
  const diff = wrapAngle(desired - k.angle);
  const steer = clamp(diff * 2.1, -1, 1);

  // Corner speed from how much the road bends in the next stretch.
  const bend = Math.max(track.bendAhead(k.prog + 40, 190), track.bendAhead(k.prog + 160, 190) * 0.85);
  const cornerSpeed = 360 - clamp(bend, 0, 1.5) * 150 * (2 - k.aggression);
  const vf = forwardSpeed(k);
  const brake = vf > cornerSpeed + 34 && Math.abs(diff) > 0.14;
  const throttle = !brake;

  // Rubber band relative to the player (never applied to the player).
  const gapToPlayer = k.prog - playerProg;
  const speedFactor = clamp(1 - gapToPlayer * 0.000045, 0.935, 1.075);

  // Item use: rockets/stars on straights, bananas when chased, shields anytime.
  let useItem = false;
  if (k.item && k.spinT <= 0) {
    k.itemDelay -= ctx.dt;
    if (k.itemDelay <= 0) {
      const chased = racers.some((o) => o !== k && k.prog - o.prog > 0 && k.prog - o.prog < 150);
      const chasing = racers.some((o) => o !== k && o.prog - k.prog > 0 && o.prog - k.prog < 260);
      if (k.item === "shield") useItem = true;
      else if (k.item === "banana") useItem = chased;
      else if (k.item === "rocket" || k.item === "star") useItem = bend < 0.42 && (chasing || k.position > 1);
      if (!useItem && k.itemDelay < -6) useItem = true; // don't hoard forever
    }
  }

  return { control: { throttle, brake, steer }, speedFactor, useItem };
}
