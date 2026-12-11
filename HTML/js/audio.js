/* ==========================================================================
   IRON VEIL — procedural WebAudio sound design (no samples)
   ========================================================================== */
(function () {
  'use strict';
  const { clamp } = window.IV;

  class AudioSystem {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.sfx = null;
      this.ambient = null;
      this.volume = 0.7;
      this.listener = { x: 0, y: 0, z: 0 };
      this.right = { x: 1, y: 0, z: 0 };
      this.forward = { x: 0, y: 0, z: -1 };
      this.noiseBuffer = null;
      this.ambientStarted = false;
    }

    init() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume();
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.volume;
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.knee.value = 18;
        comp.ratio.value = 5;
        comp.attack.value = 0.004;
        comp.release.value = 0.22;
        this.master.connect(comp);
        comp.connect(this.ctx.destination);
        this.sfx = this.ctx.createGain();
        this.sfx.gain.value = 0.9;
        this.sfx.connect(this.master);
        const len = Math.floor(this.ctx.sampleRate * 2);
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        this.noiseBuffer = buf;
        this.startAmbience();
      } catch (e) {
        console.warn('Audio unavailable', e);
      }
    }

    setVolume(v) {
      this.volume = clamp(v, 0, 1);
      if (this.master) this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
    }
    setListener(pos, forward, right) {
      this.listener = { x: pos.x, y: pos.y, z: pos.z };
      this.forward = forward;
      this.right = right;
    }

    spatial(pos) {
      if (!pos) return { gain: 1, pan: 0, dist: 0 };
      const dx = pos.x - this.listener.x, dy = pos.y - this.listener.y, dz = pos.z - this.listener.z;
      const dist = Math.hypot(dx, dy, dz);
      const inv = dist > 0.001 ? 1 / dist : 0;
      const pan = clamp((dx * this.right.x + dz * this.right.z) * inv, -1, 1) * 0.82;
      const gain = 1 / (1 + dist * 0.055 + dist * dist * 0.0011);
      return { gain, pan, dist };
    }

    now() { return this.ctx ? this.ctx.currentTime : 0; }

    startAmbience() {
      if (this.ambientStarted || !this.ctx) return;
      this.ambientStarted = true;
      const ctx = this.ctx;
      this.ambient = ctx.createGain();
      this.ambient.gain.value = 0.0;
      this.ambient.connect(this.master);
      this.ambient.gain.setTargetAtTime(0.15, ctx.currentTime, 2.5);
      const o1 = ctx.createOscillator();
      o1.type = 'sine'; o1.frequency.value = 42;
      const o2 = ctx.createOscillator();
      o2.type = 'triangle'; o2.frequency.value = 63;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 160;
      const g = ctx.createGain(); g.gain.value = 0.18;
      o1.connect(lp); o2.connect(lp); lp.connect(g); g.connect(this.ambient);
      o1.start(); o2.start();
      // distant wind / ventilation noise
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer; src.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = 380; bp.Q.value = 0.6;
      const ng = ctx.createGain(); ng.gain.value = 0.045;
      src.connect(bp); bp.connect(ng); ng.connect(this.ambient);
      src.start();
    }

    connectSpatial(node, pan, gain) {
      const p = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
      const g = this.ctx.createGain();
      g.gain.value = gain;
      if (p) {
        p.pan.value = pan;
        node.connect(p); p.connect(g);
      } else {
        node.connect(g);
      }
      g.connect(this.sfx);
      return g;
    }

    noise(dur, gain, filterType, freq, q, pan = 0, pos = null, freqEnd = null) {
      if (!this.ctx) return;
      const sp = pos ? this.spatial(pos) : { gain: 1, pan: 0, dist: 0 };
      if (pos && sp.dist > 95) return;
      const t = this.now();
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.playbackRate.value = 0.9 + Math.random() * 0.2;
      const f = this.ctx.createBiquadFilter();
      f.type = filterType; f.frequency.value = freq; f.Q.value = q;
      if (freqEnd) f.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t + dur);
      const g = this.ctx.createGain();
      const peak = gain * sp.gain;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f); f.connect(g);
      this.connectSpatial(g, pan || sp.pan, 1);
      src.start(t); src.stop(t + dur + 0.02);
    }

    tone(freq, endFreq, dur, gain, type = 'sine', pan = 0, pos = null, delay = 0) {
      if (!this.ctx) return;
      const sp = pos ? this.spatial(pos) : { gain: 1, pan: 0, dist: 0 };
      if (pos && sp.dist > 95) return;
      const t = this.now() + delay;
      const o = this.ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      if (endFreq) o.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain * sp.gain), t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      this.connectSpatial(g, pan || sp.pan, 1);
      o.start(t); o.stop(t + dur + 0.02);
    }

    shot(type, pos, isPlayer) {
      if (!this.ctx) return;
      const sp = pos ? this.spatial(pos) : { gain: 1, pan: 0, dist: 0 };
      if (pos && sp.dist > 110) return;
      const near = isPlayer ? 1 : Math.max(0.18, sp.gain * 1.15);
      switch (type) {
        case 'shotgun':
          this.noise(0.20, 0.55 * near, 'lowpass', 2100, 0.7, sp.pan, pos, 220);
          this.tone(95, 38, 0.24, 0.55 * near, 'square', sp.pan, pos);
          this.noise(0.12, 0.16 * near, 'highpass', 3400, 0.5, sp.pan, pos);
          break;
        case 'dmr':
          this.noise(0.17, 0.44 * near, 'bandpass', 1750, 0.8, sp.pan, pos, 500);
          this.tone(150, 52, 0.18, 0.42 * near, 'sawtooth', sp.pan, pos);
          break;
        case 'smg':
          this.noise(0.065, 0.30 * near, 'bandpass', 2200, 1.1, sp.pan, pos, 1300);
          this.tone(170, 72, 0.07, 0.22 * near, 'square', sp.pan, pos);
          break;
        case 'pistol':
          this.noise(0.085, 0.32 * near, 'bandpass', 1900, 0.8, sp.pan, pos, 900);
          this.tone(190, 70, 0.09, 0.28 * near, 'triangle', sp.pan, pos);
          break;
        case 'enemy':
          this.noise(0.09, 0.28 * near, 'bandpass', 1500, 1.0, sp.pan, pos, 700);
          this.tone(145, 60, 0.08, 0.2 * near, 'sawtooth', sp.pan, pos);
          break;
        default:
          this.noise(0.085, 0.38 * near, 'bandpass', 2100, 0.9, sp.pan, pos, 900);
          this.tone(165, 62, 0.09, 0.32 * near, 'sawtooth', sp.pan, pos);
          this.noise(0.035, 0.10 * near, 'highpass', 4200, 0.4, sp.pan, pos);
      }
    }

    explosion(pos) {
      if (!this.ctx) return;
      const sp = this.spatial(pos);
      this.noise(0.9, 0.9, 'lowpass', 900, 0.6, sp.pan, pos, 90);
      this.tone(72, 24, 0.8, 0.8, 'sine', sp.pan, pos);
      this.tone(140, 40, 0.35, 0.3, 'sawtooth', sp.pan, pos);
      this.noise(0.25, 0.35, 'highpass', 2800, 0.4, sp.pan, pos);
    }

    flashbang(pos) {
      if (!this.ctx) return;
      const sp = pos ? this.spatial(pos) : { gain: 1, pan: 0, dist: 0 };
      this.noise(0.32, 0.55, 'highpass', 2600, 0.5, sp.pan, pos, 6500);
      this.tone(3100, 2400, 1.9, 0.07, 'sine', sp.pan, pos);
      this.tone(4200, 3600, 1.2, 0.045, 'sine', sp.pan, pos, 0.06);
      this.noise(0.5, 0.12, 'bandpass', 4200, 0.8, sp.pan, pos);
    }

    reload(stage = 0) {
      if (!this.ctx) return;
      const t = stage === 0 ? 900 : (stage === 1 ? 1300 : 700);
      this.noise(0.035, 0.12, 'bandpass', t, 5, 0, null);
      this.tone(120, 60, 0.05, 0.08, 'square', 0, null, 0.04);
    }
    empty() {
      this.noise(0.03, 0.1, 'highpass', 3000, 3);
      this.tone(520, 300, 0.04, 0.05, 'square');
    }
    hit(head) {
      if (!this.ctx) return;
      this.tone(head ? 1650 : 1100, head ? 1450 : 820, 0.06, head ? 0.14 : 0.08, 'sine');
      if (head) this.tone(2300, 2100, 0.11, 0.06, 'sine');
    }
    hurt() {
      if (!this.ctx) return;
      this.noise(0.16, 0.18, 'lowpass', 500, 0.8);
      this.tone(90, 50, 0.18, 0.15, 'triangle');
    }
    whiz(pos) {
      if (!this.ctx) return;
      const sp = this.spatial(pos);
      if (sp.dist > 18) return;
      this.noise(0.08, 0.11 * (1 - sp.dist / 18), 'bandpass', 2600 + Math.random() * 1200, 5, sp.pan, pos, 900);
    }
    impact(pos) {
      if (!this.ctx) return;
      const sp = this.spatial(pos);
      if (sp.dist > 40) return;
      this.noise(0.045, 0.08, 'bandpass', 1700 + Math.random() * 900, 3, sp.pan, pos);
    }
    step(sprint) {
      if (!this.ctx) return;
      this.noise(0.055, sprint ? 0.075 : 0.045, 'lowpass', 260 + Math.random() * 80, 1.2);
    }
    pickup() {
      if (!this.ctx) return;
      this.tone(620, 940, 0.09, 0.10, 'sine');
      this.tone(940, 1250, 0.11, 0.07, 'sine', 0, null, 0.07);
    }
    slide() {
      if (!this.ctx) return;
      this.noise(0.42, 0.16, 'bandpass', 620, 0.9, 0, null, 180);
      this.tone(105, 55, 0.34, 0.08, 'triangle');
    }
    grenadeBounce(pos) {
      if (!this.ctx) return;
      const sp = this.spatial(pos);
      if (sp.dist > 40) return;
      this.tone(420 + Math.random() * 180, 220, 0.06, 0.06, 'triangle', sp.pan, pos);
    }
    ui() {
      if (!this.ctx) return;
      this.tone(720, 900, 0.045, 0.05, 'sine');
    }
    spawn() {
      if (!this.ctx) return;
      this.tone(180, 420, 0.25, 0.09, 'sine');
      this.tone(360, 720, 0.3, 0.05, 'triangle', 0, null, 0.06);
    }
    death() {
      if (!this.ctx) return;
      this.tone(220, 55, 0.6, 0.13, 'sawtooth');
      this.noise(0.35, 0.12, 'lowpass', 420, 0.8);
    }
  }

  window.IV.AudioSystem = AudioSystem;
})();
