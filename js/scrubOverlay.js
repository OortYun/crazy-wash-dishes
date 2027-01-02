/**
 * 《小小洗碗大亨 3D》实时手搓洗碗特写台
 * 站在 3D 洗碗池时弹出：支持手指/鼠标真实在 6 款不同餐具（瓷盘/拉面碗/玻璃杯/竹筷/金边大盘/砂锅）
 * 上来回狂搓擦掉油污，并随工具升级进化（徒手单搓 → 双手搓一双 → 海绵抹布/钢丝球 → 高压水枪）！
 */

import { audio } from './audio.js';
import { vibrate } from './platform.js';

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

export class HandScrubStation {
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
