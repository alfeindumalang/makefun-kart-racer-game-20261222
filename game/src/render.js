// Rendering: the whole circuit (rice terraces, hedges, asphalt, kerbs,
// lanterns, trees) is painted once into an offscreen world canvas, then each
// frame blits the camera window and draws the moving parts — karts with
// spinning wheels and boost flames, item boxes, peels, particles, HUD.
import { TRACK_HALF, GRASS_HALF, WORLD_W, WORLD_H } from "./track.js";
import { clamp } from "./rng.js";

export const FONT = '"Dusk Bold", "Trebuchet MS", Verdana, sans-serif';

export function rr(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export function panel(ctx, x, y, w, h, alpha = 0.72) {
  ctx.save();
  ctx.fillStyle = `rgba(24,12,42,${alpha})`;
  rr(ctx, x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,183,92,.55)";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

export function text(ctx, str, x, y, size, color = "#fff3da", align = "left", alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(0,0,0,.55)";
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
  ctx.restore();
}

function centerlinePath(ctx, track) {
  ctx.beginPath();
  track.samples.forEach((sm, i) => {
    if (i === 0) ctx.moveTo(sm.x, sm.y);
    else ctx.lineTo(sm.x, sm.y);
  });
  ctx.closePath();
}

function strokeTrack(ctx, track, width, style, dash = null, dashOffset = 0) {
  ctx.save();
  ctx.strokeStyle = style;
  ctx.lineWidth = width;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  if (dash) ctx.setLineDash(dash);
  ctx.lineDashOffset = dashOffset;
  centerlinePath(ctx, track);
  ctx.stroke();
  ctx.restore();
}

/** Distance from a point to the centerline (coarse, for scenery placement). */
function distToTrack(track, x, y) {
  let best = Infinity;
  for (let i = 0; i < track.samples.length; i += 4) {
    const sm = track.samples[i];
    const d = (sm.x - x) ** 2 + (sm.y - y) ** 2;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

export function makeWorldCanvas(track, rng) {
  const canvas = document.createElement("canvas");
  canvas.width = WORLD_W;
  canvas.height = WORLD_H;
  const ctx = canvas.getContext("2d");

  // Dusk meadow base.
  const base = ctx.createLinearGradient(0, 0, 0, WORLD_H);
  base.addColorStop(0, "#2e6b3e");
  base.addColorStop(0.55, "#3d7d42");
  base.addColorStop(1, "#57904a");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);

  // Rice-terrace patches in layered greens and harvest gold.
  const patchColors = ["#4c9448", "#67a84f", "#86b95a", "#c9b458", "#a8bf5e", "#3a7d4b", "#d9c06a"];
  for (let i = 0; i < 260; i++) {
    const x = rng() * WORLD_W;
    const y = rng() * WORLD_H;
    const w = 130 + rng() * 340;
    const h = 60 + rng() * 150;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((rng() - 0.5) * 0.7);
    ctx.globalAlpha = 0.35 + rng() * 0.4;
    ctx.fillStyle = patchColors[Math.floor(rng() * patchColors.length)];
    rr(ctx, -w / 2, -h / 2, w, h, 26);
    ctx.fill();
    ctx.globalAlpha *= 0.5;
    ctx.strokeStyle = "#2c5c33";
    ctx.lineWidth = 3;
    for (let line = -h / 2 + 16; line < h / 2; line += 18) {
      ctx.beginPath();
      ctx.moveTo(-w / 2 + 8, line);
      ctx.lineTo(w / 2 - 8, line + (rng() - 0.5) * 8);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Irrigation ponds catching the last light.
  for (let i = 0; i < 14; i++) {
    const x = rng() * WORLD_W;
    const y = rng() * WORLD_H;
    if (distToTrack(track, x, y) < GRASS_HALF + 70) continue;
    const r = 42 + rng() * 85;
    const pond = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
    pond.addColorStop(0, "#ffd9a0");
    pond.addColorStop(0.35, "#7fb6c9");
    pond.addColorStop(1, "#3d7d96");
    ctx.fillStyle = pond;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.62, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // Track stack: hedge wall, grass verge, red/white kerbs, asphalt.
  strokeTrack(ctx, track, GRASS_HALF * 2 + 26, "#1d4a2a");
  strokeTrack(ctx, track, GRASS_HALF * 2, "#27663a");
  // Hedge texture: dark scallops along both edges.
  ctx.fillStyle = "#17402a";
  for (let s = 0; s < track.length; s += 34) {
    for (const side of [-1, 1]) {
      const p = track.pointAt(s, side * (GRASS_HALF - 4));
      ctx.beginPath();
      ctx.arc(p.x, p.y, 17, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  strokeTrack(ctx, track, (TRACK_HALF + 34) * 2, "#4c8f47"); // grass verge
  strokeTrack(ctx, track, (TRACK_HALF + 10) * 2, "#f2ede4"); // kerb white
  strokeTrack(ctx, track, (TRACK_HALF + 10) * 2, "#d64541", [30, 30]); // kerb red
  strokeTrack(ctx, track, TRACK_HALF * 2, "#3b404e"); // asphalt
  strokeTrack(ctx, track, TRACK_HALF * 2 - 26, "rgba(255,255,255,0.045)");
  strokeTrack(ctx, track, 5, "rgba(255,240,200,0.75)", [36, 32]); // centre dashes

  // Asphalt speckle.
  ctx.fillStyle = "rgba(255,255,255,0.05)";
  for (let i = 0; i < 900; i++) {
    const p = track.pointAt(rng() * track.length, (rng() - 0.5) * TRACK_HALF * 1.8);
    ctx.fillRect(p.x, p.y, 3, 3);
  }

  // Start/finish checker strip across the road at s = 0.
  const start = track.pointAt(0, 0);
  ctx.save();
  ctx.translate(start.x, start.y);
  ctx.rotate(start.angle);
  const cols = 8;
  const rows = 3;
  const cw = (TRACK_HALF * 2) / cols;
  const ch = 13;
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      ctx.fillStyle = (c + r) % 2 === 0 ? "#14141c" : "#f7f3e8";
      ctx.fillRect(-ch * rows / 2 + r * ch, -TRACK_HALF + c * cw, ch, cw);
    }
  }
  ctx.restore();

  // Grid slot outlines behind the line.
  ctx.strokeStyle = "rgba(255,243,218,0.65)";
  ctx.lineWidth = 3;
  for (let i = 0; i < 8; i++) {
    const row = Math.floor(i / 2);
    const col = i % 2;
    const p = track.pointAt(-52 - row * 58, col === 0 ? -42 : 42);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    ctx.strokeRect(-26, -19, 52, 38);
    ctx.restore();
  }

  // Lanterns along the verge; positions returned for the flicker overlay.
  const lanterns = [];
  for (let s = 60; s < track.length; s += 175) {
    const side = Math.floor(s / 175) % 2 === 0 ? -1 : 1;
    const p = track.pointAt(s, side * (TRACK_HALF + 30));
    lanterns.push({ x: p.x, y: p.y, phase: rng() * Math.PI * 2 });
    ctx.strokeStyle = "#4a3220";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y + 12);
    ctx.lineTo(p.x, p.y - 10);
    ctx.stroke();
    const glow = ctx.createRadialGradient(p.x, p.y - 14, 2, p.x, p.y - 14, 30);
    glow.addColorStop(0, "rgba(255,214,140,0.95)");
    glow.addColorStop(0.4, "rgba(255,160,70,0.45)");
    glow.addColorStop(1, "rgba(255,140,60,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(p.x, p.y - 14, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffb75c";
    ctx.beginPath();
    ctx.ellipse(p.x, p.y - 14, 8, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#c96a1e";
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  // Trees and palms away from the road.
  for (let i = 0; i < 240; i++) {
    const x = 30 + rng() * (WORLD_W - 60);
    const y = 30 + rng() * (WORLD_H - 60);
    if (distToTrack(track, x, y) < GRASS_HALF + 34) continue;
    const r = 17 + rng() * 26;
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    ctx.beginPath();
    ctx.ellipse(x + 7, y + 9, r, r * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
    const greens = ["#1f5c33", "#2a7040", "#357f47", "#2f6b3a"];
    for (let blob = 0; blob < 4; blob++) {
      ctx.fillStyle = greens[Math.floor(rng() * greens.length)];
      ctx.beginPath();
      ctx.arc(x + (rng() - 0.5) * r, y + (rng() - 0.5) * r, r * (0.55 + rng() * 0.4), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "rgba(255,190,110,0.35)";
    ctx.beginPath();
    ctx.arc(x - r * 0.35, y - r * 0.4, r * 0.34, 0, Math.PI * 2);
    ctx.fill();
  }

  // A few village houses with terracotta roofs.
  let houses = 0;
  for (let i = 0; i < 90 && houses < 12; i++) {
    const x = 80 + rng() * (WORLD_W - 160);
    const y = 80 + rng() * (WORLD_H - 160);
    if (distToTrack(track, x, y) < GRASS_HALF + 95) continue;
    houses++;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((rng() - 0.5) * 0.9);
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.fillRect(-38, -22, 84, 56);
    ctx.fillStyle = "#e8d9b8";
    ctx.fillRect(-42, -28, 84, 56);
    ctx.fillStyle = "#b5542c";
    ctx.beginPath();
    ctx.moveTo(-50, -28); ctx.lineTo(0, -52); ctx.lineTo(50, -28); ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#8f3f1f";
    ctx.fillRect(-50, -30, 100, 6);
    ctx.fillStyle = "#ffd98a";
    ctx.fillRect(-26, -8, 14, 14);
    ctx.fillRect(14, -8, 14, 14);
    ctx.restore();
  }

  // Warm dusk wash over everything, stronger toward the horizon (top).
  const wash = ctx.createLinearGradient(0, 0, 0, WORLD_H);
  wash.addColorStop(0, "rgba(255,120,60,0.20)");
  wash.addColorStop(0.45, "rgba(255,140,70,0.05)");
  wash.addColorStop(1, "rgba(60,30,90,0.10)");
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);

  return { canvas, lanterns };
}

/** One kart, drawn facing +x, centered at its position. */
export function drawKart(ctx, k, time, isPlayerKart) {
  ctx.save();
  ctx.translate(k.x, k.y);

  // Shadow.
  ctx.fillStyle = "rgba(10,6,20,0.35)";
  ctx.beginPath();
  ctx.ellipse(4, 7, 27, 17, k.angle, 0, Math.PI * 2);
  ctx.fill();

  ctx.rotate(k.angle);

  // Boost flame.
  if (k.boostT > 0 || k.starT > 0) {
    const flick = 0.8 + Math.sin(time * 42 + k.wobblePhase) * 0.3;
    const flame = (len, wid, style) => {
      ctx.fillStyle = style;
      ctx.beginPath();
      ctx.moveTo(-22, -wid);
      ctx.quadraticCurveTo(-22 - len * 0.6, 0, -22 - len, 0);
      ctx.quadraticCurveTo(-22 - len * 0.6, 0, -22, wid);
      ctx.closePath();
      ctx.fill();
    };
    flame(46 * flick, 11, k.starT > 0 ? "rgba(255,230,109,0.85)" : "rgba(255,122,60,0.85)");
    flame(30 * flick, 7, "rgba(255,209,102,0.95)");
    flame(17 * flick, 4, "rgba(255,246,220,0.98)");
  }

  // Wheels (front pair steers).
  const wheel = (x, y, steer) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(steer);
    ctx.fillStyle = "#191922";
    rr(ctx, -8, -5, 16, 10, 4);
    ctx.fill();
    ctx.fillStyle = "#cfd6e4";
    ctx.beginPath();
    ctx.arc(0, 0, 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#5a6378";
    ctx.lineWidth = 1.6;
    const a = k.wheelSpin;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 3.2, Math.sin(a) * 3.2);
    ctx.lineTo(-Math.cos(a) * 3.2, -Math.sin(a) * 3.2);
    ctx.stroke();
    ctx.restore();
  };
  wheel(15, -16, k.steerVis * 0.42);
  wheel(15, 16, k.steerVis * 0.42);
  wheel(-15, -17, 0);
  wheel(-15, 17, 0);

  // Body: nose, side pods, cockpit.
  ctx.fillStyle = k.color;
  ctx.beginPath();
  ctx.moveTo(27, 0);
  ctx.quadraticCurveTo(24, -11, 10, -13);
  ctx.lineTo(-8, -15);
  ctx.quadraticCurveTo(-22, -14, -23, -6);
  ctx.lineTo(-23, 6);
  ctx.quadraticCurveTo(-22, 14, -8, 15);
  ctx.lineTo(10, 13);
  ctx.quadraticCurveTo(24, 11, 27, 0);
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.35)";
  ctx.lineWidth = 2;
  ctx.stroke();
  // Racing stripe + nose accent.
  ctx.fillStyle = k.accent;
  ctx.beginPath();
  ctx.moveTo(27, 0);
  ctx.quadraticCurveTo(20, -6, 8, -6);
  ctx.lineTo(8, 6);
  ctx.quadraticCurveTo(20, 6, 27, 0);
  ctx.fill();
  ctx.fillRect(-20, -3, 26, 6);
  // Rear wing.
  ctx.fillStyle = "#23232e";
  rr(ctx, -28, -16, 7, 32, 3);
  ctx.fill();
  ctx.fillStyle = k.accent;
  ctx.fillRect(-28, -16, 7, 5);
  ctx.fillRect(-28, 11, 7, 5);
  // Seat + driver.
  ctx.fillStyle = "#23232e";
  ctx.beginPath();
  ctx.ellipse(-6, 0, 11, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = k.color;
  ctx.beginPath();
  ctx.arc(-4, 0, 7.5, 0, Math.PI * 2);
  ctx.fill();
  // Helmet with visor.
  ctx.fillStyle = k.accent;
  ctx.beginPath();
  ctx.arc(1, 0, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.3)";
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = "#1b2436";
  ctx.beginPath();
  ctx.ellipse(5.5, 0, 4.6, 6.4, 0, -Math.PI / 2, Math.PI / 2);
  ctx.fill();
  ctx.fillStyle = k.color;
  ctx.fillRect(-6, -2.2, 9, 4.4);

  ctx.restore();

  // Shield bubble.
  if (k.shieldT > 0) {
    ctx.save();
    ctx.translate(k.x, k.y);
    const pulse = 34 + Math.sin(time * 6 + k.wobblePhase) * 2.5;
    ctx.fillStyle = "rgba(76,201,240,0.18)";
    ctx.strokeStyle = "rgba(140,225,255,0.9)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.5)";
    ctx.beginPath();
    ctx.arc(-12, -14, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Name tag / player marker (screen-aligned).
  if (isPlayerKart) {
    const bob = Math.sin(time * 5) * 3;
    ctx.save();
    ctx.translate(k.x, k.y - 44 + bob);
    ctx.fillStyle = "#ffe66d";
    ctx.strokeStyle = "rgba(90,50,0,0.8)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 10);
    ctx.lineTo(-9, -4);
    ctx.lineTo(9, -4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  } else {
    text(ctx, k.name, k.x, k.y - 36, 15, "rgba(255,243,218,0.92)", "center");
  }
}

/** Minimap with the circuit outline and a dot per racer. */
export function drawMinimap(ctx, track, racers, x, y, w, h) {
  panel(ctx, x, y, w, h, 0.62);
  const pad = 12;
  const sx = (w - pad * 2) / WORLD_W;
  const sy = (h - pad * 2) / WORLD_H;
  const s = Math.min(sx, sy);
  const ox = x + (w - WORLD_W * s) / 2;
  const oy = y + (h - WORLD_H * s) / 2;
  ctx.save();
  ctx.strokeStyle = "rgba(255,243,218,0.85)";
  ctx.lineWidth = 5;
  ctx.lineJoin = "round";
  ctx.beginPath();
  track.samples.forEach((sm, i) => {
    const px = ox + sm.x * s;
    const py = oy + sm.y * s;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.stroke();
  for (const k of racers) {
    ctx.fillStyle = k.color;
    ctx.strokeStyle = k.isPlayer ? "#ffffff" : "rgba(0,0,0,0.5)";
    ctx.lineWidth = k.isPlayer ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.arc(ox + k.x * s, oy + k.y * s, k.isPlayer ? 5.5 : 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

export { clamp };
