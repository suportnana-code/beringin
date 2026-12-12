import * as THREE from 'three';
import { settings } from './settings.js';

// All sound is synthesized with Web Audio. If public/music.mp3 or public/ambience.mp3 exist,
// they replace the generated music / ambience beds.
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21]; // major pentatonic
const ROOT = 146.83; // D3

export class AudioSys {
  constructor(camera) {
    this.camera = camera;
    this.started = false;
    this.level = 0; this.night = 0;
    this.orbs = [];
  }

  start() {
    if (this.started) { this.ctx.resume(); return; }
    this.started = true;
    const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = ctx.createGain(); this.master.connect(ctx.destination);
    this.musicBus = ctx.createGain(); this.sfxBus = ctx.createGain(); this.ambBus = ctx.createGain();
    this.reverb = ctx.createConvolver(); this.reverb.buffer = this.impulse(4.5);
    const rvGain = ctx.createGain(); rvGain.gain.value = 0.55;
    this.reverb.connect(rvGain).connect(this.master);
    this.musicBus.connect(this.master); this.musicBus.connect(this.reverb);
    this.sfxBus.connect(this.master);
    this.sfxRev = ctx.createGain(); this.sfxRev.gain.value = 0.3; this.sfxBus.connect(this.sfxRev).connect(this.reverb);
    this.ambBus.connect(this.master);
    this.noise = this.noiseBuffer();
    this.applyVolumes();
    this.buildAmbience();
    this.nextNote = ctx.currentTime + 1; this.nextRustle = 0; this.nextChirp = 0;
    this.tryFile('music.mp3', this.musicBus).then(ok => { this.fileMusic = ok; });
    this.tryFile('ambience.mp3', this.ambBus).then(ok => { if (ok) { this.fileAmb = true; this.windGain.gain.value = 0; } });
    for (const o of this.orbs) o.build();
  }

  applyVolumes() {
    if (!this.ctx) return;
    this.musicBus.gain.value = settings.music * 0.5;
    this.sfxBus.gain.value = settings.sfx;
    this.ambBus.gain.value = settings.sfx * 0.8;
  }

  async tryFile(name, bus) {
    try {
      const r = await fetch(name, { method: 'HEAD' });
      if (!r.ok || !(r.headers.get('content-type') || '').includes('audio')) return false;
      const el = new Audio(name); el.loop = true; el.crossOrigin = 'anonymous';
      this.ctx.createMediaElementSource(el).connect(bus);
      await el.play(); return true;
    } catch { return false; }
  }

  noiseBuffer() {
    const b = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }
  impulse(sec) {
    const ctx = this.ctx, len = ctx.sampleRate * sec, b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    return b;
  }
  noiseSrc() { const s = this.ctx.createBufferSource(); s.buffer = this.noise; s.loop = true; s.loopStart = Math.random(); return s; }

