/**
 * 《小小洗碗大亨 3D》渐进式成长配置
 * 节奏：阶段 1 刷光 20 件 3D「小盘子山」 → 踩圈建起「红火大饭店」 → 饭店营业 & 逐阶扩建升职加薪！
 */

export const INITIAL_MOUNTAIN_COUNT = 20;

export const DISH_TYPES = [
  { id: 'plate',      name: '青花小瓷盘', icon: '🍽️', value: 8,  washTime: 0.65, weight: 30 },
  { id: 'bowl',       name: '拉面大瓷碗', icon: '🍜', value: 10, washTime: 0.78, weight: 24 },
  { id: 'cup',        name: '玻璃水杯',   icon: '🥛', value: 7,  washTime: 0.56, weight: 22 },
  { id: 'chopsticks', name: '红油竹筷捆', icon: '🥢', value: 6,  washTime: 0.50, weight: 18 },
  { id: 'big_plate',  name: '宴席金边盘', icon: '🥘', value: 16, washTime: 0.98, weight: 12, minStage: 3 },
  { id: 'pot',        name: '炖菜大砂锅', icon: '🍲', value: 22, washTime: 1.15, weight: 8,  minStage: 4 },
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

// 升职加薪养成线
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
export const SKILL_UPGRADES = [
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

export function getSkillCost(skillDef, currentLv) {
  return Math.round(skillDef.baseCost * Math.pow(skillDef.costGrowth, currentLv));
}

// 地图上的渐进式 3D 解锁圈（showAfter 控制何时现身，保持画面干净不杂乱！）
export const UNLOCK_PADS = [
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
export const STAGE_MISSIONS = [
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
