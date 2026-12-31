/**
 * 《小小洗碗大亨 3D》养成、餐具种类、职位升职加薪、建筑解锁与关卡任务配置
 */

export const DISH_TYPES = [
  { id: 'plate',      name: '青花小瓷盘', icon: '🍽️', value: 8,  washTime: 0.72, weight: 28 },
  { id: 'bowl',       name: '拉面大瓷碗', icon: '🍜', value: 10, washTime: 0.85, weight: 24 },
  { id: 'cup',        name: '玻璃水杯',   icon: '🥛', value: 7,  washTime: 0.62, weight: 22 },
  { id: 'chopsticks', name: '红油竹筷捆', icon: '🥢', value: 6,  washTime: 0.55, weight: 18 },
  { id: 'big_plate',  name: '宴席金边盘', icon: '🥘', value: 16, washTime: 1.05, weight: 12, minStage: 2 },
  { id: 'pot',        name: '炖菜大砂锅', icon: '🍲', value: 22, washTime: 1.25, weight: 8,  minStage: 3 },
];

export function pickRandomDishType(stageNum = 1) {
  const pool = DISH_TYPES.filter((d) => !d.minStage || stageNum >= d.minStage);
  const total = pool.reduce((s, d) => s + d.weight, 0);
  let r = Math.random() * total;
  for (const d of pool) {
    r -= d.weight;
    if (r <= 0) return d;
  }
  return pool[0];
}

// 升职加薪养成线（每升一职：底薪暴涨 + 餐具收益加成 + 3D 主角换装/戴皇冠！）
export const PROMOTIONS = [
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
    desc: '刚入职饭店后厨，徒手洗盘起步！',
  },
  {
    level: 2,
    title: '双手洗碗师',
    salary: 28,
    incomeMult: 1.35,
    reqWashed: 10,
    costCash: 45,
    costGems: 5,
    shirtColor: 0x10b981,
    apronColor: 0xfef3c7,
    hatType: 'bandana',
    desc: '晋升正式工！底薪翻倍，解锁左右开弓气场！',
  },
  {
    level: 3,
    title: '后厨洗消组长',
    salary: 60,
    incomeMult: 1.75,
    reqWashed: 35,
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
    salary: 130,
    incomeMult: 2.3,
    reqWashed: 90,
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
    salary: 280,
    incomeMult: 3.1,
    reqWashed: 220,
    costCash: 750,
    costGems: 75,
    shirtColor: 0x8b5cf6,
    apronColor: 0xfde047,
    hatType: 'chef',
    desc: '拿下饭店干股！每洗一只盘子都是金子！',
  },
  {
    level: 6,
    title: '餐饮帝国老板',
    salary: 600,
    incomeMult: 4.5,
    reqWashed: 500,
    costCash: 1600,
    costGems: 140,
    shirtColor: 0x111827,
    apronColor: 0xfacc15,
    hatType: 'crown',
    desc: '加冕金色皇冠！坐拥自动化洗碗与餐饮帝国！',
  },
];

// UPGRADE 小屋技能养成升级
export const SKILL_UPGRADES = [
  {
    id: 'tool',
    name: '洗碗工具',
    icon: '🧽',
    maxLevel: 5,
    baseCost: 20,
    costGrowth: 2.1,
    tierLabels: [
      '徒手单洗 (1个)',
      '双手洗一双 (×2)',
      '海绵抹布 + 钢丝球',
      '强力泡沫喷枪',
      '高压水柱冲刷',
      '超声波光速洗',
    ],
    desc: '大幅加快洗碗速度，并同步提升一次可洗件数！',
  },
  {
    id: 'capacity',
    name: '双手端盘量',
    icon: '💪',
    maxLevel: 5,
    baseCost: 18,
    costGrowth: 1.9,
    values: [4, 6, 9, 13, 18, 25],
    desc: '双手一次能端起更多 3D 脏盘、汤碗、水杯与筷子！',
  },
  {
    id: 'speed',
    name: '后厨跑腿速度',
    icon: '👟',
    maxLevel: 5,
    baseCost: 16,
    costGrowth: 1.85,
    values: [6.8, 7.9, 9.0, 10.2, 11.5, 13.0],
    desc: '走位丝滑如风，收盘送碗快人一步！',
  },
  {
    id: 'menu',
    name: '饭店菜品档次',
    icon: '🍲',
    maxLevel: 5,
    baseCost: 30,
    costGrowth: 2.0,
    values: [1.0, 1.35, 1.75, 2.25, 2.9, 3.8],
    desc: '升级饭店招牌菜，每位顾客结账暴撒更多钞票！',
  },
];

