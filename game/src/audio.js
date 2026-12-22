// Procedural WebAudio sound: engine hum that follows the player's speed,
// countdown beeps, item jingles, thuds and a finish fanfare. Everything is
// synthesized from oscillators — no audio files — and the context only
// starts after the first user interaction, as browsers require.

export class Sfx {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
  }

  /** Create/resume the context. Call from a click or key press. */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(this.ctx.destination);
      // Engine: a sawtooth through a lowpass, pitch set per frame.
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = "sawtooth";
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = "lowpass";
      this.engineFilter.frequency.value = 700;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(this.engineFilter).connect(this.engineGain).connect(this.master);
      this.engineOsc.start();
    }
    if (this.ctx.state === "suspended") this.ctx.resume();
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.5;
  }

  /** speedFrac 0..1.2, racing whether the engine should be audible. */
  engine(speedFrac, racing) {
    if (!this.ctx || !this.engineOsc) return;
    const t = this.ctx.currentTime;
    const freq = 55 + Math.abs(speedFrac) * 165;
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.05);
    this.engineFilter.frequency.setTargetAtTime(500 + Math.abs(speedFrac) * 1400, t, 0.05);
    this.engineGain.gain.setTargetAtTime(racing ? 0.055 : 0, t, 0.09);
  }

  tone(freq, dur, { type = "sine", vol = 0.22, slideTo = null, delay = 0 } = {}) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  countBeep(final) {
    this.tone(final ? 880 : 440, final ? 0.5 : 0.22, { type: "square", vol: 0.16 });
  }

  pickup() {
    [660, 880, 1320].forEach((f, i) => this.tone(f, 0.14, { type: "triangle", vol: 0.2, delay: i * 0.06 }));
  }

  boost() {
    this.tone(220, 0.55, { type: "sawtooth", vol: 0.14, slideTo: 990 });
  }

  shield() {
    this.tone(520, 0.4, { type: "sine", vol: 0.2, slideTo: 1040 });
  }

  slip() {
    this.tone(900, 0.45, { type: "sine", vol: 0.2, slideTo: 180 });
  }

  thud() {
    this.tone(90, 0.18, { type: "sine", vol: 0.32, slideTo: 45 });
  }

  lap() {
    [784, 988].forEach((f, i) => this.tone(f, 0.18, { type: "triangle", vol: 0.2, delay: i * 0.1 }));
  }

  fanfare(win) {
    const notes = win ? [523, 659, 784, 1047, 784, 1047] : [392, 370, 349, 311];
    notes.forEach((f, i) => this.tone(f, 0.32, { type: "triangle", vol: 0.24, delay: i * 0.17 }));
  }

  click() {
    this.tone(700, 0.07, { type: "triangle", vol: 0.15 });
  }
}
