(function(THREE){
'use strict';
if (!THREE) { throw new Error('Three.js 3D 引擎未加载成功'); }

// ===== platform.js =====
/**
 * 微信小游戏 (wx.*) & 浏览器 HTML5 双端适配层
 * 内置微信右上角转发给好友/分享朋友圈注册。
 */

const isWeChat =
  typeof wx !== 'undefined' && typeof wx.createCanvas === 'function';

const LOGICAL_WIDTH = 420;
const LOGICAL_HEIGHT = 760;

function initWeChatShare(getShareText) {
  if (!isWeChat) return;
  try {
    if (typeof wx.showShareMenu === 'function') {
      wx.showShareMenu({
        withShareTicket: true,
        menus: ['shareAppMessage', 'shareTimeline'],
      });
    }
    if (typeof wx.onShareAppMessage === 'function') {
      wx.onShareAppMessage(() => ({
        title: getShareText ? getShareText() : '第1关洗100个小瓷盘，第2关直接洗一万个大盘子！快来比手速！',
      }));
    }
  } catch {
    // 忽略非支持环境
  }
}

function createMainCanvas() {
  if (isWeChat) {
    const info = wx.getSystemInfoSync();
    const canvas = wx.createCanvas();
    const dpr = Math.min(info.pixelRatio || 2, 3);
    canvas.width = Math.round(info.windowWidth * dpr);
    canvas.height = Math.round(info.windowHeight * dpr);
    return {
      canvas,
      dpr,
      screenWidth: info.windowWidth,
      screenHeight: info.windowHeight,
    };
  }

  const canvas = document.getElementById('game-canvas');
  const dpr = Math.min(window.devicePixelRatio || 2, 3);
  const rect = canvas.getBoundingClientRect();
  const screenWidth = Math.max(320, Math.round(rect.width || LOGICAL_WIDTH));
  const screenHeight = Math.max(540, Math.round(rect.height || LOGICAL_HEIGHT));
  canvas.width = Math.round(screenWidth * dpr);
  canvas.height = Math.round(screenHeight * dpr);
  return { canvas, dpr, screenWidth, screenHeight };
}

function vibrate(type = 'light') {
  try {
    if (isWeChat && typeof wx.vibrateShort === 'function') {
      wx.vibrateShort({ type });
    } else if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(type === 'heavy' ? 30 : type === 'medium' ? 16 : 8);
    }
  } catch {
    // ignore
  }
}

function storageGet(key, fallback = null) {
  try {
    if (isWeChat && typeof wx.getStorageSync === 'function') {
      const val = wx.getStorageSync(key);
      return val !== '' && val !== undefined && val !== null ? val : fallback;
    }
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function storageSet(key, value) {
  try {
    if (isWeChat && typeof wx.setStorageSync === 'function') {
      wx.setStorageSync(key, value);
    } else {
      localStorage.setItem(key, JSON.stringify(value));
    }
  } catch {
    // ignore
  }
}

function requestFrame(cb) {
  if (typeof requestAnimationFrame === 'function') {
    return requestAnimationFrame(cb);
  }
  return setTimeout(() => cb(Date.now()), 16);
}

function nowMs() {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

function bindInput(canvas, toLogical, handlers) {
  if (isWeChat) {
    wx.onTouchStart((e) => {
      const t = e.touches && e.touches[0];
      if (!t) return;
      const p = toLogical(t.clientX, t.clientY);
      handlers.onDown?.(p.x, p.y);
    });
    wx.onTouchMove((e) => {
      const t = e.touches && e.touches[0];
      if (!t) return;
      const p = toLogical(t.clientX, t.clientY);
      handlers.onMove?.(p.x, p.y);
    });
    wx.onTouchEnd((e) => {
      const t = (e.changedTouches && e.changedTouches[0]) || (e.touches && e.touches[0]);
      const p = t ? toLogical(t.clientX, t.clientY) : { x: 0, y: 0 };
      handlers.onUp?.(p.x, p.y);
    });
    return;
  }

  let active = false;
  const getPos = (e) => {
    const rect = canvas.getBoundingClientRect();
    return toLogical(e.clientX - rect.left, e.clientY - rect.top);
  };

  // 防止微信/iOS Safari 搓盘子时触发页面下拉回弹
  canvas.addEventListener('touchmove', (e) => {
    e.preventDefault();
  }, { passive: false });

  canvas.addEventListener('pointerdown', (e) => {
    active = true;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    const p = getPos(e);
    handlers.onDown?.(p.x, p.y);
  });

  canvas.addEventListener('pointermove', (e) => {
    const p = getPos(e);
    if (active) {
      handlers.onMove?.(p.x, p.y);
    } else {
      handlers.onHover?.(p.x, p.y);
    }
  });

  const endFn = (e) => {
    if (!active) return;
    active = false;
    const p = getPos(e);
    handlers.onUp?.(p.x, p.y);
  };

  canvas.addEventListener('pointerup', endFn);
  canvas.addEventListener('pointercancel', endFn);

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      handlers.onSpaceSlap?.();
    } else if (e.code === 'KeyQ' || e.code === 'KeyE') {
      handlers.onSkillKey?.();
    }
  });
}

// ===== audio.js =====
/**
 * 3D 饭店养成洗碗音效引擎（零外部音频文件，浏览器/手机微信即开即响）
 */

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

const audio = new TycoonAudio();

// ===== tycoonConfig.js =====
/**
 * 《小小洗碗大亨 3D》渐进式成长配置
 * 节奏：阶段 1 刷光 20 件 3D「小盘子山」 → 踩圈建起「红火大饭店」 → 饭店营业 & 逐阶扩建升职加薪！
 */

const INITIAL_MOUNTAIN_COUNT = 20;

const DISH_TYPES = [
  { id: 'plate',      name: '青花小瓷盘', icon: '🍽️', value: 8,  washTime: 0.65, weight: 30 },
  { id: 'bowl',       name: '拉面大瓷碗', icon: '🍜', value: 10, washTime: 0.78, weight: 24 },
  { id: 'cup',        name: '玻璃水杯',   icon: '🥛', value: 7,  washTime: 0.56, weight: 22 },
  { id: 'chopsticks', name: '红油竹筷捆', icon: '🥢', value: 6,  washTime: 0.50, weight: 18 },
  { id: 'big_plate',  name: '宴席金边盘', icon: '🥘', value: 16, washTime: 0.98, weight: 12, minStage: 3 },
  { id: 'pot',        name: '炖菜大砂锅', icon: '🍲', value: 22, washTime: 1.15, weight: 8,  minStage: 4 },
];

function pickRandomDishType(stageNum = 1) {
  const pool = DISH_TYPES.filter((d) => !d.minStage || stageNum >= d.minStage);
  const total = pool.reduce((s, d) => s + d.weight, 0);
  let r = Math.random() * total;
  for (const d of pool) {
    r -= d.weight;
    if (r <= 0) return d;
  }
  return pool[0];
}

// 升职加薪养成线
const PROMOTIONS = [
  {
    level: 1,
    title: '学徒洗碗工',
    salary: 12,
    incomeMult: 1.0,
    reqWashed: 0,
    costCash: 0,
    costGems: 0,
    shirtColor: 0x3b82f6,
    apronColor: 0xf8fafc,
    hatType: 'none',
    desc: '刚来后厨，先把眼前这座小盘子山刷干净！',
  },
  {
    level: 2,
    title: '双手洗碗师',
    salary: 28,
    incomeMult: 1.35,
    reqWashed: 15,
    costCash: 45,
    costGems: 5,
    shirtColor: 0x10b981,
    apronColor: 0xfef3c7,
    hatType: 'bandana',
    desc: '晋升正式工！底薪翻倍，全店收益 +35%！',
  },
  {
    level: 3,
    title: '后厨洗消组长',
    salary: 65,
    incomeMult: 1.75,
    reqWashed: 45,
    costCash: 140,
    costGems: 15,
    shirtColor: 0xf59e0b,
    apronColor: 0xffffff,
    hatType: 'cap',
    desc: '掌管抹布与钢丝球，全店小费收入 +75%！',
  },
  {
    level: 4,
    title: '洗碗车间主管',
    salary: 140,
    incomeMult: 2.3,
    reqWashed: 110,
    costCash: 340,
    costGems: 35,
    shirtColor: 0xef4444,
    apronColor: 0x1e293b,
    hatType: 'chef',
    desc: '统领后厨洗碗小工，底薪破百、收入 ×2.3！',
  },
  {
    level: 5,
    title: '大饭店合伙人',
    salary: 290,
    incomeMult: 3.1,
    reqWashed: 240,
    costCash: 750,
    costGems: 75,
    shirtColor: 0x8b5cf6,
    apronColor: 0xfde047,
    hatType: 'chef',
    desc: '拿下饭店干股！每洗一只餐具都是金子！',
  },
  {
    level: 6,
    title: '餐饮帝国老板',
    salary: 620,
    incomeMult: 4.5,
    reqWashed: 520,
    costCash: 1600,
    costGems: 140,
    shirtColor: 0x111827,
    apronColor: 0xfacc15,
    hatType: 'crown',
    desc: '加冕金色皇冠！坐拥自动化洗碗与餐饮帝国！',
  },
];

// UPGRADE 小屋养成升级
const SKILL_UPGRADES = [
  {
    id: 'tool',
    name: '洗碗工具',
    icon: '🧽',
    maxLevel: 5,
    baseCost: 18,
    costGrowth: 2.05,
    tierLabels: [
      '徒手单洗 (1个)',
      '双手洗一双 (×2)',
      '海绵抹布 + 钢丝球',
      '强力泡沫喷枪',
      '高压水柱冲刷',
      '超声波光速洗',
    ],
    desc: '大幅加快洗碗速度，升级后一次能同时洗一双甚至更多！',
  },
  {
    id: 'capacity',
    name: '双手端盘量',
    icon: '💪',
    maxLevel: 5,
    baseCost: 16,
    costGrowth: 1.9,
    values: [4, 6, 9, 13, 18, 25],
    desc: '双手一次能端起更多 3D 脏盘、汤碗、水杯与筷子！',
  },
  {
    id: 'speed',
    name: '后厨跑腿速度',
    icon: '👟',
    maxLevel: 5,
    baseCost: 15,
    costGrowth: 1.85,
    values: [7.0, 8.1, 9.2, 10.4, 11.7, 13.2],
    desc: '走位丝滑如风，搬盘洗碗快人一步！',
  },
  {
    id: 'menu',
    name: '饭店菜品档次',
    icon: '🍲',
    maxLevel: 5,
    baseCost: 30,
    costGrowth: 2.0,
    values: [1.0, 1.35, 1.75, 2.25, 2.9, 3.8],
    desc: '饭店开业后提升招牌菜档次，顾客结账暴撒更多钞票！',
  },
];

function getSkillCost(skillDef, currentLv) {
  return Math.round(skillDef.baseCost * Math.pow(skillDef.costGrowth, currentLv));
}

// 地图上的渐进式 3D 解锁圈（showAfter 控制何时现身，保持画面干净不杂乱！）
const UNLOCK_PADS = [
  {
    id: 'double_sink',
    name: '双槽洗碗台',
    shortDesc: '一次洗一双！',
    cost: 28,
    x: 5.6,
    z: 4.1,
    color: 0x38bdf8,
    showWhen: (st) => st.totalWashed >= 6, // 刷盘子山中途即可解锁，体验一次洗一双！
  },
  {
    id: 'restaurant',
    name: '建红火大饭店',
    shortDesc: '刷完小山开启营业！',
    cost: 45,
    x: -4.8,
    z: -1.6,
    color: 0xef4444,
    showWhen: (st) => st.mountainCleared, // 必须先刷完小盘子山才解锁饭店！
  },
  {
    id: 'helper_1',
    name: '雇 1 号洗碗小工',
    shortDesc: '自动搬盘洗碗',
    cost: 90,
    x: 9.0,
    z: 0.8,
    color: 0x22c55e,
    showWhen: (st) => st.unlocks.restaurant,
  },
  {
    id: 'patio_tables',
    name: '扩建露天餐桌',
    shortDesc: '顾客+2 营收翻倍',
    cost: 160,
    x: -7.2,
    z: 6.4,
    color: 0xf59e0b,
    showWhen: (st) => st.unlocks.restaurant && (st.unlocks.helper_1 || st.totalWashed >= 35),
  },
  {
    id: 'auto_washer',
    name: '全自动洗碗机',
    shortDesc: '放入自动狂洗！',
    cost: 280,
    x: 8.6,
    z: -3.0,
    color: 0xa855f7,
    showWhen: (st) => st.unlocks.restaurant && st.unlocks.helper_1,
  },
  {
    id: 'helper_2',
    name: '雇 2 号全能帮手',
    shortDesc: '双倍自动运营',
    cost: 460,
    x: 2.2,
    z: 6.8,
    color: 0xec4899,
    showWhen: (st) => st.unlocks.auto_washer,
  },
  {
    id: 'vip_banquet',
    name: 'VIP 大席餐桌',
    shortDesc: '高额钻石小费！',
    cost: 700,
    x: -1.8,
    z: 6.8,
    color: 0xef4444,
    showWhen: (st) => st.unlocks.patio_tables && st.unlocks.auto_washer,
  },
];

// 分阶段渐进式主线通关奖励
const STAGE_MISSIONS = [
  {
    stage: 1,
    name: '第 1 关 · 刷光小盘子山',
    hint: '先把眼前这座 20 件【小盘子山】全部搬去洗净上架！（可先攒钱升工具）',
    targetWashed: INITIAL_MOUNTAIN_COUNT,
    reqUnlock: null,
    rewardCash: 80,
    rewardGems: 15,
    clearSub: '小盘子山彻底刷光啦！现在可以去左侧踩圈建造【红火大饭店】开业赚钱！',
  },
  {
    stage: 2,
    name: '第 2 关 · 红火饭店开业',
    hint: '踩左侧红圈建起【红火大饭店】，招呼首批顾客并累计洗净 45 件餐具！',
    targetWashed: 45,
    reqUnlock: 'restaurant',
    rewardCash: 160,
    rewardGems: 25,
    clearSub: '饭店生意红火起来啦！快雇洗碗小工一起撑起后厨吧！',
  },
  {
    stage: 3,
    name: '第 3 关 · 雇工扩建后厨',
    hint: '雇佣【1 号洗碗小工】稳住营业状态，累计洗净 100 件餐具！',
    targetWashed: 100,
    reqUnlock: 'helper_1',
    rewardCash: 340,
    rewardGems: 45,
    clearSub: '后厨人手齐了！继续解锁全自动洗碗机实现财富自由！',
  },
  {
    stage: 4,
    name: '第 4 关 · 全自动洗碗厂',
    hint: '建造【全自动洗碗机】并扩建露天餐桌，累计洗净 220 件餐具！',
    targetWashed: 220,
    reqUnlock: 'auto_washer',
    rewardCash: 700,
    rewardGems: 85,
    clearSub: '全自动洗碗机轰隆运转！离登顶餐饮洗碗帝国只差最后一步！',
  },
  {
    stage: 5,
    name: '第 5 关 · 餐饮洗碗帝国',
    hint: '解锁【VIP 大席餐桌】，冲刺累计洗净 450 件各类餐具加冕老板！',
    targetWashed: 450,
    reqUnlock: 'vip_banquet',
    rewardCash: 1600,
    rewardGems: 160,
    clearSub: '恭喜登顶餐饮洗碗帝国！你已解锁全部设施，继续自由养成吧！',
  },
];

// ===== models3d.js =====
/**
 * Three.js 低多边形 (Low-Poly) 3D 建模工厂
 * 风格严格对标《小小木材商》：高饱和明快色彩、flatShading 切面质感、柔和投影、可爱大头小人、多款真实 3D 餐具！
 */

function mat(color, extra = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.72,
    metalness: 0.06,
    flatShading: true,
    ...extra,
  });
}

function enableShadows(obj, cast = true, receive = true) {
  obj.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
  return obj;
}

