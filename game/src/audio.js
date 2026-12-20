// All sound is synthesised in the browser: a puttering engine whose pitch
// follows the throttle, wind that rises with speed, a post-office chime
// when a job is done, and the soft thud of a parcel finding the raft.
// Nothing is loaded from anywhere; there are no audio files at all.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
    this.stallTimer = 0;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const ctx = this.ctx;

    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, pitch from throttle.
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    filter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 55;
    const sub = ctx.createOscillator();
    sub.type = 'square';
    sub.frequency.value = 28;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.5;
    this.engineOsc.connect(filter);
    sub.connect(subGain);
    subGain.connect(filter);
    this.engineOsc.start();
    sub.start();
    this.engineSub = sub;
    this.engineFilter = filter;

    // Wind: looping filtered noise.
    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noise;
    windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    windSrc.connect(windFilter);
    windFilter.connect(this.windGain);
    this.windGain.connect(this.master);
    windSrc.start();
    this.noiseBuffer = noise;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.8;
  }

  update(plane, flying, dt) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = flying ? 42 + plane.throttle * 88 + plane.speed * 0.25 : 0;
    this.engineOsc.frequency.setTargetAtTime(Math.max(rpm, 1), t, 0.08);
    this.engineSub.frequency.setTargetAtTime(Math.max(rpm / 2, 1), t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(300 + plane.throttle * 900, t, 0.1);
    this.engineGain.gain.setTargetAtTime(flying ? 0.05 + plane.throttle * 0.075 : 0, t, 0.12);
    this.windGain.gain.setTargetAtTime(
      flying && !plane.onGround ? Math.min(0.14, plane.speed / 700) : 0.012, t, 0.2);
    if (flying && plane.stalled) {
      this.stallTimer -= dt;
      if (this.stallTimer <= 0) {
        this.stallTimer = 0.55;
        this.tone(880, 0.12, 'square', 0.045);
      }
    }
  }

  tone(freq, seconds, type = 'sine', volume = 0.12, when = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const start = ctx.currentTime + when;
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(start);
    osc.stop(start + seconds + 0.05);
  }

  noiseBurst(seconds, volume, freq) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + seconds);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start();
    src.stop(ctx.currentTime + seconds + 0.05);
  }

  chime() {
    this.tone(659, 0.35, 'sine', 0.14);
    this.tone(880, 0.45, 'sine', 0.14, 0.11);
    this.tone(1318, 0.6, 'sine', 0.1, 0.22);
  }

  ring() {
    this.tone(1046, 0.3, 'triangle', 0.16);
    this.tone(1568, 0.5, 'triangle', 0.12, 0.09);
  }

  drop() {
    this.tone(520, 0.5, 'sine', 0.07);
    if (!this.ctx) return;
    // A falling whistle as the parcel goes.
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const t = this.ctx.currentTime;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(900, t);
    osc.frequency.exponentialRampToValueAtTime(320, t + 0.8);
    gain.gain.setValueAtTime(0.05, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.85);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.9);
  }

  thud() { this.noiseBurst(0.28, 0.32, 240); }
  splash() { this.noiseBurst(0.9, 0.3, 1100); }
  clunk() { this.tone(140, 0.16, 'square', 0.1); this.noiseBurst(0.12, 0.14, 500); }
  fanfare() {
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.55, 'triangle', 0.15, i * 0.16));
    this.tone(1318, 1.1, 'triangle', 0.14, 0.68);
  }
}
