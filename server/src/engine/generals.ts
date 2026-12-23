import type { GeneralDefinition } from '../../../shared/src/types.js';

export const GENERALS: GeneralDefinition[] = [
  {
    id: 'caocao',
    name: '曹操',
    title: '魏武帝',
    kingdom: 'wei',
    maxHp: 4,
    gender: 'male',
    skills: [
      {
        id: 'jianxiong',
        name: '奸雄',
        type: 'trigger',
        description: '当你受到伤害后，你可立即获得对你造成伤害的牌。',
      },
    ],
  },
  {
    id: 'simayi',
    name: '司马懿',
    title: '狼顾之鬼',
    kingdom: 'wei',
    maxHp: 3,
    gender: 'male',
    skills: [
      {
        id: 'fankui',
        name: '反馈',
        type: 'trigger',
        description: '当你受到伤害后，可获得伤害来源的一张手牌或装备牌。',
      },
    ],
  },
  {
    id: 'xiahoudun',
    name: '夏侯惇',
    title: '独眼的罗刹',
    kingdom: 'wei',
    maxHp: 4,
    gender: 'male',
    skills: [
      {
        id: 'ganglie',
        name: '刚烈',
        type: 'trigger',
        description: '受到伤害后判定：若不为红桃，伤害来源须弃 2 张手牌，否则受到 1 点伤害。',
      },
    ],
  },
  {
    id: 'guojia',
    name: '郭嘉',
    title: '早终的先知',
    kingdom: 'wei',
    maxHp: 3,
    gender: 'male',
    skills: [
      {
        id: 'tiandu',
        name: '天妒',
        type: 'trigger',
        description: '当你的判定牌生效后，你立即获得该判定牌。',
      },
      {
        id: 'yiji',
        name: '遗计',
        type: 'trigger',
        description: '每受到 1 点伤害后，你立即从牌堆摸 2 张牌。',
      },
    ],
  },
  {
    id: 'zhenji',
    name: '甄姬',
    title: '薄幸的美人',
    kingdom: 'wei',
    maxHp: 3,
    gender: 'female',
    skills: [
      {
        id: 'luoshen',
        name: '洛神',
        type: 'trigger',
        description: '准备阶段连续判定，每判定为黑色便获得该牌，直至出现红色牌。',
      },
      {
        id: 'qingguo',
        name: '倾国',
        type: 'passive',
        description: '你可以将任意黑色手牌当【闪】打出。',
      },
    ],
  },
  {
    id: 'liubei',
    name: '刘备',
    title: '乱世的枭雄',
    kingdom: 'shu',
    maxHp: 4,
    gender: 'male',
    skills: [
      {
        id: 'rende',
        name: '仁德',
        type: 'active',
        description: '出牌阶段可将手牌交给其他角色；本回合累计给出满 2 张时回复 1 点体力。',
      },
    ],
  },
  {
    id: 'guanyu',
    name: '关羽',
    title: '美髯公',
    kingdom: 'shu',
    maxHp: 4,
    gender: 'male',
    skills: [
      {
        id: 'wusheng',
        name: '武圣',
        type: 'passive',
        description: '你可以将任意红色手牌当【杀】使用或打出。',
      },
    ],
  },
  {
    id: 'zhangfei',
    name: '张飞',
    title: '万夫不当',
    kingdom: 'shu',
    maxHp: 4,
    gender: 'male',
    skills: [
      {
        id: 'paoxiao',
        name: '咆哮',
        type: 'passive',
        description: '锁定技：出牌阶段使用【杀】无次数限制。',
      },
    ],
  },
  {
    id: 'zhugeliang',
    name: '诸葛亮',
    title: '迟暮的丞相',
    kingdom: 'shu',
    maxHp: 3,
    gender: 'male',
    skills: [
      {
        id: 'kongcheng',
        name: '空城',
        type: 'passive',
        description: '锁定技：当你没有手牌时，不能成为【杀】或【决斗】的目标。',
      },
      {
        id: 'guanxing',
        name: '观星',
        type: 'trigger',
        description: '准备阶段观视牌堆顶，自动将高价值牌置顶并置底无用牌。',
      },
    ],
  },
  {
    id: 'zhaoyun',
    name: '赵云',
    title: '少年将军',
    kingdom: 'shu',
    maxHp: 4,
    gender: 'male',
    skills: [
      {
        id: 'longdan',
        name: '龙胆',
        type: 'passive',
        description: '你可以将【杀】当【闪】打出，也可以将【闪】当【杀】使用或打出。',
      },
    ],
  },
  {
    id: 'sunquan',
    name: '孙权',
    title: '年轻的贤君',
    kingdom: 'wu',
    maxHp: 4,
    gender: 'male',
    skills: [
      {
        id: 'zhiheng',
        name: '制衡',
        type: 'active',
        description: '出牌阶段限一次：弃置任意张手牌，然后从牌堆摸等量的牌。',
      },
    ],
  },
  {
    id: 'zhouyu',
    name: '周瑜',
    title: '大都督',
    kingdom: 'wu',
    maxHp: 3,
    gender: 'male',
    skills: [
      {
        id: 'yingzi',
        name: '英姿',
        type: 'passive',
        description: '锁定技：摸牌阶段，你额外多摸 1 张牌（共摸 3 张）。',
      },
      {
        id: 'fanjian',
        name: '反间',
        type: 'active',
        description: '出牌阶段限一次：指定一名其他角色，令其获得你 1 张手牌并有 50% 概率受 1 点伤害（花色猜错）。',
      },
    ],
  },
  {
    id: 'ganning',
    name: '甘宁',
    title: '锦帆游侠',
    kingdom: 'wu',
    maxHp: 4,
    gender: 'male',
    skills: [
      {
        id: 'qixi',
        name: '奇袭',
        type: 'active',
        description: '出牌阶段，你可以将任意黑色手牌当【过河拆桥】使用。',
      },
    ],
  },
  {
    id: 'lvbu',
    name: '吕布',
    title: '武的化身',
    kingdom: 'qun',
    maxHp: 4,
    gender: 'male',
    skills: [
      {
        id: 'wushuang',
        name: '无双',
        type: 'passive',
        description: '锁定技：你使用的【杀】需连续打出 2 张【闪】才能抵消；与你【决斗】时对方每次需打出 2 张【杀】。',
      },
    ],
  },
  {
    id: 'huatuo',
    name: '华佗',
    title: '神医',
    kingdom: 'qun',
    maxHp: 3,
    gender: 'male',
    skills: [
      {
        id: 'qingnang',
        name: '青囊',
        type: 'active',
        description: '出牌阶段限一次：弃置 1 张手牌，令一名已受伤角色回复 1 点体力。',
      },
      {
        id: 'jijiu',
        name: '急救',
        type: 'passive',
        description: '你的回合外，你可以将任意红色手牌当【桃】打出救人。',
      },
    ],
  },
  {
    id: 'diaochan',
    name: '貂蝉',
    title: '绝世的舞姬',
    kingdom: 'qun',
    maxHp: 3,
    gender: 'female',
    skills: [
      {
        id: 'biyue',
        name: '闭月',
        type: 'trigger',
        description: '结束阶段，你从牌堆摸 1 张牌。',
      },
      {
        id: 'lijian',
        name: '离间',
        type: 'active',
        description: '出牌阶段限一次：弃置 1 张手牌，令两名男性角色进行【决斗】。',
      },
    ],
  },
];

export const GENERAL_MAP = new Map<string, GeneralDefinition>(
  GENERALS.map((g) => [g.id, g]),
);

export const LORD_PREFERRED_IDS = ['caocao', 'liubei', 'sunquan'];

export function getGeneralById(id: string): GeneralDefinition | undefined {
  return GENERAL_MAP.get(id);
}