/**
 * 在 3D 牌匾上绘制清晰中文/英文贴图
 */
function makeSignTexture(text, bg = '#d97706', fg = '#fffbeb', border = '#78350f', w = 256, h = 96) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = border;
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, w - 10, h - 10);
  ctx.fillStyle = fg;
  ctx.font = `900 ${Math.round(h * 0.44)}px "PingFang SC", "Microsoft YaHei", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, h / 2 + 2);
  const tex = new THREE.CanvasTexture(c);
  if ('SRGBColorSpace' in THREE) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ==================== 1. 环境：低多边形树、木栅栏、小石块、小电驴 ==================== */
function createPineTree(scale = 1) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 1.3, 6), mat(0x6b4423));
  trunk.position.y = 0.65;
  g.add(trunk);

  const greens = [0x2e7d32, 0x388e3c, 0x43a047];
  for (let i = 0; i < 3; i++) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(1.15 - i * 0.24, 1.55 - i * 0.15, 6), mat(greens[i]));
    cone.position.y = 1.65 + i * 0.85;
    cone.rotation.y = i * 0.5;
    g.add(cone);
  }
  g.scale.setScalar(scale);
  return enableShadows(g);
}

function createAutumnTree(scale = 1) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 1.5, 6), mat(0x5d4037));
  trunk.position.y = 0.75;
  g.add(trunk);

  const colors = [0xe65100, 0xf57c00, 0xff9800];
  const offsets = [
    [0, 2.2, 0, 1.05],
    [-0.55, 1.85, 0.35, 0.75],
    [0.55, 1.9, -0.3, 0.78],
  ];
  offsets.forEach(([x, y, z, r], i) => {
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), mat(colors[i]));
    puff.position.set(x, y, z);
    puff.rotation.set(i, i * 1.2, 0);
    g.add(puff);
  });
  g.scale.setScalar(scale);
  return enableShadows(g);
}

function createRock(scale = 1) {
  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55 * scale, 0), mat(0x6b8e4e));
  rock.scale.set(1.2, 0.75, 1.0);
  rock.position.y = 0.25 * scale;
  return enableShadows(rock);
}

function createFenceSegment(length = 10) {
  const g = new THREE.Group();
  const woodMat = mat(0xb86f34);
  const posts = Math.max(2, Math.floor(length / 1.3));
  for (let i = 0; i <= posts; i++) {
    const px = -length / 2 + (i / posts) * length;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.95, 0.16), woodMat);
    post.position.set(px, 0.47, 0);
    g.add(post);
  }
  [0.32, 0.68].forEach((y) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(length, 0.12, 0.08), mat(0xc97f42));
    rail.position.set(0, y, 0);
    g.add(rail);
  });
  return enableShadows(g);
}

function createDeliveryScooter() {
  const g = new THREE.Group();
  const yellow = mat(0xfacc15, { roughness: 0.45 });
  const dark = mat(0x1f2937);
  const boxMat = mat(0xd99b66);

  // 车身
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.42, 1.25), yellow);
  body.position.set(0, 0.42, 0);
  g.add(body);

  // 车头与把手
  const front = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.62, 0.26), yellow);
  front.position.set(0, 0.68, 0.48);
  g.add(front);
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.08, 0.08), dark);
  handle.position.set(0, 0.98, 0.45);
  g.add(handle);

  // 前后轮
  [-0.42, 0.42].forEach((z) => {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.16, 10), dark);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(0, 0.22, z);
    g.add(wheel);
  });

  // 后座外卖/餐具箱
  const cargo = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.52, 0.55), boxMat);
  cargo.position.set(0, 0.86, -0.35);
  g.add(cargo);

  return enableShadows(g);
}

/* ==================== 2. 建筑：红顶饭店 & UPGRADE 升级小屋 ==================== */
function createRestaurantBuilding() {
  const g = new THREE.Group();

  // 地基石阶
  const base = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.35, 4.8), mat(0xd6d3d1));
  base.position.y = 0.175;
  g.add(base);

  // 暖奶油色主墙体
  const walls = new THREE.Mesh(new THREE.BoxGeometry(6.0, 2.7, 4.2), mat(0xfffbeb));
  walls.position.y = 1.65;
  g.add(walls);

  // 醒目红瓦人字斜顶
  const roof = new THREE.Mesh(new THREE.ConeGeometry(4.6, 2.1, 4), mat(0xe63946));
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(1.12, 1, 0.82);
  roof.position.y = 4.02;
  g.add(roof);

  // 烟囱
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.3, 0.65), mat(0xdc2626));
  chimney.position.set(-1.6, 4.3, -0.8);
  g.add(chimney);

  // 红白相间门头遮阳棚
  for (let i = 0; i < 6; i++) {
    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(0.75, 0.14, 0.95),
      mat(i % 2 === 0 ? 0xef4444 : 0xffffff)
    );
    awning.position.set(-1.875 + i * 0.75, 2.38, 2.35);
    awning.rotation.x = 0.32;
    g.add(awning);
  }

  // 发光暖窗与木门
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.7, 0.14), mat(0x92400e));
  door.position.set(0, 1.2, 2.12);
  g.add(door);

  [-1.95, 1.95].forEach((x) => {
    const winFrame = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.0, 0.14), mat(0xb45309));
    winFrame.position.set(x, 1.55, 2.12);
    g.add(winFrame);
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.8, 0.16),
      mat(0xfef08a, { emissive: 0xf59e0b, emissiveIntensity: 0.35 })
    );
    glass.position.set(x, 1.55, 2.13);
    g.add(glass);
  });

  // 顶部门匾：『红火大饭店』
  const signTex = makeSignTexture('红火大饭店', '#b91c1c', '#fef08a', '#facc15', 320, 96);
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(3.6, 0.94, 0.2),
    new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.5 })
  );
  sign.position.set(0, 3.22, 2.68);
  sign.rotation.x = -0.32;
  g.add(sign);

  return enableShadows(g);
}

function createUpgradeHouse() {
  const g = new THREE.Group();

  const base = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.28, 3.0), mat(0xd6d3d1));
  base.position.y = 0.14;
  g.add(base);

  const walls = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.0, 2.6), mat(0xfffbeb));
  walls.position.y = 1.28;
  g.add(walls);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(2.65, 1.5, 4), mat(0xef4444));
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(1.08, 1, 0.9);
  roof.position.y = 3.0;
  g.add(roof);

  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.9, 0.45), mat(0xfef3c7));
  chimney.position.set(0.75, 3.2, -0.35);
  g.add(chimney);

  const door = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.2, 0.12), mat(0xdc2626));
  door.position.set(-0.65, 0.88, 1.32);
  g.add(door);

  const win = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.68, 0.12), mat(0x7dd3fc, { roughness: 0.2 }));
  win.position.set(0.68, 1.25, 1.32);
  g.add(win);

  const signTex = makeSignTexture('UPGRADE 升职', '#7c2d12', '#fde047', '#f59e0b', 280, 84);
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 0.7, 0.18),
    new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.45 })
  );
  sign.position.set(0, 2.52, 1.82);
  sign.rotation.x = -0.32;
  g.add(sign);

  return enableShadows(g);
}

/* ==================== 3. 餐桌、收餐台、洗碗池、干净架、自动洗碗机 ==================== */
function createDiningTable(isVip = false) {
  const g = new THREE.Group();
  const topColor = isVip ? 0xdc2626 : 0xd97706;
  const legColor = isVip ? 0xfacc15 : 0x78350f;

  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.14, 10), mat(topColor));
  top.position.y = 0.82;
  g.add(top);

  if (isVip) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.05, 6, 16), mat(0xfde047));
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.88;
    g.add(rim);
  }

  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 0.82, 8), mat(legColor));
  leg.position.y = 0.41;
  g.add(leg);

  // 两张可爱小圆凳
  [-1.25, 1.25].forEach((x) => {
    const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.3, 0.46, 8), mat(0xb45309));
    stool.position.set(x, 0.23, 0);
    g.add(stool);
  });

  // 桌上热气腾腾的菜碗（有客吃饭时显示）
  const food = new THREE.Group();
  const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.26, 0.12, 10), mat(0xffffff));
  dish.position.y = 0.94;
  const stew = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), mat(0xf97316));
  stew.scale.set(1, 0.45, 1);
  stew.position.y = 1.0;
  food.add(dish, stew);
  food.visible = false;
  g.add(food);
  g.userData.foodMesh = food;

  return enableShadows(g);
}

function createDirtyCounter() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.95, 1.5), mat(0x92400e));
  body.position.y = 0.475;
  g.add(body);

  const top = new THREE.Mesh(new THREE.BoxGeometry(2.95, 0.14, 1.65), mat(0xe2e8f0, { metalness: 0.3, roughness: 0.35 }));
  top.position.y = 0.98;
  g.add(top);

  const signTex = makeSignTexture('脏餐具收餐台', '#991b1b', '#fef08a', '#ef4444', 256, 72);
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 0.56, 0.1),
    new THREE.MeshStandardMaterial({ map: signTex })
  );
  sign.position.set(0, 0.52, 0.8);
  g.add(sign);

  return enableShadows(g);
}

/**
 * 开局第 1 阶段专属：3D「小盘子山」木质托盘地台 + 醒目标识牌
 */
function createDishMountainBase() {
  const g = new THREE.Group();
  const pallet = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.9, 0.24, 10), mat(0xb45309));
  pallet.position.y = 0.12;
  g.add(pallet);

  const inner = new THREE.Mesh(new THREE.CylinderGeometry(1.52, 1.58, 0.06, 10), mat(0xd97706));
  inner.position.y = 0.26;
  g.add(inner);

  const signTex = makeSignTexture('小盘子山 · 先刷光它！', '#991b1b', '#fef08a', '#f59e0b', 320, 76);
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 0.6, 0.12),
    new THREE.MeshStandardMaterial({ map: signTex })
  );
  sign.position.set(0, 0.42, 1.85);
  sign.rotation.x = -0.35;
  g.add(sign);

  return enableShadows(g);
}

/**
 * 饭店尚未解锁前的工地锁牌占位（清爽不遮挡，刷完小盘子山立刻变身解锁圈！）
 */
function createRestaurantPlotSign() {
  const g = new THREE.Group();
  // 四角施工木桩与虚线框
  const postMat = mat(0xb45309);
  [
    [-2.8, -1.8], [2.8, -1.8], [-2.8, 1.8], [2.8, 1.8],
  ].forEach(([x, z]) => {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.9, 0.22), postMat);
    p.position.set(x, 0.45, z);
    g.add(p);
  });

  const tex = makeSignTexture('🔒 刷完小盘子山解锁饭店', '#1e293b', '#fde047', '#f59e0b', 360, 88);
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(3.6, 0.88, 0.16),
    new THREE.MeshStandardMaterial({ map: tex })
  );
  board.position.set(0, 1.25, 0);
  board.rotation.x = -0.25;
  g.add(board);

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.0, 6), postMat);
  pole.position.set(0, 0.5, 0);
  g.add(pole);

  return enableShadows(g);
}

function createCleanRack() {
  const g = new THREE.Group();
  const frameMat = mat(0x0284c7, { metalness: 0.2 });
  const shelfMat = mat(0xf8fafc);

  [-1.2, 1.2].forEach((x) => {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.75, 1.25), frameMat);
    pillar.position.set(x, 0.875, 0);
    g.add(pillar);
  });

  [0.25, 0.95, 1.65].forEach((y) => {
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.12, 1.3), shelfMat);
    shelf.position.y = y;
    g.add(shelf);
  });

  const signTex = makeSignTexture('干净餐具架', '#0369a1', '#ffffff', '#38bdf8', 256, 72);
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(2.1, 0.52, 0.1),
    new THREE.MeshStandardMaterial({ map: signTex })
  );
  sign.position.set(0, 2.02, 0);
  g.add(sign);

  return enableShadows(g);
}

function createWashStation(isDouble = false) {
  const g = new THREE.Group();
  const width = isDouble ? 3.5 : 2.1;

  const cabinet = new THREE.Mesh(new THREE.BoxGeometry(width, 0.96, 1.6), mat(0x0ea5e9));
  cabinet.position.y = 0.48;
  g.add(cabinet);

  const rim = new THREE.Mesh(new THREE.BoxGeometry(width + 0.16, 0.14, 1.74), mat(0xe2e8f0, { metalness: 0.35, roughness: 0.3 }));
  rim.position.y = 0.98;
  g.add(rim);

  // 水槽泡沫水面
  const basinOffsets = isDouble ? [-0.82, 0.82] : [0];
  basinOffsets.forEach((bx) => {
    const water = new THREE.Mesh(
      new THREE.BoxGeometry(1.35, 0.08, 1.15),
      mat(0x7dd3fc, { emissive: 0x38bdf8, emissiveIntensity: 0.25, roughness: 0.2 })
    );
    water.position.set(bx, 1.03, 0);
    g.add(water);

    // 银色水龙头
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.55, 8), mat(0xcbd5e1, { metalness: 0.6 }));
    pipe.position.set(bx, 1.3, -0.62);
    const spout = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.42), mat(0xcbd5e1, { metalness: 0.6 }));
    spout.position.set(bx, 1.54, -0.45);
    g.add(pipe, spout);
  });

  // 抹布与钢丝球展示道具（工具升级后会显现）
  const toolsGroup = new THREE.Group();
  const sponge = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.24), mat(0xfde047));
  sponge.position.set(width / 2 - 0.32, 1.12, 0.52);
  const steel = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 0), mat(0x94a3b8, { metalness: 0.75, roughness: 0.3 }));
  steel.position.set(-width / 2 + 0.32, 1.14, 0.52);
  toolsGroup.add(sponge, steel);
  toolsGroup.visible = false;
  g.add(toolsGroup);
  g.userData.toolsGroup = toolsGroup;

  const signTex = makeSignTexture(isDouble ? '双槽洗碗台 ×2' : '洗碗池', '#0284c7', '#ffffff', '#bae6fd', 260, 72);
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(2.0, 0.48, 0.1),
    new THREE.MeshStandardMaterial({ map: signTex })
  );
  sign.position.set(0, 0.52, 0.85);
  g.add(sign);

  return enableShadows(g);
}

function createAutoWasherMachine() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.2, 2.1), mat(0x6366f1, { roughness: 0.35 }));
  body.position.y = 1.1;
  g.add(body);

  const glass = new THREE.Mesh(
    new THREE.BoxGeometry(1.7, 1.0, 0.12),
    mat(0x7dd3fc, { emissive: 0x38bdf8, emissiveIntensity: 0.4, roughness: 0.15 })
  );
  glass.position.set(0, 1.25, 1.04);
  g.add(glass);

  const topLight = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.3, 0.3, 8),
    mat(0xfde047, { emissive: 0xf59e0b, emissiveIntensity: 0.65 })
  );
  topLight.position.y = 2.35;
  g.add(topLight);
  g.userData.beacon = topLight;

  const signTex = makeSignTexture('全自动洗碗机', '#312e81', '#fde047', '#818cf8', 260, 72);
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 0.5, 0.1),
    new THREE.MeshStandardMaterial({ map: signTex })
  );
  sign.position.set(0, 2.02, 1.06);
  g.add(sign);

  return enableShadows(g);
}

/* ==================== 4. 6 款真实 3D 低多边形餐具（脏/净双状态！） ==================== */
function createDish3D(typeId, isDirty = true) {
  const g = new THREE.Group();
  const porcelain = mat(isDirty ? 0xe7dfd1 : 0xffffff, { roughness: isDirty ? 0.85 : 0.22 });
  const dirtMat = mat(0x92400e, { roughness: 0.9 });
  const chiliMat = mat(0xdc2626, { roughness: 0.8 });

  if (typeId === 'plate' || typeId === 'big_plate') {
    const r = typeId === 'big_plate' ? 0.52 : 0.38;
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.72, 0.08, 12), porcelain);
    g.add(disc);

    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(r * 0.82, 0.025, 5, 14),
      mat(typeId === 'big_plate' ? 0xeab308 : 0x3b82f6)
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.04;
    g.add(rim);

    if (isDirty) {
      const blot1 = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.38, r * 0.35, 0.03, 7), dirtMat);
      blot1.position.set(0.06, 0.05, 0.04);
      const blot2 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.1), chiliMat);
      blot2.position.set(-0.1, 0.06, -0.06);
      g.add(blot1, blot2);
    }
    g.userData.stackHeight = 0.12;
  } else if (typeId === 'bowl') {
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.18, 0.26, 10), porcelain);
    bowl.position.y = 0.1;
    g.add(bowl);

    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.32, 0.07, 10), mat(0xef4444));
    band.position.y = 0.19;
    g.add(band);

    if (isDirty) {
      const soup = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.06, 8), mat(0xb45309));
      soup.position.y = 0.18;
      g.add(soup);
    }
    g.userData.stackHeight = 0.2;
  } else if (typeId === 'cup') {
    const glassMat = mat(isDirty ? 0xd9c39e : 0xbae6fd, {
      transparent: true,
      opacity: isDirty ? 0.9 : 0.78,
      roughness: 0.2,
    });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.16, 0.36, 9), glassMat);
    body.position.y = 0.16;
    g.add(body);

    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.03, 5, 10), mat(isDirty ? 0xb45309 : 0x38bdf8));
    handle.position.set(0.21, 0.17, 0);
    g.add(handle);

    if (isDirty) {
      const stain = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.14, 0.14, 8), dirtMat);
      stain.position.y = 0.12;
      g.add(stain);
    }
    g.userData.stackHeight = 0.28;
  } else if (typeId === 'chopsticks') {
    // 一捆交叉的 3D 木筷子！
    const wood = mat(0xd99b52);
    for (let i = -1; i <= 1; i++) {
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.036, 0.78, 6), wood);
      stick.rotation.z = Math.PI / 2 + i * 0.12;
      stick.rotation.y = i * 0.22;
      stick.position.set(0, 0.05 + Math.abs(i) * 0.02, i * 0.07);
      g.add(stick);
      if (isDirty) {
        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 5), chiliMat);
        tip.position.set(0.32, 0.06, i * 0.07);
        g.add(tip);
      }
    }
    g.userData.stackHeight = 0.11;
  } else {
    // 炖菜大砂锅
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.34, 0.3, 10), mat(isDirty ? 0x7c2d12 : 0xea580c));
    pot.position.y = 0.14;
    g.add(pot);
    [-0.44, 0.44].forEach((x) => {
      const ear = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.2), mat(0x451a03));
      ear.position.set(x, 0.22, 0);
      g.add(ear);
    });
    if (isDirty) {
      const crust = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.3, 0.06, 8), mat(0x292524));
      crust.position.y = 0.27;
      g.add(crust);
    }
    g.userData.stackHeight = 0.26;
  }

  return enableShadows(g, true, false);
}

/* ==================== 5. 3D 可爱大头小人（主角 / 顾客 / 洗碗小工） ==================== */
function createCharacter3D({ shirt = 0x3b82f6, pants = 0x1e293b, hair = 0x5d4037, apron = null, hatType = 'none' } = {}) {
  const g = new THREE.Group();
  const skin = mat(0xffd7b5);

  // 左右腿（走路摆动）
  const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.46, 0.24), mat(pants));
  leftLeg.position.set(-0.14, 0.23, 0);
  const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.46, 0.24), mat(pants));
  rightLeg.position.set(0.14, 0.23, 0);
  g.add(leftLeg, rightLeg);

  // 躯干
  const torsoMat = mat(shirt);
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.62, 0.36), torsoMat);
  torso.position.y = 0.77;
  g.add(torso);

  // 围裙
  let apronMesh = null;
  if (apron !== null) {
    apronMesh = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.56, 0.06), mat(apron));
    apronMesh.position.set(0, 0.66, 0.2);
    g.add(apronMesh);
  }

  // 左右手臂
  const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.5, 0.18), skin);
  leftArm.position.set(-0.38, 0.8, 0);
  const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.5, 0.18), skin);
  rightArm.position.set(0.38, 0.8, 0);
  g.add(leftArm, rightArm);

  // 可爱大圆头 + 头发
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.5, 0.5), skin);
  head.position.y = 1.35;
  g.add(head);

  const hairCap = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.22, 0.54), mat(hair));
  hairCap.position.set(0, 1.56, -0.02);
  g.add(hairCap);

  // 小眼睛
  const eyeMat = mat(0x111827);
  [-0.12, 0.12].forEach((x) => {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.04), eyeMat);
    eye.position.set(x, 1.35, 0.25);
    g.add(eye);
  });

  // 升职头饰容器（头带 / 帽子 / 厨师帽 / 大老板皇冠！）
  const hatSlot = new THREE.Group();
  hatSlot.position.set(0, 1.68, 0);
  g.add(hatSlot);

  // 双手前方端餐具的挂点
  const carrySlot = new THREE.Group();
  carrySlot.position.set(0, 0.88, 0.55);
  g.add(carrySlot);

  g.userData = {
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    torsoMat,
    apronMesh,
    hatSlot,
    carrySlot,
    walkPhase: 0,
  };

  setCharacterHat(g, hatType);
  return enableShadows(g);
}

function setCharacterHat(charGroup, hatType) {
  const slot = charGroup.userData.hatSlot;
  if (!slot) return;
  while (slot.children.length) slot.remove(slot.children[0]);

  if (hatType === 'bandana') {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.12, 8), mat(0xef4444));
    slot.add(band);
  } else if (hatType === 'cap') {
    const dome = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.2, 8), mat(0x2563eb));
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.32), mat(0x1d4ed8));
    brim.position.set(0, -0.06, 0.22);
    slot.add(dome, brim);
  } else if (hatType === 'chef') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.2, 8), mat(0xffffff));
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 0), mat(0xffffff));
    puff.position.y = 0.24;
    slot.add(base, puff);
  } else if (hatType === 'crown') {
    const crown = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.24, 0.32, 6),
      mat(0xfacc15, { emissive: 0xf59e0b, emissiveIntensity: 0.35, metalness: 0.4 })
    );
    crown.position.y = 0.14;
    slot.add(crown);
  }
  enableShadows(slot);
}

/* ==================== 6. 钞票堆、地面解锁圈、3D 红色指引箭头 ==================== */
function createCashBill() {
  const g = new THREE.Group();
  const bill = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.1, 0.3), mat(0x22c55e));
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.11, 0.31), mat(0xfef08a));
  g.add(bill, band);
  return enableShadows(g, true, false);
}

function createGuideArrow() {
  const g = new THREE.Group();
  const arrowMat = mat(0xef4444, { emissive: 0xdc2626, emissiveIntensity: 0.35 });
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.65, 0.28), arrowMat);
  shaft.position.y = 0.52;
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.55, 4), arrowMat);
  head.rotation.x = Math.PI;
  head.rotation.y = Math.PI / 4;
  head.position.y = 0.05;
  g.add(shaft, head);
  return enableShadows(g, true, false);
}

function createUnlockPad3D(padDef) {
  const g = new THREE.Group();

  // 发光外框圆盘
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(1.05, 1.32, 24),
    new THREE.MeshBasicMaterial({ color: padDef.color, side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  g.add(ring);

  const fill = new THREE.Mesh(
    new THREE.CircleGeometry(1.04, 24),
    new THREE.MeshBasicMaterial({ color: 0xfffbeb, transparent: true, opacity: 0.45, side: THREE.DoubleSide })
  );
  fill.rotation.x = -Math.PI / 2;
  fill.position.y = 0.03;
  g.add(fill);

  // 立牌显示名称与费用
  const tex = makeSignTexture(`${padDef.name} 💵${padDef.cost}`, '#1e293b', '#fde047', '#38bdf8', 320, 88);
  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(2.25, 0.6),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true })
  );
  label.position.set(0, 0.55, 0.15);
  label.rotation.x = -0.78;
  g.add(label);

  g.userData = { ring, fill, label, padDef };
  return g;
}

// ===== scrubOverlay.js =====
/**
 * 《小小洗碗大亨 3D》实时手搓洗碗特写台
 * 站在 3D 洗碗池时弹出：支持手指/鼠标真实在 6 款不同餐具（瓷盘/拉面碗/玻璃杯/竹筷/金边大盘/砂锅）
 * 上来回狂搓擦掉油污，并随工具升级进化（徒手单搓 → 双手搓一双 → 海绵抹布/钢丝球 → 高压水枪）！
 */


function drawRoundRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

class HandScrubStation {
  constructor(game) {
    this.game = game;
    this.overlayEl = document.getElementById('modal-scrub');
    this.canvas = document.getElementById('scrub-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.titleEl = document.getElementById('scrub-title');
    this.subEl = document.getElementById('scrub-sub');
    this.toolRowEl = document.getElementById('scrub-tool-row');

    this.active = false;
    this.logicalW = 360;
    this.logicalH = 290;
    this.dpr = Math.min(window.devicePixelRatio || 2, 2);
    this.canvas.width = this.logicalW * this.dpr;
    this.canvas.height = this.logicalH * this.dpr;

    this.activeTool = 'sponge'; // 'sponge' | 'steel' (工具 Lv.2+ 可切换)
    this.items = []; // 当前特写台上的 1 或 2 件正在手搓的餐具
    this.particles = [];
    this.floatingTexts = [];
    this.pointerDown = false;
    this.pointerX = 180;
    this.pointerY = 145;
    this.lastX = 180;
    this.lastY = 145;
    this.elapsed = 0;
    this.closeTimer = 0;

    this._bindEvents();
  }

  getToolMode() {
    const toolLv = this.game.state.skills.tool || 0;
    if (toolLv >= 4) return 'hose';
    if (toolLv >= 2) return this.activeTool; // 'sponge' | 'steel'
    return 'hand';
  }

  getSlotCount() {
    return this.game.state.unlocks.double_sink || (this.game.state.skills.tool || 0) >= 1 ? 2 : 1;
  }

  open() {
    if (this.active) return;
    const dirtyCount = this.game.playerCarry.filter((c) => c.dirty).length;
    if (dirtyCount === 0) return;

    this.active = true;
    this.game.modalOpen = true;
    this.closeTimer = 0;
    this.particles = [];
    this.floatingTexts = [];
    this.items = [];
    this.pointerDown = false;
    this.overlayEl.classList.remove('hidden');

    this._refillSlots();
    this._renderToolBar();
    this._updateHeader();
  }

  close(withCooldown = true) {
    if (!this.active) return;
    this.active = false;
    this.game.modalOpen = false;
    this.pointerDown = false;
    this.overlayEl.classList.add('hidden');
    if (withCooldown) {
      this.game.scrubDismissCooldown = 1.6;
    }
  }

  _refillSlots() {
    const maxSlots = this.getSlotCount();
    const usedRefs = new Set(this.items.map((it) => it.carryRef));
    const dirtyList = this.game.playerCarry.filter((c) => c.dirty && !usedRefs.has(c));

    while (this.items.length < maxSlots && dirtyList.length > 0) {
      const carryRef = dirtyList.shift();
      this.items.push(this._makeScrubDish(carryRef, 0, 0, maxSlots === 2 ? 70 : 94));
    }

    // 居中排布 1 个或并排 2 个（洗一双！）
    if (this.items.length === 1) {
      this.items[0].x = this.logicalW / 2;
      this.items[0].y = this.logicalH / 2 + 8;
    } else if (this.items.length >= 2) {
      this.items[0].x = this.logicalW * 0.28;
      this.items[0].y = this.logicalH / 2 + 10;
      this.items[1].x = this.logicalW * 0.72;
      this.items[1].y = this.logicalH / 2 + 10;
    }
  }

  _makeScrubDish(carryRef, x, y, radius) {
    const typeId = carryRef.type.id;
    const isHard = typeId === 'pot' || typeId === 'big_plate';
    const blotchCount = isHard ? 14 : 11;
    const blotches = [];
    const palette =
      typeId === 'cup'
        ? ['#92400e', '#b45309', '#78350f']
        : typeId === 'pot'
        ? ['#292524', '#44403c', '#7c2d12']
        : typeId === 'chopsticks'
        ? ['#dc2626', '#ea580c', '#b45309']
        : ['#b45309', '#dc2626', '#d97706'];

    for (let i = 0; i < blotchCount; i++) {
      let dx = 0;
      let dy = 0;
      if (typeId === 'chopsticks') {
        dx = (Math.random() - 0.5) * radius * 1.35;
        dy = (Math.random() - 0.5) * radius * 0.52;
      } else if (typeId === 'cup') {
        dx = (Math.random() - 0.5) * radius * 0.95;
        dy = (Math.random() - 0.5) * radius * 1.25;
      } else {
        const a = Math.random() * Math.PI * 2;
        const d = Math.sqrt(Math.random()) * radius * 0.66;
        dx = Math.cos(a) * d;
        dy = Math.sin(a) * d;
      }
      const maxHp = isHard ? 1.45 : 1.0;
      blotches.push({
        dx,
        dy,
        r: radius * (0.16 + Math.random() * 0.13),
        hp: maxHp,
        maxHp,
        color: palette[i % palette.length],
        rot: Math.random() * Math.PI,
      });
    }

    return {
      carryRef,
      type: carryRef.type,
      x,
      y,
      radius,
      blotches,
      totalMaxHp: blotches.reduce((s, b) => s + b.maxHp, 0),
      scale: 0.4,
      wobble: 0,
      done: false,
      doneTimer: 0,
    };
  }

  _updateHeader() {
    const remaining = this.game.playerCarry.filter((c) => c.dirty).length;
    const mode = this.getToolMode();
    const doubleMode = this.getSlotCount() >= 2;
    const modeName =
      mode === 'hose'
        ? '🔫 高压水枪速冲'
        : mode === 'steel'
        ? '🧶 钢丝球猛刷'
        : mode === 'sponge'
        ? '🧽 海绵抹布起泡洗'
        : doubleMode
        ? '🙌 双手搓一双'
        : '🖐️ 徒手搓洗盘子';

    this.titleEl.textContent = modeName;
    if (remaining <= 0) {
      this.subEl.textContent = '✨ 手里这批全洗亮啦！正在返回 3D 饭店…';
    } else {
      const names = this.items.map((it) => `${it.type.icon}${it.type.name}`).join(' + ');
      this.subEl.textContent = `当前：${names} · 还剩 ${remaining} 件待洗`;
    }
  }

  _renderToolBar() {
    const toolLv = this.game.state.skills.tool || 0;
    const row = this.toolRowEl;
    row.innerHTML = '';

    if (toolLv >= 2 && toolLv < 4) {
      const mkBtn = (id, label) => {
        const btn = document.createElement('button');
        btn.className = `scrub-tool-btn ${this.activeTool === id ? 'active' : ''}`;
        btn.textContent = label;
        btn.addEventListener('click', () => {
          this.activeTool = id;
          audio.playSlapBoost();
          this._renderToolBar();
          this._updateHeader();
        });
        row.appendChild(btn);
      };
      mkBtn('sponge', '🧽 海绵抹布');
      mkBtn('steel', '🧶 钢丝球');
    } else {
      const tip = document.createElement('div');
      tip.className = 'scrub-tip-pill';
      tip.textContent =
        toolLv >= 4
          ? '🔫 按住来回扫射高压水柱！手搓享 +30% 精洗小费！'
          : this.getSlotCount() >= 2
          ? '🙌 手指按住两只餐具来回狂搓！去 UPGRADE 升满解锁抹布钢丝球'
          : '🖐️ 手指按住脏餐具来回狂搓把油污擦掉！（洗够 6 件可解锁洗一双）';
      row.appendChild(tip);
    }
  }

  _bindEvents() {
    document.getElementById('btn-close-scrub').addEventListener('click', () => this.close(true));

    const toLocal = (e) => {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / rect.width) * this.logicalW,
        y: ((e.clientY - rect.top) / rect.height) * this.logicalH,
      };
    };

    this.canvas.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      const p = toLocal(e);
      this.pointerDown = true;
      this.pointerX = p.x;
      this.pointerY = p.y;
      this.lastX = p.x;
      this.lastY = p.y;
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      // 点一下也有脆爽拍搓反馈！
      this._scrubAt(p.x, p.y, 1.35);
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.active) return;
      const p = toLocal(e);
      this.pointerX = p.x;
      this.pointerY = p.y;
      if (!this.pointerDown) return;
      const dist = Math.hypot(p.x - this.lastX, p.y - this.lastY);
      if (dist >= 5) {
        this.lastX = p.x;
        this.lastY = p.y;
        this._scrubAt(p.x, p.y, Math.min(1.65, 0.72 + dist * 0.025));
      }
    });

    const endPtr = () => {
      this.pointerDown = false;
    };
    this.canvas.addEventListener('pointerup', endPtr);
    this.canvas.addEventListener('pointercancel', endPtr);
  }

  _scrubAt(x, y, powerScale) {
    const mode = this.getToolMode();
    const toolLv = this.game.state.skills.tool || 0;
    const turboBoost = this.game.turboTimer > 0 ? 1.7 : 1.0;

    const brushR = mode === 'hose' ? 56 : mode === 'sponge' ? 42 : mode === 'steel' ? 38 : 30;
    const basePower = (0.34 + toolLv * 0.14) * powerScale * turboBoost;

    let hitAny = false;
    for (const item of this.items) {
      if (item.done) continue;
      if (Math.hypot(item.x - x, item.y - y) > item.radius + brushR) continue;

      let remHp = 0;
      let hitItem = false;
      const critMult =
        mode === 'steel' && (item.type.id === 'pot' || item.type.id === 'big_plate')
          ? 2.4
          : mode === 'hose'
          ? 2.0
          : mode === 'sponge'
          ? 1.4
          : 1.0;

      for (const b of item.blotches) {
        if (b.hp <= 0) continue;
        const dist = Math.hypot(item.x + b.dx - x, item.y + b.dy - y);
        if (dist <= brushR + b.r * 0.9) {
          b.hp = Math.max(0, b.hp - basePower * critMult);
          hitItem = true;
        }
        remHp += b.hp;
      }

      if (hitItem) {
        hitAny = true;
        item.wobble = (Math.random() - 0.5) * 0.18;
        this._spawnFX(x, y, mode);

        const cleanRatio = 1 - remHp / Math.max(0.01, item.totalMaxHp);
        if (cleanRatio >= 0.86) {
          this._finishItem(item);
        }
      }
    }

    if (hitAny) {
      audio.playHandScrub(mode);
    }
  }

  _finishItem(item) {
    if (item.done) return;
    item.done = true;
    item.doneTimer = 0.28;
    item.blotches.forEach((b) => (b.hp = 0));

    // 同步把 3D 主角手里的这件脏餐具变成闪亮 3D 干净餐具 + 发放手动精洗小费！
    this.game.markCarriedDishCleanFromScrub(item.carryRef);

    // 满屏金星庆祝
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const spd = 70 + Math.random() * 130;
      this.particles.push({
        kind: 'star',
        x: item.x,
        y: item.y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 35,
        r: 5 + Math.random() * 4,
        color: i % 2 === 0 ? '#fde047' : '#ffffff',
        life: 0.55,
        maxLife: 0.55,
      });
    }
    this.floatingTexts.push({
      x: item.x,
      y: item.y - 36,
      text: `✨ ${item.type.name} 洗亮啦！`,
      life: 0.9,
      maxLife: 0.9,
    });
    vibrate('light');
    this._updateHeader();
  }

  _spawnFX(x, y, mode) {
    const count = mode === 'hose' ? 5 : 3;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 30 + Math.random() * 90;
      this.particles.push({
        kind: mode === 'steel' ? 'spark' : 'bubble',
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 14,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 40,
        r: mode === 'steel' ? 3 : 4 + Math.random() * 6,
        color: mode === 'steel' ? '#fb923c' : mode === 'hose' ? '#7dd3fc' : '#ffffff',
        life: 0.42 + Math.random() * 0.25,
        maxLife: 0.67,
      });
    }
  }

  updateAndRender(dt) {
    if (!this.active) return;
    this.elapsed += dt;

    // 高压水枪按住持续喷射
    if (this.pointerDown && this.getToolMode() === 'hose') {
      this._scrubAt(this.pointerX, this.pointerY, dt * 15);
    }

    let needRefill = false;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.scale += (1 - it.scale) * Math.min(1, dt * 14);
      it.wobble *= Math.pow(0.02, dt);
      if (it.done) {
        it.doneTimer -= dt;
        if (it.doneTimer <= 0) {
          this.items.splice(i, 1);
          needRefill = true;
        }
      }
    }

    if (needRefill) {
      this._refillSlots();
      this._updateHeader();
      if (this.items.length === 0 && this.closeTimer <= 0) {
        this.closeTimer = 0.38;
      }
    }

    if (this.closeTimer > 0) {
      this.closeTimer -= dt;
      if (this.closeTimer <= 0) {
        this.close(false);
        return;
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind !== 'bubble') p.vy += 260 * dt;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const f = this.floatingTexts[i];
      f.y -= 45 * dt;
      f.life -= dt;
      if (f.life <= 0) this.floatingTexts.splice(i, 1);
    }

    this._renderCanvas();
  }

  _renderCanvas() {
    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // 清爽水波水槽底色
    const g = ctx.createLinearGradient(0, 0, 0, this.logicalH);
    g.addColorStop(0, '#0ea5e9');
    g.addColorStop(1, '#0369a1');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, this.logicalW, this.logicalH);

    // 柔和动态水波纹
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.22)';
    ctx.lineWidth = 2;
    for (let r = 0; r < 3; r++) {
      const wy = 60 + r * 85;
      ctx.beginPath();
      for (let x = 0; x <= this.logicalW; x += 20) {
        const y = wy + Math.sin(x * 0.035 + this.elapsed * 3 + r) * 6;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // 绘制正在搓洗的 1~2 件餐具
    for (const item of this.items) {
      this._drawDishItem(ctx, item);
    }

    // 绘制气泡/火星特效
    for (const p of this.particles) {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = a;
      if (p.kind === 'bubble') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.beginPath();
        ctx.arc(p.x - p.r * 0.3, p.y - p.r * 0.3, p.r * 0.26, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 绘制跟随手指的活灵活现小手 / 海绵 / 钢丝球！
    if (this.pointerDown || this.items.length > 0) {
      const cx = this.pointerDown ? this.pointerX : (this.items[0]?.x || 180) + Math.sin(this.elapsed * 5) * 32;
      const cy = this.pointerDown ? this.pointerY : (this.items[0]?.y || 145) + Math.cos(this.elapsed * 5) * 14;
      this._drawCursorTool(ctx, cx, cy, this.pointerDown);
    }

    // 飘字
    for (const f of this.floatingTexts) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, (f.life / f.maxLife) * 1.4);
      ctx.textAlign = 'center';
      ctx.font = '900 17px "PingFang SC", sans-serif';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#0f172a';
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = '#fde047';
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }

    ctx.restore();
  }

  _drawDishItem(ctx, item) {
    const r = item.radius;
    const tid = item.type.id;
    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.rotate(item.wobble);
    ctx.scale(item.scale, item.scale);

    // 1. 按 6 款真实餐具外形绘制精美底图！
    if (tid === 'plate' || tid === 'big_plate') {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath(); ctx.arc(3, 7, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = 4; ctx.strokeStyle = '#475569'; ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2);
      ctx.lineWidth = 3.5; ctx.strokeStyle = tid === 'big_plate' ? '#eab308' : '#2563eb'; ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
      ctx.lineWidth = 1.5; ctx.strokeStyle = '#cbd5e1'; ctx.stroke();
    } else if (tid === 'bowl') {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath(); ctx.arc(3, 7, r * 0.96, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#dc2626';
      ctx.beginPath(); ctx.arc(0, 0, r * 0.96, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = 4; ctx.strokeStyle = '#450a0a'; ctx.stroke();
      ctx.fillStyle = '#fffbeb';
      ctx.beginPath(); ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 3; ctx.stroke();
    } else if (tid === 'cup') {
      // 带杯把的玻璃水杯
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 9;
      ctx.beginPath(); ctx.arc(r * 0.56, 0, r * 0.28, -Math.PI * 0.5, Math.PI * 0.5); ctx.stroke();
      drawRoundRect(ctx, -r * 0.58, -r * 0.78, r * 1.16, r * 1.56, 16);
      ctx.fillStyle = 'rgba(224, 242, 254, 0.92)';
      ctx.fill();
      ctx.lineWidth = 4; ctx.strokeStyle = '#0369a1'; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.fillRect(-r * 0.42, -r * 0.62, r * 0.14, r * 1.2);
    } else if (tid === 'chopsticks') {
      // 三根并行/微交错竹筷子
      [-1, 0, 1].forEach((row) => {
        ctx.save();
        ctx.rotate(row * 0.09);
        drawRoundRect(ctx, -r * 0.92, row * 22 - 8, r * 1.84, 16, 7);
        ctx.fillStyle = '#eab676';
        ctx.fill();
        ctx.lineWidth = 3.5; ctx.strokeStyle = '#78350f'; ctx.stroke();
        ctx.restore();
      });
    } else {
      // 炖菜大砂锅（带双耳）
      ctx.fillStyle = '#9a3412';
      drawRoundRect(ctx, -r * 1.12, -16, r * 2.24, 32, 12);
      ctx.fill();
      ctx.lineWidth = 3.5; ctx.strokeStyle = '#431407'; ctx.stroke();
      ctx.fillStyle = '#ea580c';
      ctx.beginPath(); ctx.arc(0, 0, r * 0.94, 0, Math.PI * 2); ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fef3c7';
      ctx.beginPath(); ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2); ctx.fill();
    }

    // 2. 实时油污斑块（搓一下少一点！）
    let remHp = 0;
    for (const b of item.blotches) {
      if (b.hp <= 0) continue;
      remHp += b.hp;
      const ratio = Math.max(0.25, b.hp / b.maxHp);
      ctx.save();
      ctx.translate(b.dx, b.dy);
      ctx.rotate(b.rot);
      ctx.globalAlpha = Math.min(0.92, 0.3 + ratio * 0.65);
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, b.r * ratio, b.r * ratio * 0.78, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 3. 餐具正下方实时洁净度百分比条
    const pct = Math.min(100, Math.round((1 - remHp / Math.max(0.01, item.totalMaxHp)) * 100));
    drawRoundRect(ctx, -46, r + 10, 92, 16, 8);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fill();
    if (pct > 0) {
      drawRoundRect(ctx, -44, r + 12, Math.max(8, 88 * (pct / 100)), 12, 6);
      ctx.fillStyle = pct >= 85 ? '#4ade80' : '#fde047';
      ctx.fill();
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 10px "PingFang SC", sans-serif';
    ctx.fillText(item.done ? '✨ 锃亮！' : `洁净 ${pct}%`, 0, r + 18.5);

    ctx.restore();
  }

  _drawCursorTool(ctx, x, y, active) {
    const mode = this.getToolMode();
    ctx.save();
    ctx.translate(x, y);
    if (active) {
      ctx.rotate(Math.sin(this.elapsed * 30) * 0.25);
      ctx.scale(1.12, 0.92);
    } else {
      ctx.globalAlpha = 0.82;
    }

    if (mode === 'sponge') {
      drawRoundRect(ctx, -24, -16, 48, 32, 8);
      ctx.fillStyle = '#fde047';
      ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = '#713f12'; ctx.stroke();
      drawRoundRect(ctx, -24, -16, 48, 10, 6);
      ctx.fillStyle = '#22c55e';
      ctx.fill();
      ctx.stroke();
    } else if (mode === 'steel') {
      ctx.fillStyle = '#cbd5e1';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, 20, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 2;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        ctx.beginPath(); ctx.arc(Math.cos(a) * 5, Math.sin(a) * 5, 8, a, a + 3.2); ctx.stroke();
      }
    } else if (mode === 'hose') {
      ctx.font = '32px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🔫', 0, 0);
    } else {
      // 徒手搓洗小手！
      ctx.font = '36px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🖐️', 0, 0);
    }
    ctx.restore();
  }
}

// ===== tycoonGame.js =====
/**
 * 《小小洗碗大亨 3D》Three.js 渐进式养成经营主引擎
 * 阶段 1：开局专注刷光一座 3D「小盘子山」（20 件多款脏餐具）→ 拿通关奖励解锁饭店！
 * 阶段 2：踩圈弹跳建起「红火大饭店」→ 3D 顾客进店产脏餐具（洗不完影响营业）→ 雇工、自动洗碗机、升职加薪！
 */






const SAVE_KEY = 'dishwash_tycoon_3d_v2';

// 核心世界站点坐标（开局动线极度紧凑顺手！）
const POS = {
  restaurant: new THREE.Vector3(-6.2, 0, -5.6),
  upgradeHouse: new THREE.Vector3(7.6, 0, -6.4),
  upgradePad: new THREE.Vector3(7.4, 0, -3.7),
  dirtyCounter: new THREE.Vector3(-1.9, 0, 0.0),
  dirtyPickupPad: new THREE.Vector3(-1.9, 0, 1.85),
  cleanRack: new THREE.Vector3(1.4, 0, -4.1),
  cleanDropPad: new THREE.Vector3(1.4, 0, -2.4),
  washStation: new THREE.Vector3(5.2, 0, 0.0),
  washPad: new THREE.Vector3(5.2, 0, 1.9),
  cashZone: new THREE.Vector3(-1.6, 0, 4.1),
  autoWasher: new THREE.Vector3(8.6, 0, -3.0),
  autoWasherPad: new THREE.Vector3(6.6, 0, -2.1),
};

const BASE_TABLES = [
  { x: -7.8, z: 1.6, vip: false, group: 'restaurant' },
  { x: -4.8, z: 1.6, vip: false, group: 'restaurant' },
  { x: -7.8, z: 5.2, vip: false, group: 'patio_tables' },
  { x: -4.8, z: 5.2, vip: false, group: 'patio_tables' },
  { x: -1.8, z: 6.4, vip: true, group: 'vip_banquet' },
  { x: 1.4, z: 6.4, vip: true, group: 'vip_banquet' },
];

class DishwashTycoon3D {
  constructor() {
    this.container = document.getElementById('viewport-3d');
    this.state = this._loadState();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x88d44b);
    this.scene.fog = new THREE.Fog(0x88d44b, 38, 68);

    const w = this.container.clientWidth || 420;
    const h = this.container.clientHeight || 760;
    this.camera = new THREE.PerspectiveCamera(46, w / h, 0.5, 120);
    this.camera.position.set(1.5, 21.5, 19.5);

    const isMobile = window.innerWidth <= 780;
    try {
      this.renderer = new THREE.WebGLRenderer({ antialias: !isMobile, alpha: false, powerPreference: 'default' });
    } catch {
      this.renderer = new THREE.WebGLRenderer({ antialias: false });
    }
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1.5, isMobile ? 1.75 : 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    if ('SRGBColorSpace' in THREE) this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.container.appendChild(this.renderer.domElement);

    // 实体集合
    this.dirtyPile = [];
    this.cleanPile = [];
    this.cashBills = [];
    this.playerCarry = [];
    this.tables = [];
    this.customers = [];
    this.helpers = [];
    this.unlockPads = {};
    this.fxParticles = [];
    this.popInAnimations = []; // 建筑弹跳生长动效 [{ mesh, t }]
    this.autoWasherQueue = [];

    this.restaurantMesh = null;
    this.plotSignMesh = null;
    this.mountainBaseMesh = null;
    this.dirtyCounterMesh = null;
    this.autoWasherMesh = null;
    this.washStationMesh = null;
    this.autoWashTimer = 0;

    // 玩家与状态
    this.playerPos = new THREE.Vector3(1.6, 0, 2.6);
    this.playerYaw = 0;
    this.washProgress = 0;
    this.washStreak = 0;
    this.atWashStation = false;
    this.scrubDismissCooldown = 0;
    this.nearUpgradeLock = false;
    this.pickupTimer = 0;
    this.dropTimer = 0;
    this.customerSpawnTimer = 1.5;
    this.salaryTimer = 14.0;
    this.turboTimer = 0;
    this.turboCooldown = 0;
    this.businessHealth = 100;
    this.warnCooldown = 0;
    this.pendingStageReward = null;
    this.uiSyncTimer = 0;
    this.saveTimer = 0;

    // 摇杆与按键
    this.joyActive = false;
    this.joyOriginX = 0;
    this.joyOriginY = 0;
    this.joyDx = 0;
    this.joyDy = 0;
    this.keys = {};
    this.activeTab = 'skills';
    this.modalOpen = false;

    this._setupLights();
    this._buildWorld();
    this._buildPlayer();
    this._applySavedUnlocks();
    this._seedInitialDishes();
    this._syncPadVisibility();
    this._bindControls();
    this._bindUI();
    this.scrubStation = new HandScrubStation(this);
    this._refreshHUD();

    const loaderEl = document.getElementById('loading-overlay');
    if (loaderEl) loaderEl.classList.add('hidden');

    window.addEventListener('resize', () => this._onResize());
    this.clock = new THREE.Clock();
    this._animate();
  }

  _loadState() {
    const defaults = {
      cash: 10,
      gems: 0,
      totalWashed: 0,
      mountainCleared: false,
      stageIndex: 0,
      promoLevel: 1,
      skills: { tool: 0, capacity: 0, speed: 0, menu: 0 },
      unlocks: {
        double_sink: false,
        restaurant: false,
        helper_1: false,
        patio_tables: false,
        auto_washer: false,
        helper_2: false,
        vip_banquet: false,
      },
      padPaid: {},
    };
    const saved = storageGet(SAVE_KEY, null);
    if (!saved) return defaults;
    return {
      ...defaults,
      ...saved,
      skills: { ...defaults.skills, ...(saved.skills || {}) },
      unlocks: { ...defaults.unlocks, ...(saved.unlocks || {}) },
      padPaid: { ...(saved.padPaid || {}) },
    };
  }

  _saveState() {
    storageSet(SAVE_KEY, this.state);
  }

  _setupLights() {
    const hemi = new THREE.HemisphereLight(0xfffbeb, 0x4d7c0f, 0.96);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff7ed, 1.35);
    sun.position.set(14, 26, 16);
    sun.castShadow = true;
    const isMobile = window.innerWidth <= 780;
    sun.shadow.mapSize.width = isMobile ? 512 : 1024;
    sun.shadow.mapSize.height = isMobile ? 512 : 1024;
    sun.shadow.camera.near = 4;
    sun.shadow.camera.far = 65;
    const d = 22;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0012;
    this.scene.add(sun);
  }

  /* ==================== 搭建 3D 世界（开局清爽聚焦「小盘子山」！） ==================== */
  _buildWorld() {
    const grass = new THREE.Mesh(
      new THREE.PlaneGeometry(90, 90),
      new THREE.MeshStandardMaterial({ color: 0x76c73a, roughness: 0.92 })
    );
    grass.rotation.x = -Math.PI / 2;
    grass.receiveShadow = true;
    this.scene.add(grass);

    const sandMat = new THREE.MeshStandardMaterial({ color: 0xf4e393, roughness: 0.95 });
    const addPadCircle = (x, z, r) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.05, 24), sandMat);
      m.position.set(x, 0.025, z);
      m.receiveShadow = true;
      this.scene.add(m);
    };
    const addPathStrip = (x1, z1, x2, z2, width = 2.0) => {
      const len = Math.hypot(x2 - x1, z2 - z1);
      const m = new THREE.Mesh(new THREE.BoxGeometry(width, 0.05, len), sandMat);
      m.position.set((x1 + x2) / 2, 0.025, (z1 + z2) / 2);
      m.rotation.y = Math.atan2(x2 - x1, z2 - z1);
      m.receiveShadow = true;
      this.scene.add(m);
    };

    addPadCircle(-5.8, 1.8, 4.2); // 饭店空地/未来广场
    addPadCircle(5.2, 1.2, 3.5);  // 洗碗池广场
    addPadCircle(0.8, 12.2, 4.5); // 南门转盘
    addPathStrip(-2.0, 1.4, 5.2, 1.4, 2.3);
    addPathStrip(1.4, -3.0, 5.2, 0.8, 1.7);
    addPathStrip(-1.9, 0.8, 1.4, -3.0, 1.7);
    addPathStrip(5.2, 0.0, 7.4, -3.7, 1.6);
    addPathStrip(-5.2, 4.8, -0.5, 11.5, 2.2);

    // 木栅栏
    const fenceBack = createFenceSegment(28);
    fenceBack.position.set(0, 0, -10.8);
    this.scene.add(fenceBack);

    const fenceLeft = createFenceSegment(22);
    fenceLeft.rotation.y = Math.PI / 2;
    fenceLeft.position.set(-13.5, 0, 0);
    this.scene.add(fenceLeft);

    const fenceRight = createFenceSegment(22);
    fenceRight.rotation.y = Math.PI / 2;
    fenceRight.position.set(13.5, 0, 0);
    this.scene.add(fenceRight);

    // 左上绿松林 + 右上秋枫林
    [
      [-12.5, -13.5, 1.3], [-9.5, -14.0, 1.15], [-6.5, -13.2, 1.25], [-3.5, -14.2, 1.1],
      [-15.2, -9.5, 1.2], [-15.5, -5.0, 1.3], [-15.0, 0.5, 1.1], [-14.8, 5.5, 1.2],
      [-11.2, -12.0, 0.95], [-1.2, -13.5, 1.05],
    ].forEach(([x, z, s]) => {
      const t = createPineTree(s);
      t.position.set(x, 0, z);
      this.scene.add(t);
    });

    [
      [2.2, -13.6, 1.2], [5.4, -14.0, 1.3], [8.8, -13.4, 1.15], [12.0, -13.8, 1.25],
      [15.2, -10.0, 1.2], [15.6, -5.5, 1.15], [15.2, -0.5, 1.25], [15.4, 4.5, 1.1],
      [4.0, -12.2, 0.95], [10.6, -12.1, 1.0],
    ].forEach(([x, z, s]) => {
      const t = createAutumnTree(s);
      t.position.set(x, 0, z);
      this.scene.add(t);
    });

    [[-0.5, -8.5, 1.1], [3.5, -8.0, 0.9], [11.5, 6.2, 1.2], [-11.0, 8.2, 1.0]].forEach(([x, z, s]) => {
      const r = createRock(s);
      r.position.set(x, 0, z);
      this.scene.add(r);
    });

    // 饭店建筑（开局隐藏，刷完小盘子山踩圈解锁后从地面弹跳建起！）
    this.restaurantMesh = createRestaurantBuilding();
    this.restaurantMesh.position.copy(POS.restaurant);
    this.restaurantMesh.visible = false;
    this.scene.add(this.restaurantMesh);

    // 饭店解锁前的工地锁牌
    this.plotSignMesh = createRestaurantPlotSign();
    this.plotSignMesh.position.set(POS.restaurant.x, 0, POS.restaurant.z + 0.6);
    this.scene.add(this.plotSignMesh);

    // UPGRADE 升职小屋 + 小电驴（开局即可用赚到的洗盘费升级工具！）
    const upgradeHouse = createUpgradeHouse();
    upgradeHouse.position.copy(POS.upgradeHouse);
    this.scene.add(upgradeHouse);

    const scooter = createDeliveryScooter();
    scooter.position.set(10.3, 0, -4.4);
    scooter.rotation.y = -0.8;
    this.scene.add(scooter);

    // 小盘子山地台（阶段 1 显示） & 饭店收餐台（饭店开业后替换显示！）
    this.mountainBaseMesh = createDishMountainBase();
    this.mountainBaseMesh.position.copy(POS.dirtyCounter);
    this.scene.add(this.mountainBaseMesh);

    this.dirtyCounterMesh = createDirtyCounter();
    this.dirtyCounterMesh.position.copy(POS.dirtyCounter);
    this.dirtyCounterMesh.visible = false;
    this.scene.add(this.dirtyCounterMesh);

    // 干净餐具交付架 & 洗碗池
    const cleanRack = createCleanRack();
    cleanRack.position.copy(POS.cleanRack);
    this.scene.add(cleanRack);

    this._rebuildWashStation();

    // 地面交互光圈
    this.zoneRings = {
      dirty: this._addFloorZoneRing(POS.dirtyPickupPad.x, POS.dirtyPickupPad.z, 1.3, 0xef4444),
      wash: this._addFloorZoneRing(POS.washPad.x, POS.washPad.z, 1.35, 0x38bdf8),
      clean: this._addFloorZoneRing(POS.cleanDropPad.x, POS.cleanDropPad.z, 1.25, 0x22c55e),
      cash: this._addFloorZoneRing(POS.cashZone.x, POS.cashZone.z, 1.15, 0x4ade80),
      upgrade: this._addFloorZoneRing(POS.upgradePad.x, POS.upgradePad.z, 1.15, 0xfacc15),
    };
    this.zoneRings.cash.visible = false; // 饭店开业后才亮起收银区

    // 餐桌全部先隐藏，等饭店开业 / 扩建时逐批弹起！
    BASE_TABLES.forEach((cfg) => {
      const tbl = createDiningTable(cfg.vip);
      tbl.position.set(cfg.x, 0, cfg.z);
      tbl.visible = false;
      this.scene.add(tbl);
      this.tables.push({ ...cfg, unlocked: false, mesh: tbl, occupant: null });
    });

    // 渐进式解锁圈（初始先全部隐藏，按阶段依次浮现！）
    UNLOCK_PADS.forEach((padDef) => {
      const mesh = createUnlockPad3D(padDef);
      mesh.position.set(padDef.x, 0, padDef.z);
      mesh.visible = false;
      this.scene.add(mesh);
      this.unlockPads[padDef.id] = { def: padDef, mesh, payTimer: 0 };
    });

    this.guideArrow = createGuideArrow();
    this.scene.add(this.guideArrow);
  }

  _addFloorZoneRing(x, z, r, color) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(r - 0.16, r, 24),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.78, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.06, z);
    this.scene.add(ring);
    return ring;
  }

  _popInMesh(mesh) {
    mesh.visible = true;
    mesh.scale.setScalar(0.05);
    this.popInAnimations.push({ mesh, t: 0 });
  }

  _rebuildWashStation() {
    if (this.washStationMesh) this.scene.remove(this.washStationMesh);
    this.washStationMesh = createWashStation(Boolean(this.state.unlocks.double_sink));
    this.washStationMesh.position.copy(POS.washStation);
    if (this.washStationMesh.userData.toolsGroup) {
      this.washStationMesh.userData.toolsGroup.visible = this.state.skills.tool >= 2;
    }
    this.scene.add(this.washStationMesh);
  }

  _buildPlayer() {
    const promo = this.getCurrentPromo();
    this.player = createCharacter3D({
      shirt: promo.shirtColor,
      pants: 0x1e293b,
      hair: 0x5d4037,
      apron: promo.apronColor,
      hatType: promo.hatType,
    });
    this.player.position.copy(this.playerPos);
    this.scene.add(this.player);
  }

  _updatePlayerAppearance() {
    const promo = this.getCurrentPromo();
    if (this.player.userData.torsoMat) this.player.userData.torsoMat.color.setHex(promo.shirtColor);
    if (this.player.userData.apronMesh) this.player.userData.apronMesh.material.color.setHex(promo.apronColor);
    setCharacterHat(this.player, promo.hatType);
  }

  _applySavedUnlocks() {
    for (const [id, unlocked] of Object.entries(this.state.unlocks)) {
      if (unlocked) this._activateUnlockVisuals(id, true);
    }
  }

  _activateUnlockVisuals(id, silent = false) {
    if (this.unlockPads[id]) this.unlockPads[id].mesh.visible = false;

    if (id === 'double_sink') {
      this._rebuildWashStation();
      if (!silent) this._popInMesh(this.washStationMesh);
    } else if (id === 'restaurant') {
      this.plotSignMesh.visible = false;
      this.mountainBaseMesh.visible = false;
      this.dirtyCounterMesh.visible = true;
      this.zoneRings.cash.visible = true;
      if (silent) {
        this.restaurantMesh.visible = true;
      } else {
        this._popInMesh(this.restaurantMesh);
      }
      this.tables.forEach((t) => {
        if (t.group === 'restaurant') {
          t.unlocked = true;
          if (silent) t.mesh.visible = true;
          else this._popInMesh(t.mesh);
        }
      });
      // 如果架子上干净盘不多，饭店开业赠送 6 件开业餐具启动营业！
      while (this.cleanPile.length < 6) {
        this._addCleanDishToRack(pickRandomDishType(2));
      }
      this._layoutDirtyPile();
      this.customerSpawnTimer = 0.8;
    } else if (id === 'patio_tables' || id === 'vip_banquet') {
      this.tables.forEach((t) => {
        if (t.group === id) {
          t.unlocked = true;
          if (silent) t.mesh.visible = true;
          else this._popInMesh(t.mesh);
        }
      });
    } else if (id === 'helper_1') {
      this._spawnHelper(0x0ea5e9, new THREE.Vector3(8.5, 0, 1.0));
    } else if (id === 'helper_2') {
      this._spawnHelper(0xec4899, new THREE.Vector3(2.5, 0, 6.0));
    } else if (id === 'auto_washer') {
      if (!this.autoWasherMesh) {
        this.autoWasherMesh = createAutoWasherMachine();
        this.autoWasherMesh.position.copy(POS.autoWasher);
        this.scene.add(this.autoWasherMesh);
        if (!silent) this._popInMesh(this.autoWasherMesh);
        this.zoneRings.autoWasher = this._addFloorZoneRing(POS.autoWasherPad.x, POS.autoWasherPad.z, 1.25, 0xa855f7);
      }
    }

    if (!silent) {
      audio.playBuildUnlock();
      vibrate('heavy');
      this._spawn3DBurst(this.playerPos.x, 1.4, this.playerPos.z, 0xfde047, 20);
    }
    this._syncPadVisibility();
  }

  _syncPadVisibility() {
    for (const [id, entry] of Object.entries(this.unlockPads)) {
      if (this.state.unlocks[id]) {
        entry.mesh.visible = false;
      } else {
        entry.mesh.visible = Boolean(entry.def.showWhen(this.state));
      }
    }
    // 刷完小盘子山后，把“锁定牌”隐藏让出金色解锁圈！
    if (this.plotSignMesh) {
      this.plotSignMesh.visible = !this.state.mountainCleared && !this.state.unlocks.restaurant;
    }
  }

  _seedInitialDishes() {
    if (!this.state.mountainCleared) {
      // 阶段 1：堆出一座实打实的 20 件 3D「小盘子山」（盘/碗/杯/筷混搭堆叠！）
      const remain = Math.max(1, INITIAL_MOUNTAIN_COUNT - this.state.totalWashed);
      const cycle = ['plate', 'bowl', 'cup', 'chopsticks'];
      for (let i = 0; i < remain; i++) {
        const def = DISH_TYPES.find((d) => d.id === cycle[i % cycle.length]);
        this._addDirtyDishToCounter(def);
      }
      // 恢复已经洗过的干净架数量
      for (let i = 0; i < Math.min(12, this.state.totalWashed); i++) {
        this._addCleanDishToRack(pickRandomDishType(1));
      }
    } else if (this.state.unlocks.restaurant) {
      // 已解锁饭店的续玩存档：放 3 件开场脏餐具 + 6 件干净餐具
      for (let i = 0; i < 3; i++) this._addDirtyDishToCounter(pickRandomDishType(this.state.stageIndex + 1));
      for (let i = 0; i < 6; i++) this._addCleanDishToRack(pickRandomDishType(2));
    } else {
      // 刚刷完小盘子山还没建饭店的续玩存档
      for (let i = 0; i < 8; i++) this._addCleanDishToRack(pickRandomDishType(1));
    }
  }

  /* ==================== 数值查询 ==================== */
  getCurrentPromo() {
    return PROMOTIONS.find((p) => p.level === this.state.promoLevel) || PROMOTIONS[0];
  }
  getNextPromo() {
    return PROMOTIONS.find((p) => p.level === this.state.promoLevel + 1) || null;
  }
  getCurrentMission() {
    return STAGE_MISSIONS[this.state.stageIndex] || null;
  }
  getCarryCapacity() {
    const def = SKILL_UPGRADES.find((s) => s.id === 'capacity');
    return def.values[Math.min(def.maxLevel, this.state.skills.capacity)];
  }
  getMoveSpeed() {
    const def = SKILL_UPGRADES.find((s) => s.id === 'speed');
    const base = def.values[Math.min(def.maxLevel, this.state.skills.speed)];
    return this.turboTimer > 0 ? base * 1.55 : base;
  }
  getWashSpeedMultiplier() {
    const toolLv = this.state.skills.tool;
    const base = 1.05 + toolLv * 0.72;
    const doubleMult = this.state.unlocks.double_sink ? 1.85 : 1.0;
    const promoMult = 1 + (this.state.promoLevel - 1) * 0.18;
    const turboMult = this.turboTimer > 0 ? 2.0 : 1.0;
    return base * doubleMult * promoMult * turboMult;
  }
  getIncomeMultiplier() {
    const menuDef = SKILL_UPGRADES.find((s) => s.id === 'menu');
    const menuMult = menuDef.values[Math.min(menuDef.maxLevel, this.state.skills.menu)];
    return menuMult * this.getCurrentPromo().incomeMult;
  }
  getMaxDirtyLimit() {
    let limit = 12;
    if (this.state.unlocks.patio_tables) limit += 5;
    if (this.state.unlocks.vip_banquet) limit += 6;
    return limit;
  }

  /* ==================== 3D 小盘子山金字塔堆叠 & 饭店收餐台堆叠 ==================== */
  _addDirtyDishToCounter(dishDef) {
    const mesh = createDish3D(dishDef.id, true);
    this.scene.add(mesh);
    this.dirtyPile.push({ type: dishDef, mesh });
    this._layoutDirtyPile();
  }

  _layoutDirtyPile() {
    if (!this.state.unlocks.restaurant) {
      // 阶段 1：堆成一座 5 柱圆环金字塔形「3D 小盘子山」，视觉超高超爽！
      const spots = [
        [0, 0],
        [-0.78, -0.45],
        [0.78, -0.45],
        [-0.72, 0.55],
        [0.72, 0.55],
      ];
      const heights = [0, 0, 0, 0, 0];
      this.dirtyPile.forEach((item, idx) => {
        // 中间柱多叠高一点形成“小山峰”造型！
        const spotIdx = idx % 5 === 0 ? 0 : (idx % 4) + 1;
        const [ox, oz] = spots[spotIdx];
        const y = 0.34 + heights[spotIdx];
        item.mesh.position.set(POS.dirtyCounter.x + ox, y, POS.dirtyCounter.z + oz);
        item.mesh.rotation.y = (idx * 1.1) % (Math.PI * 2);
        heights[spotIdx] += item.mesh.userData.stackHeight || 0.16;
      });
      return;
    }

    // 阶段 2（饭店开业后）：整整齐齐堆在不锈钢收餐台上
    const cols = 3;
    const colHeights = [0, 0, 0];
    this.dirtyPile.forEach((item, idx) => {
      const c = idx % cols;
      const ox = (c - 1) * 0.85;
      const y = 1.08 + colHeights[c];
      item.mesh.position.set(POS.dirtyCounter.x + ox, y, POS.dirtyCounter.z);
      item.mesh.rotation.y = (idx * 0.9) % (Math.PI * 2);
      colHeights[c] += item.mesh.userData.stackHeight || 0.14;
    });
  }

  _addCleanDishToRack(dishDef) {
    const mesh = createDish3D(dishDef.id, false);
    this.scene.add(mesh);
    this.cleanPile.push({ type: dishDef, mesh });
    this._layoutCleanRack();
  }

  _layoutCleanRack() {
    const cols = 3;
    const colHeights = [0, 0, 0];
    this.cleanPile.forEach((item, idx) => {
      const visIdx = Math.min(idx, 23);
      const c = visIdx % cols;
      const ox = (c - 1) * 0.72;
      const y = 1.04 + colHeights[c];
      item.mesh.position.set(POS.cleanRack.x + ox, y, POS.cleanRack.z);
      colHeights[c] += Math.min(0.11, item.mesh.userData.stackHeight || 0.1);
    });
  }

  _layoutPlayerCarry() {
    const slot = this.player.userData.carrySlot;
    while (slot.children.length) slot.remove(slot.children[0]);
    let y = 0;
    this.playerCarry.forEach((item, idx) => {
      item.mesh.position.set(0, y, 0);
      item.mesh.rotation.y = idx * 0.5;
      slot.add(item.mesh);
      y += item.mesh.userData.stackHeight || 0.15;
    });
  }

  _spawnCashAtZone(amount) {
    const mesh = createCashBill();
    const idx = this.cashBills.length;
    const col = idx % 3;
    const row = Math.floor(idx / 3) % 3;
    const layer = Math.floor(idx / 9);
    mesh.position.set(
      POS.cashZone.x + (col - 1) * 0.58,
      0.1 + layer * 0.11,
      POS.cashZone.z + (row - 1) * 0.42
    );
    this.scene.add(mesh);
    this.cashBills.push({ amount, mesh });
  }

  /* ==================== 顾客进店与饭店营业（仅在解锁饭店后激活！） ==================== */
  _spawnCustomer() {
    if (!this.state.unlocks.restaurant) return;
    const freeTables = this.tables.filter((t) => t.unlocked && !t.occupant);
    if (freeTables.length === 0) return;

    const table = freeTables[Math.floor(Math.random() * freeTables.length)];
    const shirts = [0xec4899, 0x06b6d4, 0xf97316, 0x8b5cf6, 0x22c55e, 0xeab308];
    const mesh = createCharacter3D({
      shirt: shirts[Math.floor(Math.random() * shirts.length)],
      pants: 0x334155,
      hair: Math.random() > 0.5 ? 0x1e293b : 0x78350f,
    });
    mesh.position.set(-1.0 + (Math.random() - 0.5) * 3, 0, 12.2);
    this.scene.add(mesh);

    const cust = { mesh, table, state: 'walking_in', timer: 0, angryIcon: null };
    table.occupant = cust;
    this.customers.push(cust);
  }

  _updateCustomers(dt) {
    // 饭店还没解锁前，完全不刷顾客、不扣营业度，专心解压刷小盘子山！
    if (!this.state.unlocks.restaurant) return;

    const unlockedCount = this.tables.filter((t) => t.unlocked).length;
    this.customerSpawnTimer -= dt;
    if (this.customerSpawnTimer <= 0) {
      this._spawnCustomer();
      this.customerSpawnTimer = Math.max(1.6, 3.6 - unlockedCount * 0.32);
    }

    const dirtyFull = this.dirtyPile.length >= this.getMaxDirtyLimit();
    const noCleanDishes = this.cleanPile.length === 0;

    if (dirtyFull || noCleanDishes) {
      this.businessHealth = Math.max(10, this.businessHealth - dt * 10);
      if (this.warnCooldown <= 0) {
        this.warnCooldown = 6.5;
        audio.playWarning();
        this._showToast(
          dirtyFull
            ? '⚠️ 脏餐具台堆满啦！顾客生气离开，快去收盘洗碗！'
            : '⚠️ 干净餐具架空了！饭店缺碗上菜，快去上架！'
        );
      }
    } else {
      const ratio = this.dirtyPile.length / this.getMaxDirtyLimit();
      const targetHealth = ratio > 0.72 ? 68 : 100;
      this.businessHealth += (targetHealth - this.businessHealth) * Math.min(1, dt * 2.2);
    }
    if (this.warnCooldown > 0) this.warnCooldown -= dt;

    for (let i = this.customers.length - 1; i >= 0; i--) {
      const c = this.customers[i];
      if (c.state === 'walking_in') {
        const arrived = this._moveCharToward(c.mesh, c.table.x - 1.25, c.table.z, 4.4, dt);
        if (arrived) {
          c.mesh.rotation.y = Math.PI / 2;
          if (this.dirtyPile.length >= this.getMaxDirtyLimit() || this.cleanPile.length === 0) {
            c.state = 'angry_leave';
            c.timer = 1.2;
            c.table.occupant = null;
            const anger = new THREE.Mesh(
              new THREE.OctahedronGeometry(0.32, 0),
              new THREE.MeshBasicMaterial({ color: 0xef4444 })
            );
            anger.position.set(0, 2.2, 0);
            c.mesh.add(anger);
            c.angryIcon = anger;
            this._spawn3DBurst(c.mesh.position.x, 1.9, c.mesh.position.z, 0xef4444, 7);
          } else {
            const usedClean = this.cleanPile.pop();
            if (usedClean) {
              this.scene.remove(usedClean.mesh);
              this._layoutCleanRack();
            }
            c.state = 'eating';
            c.timer = 2.8 + Math.random() * 1.4;
            if (c.table.mesh.userData.foodMesh) c.table.mesh.userData.foodMesh.visible = true;
          }
        }
      } else if (c.state === 'eating') {
        c.timer -= dt;
        c.mesh.position.y = Math.abs(Math.sin(this.clock.elapsedTime * 7)) * 0.08;
        if (c.timer <= 0) {
          c.mesh.position.y = 0;
          if (c.table.mesh.userData.foodMesh) c.table.mesh.userData.foodMesh.visible = false;
          const stageNum = this.state.stageIndex + 1;
          const dishCount = c.table.vip ? 2 : Math.random() < 0.45 ? 2 : 1;
          let mealValue = 0;
          for (let d = 0; d < dishCount; d++) {
            const dishDef = pickRandomDishType(stageNum);
            mealValue += dishDef.value;
            if (this.dirtyPile.length < this.getMaxDirtyLimit()) {
              this._addDirtyDishToCounter(dishDef);
            }
          }
          const healthFactor = this.businessHealth < 40 ? 0.5 : 1.0;
          const cashPay = Math.max(4, Math.round(mealValue * this.getIncomeMultiplier() * healthFactor * (c.table.vip ? 1.6 : 1)));
          this._spawnCashAtZone(cashPay);

          if (c.table.vip && Math.random() < 0.45) {
            this.state.gems += 2;
            this._spawn3DBurst(c.table.x, 1.5, c.table.z, 0x38bdf8, 8);
          }

          c.table.occupant = null;
          c.state = 'leaving';
        }
      } else if (c.state === 'angry_leave') {
        c.timer -= dt;
        if (c.angryIcon) c.angryIcon.rotation.y += dt * 5;
        if (c.timer <= 0) c.state = 'leaving';
      } else if (c.state === 'leaving') {
        const done = this._moveCharToward(c.mesh, 1.5, 13.5, 4.8, dt);
        if (done) {
          this.scene.remove(c.mesh);
          this.customers.splice(i, 1);
        }
      }
    }
  }

  /* ==================== 雇佣的 3D 洗碗小工 ==================== */
  _spawnHelper(shirt, pos) {
    const mesh = createCharacter3D({ shirt, pants: 0x1e293b, hair: 0x3e2723, apron: 0xffffff, hatType: 'cap' });
    mesh.position.copy(pos);
    this.scene.add(mesh);
    this.helpers.push({ mesh, state: 'to_dirty', carry: [], timer: 0, capacity: 4 });
  }

  _layoutHelperCarry(h) {
    const slot = h.mesh.userData.carrySlot;
    while (slot.children.length) slot.remove(slot.children[0]);
    let y = 0;
    h.carry.forEach((item) => {
      item.mesh.position.set(0, y, 0);
      slot.add(item.mesh);
      y += item.mesh.userData.stackHeight || 0.14;
    });
  }

  _updateHelpers(dt) {
    for (const h of this.helpers) {
      if (h.state === 'to_dirty') {
        const arrived = this._moveCharToward(h.mesh, POS.dirtyPickupPad.x + 0.8, POS.dirtyPickupPad.z, 5.2, dt);
        if (arrived) {
          if (this.dirtyPile.length > 0 && h.carry.length < h.capacity) {
            h.timer += dt;
            if (h.timer >= 0.22) {
              h.timer = 0;
              const taken = this.dirtyPile.pop();
              this.scene.remove(taken.mesh);
              this._layoutDirtyPile();
              h.carry.push({ type: taken.type, dirty: true, mesh: createDish3D(taken.type.id, true) });
              this._layoutHelperCarry(h);
            }
          } else if (h.carry.length > 0) {
            h.state = 'to_wash';
            h.timer = 0;
          }
        }
      } else if (h.state === 'to_wash') {
        const target = this.state.unlocks.auto_washer ? POS.autoWasherPad : POS.washPad;
        const arrived = this._moveCharToward(h.mesh, target.x, target.z, 5.2, dt);
        if (arrived) {
          if (this.state.unlocks.auto_washer) {
            h.carry.forEach((c) => this.autoWasherQueue.push(c.type));
            h.carry = [];
            this._layoutHelperCarry(h);
            h.state = 'to_dirty';
          } else {
            h.state = 'washing';
            h.timer = 0;
          }
        }
      } else if (h.state === 'washing') {
        h.timer += dt * (1.2 + this.state.skills.tool * 0.45);
        const dirtyItem = h.carry.find((c) => c.dirty);
        if (dirtyItem) {
          if (h.timer >= dirtyItem.type.washTime) {
            h.timer = 0;
            dirtyItem.dirty = false;
            dirtyItem.mesh = createDish3D(dirtyItem.type.id, false);
            this._layoutHelperCarry(h);
            this._onOneDishWashed(dirtyItem.type, h.mesh.position.x, h.mesh.position.z, false);
          }
        } else {
          h.state = 'to_clean';
        }
      } else if (h.state === 'to_clean') {
        const arrived = this._moveCharToward(h.mesh, POS.cleanDropPad.x, POS.cleanDropPad.z, 5.2, dt);
        if (arrived) {
          h.carry.forEach((c) => this._addCleanDishToRack(c.type));
          h.carry = [];
          this._layoutHelperCarry(h);
          h.state = 'to_dirty';
        }
      }
    }
  }

  _updateAutoWasher(dt) {
    if (!this.state.unlocks.auto_washer || !this.autoWasherMesh) return;
    if (this.autoWasherMesh.userData.beacon) {
      this.autoWasherMesh.userData.beacon.rotation.y += dt * (this.autoWasherQueue.length > 0 ? 7 : 1.5);
    }
    if (this.autoWasherQueue.length === 0) return;

    this.autoWashTimer += dt * (2.6 + this.state.skills.tool * 0.7);
    if (this.autoWashTimer >= 0.65) {
      this.autoWashTimer = 0;
      const doneDish = this.autoWasherQueue.shift();
      this._addCleanDishToRack(doneDish);
      this._onOneDishWashed(doneDish, POS.autoWasher.x, POS.autoWasher.z, false);
    }
  }

  /* ==================== 玩家交互循环 ==================== */
  _updatePlayer(dt) {
    let mx = this.joyDx;
    let my = this.joyDy;
    if (this.keys.KeyW || this.keys.ArrowUp) my -= 1;
    if (this.keys.KeyS || this.keys.ArrowDown) my += 1;
    if (this.keys.KeyA || this.keys.ArrowLeft) mx -= 1;
    if (this.keys.KeyD || this.keys.ArrowRight) mx += 1;

    const mag = Math.hypot(mx, my);
    if (mag > 0.08) {
      const nx = mx / Math.max(1, mag);
      const ny = my / Math.max(1, mag);
      const spd = this.getMoveSpeed();
      this.playerPos.x = Math.max(-11.8, Math.min(11.8, this.playerPos.x + nx * spd * dt));
      this.playerPos.z = Math.max(-9.2, Math.min(11.0, this.playerPos.z + ny * spd * dt));

      const targetYaw = Math.atan2(nx, ny);
      let diff = targetYaw - this.playerYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerYaw += diff * Math.min(1, dt * 14);
      this._animateCharWalk(this.player, dt, 12, this.playerCarry.length > 0);
    } else {
      this._animateCharIdle(this.player, this.playerCarry.length > 0);
    }

    this.player.position.copy(this.playerPos);
    this.player.rotation.y = this.playerYaw;

    // 1. 捡钞票
    if (this.cashBills.length > 0 && this.playerPos.distanceTo(POS.cashZone) < 2.2) {
      while (this.cashBills.length > 0) {
        const bill = this.cashBills.pop();
        this.scene.remove(bill.mesh);
        this.state.cash += bill.amount;
      }
      audio.playCash();
      vibrate('light');
      this._spawn3DBurst(this.playerPos.x, 1.5, this.playerPos.z, 0x4ade80, 10);
    }

    // 2. 在小盘子山 / 收餐台搬脏餐具
    const hasCleanInHand = this.playerCarry.some((c) => !c.dirty);
    if (!hasCleanInHand && this.playerPos.distanceTo(POS.dirtyPickupPad) < 2.25) {
      this.pickupTimer += dt;
      if (this.pickupTimer >= 0.13 && this.dirtyPile.length > 0 && this.playerCarry.length < this.getCarryCapacity()) {
        this.pickupTimer = 0;
        const taken = this.dirtyPile.pop();
        this.scene.remove(taken.mesh);
        this._layoutDirtyPile();
        this.playerCarry.push({
          type: taken.type,
          dirty: true,
          mesh: createDish3D(taken.type.id, true),
        });
        this._layoutPlayerCarry();
        audio.playPickup(this.playerCarry.length);
      }
    } else {
      this.pickupTimer = 0;
    }

    // 3. 在洗碗池：优先弹出【🖐️ 实时手搓洗碗特写台】亲手搓亮餐具！
    const dirtyInHand = this.playerCarry.filter((c) => c.dirty);
    if (this.scrubDismissCooldown > 0) {
      this.scrubDismissCooldown = Math.max(0, this.scrubDismissCooldown - dt);
    }
    this.atWashStation = dirtyInHand.length > 0 && this.playerPos.distanceTo(POS.washPad) < 2.3;
    if (this.atWashStation) {
      // 站进洗碗池且未处于跳过冷却时，自动弹出亲手搓洗特写台（释放摇杆防卡住！）
      if (!this.modalOpen && !this.scrubStation.active && this.scrubDismissCooldown <= 0) {
        this.joyActive = false;
        this.joyDx = 0;
        this.joyDy = 0;
        document.getElementById('joy-base')?.classList.add('hidden');
        this.scrubStation.open();
      } else if (!this.scrubStation.active) {
        // 如果玩家手动关掉了特写，站着也能较慢自动冲洗不卡死
        const targetItem = dirtyInHand[0];
        this.washProgress += dt * this.getWashSpeedMultiplier() * 0.45;
        if (Math.random() < 0.25) {
          this._spawn3DBurst(POS.washStation.x + (Math.random() - 0.5) * 1.4, 1.25, POS.washStation.z, 0x7dd3fc, 1);
        }
        if (this.washProgress >= targetItem.type.washTime) {
          this.washProgress = 0;
          const batchCount = this.state.unlocks.double_sink ? 2 : 1;
          dirtyInHand.slice(0, batchCount).forEach((item) => {
            item.dirty = false;
            item.mesh = createDish3D(item.type.id, false);
            this._onOneDishWashed(item.type, POS.washStation.x, POS.washStation.z, true);
          });
          this._layoutPlayerCarry();
        }
      }
    } else {
      this.washProgress = 0;
    }

    // 4. 在全自动洗碗机倾倒脏餐具
    if (this.state.unlocks.auto_washer && dirtyInHand.length > 0 && this.playerPos.distanceTo(POS.autoWasherPad) < 2.15) {
      const rest = [];
      this.playerCarry.forEach((c) => {
        if (c.dirty) this.autoWasherQueue.push(c.type);
        else rest.push(c);
      });
      this.playerCarry = rest;
      this._layoutPlayerCarry();
      audio.playPickup(6);
      this._showToast('🤖 已投入全自动洗碗机，正在轰隆狂洗！');
    }

    // 5. 在干净餐具架交付洗净餐具 → 换取洗碗工钱！
    const cleanInHand = this.playerCarry.filter((c) => !c.dirty);
    if (cleanInHand.length > 0 && this.playerPos.distanceTo(POS.cleanDropPad) < 2.25) {
      this.dropTimer += dt;
      if (this.dropTimer >= 0.09) {
        this.dropTimer = 0;
        const idx = this.playerCarry.findIndex((c) => !c.dirty);
        if (idx !== -1) {
          const [placed] = this.playerCarry.splice(idx, 1);
          this._layoutPlayerCarry();
          this._addCleanDishToRack(placed.type);
          // 阶段 1（刷小盘子山）单件给丰厚工钱，让你轻松体验升级与存钱开饭店！
          const basePay = this.state.unlocks.restaurant ? placed.type.value * 0.45 : placed.type.value * 0.65;
          const bonus = Math.max(3, Math.round(basePay * this.getIncomeMultiplier()));
          this.state.cash += bonus;
          audio.playCash();
          this._spawn3DBurst(POS.cleanRack.x, 1.5, POS.cleanRack.z, 0x38bdf8, 5);
        }
      }
    } else {
      this.dropTimer = 0;
    }

    // 6. 走到 UPGRADE 小屋门口自动弹出
    const atUpgrade = this.playerPos.distanceTo(POS.upgradePad) < 1.55;
    if (atUpgrade && !this.nearUpgradeLock && !this.modalOpen) {
      this.nearUpgradeLock = true;
      this.openUpgradeModal();
    } else if (!atUpgrade) {
      this.nearUpgradeLock = false;
    }

    // 7. 踩到已显现的地面解锁圈花钱建新设施！
    for (const [id, entry] of Object.entries(this.unlockPads)) {
      if (this.state.unlocks[id] || !entry.mesh.visible) continue;
      const dist = Math.hypot(this.playerPos.x - entry.def.x, this.playerPos.z - entry.def.z);
      if (dist < 1.65) {
        const paid = this.state.padPaid[id] || 0;
        const left = entry.def.cost - paid;
        if (left > 0 && this.state.cash > 0) {
          entry.payTimer += dt;
          if (entry.payTimer >= 0.055) {
            entry.payTimer = 0;
            const step = Math.min(left, this.state.cash, Math.max(1, Math.ceil(entry.def.cost / 14)));
            this.state.cash -= step;
            this.state.padPaid[id] = paid + step;
            audio.playCash();
            this._spawn3DBurst(entry.def.x, 0.5, entry.def.z, 0x4ade80, 3);
            if (this.state.padPaid[id] >= entry.def.cost) {
              this.state.unlocks[id] = true;
              this._activateUnlockVisuals(id, false);
              if (id === 'restaurant') {
                this._showToast('🎉 红火大饭店盛大开业！顾客陆续进店，别让脏盘堆满哦！');
              } else {
                this._showToast(`🎉 解锁成功：【${entry.def.name}】已投入运营！`);
              }
              this._checkMissionProgress();
              this._saveState();
            }
          }
        }
      }
    }
  }

  _onOneDishWashed(dishDef, x, z, isPlayer) {
    this.state.totalWashed += 1;
    this.washStreak += 1;
    if (isPlayer) {
      audio.playWashDing(this.washStreak);
      vibrate('light');
    }
    this._spawn3DBurst(x, 1.35, z, 0xfde047, isPlayer ? 8 : 4);

    if (this.state.totalWashed % 15 === 0) {
      this.state.gems += 2;
    }

    // 检查是否刚刚刷完【小盘子山】！
    if (!this.state.mountainCleared && this.state.totalWashed >= INITIAL_MOUNTAIN_COUNT) {
      this.state.mountainCleared = true;
      this._saveState();
    }

    this._syncPadVisibility();
    this._checkMissionProgress();
  }

  markCarriedDishCleanFromScrub(carryRef) {
    if (!carryRef || !carryRef.dirty) return;
    carryRef.dirty = false;
    carryRef.mesh = createDish3D(carryRef.type.id, false);
    this._layoutPlayerCarry();
    // 亲手搓洗额外奖励精洗小费！
    const tip = Math.max(2, Math.round(carryRef.type.value * 0.3 * this.getIncomeMultiplier()));
    this.state.cash += tip;
    this._onOneDishWashed(carryRef.type, POS.washStation.x, POS.washStation.z, true);
    this._refreshHUD();
  }

  triggerManualWashBoost() {
    const dirtyInHand = this.playerCarry.filter((c) => c.dirty);
    if (dirtyInHand.length === 0) {
      this._showToast(
        this.state.unlocks.restaurant
          ? '手里还没拿脏餐具，快去【收餐台】搬一摞！'
          : '先去【小盘子山】抱起脏盘子/碗/杯子！'
      );
      return;
    }
    if (!this.atWashStation) {
      this._showToast('走到蓝色【洗碗池】圈里就可以亲手搓洗啦！');
      return;
    }
    // 立即打开亲手搓洗特写台（如果已打开则当作拍洗加速）
    if (!this.scrubStation.active) {
      this.scrubDismissCooldown = 0;
      this.scrubStation.open();
      return;
    }
    this.washProgress += 0.48;
    audio.playSlapBoost();
    vibrate('light');
    this._spawn3DBurst(POS.washStation.x, 1.35, POS.washStation.z, 0x38bdf8, 7);
  }

  _checkMissionProgress() {
    const m = this.getCurrentMission();
    if (!m || this.pendingStageReward) return;
    const washedOk = this.state.totalWashed >= m.targetWashed;
    const unlockOk = !m.reqUnlock || Boolean(this.state.unlocks[m.reqUnlock]);
    if (washedOk && unlockOk) {
      this.pendingStageReward = m;
      audio.playPromote();
      vibrate('heavy');
      this._openStageClearModal(m);
    }
  }

  _updateSalaryAndTurbo(dt) {
    // 饭店开业后（或晋升 Lv.2+ 后）定期发工资
    if (this.state.unlocks.restaurant || this.state.promoLevel >= 2) {
      this.salaryTimer -= dt;
      if (this.salaryTimer <= 0) {
        this.salaryTimer = 14.0;
        const promo = this.getCurrentPromo();
        this.state.cash += promo.salary;
        audio.playCash();
        this._showToast(`💰 发工资啦！【${promo.title}】底薪 +💵${promo.salary}`);
        this._spawn3DBurst(this.playerPos.x, 2.0, this.playerPos.z, 0xfacc15, 10);
      }
    }
    if (this.turboTimer > 0) this.turboTimer = Math.max(0, this.turboTimer - dt);
    if (this.turboCooldown > 0) this.turboCooldown = Math.max(0, this.turboCooldown - dt);
  }

  /* ==================== 3D 跳动红色箭头智能指路 ==================== */
  _updateGuideArrow(time) {
    let targetPos = POS.dirtyPickupPad;
    const hasDirty = this.playerCarry.some((c) => c.dirty);
    const hasClean = this.playerCarry.some((c) => !c.dirty);

    // 最高优先级：刷完小盘子山后，直接用红箭头指着【建红火大饭店】大解锁圈！
    if (this.state.mountainCleared && !this.state.unlocks.restaurant) {
      const restPad = UNLOCK_PADS.find((p) => p.id === 'restaurant');
      if (this.state.cash >= restPad.cost - (this.state.padPaid.restaurant || 0)) {
        targetPos = new THREE.Vector3(restPad.x, 0, restPad.z);
      } else if (hasClean) {
        targetPos = POS.cleanDropPad;
      } else if (hasDirty) {
        targetPos = POS.washPad;
      }
    } else if (hasClean) {
      targetPos = POS.cleanDropPad;
    } else if (hasDirty) {
      targetPos = this.state.unlocks.auto_washer ? POS.autoWasherPad : POS.washPad;
    } else if (this.cashBills.length >= 2) {
      targetPos = POS.cashZone;
    } else {
      // 如果当前任务要求解锁设施且钱够，指引去踩解锁圈！
      const mission = this.getCurrentMission();
      if (mission?.reqUnlock && !this.state.unlocks[mission.reqUnlock]) {
        const pad = UNLOCK_PADS.find((p) => p.id === mission.reqUnlock);
        if (pad && this.unlockPads[pad.id]?.mesh.visible && this.state.cash >= pad.cost - (this.state.padPaid[pad.id] || 0)) {
          targetPos = new THREE.Vector3(pad.x, 0, pad.z);
        }
      }
    }

    this.guideArrow.position.set(targetPos.x, 2.5 + Math.sin(time * 5.5) * 0.35, targetPos.z);
    this.guideArrow.rotation.y = time * 2.2;
  }

  /* ==================== 角色动画、建筑弹跳生长与粒子 ==================== */
  _moveCharToward(charMesh, tx, tz, speed, dt) {
    const dx = tx - charMesh.position.x;
    const dz = tz - charMesh.position.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.16) {
      this._animateCharIdle(charMesh, false);
      return true;
    }
    const step = Math.min(d, speed * dt);
    charMesh.position.x += (dx / d) * step;
    charMesh.position.z += (dz / d) * step;
    charMesh.rotation.y = Math.atan2(dx, dz);
    this._animateCharWalk(charMesh, dt, 10, charMesh.userData.carrySlot?.children.length > 0);
    return false;
  }

  _animateCharWalk(mesh, dt, rate, carrying) {
    mesh.userData.walkPhase = (mesh.userData.walkPhase || 0) + dt * rate;
    const s = Math.sin(mesh.userData.walkPhase);
    mesh.userData.leftLeg.rotation.x = s * 0.6;
    mesh.userData.rightLeg.rotation.x = -s * 0.6;
    if (carrying) {
      mesh.userData.leftArm.rotation.x = -1.35;
      mesh.userData.rightArm.rotation.x = -1.35;
      mesh.userData.carrySlot.rotation.z = s * 0.06;
    } else {
      mesh.userData.leftArm.rotation.x = -s * 0.5;
      mesh.userData.rightArm.rotation.x = s * 0.5;
    }
  }

  _animateCharIdle(mesh, carrying) {
    mesh.userData.leftLeg.rotation.x *= 0.75;
    mesh.userData.rightLeg.rotation.x *= 0.75;
    if (carrying) {
      mesh.userData.leftArm.rotation.x = -1.35;
      mesh.userData.rightArm.rotation.x = -1.35;
    } else {
      mesh.userData.leftArm.rotation.x *= 0.75;
      mesh.userData.rightArm.rotation.x *= 0.75;
    }
  }

  _spawn3DBurst(x, y, z, colorHex, count = 8) {
    const geo = new THREE.SphereGeometry(0.11, 6, 5);
    const matP = new THREE.MeshBasicMaterial({ color: colorHex });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, matP);
      m.position.set(x, y, z);
      this.scene.add(m);
      const a = Math.random() * Math.PI * 2;
      const spd = 1.4 + Math.random() * 2.8;
      this.fxParticles.push({
        mesh: m,
        vx: Math.cos(a) * spd,
        vy: 2.2 + Math.random() * 3.0,
        vz: Math.sin(a) * spd,
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.7,
      });
    }
  }

  _updateParticlesAndPopIns(dt) {
    for (let i = this.fxParticles.length - 1; i >= 0; i--) {
      const p = this.fxParticles[i];
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.vy -= 9.5 * dt;
      p.life -= dt;
      p.mesh.scale.setScalar(Math.max(0.01, p.life / p.maxLife));
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.fxParticles.splice(i, 1);
      }
    }

    for (let i = this.popInAnimations.length - 1; i >= 0; i--) {
      const a = this.popInAnimations[i];
      a.t += dt * 3.2;
      if (a.t >= 1) {
        a.mesh.scale.setScalar(1);
        this.popInAnimations.splice(i, 1);
      } else {
        // 弹性过冲拔地而起效果！
        const s = 1 + Math.sin(a.t * Math.PI) * 0.18 * (1 - a.t) - Math.pow(1 - a.t, 3);
        a.mesh.scale.setScalar(Math.max(0.05, s));
      }
    }
  }

  _animate() {
    requestAnimationFrame(() => this._animate());
    const dt = Math.min(0.05, this.clock.getDelta());
    const t = this.clock.elapsedTime;

    this._updatePlayer(dt);
    this._updateCustomers(dt);
    this._updateHelpers(dt);
    this._updateAutoWasher(dt);
    this._updateSalaryAndTurbo(dt);
    this._updateParticlesAndPopIns(dt);
    this._updateGuideArrow(t);
    if (this.scrubStation && this.scrubStation.active) {
      this.scrubStation.updateAndRender(dt);
    }

    Object.values(this.zoneRings).forEach((ring, i) => {
      if (!ring || !ring.visible) return;
      const s = 1 + Math.sin(t * 4 + i) * 0.05;
      ring.scale.set(s, s, 1);
    });

    const desiredCamX = this.playerPos.x * 0.65;
    const desiredCamZ = this.playerPos.z * 0.65 + 18.4;
    this.camera.position.x += (desiredCamX - this.camera.position.x) * Math.min(1, dt * 5.5);
    this.camera.position.z += (desiredCamZ - this.camera.position.z) * Math.min(1, dt * 5.5);
    this.camera.position.y = 21.5;
    this.camera.lookAt(this.camera.position.x, 0.2, this.camera.position.z - 16.0);

    this.renderer.render(this.scene, this.camera);

    this.uiSyncTimer += dt;
    if (this.uiSyncTimer >= 0.14) {
      this.uiSyncTimer = 0;
      this._refreshHUD();
    }
    this.saveTimer += dt;
    if (this.saveTimer >= 4.0) {
      this.saveTimer = 0;
      this._saveState();
    }
  }

  _onResize() {
    const w = this.container.clientWidth || 420;
    const h = this.container.clientHeight || 760;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  /* ==================== 虚拟摇杆 & 键盘控制 ==================== */
  _bindControls() {
    const canvas = this.renderer.domElement;
    const joyBase = document.getElementById('joy-base');
    const joyKnob = document.getElementById('joy-knob');

    canvas.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

    canvas.addEventListener('pointerdown', (e) => {
      if (this.modalOpen) return;
      this.joyActive = true;
      const rect = this.container.getBoundingClientRect();
      this.joyOriginX = e.clientX - rect.left;
      this.joyOriginY = e.clientY - rect.top;
      this.joyDx = 0;
      this.joyDy = 0;
      joyBase.style.left = `${this.joyOriginX}px`;
      joyBase.style.top = `${this.joyOriginY}px`;
      joyBase.classList.remove('hidden');
      joyKnob.style.transform = 'translate(-50%, -50%)';
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!this.joyActive) return;
      const rect = this.container.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const dx = x - this.joyOriginX;
      const dy = y - this.joyOriginY;
      const maxR = 46;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(maxR, dist);
      const ang = Math.atan2(dy, dx);
      const kx = Math.cos(ang) * clamped;
      const ky = Math.sin(ang) * clamped;
      joyKnob.style.transform = `translate(calc(-50% + ${kx}px), calc(-50% + ${ky}px))`;
      this.joyDx = dist > 6 ? kx / maxR : 0;
      this.joyDy = dist > 6 ? ky / maxR : 0;
    });

    const endJoy = () => {
      this.joyActive = false;
      this.joyDx = 0;
      this.joyDy = 0;
      joyBase.classList.add('hidden');
    };
    canvas.addEventListener('pointerup', endJoy);
    canvas.addEventListener('pointercancel', endJoy);

    window.addEventListener('keydown', (e) => {
      this.keys[e.code] = true;
      if (e.code === 'Space') {
        e.preventDefault();
        this.triggerManualWashBoost();
      }
    });
    window.addEventListener('keyup', (e) => {
      this.keys[e.code] = false;
    });
  }

  /* ==================== UI 与弹窗逻辑 ==================== */
  _bindUI() {
    document.getElementById('btn-mute').addEventListener('click', () => {
      const m = audio.toggleMute();
      document.getElementById('btn-mute').textContent = m ? '🔇' : '🔊';
    });

    document.getElementById('btn-turbo').addEventListener('click', () => {
      if (this.turboTimer > 0) return;
      if (this.turboCooldown > 0) {
        this._showToast(`⚡ 加速冷却中 (${Math.ceil(this.turboCooldown)}s)`);
        return;
      }
      this.turboTimer = 15;
      this.turboCooldown = 28;
      audio.playBuildUnlock();
      vibrate('medium');
      this._showToast('⚡ 狂飙加速启动！移速×1.5、洗碗×2 持续 15 秒！');
    });

    document.getElementById('btn-upgrade-open').addEventListener('click', () => this.openUpgradeModal());
    document.getElementById('btn-close-upgrade').addEventListener('click', () => this.closeUpgradeModal());

    document.getElementById('tab-skills').addEventListener('click', () => {
      this.activeTab = 'skills';
      this._renderUpgradeModalBody();
    });
    document.getElementById('tab-promo').addEventListener('click', () => {
      this.activeTab = 'promo';
      this._renderUpgradeModalBody();
    });

    document.getElementById('btn-slap-wash').addEventListener('click', () => this.triggerManualWashBoost());

    document.getElementById('btn-claim-stage').addEventListener('click', () => {
      if (!this.pendingStageReward) return;
      const m = this.pendingStageReward;
      this.state.cash += m.rewardCash;
      this.state.gems += m.rewardGems;
      this.state.stageIndex += 1;
      this.pendingStageReward = null;
      this.modalOpen = false;
      document.getElementById('modal-stage-clear').classList.add('hidden');
      audio.playCash();
      this._syncPadVisibility();
      this._saveState();
      this._refreshHUD();
      this._showToast(
        m.stage === 1
          ? '🏠 领奖成功！快跟着红箭头去左侧踩圈建起【红火大饭店】！'
          : `🎉 领取通关奖励 +💵${m.rewardCash} +💎${m.rewardGems}！`
      );
    });

    document.getElementById('btn-reset-save').addEventListener('click', () => {
      if (confirm('确定要清空存档，从【小盘子山】重新开始吗？')) {
        storageSet(SAVE_KEY, null);
        localStorage.removeItem(SAVE_KEY);
        location.reload();
      }
    });
  }

  openUpgradeModal() {
    this.modalOpen = true;
    document.getElementById('modal-upgrade').classList.remove('hidden');
    this._renderUpgradeModalBody();
  }

  closeUpgradeModal() {
    this.modalOpen = false;
    document.getElementById('modal-upgrade').classList.add('hidden');
  }

  _openStageClearModal(m) {
    if (this.scrubStation && this.scrubStation.active) {
      this.scrubStation.close(false);
    }
    this.modalOpen = true;
    document.getElementById('stage-clear-title').textContent = `🎉 ${m.name} 通关！`;
    document.getElementById('stage-clear-sub').textContent = m.clearSub || '表现超棒，发放通关奖金！';
    document.getElementById('stage-clear-reward').textContent = `💵 +${m.rewardCash} 钞票    💎 +${m.rewardGems} 钻石`;
    document.getElementById('modal-stage-clear').classList.remove('hidden');
  }

  _renderUpgradeModalBody() {
    document.getElementById('tab-skills').classList.toggle('active', this.activeTab === 'skills');
    document.getElementById('tab-promo').classList.toggle('active', this.activeTab === 'promo');
    const body = document.getElementById('upgrade-modal-body');
    body.innerHTML = '';

    if (this.activeTab === 'skills') {
      SKILL_UPGRADES.forEach((sk) => {
        const lv = this.state.skills[sk.id] || 0;
        const isMax = lv >= sk.maxLevel;
        const cost = getSkillCost(sk, lv);
        const canAfford = !isMax && this.state.cash >= cost;

        const sub =
          sk.id === 'tool'
            ? `当前：${sk.tierLabels[lv]}`
            : sk.id === 'capacity'
            ? `当前一次可端：${sk.values[lv]} 件`
            : sk.id === 'speed'
            ? `当前移速：Lv.${lv + 1}`
            : `当前收益倍率：×${sk.values[lv]}`;

        const row = document.createElement('div');
        row.className = 'up-row';
        row.innerHTML = `
          <div class="up-icon">${sk.icon}</div>
          <div class="up-info">
            <div class="up-title">${sk.name} <span class="up-lv">Lv.${lv}/${sk.maxLevel}</span></div>
            <div class="up-sub">${sub}</div>
            <div class="up-desc">${sk.desc}</div>
          </div>
          <button class="up-buy-btn ${canAfford ? 'ready' : ''}" ${isMax || !canAfford ? 'disabled' : ''}>
            ${isMax ? '已满级' : `💵 ${cost}`}
          </button>
        `;
        row.querySelector('button').addEventListener('click', () => {
          if (isMax || this.state.cash < cost) return;
          this.state.cash -= cost;
          this.state.skills[sk.id] = lv + 1;
          audio.playBuildUnlock();
          vibrate('medium');
          if (sk.id === 'tool') this._rebuildWashStation();
          this._saveState();
          this._renderUpgradeModalBody();
          this._refreshHUD();
        });
        body.appendChild(row);
      });
    } else {
      const cur = this.getCurrentPromo();
      const next = this.getNextPromo();
      const card = document.createElement('div');
      card.className = 'promo-card';
      card.innerHTML = `
        <div class="promo-cur">
          <span class="promo-badge">当前职位 Lv.${cur.level}</span>
          <h4>🎖️ ${cur.title}</h4>
          <p>定期底薪：<strong>💵 ${cur.salary} / 次</strong> · 全店收益 <strong>×${cur.incomeMult}</strong></p>
          <p class="promo-desc">${cur.desc}</p>
        </div>
      `;
      body.appendChild(card);

      if (next) {
        const washedOk = this.state.totalWashed >= next.reqWashed;
        const cashOk = this.state.cash >= next.costCash;
        const gemOk = this.state.gems >= next.costGems;
        const canPromo = washedOk && cashOk && gemOk;

        const nextBox = document.createElement('div');
        nextBox.className = 'promo-next';
        nextBox.innerHTML = `
          <div class="promo-next-head">下一职位：<strong>👑 ${next.title}</strong></div>
          <div class="promo-perk">升职收益：底薪涨至 💵${next.salary} · 收益 ×${next.incomeMult} · 解锁专属 3D 职场装扮！</div>
          <div class="promo-reqs">
            <span class="${washedOk ? 'ok' : ''}">🍽️ 累计洗碗 ${this.state.totalWashed}/${next.reqWashed}</span>
            <span class="${cashOk ? 'ok' : ''}">💵 钞票 ${this.state.cash}/${next.costCash}</span>
            <span class="${gemOk ? 'ok' : ''}">💎 钻石 ${this.state.gems}/${next.costGems}</span>
          </div>
          <button id="btn-do-promote" class="promo-btn ${canPromo ? 'ready' : ''}" ${canPromo ? '' : 'disabled'}>
            ${canPromo ? '🎉 立即升职加薪！' : '条件尚未满足'}
          </button>
        `;
        nextBox.querySelector('#btn-do-promote').addEventListener('click', () => {
          if (!canPromo) return;
          this.state.cash -= next.costCash;
          this.state.gems -= next.costGems;
          this.state.promoLevel = next.level;
          this._updatePlayerAppearance();
          audio.playPromote();
          vibrate('heavy');
          this._spawn3DBurst(this.playerPos.x, 1.8, this.playerPos.z, 0xfacc15, 24);
          this._saveState();
          this._renderUpgradeModalBody();
          this._refreshHUD();
          this._showToast(`👑 恭喜升职加薪！晋升为【${next.title}】！`);
        });
        body.appendChild(nextBox);
      } else {
        const maxDiv = document.createElement('div');
        maxDiv.className = 'promo-next';
        maxDiv.innerHTML = '<div class="promo-next-head">🏆 你已登顶餐饮洗碗帝国大老板！尽情扩建吧！</div>';
        body.appendChild(maxDiv);
      }
    }
  }

  _refreshHUD() {
    document.getElementById('hud-cash').textContent = Math.floor(this.state.cash).toLocaleString();
    document.getElementById('hud-gems').textContent = String(this.state.gems);
    const promo = this.getCurrentPromo();
    document.getElementById('hud-job').textContent = `Lv.${promo.level} ${promo.title}`;
    document.getElementById('hud-washed').textContent = `${this.state.totalWashed}`;

    const bizEl = document.getElementById('hud-biz');
    if (!this.state.unlocks.restaurant) {
      if (!this.state.mountainCleared) {
        const leftMountain = Math.max(0, INITIAL_MOUNTAIN_COUNT - this.state.totalWashed);
        bizEl.className = 'biz-pill warn';
        bizEl.textContent = `⛰️ 小盘子山剩余：${leftMountain} 件（刷完解锁饭店！）`;
      } else {
        bizEl.className = 'biz-pill ok';
        bizEl.textContent = '🏠 小山已刷光！快去左侧踩圈建【红火大饭店】！';
      }
    } else {
      const dirtyCount = this.dirtyPile.length;
      const maxDirty = this.getMaxDirtyLimit();
      const cleanCount = this.cleanPile.length;
      const healthPct = Math.round(this.businessHealth);
      if (dirtyCount >= maxDirty || cleanCount === 0) {
        bizEl.className = 'biz-pill danger';
        bizEl.textContent = `🚨 饭店受阻 ${healthPct}% | 脏:${dirtyCount}/${maxDirty} 净:${cleanCount}`;
      } else if (dirtyCount >= maxDirty * 0.72 || cleanCount <= 2) {
        bizEl.className = 'biz-pill warn';
        bizEl.textContent = `⚠️ 餐具告急 ${healthPct}% | 脏:${dirtyCount}/${maxDirty} 净:${cleanCount}`;
      } else {
        bizEl.className = 'biz-pill ok';
        bizEl.textContent = `🏪 红火营业 ${healthPct}% | 脏:${dirtyCount}/${maxDirty} 净:${cleanCount}`;
      }
    }

    const m = this.getCurrentMission();
    const missionEl = document.getElementById('hud-mission');
    if (m) {
      missionEl.textContent = `${m.name}：${m.hint}（${Math.min(this.state.totalWashed, m.targetWashed)}/${m.targetWashed}）`;
    } else {
      missionEl.textContent = `🏆 全部 5 大主线已通关！当前已洗净 ${this.state.totalWashed} 件餐具，自由养成扩张帝国！`;
    }

    const turboEl = document.getElementById('turbo-label');
    if (this.turboTimer > 0) turboEl.textContent = `${Math.ceil(this.turboTimer)}s`;
    else if (this.turboCooldown > 0) turboEl.textContent = `冷${Math.ceil(this.turboCooldown)}s`;
    else turboEl.textContent = '加速';

    const nextPromo = this.getNextPromo();
    const canPromo =
      nextPromo &&
      this.state.totalWashed >= nextPromo.reqWashed &&
      this.state.cash >= nextPromo.costCash &&
      this.state.gems >= nextPromo.costGems;
    document.getElementById('promo-dot').classList.toggle('hidden', !canPromo);

    const slapBtn = document.getElementById('btn-slap-wash');
    slapBtn.classList.toggle('active-glow', this.atWashStation);
    const dirtyHand = this.playerCarry.filter((c) => c.dirty).length;
    const cleanHand = this.playerCarry.filter((c) => !c.dirty).length;
    document.getElementById('carry-pill').textContent = `双手：脏 ${dirtyHand} · 净 ${cleanHand} / ${this.getCarryCapacity()}`;
  }

  _showToast(msg) {
    const el = document.getElementById('toast-3d');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(this._toastHandle);
    this._toastHandle = setTimeout(() => el.classList.add('hidden'), 2800);
  }
}

new DishwashTycoon3D();
})(window.THREE);
