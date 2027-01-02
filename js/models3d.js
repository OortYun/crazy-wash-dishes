/**
 * Three.js 低多边形 (Low-Poly) 3D 建模工厂
 * 风格严格对标《小小木材商》：高饱和明快色彩、flatShading 切面质感、柔和投影、可爱大头小人、多款真实 3D 餐具！
 */

import * as THREE from '../lib/three.module.min.js';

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
export function makeSignTexture(text, bg = '#d97706', fg = '#fffbeb', border = '#78350f', w = 256, h = 96) {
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
export function createPineTree(scale = 1) {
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

export function createAutumnTree(scale = 1) {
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

export function createRock(scale = 1) {
  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55 * scale, 0), mat(0x6b8e4e));
  rock.scale.set(1.2, 0.75, 1.0);
  rock.position.y = 0.25 * scale;
  return enableShadows(rock);
}

export function createFenceSegment(length = 10) {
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

export function createDeliveryScooter() {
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
export function createRestaurantBuilding() {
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

export function createUpgradeHouse() {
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
export function createDiningTable(isVip = false) {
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

export function createDirtyCounter() {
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
export function createDishMountainBase() {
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
export function createRestaurantPlotSign() {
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

export function createCleanRack() {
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

export function createWashStation(isDouble = false) {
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

export function createAutoWasherMachine() {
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
export function createDish3D(typeId, isDirty = true) {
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
export function createCharacter3D({ shirt = 0x3b82f6, pants = 0x1e293b, hair = 0x5d4037, apron = null, hatType = 'none' } = {}) {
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

export function setCharacterHat(charGroup, hatType) {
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
export function createCashBill() {
  const g = new THREE.Group();
  const bill = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.1, 0.3), mat(0x22c55e));
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.11, 0.31), mat(0xfef08a));
  g.add(bill, band);
  return enableShadows(g, true, false);
}

export function createGuideArrow() {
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

export function createUnlockPad3D(padDef) {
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
