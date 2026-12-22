// Tiny WebAudio synth: engine hum, pickups, boosts, countdown and fanfare.
// No audio files, so the game plays fully offline. Created on first input.
export class Sound {
  constructor() { this.ctx = null; this.muted = false; this.engine = null; }
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
  }
  tone(freq, dur, type = 'sine', vol = 0.2, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }
  noise(dur, vol = 0.15, freq = 900) {
    if (!this.ctx || this.muted) return;
    const n = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq;
    const g = this.ctx.createGain(); g.gain.value = vol;
    src.connect(f); f.connect(g); g.connect(this.master); src.start();
  }
  pickup() { [660, 880, 1320].forEach((f, i) => this.tone(f, 0.12, 'triangle', 0.18, null, i * 0.06)); }
  boost() { this.noise(0.5, 0.22, 1400); this.tone(300, 0.45, 'sawtooth', 0.08, 900); }
  bump() { this.tone(110, 0.15, 'square', 0.16, 60); this.noise(0.12, 0.12, 300); }
  spin() { this.tone(900, 0.5, 'sine', 0.16, 200); }
  beep(final) { this.tone(final ? 1046 : 523, final ? 0.5 : 0.18, 'square', 0.14); }
  fanfare() { [523, 659, 784, 1046, 784, 1046].forEach((f, i) => this.tone(f, 0.28, 'triangle', 0.2, null, i * 0.14)); }
  engineStart() {
    if (!this.ctx || this.engine) return;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = 'sawtooth'; o.frequency.value = 70; g.gain.value = 0.0;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500;
    o.connect(f); f.connect(g); g.connect(this.master); o.start();
    this.engine = { o, g };
  }
  engineSet(speed01, racing) {
    if (!this.engine) return;
    const t = this.ctx.currentTime;
    this.engine.o.frequency.setTargetAtTime(65 + speed01 * 165, t, 0.08);
    this.engine.g.gain.setTargetAtTime(this.muted || !racing ? 0 : 0.035 + speed01 * 0.03, t, 0.1);
  }
}
