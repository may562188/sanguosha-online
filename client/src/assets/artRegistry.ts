import type { CardInstance, Kingdom } from '../../../shared/src/types';
import { INLINE_CARD_ART } from './inlineArt';

export interface GeneralArtMetadata {
  id: string;
  name: string;
  title: string;
  kingdom: Kingdom;
  portraitUrl: string;
  avatarUrl: string;
  artSource: 'ai-painted' | 'custom-guofeng-svg';
  themeGradient: string;
  accentColor: string;
  lore: string;
}

export const BATTLEFIELD_THEMES = {
  chibi: {
    id: 'chibi',
    name: '赤壁江防',
    bgUrl: '/assets/bg/chibi.webp',
  },
} as const;

export const GENERAL_ART_REGISTRY: Record<string, GeneralArtMetadata> = {
  caocao: {
    id: 'caocao',
    name: '曹操',
    title: '魏武帝',
    kingdom: 'wei',
    portraitUrl: '/assets/generals/caocao.webp',
    avatarUrl: '/assets/generals/caocao.webp',
    artSource: 'ai-painted',
    themeGradient: 'from-[#1a3357] via-[#274a7a] to-[#0f1c30]',
    accentColor: '#6ca6e8',
    lore: '挟天子以令诸侯的乱世枭雄，以奸雄之姿吞吐天下风云。',
  },
  simayi: {
    id: 'simayi',
    name: '司马懿',
    title: '狼顾之鬼',
    kingdom: 'wei',
    portraitUrl: '/assets/generals/simayi.webp',
    avatarUrl: '/assets/generals/simayi.webp',
    artSource: 'ai-painted',
    themeGradient: 'from-[#1b2242] via-[#2f3d6e] to-[#0e1326]',
    accentColor: '#91a7f2',
    lore: '深沉多谋的曹魏重臣，鹰视狼顾，静候天时反客为主。',
  },
  xiahoudun: {
    id: 'xiahoudun',
    name: '夏侯惇',
    title: '独眼的罗刹',
    kingdom: 'wei',
    portraitUrl: '/assets/generals/xiahoudun.webp',
    avatarUrl: '/assets/generals/xiahoudun.webp',
    artSource: 'ai-painted',
    themeGradient: 'from-[#1e2d45] via-[#4a2b2b] to-[#121826]',
    accentColor: '#e07a5f',
    lore: '拔矢啖睛的曹魏猛将，刚烈无匹，伤敌一千不惧自损。',
  },
  guojia: {
    id: 'guojia',
    name: '郭嘉',
    title: '早终的先知',
    kingdom: 'wei',
    portraitUrl: '/assets/generals/guojia.webp',
    avatarUrl: '/assets/generals/guojia.webp',
    artSource: 'ai-painted',
    themeGradient: 'from-[#1a3752] via-[#346182] to-[#122233]',
    accentColor: '#9ad6f5',
    lore: '才策谋略世之奇士，天妒英才，遗计定辽东。',
  },
  zhenji: {
    id: 'zhenji',
    name: '甄姬',
    title: '薄幸的美人',
    kingdom: 'wei',
    portraitUrl: '/assets/generals/zhenji.webp',
    avatarUrl: '/assets/generals/zhenji.webp',
    artSource: 'ai-painted',
    themeGradient: 'from-[#172b4d] via-[#325d94] to-[#101c33]',
    accentColor: '#b5d8ff',
    lore: '翩若惊鸿、婉若游龙的洛水仙子，黑牌倾国守如磐石。',
  },
  liubei: {
    id: 'liubei',
    name: '刘备',
    title: '乱世的枭雄',
    kingdom: 'shu',
    portraitUrl: '/assets/generals/liubei.webp',
    avatarUrl: '/assets/generals/liubei.webp',
    artSource: 'ai-painted',
    themeGradient: 'from-[#5c1e17] via-[#943824] to-[#2e100d]',
    accentColor: '#f2c15a',
    lore: '仁德布于四海的蜀汉昭烈帝，以宽厚聚天下英豪。',
  },
  guanyu: {
    id: 'guanyu',
    name: '关羽',
    title: '美髯公',
    kingdom: 'shu',
    portraitUrl: '/assets/generals/guanyu.webp',
    avatarUrl: '/assets/generals/guanyu.webp',
    artSource: 'ai-painted',
    themeGradient: 'from-[#183d2b] via-[#3d6b47] to-[#261912]',
    accentColor: '#52c484',
    lore: '手提青龙偃月刀的武圣，义薄云天，红牌皆可化杀破阵。',
  },
  zhangfei: {
    id: 'zhangfei',
    name: '张飞',
    title: '万夫不当',
    kingdom: 'shu',
    portraitUrl: '/assets/generals/zhangfei.webp',
    avatarUrl: '/assets/generals/zhangfei.webp',
    artSource: 'ai-painted',
    themeGradient: 'from-[#381814] via-[#7a291e] to-[#1c0c0a]',
    accentColor: '#f0714a',
    lore: '据水断桥、一声喝退百万曹军的燕人猛将，咆哮连杀无人能挡。',
  },
  zhugeliang: {
    id: 'zhugeliang',
    name: '诸葛亮',
    title: '迟暮的丞相',
    kingdom: 'shu',
    portraitUrl: '/assets/generals/zhugeliang.webp',
    avatarUrl: '/assets/generals/zhugeliang.webp',
    artSource: 'ai-painted',
    themeGradient: 'from-[#142a3b] via-[#2b5769] to-[#0d1c26]',
    accentColor: '#8ae0cf',
    lore: '羽扇纶巾、夜观天象的卧龙先生，空城一曲退敌于无形。',
  },
  zhaoyun: {
    id: 'zhaoyun',
    name: '赵云',
    title: '少年将军',
    kingdom: 'shu',
    portraitUrl: '/assets/generals/zhaoyun.webp',
    avatarUrl: '/assets/generals/zhaoyun.webp',
    artSource: 'ai-painted',
    themeGradient: 'from-[#1f3b5c] via-[#4a7ba8] to-[#14253b]',
    accentColor: '#b8e0ff',
    lore: '长坂坡七进七出的常山赵子龙，一身是胆，攻守兼备。',
  },
  sunquan: {
    id: 'sunquan',
    name: '孙权',
    title: '年轻的贤君',
    kingdom: 'wu',
    portraitUrl: '/assets/generals/sunquan.webp',
    avatarUrl: '/assets/generals/sunquan.webp',
    artSource: 'ai-painted',
    themeGradient: 'from-[#12382e] via-[#226b54] to-[#0a211b]',
    accentColor: '#67dba5',
    lore: '坐断东南战未休的江东之主，以制衡之术调度全场手牌。',
  },
  zhouyu: {
    id: 'zhouyu',
    name: '周瑜',
    title: '大都督',
    kingdom: 'wu',
    portraitUrl: '/assets/generals/zhouyu.webp',
    avatarUrl: '/assets/generals/zhouyu.webp',
    artSource: 'ai-painted',
    themeGradient: 'from-[#47181c] via-[#9c3227] to-[#260e10]',
    accentColor: '#ff9b5e',
    lore: '雄姿英发、火烧赤壁的江东大都督，英姿焕发反间破敌。',
  },
  ganning: {
    id: 'ganning',
    name: '甘宁',
    title: '锦帆游侠',
    kingdom: 'wu',
    portraitUrl: '/assets/generals/ganning.webp',
    avatarUrl: '/assets/generals/ganning.webp',
    artSource: 'ai-painted',
    themeGradient: 'from-[#112f3d] via-[#225f73] to-[#0a1d26]',
    accentColor: '#76d5eb',
    lore: '百骑劫魏营的锦帆贼出身大将，奇袭破阵令敌防线崩塌。',
  },
  lvbu: {
    id: 'lvbu',
    name: '吕布',
    title: '武的化身',
    kingdom: 'qun',
    portraitUrl: '/assets/generals/lvbu.webp',
    avatarUrl: '/assets/generals/lvbu.webp',
    artSource: 'ai-painted',
    themeGradient: 'from-[#3b1016] via-[#8c1f24] to-[#1f080b]',
    accentColor: '#ff7052',
    lore: '人中吕布、马中赤兔，方天画戟所指天下无双。',
  },
  huatuo: {
    id: 'huatuo',
    name: '华佗',
    title: '神医',
    kingdom: 'qun',
    portraitUrl: '/assets/generals/huatuo.webp',
    avatarUrl: '/assets/generals/huatuo.webp',
    artSource: 'ai-painted',
    themeGradient: 'from-[#1b3b2d] via-[#3c7858] to-[#10241b]',
    accentColor: '#98ebac',
    lore: '悬壶济世的东汉神医，青囊急救妙手回春。',
  },
  diaochan: {
    id: 'diaochan',
    name: '貂蝉',
    title: '绝世的舞姬',
    kingdom: 'qun',
    portraitUrl: '/assets/generals/diaochan.webp',
    avatarUrl: '/assets/generals/diaochan.webp',
    artSource: 'ai-painted',
    themeGradient: 'from-[#4a1a32] via-[#9c365c] to-[#260d1a]',
    accentColor: '#ff9eb8',
    lore: '闭月羞花的倾世红颜，巧施离间令群雄反目。',
  },
};

export function getGeneralArt(generalId?: string | null): GeneralArtMetadata {
  if (generalId && GENERAL_ART_REGISTRY[generalId]) {
    return GENERAL_ART_REGISTRY[generalId];
  }
  return GENERAL_ART_REGISTRY.zhaoyun;
}

export function getCardArtUrl(card: CardInstance): string {
  if (INLINE_CARD_ART[card.key]) {
    return INLINE_CARD_ART[card.key];
  }
  if (card.equipSlot && INLINE_CARD_ART[card.equipSlot]) {
    return INLINE_CARD_ART[card.equipSlot];
  }
  return INLINE_CARD_ART.wuzhong;
}
