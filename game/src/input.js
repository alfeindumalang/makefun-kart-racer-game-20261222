// Keyboard + pointer input. Keys are tracked in a set; the pointer doubles
// as a simple touch/mouse drive control (hold to accelerate, steer toward
// the side of the screen being held) and as the menu click source.
import { clamp } from "./rng.js";

export class Input {
  constructor(canvas, onPress) {
    this.keys = new Set();
    this.pointer = { down: false, x: 640, y: 360 };
    this.onPress = onPress; // (code) for one-shot keys like P, R, M, Enter

    window.addEventListener("keydown", (e) => {
      const code = e.code;
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(code)) e.preventDefault();
      if (!e.repeat) this.onPress(code);
      this.keys.add(code);
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    window.addEventListener("blur", () => { this.keys.clear(); this.pointer.down = false; });

    const toStage = (e) => {
      const r = canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - r.left) / r.width) * 1280,
        y: ((e.clientY - r.top) / r.height) * 720,
      };
    };
    canvas.addEventListener("pointerdown", (e) => {
      const p = toStage(e);
      this.pointer = { down: true, x: p.x, y: p.y };
      this.onPress("Pointer", p);
    });
    canvas.addEventListener("pointermove", (e) => {
      const p = toStage(e);
      this.pointer.x = p.x;
      this.pointer.y = p.y;
    });
    const release = () => { this.pointer.down = false; };
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", release);
    canvas.addEventListener("pointerleave", release);
  }

  has(...codes) {
    return codes.some((c) => this.keys.has(c));
  }

  /** Driving control for the player this frame. */
  drive() {
    let steer = 0;
    if (this.has("ArrowLeft", "KeyA")) steer -= 1;
    if (this.has("ArrowRight", "KeyD")) steer += 1;
    let throttle = this.has("ArrowUp", "KeyW");
    const brake = this.has("ArrowDown", "KeyS");
    if (this.pointer.down) {
      throttle = true;
      if (steer === 0) steer = clamp((this.pointer.x - 640) / 300, -1, 1);
      if (Math.abs(this.pointer.x - 640) < 60) steer = 0;
    }
    return { throttle, brake, steer };
  }

  itemPressed() {
    return this.has("ShiftLeft", "ShiftRight", "Space", "KeyE");
  }
}
