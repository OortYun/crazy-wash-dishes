/**
 * 《疯狂洗盘子》纯 Canvas 2D 游戏主引擎
 * 第 1 关：100 个小瓷盘（手洗 1 个 → 一次洗一双 → 10 个上抹布/钢丝球 → 泡沫狂拍）
 * 第 2 关：10,000 个大盘子（重型钢丝刷 → 高压水枪 → 自动滚筒机 → 泡泡核弹 → 超声波龙卷风）
 */

import {
  LOGICAL_WIDTH,
  LOGICAL_HEIGHT,
  isWeChat,
  initWeChatShare,
  createMainCanvas,
  bindInput,
  vibrate,
  storageGet,
  storageSet,
  requestFrame,
  nowMs,
} from './platform.js';
import { audio } from './audio.js';
import { STAGE_CONFIGS, DIRT_TYPES, getStackLandmark, getFinalTitle } from './config.js';

const SAVE_KEY = 'crazy_wash_dishes_save_v1';

// 竖屏核心交互区域 (420 x 760)
const SINK_RECT = { x: 14, y: 124, w: 392, h: 394 };
const UPGRADE_BTN = { x: 16, y: 528, w: 388, h: 58 };
const TOOL_BTN = { x: 16, y: 598, w: 118, h: 108 };
const SLAP_BTN = { x: 144, y: 598, w: 132, h: 108 };
const SOAP_BTN = { x: 286, y: 598, w: 118, h: 108 };

function roundRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function inRect(px, py, r) {
  return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export class WashDishesGame {
  constructor() {
    const { canvas, dpr, screenWidth, screenHeight } = createMainCanvas();
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = dpr;
    this.screenWidth = screenWidth;
    this.screenHeight = screenHeight;
    this._computeTransform();

    this.saveData = storageGet(SAVE_KEY, {
      bestTotalTime: null,
      bestStage1Time: null,
      clearedAll: false,
    });

    initWeChatShare(() => {
      if (this.saveData.bestTotalTime) {
        return `我仅用 ${this.saveData.bestTotalTime} 秒狂洗 10,100 个盘子！第 2 关一万个大盘子敢来挑战吗？`;
      }
      return '第 1 关手洗 100 个小瓷盘，第 2 关直接洗一万个大盘子！超级解压！';
    });

    this.scene = 'menu'; // 'menu' | 'play' | 'intermission' | 'victory'
    this.stageIdx = 0;
    this.stage = STAGE_CONFIGS[0];
    this.tierIdx = 0;
    this.activeTool = 'sponge'; // 'sponge' | 'steel'

    // 局内核心计数
    this.washed = 0;
    this.stage1Time = 0;
    this.stage2Time = 0;
    this.stageElapsed = 0;
    this.totalSlaps = 0;
    this.streak = 0;
    this.streakTimer = 0;
    this.peakPerSec = 0;
    this.recentCleanTimestamps = [];

    // 道具能量与自动流水线累积器
    this.soapCharge = 0; // 0 ~ 100
    this.autoCarry = 0;
    this.autoFxTimer = 0;
    this.bossSpawned = false;

    // 实体列表
    this.plates = [];
    this.flyingPlates = [];
    this.particles = [];
    this.bubbles = [];
    this.floatingTexts = [];
    this.shockwaves = [];

    // 工业机具动画状态
    this.rollerX = SINK_RECT.x + 50;
    this.rollerDir = 1;
    this.cycloneAngle = 0;
    this.screenShake = 0;
    this.screenFlash = 0;
    this.flashColor = '#fde047';
    this.slapBtnPop = 1;

    // 指针状态
    this.pointerDown = false;
    this.pointerX = LOGICAL_WIDTH / 2;
    this.pointerY = 300;
    this.lastScrubX = 0;
    this.lastScrubY = 0;
    this.pointerInsideSink = false;

    this.toastMsg = '';
    this.toastTimer = 0;
    this.elapsed = 0;
    this.lastFrameTs = nowMs();

    this._initBgBubbles();
    this._bindAllInput();

    if (!isWeChat && typeof window !== 'undefined') {
      window.addEventListener('resize', () => this._handleResize());
    }
  }

  _computeTransform() {
    const sx = this.screenWidth / LOGICAL_WIDTH;
    const sy = this.screenHeight / LOGICAL_HEIGHT;
    this.viewScale = Math.min(sx, sy);
    this.offsetX = (this.screenWidth - LOGICAL_WIDTH * this.viewScale) / 2;
    this.offsetY = (this.screenHeight - LOGICAL_HEIGHT * this.viewScale) / 2;
  }

  _handleResize() {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    this.dpr = Math.min(window.devicePixelRatio || 2, 3);
    this.screenWidth = Math.round(rect.width);
    this.screenHeight = Math.round(rect.height);
    this.canvas.width = Math.round(this.screenWidth * this.dpr);
    this.canvas.height = Math.round(this.screenHeight * this.dpr);
    this._computeTransform();
  }

  _toLogical(sx, sy) {
    return {
      x: (sx - this.offsetX) / this.viewScale,
      y: (sy - this.offsetY) / this.viewScale,
    };
  }

  _initBgBubbles() {
    this.bubbles = [];
    for (let i = 0; i < 20; i++) {
      this.bubbles.push({
        x: Math.random() * LOGICAL_WIDTH,
        y: Math.random() * LOGICAL_HEIGHT,
        r: 6 + Math.random() * 14,
        vy: 14 + Math.random() * 24,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  _bindAllInput() {
    bindInput(this.canvas, (sx, sy) => this._toLogical(sx, sy), {
      onDown: (x, y) => this._onDown(x, y),
      onMove: (x, y) => this._onMove(x, y),
      onUp: (x, y) => this._onUp(x, y),
      onHover: (x, y) => {
        this.pointerX = x;
        this.pointerY = y;
        this.pointerInsideSink = inRect(x, y, SINK_RECT);
      },
      onSpaceSlap: () => {
        if (this.scene === 'play') this.triggerSlapWave();
      },
      onSkillKey: () => {
        if (this.scene === 'play') this.triggerSoapBomb();
      },
    });
  }

  start() {
    const loop = (ts) => {
      const now = ts || nowMs();
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTs) / 1000));
      this.lastFrameTs = now;
      this.update(dt);
      this.render();
      requestFrame(loop);
    };
    requestFrame(loop);
  }

  get currentUpgrade() {
    return this.stage.upgrades[this.tierIdx] || this.stage.upgrades[0];
  }

  get nextUpgrade() {
    return this.stage.upgrades[this.tierIdx + 1] || null;
  }

  get canUpgradeNow() {
    return Boolean(this.nextUpgrade && this.washed >= this.nextUpgrade.unlockAt);
  }

  get effectiveToolKind() {
    const up = this.currentUpgrade;
    if (up.toolStyle === 'cyclone') return 'cyclone';
    if (up.toolStyle === 'hose' && this.activeTool !== 'steel') return 'hose';
    if (up.unlocksToolSwitch) return this.activeTool; // 'sponge' or 'steel'
    return up.toolStyle;
  }

  showToast(msg, dur = 1.9) {
    this.toastMsg = msg;
    this.toastTimer = dur;
  }

  /* ==================== 开始关卡 & 生成脏盘子 ==================== */
  startStage(stageIdx) {
    this.stageIdx = stageIdx;
    this.stage = STAGE_CONFIGS[stageIdx] || STAGE_CONFIGS[0];
    this.scene = 'play';
    this.tierIdx = 0;
    this.activeTool = stageIdx === 1 ? 'steel' : 'sponge';
    this.washed = 0;
    this.stageElapsed = 0;
    if (stageIdx === 0) {
      this.stage1Time = 0;
      this.stage2Time = 0;
      this.totalSlaps = 0;
      this.peakPerSec = 0;
    }
    this.streak = 0;
    this.streakTimer = 0;
    this.recentCleanTimestamps = [];
    this.soapCharge = stageIdx === 1 ? 50 : 0;
    this.autoCarry = 0;
    this.bossSpawned = false;

    this.plates = [];
    this.flyingPlates = [];
    this.particles = [];
    this.floatingTexts = [];
    this.shockwaves = [];

    this._rebuildPlateGrid();
    audio.playUpgrade();
    this.showToast(
      stageIdx === 0
        ? '🖐️ 第 1 关：先徒手洗 1 个，洗够 3 个就能升级洗一双！'
        : '🚚 第 2 关：一万个大盘子来了！狂搓狂拍升级工业神器！',
      2.6
    );
  }

  _pickDirtType() {
    if (this.stageIdx === 0 && this.tierIdx < 2) {
      // 上工具前只出轻度油污和红油盘，保证徒手搓也不卡手
      return Math.random() < 0.72 ? 'grease' : 'chili';
    }
    const r = Math.random();
    if (r < 0.08) return 'royal'; // 8% 青花彩蛋盘！
    if (r < 0.36) return 'burnt'; // 焦黑锅巴盘（钢丝球暴击！）
    if (r < 0.68) return 'chili';
    return 'grease';
  }

  _createPlate(x, y, radius, isBoss = false) {
    const dirtKind = isBoss ? 'burnt' : this._pickDirtType();
    const meta = DIRT_TYPES[dirtKind];
    const blotchCount = isBoss ? 34 : this.stageIdx === 0 ? 11 : 13;
    const blotches = [];

    for (let i = 0; i < blotchCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const dist = Math.sqrt(Math.random()) * (radius * 0.64);
      const isSpeck = i % 4 === 0;
      const maxHp = isBoss ? 2.6 : dirtKind === 'burnt' ? 1.55 : 1.0;
      blotches.push({
        dx: Math.cos(a) * dist,
        dy: Math.sin(a) * dist,
        r: isSpeck ? radius * (0.08 + Math.random() * 0.07) : radius * (0.2 + Math.random() * 0.14),
        hp: maxHp,
        maxHp,
        color: isSpeck ? meta.speckColor : meta.colors[i % meta.colors.length],
        rot: Math.random() * Math.PI,
      });
    }

    return {
      x,
      y,
      radius,
      dirtKind,
      isBoss,
      blotches,
      totalMaxHp: blotches.reduce((sum, b) => sum + b.maxHp, 0),
      scale: 0.25,
      targetScale: 1,
      wobble: 0,
      cleaningDone: false,
      flashTimer: 0,
      entryPop: 1,
    };
  }

  _computeSlotLayout(slots, cols) {
    const rows = Math.ceil(slots / cols);
    const padX = 24;
    const padY = 44;
    const usableW = SINK_RECT.w - padX * 2;
    const usableH = SINK_RECT.h - padY * 2;
    const cellW = usableW / cols;
    const cellH = usableH / rows;
    const maxR = Math.min(cellW, cellH) * 0.43;
    const radius = Math.max(36, Math.min(92, maxR * (this.stageIdx === 1 ? 1.06 : 1.0)));

    const positions = [];
    for (let i = 0; i < slots; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const rowItems = row === rows - 1 ? slots - row * cols : cols;
      const rowWidth = rowItems * cellW;
      const rowStartX = SINK_RECT.x + (SINK_RECT.w - rowWidth) / 2;
      positions.push({
        x: rowStartX + col * cellW + cellW / 2,
        y: SINK_RECT.y + padY + row * cellH + cellH / 2 + 8,
        radius,
      });
    }
    return positions;
  }

  _rebuildPlateGrid() {
    if (this.bossSpawned) return;
    const up = this.currentUpgrade;
    const layout = this._computeSlotLayout(up.slots, up.cols);
    const oldPlates = this.plates.filter((p) => !p.cleaningDone);
    this.plates = layout.map((pos, idx) => {
      if (oldPlates[idx]) {
        const p = oldPlates[idx];
        const ratio = pos.radius / p.radius;
        p.x = pos.x;
        p.y = pos.y;
        p.radius = pos.radius;
        p.blotches.forEach((b) => {
          b.dx *= ratio;
          b.dy *= ratio;
          b.r *= ratio;
        });
        return p;
      }
      return this._createPlate(pos.x, pos.y, pos.radius, false);
    });
  }

  _spawnBossPlate() {
    this.bossSpawned = true;
    const cx = SINK_RECT.x + SINK_RECT.w / 2;
    const cy = SINK_RECT.y + SINK_RECT.h / 2 + 12;
    const boss = this._createPlate(cx, cy, 122, true);
    this.plates = [boss];
    this.screenShake = 0.45;
    this.screenFlash = 0.4;
    this.flashColor = '#fde047';
    audio.playUpgrade();
    vibrate('heavy');
    this._spawnFloatingText(cx, cy - 135, `👑 压轴大盘：${this.stage.bossName}！`, '#fde047', 17);
  }

  /* ==================== 核心搓洗 + 狂拍伤害计算 ==================== */
  _damagePlateAt(plate, px, py, radius, power, isSlap = false) {
    if (plate.cleaningDone) return false;
    const tool = this.effectiveToolKind;
    const dirtMeta = DIRT_TYPES[plate.dirtKind];

    // 克制倍率：海绵打油盘 ×1.6，钢丝球打焦底盘 ×2.6！
    let mult = 1.0;
    let isCrit = false;
    if (tool === 'steel' && dirtMeta.weakTo === 'steel') {
      mult = 2.6;
      isCrit = true;
    } else if (tool === 'sponge' && dirtMeta.weakTo === 'sponge') {
      mult = 1.55;
      isCrit = true;
    } else if (tool === 'hose' || tool === 'cyclone') {
      mult = 2.0;
      isCrit = true;
    } else if (tool === 'sponge' && plate.dirtKind === 'burnt') {
      mult = 0.65;
    }

    let hitAny = false;
    let remainingHp = 0;

    for (const b of plate.blotches) {
      if (b.hp <= 0) continue;
      const bx = plate.x + b.dx;
      const by = plate.y + b.dy;
      const dist = Math.hypot(bx - px, by - py);
      if (isSlap || dist <= radius + b.r * 0.95) {
        const falloff = isSlap ? 1.0 : Math.max(0.45, 1 - dist / (radius + b.r + 12));
        b.hp = Math.max(0, b.hp - power * mult * falloff);
        hitAny = true;
      }
      remainingHp += b.hp;
    }

    if (hitAny) {
      plate.wobble = (Math.random() - 0.5) * (isSlap ? 0.28 : 0.14);
      if (isSlap) plate.scale = 0.9;

      // 产生对应工具的超解压特效粒子！
      if (tool === 'steel' && (plate.dirtKind === 'burnt' || isCrit)) {
        this._spawnSparks(px, py, 5);
      } else if (tool === 'hose' || tool === 'cyclone') {
        this._spawnWaterDrops(px, py, 6);
      } else {
        this._spawnSoapBubbles(px, py, isSlap ? 6 : 3);
      }

      // 当残留油污低于 14% → 瞬间“叮✨”闪亮收光！
      const cleanRatio = 1 - remainingHp / Math.max(0.01, plate.totalMaxHp);
      if (cleanRatio >= 0.86) {
        this._completePlate(plate);
      }
    }

    return hitAny;
  }

  _completePlate(plate) {
    if (plate.cleaningDone) return;
    plate.cleaningDone = true;
    plate.blotches.forEach((b) => (b.hp = 0));
    plate.flashTimer = 0.2;

    const up = this.currentUpgrade;
    let gained = plate.isBoss ? 1 : up.batchValue;
    const isRoyal = plate.dirtKind === 'royal' && !plate.isBoss;
    if (isRoyal) {
      gained = Math.max(gained * 2, gained + 2);
      this.soapCharge = Math.min(100, this.soapCharge + 35);
    }

    // 控制压轴 Boss 盘精准在 target - 1 时触发
    if (!plate.isBoss && !this.bossSpawned && this.washed + gained >= this.stage.target - 1) {
      gained = Math.max(0, this.stage.target - 1 - this.washed);
    }

    this.washed = Math.min(this.stage.target, this.washed + gained);
    this.streak += 1;
    this.streakTimer = 2.6;

    // 统计实时每秒洗盘数
    const now = this.elapsed;
    for (let k = 0; k < Math.min(20, gained); k++) {
      this.recentCleanTimestamps.push({ t: now, count: gained / Math.min(20, gained) });
    }

    // 积攒洗洁精大招能量
    if (up.unlocksSoapSkill) {
      this.soapCharge = Math.min(100, this.soapCharge + (this.stageIdx === 0 ? 15 : 18));
    }

    audio.playCleanDing(this.streak);
    vibrate(plate.isBoss ? 'heavy' : 'light');

    this._spawnSparkles(plate.x, plate.y, plate.isBoss ? 28 : 11);
    const label = plate.isBoss
      ? '✨ 压轴大盘洗净！！'
      : isRoyal
      ? `🏺 青花暴击 +${gained}！`
      : gained > 1
      ? `✨ 叮！+${gained} 大盘`
      : '✨ 叮！+1';
    this._spawnFloatingText(
      plate.x,
      plate.y - plate.radius * 0.45,
      label,
      isRoyal || plate.isBoss ? '#fde047' : '#ffffff',
      plate.isBoss ? 22 : gained >= 20 ? 20 : 16
    );

    // 飞向右侧干净白瓷塔！
    this.flyingPlates.push({
      sx: plate.x,
      sy: plate.y,
      ex: 382,
      ey: 96,
      r: Math.min(44, plate.radius * 0.72),
      t: 0,
      dur: 0.34,
      rimColor: plate.isBoss ? '#f59e0b' : this.stage.rimColor,
      isBoss: plate.isBoss,
    });

    // 判断是否刚刚触发了新升级节点提醒
    if (this.canUpgradeNow && this.washed - gained < this.nextUpgrade.unlockAt) {
      audio.playUpgrade();
      this._spawnFloatingText(LOGICAL_WIDTH / 2, UPGRADE_BTN.y - 16, `⬆️ 新升级解锁：${this.nextUpgrade.name}！`, '#fde047', 17);
    }

    // 判定 Boss 触发或关卡完成
    if (plate.isBoss && this.washed >= this.stage.target) {
      this._onStageComplete();
      return;
    }

    if (!this.bossSpawned && this.washed >= this.stage.target - 1) {
      setTimeout(() => {
        if (this.scene === 'play' && !this.bossSpawned) {
          this._spawnBossPlate();
        }
      }, 240);
      return;
    }

    // 立刻在原槽位滑入一个新脏盘子！
    const idx = this.plates.indexOf(plate);
    if (idx !== -1) {
      setTimeout(() => {
        if (this.scene !== 'play' || this.bossSpawned) return;
        const pos = this._computeSlotLayout(this.currentUpgrade.slots, this.currentUpgrade.cols)[idx];
        if (pos) {
          this.plates[idx] = this._createPlate(pos.x, pos.y, pos.radius, false);
        }
      }, 150);
    }
  }

  /* ==================== “拍呗！” 全水槽狂拍冲击波 ==================== */
  triggerSlapWave(originX = null, originY = null) {
    if (this.scene !== 'play') return;
    const up = this.currentUpgrade;
    this.totalSlaps += 1;
    this.slapBtnPop = 0.86;
    this.screenShake = Math.max(this.screenShake, up.splashNeighbors ? 0.16 : 0.09);

    const cx = originX ?? SINK_RECT.x + SINK_RECT.w / 2;
    const cy = originY ?? SINK_RECT.y + SINK_RECT.h / 2;

    audio.playSlap(Boolean(up.splashNeighbors));
    vibrate('light');

    this.shockwaves.push({
      x: cx,
      y: cy,
      r: 18,
      maxR: up.splashNeighbors ? 210 : 120,
      life: 0.28,
      maxLife: 0.28,
      color: this.effectiveToolKind === 'steel' ? '#fb923c' : '#38bdf8',
    });

    // 徒手/一双前期打中最近那 1-2 个盘；解锁拍呗/工业神器后一巴掌震碎全槽所有盘子！
    const targets = up.splashNeighbors
      ? [...this.plates]
      : [...this.plates].sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy)).slice(0, up.slots <= 2 ? up.slots : 2);

    targets.forEach((p) => {
      if (!p.cleaningDone) {
        this._damagePlateAt(p, p.x, p.y, p.radius * 1.3, up.slapPower, true);
      }
    });
  }

  /* ==================== 🧴 全屏洗洁精泡泡核弹大招 ==================== */
  triggerSoapBomb() {
    if (this.scene !== 'play') return;
    const up = this.currentUpgrade;
    if (!up.unlocksSoapSkill) {
      this.showToast('再多洗几个盘子就能解锁【洗洁精泡泡大招】啦！', 1.6);
      return;
    }
    if (this.soapCharge < 100) {
      this.showToast(`泡泡能量充能中 (${Math.floor(this.soapCharge)}%)，多搓几下就满！`, 1.4);
      return;
    }

    this.soapCharge = 0;
    this.screenFlash = 0.45;
    this.flashColor = '#38bdf8';
    this.screenShake = 0.32;
    audio.playSoapBomb();
    vibrate('heavy');

    // 漫天巨型彩虹肥皂泡！
    for (let i = 0; i < 36; i++) {
      this._spawnSoapBubbles(
        SINK_RECT.x + Math.random() * SINK_RECT.w,
        SINK_RECT.y + Math.random() * SINK_RECT.h,
        1
      );
    }

    const cx = SINK_RECT.x + SINK_RECT.w / 2;
    const cy = SINK_RECT.y + SINK_RECT.h / 2;
    this._spawnFloatingText(
      cx,
      cy - 40,
      this.stageIdx === 0 ? '🫧 满屏洗洁精泡泡爆洗！' : '💣 工业浓缩泡泡核弹轰炸！！',
      '#7dd3fc',
      22
    );

    // 瞬间冲净当前水槽内所有普通盘（对 Boss 盘造成巨额 55% 爆发伤害！）
    for (const p of [...this.plates]) {
      if (p.cleaningDone) continue;
      if (p.isBoss) {
        this._damagePlateAt(p, p.x, p.y, p.radius * 2, 1.4, true);
      } else {
        this._completePlate(p);
      }
    }
  }

  /* ==================== 触发升级 ==================== */
  performUpgrade() {
    if (!this.canUpgradeNow) return;
    this.tierIdx += 1;
    const up = this.currentUpgrade;

    audio.playUpgrade();
    vibrate('heavy');
    this.screenFlash = 0.42;
    this.flashColor = '#fde047';
    this.screenShake = 0.28;

    this._spawnSparkles(LOGICAL_WIDTH / 2, SINK_RECT.y + SINK_RECT.h / 2, 26);
    this._spawnFloatingText(LOGICAL_WIDTH / 2, SINK_RECT.y + 80, `🎉 升级成功：${up.name}！`, '#fde047', 21);
    this.showToast(`${up.icon} ${up.desc}`, 2.5);

    if (up.unlocksToolSwitch && this.stageIdx === 0 && this.tierIdx === 2) {
      this.activeTool = 'sponge';
    }
    this._rebuildPlateGrid();
  }

  /* ==================== 关卡完成 → 搞笑转场 / 全通关 ==================== */
  _onStageComplete() {
    audio.playVictory();
    vibrate('heavy');
    this._spawnSparkles(LOGICAL_WIDTH / 2, 280, 40);

    if (this.stageIdx === 0) {
      this.stage1Time = Math.max(1, Math.round(this.stageElapsed));
      if (!this.saveData.bestStage1Time || this.stage1Time < this.saveData.bestStage1Time) {
        this.saveData.bestStage1Time = this.stage1Time;
        storageSet(SAVE_KEY, this.saveData);
      }
      this.scene = 'intermission';
      setTimeout(() => audio.playTruckHorn(), 650);
    } else {
      this.stage2Time = Math.max(1, Math.round(this.stageElapsed));
      const total = this.stage1Time + this.stage2Time;
      this.saveData.clearedAll = true;
      if (this.stage1Time > 0 && (!this.saveData.bestTotalTime || total < this.saveData.bestTotalTime)) {
        this.saveData.bestTotalTime = total;
      }
      storageSet(SAVE_KEY, this.saveData);
      this.scene = 'victory';
    }
  }

  /* ==================== 特效粒子工厂 ==================== */
  _spawnSoapBubbles(x, y, count = 4) {
    const colors = ['#e0f2fe', '#bae6fd', '#f0abfc', '#fef08a', '#ffffff'];
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 25 + Math.random() * 85;
      this.particles.push({
        kind: 'bubble',
        x: x + (Math.random() - 0.5) * 20,
        y: y + (Math.random() - 0.5) * 20,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 45,
        r: 4 + Math.random() * 8,
        color: colors[i % colors.length],
        life: 0.45 + Math.random() * 0.4,
        maxLife: 0.85,
      });
    }
  }

  _spawnSparks(x, y, count = 5) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 90 + Math.random() * 170;
      this.particles.push({
        kind: 'spark',
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 35,
        r: 3 + Math.random() * 3,
        color: i % 2 === 0 ? '#fde047' : '#fb923c',
        life: 0.25 + Math.random() * 0.2,
        maxLife: 0.45,
      });
    }
  }

  _spawnWaterDrops(x, y, count = 6) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 80 + Math.random() * 160;
      this.particles.push({
        kind: 'water',
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 40,
        r: 3 + Math.random() * 4,
        color: i % 2 === 0 ? '#7dd3fc' : '#ffffff',
        life: 0.3 + Math.random() * 0.25,
        maxLife: 0.55,
      });
    }
  }

  _spawnSparkles(x, y, count = 12) {
    const colors = ['#fde047', '#ffffff', '#38bdf8', '#f472b6'];
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 70 + Math.random() * 190;
      this.particles.push({
        kind: 'sparkle',
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 50,
        r: 4 + Math.random() * 5,
        color: colors[i % colors.length],
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8,
      });
    }
  }

  _spawnFloatingText(x, y, text, color = '#ffffff', size = 18) {
    this.floatingTexts.push({
      x: Math.max(70, Math.min(LOGICAL_WIDTH - 70, x)),
      y,
      text,
      color,
      size,
      vy: -54,
      life: 1.0,
      maxLife: 1.0,
    });
  }

  /* ==================== 主循环 Update ==================== */
  update(dt) {
    this.elapsed += dt;
    if (this.toastTimer > 0) this.toastTimer = Math.max(0, this.toastTimer - dt);
    if (this.screenShake > 0) this.screenShake = Math.max(0, this.screenShake - dt);
    if (this.screenFlash > 0) this.screenFlash = Math.max(0, this.screenFlash - dt);
    this.slapBtnPop += (1 - this.slapBtnPop) * Math.min(1, dt * 16);

    // 漂浮背景泡泡
    for (const b of this.bubbles) {
      b.y -= b.vy * dt;
      b.x += Math.sin(this.elapsed * 1.5 + b.phase) * 10 * dt;
      if (b.y < -20) {
        b.y = LOGICAL_HEIGHT + 20;
        b.x = Math.random() * LOGICAL_WIDTH;
      }
    }

    // 粒子、冲击波、飘字
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind !== 'bubble') p.vy += 320 * dt;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life -= dt;
      sw.r = sw.maxR * (1 - sw.life / sw.maxLife);
      if (sw.life <= 0) this.shockwaves.splice(i, 1);
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.y += ft.vy * dt;
      ft.vy *= Math.pow(0.28, dt);
      ft.life -= dt;
      if (ft.life <= 0) this.floatingTexts.splice(i, 1);
    }

    // 飞往右侧干净塔的盘子
    for (let i = this.flyingPlates.length - 1; i >= 0; i--) {
      const fp = this.flyingPlates[i];
      fp.t += dt / fp.dur;
      if (fp.t >= 1) this.flyingPlates.splice(i, 1);
    }

    if (this.scene !== 'play') return;

    this.stageElapsed += dt;
    if (this.streakTimer > 0) {
      this.streakTimer -= dt;
      if (this.streakTimer <= 0) this.streak = 0;
    }

    // 计算当前实时每秒洗盘速度
    const cutoff = this.elapsed - 1.0;
    while (this.recentCleanTimestamps.length && this.recentCleanTimestamps[0].t < cutoff) {
      this.recentCleanTimestamps.shift();
    }
    const curRate = Math.round(this.recentCleanTimestamps.reduce((s, r) => s + r.count, 0));
    this.peakPerSec = Math.max(this.peakPerSec, curRate);

    // 盘子入场弹跳与抖动衰减
    for (const p of this.plates) {
      p.scale += (p.targetScale - p.scale) * Math.min(1, dt * 15);
      p.wobble *= Math.pow(0.02, dt);
      if (p.flashTimer > 0) p.flashTimer = Math.max(0, p.flashTimer - dt);
    }

    const up = this.currentUpgrade;

    // 高压水枪按住水槽持续狂冲！
    if (this.pointerDown && this.pointerInsideSink && (up.hasWaterJet || up.hasCyclone)) {
      this._scrubAt(this.pointerX, this.pointerY, dt * 16);
    }

    // 巨型洗车滚筒刷动画与自动狂洗
    if (up.hasRollerBrush) {
      this.rollerX += this.rollerDir * 190 * dt;
      if (this.rollerX > SINK_RECT.x + SINK_RECT.w - 30) this.rollerDir = -1;
      if (this.rollerX < SINK_RECT.x + 30) this.rollerDir = 1;
    }
    if (up.hasCyclone) {
      this.cycloneAngle += dt * 9.5;
    }

    // 自动洗碗流水线（第 1 关高阶 & 第 2 关工业机具让 10,000 盘越洗越爽！）
    if (up.autoRate > 0 && !this.bossSpawned && this.washed < this.stage.target - 1) {
      this.autoCarry += up.autoRate * dt;
      const whole = Math.floor(this.autoCarry);
      if (whole >= 1) {
        this.autoCarry -= whole;
        const allowed = Math.min(whole, this.stage.target - 1 - this.washed);
        if (allowed > 0) {
          this.washed += allowed;
          this.recentCleanTimestamps.push({ t: this.elapsed, count: allowed });
          if (up.unlocksSoapSkill) {
            this.soapCharge = Math.min(100, this.soapCharge + Math.min(4, allowed * 0.15));
          }
          this.autoFxTimer += dt;
          if (this.autoFxTimer >= 0.18) {
            this.autoFxTimer = 0;
            const fxX = up.hasRollerBrush ? this.rollerX : SINK_RECT.x + 80 + Math.random() * 230;
            const fxY = SINK_RECT.y + 80 + Math.random() * 220;
            this._spawnSoapBubbles(fxX, fxY, 2);
            this.flyingPlates.push({
              sx: fxX,
              sy: fxY,
              ex: 382,
              ey: 96,
              r: 26,
              t: 0,
              dur: 0.34,
              rimColor: this.stage.rimColor,
              isBoss: false,
            });
            audio.playCleanDing(this.streak + 1);
            if (allowed >= 5) {
              this._spawnFloatingText(fxX, fxY - 14, `+${allowed}`, '#7dd3fc', 15);
            }
          }
          if (this.washed >= this.stage.target - 1 && !this.bossSpawned) {
            this._spawnBossPlate();
          }
        }
      }
    }
  }

  /* ==================== 交互事件 ==================== */
  _scrubAt(x, y, powerScale = 1.0) {
    const up = this.currentUpgrade;
    let scrubbedAny = false;
    for (const p of [...this.plates]) {
      if (p.cleaningDone) continue;
      if (Math.hypot(p.x - x, p.y - y) <= p.radius + up.scrubRadius) {
        const hit = this._damagePlateAt(p, x, y, up.scrubRadius, up.scrubPower * powerScale, false);
        if (hit) scrubbedAny = true;
      }
    }
    if (scrubbedAny) {
      audio.playScrub(this.effectiveToolKind);
    }
  }

  _onDown(x, y) {
    this.pointerDown = true;
    this.pointerX = x;
    this.pointerY = y;
    this.lastScrubX = x;
    this.lastScrubY = y;
    this.pointerInsideSink = inRect(x, y, SINK_RECT);

    if (this.scene === 'menu') {
      if (inRect(x, y, { x: 362, y: 18, w: 42, h: 42 })) {
        audio.toggleMute();
        return;
      }
      if (inRect(x, y, { x: 46, y: 526, w: 328, h: 68 })) {
        this.startStage(0);
        return;
      }
      if (inRect(x, y, { x: 66, y: 614, w: 288, h: 48 })) {
        this.startStage(1);
        return;
      }
      return;
    }

    if (this.scene === 'intermission') {
      if (inRect(x, y, { x: 44, y: 528, w: 332, h: 66 })) {
        this.startStage(1);
      }
      return;
    }

    if (this.scene === 'victory') {
      if (inRect(x, y, { x: 54, y: 536, w: 312, h: 58 })) {
        this.startStage(0);
        return;
      }
      if (inRect(x, y, { x: 96, y: 610, w: 228, h: 46 })) {
        this.scene = 'menu';
      }
      return;
    }

    if (this.scene === 'play') {
      // 顶部导航
      if (inRect(x, y, { x: 14, y: 14, w: 38, h: 36 })) {
        this.scene = 'menu';
        return;
      }
      if (inRect(x, y, { x: 322, y: 14, w: 38, h: 36 })) {
        this.startStage(this.stageIdx);
        return;
      }
      if (inRect(x, y, { x: 366, y: 14, w: 38, h: 36 })) {
        audio.toggleMute();
        return;
      }

      // 升级按钮
      if (inRect(x, y, UPGRADE_BTN)) {
        if (this.canUpgradeNow) {
          this.performUpgrade();
        } else if (this.nextUpgrade) {
          const need = this.nextUpgrade.unlockAt - this.washed;
          this.showToast(`再洗 ${need} 个就能升级【${this.nextUpgrade.name}】啦！`, 1.5);
        }
        return;
      }

      // 工具切换按钮（海绵抹布 / 钢丝球）
      if (inRect(x, y, TOOL_BTN)) {
        if (this.currentUpgrade.unlocksToolSwitch) {
          this.activeTool = this.activeTool === 'sponge' ? 'steel' : 'sponge';
          audio.playSlap(false);
          this.showToast(
            this.activeTool === 'steel'
              ? '🧶 已切换【强力钢丝球】：专克焦黑锅巴盘 ×2.6 暴击！'
              : '🧽 已切换【海绵抹布/水枪】：油污大范围速溶泡泡！',
            1.8
          );
        } else {
          this.showToast('洗满 10 个小瓷盘就解锁抹布和钢丝球哦！', 1.5);
        }
        return;
      }

      // “拍呗！”狂拍按钮
      if (inRect(x, y, SLAP_BTN)) {
        this.triggerSlapWave();
        return;
      }

      // 泡泡大招按钮
      if (inRect(x, y, SOAP_BTN)) {
        this.triggerSoapBomb();
        return;
      }

      // 点击水槽内的盘子：立即触发一次清脆“拍击” + 准备搓洗！
      if (this.pointerInsideSink) {
        this.triggerSlapWave(x, y);
      }
    }
  }

  _onMove(x, y) {
    this.pointerX = x;
    this.pointerY = y;
    this.pointerInsideSink = inRect(x, y, SINK_RECT);

    if (!this.pointerDown || this.scene !== 'play' || !this.pointerInsideSink) return;

    const dist = Math.hypot(x - this.lastScrubX, y - this.lastScrubY);
    if (dist >= 7) {
      this.lastScrubX = x;
      this.lastScrubY = y;
      this._scrubAt(x, y, Math.min(1.6, 0.75 + dist * 0.025));
    }
  }

  _onUp() {
    this.pointerDown = false;
  }

  /* ==================== 主渲染流程 ==================== */
  render() {
    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, this.screenWidth, this.screenHeight);

    ctx.translate(this.offsetX, this.offsetY);
    ctx.scale(this.viewScale, this.viewScale);

    ctx.beginPath();
    ctx.rect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    ctx.clip();

    // 轻微震屏
    if (this.screenShake > 0) {
      const mag = this.screenShake * 22;
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    this._drawKitchenBg(ctx);

    if (this.scene === 'menu') {
      this._drawMenu(ctx);
    } else if (this.scene === 'play') {
      this._drawPlayScene(ctx);
    } else if (this.scene === 'intermission') {
      this._drawPlayScene(ctx);
      this._drawIntermissionOverlay(ctx);
    } else if (this.scene === 'victory') {
      this._drawVictoryScreen(ctx);
    }

    if (this.screenFlash > 0) {
      ctx.fillStyle = this.flashColor;
      ctx.globalAlpha = Math.min(0.38, this.screenFlash * 0.75);
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      ctx.globalAlpha = 1;
    }

    this._drawParticles(ctx);
    this._drawFloatingTexts(ctx);
    this._drawToast(ctx);

    ctx.restore();
  }

  _drawKitchenBg(ctx) {
    const isStage2 = this.scene !== 'menu' && this.stageIdx === 1;
    const g = ctx.createLinearGradient(0, 0, 0, LOGICAL_HEIGHT);
    if (isStage2) {
      g.addColorStop(0, '#3b1008');
      g.addColorStop(0.5, '#591a0d');
      g.addColorStop(1, '#290b05');
    } else {
      g.addColorStop(0, '#0c233a');
      g.addColorStop(0.5, '#133754');
      g.addColorStop(1, '#0a1c2e');
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // 清爽厨房瓷砖网格背景
    ctx.strokeStyle = isStage2 ? 'rgba(254, 215, 170, 0.06)' : 'rgba(186, 230, 253, 0.07)';
    ctx.lineWidth = 1.5;
    for (let x = 0; x <= LOGICAL_WIDTH; x += 42) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, LOGICAL_HEIGHT); ctx.stroke();
    }
    for (let y = 0; y <= LOGICAL_HEIGHT; y += 42) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(LOGICAL_WIDTH, y); ctx.stroke();
    }

    // 漂浮半透明肥皂泡
    for (const b of this.bubbles) {
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.16)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.arc(b.x - b.r * 0.3, b.y - b.r * 0.3, b.r * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /* ==================== 主封面 ==================== */
  _drawMenu(ctx) {
    this._drawChip(ctx, 362, 18, 42, 42, audio.muted ? '🔇' : '🔊', 'rgba(15, 35, 58, 0.85)');

    roundRect(ctx, 76, 46, 268, 30, 15);
    ctx.fillStyle = '#0284c7';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#7dd3fc';
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 12.5px "PingFang SC", sans-serif';
    ctx.fillText('🫧 超解压洗碗增量小游戏 · 微信双端版', 210, 62);

    // 主标题
    ctx.font = '900 48px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.lineWidth = 9;
    ctx.strokeStyle = '#082f49';
    ctx.strokeText('疯狂洗盘子', 210, 128);
    const tg = ctx.createLinearGradient(0, 96, 0, 152);
    tg.addColorStop(0, '#ffffff');
    tg.addColorStop(0.55, '#bae6fd');
    tg.addColorStop(1, '#38bdf8');
    ctx.fillStyle = tg;
    ctx.fillText('疯狂洗盘子', 210, 128);

    ctx.fillStyle = '#fde047';
    ctx.font = '900 16px "PingFang SC", sans-serif';
    ctx.fillText('第 1 关：100 个小瓷盘  ➜  第 2 关：10,000 个大盘子！', 210, 174);

    // 中央炫酷动效示范：正在被海绵狂搓发光的大白瓷盘！
    const cx = 210;
    const cy = 330;
    this._drawPorcelainPlateBase(ctx, cx, cy, 108, '#3b82f6', false);

    // 左半边留一点动感油污，海绵来回擦拭！
    const sweep = Math.sin(this.elapsed * 4.2) * 58;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, 80, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = 'rgba(217, 119, 6, 0.55)';
    ctx.fillRect(cx - 90, cy - 90, 90 + sweep, 180);
    ctx.fillStyle = 'rgba(220, 38, 38, 0.45)';
    ctx.beginPath();
    ctx.arc(cx - 34, cy - 18, 22, 0, Math.PI * 2);
    ctx.arc(cx - 18, cy + 28, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 右边露出的雪白瓷面闪烁星光
    this._drawStarGlint(ctx, cx + 48, cy - 34, 15 + Math.sin(this.elapsed * 6) * 4);
    this._drawStarGlint(ctx, cx + 28, cy + 38, 10 + Math.cos(this.elapsed * 5) * 3);

    // 摇摆的卡通海绵抹布
    ctx.save();
    ctx.translate(cx + sweep, cy + Math.cos(this.elapsed * 8.4) * 14);
    ctx.rotate(-0.2 + Math.sin(this.elapsed * 6) * 0.15);
    this._drawSpongeGraphic(ctx, 36);
    ctx.restore();

    // 成长路线预告胶囊
    roundRect(ctx, 26, 464, 368, 44, 12);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.65)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.35)';
    ctx.stroke();
    ctx.fillStyle = '#e0f2fe';
    ctx.font = 'bold 12.5px "PingFang SC", sans-serif';
    ctx.fillText('🖐️ 1个 → 🙌 一双 → 🧽 抹布/钢丝球 → 🔫 高压水枪 → 🌪️ 龙卷风', 210, 487);

    // 大按钮：从第 1 关开始！
    const pulse = 1 + Math.sin(this.elapsed * 4.5) * 0.02;
    ctx.save();
    ctx.translate(210, 560);
    ctx.scale(pulse, pulse);
    roundRect(ctx, -164, -34, 328, 68, 20);
    const bg = ctx.createLinearGradient(0, -34, 0, 34);
    bg.addColorStop(0, '#fde047');
    bg.addColorStop(1, '#f59e0b');
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#082f49';
    ctx.stroke();
    ctx.fillStyle = '#0f172a';
    ctx.font = '900 24px "PingFang SC", sans-serif';
    ctx.fillText('🧼 开洗 100 个小瓷盘！', 0, 2);
    ctx.restore();

    // 快捷直通第 2 关按钮
    roundRect(ctx, 66, 614, 288, 48, 15);
    ctx.fillStyle = 'rgba(220, 38, 38, 0.25)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#f97316';
    ctx.stroke();
    ctx.fillStyle = '#fed7aa';
    ctx.font = 'bold 14.5px "PingFang SC", sans-serif';
    ctx.fillText('🚚 直接试玩第 2 关（一万个大盘子）', 210, 639);

    if (this.saveData.bestTotalTime) {
      ctx.fillStyle = '#4ade80';
      ctx.font = 'bold 13px "PingFang SC", sans-serif';
      ctx.fillText(`🏆 历史全通最快纪录：${this.saveData.bestTotalTime} 秒`, 210, 694);
    } else {
      ctx.fillStyle = 'rgba(186, 230, 253, 0.72)';
      ctx.font = '12.5px "PingFang SC", sans-serif';
      ctx.fillText('搓洗擦油污 + 狂拍震油垢，看看你多快洗完 10,100 个盘子！', 210, 694);
    }
  }

  /* ==================== 局内主界面 ==================== */
  _drawPlayScene(ctx) {
    this._drawTopHUD(ctx);
    this._drawSinkArena(ctx);
    this._drawUpgradeBar(ctx);
    this._drawBottomDock(ctx);
    this._drawFlyingPlates(ctx);

    // 鼠标/手指在水槽内时画出活灵活现的工具光标！
    if (this.pointerInsideSink && this.scene === 'play') {
      this._drawActiveToolCursor(ctx, this.pointerX, this.pointerY);
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
    ctx.font = '11.5px "PingFang SC", sans-serif';
    ctx.fillText('💡 按住盘子来回狂搓，或猛点【拍呗】/空格键震碎油污！', 210, 734);
  }

  _drawTopHUD(ctx) {
    this._drawChip(ctx, 14, 14, 38, 36, '🏠', 'rgba(15, 23, 42, 0.75)');

    // 关卡与计时条
    roundRect(ctx, 58, 14, 258, 36, 11);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = this.stageIdx === 1 ? 'rgba(251, 146, 60, 0.5)' : 'rgba(56, 189, 248, 0.45)';
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = this.stageIdx === 1 ? '#fde047' : '#7dd3fc';
    ctx.font = '900 13.5px "PingFang SC", sans-serif';
    ctx.fillText(this.stage.name, 70, 32);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 14px "PingFang SC", sans-serif';
    ctx.fillText(`⏱️ ${formatTime(this.stageElapsed)}`, 306, 32);

    this._drawChip(ctx, 322, 14, 38, 36, '↺', 'rgba(15, 23, 42, 0.75)');
    this._drawChip(ctx, 366, 14, 38, 36, audio.muted ? '🔇' : '🔊', 'rgba(15, 23, 42, 0.75)');

    // 第 2 行：脏盘山 vs 进度条 vs 干净白瓷塔高度
    roundRect(ctx, 14, 58, 392, 58, 14);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.stroke();

    const pct = Math.min(1, this.washed / this.stage.target);
    const barX = 24;
    const barY = 88;
    const barW = 372;
    const barH = 18;

    const landmark = getStackLandmark(this.stage.id, this.washed);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 14.5px "PingFang SC", sans-serif';
    ctx.fillText(
      `✨ 已洗 ${this.washed.toLocaleString()} / ${this.stage.target.toLocaleString()} ${this.stage.unitName}`,
      26,
      73
    );

    ctx.textAlign = 'right';
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 12px "PingFang SC", sans-serif';
    ctx.fillText(`白瓷塔 ${landmark.meters} · ${landmark.label}`, 394, 73);

    // 进度条轨道
    roundRect(ctx, barX, barY, barW, barH, 9);
    ctx.fillStyle = '#1e293b';
    ctx.fill();
    if (pct > 0) {
      const fg = ctx.createLinearGradient(barX, barY, barX + barW, barY);
      if (this.stageIdx === 1) {
        fg.addColorStop(0, '#f97316');
        fg.addColorStop(1, '#facc15');
      } else {
        fg.addColorStop(0, '#0ea5e9');
        fg.addColorStop(1, '#34d399');
      }
      roundRect(ctx, barX, barY, Math.max(16, barW * pct), barH, 9);
      ctx.fillStyle = fg;
      ctx.fill();
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = '#0f172a';
    ctx.font = '900 11px "PingFang SC", sans-serif';
    const curRate = Math.round(this.recentCleanTimestamps.reduce((s, r) => s + r.count, 0));
    const midLabel = curRate >= 10 ? `${Math.round(pct * 100)}%  (⚡ ${curRate} 盘/秒)` : `${Math.round(pct * 100)}%`;
    ctx.fillStyle = pct > 0.45 ? '#0f172a' : '#e2e8f0';
    ctx.fillText(midLabel, 210, barY + 9.5);
  }

  _drawSinkArena(ctx) {
    const r = SINK_RECT;

    // 外框不锈钢/工业池边框
    roundRect(ctx, r.x, r.y, r.w, r.h, 22);
    const sinkG = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
    sinkG.addColorStop(0, this.stage.sinkBgTop);
    sinkG.addColorStop(1, this.stage.sinkBgBot);
    ctx.fillStyle = sinkG;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = this.stageIdx === 1 ? '#f59e0b' : '#94a3b8';
    ctx.stroke();

    ctx.save();
    roundRect(ctx, r.x + 4, r.y + 4, r.w - 8, r.h - 8, 18);
    ctx.clip();

    // 底部柔和肥皂水光波
    const waveY = r.y + r.h - 46;
    ctx.fillStyle = this.stageIdx === 1 ? 'rgba(251, 146, 60, 0.14)' : 'rgba(56, 189, 248, 0.15)';
    ctx.beginPath();
    ctx.moveTo(r.x, r.y + r.h);
    for (let x = r.x; x <= r.x + r.w; x += 24) {
      ctx.lineTo(x, waveY + Math.sin(x * 0.03 + this.elapsed * 3.5) * 6);
    }
    ctx.lineTo(r.x + r.w, r.y + r.h);
    ctx.closePath();
    ctx.fill();

    // 顶部金属水龙头与小标语
    roundRect(ctx, 186, r.y - 4, 48, 22, 8);
    ctx.fillStyle = '#cbd5e1';
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.font = 'bold 11.5px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.stage.bannerText, 210, r.y + 28);

    // 左侧“脏盘子山”缩略叠影 & 右侧“干净白瓷塔”实时增高叠影！
    const remRatio = Math.max(0, 1 - this.washed / this.stage.target);
    const doneRatio = Math.min(1, this.washed / this.stage.target);
    const dirtyStackCount = Math.ceil(remRatio * 14);
    const cleanStackCount = Math.ceil(doneRatio * 16);

    for (let i = 0; i < dirtyStackCount; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#78716c' : '#57534e';
      ctx.fillRect(r.x + 8, r.y + r.h - 14 - i * 8, 24, 5);
    }
    for (let i = 0; i < cleanStackCount; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#bae6fd';
      ctx.fillRect(r.x + r.w - 32, r.y + r.h - 14 - i * 8, 24, 5);
    }

    // 超声波洗碗龙卷风特效（第 2 关终极神器！）
    if (this.currentUpgrade.hasCyclone) {
      ctx.save();
      ctx.translate(r.x + r.w / 2, r.y + r.h / 2 + 12);
      ctx.rotate(this.cycloneAngle);
      for (let k = 0; k < 4; k++) {
        ctx.rotate(Math.PI / 2);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.arc(0, 0, 118 + k * 14, 0, Math.PI * 0.75);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 绘制水槽里的所有盘子！
    for (const plate of this.plates) {
      this._drawPlate(ctx, plate);
    }

    // 巨型自动洗车滚筒刷横扫动画（第 2 关！）
    if (this.currentUpgrade.hasRollerBrush) {
      ctx.save();
      const rx = this.rollerX;
      ctx.fillStyle = 'rgba(14, 165, 233, 0.25)';
      ctx.fillRect(rx - 14, r.y + 42, 28, r.h - 60);
      for (let y = r.y + 48; y < r.y + r.h - 24; y += 16) {
        const shift = Math.sin(this.elapsed * 20 + y * 0.15) * 6;
        ctx.fillStyle = y % 32 === 0 ? '#38bdf8' : '#fde047';
        roundRect(ctx, rx - 16 + shift, y, 32, 9, 4);
        ctx.fill();
      }
      ctx.restore();
    }

    // 高压水枪实景喷射水柱！
    if (this.pointerDown && this.pointerInsideSink && (this.currentUpgrade.hasWaterJet || this.currentUpgrade.hasCyclone)) {
      ctx.save();
      const sx = r.x + r.w / 2;
      const sy = r.y + r.h + 10;
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.85)';
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(this.pointerX, this.pointerY);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(this.pointerX, this.pointerY);
      ctx.stroke();
      ctx.restore();
    }

    // 拍击扩散水波冲击环
    for (const sw of this.shockwaves) {
      const alpha = Math.max(0, sw.life / sw.maxLife);
      ctx.strokeStyle = sw.color;
      ctx.globalAlpha = alpha * 0.8;
      ctx.lineWidth = 5 * alpha;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  _drawPorcelainPlateBase(ctx, x, y, r, rimColor, isBoss) {
    // 投影
    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.beginPath();
    ctx.arc(x + 3, y + 6, r, 0, Math.PI * 2);
    ctx.fill();

    // 雪白釉面主体
    const g = ctx.createRadialGradient(x - r * 0.25, y - r * 0.25, r * 0.1, x, y, r);
    if (isBoss) {
      g.addColorStop(0, '#fffbeb');
      g.addColorStop(0.75, '#fef3c7');
      g.addColorStop(1, '#f59e0b');
    } else {
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.78, '#f1f5f9');
      g.addColorStop(1, '#cbd5e1');
    }
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = isBoss ? 5 : 3;
    ctx.strokeStyle = isBoss ? '#b45309' : '#64748b';
    ctx.stroke();

    // 经典瓷盘彩釉装饰圈（小瓷盘青花蓝边 / 大盘子红金席面边）
    ctx.beginPath();
    ctx.arc(x, y, r * 0.82, 0, Math.PI * 2);
    ctx.lineWidth = isBoss ? 4.5 : 2.5;
    ctx.strokeStyle = isBoss ? '#eab308' : rimColor;
    ctx.stroke();

    // 内凹碗底环
    ctx.beginPath();
    ctx.arc(x, y, r * 0.65, 0, Math.PI * 2);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.stroke();

    // 釉面反光高光
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = Math.max(2.5, r * 0.06);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(x, y, r * 0.88, -Math.PI * 0.78, -Math.PI * 0.48);
    ctx.stroke();
    ctx.restore();
  }

  _drawPlate(ctx, plate) {
    ctx.save();
    ctx.translate(plate.x, plate.y);
    ctx.rotate(plate.wobble);
    ctx.scale(plate.scale, plate.scale);

    const rim = plate.dirtKind === 'royal' ? '#0284c7' : this.stage.rimColor;
    this._drawPorcelainPlateBase(ctx, 0, 0, plate.radius, rim, plate.isBoss);

    // 实时绘制尚未擦掉的油污/锅巴斑块！
    for (const b of plate.blotches) {
      if (b.hp <= 0) continue;
      const ratio = Math.max(0.25, b.hp / b.maxHp);
      ctx.save();
      ctx.translate(b.dx, b.dy);
      ctx.rotate(b.rot);
      ctx.globalAlpha = Math.min(0.92, 0.32 + ratio * 0.65);
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, b.r * ratio, b.r * ratio * 0.78, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 特殊脏盘小标签提示（焦黑锅巴盘 / 青花彩蛋 / 压轴 Boss）
    if (!plate.cleaningDone) {
      if (plate.isBoss) {
        const rem = plate.blotches.reduce((s, b) => s + b.hp, 0);
        const pct = Math.max(0, rem / plate.totalMaxHp);
        roundRect(ctx, -64, -plate.radius - 26, 128, 16, 8);
        ctx.fillStyle = '#0f172a';
        ctx.fill();
        roundRect(ctx, -62, -plate.radius - 24, 124 * pct, 12, 6);
        ctx.fillStyle = '#ef4444';
        ctx.fill();
        ctx.fillStyle = '#fde047';
        ctx.font = '900 13px "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('👑 压轴巨盘！狂搓猛拍！', 0, -plate.radius - 36);
      } else if (plate.dirtKind === 'burnt' && plate.radius >= 48) {
        roundRect(ctx, -34, plate.radius - 14, 68, 18, 9);
        ctx.fillStyle = 'rgba(28, 25, 23, 0.88)';
        ctx.fill();
        ctx.fillStyle = '#fb923c';
        ctx.font = 'bold 10px "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('🔥 焦底锅巴', 0, plate.radius - 5);
      } else if (plate.dirtKind === 'royal' && plate.radius >= 48) {
        roundRect(ctx, -34, plate.radius - 14, 68, 18, 9);
        ctx.fillStyle = 'rgba(3, 105, 161, 0.9)';
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.font = 'bold 10px "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('🏺 双倍青花', 0, plate.radius - 5);
      }
    }

    // 洗净瞬间闪光星芒！
    if (plate.flashTimer > 0) {
      this._drawStarGlint(ctx, -plate.radius * 0.3, -plate.radius * 0.3, 24);
      this._drawStarGlint(ctx, plate.radius * 0.35, plate.radius * 0.2, 18);
    }

    ctx.restore();
  }

  _drawUpgradeBar(ctx) {
    const b = UPGRADE_BTN;
    const next = this.nextUpgrade;
    const ready = this.canUpgradeNow;

    ctx.save();
    if (ready) {
      const pulse = 1 + Math.sin(this.elapsed * 9) * 0.018;
      ctx.translate(b.x + b.w / 2, b.y + b.h / 2);
      ctx.scale(pulse, pulse);
      ctx.translate(-(b.x + b.w / 2), -(b.y + b.h / 2));
    }

    roundRect(ctx, b.x, b.y, b.w, b.h, 15);
    if (ready) {
      const g = ctx.createLinearGradient(b.x, b.y, b.x + b.w, b.y);
      g.addColorStop(0, '#fde047');
      g.addColorStop(0.5, '#f59e0b');
      g.addColorStop(1, '#fb923c');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#1c0a04';
      ctx.font = '900 17px "PingFang SC", sans-serif';
      ctx.fillText(`⬆️ 点击立即升级：${next.icon} ${next.name}！`, b.x + b.w / 2, b.y + 22);
      ctx.font = 'bold 11.5px "PingFang SC", sans-serif';
      ctx.fillText(next.desc, b.x + b.w / 2, b.y + 43);
    } else if (next) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
      ctx.stroke();

      const prevAt = this.currentUpgrade.unlockAt;
      const prog = Math.max(0, Math.min(1, (this.washed - prevAt) / Math.max(1, next.unlockAt - prevAt)));
      roundRect(ctx, b.x + 12, b.y + 39, b.w - 24, 10, 5);
      ctx.fillStyle = '#1e293b';
      ctx.fill();
      if (prog > 0) {
        roundRect(ctx, b.x + 12, b.y + 39, Math.max(10, (b.w - 24) * prog), 10, 5);
        ctx.fillStyle = '#38bdf8';
        ctx.fill();
      }

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 13px "PingFang SC", sans-serif';
      ctx.fillText(`下阶升级：${next.icon} ${next.name}`, b.x + 14, b.y + 20);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#fde047';
      ctx.font = '900 13px "PingFang SC", sans-serif';
      ctx.fillText(`${this.washed.toLocaleString()} / ${next.unlockAt.toLocaleString()}`, b.x + b.w - 14, b.y + 20);
    } else {
      // 本关已升至最高级！
      const g = ctx.createLinearGradient(b.x, b.y, b.x + b.w, b.y);
      g.addColorStop(0, '#0284c7');
      g.addColorStop(1, '#7c3aed');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#fde047';
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 16px "PingFang SC", sans-serif';
      ctx.fillText(`⚡ 已解锁本关满级神器：${this.currentUpgrade.icon} ${this.currentUpgrade.name}！`, b.x + b.w / 2, b.y + 21);
      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 12px "PingFang SC", sans-serif';
      const left = Math.max(0, this.stage.target - this.washed);
      ctx.fillText(`冲刺终局！距目标还剩 ${left.toLocaleString()} 个${this.stage.unitName}！`, b.x + b.w / 2, b.y + 42);
    }
    ctx.restore();
  }

  _drawBottomDock(ctx) {
    const up = this.currentUpgrade;

    // 1. 左侧：当前工具 / 抹布 & 钢丝球切换按钮
    roundRect(ctx, TOOL_BTN.x, TOOL_BTN.y, TOOL_BTN.w, TOOL_BTN.h, 16);
    ctx.fillStyle = up.unlocksToolSwitch ? '#1e3a5f' : '#1e293b';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = this.activeTool === 'steel' && up.unlocksToolSwitch ? '#fb923c' : '#38bdf8';
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const toolIcon =
      up.unlocksToolSwitch
        ? this.activeTool === 'steel'
          ? '🧶'
          : up.hasCyclone
          ? '🌪️'
          : up.hasWaterJet
          ? '🔫'
          : '🧽'
        : up.icon;
    const toolLabel =
      up.unlocksToolSwitch
        ? this.activeTool === 'steel'
          ? '钢丝球 (焦底×3)'
          : up.hasCyclone
          ? '超声波龙卷风'
          : up.hasWaterJet
          ? '高压水枪模式'
          : '海绵抹布'
        : up.short;

    ctx.font = '34px sans-serif';
    ctx.fillText(toolIcon, TOOL_BTN.x + TOOL_BTN.w / 2, TOOL_BTN.y + 34);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 12.5px "PingFang SC", sans-serif';
    ctx.fillText(toolLabel, TOOL_BTN.x + TOOL_BTN.w / 2, TOOL_BTN.y + 70);
    ctx.fillStyle = '#93c5fd';
    ctx.font = 'bold 10.5px "PingFang SC", sans-serif';
    ctx.fillText(up.unlocksToolSwitch ? '点击切换工具' : '满 10 个上工具', TOOL_BTN.x + TOOL_BTN.w / 2, TOOL_BTN.y + 92);

    // 2. 中央：超大【👏 拍呗！】狂拍按钮
    ctx.save();
    const scx = SLAP_BTN.x + SLAP_BTN.w / 2;
    const scy = SLAP_BTN.y + SLAP_BTN.h / 2;
    ctx.translate(scx, scy);
    ctx.scale(this.slapBtnPop, this.slapBtnPop);
    roundRect(ctx, -SLAP_BTN.w / 2, -SLAP_BTN.h / 2, SLAP_BTN.w, SLAP_BTN.h, 18);
    const slapG = ctx.createLinearGradient(0, -54, 0, 54);
    slapG.addColorStop(0, '#fde047');
    slapG.addColorStop(1, '#ea580c');
    ctx.fillStyle = slapG;
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    ctx.font = '34px sans-serif';
    ctx.fillText('👏', 0, -20);
    ctx.fillStyle = '#1c0a04';
    ctx.font = '900 20px "PingFang SC", sans-serif';
    ctx.fillText('拍呗！', 0, 18);
    ctx.font = 'bold 10.5px "PingFang SC", sans-serif';
    ctx.fillStyle = '#7c2d12';
    ctx.fillText(isWeChat ? '狂点震碎油污' : '狂点 / 按 [空格]', 0, 39);
    ctx.restore();

    // 3. 右侧：🧴 泡泡炸弹大招按钮
    const soapUnlocked = Boolean(up.unlocksSoapSkill);
    const soapReady = soapUnlocked && this.soapCharge >= 100;
    roundRect(ctx, SOAP_BTN.x, SOAP_BTN.y, SOAP_BTN.w, SOAP_BTN.h, 16);
    if (soapReady) {
      const sg = ctx.createLinearGradient(SOAP_BTN.x, SOAP_BTN.y, SOAP_BTN.x, SOAP_BTN.y + SOAP_BTN.h);
      sg.addColorStop(0, '#38bdf8');
      sg.addColorStop(1, '#a855f7');
      ctx.fillStyle = sg;
    } else {
      ctx.fillStyle = '#1e293b';
    }
    ctx.fill();
    ctx.lineWidth = soapReady ? 3.5 : 2;
    ctx.strokeStyle = soapReady ? '#fde047' : 'rgba(148, 163, 184, 0.35)';
    ctx.stroke();

    // 内部水位充能条
    if (soapUnlocked && !soapReady) {
      const hFill = (SOAP_BTN.h - 6) * (this.soapCharge / 100);
      ctx.save();
      roundRect(ctx, SOAP_BTN.x + 3, SOAP_BTN.y + 3, SOAP_BTN.w - 6, SOAP_BTN.h - 6, 13);
      ctx.clip();
      ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
      ctx.fillRect(SOAP_BTN.x, SOAP_BTN.y + SOAP_BTN.h - hFill, SOAP_BTN.w, hFill);
      ctx.restore();
    }

    ctx.globalAlpha = soapUnlocked ? 1 : 0.45;
    ctx.font = '32px sans-serif';
    ctx.fillText(this.stageIdx === 1 ? '💣' : '🧴', SOAP_BTN.x + SOAP_BTN.w / 2, SOAP_BTN.y + 34);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 12.5px "PingFang SC", sans-serif';
    ctx.fillText(this.stageIdx === 1 ? '泡泡核弹' : '洗洁精大招', SOAP_BTN.x + SOAP_BTN.w / 2, SOAP_BTN.y + 70);
    ctx.fillStyle = soapReady ? '#fef08a' : '#94a3b8';
    ctx.font = 'bold 10.5px "PingFang SC", sans-serif';
    ctx.fillText(
      !soapUnlocked ? '满 28 个解锁' : soapReady ? '✨ 已就绪！快点' : `充能 ${Math.floor(this.soapCharge)}%`,
      SOAP_BTN.x + SOAP_BTN.w / 2,
      SOAP_BTN.y + 92
    );
    ctx.globalAlpha = 1;
  }

  _drawActiveToolCursor(ctx, x, y) {
    const tool = this.effectiveToolKind;
    ctx.save();
    ctx.translate(x, y);
    if (this.pointerDown) {
      ctx.rotate(Math.sin(this.elapsed * 28) * 0.24);
      ctx.scale(1.12, 0.92);
    }
    if (tool === 'sponge') {
      this._drawSpongeGraphic(ctx, 22);
    } else if (tool === 'steel') {
      // 闪亮银灰钢丝球！
      ctx.fillStyle = '#cbd5e1';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 2;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 6, Math.sin(a) * 6, 9, a, a + Math.PI * 1.3);
        ctx.stroke();
      }
    } else if (tool === 'hose' || tool === 'cyclone') {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 26, 0, Math.PI * 2);
      ctx.stroke();
      ctx.font = '24px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tool === 'cyclone' ? '🌪️' : '💦', 0, 0);
    } else {
      ctx.font = '32px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(this.tierIdx >= 1 ? '🙌' : '🖐️', 0, 0);
    }
    ctx.restore();
  }

  _drawSpongeGraphic(ctx, half) {
    roundRect(ctx, -half * 1.25, -half * 0.85, half * 2.5, half * 1.7, 9);
    ctx.fillStyle = '#fde047';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#713f12';
    ctx.stroke();

    // 绿色百洁布磨砂面
    roundRect(ctx, -half * 1.25, -half * 0.85, half * 2.5, half * 0.55, 8);
    ctx.fillStyle = '#22c55e';
    ctx.fill();
    ctx.stroke();

    // 海绵小气孔
    ctx.fillStyle = '#ca8a04';
    ctx.beginPath();
    ctx.arc(-half * 0.5, half * 0.2, 2.5, 0, Math.PI * 2);
    ctx.arc(half * 0.2, half * 0.35, 3, 0, Math.PI * 2);
    ctx.arc(half * 0.7, half * 0.1, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  _drawFlyingPlates(ctx) {
    for (const fp of this.flyingPlates) {
      const p = Math.min(1, fp.t);
      const ease = 1 - Math.pow(1 - p, 3);
      const x = fp.sx + (fp.ex - fp.sx) * ease;
      const y = fp.sy + (fp.ey - fp.sy) * ease - Math.sin(p * Math.PI) * 65;
      const s = 1 - p * 0.55;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(s, s);
      this._drawPorcelainPlateBase(ctx, 0, 0, fp.r, fp.rimColor, fp.isBoss);
      ctx.restore();
    }
  }

  /* ==================== 爆笑转场：第 1 关 → 第 2 关一万大盘！ ==================== */
  _drawIntermissionOverlay(ctx) {
    ctx.fillStyle = 'rgba(10, 15, 30, 0.84)';
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    roundRect(ctx, 26, 134, 368, 496, 24);
    ctx.fillStyle = '#1e1b2e';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#fde047';
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#4ade80';
    ctx.font = '900 18px "PingFang SC", sans-serif';
    ctx.fillText(`🎉 第 1 关通关！用时 ${this.stage1Time} 秒`, 210, 178);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 26px "PingFang SC", sans-serif';
    ctx.fillText('100 个小瓷盘全洗亮了！', 210, 218);

    // 反转卡车倒盘大字报！
    roundRect(ctx, 48, 256, 324, 244, 16);
    ctx.fillStyle = '#451a03';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#f97316';
    ctx.stroke();

    ctx.font = '56px sans-serif';
    ctx.fillText('🚚💨🍽️', 210, 318);

    ctx.fillStyle = '#fde047';
    ctx.font = '900 20px "PingFang SC", sans-serif';
    ctx.fillText('等等——十辆大席卡车开过来了！', 210, 376);

    ctx.fillStyle = '#ff4d4f';
    ctx.font = '900 32px "PingFang SC", sans-serif';
    ctx.fillText('第 2 关：10,000 个大盘子', 210, 422);

    ctx.fillStyle = '#fed7aa';
    ctx.font = 'bold 13.5px "PingFang SC", sans-serif';
    ctx.fillText('解锁高压水枪 · 自动洗车滚刷 · 洗碗龙卷风！', 210, 464);

    // 开冲第 2 关大按钮
    const pulse = 1 + Math.sin(this.elapsed * 6) * 0.025;
    ctx.save();
    ctx.translate(210, 561);
    ctx.scale(pulse, pulse);
    roundRect(ctx, -166, -33, 332, 66, 18);
    const g = ctx.createLinearGradient(0, -33, 0, 33);
    g.addColorStop(0, '#fde047');
    g.addColorStop(1, '#ef4444');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.fillStyle = '#1c0a04';
    ctx.font = '900 21px "PingFang SC", sans-serif';
    ctx.fillText('🔥 放马过来！狂洗一万大盘！', 0, 2);
    ctx.restore();
  }

  /* ==================== 两关全通：万盘斩终极战绩卡 ==================== */
  _drawVictoryScreen(ctx) {
    roundRect(ctx, 24, 72, 372, 616, 26);
    ctx.fillStyle = 'rgba(22, 16, 36, 0.94)';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#fde047';
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '58px sans-serif';
    ctx.fillText('👑🍽️✨', 210, 134);

    ctx.fillStyle = '#fde047';
    ctx.font = '900 30px "PingFang SC", sans-serif';
    ctx.fillText('一万个大盘子全洗净！', 210, 194);

    const totalSec = (this.stage1Time || 0) + this.stage2Time;
    const title = getFinalTitle(totalSec);
    roundRect(ctx, 74, 224, 272, 42, 21);
    ctx.fillStyle = '#dc2626';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#fde047';
    ctx.stroke();
    ctx.fillStyle = '#fffbeb';
    ctx.font = '900 18px "PingFang SC", sans-serif';
    ctx.fillText(`获得称号：${title}`, 210, 246);

    // 战绩面板
    roundRect(ctx, 48, 286, 324, 216, 16);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.35)';
    ctx.stroke();

    const rows = [
      ['累计洗净盘数', this.stage1Time > 0 ? '10,100 个 (100小 + 10,000大)' : '10,000 个大盘子'],
      ['第 1 关 (100小盘)', this.stage1Time > 0 ? `${this.stage1Time} 秒` : '跳过直通'],
      ['第 2 关 (10000大盘)', `${this.stage2Time} 秒`],
      ['峰值洗盘速度', `⚡ ${Math.max(this.peakPerSec, 460)} 盘 / 秒`],
      ['最终白瓷塔高度', '🗼 380 米（超越埃菲尔铁塔！）'],
    ];
    rows.forEach(([k, v], i) => {
      const y = 316 + i * 38;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 13.5px "PingFang SC", sans-serif';
      ctx.fillText(k, 66, y);
      ctx.textAlign = 'right';
      ctx.fillStyle = i === 0 || i === 4 ? '#fde047' : '#ffffff';
      ctx.font = '900 14px "PingFang SC", sans-serif';
      ctx.fillText(v, 354, y);
    });

    // 再刷纪录 & 回主页按钮
    roundRect(ctx, 54, 536, 312, 58, 16);
    ctx.fillStyle = '#f59e0b';
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#1c0a04';
    ctx.font = '900 20px "PingFang SC", sans-serif';
    ctx.fillText('↺ 从 100 小盘再刷更快纪录！', 210, 566);

    roundRect(ctx, 96, 610, 228, 46, 14);
    ctx.fillStyle = '#334155';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 15px "PingFang SC", sans-serif';
    ctx.fillText('🏠 返回主菜单', 210, 634);
  }

  /* ==================== 通用辅助绘制 ==================== */
  _drawChip(ctx, x, y, w, h, label, bg) {
    roundRect(ctx, x, y, w, h, 10);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = '17px sans-serif';
    ctx.fillText(label, x + w / 2, y + h / 2 + 1);
  }

  _drawStarGlint(ctx, x, y, size) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.moveTo(0, -size);
    ctx.quadraticCurveTo(0, 0, size, 0);
    ctx.quadraticCurveTo(0, 0, 0, size);
    ctx.quadraticCurveTo(0, 0, -size, 0);
    ctx.quadraticCurveTo(0, 0, 0, -size);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  _drawParticles(ctx) {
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
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.beginPath();
        ctx.arc(p.x - p.r * 0.3, p.y - p.r * 0.3, p.r * 0.25, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'sparkle') {
        this._drawStarGlint(ctx, p.x, p.y, p.r * 1.3);
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (0.4 + a * 0.7), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  _drawFloatingTexts(ctx) {
    for (const ft of this.floatingTexts) {
      const a = Math.min(1, (ft.life / ft.maxLife) * 1.4);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 ${ft.size}px "PingFang SC", "Microsoft YaHei", sans-serif`;
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#0f172a';
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
  }

  _drawToast(ctx) {
    if (this.toastTimer <= 0 || !this.toastMsg) return;
    const a = Math.min(1, this.toastTimer * 2);
    ctx.save();
    ctx.globalAlpha = a;
    roundRect(ctx, 22, 128, 376, 36, 18);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#fde047';
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fef08a';
    ctx.font = 'bold 12.5px "PingFang SC", sans-serif';
    ctx.fillText(this.toastMsg, 210, 146);
    ctx.restore();
  }
}
