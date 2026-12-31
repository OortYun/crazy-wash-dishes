/**
 * 《疯狂洗盘子》两关数值配置、升级成长树、脏盘类型与高度尺里程碑
 * 第 1 关：100 个小瓷盘（手洗1个 → 升级洗一双 → 10个上抹布/钢丝球 → 泡沫狂拍 → 100盘收官）
 * 第 2 关：10,000 个大盘子（大号钢丝刷 → 高压水枪 → 自动滚筒机 → 泡泡核弹 → 超声波龙卷风 → 万盘登月）
 */

export const STAGE_CONFIGS = [
  {
    id: 1,
    name: '第 1 关 · 100 个小瓷盘',
    shortName: '100 个小瓷盘',
    unitName: '小瓷盘',
    target: 100,
    plateScale: 1.0,
    rimColor: '#3b82f6', // 家常青花细边白瓷小盘
    sinkBgTop: '#334155',
    sinkBgBot: '#1e293b',
    bannerText: '🏠 家庭水槽 · 从徒手搓盘开始！',
    bossName: '第 100 号·超级厚油焦底瓷盘',
    upgrades: [
      {
        tier: 0,
        unlockAt: 0,
        name: '徒手单洗',
        short: '徒手搓 1 个',
        icon: '🖐️',
        slots: 1,
        cols: 1,
        batchValue: 1,
        scrubRadius: 24,
        scrubPower: 0.52,
        slapPower: 0.34,
        autoRate: 0,
        toolStyle: 'hand',
        desc: '赤手空拳一次洗 1 个小瓷盘，搓搓拍拍！',
      },
      {
        tier: 1,
        unlockAt: 3,
        name: '左右开弓·洗一双',
        short: '一次洗一双！',
        icon: '🙌',
        slots: 2,
        cols: 2,
        batchValue: 1,
        scrubRadius: 29,
        scrubPower: 0.72,
        slapPower: 0.48,
        autoRate: 0,
        toolStyle: 'hand',
        desc: '双手齐上阵！水槽立刻变 2 个盘子并排洗！',
      },
      {
        tier: 2,
        unlockAt: 10,
        name: '上工具！抹布 & 钢丝球',
        short: '抹布 / 钢丝球',
        icon: '🧽',
        slots: 4,
        cols: 2,
        batchValue: 1,
        scrubRadius: 38,
        scrubPower: 1.05,
        slapPower: 0.72,
        autoRate: 0,
        toolStyle: 'sponge',
        unlocksToolSwitch: true,
        desc: '海绵专秒油污，钢丝球专刷焦黑锅巴，4 盘齐洗！',
      },
      {
        tier: 3,
        unlockAt: 28,
        name: '洗洁精狂拍模式',
        short: '拍呗！6 盘泡泡',
        icon: '🧴',
        slots: 6,
        cols: 3,
        batchValue: 1,
        scrubRadius: 46,
        scrubPower: 1.45,
        slapPower: 1.05,
        splashNeighbors: true,
        autoRate: 0.4,
        toolStyle: 'sponge',
        unlocksSoapSkill: true,
        desc: '一巴掌震碎整片油污！解锁【全屏洗洁精泡泡炸弹】！',
      },
      {
        tier: 4,
        unlockAt: 60,
        name: '极速洗盘流水线',
        short: '极速 8 盘连拍',
        icon: '⚡',
        slots: 8,
        cols: 4,
        batchValue: 1,
        scrubRadius: 56,
        scrubPower: 1.95,
        slapPower: 1.45,
        splashNeighbors: true,
        autoRate: 1.5,
        toolStyle: 'sponge',
        desc: '8 个小瓷盘瀑布连洗！咔咔闪亮直冲 100 盘！',
      },
    ],
  },
  {
    id: 2,
    name: '第 2 关 · 一万个大盘子',
    shortName: '10,000 个大盘子',
    unitName: '大盘子',
    target: 10000,
    plateScale: 1.15,
    rimColor: '#dc2626', // 村口流水席红金花纹大盘
    sinkBgTop: '#451a03',
    sinkBgBot: '#290f04',
    bannerText: '🚚 村口流水席洗碗厂 · 目标 10,000 个大盘子！',
    bossName: '第 10,000 号·全村万年黄金大圆盘',
    upgrades: [
      {
        tier: 0,
        unlockAt: 0,
        name: '加大号双持钢丝刷',
        short: '重型钢丝刷 ×4',
        icon: '🧹',
        slots: 4,
        cols: 2,
        batchValue: 4,
        scrubRadius: 42,
        scrubPower: 1.15,
        slapPower: 0.85,
        splashNeighbors: true,
        autoRate: 2,
        toolStyle: 'steel',
        unlocksToolSwitch: true,
        unlocksSoapSkill: true,
        desc: '大盘子叠成山！每洗完一盘连带刷净 4 个大盘！',
      },
      {
        tier: 1,
        unlockAt: 40,
        name: '高压洗车水枪',
        short: '高压水枪 ×18',
        icon: '🔫',
        slots: 6,
        cols: 3,
        batchValue: 18,
        scrubRadius: 62,
        scrubPower: 1.8,
        slapPower: 1.3,
        splashNeighbors: true,
        autoRate: 14,
        toolStyle: 'hose',
        hasWaterJet: true,
        desc: '滋滋高压水柱横扫千军！一秒冲亮几十个大盘！',
      },
      {
        tier: 2,
        unlockAt: 300,
        name: '全自动洗车大滚刷',
        short: '自动滚刷 ×60',
        icon: '🎡',
        slots: 6,
        cols: 3,
        batchValue: 60,
        scrubRadius: 72,
        scrubPower: 2.3,
        slapPower: 1.8,
        splashNeighbors: true,
        autoRate: 65,
        toolStyle: 'hose',
        hasRollerBrush: true,
        hasWaterJet: true,
        desc: '巨型旋转滚筒轰隆进场！自动狂刷 + 手动连拍翻倍！',
      },
      {
        tier: 3,
        unlockAt: 1500,
        name: '工业浓缩泡泡核弹',
        short: '泡泡核弹 ×160',
        icon: '🫧',
        slots: 8,
        cols: 4,
        batchValue: 160,
        scrubRadius: 86,
        scrubPower: 2.9,
        slapPower: 2.4,
        splashNeighbors: true,
        autoRate: 180,
        toolStyle: 'hose',
        hasRollerBrush: true,
        hasWaterJet: true,
        desc: '洗洁精论吨倒！每次爆泡漫天清空几百个大盘子！',
      },
      {
        tier: 4,
        unlockAt: 4200,
        name: '超声波洗碗龙卷风',
        short: '洗碗龙卷风 ×380',
        icon: '🌪️',
        slots: 8,
        cols: 4,
        batchValue: 380,
        scrubRadius: 105,
        scrubPower: 3.6,
        slapPower: 3.2,
        splashNeighbors: true,
        autoRate: 460,
        toolStyle: 'cyclone',
        hasRollerBrush: true,
        hasCyclone: true,
        desc: '终极工业神迹！超声波旋风每秒狂吸数百大盘直冲一万！',
      },
    ],
  },
];

