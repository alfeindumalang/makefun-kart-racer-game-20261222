// Senja Kart GP — Dusk Kart Grand Prix.
// Eight karts, three laps around a lantern-lit circuit between the rice
// terraces at dusk. This module owns the game state machine (title demo,
// countdown, race, pause, results), the camera, HUD and screens, and wires
// together track / kart / ai / items / render / audio / input.
//
// URL hooks (used for screenshots and automated play-tests, harmless in
// normal play): ?seed=N fixes the RNG, ?shot=1..4 stages a deterministic
// scene, ?test=win|lose auto-drives a race to a known outcome, and
// window.__game exposes live state.
import { Track, TRACK_HALF, GRASS_HALF, WORLD_W, WORLD_H } from "./track.js";
import { makeRacers, stepKart, forwardSpeed } from "./kart.js";
import { aiDrive } from "./ai.js";
import { ITEMS, makeItemBoxes, rollItem, drawItemIcon } from "./items.js";
import { makeWorldCanvas, drawKart, drawMinimap, panel, rr, text, FONT } from "./render.js";
import { Sfx } from "./audio.js";
import { Input } from "./input.js";
import { mulberry32, clamp, lerp, fmtTime } from "./rng.js";

const W = 1280;
const H = 720;
const TOTAL_LAPS = 3;
const params = new URLSearchParams(location.search);
const SEED = Number(params.get("seed")) || 20261222;
const SHOT = Number(params.get("shot")) || 0;
const TEST = params.get("test");

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const track = new Track();
const world = makeWorldCanvas(track, mulberry32(SEED ^ 0x9e3779b9));
const sfx = new Sfx();

let mode = "title"; // title | countdown | race | pause | results
let pausedFrom = "race";
let demo = true;
let autopilot = false;
let showHelp = false;
let rng = mulberry32(SEED);
let racers = [];
let player = null;
let boxes = [];
let hazards = [];
let particles = [];
let skids = [];
let confetti = [];
let buttons = [];
let cam = { x: WORLD_W / 2, y: WORLD_H / 2, z: 1, shake: 0 };
let raceTime = 0;
let countdown = 0;
let lastCount = 99;
let animT = 0;
let shotT = 0;
let freezeAt = Infinity;
let banner = { msg: "", sub: "", t: 0 };
let toast = { msg: "", t: 0 };
let lapStart = 0;
let nextBoundary = track.length;
let lapTimes = [];
let bestLap = null;
let playerFinishAt = null;
let resultsAt = null;
let prevItemKey = false;
let suppressDrive = false;
let coverTitle = false;
let demoRestartQueued = false;
let holdPlayerItem = false; // screenshot staging: keep the item in the HUD slot

const input = new Input(canvas, onPress);

function setBanner(msg, sub = "", dur = 1.6) {
  banner = { msg, sub, t: dur };
}
function setToast(msg, dur = 2.2) {
  toast = { msg, t: dur };
}

function placeKart(k, prog, lateral, speed = 0) {
  const p = track.pointAt(prog, lateral);
  k.x = p.x;
  k.y = p.y;
  k.angle = p.angle;
  k.vx = Math.cos(p.angle) * speed;
  k.vy = Math.sin(p.angle) * speed;
  k.prog = prog;
  k.lastIndex = p.index;
  k.lateral = lateral;
  k.lap = clamp(Math.floor(prog / track.length) + 1, 1, TOTAL_LAPS);
}

function startRace({ demoRace = false } = {}) {
  rng = mulberry32(SEED);
  racers = makeRacers(rng);
  player = racers[0];
  // Grid: player starts P4, rivals fill the other slots in seeded order.
  const rivals = racers.slice(1);
  for (let i = rivals.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [rivals[i], rivals[j]] = [rivals[j], rivals[i]];
  }
  const slots = [...rivals.slice(0, 3), player, ...rivals.slice(3)];
  slots.forEach((k, slot) => {
    const row = Math.floor(slot / 2);
    const col = slot % 2;
    placeKart(k, -52 - row * 58, col === 0 ? -42 : 42, 0);
    k.position = slot + 1;
  });
  boxes = makeItemBoxes(track);
  hazards = [];
  particles = [];
  skids = [];
  confetti = [];
  raceTime = 0;
  lapStart = 0;
  nextBoundary = track.length;
  lapTimes = [];
  bestLap = null;
  playerFinishAt = null;
  resultsAt = null;
  banner = { msg: "", sub: "", t: 0 };
  toast = { msg: "", t: 0 };
  demo = demoRace;
  autopilot = demoRace || SHOT > 0 || Boolean(TEST);
  cam.z = 1;
  snapCamera();
  if (demoRace) {
    mode = "title";
    countdown = 0;
  } else {
    mode = "countdown";
    countdown = 3.6;
    lastCount = 99;
  }
}

function snapCamera() {
  if (!player) return;
  cam.x = player.x + Math.cos(player.angle) * 90;
  cam.y = player.y + Math.sin(player.angle) * 90;
  clampCamera();
}

function clampCamera() {
  const viewW = W / cam.z;
  const viewH = H / cam.z;
  cam.x = viewW >= WORLD_W ? WORLD_W / 2 : clamp(cam.x, viewW / 2, WORLD_W - viewW / 2);
  cam.y = viewH >= WORLD_H ? WORLD_H / 2 : clamp(cam.y, viewH / 2, WORLD_H - viewH / 2);
}

