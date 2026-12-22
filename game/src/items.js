// Items: glowing lantern boxes sit in rows across the track. Driving through
// one grants a random item, weighted so racers at the back draw stronger
// help. Items are fired with Shift/Space (AI fires on its own schedule):
//   rocket  — a burst of boost flame
//   shield  — a bubble that blocks one slip/spin
//   banana  — drops a slippery peel behind the kart
//   star    — brief invincibility, extra speed, spins rivals on contact

export const ITEMS = {
  rocket: { name: "Roket Lentera", icon: "rocket", color: "#ff7a3c" },
  shield: { name: "Perisai Senja", icon: "shield", color: "#4cc9f0" },
  banana: { name: "Kulit Pisang", icon: "banana", color: "#ffd23f" },
  star: { name: "Bintang Senja", icon: "star", color: "#ffe66d" },
};

// Rows of boxes at these fractions of a lap, three abreast.
const ROW_FRACTIONS = [0.16, 0.4, 0.64, 0.87];
const ROW_LATERALS = [-46, 0, 46];

export function makeItemBoxes(track) {
  const boxes = [];
  for (const f of ROW_FRACTIONS) {
    for (const lateral of ROW_LATERALS) {
      const p = track.pointAt(f * track.length, lateral);
      boxes.push({ x: p.x, y: p.y, s: f * track.length, lateral, active: true, respawnT: 0, phase: boxes.length * 0.7 });
    }
  }
  return boxes;
}

/** Weighted draw: position 1 gets mostly bananas/shields, last place stars. */
export function rollItem(rng, position, fieldSize) {
  const backness = fieldSize <= 1 ? 0 : (position - 1) / (fieldSize - 1); // 0 front, 1 back
  const weights = [
    ["banana", 34 - backness * 18],
    ["shield", 26 - backness * 8],
    ["rocket", 26 + backness * 16],
    ["star", 6 + backness * 26],
  ];
  const total = weights.reduce((sum, [, w]) => sum + w, 0);
  let roll = rng() * total;
  for (const [item, w] of weights) {
    roll -= w;
    if (roll <= 0) return item;
  }
  return "rocket";
}

/** Draw a small item glyph centered at (x, y) with radius r. */
export function drawItemIcon(ctx, icon, x, y, r) {
  ctx.save();
  ctx.translate(x, y);
  if (icon === "rocket") {
    ctx.rotate(-Math.PI / 4);
    ctx.fillStyle = "#f4f6fb";
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(r * 0.62, -r * 0.2, r * 0.5, r * 0.55);
    ctx.lineTo(-r * 0.5, r * 0.55);
    ctx.quadraticCurveTo(-r * 0.62, -r * 0.2, 0, -r);
    ctx.fill();
    ctx.fillStyle = "#e63946";
    ctx.beginPath(); ctx.arc(0, -r * 0.25, r * 0.3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ff9f1c";
    ctx.beginPath();
    ctx.moveTo(-r * 0.45, r * 0.55); ctx.lineTo(0, r * 1.25); ctx.lineTo(r * 0.45, r * 0.55);
    ctx.closePath(); ctx.fill();
  } else if (icon === "shield") {
    ctx.fillStyle = "#4cc9f0";
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(r * 0.85, -r * 0.7, r * 0.8, 0);
    ctx.quadraticCurveTo(r * 0.75, r * 0.75, 0, r);
    ctx.quadraticCurveTo(-r * 0.75, r * 0.75, -r * 0.8, 0);
    ctx.quadraticCurveTo(-r * 0.85, -r * 0.7, 0, -r);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.75)";
    ctx.beginPath(); ctx.arc(-r * 0.28, -r * 0.3, r * 0.22, 0, Math.PI * 2); ctx.fill();
  } else if (icon === "banana") {
    ctx.strokeStyle = "#ffd23f";
    ctx.lineWidth = r * 0.42;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(0, -r * 0.35, r * 0.78, Math.PI * 0.15, Math.PI * 0.95);
    ctx.stroke();
    ctx.strokeStyle = "#e0a800";
    ctx.lineWidth = r * 0.16;
    ctx.beginPath();
    ctx.arc(0, -r * 0.35, r * 0.62, Math.PI * 0.2, Math.PI * 0.9);
    ctx.stroke();
  } else if (icon === "star") {
    ctx.fillStyle = "#ffe66d";
    ctx.strokeStyle = "#e0a800";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 === 0 ? r : r * 0.48;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#7a4a00";
    ctx.beginPath(); ctx.arc(-r * 0.22, -r * 0.08, r * 0.09, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(r * 0.22, -r * 0.08, r * 0.09, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
