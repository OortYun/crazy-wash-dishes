/**
 * 3D 饭店养成洗碗音效引擎（零外部音频文件，浏览器/手机微信即开即响）
 */

import { storageGet, storageSet } from './platform.js';

const DING_NOTES = [587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];

class TycoonAudio {
  constructor() {
    this.ctx = null;
    this.muted = Boolean(storageGet('wd3d_muted', false));
    this.lastPickup = 0;
    this.lastCash = 0;
  }

  _ensure() {
    if (this.muted) return null;
    if (!this.ctx) {
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (Ctx) this.ctx = new Ctx();
      } catch {
        return null;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
    storageSet('wd3d_muted', this.muted);
    if (!this.muted) this.playCash();
    return this.muted;
  }

  _tone({ freq = 440, endFreq = null, dur = 0.09, type = 'sine', gain = 0.08, delay = 0 }) {
    const ctx = this._ensure();
    if (!ctx) return;
    try {
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + dur);
      }
      amp.gain.setValueAtTime(0.0001, now);
      amp.gain.linearRampToValueAtTime(gain, now + 0.006);
      amp.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(amp);
      amp.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    } catch {
      // ignore
    }
  }

  playPickup(stackCount = 1) {
    const now = Date.now();
    if (now - this.lastPickup < 55) return;
    this.lastPickup = now;
    const f = 360 + Math.min(12, stackCount) * 32;
    this._tone({ freq: f, endFreq: f * 1.35, dur: 0.065, type: 'triangle', gain: 0.075 });
  }

  playWashDing(streak = 1) {
    const f = DING_NOTES[(streak - 1) % DING_NOTES.length];
    this._tone({ freq: f, dur: 0.14, type: 'sine', gain: 0.09 });
    this._tone({ freq: f * 2, dur: 0.12, type: 'triangle', gain: 0.04, delay: 0.02 });
  }

  playSlapBoost() {
    this._tone({ freq: 260, endFreq: 110, dur: 0.07, type: 'triangle', gain: 0.09 });
    this._tone({ freq: 720, endFreq: 1120, dur: 0.06, type: 'sine', gain: 0.05, delay: 0.015 });
  }

  playHandScrub(mode = 'hand') {
    const now = Date.now();
    if (now - (this.lastScrubAt || 0) < 75) return;
    this.lastScrubAt = now;
    if (mode === 'steel') {
      this._tone({ freq: 1850 + Math.random() * 450, endFreq: 1100, dur: 0.045, type: 'sawtooth', gain: 0.035 });
    } else if (mode === 'hose') {
      this._tone({ freq: 1100 + Math.random() * 300, endFreq: 1650, dur: 0.055, type: 'triangle', gain: 0.04 });
    } else if (mode === 'sponge') {
      this._tone({ freq: 520 + Math.random() * 180, endFreq: 860, dur: 0.048, type: 'sine', gain: 0.045 });
    } else {
      // 徒手搓瓷盘咯吱声
      this._tone({ freq: 640 + Math.random() * 200, endFreq: 960, dur: 0.04, type: 'triangle', gain: 0.042 });
    }
  }

  playCash() {
    const now = Date.now();
    if (now - this.lastCash < 65) return;
    this.lastCash = now;
    this._tone({ freq: 987.77, dur: 0.08, type: 'sine', gain: 0.08 });
    this._tone({ freq: 1318.51, dur: 0.14, type: 'triangle', gain: 0.08, delay: 0.045 });
  }

  playBuildUnlock() {
    [440, 554.37, 659.25, 880, 1108.73].forEach((f, i) => {
      this._tone({ freq: f, dur: 0.17, type: 'triangle', gain: 0.095, delay: i * 0.065 });
    });
  }

  playPromote() {
    [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98].forEach((f, i) => {
      this._tone({ freq: f, dur: i === 5 ? 0.42 : 0.15, type: 'triangle', gain: 0.1, delay: i * 0.075 });
    });
  }

  playWarning() {
    this._tone({ freq: 240, endFreq: 190, dur: 0.13, type: 'sawtooth', gain: 0.05 });
  }
}

export const audio = new TycoonAudio();