function useItem(k) {
  const item = k.item;
  if (!item || k.spinT > 0) return;
  k.item = null;
  const nearPlayer = Math.hypot(k.x - player.x, k.y - player.y) < 520;
  if (item === "rocket") {
    k.boostT = 2.2;
    if (k.isPlayer) { sfx.boost(); setToast("Roket Lentera meluncur!"); }
    else if (nearPlayer) sfx.boost();
  } else if (item === "shield") {
    k.shieldT = 7;
    if (k.isPlayer) { sfx.shield(); setToast("Perisai Senja aktif"); }
  } else if (item === "star") {
    k.starT = 5.5;
    k.boostT = Math.max(k.boostT, 1.2);
    if (k.isPlayer) { sfx.boost(); setToast("Bintang Senja! Tabrak rivalmu!"); }
  } else if (item === "banana") {
    const bx = k.x - Math.cos(k.angle) * 38;
    const by = k.y - Math.sin(k.angle) * 38;
    hazards.push({ x: bx, y: by, prog: k.prog - 38, lateral: k.lateral, owner: k, age: 0, phase: rng() * 6 });
    if (k.isPlayer) setToast("Kulit pisang dijatuhkan");
  }
}

function spinKart(k, cause) {
  if (k.starT > 0) return;
  if (k.shieldT > 0) {
    k.shieldT = 0;
    if (k.isPlayer) { setToast("Perisai menahan serangan!"); sfx.shield(); }
    burst(k.x, k.y, "#4cc9f0", 14, 160);
    return;
  }
  k.spinT = 1.15;
  k.boostT = 0;
  if (k.isPlayer) {
    setToast(cause === "banana" ? "Kena kulit pisang!" : "Kena tabrak bintang!");
    sfx.slip();
    cam.shake = Math.max(cam.shake, 7);
  } else if (Math.hypot(k.x - player.x, k.y - player.y) < 460) {
    sfx.slip();
  }
  burst(k.x, k.y, "#ffe66d", 12, 150);
}

function burst(x, y, color, n, speed) {
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2;
    const v = speed * (0.35 + rng() * 0.75);
    particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      life: 0.55 + rng() * 0.5, maxLife: 1, size: 3 + rng() * 5, color, drag: 2.2, grav: 0,
    });
  }
}

function spawnConfetti(n = 160) {
  const colors = ["#ff7a3c", "#ffe66d", "#4cc9f0", "#f15bb5", "#06d6a0", "#fff3da"];
  for (let i = 0; i < n; i++) {
    confetti.push({
      x: rng() * W, y: -30 - rng() * 320,
      vx: (rng() - 0.5) * 70, vy: 130 + rng() * 190,
      rot: rng() * Math.PI, vr: (rng() - 0.5) * 9,
      w: 7 + rng() * 7, h: 4 + rng() * 5,
      color: colors[Math.floor(rng() * colors.length)],
    });
  }
}

function updatePositions() {
  const sorted = [...racers].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.prog - a.prog;
  });
  sorted.forEach((k, i) => { k.position = i + 1; });
  return sorted;
}

