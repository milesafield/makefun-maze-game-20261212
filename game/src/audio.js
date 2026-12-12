// audio.js — every sound in Lantern Maze is synthesised with WebAudio.
// No audio files: short oscillator and noise envelopes only.

export class LanternAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.master = null;
  }

  // Browsers only allow audio after a user gesture, so the context is
  // created lazily on the first click or key press.
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return false;
    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    return true;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.5;
  }

  tone(freq, { type = 'sine', dur = 0.15, delay = 0, vol = 0.3, slideTo = null } = {}) {
    if (this.muted || !this.ensure()) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  noise({ dur = 0.12, delay = 0, vol = 0.18, freq = 900 } = {}) {
    if (this.muted || !this.ensure()) return;
    const t0 = this.ctx.currentTime + delay;
    const length = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    const gain = this.ctx.createGain();
    gain.gain.value = vol;
    source.connect(filter).connect(gain).connect(this.master);
    source.start(t0);
  }

  step() {
    this.noise({ dur: 0.05, vol: 0.05, freq: 420 + Math.random() * 160 });
  }

  pickupKey() {
    this.tone(880, { type: 'triangle', dur: 0.14, vol: 0.28 });
    this.tone(1318, { type: 'triangle', dur: 0.22, delay: 0.09, vol: 0.28 });
  }

  pickupOil() {
    this.tone(520, { type: 'sine', dur: 0.18, vol: 0.24, slideTo: 780 });
  }

  unlock() {
    this.noise({ dur: 0.09, vol: 0.22, freq: 2400 });
    this.tone(196, { type: 'square', dur: 0.16, delay: 0.08, vol: 0.14 });
    this.tone(392, { type: 'triangle', dur: 0.3, delay: 0.2, vol: 0.26 });
    this.tone(587, { type: 'triangle', dur: 0.36, delay: 0.32, vol: 0.24 });
  }

  locked() {
    this.tone(160, { type: 'square', dur: 0.12, vol: 0.12 });
    this.tone(140, { type: 'square', dur: 0.14, delay: 0.11, vol: 0.12 });
  }

  alert() {
    this.tone(1175, { type: 'sawtooth', dur: 0.11, vol: 0.1, slideTo: 1568 });
  }

  caught() {
    this.tone(392, { type: 'sawtooth', dur: 0.35, vol: 0.2, slideTo: 110 });
    this.noise({ dur: 0.25, vol: 0.16, freq: 300 });
  }

  levelClear() {
    const notes = [523, 659, 784, 1047];
    notes.forEach((freq, i) =>
      this.tone(freq, { type: 'triangle', dur: 0.34, delay: i * 0.13, vol: 0.27 }));
    this.tone(1319, { type: 'sine', dur: 0.6, delay: 0.55, vol: 0.22 });
  }

  gameOver() {
    const notes = [440, 349, 262, 196];
    notes.forEach((freq, i) =>
      this.tone(freq, { type: 'triangle', dur: 0.42, delay: i * 0.22, vol: 0.24 }));
  }

  uiClick() {
    this.tone(660, { type: 'triangle', dur: 0.07, vol: 0.16 });
  }
}