export const DIRT_TYPES = {
  grease: {
    id: 'grease',
    label: '油腻饭盘',
    colors: ['#d97706', '#b45309', '#f59e0b'],
    speckColor: '#fef3c7',
    weakTo: 'sponge',
  },
  chili: {
    id: 'chili',
    label: '火锅红油盘',
    colors: ['#dc2626', '#991b1b', '#ea580c'],
    speckColor: '#fde047',
    weakTo: 'sponge',
  },
  burnt: {
    id: 'burnt',
    label: '焦黑锅巴盘',
    colors: ['#292524', '#44403c', '#1c1917'],
    speckColor: '#78350f',
    weakTo: 'steel',
  },
  royal: {
    id: 'royal',
    label: '青花彩蛋盘',
    colors: ['#0284c7', '#d97706', '#0369a1'],
    speckColor: '#bae6fd',
    weakTo: 'any',
    bonus: true,
  },
};

export function getStackLandmark(stageId, washedCount) {
  if (stageId === 1) {
    const meters = (washedCount * 0.018).toFixed(2);
    let label = '刚过脚踝';
    if (washedCount >= 100) label = '超过篮球运动员！';
    else if (washedCount >= 65) label = '超过冰箱高度！';
    else if (washedCount >= 35) label = '超过灶台啦！';
    else if (washedCount >= 12) label = '超过一只大橘猫';
    return { meters: `${meters} 米`, label };
  }
  const meters = Math.round(washedCount * 0.038);
  let label = '叠出村口大棚';
  if (washedCount >= 10000) label = '突破埃菲尔铁塔冲上云霄！';
  else if (washedCount >= 6500) label = '比 80 层摩天大楼还高！';
  else if (washedCount >= 3000) label = '超过 40 层高楼！';
  else if (washedCount >= 1000) label = '超过 12 层居民楼！';
  else if (washedCount >= 250) label = '比大卡车还高！';
  return { meters: `${meters} 米`, label };
}

export function getFinalTitle(totalSeconds) {
  if (totalSeconds <= 115) return '⚡ 光速洗碗之神';
  if (totalSeconds <= 165) return '👑 万盘斩·大席战神';
  if (totalSeconds <= 230) return '🔥 钢丝球无双大师';
  return '🍽️ 后厨劳模洗碗侠';
}