export function getSkillCost(skillDef, currentLv) {
  return Math.round(skillDef.baseCost * Math.pow(skillDef.costGrowth, currentLv));
}

// 地图上的 3D 地面发光解锁圈（踩上去花钱自动建设！）
export const UNLOCK_PADS = [
  {
    id: 'double_sink',
    name: '双槽洗碗台',
    shortDesc: '一次洗一双！',
    cost: 25,
    x: 5.8,
    z: 4.0,
    color: 0x38bdf8,
  },
  {
    id: 'helper_1',
    name: '雇 1 号洗碗小工',
    shortDesc: '自动搬盘洗碗',
    cost: 85,
    x: 9.2,
    z: 0.6,
    color: 0x22c55e,
  },
  {
    id: 'patio_tables',
    name: '扩建露天餐桌',
    shortDesc: '顾客+2 营收翻倍',
    cost: 150,
    x: -7.2,
    z: 7.2,
    color: 0xf59e0b,
  },
  {
    id: 'auto_washer',
    name: '全自动洗碗机',
    shortDesc: '放入自动狂洗！',
    cost: 280,
    x: 8.8,
    z: -3.2,
    color: 0xa855f7,
  },
  {
    id: 'helper_2',
    name: '雇 2 号全能帮手',
    shortDesc: '双倍自动运营',
    cost: 460,
    x: 2.2,
    z: 7.2,
    color: 0xec4899,
  },
  {
    id: 'vip_banquet',
    name: 'VIP 大席餐桌',
    shortDesc: '高额钻石小费！',
    cost: 720,
    x: -1.8,
    z: 7.2,
    color: 0xef4444,
  },
];

// 分阶段通关任务（通关弹窗领钞票 + 钻石大奖！）
export const STAGE_MISSIONS = [
  {
    stage: 1,
    name: '第 1 关 · 初入后厨',
    hint: '去饭店收餐台搬脏餐具 → 到洗碗池洗净 → 放回干净架（目标 10 件）',
    targetWashed: 10,
    reqUnlock: null,
    rewardCash: 55,
    rewardGems: 10,
  },
  {
    stage: 2,
    name: '第 2 关 · 升级洗一双',
    hint: '踩地面蓝圈解锁【双槽洗碗台】，并累计洗净 30 件餐具！',
    targetWashed: 30,
    reqUnlock: 'double_sink',
    rewardCash: 140,
    rewardGems: 22,
  },
  {
    stage: 3,
    name: '第 3 关 · 招兵买马',
    hint: '雇佣【1 号洗碗小工】缓解饭店压力，累计洗净 80 件餐具！',
    targetWashed: 80,
    reqUnlock: 'helper_1',
    rewardCash: 300,
    rewardGems: 40,
  },
  {
    stage: 4,
    name: '第 4 关 · 饭店大扩张',
    hint: '扩建【露天餐桌】并建造【全自动洗碗机】，累计洗净 180 件餐具！',
    targetWashed: 180,
    reqUnlock: 'auto_washer',
    rewardCash: 650,
    rewardGems: 75,
  },
  {
    stage: 5,
    name: '第 5 关 · 洗碗餐饮帝国',
    hint: '解锁【VIP 大席餐桌】，冲刺洗净 400 件各类餐具登顶大老板！',
    targetWashed: 400,
    reqUnlock: 'vip_banquet',
    rewardCash: 1500,
    rewardGems: 150,
  },
];
