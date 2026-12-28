// Synthesised crowd ambience, Cheer roar and La Ola swell using the Web Audio
// API. No audio files: everything is filtered noise shaped by gain envelopes.
// The AudioContext is only created after a user gesture (the Sound button).

export class CrowdAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.enabled = false;
    this.supported = typeof window !== 'undefined' && Boolean(window.AudioContext || window.webkitAudioContext);
  }

  ensureContext() {
    if (!this.supported) return null;
    if (this.ctx) return this.ctx;

    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = new AC();
    this.ctx = ctx;

    // Master gain (faded in/out by setEnabled).
    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    this.master = master;

    // 4 seconds of brown-ish noise, looped.
    const length = Math.floor(ctx.sampleRate * 4);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    }
    this.noiseBuffer = buffer;

    // Layer 1: low stadium wash.
    const src1 = ctx.createBufferSource();
    src1.buffer = buffer;
    src1.loop = true;
    const bp1 = ctx.createBiquadFilter();
    bp1.type = 'bandpass';
    bp1.frequency.value = 420;
    bp1.Q.value = 0.45;
    const g1 = ctx.createGain();
    g1.gain.value = 0.52;
    src1.connect(bp1).connect(g1).connect(master);
    src1.start();
    const slow = ctx.createOscillator();
    slow.frequency.value = 0.06;
    const slowG = ctx.createGain();
    slowG.gain.value = 0.12;
    slow.connect(slowG).connect(g1.gain);
    slow.start();

    // Layer 2: brighter crowd murmur, gently breathing.
    const src2 = ctx.createBufferSource();
    src2.buffer = buffer;
    src2.loop = true;
    src2.playbackRate.value = 1.7;
    const bp2 = ctx.createBiquadFilter();
    bp2.type = 'bandpass';
    bp2.frequency.value = 1100;
    bp2.Q.value = 0.7;
    const g2 = ctx.createGain();
    g2.gain.value = 0.15;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.09;
    const lfoG = ctx.createGain();
    lfoG.gain.value = 0.065;
    lfo.connect(lfoG).connect(g2.gain);
    lfo.start();
    src2.connect(bp2).connect(g2).connect(master);
    src2.start();

    return ctx;
  }

  async setEnabled(on) {
    if (on && !this.supported) return false;
    const ctx = on ? this.ensureContext() : this.ctx;
    if (!ctx) {
      this.enabled = false;
      return false;
    }
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Ignore: the browser will stay silent until the next gesture.
      }
    }
    const now = ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(on ? 0.5 : 0.0001, now, 0.22);
    this.enabled = on;
    return on;
  }

  noiseBurst({ duration, type = 'bandpass', f0, f1, q = 0.6, gain, attack = 0.15, release = 1.0, flutter = 5.2, flutterDepth = 0.1 }) {
    if (!this.enabled || !this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(f0, now);
    filter.frequency.linearRampToValueAtTime(f1, now + duration * 0.35);
    filter.frequency.linearRampToValueAtTime(f0 * 0.85, now + duration);

    const g = ctx.createGain();
    const sustainEnd = Math.max(now + attack + 0.05, now + duration - release);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gain, now + attack);
    g.gain.setValueAtTime(gain, sustainEnd);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    const lfo = ctx.createOscillator();
    lfo.frequency.value = flutter;
    const lfoG = ctx.createGain();
    lfoG.gain.value = gain * flutterDepth;
    lfo.connect(lfoG).connect(g.gain);
    lfo.start(now);
    lfo.stop(now + duration + 0.05);

    src.connect(filter).connect(g).connect(this.master);
    src.start(now);
    src.stop(now + duration + 0.05);
  }

  cheer() {
    if (!this.enabled) return;
    // Rising roar + low rumble + bright upper layer.
    this.noiseBurst({ duration: 3.7, f0: 420, f1: 1050, q: 0.5, gain: 0.4, attack: 0.18, release: 1.5, flutter: 5.6, flutterDepth: 0.1 });
    this.noiseBurst({ duration: 3.3, type: 'lowpass', f0: 220, f1: 300, q: 0.3, gain: 0.3, attack: 0.25, release: 1.4, flutter: 3.1, flutterDepth: 0.14 });
    this.noiseBurst({ duration: 2.5, f0: 1600, f1: 2150, q: 1.1, gain: 0.065, attack: 0.3, release: 1.2, flutter: 7.1, flutterDepth: 0.18 });
  }

  ola() {
    if (!this.enabled || !this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const dur = 4.8;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 0.55;
    filter.frequency.setValueAtTime(380, now);
    filter.frequency.linearRampToValueAtTime(980, now + dur * 0.55);
    filter.frequency.linearRampToValueAtTime(520, now + dur);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.32, now + 1.0);
    g.gain.setValueAtTime(0.32, now + 1.0);
    g.gain.linearRampToValueAtTime(0.06, now + dur * 0.55);
    g.gain.linearRampToValueAtTime(0.34, now + dur * 0.8);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur + 0.5);

    const lfo = ctx.createOscillator();
    lfo.frequency.value = 2.1;
    const lfoG = ctx.createGain();
    lfoG.gain.value = 0.1;
    lfo.connect(lfoG).connect(g.gain);
    lfo.start(now);
    lfo.stop(now + dur + 0.6);

    src.connect(filter).connect(g).connect(this.master);
    src.start(now);
    src.stop(now + dur + 0.6);

    this.noiseBurst({ duration: 1.5, f0: 700, f1: 1400, q: 0.6, gain: 0.15, attack: 0.6, release: 0.65, flutter: 4.2, flutterDepth: 0.12 });
  }

  /** Simple shaped oscillator tone used for horns and whistles. */
  _tone({ freq, freqEnd = freq, duration = 0.25, gain = 0.1, type = 'sine', attack = 0.01, release = 0.05, delay = 0 }) {
    if (!this.enabled || !this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (freqEnd !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), now + attack);
    g.gain.setValueAtTime(gain, now + Math.max(attack, duration - release));
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g).connect(this.master);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  /** Stadium horn after a goal. */
  goalHorn() {
    if (!this.enabled) return;
    this._tone({ freq: 196, freqEnd: 185, duration: 1.5, gain: 0.16, type: 'triangle', attack: 0.05, release: 0.4 });
    this._tone({ freq: 246.9, freqEnd: 233, duration: 1.5, gain: 0.11, type: 'triangle', attack: 0.05, release: 0.4 });
    this._tone({ freq: 98, freqEnd: 92, duration: 1.45, gain: 0.15, type: 'sine', attack: 0.06, release: 0.4 });
    this._tone({ freq: 293.7, freqEnd: 277, duration: 1.3, gain: 0.055, type: 'triangle', attack: 0.08, release: 0.4, delay: 0.12 });
  }

  /** Referee whistle: short for half-time / restarts, long for full-time. */
  whistle(long = false) {
    if (!this.enabled) return;
    if (long) {
      this._tone({ freq: 2350, freqEnd: 2250, duration: 1.15, gain: 0.075, attack: 0.03, release: 0.25 });
      this._tone({ freq: 2740, freqEnd: 2660, duration: 1.15, gain: 0.035, attack: 0.03, release: 0.25 });
      this._tone({ freq: 2350, freqEnd: 2200, duration: 0.45, gain: 0.075, attack: 0.02, release: 0.2, delay: 1.2 });
    } else {
      this._tone({ freq: 2300, freqEnd: 2240, duration: 0.32, gain: 0.065, attack: 0.02, release: 0.1 });
      this._tone({ freq: 2700, freqEnd: 2620, duration: 0.3, gain: 0.03, attack: 0.02, release: 0.1 });
    }
  }

  /** Short crowd "ooh" after a near miss or save. */
  ooh() {
    if (!this.enabled) return;
    this.noiseBurst({ duration: 0.9, f0: 520, f1: 900, q: 0.7, gain: 0.17, attack: 0.12, release: 0.55, flutter: 6.3, flutterDepth: 0.16 });
  }
}
