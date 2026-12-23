export type Identity = 'lord' | 'loyalist' | 'rebel' | 'renegade';
export type Kingdom = 'wei' | 'shu' | 'wu' | 'qun';
export type CardSuit = 'spade' | 'heart' | 'club' | 'diamond';
export type CardCategory = 'basic' | 'trick' | 'equip';
export type EquipSlot = 'weapon' | 'armor' | 'plusHorse' | 'minusHorse';

export type RoomStatus = 'waiting' | 'playing' | 'finished';

export interface AvatarPreset {
  id: string;
  label: string;
  title: string;
  kingdom: Kingdom;
  monogram: string;
}

export const AVATAR_PRESETS: AvatarPreset[] = [
  { id: 'wei-cao', label: '魏武', title: '枭雄', kingdom: 'wei', monogram: '曹' },
  { id: 'shu-liu', label: '汉昭', title: '仁德', kingdom: 'shu', monogram: '刘' },
  { id: 'shu-guan', label: '武圣', title: '青龙', kingdom: 'shu', monogram: '关' },
  { id: 'shu-zhuge', label: '卧龙', title: '观星', kingdom: 'shu', monogram: '诸' },
  { id: 'wu-sun', label: '江东', title: '制衡', kingdom: 'wu', monogram: '孙' },
  { id: 'wu-zhou', label: '美周郎', title: '英姿', kingdom: 'wu', monogram: '周' },
  { id: 'qun-lv', label: '飞将', title: '无双', kingdom: 'qun', monogram: '吕' },
  { id: 'qun-diao', label: '闭月', title: '离间', kingdom: 'qun', monogram: '貂' },
];

export const MAX_PLAYERS = 5;

export interface PlayerIdentityCredential {
  playerId: string;
  sessionToken: string;
  nickname: string;
  avatarId: string;
}

export interface RoomSeat {
  seatIndex: number; // 0..4
  playerId: string;
  nickname: string;
  avatarId: string;
  isHost: boolean;
  isAI: boolean;
  aiDifficulty?: 'normal' | 'smart';
  isReady: boolean;
  isOnline: boolean;
  joinedAt: number;
  lastSeenAt: number;
}

export interface ChatMessage {
  id: string;
  roomCode: string;
  playerId: string;
  nickname: string;
  avatarId: string;
  content: string;
  isSystem?: boolean;
  timestamp: number;
}

export interface PublicRoomState {
  code: string;
  name: string;
  hostId: string;
  hasPassword: boolean;
  isPrivate: boolean;
  status: RoomStatus;
  maxPlayers: number;
  seats: (RoomSeat | null)[];
  playerCount: number;
  humanCount: number;
  aiCount: number;
  createdAt: number;
  updatedAt: number;
  chatMessages: ChatMessage[];
}

export interface RoomSummary {
  code: string;
  name: string;
  hostNickname: string;
  hasPassword: boolean;
  status: RoomStatus;
  playerCount: number;
  maxPlayers: number;
  createdAt: number;
}

// ==========================================
// Stage 2+ Game Engine Contracts (Shared)
// ==========================================

export interface CardInstance {
  id: string;
  key: string;
  name: string;
  suit: CardSuit;
  rank: number; // 1..13 (A..K)
  category: CardCategory;
  equipSlot?: EquipSlot;
  attackRange?: number;
  description: string;
}

export interface GeneralDefinition {
  id: string;
  name: string;
  title: string;
  kingdom: Kingdom;
  maxHp: number;
  gender: 'male' | 'female';
  skills: {
    id: string;
    name: string;
    type: 'active' | 'passive' | 'trigger' | 'lord';
    description: string;
  }[];
}

export type TurnPhase =
  | 'prepare'
  | 'judge'
  | 'draw'
  | 'play'
  | 'discard'
  | 'end';

export interface PendingPrompt {
  id: string;
  type:
    | 'select_general'
    | 'respond_slash'
    | 'respond_dodge'
    | 'respond_peach'
    | 'respond_duel'
    | 'respond_nullification'
    | 'respond_nanman'
    | 'respond_wanjian'
    | 'discard_cards'
    | 'guohe_choose'
    | 'shunshou_choose'
    | 'wugu_choose'
    | 'guanxing_order'
    | 'fankui_choose'
    | 'yiji_distribute'
    | 'rende_give';
  targetPlayerId: string;
  sourcePlayerId?: string;
  promptText: string;
  minCards?: number;
  maxCards?: number;
  requiredCardKeys?: string[];
  candidateCards?: CardInstance[];
  candidateGeneralIds?: string[];
  deadlineAt: number;
  metadata?: Record<string, unknown>;
}

export interface ClientPlayerView {
  seatIndex: number;
  playerId: string;
  nickname: string;
  avatarId: string;
  isAI: boolean;
  isOnline: boolean;
  general?: GeneralDefinition;
  identity?: Identity; // Only visible to self, lord (always public), or dead players
  hp: number;
  maxHp: number;
  alive: boolean;
  handCount: number;
  hand?: CardInstance[]; // ONLY populated for the receiving player!
  equips: {
    weapon: CardInstance | null;
    armor: CardInstance | null;
    plusHorse: CardInstance | null;
    minusHorse: CardInstance | null;
  };
  judgeZone: CardInstance[];
  slashUsedThisTurn: number;
  skillUsedThisTurn: Record<string, number>;
  chained?: boolean;
}

export interface GameLogEntry {
  id: string;
  timestamp: number;
  text: string;
  type: 'info' | 'action' | 'damage' | 'heal' | 'skill' | 'death' | 'system';
  actorId?: string;
  targetId?: string;
  card?: CardInstance;
}

export interface ClientGameView {
  roomCode: string;
  gameId: string;
  stage: 'general_select' | 'playing' | 'finished';
  round: number;
  currentTurnSeat: number;
  phase: TurnPhase;
  deckCount: number;
  discardTop: CardInstance[];
  players: ClientPlayerView[];
  myPlayerId: string;
  mySeatIndex: number;
  myIdentity: Identity;
  pendingPrompt: PendingPrompt | null;
  generalOptions?: GeneralDefinition[];
  logs: GameLogEntry[];
  winner?: {
    faction: 'lord_loyalist' | 'rebel' | 'renegade';
    title: string;
    description: string;
    winnerPlayerIds: string[];
  };
  updatedAt: number;
}

// ==========================================
// Socket.IO Event Payloads & Ack Contracts
// ==========================================

export interface ApiAck<T = undefined> {
  ok: boolean;
  error?: string;
  code?: string;
  data?: T;
}

export interface RegisterPayload {
  playerId?: string;
  sessionToken?: string;
  nickname: string;
  avatarId: string;
}

export interface CreateRoomPayload {
  name?: string;
  password?: string;
  isPrivate?: boolean;
}

export interface JoinRoomPayload {
  roomCode: string;
  password?: string;
}

export interface GameActionPayload {
  actionId: string;
  roomCode: string;
  type:
    | 'select_general'
    | 'play_card'
    | 'use_skill'
    | 'end_play_phase'
    | 'discard_cards'
    | 'respond_prompt'
    | 'pass_prompt';
  cardIds?: string[];
  targetIds?: string[];
  skillId?: string;
  generalId?: string;
  promptId?: string;
  choice?: Record<string, unknown>;
}