function updateRace(dt) {
  if (mode === "countdown") {
    countdown -= dt;
    const c = Math.ceil(countdown - 0.6);
    if (c !== lastCount && c >= 1 && c <= 3) {
      lastCount = c;
      sfx.countBeep(false);
    }
    if (countdown <= 0.6) {
      mode = "race";
      raceTime = 0;
      lapStart = 0;
      setBanner("GO!", "Gas pol, Senja!", 1.1);
      sfx.countBeep(true);
    }
    return;
  }
  if (mode !== "race" && mode !== "title") return;
  raceTime += dt;

  const itemKey = input.itemPressed();
  const itemEdge = itemKey && !prevItemKey;
  prevItemKey = itemKey;

  for (const k of racers) {
    let control;
    let speedFactor = 1;
    if (k.isPlayer && !autopilot) {
      control = suppressDrive ? { throttle: false, brake: false, steer: 0 } : input.drive();
      if (itemEdge) useItem(k);
    } else {
      const ai = aiDrive(k, { track, racers, hazards, playerProg: player.prog, time: raceTime, dt });
      control = ai.control;
      speedFactor = k.isPlayer ? 1 : ai.speedFactor;
      if (ai.useItem && !(k.isPlayer && holdPlayerItem)) useItem(k);
    }
    if (k.finished && k.isPlayer) {
      const ai = aiDrive(k, { track, racers, hazards, playerProg: player.prog, time: raceTime, dt });
      control = ai.control;
    }
    stepKart(k, control, dt, speedFactor);

    // Progress along the spline, hedge collision, surface.
    const near = track.nearest(k.x, k.y, k.lastIndex);
    const delta = track.deltaS(track.samples[k.lastIndex].s, near.sample.s);
    k.prog += clamp(delta, -26, 26);
    k.lastIndex = near.index;
    k.lateral = near.lateral;
    k.offroad = near.dist > TRACK_HALF + 8;
    k.lap = clamp(Math.floor(k.prog / track.length) + 1, 1, TOTAL_LAPS);
    if (near.dist > GRASS_HALF - 6) {
      const push = (GRASS_HALF - 6) / near.dist;
      k.x = near.sample.x + (k.x - near.sample.x) * push;
      k.y = near.sample.y + (k.y - near.sample.y) * push;
      const outX = (k.x - near.sample.x) / (GRASS_HALF - 6);
      const outY = (k.y - near.sample.y) / (GRASS_HALF - 6);
      const outward = k.vx * outX + k.vy * outY;
      if (outward > 0) {
        k.vx -= outX * outward * 1.35;
        k.vy -= outY * outward * 1.35;
        if (k.isPlayer && outward > 130) { sfx.thud(); cam.shake = Math.max(cam.shake, 6); }
      }
    }

    // Drift smoke + skid marks, boost trail, star sparkles.
    const vf = forwardSpeed(k);
    if (k.drift > 0.4 && vf > 200) {
      const bx = k.x - Math.cos(k.angle) * 16;
      const by = k.y - Math.sin(k.angle) * 16;
      particles.push({ x: bx, y: by, vx: (rng() - 0.5) * 40, vy: (rng() - 0.5) * 40, life: 0.7, maxLife: 0.7, size: 7 + rng() * 7, color: "rgba(240,240,245,0.5)", drag: 1.4, grav: 0 });
      if (skids.length < 700) skids.push({ x: bx, y: by, angle: k.angle, life: 5 });
    }
    if ((k.boostT > 0 || k.starT > 0) && vf > 120) {
      particles.push({
        x: k.x - Math.cos(k.angle) * 26, y: k.y - Math.sin(k.angle) * 26,
        vx: -Math.cos(k.angle) * 90 + (rng() - 0.5) * 50,
        vy: -Math.sin(k.angle) * 90 + (rng() - 0.5) * 50,
        life: 0.42, maxLife: 0.42, size: 6 + rng() * 8,
        color: k.starT > 0 ? "rgba(255,230,109,0.8)" : "rgba(255,140,60,0.75)", drag: 2, grav: 0,
      });
    }
    if (k.offroad && vf > 90 && rng() < 0.5) {
      particles.push({ x: k.x, y: k.y + 10, vx: (rng() - 0.5) * 90, vy: (rng() - 0.5) * 90, life: 0.5, maxLife: 0.5, size: 5 + rng() * 6, color: "rgba(140,110,70,0.55)", drag: 2, grav: 0 });
    }
  }

  // Kart-to-kart contact.
  for (let i = 0; i < racers.length; i++) {
    for (let j = i + 1; j < racers.length; j++) {
      const a = racers[i];
      const b = racers[j];
      if (a.ghostT > 0 || b.ghostT > 0) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.01 && d < 38) {
        const push = (38 - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;
        const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rel < 0) {
          a.vx += nx * rel * 0.55; a.vy += ny * rel * 0.55;
          b.vx -= nx * rel * 0.55; b.vy -= ny * rel * 0.55;
          if ((a.isPlayer || b.isPlayer) && rel < -90) { sfx.thud(); cam.shake = Math.max(cam.shake, 4); }
        }
        if (a.starT > 0 && b.starT <= 0) spinKart(b, "star");
        else if (b.starT > 0 && a.starT <= 0) spinKart(a, "star");
      }
    }
  }

  // Item boxes.
  for (const box of boxes) {
    if (!box.active) {
      box.respawnT -= dt;
      if (box.respawnT <= 0) box.active = true;
      continue;
    }
    for (const k of racers) {
      if (k.item || k.finished) continue;
      if (Math.hypot(k.x - box.x, k.y - box.y) < 32) {
        box.active = false;
        box.respawnT = 6;
        k.item = rollItem(rng, k.position, racers.length);
        k.itemDelay = 0.9 + rng() * 2.6;
        burst(box.x, box.y, "#ffd98a", 12, 150);
        if (k.isPlayer && !demo) {
          sfx.pickup();
          setToast(`Dapat ${ITEMS[k.item].name}! (Shift/Space)`);
        }
        break;
      }
    }
  }

  // Banana peels.
  for (const hz of hazards) hz.age += dt;
  hazards = hazards.filter((hz) => hz.age < 45);
  for (const hz of [...hazards]) {
    for (const k of racers) {
      if (k === hz.owner && hz.age < 1.2) continue;
      if (k.spinT > 0 || k.ghostT > 0) continue;
      if (Math.hypot(k.x - hz.x, k.y - hz.y) < 25) {
        hazards = hazards.filter((h) => h !== hz);
        spinKart(k, "banana");
        break;
      }
    }
  }

  updatePositions();

  // Player lap timing.
  if (!demo && !player.finished && player.prog >= nextBoundary) {
    const lapTime = raceTime - lapStart;
    lapTimes.push(lapTime);
    if (bestLap == null || lapTime < bestLap) bestLap = lapTime;
    lapStart = raceTime;
    nextBoundary += track.length;
    if (player.prog < TOTAL_LAPS * track.length) {
      const lapNow = Math.floor(player.prog / track.length) + 1;
      setBanner(lapNow >= TOTAL_LAPS ? "LAP TERAKHIR!" : `LAP ${lapNow}/${TOTAL_LAPS}`, `Waktu lap ${fmtTime(lapTime)}`, 1.7);
      sfx.lap();
    }
  }

  // Finishes.
  for (const k of racers) {
    if (!k.finished && k.prog >= TOTAL_LAPS * track.length) {
      k.finished = true;
      k.finishTime = raceTime;
      updatePositions();
      if (demo) {
        // Attract mode loops forever behind the title (restart queued once).
        if (!demoRestartQueued) {
          demoRestartQueued = true;
          setTimeout(() => {
            demoRestartQueued = false;
            if (mode === "title") startRace({ demoRace: true });
          }, 4000);
        }
      } else if (k.isPlayer) {
        playerFinishAt = raceTime;
        resultsAt = raceTime + 2.0;
        const won = k.position === 1;
        setBanner("FINISH!", won ? "Kamu juara Senja Kart GP!" : `Kamu finish P${k.position}`, 2.0);
        if (won) spawnConfetti(190);
        sfx.fanfare(won);
      } else if (!player.finished && !TEST) {
        setToast(`${k.name} finish duluan! Kejar!`);
      }
    }
  }
  if (!demo && resultsAt != null && raceTime >= resultsAt) {
    mode = "results";
    if (player.position === 1 && confetti.length < 40) spawnConfetti(150);
  }
  if (!demo && raceTime > 600 && mode === "race") mode = "results";

  // Camera follows the player (or the demo leader on the title screen).
  const focus = demo ? racers.reduce((m, r) => (r.prog > m.prog ? r : m), racers[0]) : player;
  const lead = 0.34;
  const tx = focus.x + focus.vx * lead;
  const ty = focus.y + focus.vy * lead;
  const ease = 1 - Math.exp(-4.2 * dt);
  cam.x = lerp(cam.x, tx, ease);
  cam.y = lerp(cam.y, ty, ease);
  clampCamera();
}

