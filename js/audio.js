/**
 * ASMR 级洗盘子音效合成器（零外部音频文件，浏览器/微信双端兼容）
 * 包含：徒手搓声、海绵泡泡咕叽、钢丝球嚓嚓、高压水枪滋滋、狂拍啪啪、瓷盘洗净咯吱叮✨、卡车喇叭、升级号角！
 */

import { isWeChat, storageGet, storageSet } from './platform.js';

const CHIME_SCALE = [587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98];

class DishAudio {
  constructor() {
    this.ctx = null;
    this.muted = Boolean(storageGet('wd_muted', false));
    this.lastScrubAt = 0;
    this.lastCleanAt = 0;
  }

  _ensure() {
    if (this.muted) return null;
    if (!this.ctx) {
      try {
        if (isWeChat && typeof wx.createWebAudioContext === 'function') {
          this.ctx = wx.createWebAudioContext();
        } else {
          const Ctx = window.AudioContext || window.webkitAudioContext;
          if (Ctx) this.ctx = new Ctx();
        }
      } catch {
        return null;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
    storageSet('wd_muted', this.muted);
    if (!this.muted) this.playCleanDing(2);
    return this.muted;
  }

  _tone({ freq = 440, endFreq = null, duration = 0.09, type = 'sine', gain = 0.08, delay = 0 }) {
    const ctx = this._ensure();
    if (!ctx) return;
    try {
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(25, endFreq), now + duration);
      }
      amp.gain.setValueAtTime(0.0001, now);
      amp.gain.linearRampToValueAtTime(gain, now + 0.006);
      amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(amp);
      amp.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.015);
    } catch {
      // ignore
    }
  }

  _noise({ duration = 0.08, gain = 0.05, freq = 1400, q = 1.4, delay = 0 }) {
    const ctx = this._ensure();
    if (!ctx || typeof ctx.createBuffer !== 'function') return;
    try {
      const sr = ctx.sampleRate || 44100;
      const len = Math.max(1, Math.floor(sr * duration));
      const buf = ctx.createBuffer(1, len, sr);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.55));
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;

      const flt = ctx.createBiquadFilter();
      flt.type = 'bandpass';
      flt.frequency.value = freq;
      flt.Q.value = q;

      const amp = ctx.createGain();
      const now = ctx.currentTime + delay;
      amp.gain.setValueAtTime(gain, now);
      amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      src.connect(flt);
      flt.connect(amp);
      amp.connect(ctx.destination);
      src.start(now);
    } catch {
      // ignore
    }
  }

  playScrub(toolType = 'hand') {
    const now = Date.now();
    if (now - this.lastScrubAt < 75) return;
    this.lastScrubAt = now;

    if (toolType === 'steel') {
      // 钢丝球脆爽嚓嚓声
      this._noise({ duration: 0.065, gain: 0.065, freq: 3400, q: 2.0 });
    } else if (toolType === 'hose' || toolType === 'cyclone') {
      // 高压水柱滋滋声
      this._noise({ duration: 0.085, gain: 0.06, freq: 2400, q: 0.9 });
    } else if (toolType === 'sponge') {
      // 海绵泡泡咕叽声
      this._noise({ duration: 0.06, gain: 0.045, freq: 1100, q: 1.5 });
      this._tone({ freq: 520 + Math.random() * 220, endFreq: 860, duration: 0.045, type: 'sine', gain: 0.032 });
    } else {
      // 徒手搓瓷盘轻微咯吱声
      this._noise({ duration: 0.055, gain: 0.038, freq: 1700, q: 2.2 });
    }
  }

  playSlap(big = false) {
    // “拍呗！”清脆巴掌+水花声
    this._noise({ duration: big ? 0.14 : 0.08, gain: big ? 0.11 : 0.075, freq: 1500, q: 0.9 });
    this._tone({ freq: big ? 220 : 300, endFreq: 90, duration: 0.085, type: 'triangle', gain: big ? 0.12 : 0.085 });
    this._tone({ freq: 680, endFreq: 1080, duration: 0.055, type: 'sine', gain: 0.045, delay: 0.02 });
  }

  playCleanDing(streak = 1) {
    // 防止一万盘高速流时声音重叠刺耳
    const now = Date.now();
    if (now - this.lastCleanAt < 55) return;
    this.lastCleanAt = now;

    const idx = Math.min(CHIME_SCALE.length - 1, Math.max(0, (streak - 1) % CHIME_SCALE.length));
    const f = CHIME_SCALE[idx];
    // 标志性干净白瓷“叮✨”清脆回响
    this._tone({ freq: f, duration: 0.16, type: 'sine', gain: 0.095 });
    this._tone({ freq: f * 2, duration: 0.14, type: 'triangle', gain: 0.045, delay: 0.015 });
  }

  playSoapBomb() {
    // 洗洁精满屏泡泡轰炸！
    this._noise({ duration: 0.25, gain: 0.09, freq: 900, q: 0.8 });
    [440, 587, 784, 1046, 1318].forEach((f, i) => {
      this._tone({ freq: f, endFreq: f * 1.15, duration: 0.14, type: 'sine', gain: 0.075, delay: i * 0.04 });
    });
  }

  playUpgrade() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      this._tone({ freq: f, duration: 0.16, type: 'triangle', gain: 0.1, delay: i * 0.07 });
    });
  }

  playTruckHorn() {
    // 第二关十辆大卡车倒一万个大盘子的魔性喇叭！
    this._tone({ freq: 185, duration: 0.26, type: 'sawtooth', gain: 0.085, delay: 0 });
    this._tone({ freq: 233, duration: 0.26, type: 'sawtooth', gain: 0.085, delay: 0 });
    this._tone({ freq: 185, duration: 0.42, type: 'sawtooth', gain: 0.09, delay: 0.34 });
    this._tone({ freq: 233, duration: 0.42, type: 'sawtooth', gain: 0.09, delay: 0.34 });
  }

  playVictory() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 880, 1046.5, 1318.5, 1567.98];
    const delays = [0, 0.08, 0.16, 0.25, 0.36, 0.45, 0.54, 0.66];
    notes.forEach((f, i) => {
      this._tone({ freq: f, duration: i === notes.length - 1 ? 0.55 : 0.16, type: 'triangle', gain: 0.105, delay: delays[i] });
    });
  }
}

export const audio = new DishAudio();
