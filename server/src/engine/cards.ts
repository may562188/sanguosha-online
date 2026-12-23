import crypto from 'node:crypto';
import type {
  CardCategory,
  CardInstance,
  CardSuit,
  EquipSlot,
} from '../../../shared/src/types.js';

interface CardSpec {
  key: string;
  name: string;
  category: CardCategory;
  equipSlot?: EquipSlot;
  attackRange?: number;
  description: string;
  entries: [CardSuit, number][];
}

const DECK_SPECS: CardSpec[] = [
  // ================= 基本牌 =================
  {
    key: 'slash',
    name: '杀',
    category: 'basic',
    description: '出牌阶段限一次，对攻击范围内一名其他角色造成 1 点伤害（目标可出【闪】抵消）。',
    entries: [
      ['spade', 7], ['spade', 8], ['spade', 8], ['spade', 9], ['spade', 9], ['spade', 10], ['spade', 10],
      ['club', 2], ['club', 3], ['club', 4], ['club', 5], ['club', 6], ['club', 7], ['club', 8], ['club', 8], ['club', 9], ['club', 9], ['club', 10], ['club', 10], ['club', 11], ['club', 11],
      ['heart', 10], ['heart', 10], ['heart', 11],
      ['diamond', 6], ['diamond', 7], ['diamond', 8], ['diamond', 9], ['diamond', 10], ['diamond', 13],
    ],
  },
  {
    key: 'dodge',
    name: '闪',
    category: 'basic',
    description: '成为【杀】或【万箭齐发】目标时打出，抵消此次伤害。',
    entries: [
      ['heart', 2], ['heart', 2], ['heart', 13],
      ['diamond', 2], ['diamond', 2], ['diamond', 3], ['diamond', 4], ['diamond', 5],
      ['diamond', 6], ['diamond', 7], ['diamond', 8], ['diamond', 9], ['diamond', 10],
      ['diamond', 11], ['diamond', 11],
    ],
  },
  {
    key: 'peach',
    name: '桃',
    category: 'basic',
    description: '出牌阶段回复 1 点体力；任意角色濒死时可打出使其回复 1 点体力。',
    entries: [
      ['heart', 3], ['heart', 4], ['heart', 6], ['heart', 7],
      ['heart', 8], ['heart', 9], ['heart', 12],
      ['diamond', 12],
    ],
  },

  // ================= 锦囊牌 =================
  {
    key: 'wuzhong',
    name: '无中生有',
    category: 'trick',
    description: '出牌阶段对自己使用，从牌堆摸 2 张牌。',
    entries: [
      ['heart', 7], ['heart', 8], ['heart', 9], ['heart', 11],
    ],
  },
  {
    key: 'guohe',
    name: '过河拆桥',
    category: 'trick',
    description: '弃置任意一名其他角色区域内的一张牌（手牌、装备或判定牌）。',
    entries: [
      ['spade', 3], ['spade', 4], ['spade', 12],
      ['club', 3], ['club', 4],
      ['heart', 12],
    ],
  },
  {
    key: 'shunshou',
    name: '顺手牵羊',
    category: 'trick',
    description: '获得距离 1 以内一名其他角色区域内的一张牌。',
    entries: [
      ['spade', 3], ['spade', 4], ['spade', 11],
      ['diamond', 3], ['diamond', 4],
    ],
  },
  {
    key: 'juedou',
    name: '决斗',
    category: 'trick',
    description: '与一名其他角色轮流打出一张【杀】，先不出【杀】者受到 1 点伤害。',
    entries: [
      ['spade', 1], ['club', 1], ['diamond', 1],
    ],
  },
  {
    key: 'nanman',
    name: '南蛮入侵',
    category: 'trick',
    description: '所有其他存活角色依次打出一张【杀】，否则受到 1 点伤害。',
    entries: [
      ['spade', 7], ['spade', 13], ['club', 7],
    ],
  },
  {
    key: 'wanjian',
    name: '万箭齐发',
    category: 'trick',
    description: '所有其他存活角色依次打出一张【闪】，否则受到 1 点伤害。',
    entries: [
      ['heart', 1],
    ],
  },
  {
    key: 'taoyuan',
    name: '桃园结义',
    category: 'trick',
    description: '所有已受伤的存活角色依次回复 1 点体力。',
    entries: [
      ['heart', 1],
    ],
  },
  {
    key: 'wugu',
    name: '五谷丰登',
    category: 'trick',
    description: '亮出与存活人数相等的牌，从你开始每人依次挑选获得 1 张。',
    entries: [
      ['heart', 3], ['heart', 4],
    ],
  },
  {
    key: 'wuxie',
    name: '无懈可击',
    category: 'trick',
    description: '在目标锦囊牌生效前使用，抵消该锦囊牌对目标的效果。',
    entries: [
      ['spade', 11], ['club', 12], ['club', 13], ['diamond', 12],
    ],
  },
  {
    key: 'lebusishu',
    name: '乐不思蜀',
    category: 'trick',
    description: '延时锦囊：置于目标判定区。其判定阶段若结果非红桃，则跳过出牌阶段。',
    entries: [
      ['spade', 6], ['club', 6], ['heart', 6],
    ],
  },
  {
    key: 'shandian',
    name: '闪电',
    category: 'trick',
    description: '延时锦囊：置于自己判定区。判定为黑桃 2~9 则受 3 点雷电伤害，否则移至下家。',
    entries: [
      ['spade', 1], ['heart', 12],
    ],
  },

  // ================= 装备牌：武器 =================
  {
    key: 'zhuge',
    name: '诸葛连弩',
    category: 'equip',
    equipSlot: 'weapon',
    attackRange: 1,
    description: '攻击范围 1：出牌阶段使用【杀】无次数限制。',
    entries: [
      ['club', 1], ['diamond', 1],
    ],
  },
  {
    key: 'qinggang',
    name: '青釭剑',
    category: 'equip',
    equipSlot: 'weapon',
    attackRange: 2,
    description: '攻击范围 2：你的【杀】无视目标防具。',
    entries: [['spade', 6]],
  },
  {
    key: 'cixiong',
    name: '雌雄双股剑',
    category: 'equip',
    equipSlot: 'weapon',
    attackRange: 2,
    description: '攻击范围 2：对异性角色使用【杀】时摸 1 张牌。',
    entries: [['spade', 2]],
  },
  {
    key: 'guanshi',
    name: '贯石斧',
    category: 'equip',
    equipSlot: 'weapon',
    attackRange: 3,
    description: '攻击范围 3：宽广攻击距离，压制远位敌人。',
    entries: [['diamond', 5]],
  },
  {
    key: 'qinglong',
    name: '青龙偃月刀',
    category: 'equip',
    equipSlot: 'weapon',
    attackRange: 3,
    description: '攻击范围 3：远距利刃，掌控全场射程。',
    entries: [['spade', 5]],
  },
  {
    key: 'fangtian',
    name: '方天画戟',
    category: 'equip',
    equipSlot: 'weapon',
    attackRange: 4,
    description: '攻击范围 4：超长攻击距离，轻松覆盖全场。',
    entries: [['diamond', 12]],
  },
  {
    key: 'qilin',
    name: '麒麟弓',
    category: 'equip',
    equipSlot: 'weapon',
    attackRange: 5,
    description: '攻击范围 5：命中伤害时若目标有坐骑，立即弃置其一匹坐骑。',
    entries: [['heart', 5]],
  },

  // ================= 装备牌：防具 =================
  {
    key: 'bagua',
    name: '八卦阵',
    category: 'equip',
    equipSlot: 'armor',
    description: '防具：需要打出【闪】时自动判定，若为红色则视为打出【闪】。',
    entries: [
      ['spade', 2], ['club', 2],
    ],
  },
  {
    key: 'renwang',
    name: '仁王盾',
    category: 'equip',
    equipSlot: 'armor',
    description: '防具：锁定技，黑色的【杀】对你无效。',
    entries: [['club', 2]],
  },

  // ================= 装备牌：坐骑 =================
  {
    key: 'jueying',
    name: '绝影 (+1)',
    category: 'equip',
    equipSlot: 'plusHorse',
    description: '防御坐骑：其他角色计算与你的距离 +1。',
    entries: [['spade', 5]],
  },
  {
    key: 'dilu',
    name: '的卢 (+1)',
    category: 'equip',
    equipSlot: 'plusHorse',
    description: '防御坐骑：其他角色计算与你的距离 +1。',
    entries: [['club', 5]],
  },
  {
    key: 'zhuahuang',
    name: '爪黄飞电 (+1)',
    category: 'equip',
    equipSlot: 'plusHorse',
    description: '防御坐骑：其他角色计算与你的距离 +1。',
    entries: [['heart', 13]],
  },
  {
    key: 'chitu',
    name: '赤兔 (-1)',
    category: 'equip',
    equipSlot: 'minusHorse',
    description: '进攻坐骑：你计算与其他角色的距离 -1。',
    entries: [['heart', 5]],
  },
  {
    key: 'dawan',
    name: '大宛 (-1)',
    category: 'equip',
    equipSlot: 'minusHorse',
    description: '进攻坐骑：你计算与其他角色的距离 -1。',
    entries: [['spade', 13]],
  },
  {
    key: 'zixing',
    name: '紫骍 (-1)',
    category: 'equip',
    equipSlot: 'minusHorse',
    description: '进攻坐骑：你计算与其他角色的距离 -1。',
    entries: [['diamond', 13]],
  },
];

export function isRedSuit(suit: CardSuit): boolean {
  return suit === 'heart' || suit === 'diamond';
}

export function isBlackSuit(suit: CardSuit): boolean {
  return suit === 'spade' || suit === 'club';
}

export function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function createStandardDeck(): CardInstance[] {
  const cards: CardInstance[] = [];
  let seq = 1;
  for (const spec of DECK_SPECS) {
    for (const [suit, rank] of spec.entries) {
      cards.push({
        id: `c_${seq++}_${spec.key}`,
        key: spec.key,
        name: spec.name,
        suit,
        rank,
        category: spec.category,
        equipSlot: spec.equipSlot,
        attackRange: spec.attackRange,
        description: spec.description,
      });
    }
  }
  return shuffleArray(cards);
}

export function formatCardLabel(card: CardInstance): string {
  const suitGlyph: Record<CardSuit, string> = {
    spade: '♠',
    heart: '♥',
    club: '♣',
    diamond: '♦',
  };
  const rankMap: Record<number, string> = {
    1: 'A',
    11: 'J',
    12: 'Q',
    13: 'K',
  };
  const rankStr = rankMap[card.rank] ?? String(card.rank);
  return `${suitGlyph[card.suit]}${rankStr}【${card.name}】`;
}
