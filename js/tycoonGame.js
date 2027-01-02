/**
 * 《小小洗碗大亨 3D》Three.js 渐进式养成经营主引擎
 * 阶段 1：开局专注刷光一座 3D「小盘子山」（20 件多款脏餐具）→ 拿通关奖励解锁饭店！
 * 阶段 2：踩圈弹跳建起「红火大饭店」→ 3D 顾客进店产脏餐具（洗不完影响营业）→ 雇工、自动洗碗机、升职加薪！
 */

import * as THREE from '../lib/three.module.min.js';
import {
  INITIAL_MOUNTAIN_COUNT,
  DISH_TYPES,
  PROMOTIONS,
  SKILL_UPGRADES,
  UNLOCK_PADS,
  STAGE_MISSIONS,
  pickRandomDishType,
  getSkillCost,
} from './tycoonConfig.js';
import {
  createPineTree,
  createAutumnTree,
  createRock,
  createFenceSegment,
  createDeliveryScooter,
  createRestaurantBuilding,
  createUpgradeHouse,
  createDiningTable,
  createDirtyCounter,
  createDishMountainBase,
  createRestaurantPlotSign,
  createCleanRack,
  createWashStation,
  createAutoWasherMachine,
  createDish3D,
  createCharacter3D,
  setCharacterHat,
  createCashBill,
  createGuideArrow,
  createUnlockPad3D,
} from './models3d.js';
import { audio } from './audio.js';
import { vibrate, storageGet, storageSet } from './platform.js';
import { HandScrubStation } from './scrubOverlay.js';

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

export class DishwashTycoon3D {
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