function updateFx(dt, timers = true) {
  for (const p of particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const d = Math.exp(-p.drag * dt);
    p.vx *= d; p.vy *= d;
    p.vy += p.grav * dt;
  }
  particles = particles.filter((p) => p.life > 0);
  for (const s of skids) s.life -= dt;
  skids = skids.filter((s) => s.life > 0);
  for (const c of confetti) {
    c.x += c.vx * dt + Math.sin(animT * 3 + c.rot) * 26 * dt;
    c.y += c.vy * dt;
    c.rot += c.vr * dt;
    if (c.y > H + 30) { c.y = -24; c.x = rng() * W; }
  }
  if (timers && banner.t > 0) banner.t -= dt;
  if (timers && toast.t > 0) toast.t -= dt;
  if (cam.shake > 0) cam.shake = Math.max(0, cam.shake - dt * 22);
}

// ---------------------------------------------------------------- drawing

function drawWorld() {
  const viewW = W / cam.z;
  const viewH = H / cam.z;
  const shakeX = cam.shake ? (rng() - 0.5) * cam.shake : 0;
  const shakeY = cam.shake ? (rng() - 0.5) * cam.shake : 0;
  ctx.drawImage(world.canvas, cam.x - viewW / 2, cam.y - viewH / 2, viewW, viewH, shakeX, shakeY, W, H);

  ctx.save();
  ctx.translate(W / 2 + shakeX, H / 2 + shakeY);
  ctx.scale(cam.z, cam.z);
  ctx.translate(-cam.x, -cam.y);

  // Skid marks.
  ctx.fillStyle = "rgba(18,16,24,0.4)";
  for (const s of skids) {
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.angle);
    ctx.globalAlpha = clamp(s.life / 5, 0, 1) * 0.55;
    ctx.fillRect(-7, -13, 14, 5);
    ctx.fillRect(-7, 8, 14, 5);
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  // Lantern flicker.
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (const l of world.lanterns) {
    if (Math.abs(l.x - cam.x) > viewW / 2 + 60 || Math.abs(l.y - cam.y) > viewH / 2 + 60) continue;
    const flick = 0.75 + Math.sin(animT * 7 + l.phase) * 0.25;
    const g = ctx.createRadialGradient(l.x, l.y - 14, 2, l.x, l.y - 14, 46 * flick);
    g.addColorStop(0, "rgba(255,190,100,0.34)");
    g.addColorStop(1, "rgba(255,140,60,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(l.x, l.y - 14, 46 * flick, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Item boxes: floating lantern crates.
  for (const box of boxes) {
    if (!box.active) continue;
    const bob = Math.sin(animT * 3.2 + box.phase) * 4;
    ctx.save();
    ctx.translate(box.x, box.y + bob);
    const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 44);
    glow.addColorStop(0, "rgba(255,205,110,0.55)");
    glow.addColorStop(1, "rgba(255,160,60,0)");
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, 0, 44, 0, Math.PI * 2); ctx.fill();
    ctx.rotate(Math.sin(animT * 2.1 + box.phase) * 0.16);
    const grad = ctx.createLinearGradient(0, -19, 0, 19);
    grad.addColorStop(0, "#ffe9a8");
    grad.addColorStop(0.5, "#ffb75c");
    grad.addColorStop(1, "#f07f2e");
    ctx.fillStyle = grad;
    rr(ctx, -19, -19, 38, 38, 9);
    ctx.fill();
    ctx.strokeStyle = "#a34d12";
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.strokeStyle = "rgba(163,77,18,0.65)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-19, 0); ctx.lineTo(19, 0);
    ctx.moveTo(0, -19); ctx.lineTo(0, 19);
    ctx.stroke();
    text(ctx, "?", 0, 1, 27, "#7a3405", "center");
    ctx.restore();
    // Ground shadow stays put while the crate bobs.
    ctx.fillStyle = "rgba(10,6,20,0.28)";
    ctx.beginPath();
    ctx.ellipse(box.x, box.y + 22, 17, 6, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Banana peels.
  for (const hz of hazards) {
    ctx.save();
    ctx.translate(hz.x, hz.y);
    ctx.rotate(hz.phase);
    ctx.fillStyle = "rgba(10,6,20,0.25)";
    ctx.beginPath(); ctx.ellipse(2, 4, 15, 7, 0, 0, Math.PI * 2); ctx.fill();
    drawItemIcon(ctx, "banana", 0, 0, 17);
    ctx.restore();
  }

  // Particles under karts.
  for (const p of particles) {
    ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  for (const k of [...racers].sort((a, b) => a.y - b.y)) {
    drawKart(ctx, k, animT, k.isPlayer && !demo);
  }
  ctx.restore();

  // Dusk vignette.
  const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
  vig.addColorStop(0, "rgba(30,10,50,0)");
  vig.addColorStop(1, "rgba(30,10,50,0.34)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);
}

function drawButton(x, y, w, h, label, action, primary = false) {
  buttons.push({ x, y, w, h, action });
  const hover = input.pointer.x >= x && input.pointer.x <= x + w && input.pointer.y >= y && input.pointer.y <= y + h;
  ctx.save();
  const grad = ctx.createLinearGradient(0, y, 0, y + h);
  if (primary) {
    grad.addColorStop(0, hover ? "#ffa257" : "#ff8c42");
    grad.addColorStop(1, hover ? "#f2702e" : "#e05a1f");
  } else {
    grad.addColorStop(0, hover ? "rgba(86,52,130,0.95)" : "rgba(58,34,96,0.92)");
    grad.addColorStop(1, hover ? "rgba(64,38,104,0.95)" : "rgba(42,24,74,0.92)");
  }
  ctx.fillStyle = grad;
  rr(ctx, x, y, w, h, 13);
  ctx.fill();
  ctx.strokeStyle = primary ? "#ffd98a" : "rgba(255,183,92,.6)";
  ctx.lineWidth = 2.2;
  ctx.stroke();
  const fontSize = primary ? 25 : label.length > 10 ? 18 : 21;
  text(ctx, label, x + w / 2, y + h / 2 + 1, fontSize, "#fff6e3", "center");
  ctx.restore();
}

function drawHud() {
  const sorted = updatePositions();
  // Lap + timing, top-left.
  panel(ctx, 16, 16, 252, 104);
  text(ctx, `LAP ${player.lap}/${TOTAL_LAPS}`, 34, 44, 34, "#ffe66d");
  text(ctx, `Waktu  ${fmtTime(raceTime)}`, 34, 78, 20, "#fff3da");
  text(ctx, `Terbaik  ${bestLap == null ? "--:--.--" : fmtTime(bestLap)}`, 34, 102, 18, "#f3c98f");

  // Position + standings, top-right.
  panel(ctx, W - 232, 16, 216, 268);
  text(ctx, `P${player.position}`, W - 196, 52, 46, "#ffe66d", "center");
  text(ctx, `dari ${racers.length}`, W - 196, 84, 16, "#f3c98f", "center");
  sorted.forEach((k, i) => {
    const y = 116 + i * 21;
    if (k.isPlayer) {
      ctx.fillStyle = "rgba(255,183,92,0.28)";
      rr(ctx, W - 222, y - 10, 196, 20, 6);
      ctx.fill();
    }
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.arc(W - 206, y, 6, 0, Math.PI * 2); ctx.fill();
    text(ctx, `${i + 1}. ${k.name}${k.isPlayer ? " (kamu)" : ""}`, W - 194, y + 1, 16, k.isPlayer ? "#ffffff" : "#ffe9c9");
    if (k.finished) text(ctx, "✓", W - 40, y + 1, 16, "#06d6a0", "center");
    else if (k.item) drawItemIcon(ctx, ITEMS[k.item].icon, W - 40, y, 9);
  });

  // Minimap + item slot, bottom-left.
  drawMinimap(ctx, track, racers, 16, H - 262, 212, 142);
  panel(ctx, 16, H - 108, 212, 92);
  if (player.item) {
    const def = ITEMS[player.item];
    ctx.save();
    ctx.fillStyle = "rgba(255,183,92,0.22)";
    rr(ctx, 28, H - 96, 68, 68, 12);
    ctx.fill();
    ctx.strokeStyle = def.color;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.restore();
    drawItemIcon(ctx, def.icon, 62, H - 62, 25);
    text(ctx, def.name, 108, H - 76, 18, "#fff3da");
    text(ctx, "Shift / Space", 108, H - 50, 15, "#f3c98f");
  } else {
    ctx.save();
    ctx.strokeStyle = "rgba(255,243,218,0.4)";
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 2;
    rr(ctx, 28, H - 96, 68, 68, 12);
    ctx.stroke();
    ctx.restore();
    text(ctx, "?", 62, H - 61, 34, "rgba(255,243,218,0.55)", "center");
    text(ctx, "Ambil kotak", 108, H - 76, 18, "#ffe9c9");
    text(ctx, "lentera di trek", 108, H - 50, 15, "#f3c98f");
  }
  if (player.boostT > 0) text(ctx, "BOOST!", 62, H - 124, 19, "#ff9f1c", "center");
  else if (player.starT > 0) text(ctx, "BINTANG!", 62, H - 124, 19, "#ffe66d", "center");
  else if (player.shieldT > 0) text(ctx, "PERISAI", 62, H - 124, 19, "#4cc9f0", "center");

  // Speedometer, bottom-right.
  const kmh = Math.round(Math.abs(forwardSpeed(player)) * 0.36);
  panel(ctx, W - 232, H - 128, 216, 112);
  const cx = W - 124;
  const cy = H - 44;
  ctx.save();
  ctx.lineWidth = 11;
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(255,243,218,0.22)";
  ctx.beginPath(); ctx.arc(cx, cy, 62, Math.PI * 0.95, Math.PI * 2.05); ctx.stroke();
  const frac = clamp(kmh / 180, 0, 1);
  ctx.strokeStyle = kmh > 130 ? "#ff7a3c" : "#ffb75c";
  ctx.beginPath(); ctx.arc(cx, cy, 62, Math.PI * 0.95, Math.PI * (0.95 + 1.1 * frac)); ctx.stroke();
  ctx.restore();
  text(ctx, String(kmh), cx, cy - 26, 42, "#ffffff", "center");
  text(ctx, "km/jam", cx, cy + 2, 15, "#f3c98f", "center");

  // Wrong-way warning.
  const near = track.nearest(player.x, player.y, player.lastIndex);
  const headingDot = Math.cos(player.angle) * near.sample.tx + Math.sin(player.angle) * near.sample.ty;
  if (mode === "race" && headingDot < -0.45 && forwardSpeed(player) > 70) {
    text(ctx, "SALAH ARAH!", W / 2, 150, 40, "#ff5d5d", "center");
  }

  // Pause / mute buttons, top-center.
  drawButton(W / 2 - 140, 16, 132, 40, "❚❚ Jeda", "pause");
  drawButton(W / 2 + 8, 16, 132, 40, sfx.muted ? "Suara: Mati" : "Suara: Nyala", "mute");
}

function drawBannerAndToast() {
  if (banner.t > 0) {
    const scale = 1 + Math.max(0, banner.t - 1.35) * 0.9;
    ctx.save();
    ctx.translate(W / 2, 215);
    ctx.scale(scale, scale);
    ctx.globalAlpha = clamp(banner.t / 0.35, 0, 1);
    const grad = ctx.createLinearGradient(0, -42, 0, 42);
    grad.addColorStop(0, "#fff3da");
    grad.addColorStop(0.55, "#ffb75c");
    grad.addColorStop(1, "#ff7a3c");
    ctx.font = `76px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 10;
    ctx.strokeStyle = "rgba(58,24,8,0.85)";
    ctx.strokeText(banner.msg, 0, 0);
    ctx.fillStyle = grad;
    ctx.fillText(banner.msg, 0, 0);
    if (banner.sub) text(ctx, banner.sub, 0, 58, 25, "#fff3da", "center");
    ctx.restore();
  }
  if (toast.t > 0) {
    ctx.save();
    ctx.globalAlpha = clamp(toast.t / 0.3, 0, 1);
    const w = Math.max(300, toast.msg.length * 13.5 + 44);
    panel(ctx, W / 2 - w / 2, 300, w, 46, 0.78);
    text(ctx, toast.msg, W / 2, 324, 22, "#ffe9c9", "center");
    ctx.restore();
  }
}

function drawCountdown() {
  const c = Math.ceil(countdown - 0.6);
  if (c < 1 || c > 3) return;
  const frac = (countdown - 0.6) - (c - 1); // 1 -> 0 within the second
  ctx.save();
  ctx.translate(W / 2, 250);
  const scale = 1.5 - frac * 0.5;
  ctx.scale(scale, scale);
  ctx.globalAlpha = clamp(frac * 2.2, 0, 1);
  ctx.font = `130px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 14;
  ctx.strokeStyle = "rgba(58,24,8,0.9)";
  ctx.strokeText(String(c), 0, 0);
  ctx.fillStyle = c === 1 ? "#ff7a3c" : "#ffe66d";
  ctx.fillText(String(c), 0, 0);
  ctx.restore();
  text(ctx, "Siap-siap… tahan gas saat GO!", W / 2, 368, 24, "#fff3da", "center");
}

function drawTitle() {
  ctx.fillStyle = "rgba(22,10,40,0.42)";
  ctx.fillRect(0, 0, W, H);
  // Sun disc behind the title.
  const sun = ctx.createRadialGradient(W / 2, 168, 10, W / 2, 168, 210);
  sun.addColorStop(0, "rgba(255,214,140,0.85)");
  sun.addColorStop(0.45, "rgba(255,140,70,0.4)");
  sun.addColorStop(1, "rgba(255,120,60,0)");
  ctx.fillStyle = sun;
  ctx.beginPath(); ctx.arc(W / 2, 168, 210, 0, Math.PI * 2); ctx.fill();

  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const grad = ctx.createLinearGradient(0, 92, 0, 196);
  grad.addColorStop(0, "#fff6e3");
  grad.addColorStop(0.5, "#ffb75c");
  grad.addColorStop(1, "#f2702e");
  ctx.font = `96px ${FONT}`;
  ctx.lineWidth = 13;
  ctx.strokeStyle = "rgba(58,24,8,0.9)";
  ctx.strokeText("SENJA KART GP", W / 2, 142);
  ctx.fillStyle = grad;
  ctx.fillText("SENJA KART GP", W / 2, 142);
  ctx.restore();
  text(ctx, "Dusk Kart Grand Prix — 8 kart, 3 lap, sirkuit lentera di tepi sawah", W / 2, 216, 24, "#ffe9c9", "center");

  if (showHelp) {
    panel(ctx, W / 2 - 360, 252, 720, 330, 0.88);
    text(ctx, "CARA MAIN", W / 2, 288, 30, "#ffe66d", "center");
    const lines = [
      "↑ / W gas · ↓ / S rem & mundur · ← → / A D belok",
      "Shift / Space pakai item · P jeda · R kembali ke trek · M suara",
      "Tahan klik mouse untuk gas, geser ke kiri/kanan untuk belok.",
      "Rumput memperlambat — tetap di aspal dan potong tikungan di kerb!",
      "Finish pertama setelah 3 lap untuk jadi Juara Senja.",
    ];
    lines.forEach((line, i) => text(ctx, line, W / 2, 332 + i * 30, 20, "#fff3da", "center"));
    const icons = ["rocket", "shield", "banana", "star"];
    icons.forEach((icon, i) => {
      const x = W / 2 - 264 + i * 176;
      drawItemIcon(ctx, icon, x, 512, 24);
      text(ctx, ITEMS[icon].name, x, 550, 16, "#f3c98f", "center");
    });
    drawButton(W / 2 - 110, 596, 220, 52, "KEMBALI", "help");
  } else {
    drawButton(W / 2 - 170, 286, 340, 68, "MULAI BALAPAN", "start", true);
    drawButton(W / 2 - 170, 368, 164, 54, "CARA MAIN", "help");
    drawButton(W / 2 + 6, 368, 164, 54, sfx.muted ? "SUARA: MATI" : "SUARA: NYALA", "mute");
    text(ctx, "Tekan Enter untuk langsung balapan", W / 2, 462, 18, "rgba(255,233,201,0.85)", "center");
  }
}

function drawPause() {
  ctx.fillStyle = "rgba(22,10,40,0.55)";
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 210, 196, 420, 330, 0.9);
  text(ctx, "JEDA", W / 2, 248, 48, "#ffe66d", "center");
  drawButton(W / 2 - 140, 292, 280, 58, "LANJUT", "resume", true);
  drawButton(W / 2 - 140, 364, 280, 54, "ULANG BALAPAN", "restart");
  drawButton(W / 2 - 140, 432, 280, 54, "MENU UTAMA", "menu");
}

function drawTrophy(x, y, scale) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  const gold = ctx.createLinearGradient(0, -52, 0, 52);
  gold.addColorStop(0, "#ffe9a8");
  gold.addColorStop(0.55, "#ffcf4d");
  gold.addColorStop(1, "#e09a00");
  ctx.fillStyle = gold;
  ctx.strokeStyle = "#9a6500";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-34, -50);
  ctx.lineTo(34, -50);
  ctx.quadraticCurveTo(34, -2, 12, 12);
  ctx.lineTo(8, 30);
  ctx.lineTo(24, 30);
  ctx.lineTo(24, 46);
  ctx.lineTo(-24, 46);
  ctx.lineTo(-24, 30);
  ctx.lineTo(-8, 30);
  ctx.lineTo(-12, 12);
  ctx.quadraticCurveTo(-34, -2, -34, -50);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Handles.
  ctx.lineWidth = 7;
  ctx.strokeStyle = "#e8b93c";
  ctx.beginPath(); ctx.arc(-40, -28, 15, Math.PI * 0.4, Math.PI * 1.45); ctx.stroke();
  ctx.beginPath(); ctx.arc(40, -28, 15, -Math.PI * 0.45, Math.PI * 0.6); ctx.stroke();
  drawItemIcon(ctx, "star", 0, -24, 15);
  ctx.restore();
}

function drawResults() {
  ctx.fillStyle = "rgba(22,10,40,0.5)";
  ctx.fillRect(0, 0, W, H);
  const sorted = updatePositions();
  const won = player.position === 1;
  panel(ctx, W / 2 - 330, 74, 660, 520, 0.9);
  if (won) drawTrophy(W / 2, 150, 1.05);
  text(ctx, won ? "JUARA SENJA!" : `FINISH P${player.position}`, W / 2, won ? 240 : 140, 52, won ? "#ffe66d" : "#fff3da", "center");
  text(
    ctx,
    won ? "Kamu menaklukkan sirkuit lentera. Luar biasa!" : `${sorted[0].name} juara kali ini — balas di balapan berikutnya!`,
    W / 2, won ? 282 : 184, 21, "#f3c98f", "center",
  );
  const tableY = won ? 316 : 222;
  sorted.forEach((k, i) => {
    const y = tableY + i * 30;
    if (k.isPlayer) {
      ctx.fillStyle = "rgba(255,183,92,0.3)";
      rr(ctx, W / 2 - 290, y - 14, 580, 28, 7);
      ctx.fill();
    }
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.arc(W / 2 - 258, y, 8, 0, Math.PI * 2); ctx.fill();
    text(ctx, `${i + 1}. ${k.name}${k.isPlayer ? " (kamu)" : ""}`, W / 2 - 238, y + 1, 21, k.isPlayer ? "#ffffff" : "#ffe9c9");
    const result = k.finished
      ? fmtTime(k.finishTime)
      : `+${Math.max(0, (TOTAL_LAPS * track.length - k.prog) / 300).toFixed(1)} dtk`;
    text(ctx, result, W / 2 + 272, y + 1, 20, "#f3c98f", "right");
  });
  const statsY = tableY + 8 * 30 + 16;
  text(ctx, `Waktu kamu ${player.finishTime != null ? fmtTime(player.finishTime) : "-"} · Lap terbaik ${bestLap == null ? "-" : fmtTime(bestLap)}`, W / 2, statsY, 20, "#fff3da", "center");
  drawButton(W / 2 - 286, statsY + 30, 272, 58, "BALAPAN LAGI", "restart", true);
  drawButton(W / 2 + 14, statsY + 30, 272, 58, "MENU UTAMA", "menu");
}

function drawConfetti() {
  for (const c of confetti) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.fillStyle = c.color;
    ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
    ctx.restore();
  }
}

function draw() {
  buttons = [];
  drawWorld();
  if (mode === "title") {
    drawTitle();
  } else {
    drawHud();
    if (mode === "countdown") drawCountdown();
    drawBannerAndToast();
    if (coverTitle) {
      text(ctx, "SENJA KART GP", W / 2, 96, 54, "#ffe66d", "center");
      text(ctx, "Dusk Kart Grand Prix", W / 2, 138, 24, "#fff3da", "center");
    }
    if (mode === "pause") drawPause();
    if (mode === "results") drawResults();
  }
  drawConfetti();
}

// ---------------------------------------------------------------- actions

function doAction(action) {
  sfx.unlock();
  sfx.click();
  if (action === "start" || action === "restart") {
    showHelp = false;
    startRace();
  } else if (action === "menu") {
    showHelp = false;
    startRace({ demoRace: true });
  } else if (action === "help") {
    showHelp = !showHelp;
  } else if (action === "mute") {
    sfx.setMuted(!sfx.muted);
  } else if (action === "pause") {
    if (mode === "race" || mode === "countdown") {
      pausedFrom = mode;
      mode = "pause";
    }
  } else if (action === "resume") {
    if (mode === "pause") mode = pausedFrom;
  }
}

function resetPlayerToTrack() {
  if (mode !== "race") return;
  placeKart(player, player.prog, 0, 0);
  player.spinT = 0;
  player.ghostT = 1.2;
  setToast("Kembali ke trek");
}

function onPress(code, point) {
  sfx.unlock();
  if (code === "Pointer" && point) {
    for (let i = buttons.length - 1; i >= 0; i--) {
      const b = buttons[i];
      if (point.x >= b.x && point.x <= b.x + b.w && point.y >= b.y && point.y <= b.y + b.h) {
        suppressDrive = true;
        doAction(b.action);
        return;
      }
    }
    return;
  }
  if (code === "KeyM") sfx.setMuted(!sfx.muted);
  if (code === "KeyP" || code === "Escape") {
    if (mode === "race" || mode === "countdown") doAction("pause");
    else if (mode === "pause") doAction("resume");
  }
  if (code === "KeyR") resetPlayerToTrack();
  if (code === "Enter" || code === "Space") {
    if (mode === "title" && !showHelp) doAction("start");
    else if (mode === "results") doAction("restart");
  }
  if (code === "KeyH" && mode === "title") showHelp = !showHelp;
}

// ---------------------------------------------------------------- staging

function stagePack(baseProg, offsets, laterals, speed) {
  const others = racers.filter((k) => !k.isPlayer);
  placeKart(player, baseProg, 0, speed);
  others.forEach((k, i) => {
    placeKart(k, baseProg + offsets[i], laterals[i], speed * (0.94 + (i % 3) * 0.03));
  });
  updatePositions();
  snapCamera();
}

function setupShot(n) {
  startRace();
  mode = "race";
  countdown = 0;
  autopilot = true;
  const L = track.length;
  if (n === 1) {
    // Cover: the full grid under the GO banner, title overhead.
    racers.forEach((k) => {
      const p = track.pointAt(k.prog, k.lateral);
      k.vx = Math.cos(p.angle) * 60;
      k.vy = Math.sin(p.angle) * 60;
    });
    coverTitle = true;
    setBanner("GO!", "", 2.5);
    cam.z = 0.9;
    cam.x = player.x + 130;
    cam.y = player.y - 40;
    clampCamera();
    freezeAt = 0.32;
  } else if (n === 2) {
    // Mid-race, lap 2, item boxes ahead, rocket in hand.
    stagePack(L + 0.4 * L - 430, [170, 80, -70, -150, -230, 260, -320], [-38, 30, -20, 44, -48, 8, 24], 302);
    player.item = "rocket";
    holdPlayerItem = true;
    raceTime = 76.4;
    lapStart = raceTime - 12.3;
    nextBoundary = 2 * L;
    bestLap = 38.2;
    lapTimes = [38.2];
    freezeAt = 0.75;
  } else if (n === 3) {
    // Item moment on the east sweep: boost flames, star in hand, shielded
    // rival alongside, banana peels on the road.
    stagePack(L + 0.3 * L, [110, -55, -135, 205, -225, -330, 300], [44, -46, 20, -14, 48, -32, 36], 318);
    holdPlayerItem = true;
    cam.z = 1.08;
    snapCamera();
    player.boostT = 1.9;
    player.item = "star";
    racers[1].shieldT = 6;
    hazards.push(
      { x: player.x - Math.cos(player.angle) * 120, y: player.y - Math.sin(player.angle) * 120, prog: player.prog - 120, lateral: -20, owner: racers[2], age: 2, phase: 1.2 },
      { x: player.x + Math.cos(player.angle) * 190, y: player.y + Math.sin(player.angle) * 190, prog: player.prog + 190, lateral: 30, owner: racers[1], age: 2, phase: 2.6 },
    );
    setToast("Dapat Bintang Senja! (Shift/Space)", 3);
    raceTime = 92.7;
    lapStart = raceTime - 21.5;
    nextBoundary = 2 * L;
    bestLap = 37.8;
    lapTimes = [37.8];
    freezeAt = 0.7;
  } else if (n === 4) {
    // Crossing the line first, confetti in the air.
    stagePack(TOTAL_LAPS * L - 155, [-190, -330, -470, -620, -780, -950, -1120], [36, -40, 14, -24, 44, -48, 20], 332);
    raceTime = 118.6;
    lapStart = raceTime - 36.9;
    nextBoundary = TOTAL_LAPS * L;
    bestLap = 37.4;
    lapTimes = [39.1, 37.4];
    spawnConfetti(170);
    cam.z = 1.04;
    snapCamera();
    freezeAt = 0.9;
  }
  updatePositions();
}

function setupTest(kind) {
  startRace();
  mode = "race";
  countdown = 0;
  autopilot = true;
  const L = track.length;
  if (kind === "win") {
    stagePack(TOTAL_LAPS * L - 420, [-260, -430, -610, -800, -990, -1180, -1370], [30, -36, 12, -20, 42, -46, 22], 326);
    raceTime = 116.2;
    lapStart = raceTime - 35.8;
    nextBoundary = TOTAL_LAPS * L;
    bestLap = 37.9;
    lapTimes = [40.2, 37.9];
  } else {
    stagePack(TOTAL_LAPS * L - 1250, [760, 430, 180, -160, -380, -610, -840], [-30, 34, -14, 40, -44, 18, -24], 318);
    raceTime = 121.5;
    lapStart = raceTime - 39.4;
    nextBoundary = TOTAL_LAPS * L;
    bestLap = 39.8;
    lapTimes = [41.0, 39.8];
  }
  updatePositions();
}

// ---------------------------------------------------------------- boot

if (SHOT >= 1 && SHOT <= 4) {
  document.body.classList.add("shot");
  setupShot(SHOT);
}
else if (TEST === "win" || TEST === "lose") setupTest(TEST);
else startRace({ demoRace: true });

window.__game = {
  get state() { return mode; },
  get position() { return player ? player.position : null; },
  get lap() { return player ? player.lap : null; },
  get raceTime() { return raceTime; },
  get racers() {
    return racers.map((k) => ({
      name: k.name, isPlayer: k.isPlayer, position: k.position,
      prog: Math.round(k.prog), lap: k.lap, finished: k.finished,
      finishTime: k.finishTime, item: k.item,
    }));
  },
  start() { doAction("start"); },
  trackLength: track.length,
};
window.__gameReady = true;

let lastTs = performance.now();
function frame(ts) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;
  animT += dt;
  if (!input.pointer.down) suppressDrive = false;

  if (SHOT > 0) {
    shotT += dt;
    if (shotT > freezeAt) dt = 0; // hold the staged composition
  }
  if (mode !== "pause" && dt > 0) {
    updateRace(dt);
    updateFx(dt);
  } else if (mode === "pause") {
    // Frozen world; buttons still respond via onPress.
  }
  if (SHOT > 0 && dt === 0) updateFx(0.016, false); // confetti falls, banner/toast hold

  const racing = (mode === "race" || mode === "countdown") && !demo;
  sfx.engine(player ? forwardSpeed(player) / 360 : 0, racing && SHOT === 0);
  draw();
}
requestAnimationFrame(frame);