  buildAmbience() {
    const ctx = this.ctx;
    // Wind through leaves: filtered noise with slow gusts
    const n = this.noiseSrc();
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 500; bp.Q.value = 0.6;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0.25;
    n.connect(bp).connect(lp).connect(this.windGain).connect(this.ambBus); n.start();
    this.windFilter = bp;
    // Low drone for music bed
    this.drone = [];
    for (const f of [ROOT / 2, ROOT * 0.75, ROOT]) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.detune.value = (Math.random() - 0.5) * 8;
      const g = ctx.createGain(); g.gain.value = 0;
      o.connect(g).connect(this.musicBus); o.start();
      this.drone.push(g);
    }
  }

  setProgress(n) { this.level = n; }

  update(dt, night, camera) {
    if (!this.ctx) return;
    this.night = night;
    const ctx = this.ctx, now = ctx.currentTime;
    // listener follows camera
    const L = ctx.listener;
    camera.getWorldPosition(_p); camera.getWorldDirection(_f); _u.set(0, 1, 0).applyQuaternion(camera.getWorldQuaternion(_q));
    if (L.positionX) {
      L.positionX.value = _p.x; L.positionY.value = _p.y; L.positionZ.value = _p.z;
      L.forwardX.value = _f.x; L.forwardY.value = _f.y; L.forwardZ.value = _f.z;
      L.upX.value = _u.x; L.upY.value = _u.y; L.upZ.value = _u.z;
    } else { L.setPosition(_p.x, _p.y, _p.z); L.setOrientation(_f.x, _f.y, _f.z, _u.x, _u.y, _u.z); }

    // wind gusts, stronger higher up
    const gust = 0.5 + 0.5 * Math.sin(now * 0.13) * Math.sin(now * 0.31 + 1);
    if (!this.fileAmb) {
      this.windGain.gain.setTargetAtTime(0.12 + gust * 0.22 + Math.min(_p.y / 45, 1) * 0.15, now, 0.5);
      this.windFilter.frequency.setTargetAtTime(350 + gust * 500, now, 0.5);
    }
    // leaf rustles
    if (now > this.nextRustle) { this.nextRustle = now + 0.4 + Math.random() * 1.6 * (1.2 - gust); this.rustle(0.05 + gust * 0.1); }
    // crickets at night
    if (night > 0.25 && now > this.nextChirp) { this.nextChirp = now + 0.25 + Math.random() * 0.9; this.cricket((night - 0.25) * 0.08); }

    // music: drone + sparse pentatonic notes, fuller with every light
    if (!this.fileMusic) {
      const lv = this.level / 9;
      this.drone.forEach((g, i) => g.gain.setTargetAtTime(i === 0 ? 0.05 + lv * 0.04 : lv > i * 0.3 ? 0.03 : 0, now, 2));
      if (now > this.nextNote) {
        const gap = THREE.MathUtils.lerp(5.5, 1.4, lv);
        this.nextNote = now + gap * (0.6 + Math.random() * 0.8);
        const voices = 1 + Math.floor(this.level / 3);
        for (let v = 0; v < voices; v++) {
          const deg = SCALE[Math.floor(Math.random() * SCALE.length)];
          this.pluck(ROOT * Math.pow(2, deg / 12) * (v === 2 ? 2 : 1), now + v * 0.18, 0.05 + lv * 0.03, v % 2 ? 'triangle' : 'sine');
        }
      }
    }
    for (const o of this.orbs) o.update();
  }

  pluck(freq, when, vol, type = 'sine', dur = 4) {
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(vol, when + 0.4); g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    o.connect(g).connect(this.musicBus); o.start(when); o.stop(when + dur + 0.1);
  }

  burst({ dur = 0.1, freq = 1000, q = 1, type = 'bandpass', vol = 0.3, bus = this.sfxBus, attack = 0.005 }) {
    const ctx = this.ctx, now = ctx.currentTime, s = this.noiseSrc(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(vol, now + attack); g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    s.connect(f).connect(g).connect(bus); s.start(now, Math.random()); s.stop(now + dur + 0.05);
  }

  rustle(v) { if (!this.fileAmb) this.burst({ dur: 0.25 + Math.random() * 0.4, freq: 3000 + Math.random() * 3000, q: 0.7, vol: v, bus: this.ambBus, attack: 0.08 }); }

  cricket(v) {
    const ctx = this.ctx, now = ctx.currentTime, f = 4200 + Math.random() * 600;
    for (let i = 0; i < 3; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner();
      o.frequency.value = f; p.pan.value = Math.random() * 2 - 1;
      const t = now + i * 0.06;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.01); g.gain.linearRampToValueAtTime(0, t + 0.04);
      o.connect(g).connect(p).connect(this.ambBus); o.start(t); o.stop(t + 0.05);
    }
  }

  footstep(surface, run) {
    if (!this.ctx) return;
    const v = run ? 0.35 : 0.22;
    if (surface === 'wood') {
      // hollow knock
      const ctx = this.ctx, now = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.setValueAtTime(190 + Math.random() * 40, now); o.frequency.exponentialRampToValueAtTime(90, now + 0.08);
      g.gain.setValueAtTime(v, now); g.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
      o.connect(g).connect(this.sfxBus); o.start(now); o.stop(now + 0.15);
      this.burst({ dur: 0.05, freq: 1800, q: 2, vol: v * 0.4 });
    } else {
      // soft grass crunch
      this.burst({ dur: 0.14, freq: 1400 + Math.random() * 600, q: 0.8, vol: v * 0.8, attack: 0.01 });
      this.burst({ dur: 0.08, freq: 300, q: 1, type: 'lowpass', vol: v * 0.6 });
    }
  }
  land(surface, v) { if (this.ctx) { this.footstep(surface, true); this.burst({ dur: 0.25, freq: 200, type: 'lowpass', vol: Math.min(0.6, v * 0.05) }); } }
  climb(dt) {
    if (!this.ctx) return;
    this.climbAcc = (this.climbAcc || 0) + dt;
    if (this.climbAcc > 0.28) { this.climbAcc = 0; this.burst({ dur: 0.22, freq: 700 + Math.random() * 500, q: 1.5, vol: 0.18, attack: 0.04 }); }
  }
  scrape(v = 0.18) { if (this.ctx) this.burst({ dur: 0.2, freq: 800 + Math.random() * 400, q: 1.5, vol: v, attack: 0.03 }); }

  chime() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [0, 4, 7, 12, 16].forEach((d, i) => {
      const f = ROOT * 4 * Math.pow(2, (SCALE[(this.level + i) % SCALE.length] + d * 0) / 12);
      const o = this.ctx.createOscillator(), o2 = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.frequency.value = f; o2.frequency.value = f * 2.76; // bell partial
      const t = now + i * 0.11;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.12, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.5);
      const g2 = this.ctx.createGain(); g2.gain.value = 0.25;
      o.connect(g); o2.connect(g2).connect(g); g.connect(this.sfxBus); g.connect(this.reverb);
      o.start(t); o2.start(t); o.stop(t + 3.6); o2.stop(t + 3.6);
    });
  }

  finale() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [0, 7, 12, 16, 19, 24].forEach((d, i) => this.pluck(ROOT * Math.pow(2, d / 12), now + i * 0.6, 0.06, 'triangle', 9));
  }

  // Positional hum so hidden lights can be found by ear.
  createOrbHum(obj, i) {
    const self = this;
    const h = {
      active: true, built: false,
      build() {
        const ctx = self.ctx;
        this.panner = new PannerNode(ctx, { panningModel: 'HRTF', distanceModel: 'exponential', refDistance: 2, rolloffFactor: 1.1, maxDistance: 80 });
        const f = ROOT * 2 * Math.pow(2, SCALE[(i * 3) % SCALE.length] / 12);
        this.g = ctx.createGain(); this.g.gain.value = this.active ? 0.09 : 0;
        const o = ctx.createOscillator(); o.frequency.value = f;
        const o2 = ctx.createOscillator(); o2.frequency.value = f * 1.5; const g2 = ctx.createGain(); g2.gain.value = 0.3;
        const lfo = ctx.createOscillator(); lfo.frequency.value = 0.4 + i * 0.07; const lg = ctx.createGain(); lg.gain.value = 0.04;
        const trem = ctx.createGain(); trem.gain.value = 0.06;
        lfo.connect(lg).connect(trem.gain);
        o.connect(trem); o2.connect(g2).connect(trem); trem.connect(this.g).connect(this.panner).connect(self.sfxBus);
        o.start(); o2.start(); lfo.start();
        this.built = true;
      },
      setActive(a) { this.active = a; if (this.built) this.g.gain.setTargetAtTime(a ? 0.09 : 0, self.ctx.currentTime, 0.5); },
      update() {
        if (!this.built) return;
        obj.getWorldPosition(_p);
        this.panner.positionX.value = _p.x; this.panner.positionY.value = _p.y; this.panner.positionZ.value = _p.z;
      },
    };
    this.orbs.push(h);
    if (this.started) h.build();
    return h;
  }
}
const _p = new THREE.Vector3(), _f = new THREE.Vector3(), _u = new THREE.Vector3(), _q = new THREE.Quaternion();
