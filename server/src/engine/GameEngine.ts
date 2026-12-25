import crypto from 'node:crypto';
import {
  CardInstance,
  ClientGameView,
  ClientPlayerView,
  GameActionPayload,
  GameLogEntry,
  GeneralDefinition,
  Identity,
  PendingPrompt,
  RoomSeat,
  TurnPhase,
} from '../../../shared/src/types.js';
import {
  createStandardDeck,
  formatCardLabel,
  isBlackSuit,
  isRedSuit,
  shuffleArray,
} from './cards.js';
import { GENERALS, getGeneralById, LORD_PREFERRED_IDS } from './generals.js';

export interface InternalPlayer {
  seatIndex: number;
  playerId: string;
  nickname: string;
  avatarId: string;
  isAI: boolean;
  isOnline: boolean;
  identity: Identity;
  generalId: string | null;
  generalCandidates: string[];
  hp: number;
  maxHp: number;
  alive: boolean;
  hand: CardInstance[];
  equips: {
    weapon: CardInstance | null;
    armor: CardInstance | null;
    plusHorse: CardInstance | null;
    minusHorse: CardInstance | null;
  };
  judgeZone: CardInstance[];
  slashUsedThisTurn: number;
  skillUsedThisTurn: Record<string, number>;
  rendeGivenThisTurn: number;
}

type ResolutionTask =
  | {
      kind: 'slash_resolve';
      sourceId: string;
      targetId: string;
      card: CardInstance;
      dodgesNeeded: number;
      ignoreArmor: boolean;
    }
  | {
      kind: 'duel_resolve';
      playerA: string;
      playerB: string;
      responderId: string;
      card: CardInstance;
      slashesNeeded: number;
    }
  | {
      kind: 'aoe_nanman';
      sourceId: string;
      queue: string[];
      card: CardInstance;
    }
  | {
      kind: 'aoe_wanjian';
      sourceId: string;
      queue: string[];
      card: CardInstance;
    }
  | {
      kind: 'aoe_taoyuan';
      sourceId: string;
      queue: string[];
      card: CardInstance;
    }
  | {
      kind: 'aoe_wugu';
      sourceId: string;
      queue: string[];
      pool: CardInstance[];
      card: CardInstance;
    }
  | {
      kind: 'single_trick';
      trickKey: 'wuzhong' | 'guohe' | 'shunshou';
      sourceId: string;
      targetId: string;
      card: CardInstance;
    }
  | {
      kind: 'dying_rescue';
      dyingId: string;
      sourceId: string | null;
      damageCard: CardInstance | null;
      askQueue: string[];
    }
  | {
      kind: 'after_damage_skills';
      targetId: string;
      sourceId: string | null;
      amount: number;
      damageCard: CardInstance | null;
    }
  | {
      kind: 'judge_next';
      playerId: string;
      skipPlay: boolean;
    }
  | {
      kind: 'choose_target_card';
      mode: 'guohe' | 'shunshou' | 'fankui';
      sourceId: string;
      targetId: string;
      includeJudge: boolean;
    }
  | {
      kind: 'guanxing_pending';
      playerId: string;
      cards: CardInstance[];
    };

export interface InternalGameState {
  roomCode: string;
  gameId: string;
  stage: 'general_select' | 'playing' | 'finished';
  round: number;
  currentTurnSeat: number;
  phase: TurnPhase;
  skipPlayThisTurn: boolean;
  deck: CardInstance[];
  discardPile: CardInstance[];
  players: InternalPlayer[];
  pendingPrompt: PendingPrompt | null;
  taskStack: ResolutionTask[];
  logs: GameLogEntry[];
  winner?: {
    faction: 'lord_loyalist' | 'rebel' | 'renegade';
    title: string;
    description: string;
    winnerPlayerIds: string[];
  };
  updatedAt: number;
}

const IDENTITY_POOL_5: Identity[] = [
  'lord',
  'loyalist',
  'rebel',
  'rebel',
  'renegade',
];

const IDENTITY_LABELS: Record<Identity, string> = {
  lord: '主公',
  loyalist: '忠臣',
  rebel: '反贼',
  renegade: '内奸',
};

const PROMPT_TIMEOUT_MS = 28_000;

export class GameEngine {
  public state: InternalGameState;

  constructor(state: InternalGameState) {
    this.state = state;
  }

  static createFromSeats(roomCode: string, seats: RoomSeat[]): GameEngine {
    if (seats.length !== 5) {
      throw new Error('经典五人身份场必须正好 5 名玩家');
    }

    const sortedSeats = [...seats].sort((a, b) => a.seatIndex - b.seatIndex);
    const identities = shuffleArray(IDENTITY_POOL_5);
    const lordSeatIdx = identities.indexOf('lord');

    // Deal unique general candidates: 5 for lord (including lord-preferred), 3 each for others
    const allGeneralIds = shuffleArray(GENERALS.map((g) => g.id));
    const lordPool = new Set<string>(LORD_PREFERRED_IDS);
    for (const gid of allGeneralIds) {
      if (lordPool.size >= 5) break;
      lordPool.add(gid);
    }
    const lordCandidates = Array.from(lordPool);
    const remainingGenerals = allGeneralIds.filter((id) => !lordPool.has(id));

    let remCursor = 0;
    const players: InternalPlayer[] = sortedSeats.map((seat, idx) => {
      const identity = identities[idx];
      let candidates: string[];
      if (identity === 'lord') {
        candidates = lordCandidates;
      } else {
        candidates = remainingGenerals.slice(remCursor, remCursor + 3);
        remCursor += 3;
      }
      return {
        seatIndex: idx,
        playerId: seat.playerId,
        nickname: seat.nickname,
        avatarId: seat.avatarId,
        isAI: seat.isAI,
        isOnline: seat.isOnline,
        identity,
        generalId: null,
        generalCandidates: candidates,
        hp: 4,
        maxHp: 4,
        alive: true,
        hand: [],
        equips: {
          weapon: null,
          armor: null,
          plusHorse: null,
          minusHorse: null,
        },
        judgeZone: [],
        slashUsedThisTurn: 0,
        skillUsedThisTurn: {},
        rendeGivenThisTurn: 0,
      };
    });

    const state: InternalGameState = {
      roomCode,
      gameId: `g_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
      stage: 'general_select',
      round: 1,
      currentTurnSeat: lordSeatIdx,
      phase: 'prepare',
      skipPlayThisTurn: false,
      deck: createStandardDeck(),
      discardPile: [],
      players,
      pendingPrompt: null,
      taskStack: [],
      logs: [],
      updatedAt: Date.now(),
    };

    const engine = new GameEngine(state);
    const lord = players[lordSeatIdx];
    engine.addLog(
      `五人身份场开启！${lord.seatIndex + 1}号位「${lord.nickname}」成为主公，请主公优先选将。`,
      'system',
    );
    engine.setupNextGeneralSelection();
    return engine;
  }

  static restore(snapshot: InternalGameState): GameEngine {
    return new GameEngine(snapshot);
  }

  // ==========================================
  // Public Query Helpers (Used by UI, Server, AI)
  // ==========================================

  getPlayer(playerId: string): InternalPlayer {
    const p = this.state.players.find((x) => x.playerId === playerId);
    if (!p) throw new Error('目标玩家不存在');
    return p;
  }

  getPlayerOrNull(playerId: string): InternalPlayer | null {
    return this.state.players.find((x) => x.playerId === playerId) ?? null;
  }

  getAlivePlayers(): InternalPlayer[] {
    return this.state.players.filter((p) => p.alive);
  }

  getTurnOrderFrom(startPlayerId: string, includeStart = true): InternalPlayer[] {
    const startIdx = this.state.players.findIndex((p) => p.playerId === startPlayerId);
    if (startIdx === -1) return [];
    const ordered: InternalPlayer[] = [];
    for (let offset = 0; offset < this.state.players.length; offset++) {
      if (offset === 0 && !includeStart) continue;
      const p = this.state.players[(startIdx + offset) % this.state.players.length];
      if (p.alive) ordered.push(p);
    }
    return ordered;
  }

  hasSkill(player: InternalPlayer, skillId: string): boolean {
    if (!player.generalId) return false;
    const g = getGeneralById(player.generalId);
    return Boolean(g?.skills.some((s) => s.id === skillId));
  }

  getDistance(fromId: string, toId: string): number {
    if (fromId === toId) return 0;
    const alive = this.getAlivePlayers();
    const aIdx = alive.findIndex((p) => p.playerId === fromId);
    const bIdx = alive.findIndex((p) => p.playerId === toId);
    if (aIdx === -1 || bIdx === -1) return 99;
    const rawDiff = Math.abs(aIdx - bIdx);
    const seatDist = Math.min(rawDiff, alive.length - rawDiff);
    const from = alive[aIdx];
    const to = alive[bIdx];
    let dist = seatDist;
    if (to.equips.plusHorse) dist += 1;
    if (from.equips.minusHorse) dist -= 1;
    return Math.max(1, dist);
  }

  getAttackRange(player: InternalPlayer): number {
    return player.equips.weapon?.attackRange ?? 1;
  }

  canUseSlashOn(attacker: InternalPlayer, target: InternalPlayer): boolean {
    if (!target.alive || attacker.playerId === target.playerId) return false;
    if (this.hasSkill(target, 'kongcheng') && target.hand.length === 0) {
      return false;
    }
    const dist = this.getDistance(attacker.playerId, target.playerId);
    return dist <= this.getAttackRange(attacker);
  }

  canCardActAsSlash(player: InternalPlayer, card: CardInstance): boolean {
    if (card.key === 'slash') return true;
    if (this.hasSkill(player, 'wusheng') && isRedSuit(card.suit)) return true;
    if (this.hasSkill(player, 'longdan') && card.key === 'dodge') return true;
    return false;
  }

  canCardActAsDodge(player: InternalPlayer, card: CardInstance): boolean {
    if (card.key === 'dodge') return true;
    if (this.hasSkill(player, 'qingguo') && isBlackSuit(card.suit)) return true;
    if (this.hasSkill(player, 'longdan') && card.key === 'slash') return true;
    return false;
  }

  canCardActAsPeach(player: InternalPlayer, card: CardInstance, isOutOfTurn: boolean): boolean {
    if (card.key === 'peach') return true;
    if (isOutOfTurn && this.hasSkill(player, 'jijiu') && isRedSuit(card.suit)) {
      return true;
    }
    return false;
  }

  hasUnlimitedSlash(player: InternalPlayer): boolean {
    return (
      this.hasSkill(player, 'paoxiao') ||
      player.equips.weapon?.key === 'zhuge'
    );
  }

  syncOnlineStatus(seats: RoomSeat[]): void {
    for (const s of seats) {
      const p = this.getPlayerOrNull(s.playerId);
      if (p) {
        p.isOnline = s.isOnline;
        p.nickname = s.nickname;
        p.avatarId = s.avatarId;
      }
    }
  }

  /**
   * Builds a strictly filtered view for one player:
   * - Never leaks other players' hidden hand cards.
   * - Never leaks living non-lord identities of other players.
   */
  getClientView(viewerPlayerId: string): ClientGameView {
    const viewer = this.state.players.find((p) => p.playerId === viewerPlayerId);
    const mySeatIndex = viewer ? viewer.seatIndex : -1;
    const myIdentity: Identity = viewer ? viewer.identity : 'rebel';

    const players: ClientPlayerView[] = this.state.players.map((p) => {
      const isSelf = p.playerId === viewerPlayerId;
      const revealIdentity =
        isSelf ||
        p.identity === 'lord' ||
        !p.alive ||
        this.state.stage === 'finished';

      return {
        seatIndex: p.seatIndex,
        playerId: p.playerId,
        nickname: p.nickname,
        avatarId: p.avatarId,
        isAI: p.isAI,
        isOnline: p.isOnline,
        general: p.generalId ? getGeneralById(p.generalId) : undefined,
        identity: revealIdentity ? p.identity : undefined,
        hp: p.hp,
        maxHp: p.maxHp,
        alive: p.alive,
        handCount: p.hand.length,
        hand: isSelf ? p.hand.map((c) => ({ ...c })) : undefined,
        equips: {
          weapon: p.equips.weapon ? { ...p.equips.weapon } : null,
          armor: p.equips.armor ? { ...p.equips.armor } : null,
          plusHorse: p.equips.plusHorse ? { ...p.equips.plusHorse } : null,
          minusHorse: p.equips.minusHorse ? { ...p.equips.minusHorse } : null,
        },
        judgeZone: p.judgeZone.map((c) => ({ ...c })),
        slashUsedThisTurn: p.slashUsedThisTurn,
        skillUsedThisTurn: { ...p.skillUsedThisTurn },
      };
    });

    // Only expose full generalOptions when viewer is selecting general
    let generalOptions: GeneralDefinition[] | undefined;
    if (
      this.state.stage === 'general_select' &&
      viewer &&
      !viewer.generalId &&
      this.state.pendingPrompt?.targetPlayerId === viewerPlayerId
    ) {
      generalOptions = viewer.generalCandidates
        .map((id) => getGeneralById(id))
        .filter((g): g is GeneralDefinition => Boolean(g));
    }

    const filteredPrompt = this.state.pendingPrompt
      ? {
          ...this.state.pendingPrompt,
          candidateCards:
            this.state.pendingPrompt.type === 'guanxing_order' &&
            this.state.pendingPrompt.targetPlayerId !== viewerPlayerId
              ? undefined
              : this.state.pendingPrompt.candidateCards,
        }
      : null;

    return {
      roomCode: this.state.roomCode,
      gameId: this.state.gameId,
      stage: this.state.stage,
      round: this.state.round,
      currentTurnSeat: this.state.currentTurnSeat,
      phase: this.state.phase,
      deckCount: this.state.deck.length,
      discardTop: this.state.discardPile.slice(-4),
      players,
      myPlayerId: viewerPlayerId,
      mySeatIndex,
      myIdentity,
      pendingPrompt: filteredPrompt,
      generalOptions,
      logs: this.state.logs.slice(-30),
      winner: this.state.winner ? { ...this.state.winner } : undefined,
      updatedAt: this.state.updatedAt,
    };
  }

  // ==========================================
  // General Selection Phase
  // ==========================================

  private setupNextGeneralSelection(): void {
    const lord = this.state.players.find((p) => p.identity === 'lord')!;
    if (!lord.generalId) {
      this.state.pendingPrompt = {
        id: this.nextPromptId(),
        type: 'select_general',
        targetPlayerId: lord.playerId,
        promptText: '你是主公（额外 +1 体力上限），请选择你的出战武将',
        candidateGeneralIds: lord.generalCandidates,
        deadlineAt: Date.now() + PROMPT_TIMEOUT_MS,
      };
      this.state.updatedAt = Date.now();
      return;
    }

    const nextUnpicked = this.state.players.find((p) => !p.generalId);
    if (nextUnpicked) {
      this.state.pendingPrompt = {
        id: this.nextPromptId(),
        type: 'select_general',
        targetPlayerId: nextUnpicked.playerId,
        promptText: `你的身份是【${IDENTITY_LABELS[nextUnpicked.identity]}】，请选择出战武将`,
        candidateGeneralIds: nextUnpicked.generalCandidates,
        deadlineAt: Date.now() + PROMPT_TIMEOUT_MS,
      };
      this.state.updatedAt = Date.now();
      return;
    }

    // All 5 players picked generals -> Deal 4 starting cards each & start Lord's turn!
    this.state.pendingPrompt = null;
    this.state.stage = 'playing';
    for (const p of this.state.players) {
      this.drawCards(p, 4, false);
    }
    this.addLog('全员选将完毕！每人分发 4 张初始手牌，主公率先行动。', 'system');
    this.state.currentTurnSeat = lord.seatIndex;
    this.startTurn(lord.seatIndex);
  }

  // ==========================================
  // Action Entrypoint (Strictly Validated)
  // ==========================================

  handleAction(playerId: string, payload: GameActionPayload): void {
    if (this.state.stage === 'finished') {
      throw new Error('本局游戏已结束');
    }

    const actor = this.getPlayer(playerId);

    // 1. General Selection
    if (this.state.stage === 'general_select') {
      if (payload.type !== 'select_general') {
        throw new Error('当前处于选将阶段');
      }
      const prompt = this.state.pendingPrompt;
      if (!prompt || prompt.targetPlayerId !== playerId) {
        throw new Error('请等待其他玩家选将');
      }
      const gid = payload.generalId;
      if (!gid || !actor.generalCandidates.includes(gid)) {
        throw new Error('所选武将不在候选列表中');
      }
      const gen = getGeneralById(gid);
      if (!gen) throw new Error('无效的武将');

      actor.generalId = gen.id;
      const bonusHp = actor.identity === 'lord' ? 1 : 0;
      actor.maxHp = gen.maxHp + bonusHp;
      actor.hp = actor.maxHp;

      this.addLog(
        `${actor.seatIndex + 1}号位「${actor.nickname}」选择了【${gen.name}】(${actor.maxHp}血)`,
        'info',
        actor.playerId,
      );
      this.setupNextGeneralSelection();
      return;
    }

    // 2. Pending Response Prompt (takes absolute priority over turn play)
    if (this.state.pendingPrompt) {
      const prompt = this.state.pendingPrompt;
      if (prompt.targetPlayerId !== playerId) {
        throw new Error('当前正在等待其他玩家响应');
      }
      if (payload.promptId && payload.promptId !== prompt.id) {
        throw new Error('该响应窗口已过期');
      }
      this.resolvePromptResponse(actor, prompt, payload);
      this.state.updatedAt = Date.now();
      return;
    }

    // 3. Active Turn Actions
    const currentTurnPlayer = this.state.players[this.state.currentTurnSeat];
    if (currentTurnPlayer.playerId !== playerId) {
      throw new Error('当前不是你的回合');
    }

    if (this.state.phase === 'discard') {
      if (payload.type !== 'discard_cards') {
        throw new Error('当前为弃牌阶段，请先弃置多余手牌');
      }
      this.handleDiscardPhaseAction(actor, payload.cardIds || []);
      this.state.updatedAt = Date.now();
      return;
    }

    if (this.state.phase !== 'play') {
      throw new Error('当前阶段无法执行此操作');
    }

    if (payload.type === 'end_play_phase') {
      this.enterDiscardPhase(actor);
      this.state.updatedAt = Date.now();
      return;
    }

    if (payload.type === 'use_skill') {
      this.handleActiveSkill(actor, payload);
      this.processTaskStack();
      this.state.updatedAt = Date.now();
      return;
    }

    if (payload.type === 'play_card') {
      this.handlePlayCard(actor, payload);
      this.processTaskStack();
      this.state.updatedAt = Date.now();
      return;
    }

    throw new Error('不支持的游戏操作');
  }

  // ==========================================
  // Turn Lifecycle
  // ==========================================

  private startTurn(seatIndex: number): void {
    if (this.checkVictory()) return;
    const player = this.state.players[seatIndex];
    if (!player || !player.alive) {
      this.advanceToNextTurn();
      return;
    }

    this.state.currentTurnSeat = seatIndex;
    this.state.phase = 'prepare';
    this.state.skipPlayThisTurn = false;
    player.slashUsedThisTurn = 0;
    player.skillUsedThisTurn = {};
    player.rendeGivenThisTurn = 0;

    this.addLog(
      `—— 第 ${this.state.round} 轮 · ${player.seatIndex + 1}号位【${this.labelPlayer(player)}】回合 ——`,
      'system',
      player.playerId,
    );

    // Prepare phase skills: 甄姬【洛神】 & 诸葛亮【观星】
    if (this.hasSkill(player, 'luoshen')) {
      let gained = 0;
      while (gained < 6) {
        const judged = this.drawSingleCard();
        if (!judged) break;
        if (isBlackSuit(judged.suit)) {
          player.hand.push(judged);
          gained += 1;
          this.addLog(
            `【${this.labelPlayer(player)}】发动「洛神」判定 ${formatCardLabel(judged)} 为黑色，收入手牌！`,
            'skill',
            player.playerId,
            undefined,
            judged,
          );
        } else {
          this.discardCards([judged]);
          this.addLog(
            `【${this.labelPlayer(player)}】「洛神」判定 ${formatCardLabel(judged)} 为红色，结束判定。`,
            'skill',
            player.playerId,
          );
          break;
        }
      }
    }

    let humanGuanxingCards: CardInstance[] | null = null;
    if (this.hasSkill(player, 'guanxing')) {
      const peekCount = Math.min(this.getAlivePlayers().length, 5);
      if (this.state.deck.length < peekCount) this.reshuffleDiscardIntoDeck();
      const topCards = this.state.deck.splice(0, peekCount);
      if (player.isAI) {
        // AI smartly places high-value cards on top & weak cards on bottom
        const score = (c: CardInstance) => {
          if (c.key === 'peach' || c.key === 'wuzhong') return 10;
          if (c.key === 'nanman' || c.key === 'wanjian' || c.key === 'shunshou') return 8;
          if (c.key === 'dodge' || c.key === 'slash' || c.key === 'wuxie') return 6;
          return 4;
        };
        topCards.sort((a, b) => score(b) - score(a));
        const keepTop = topCards.slice(0, Math.min(2, topCards.length));
        const sendBottom = topCards.slice(keepTop.length);
        this.state.deck.unshift(...keepTop);
        this.state.deck.push(...sendBottom);
        this.addLog(
          `【${this.labelPlayer(player)}】发动「观星」，将 ${keepTop.length} 张牌置于牌堆顶、${sendBottom.length} 张牌置于牌堆底。`,
          'skill',
          player.playerId,
        );
      } else if (topCards.length > 0) {
        humanGuanxingCards = topCards;
      }
    }

    // Queue Judge Phase (runs right after Guanxing if human Zhuge Liang is choosing)
    this.state.phase = humanGuanxingCards ? 'prepare' : 'judge';
    this.state.taskStack.push({
      kind: 'judge_next',
      playerId: player.playerId,
      skipPlay: false,
    });
    if (humanGuanxingCards) {
      this.state.taskStack.push({
        kind: 'guanxing_pending',
        playerId: player.playerId,
        cards: humanGuanxingCards,
      });
    }
    this.processTaskStack();
  }

  private enterDrawAndPlay(player: InternalPlayer, skipPlay: boolean): void {
    if (!player.alive || this.checkVictory()) return;

    // Draw Phase
    this.state.phase = 'draw';
    const drawCount = this.hasSkill(player, 'yingzi') ? 3 : 2;
    this.drawCards(player, drawCount, true);
    if (this.hasSkill(player, 'yingzi')) {
      this.addLog(
        `【${this.labelPlayer(player)}】发动「英姿」，额外多摸 1 张牌（共摸 3 张）。`,
        'skill',
        player.playerId,
      );
    }

    if (skipPlay) {
      this.addLog(
        `【${this.labelPlayer(player)}】受「乐不思蜀」影响，跳过出牌阶段！`,
        'info',
        player.playerId,
      );
      this.enterDiscardPhase(player);
      return;
    }

    this.state.phase = 'play';
    this.state.updatedAt = Date.now();
  }

  private enterDiscardPhase(player: InternalPlayer): void {
    if (!player.alive || this.checkVictory()) return;
    this.state.phase = 'discard';
    const excess = player.hand.length - Math.max(0, player.hp);
    if (excess <= 0) {
      this.finishTurn(player);
      return;
    }
    this.state.pendingPrompt = {
      id: this.nextPromptId(),
      type: 'discard_cards',
      targetPlayerId: player.playerId,
      promptText: `弃牌阶段：手牌超出体力上限，请弃置 ${excess} 张手牌`,
      minCards: excess,
      maxCards: excess,
      deadlineAt: Date.now() + PROMPT_TIMEOUT_MS,
    };
  }

  private handleDiscardPhaseAction(player: InternalPlayer, cardIds: string[]): void {
    const excess = player.hand.length - Math.max(0, player.hp);
    if (excess <= 0) {
      this.state.pendingPrompt = null;
      this.finishTurn(player);
      return;
    }
    const uniqueIds = Array.from(new Set(cardIds));
    if (uniqueIds.length !== excess) {
      throw new Error(`需要正好弃置 ${excess} 张手牌`);
    }
    const discarded = this.removeHandCards(player, uniqueIds);
    this.discardCards(discarded);
    this.addLog(
      `【${this.labelPlayer(player)}】弃置了 ${discarded.map(formatCardLabel).join('、')}`,
      'info',
      player.playerId,
    );
    this.state.pendingPrompt = null;
    this.finishTurn(player);
  }

  private finishTurn(player: InternalPlayer): void {
    if (this.checkVictory()) return;
    this.state.phase = 'end';
    if (player.alive && this.hasSkill(player, 'biyue')) {
      this.drawCards(player, 1, false);
      this.addLog(
        `【${this.labelPlayer(player)}】发动「闭月」，回合结束摸 1 张牌。`,
        'skill',
        player.playerId,
      );
    }
    this.advanceToNextTurn();
  }

  private advanceToNextTurn(): void {
    if (this.checkVictory()) return;
    const n = this.state.players.length;
    const lordSeat = this.state.players.find((p) => p.identity === 'lord')?.seatIndex ?? 0;
    for (let step = 1; step <= n; step++) {
      const nextSeat = (this.state.currentTurnSeat + step) % n;
      if (nextSeat === lordSeat) {
        this.state.round += 1;
      }
      if (this.state.players[nextSeat].alive) {
        this.startTurn(nextSeat);
        return;
      }
    }
  }

  // ==========================================
  // Playing Cards & Active Skills
  // ==========================================

  private handlePlayCard(actor: InternalPlayer, payload: GameActionPayload): void {
    const cardIds = payload.cardIds || [];
    if (cardIds.length !== 1) {
      throw new Error('请选择一张手牌打出');
    }
    const card = actor.hand.find((c) => c.id === cardIds[0]);
    if (!card) {
      throw new Error('手牌中不存在该卡牌');
    }

    const targetId = payload.targetIds?.[0];
    const treatAsKey =
      (payload.choice?.asCardKey as string | undefined) || card.key;

    // Validate skill conversions (武圣红牌当杀 / 龙胆闪当杀 / 奇袭黑牌当过河拆桥)
    if (treatAsKey !== card.key) {
      if (treatAsKey === 'slash') {
        if (!this.canCardActAsSlash(actor, card)) {
          throw new Error('该牌不能作为【杀】使用');
        }
      } else if (treatAsKey === 'guohe') {
        if (!(this.hasSkill(actor, 'qixi') && isBlackSuit(card.suit))) {
          throw new Error('只有甘宁可将黑色牌当【过河拆桥】使用');
        }
      } else {
        throw new Error('无效的卡牌转化');
      }
    }

    // 1. Equipment
    if (card.category === 'equip' && treatAsKey === card.key) {
      if (!card.equipSlot) throw new Error('无效的装备牌');
      this.removeHandCards(actor, [card.id]);
      const oldEquip = actor.equips[card.equipSlot];
      if (oldEquip) this.discardCards([oldEquip]);
      actor.equips[card.equipSlot] = card;
      this.addLog(
        `【${this.labelPlayer(actor)}】装备了 ${formatCardLabel(card)}`,
        'action',
        actor.playerId,
        undefined,
        card,
      );
      return;
    }

    // 2. Peach (Heal self)
    if (treatAsKey === 'peach') {
      if (actor.hp >= actor.maxHp) {
        throw new Error('你当前体力已满，无需使用【桃】');
      }
      this.removeHandCards(actor, [card.id]);
      this.discardCards([card]);
      actor.hp = Math.min(actor.maxHp, actor.hp + 1);
      this.addLog(
        `【${this.labelPlayer(actor)}】使用 ${formatCardLabel(card)}，回复 1 点体力（${actor.hp}/${actor.maxHp}）`,
        'heal',
        actor.playerId,
        actor.playerId,
        card,
      );
      return;
    }

    // 3. Slash
    if (treatAsKey === 'slash') {
      if (actor.slashUsedThisTurn >= 1 && !this.hasUnlimitedSlash(actor)) {
        throw new Error('本回合已使用过【杀】（装备诸葛连弩或张飞咆哮可无限出杀）');
      }
      if (!targetId) throw new Error('请指定【杀】的目标');
      const target = this.getPlayer(targetId);
      if (!this.canUseSlashOn(actor, target)) {
        throw new Error('目标超出攻击范围或受「空城」保护');
      }

      this.removeHandCards(actor, [card.id]);
      this.discardCards([card]);
      actor.slashUsedThisTurn += 1;

      const ignoreArmor = actor.equips.weapon?.key === 'qinggang';
      const isSkillSlash = card.key !== 'slash';
      const skillNote = isSkillSlash
        ? this.hasSkill(actor, 'wusheng')
          ? '发动「武圣」将 '
          : '发动「龙胆」将 '
        : '';

      this.addLog(
        `【${this.labelPlayer(actor)}】${skillNote}${formatCardLabel(card)} 当【杀】攻向【${this.labelPlayer(target)}】！`,
        'action',
        actor.playerId,
        target.playerId,
        card,
      );

      // 雌雄双股剑 trigger
      if (actor.equips.weapon?.key === 'cixiong') {
        const g1 = actor.generalId ? getGeneralById(actor.generalId) : null;
        const g2 = target.generalId ? getGeneralById(target.generalId) : null;
        if (g1 && g2 && g1.gender !== g2.gender) {
          this.drawCards(actor, 1, false);
          this.addLog(
            `【${this.labelPlayer(actor)}】触发「雌雄双股剑」，摸 1 张牌！`,
            'skill',
            actor.playerId,
          );
        }
      }

      // 仁王盾 blocks black slash unless 青釭剑 ignores armor
      if (
        !ignoreArmor &&
        target.equips.armor?.key === 'renwang' &&
        isBlackSuit(card.suit)
      ) {
        this.addLog(
          `【${this.labelPlayer(target)}】的「仁王盾」生效，黑色【杀】无效！`,
          'skill',
          target.playerId,
        );
        return;
      }

      const dodgesNeeded = this.hasSkill(actor, 'wushuang') ? 2 : 1;
      if (dodgesNeeded === 2) {
        this.addLog(
          `【${this.labelPlayer(actor)}】锁定技「无双」生效，目标需连续打出 2 张【闪】！`,
          'skill',
          actor.playerId,
        );
      }

      this.state.taskStack.push({
        kind: 'slash_resolve',
        sourceId: actor.playerId,
        targetId: target.playerId,
        card,
        dodgesNeeded,
        ignoreArmor,
      });
      return;
    }

    // 4. Delayed Tricks: 乐不思蜀 & 闪电
    if (treatAsKey === 'lebusishu') {
      if (!targetId) throw new Error('请指定【乐不思蜀】的目标');
      const target = this.getPlayer(targetId);
      if (!target.alive || target.playerId === actor.playerId) {
        throw new Error('不能对自己使用【乐不思蜀】');
      }
      if (target.judgeZone.some((c) => c.key === 'lebusishu')) {
        throw new Error('目标判定区已有【乐不思蜀】');
      }
      this.removeHandCards(actor, [card.id]);
      target.judgeZone.push(card);
      this.addLog(
        `【${this.labelPlayer(actor)}】对【${this.labelPlayer(target)}】使用了延时锦囊【乐不思蜀】`,
        'action',
        actor.playerId,
        target.playerId,
        card,
      );
      return;
    }

    if (treatAsKey === 'shandian') {
      if (actor.judgeZone.some((c) => c.key === 'shandian')) {
        throw new Error('你的判定区已有【闪电】');
      }
      this.removeHandCards(actor, [card.id]);
      actor.judgeZone.push(card);
      this.addLog(
        `【${this.labelPlayer(actor)}】在判定区挂起了【闪电】！`,
        'action',
        actor.playerId,
        actor.playerId,
        card,
      );
      return;
    }

    // 5. Instant Single-target Tricks
    if (treatAsKey === 'wuzhong') {
      this.removeHandCards(actor, [card.id]);
      this.discardCards([card]);
      this.addLog(
        `【${this.labelPlayer(actor)}】使用【无中生有】`,
        'action',
        actor.playerId,
        actor.playerId,
        card,
      );
      this.state.taskStack.push({
        kind: 'single_trick',
        trickKey: 'wuzhong',
        sourceId: actor.playerId,
        targetId: actor.playerId,
        card,
      });
      return;
    }

    if (treatAsKey === 'guohe') {
      if (!targetId) throw new Error('请指定【过河拆桥】的目标');
      const target = this.getPlayer(targetId);
      if (!target.alive || target.playerId === actor.playerId) {
        throw new Error('不能对自己使用【过河拆桥】');
      }
      if (this.countTotalRemovableCards(target) === 0) {
        throw new Error('目标没有任何可弃置的牌');
      }
      this.removeHandCards(actor, [card.id]);
      this.discardCards([card]);
      const prefix = card.key !== 'guohe' ? '发动「奇袭」将黑牌当【过河拆桥】' : '使用【过河拆桥】';
      this.addLog(
        `【${this.labelPlayer(actor)}】对【${this.labelPlayer(target)}】${prefix}`,
        'action',
        actor.playerId,
        target.playerId,
        card,
      );
      this.state.taskStack.push({
        kind: 'single_trick',
        trickKey: 'guohe',
        sourceId: actor.playerId,
        targetId: target.playerId,
        card,
      });
      return;
    }

    if (treatAsKey === 'shunshou') {
      if (!targetId) throw new Error('请指定【顺手牵羊】的目标');
      const target = this.getPlayer(targetId);
      if (!target.alive || target.playerId === actor.playerId) {
        throw new Error('不能对自己使用【顺手牵羊】');
      }
      if (this.getDistance(actor.playerId, target.playerId) > 1) {
        throw new Error('【顺手牵羊】只能对距离 1 以内的角色使用');
      }
      if (this.countTotalRemovableCards(target) === 0) {
        throw new Error('目标没有任何可获得的牌');
      }
      this.removeHandCards(actor, [card.id]);
      this.discardCards([card]);
      this.addLog(
        `【${this.labelPlayer(actor)}】对【${this.labelPlayer(target)}】使用【顺手牵羊】`,
        'action',
        actor.playerId,
        target.playerId,
        card,
      );
      this.state.taskStack.push({
        kind: 'single_trick',
        trickKey: 'shunshou',
        sourceId: actor.playerId,
        targetId: target.playerId,
        card,
      });
      return;
    }

    if (treatAsKey === 'juedou') {
      if (!targetId) throw new Error('请指定【决斗】的目标');
      const target = this.getPlayer(targetId);
      if (!target.alive || target.playerId === actor.playerId) {
        throw new Error('不能对自己使用【决斗】');
      }
      if (this.hasSkill(target, 'kongcheng') && target.hand.length === 0) {
        throw new Error('目标处于「空城」状态，不能成为【决斗】的目标');
      }
      this.removeHandCards(actor, [card.id]);
      this.discardCards([card]);
      this.addLog(
        `【${this.labelPlayer(actor)}】向【${this.labelPlayer(target)}】发起【决斗】！`,
        'action',
        actor.playerId,
        target.playerId,
        card,
      );
      const slashesNeeded = this.hasSkill(actor, 'wushuang') ? 2 : 1;
      this.state.taskStack.push({
        kind: 'duel_resolve',
        playerA: actor.playerId,
        playerB: target.playerId,
        responderId: target.playerId,
        card,
        slashesNeeded,
      });
      return;
    }

    // 6. AOE Tricks
    if (treatAsKey === 'nanman') {
      this.removeHandCards(actor, [card.id]);
      this.discardCards([card]);
      const queue = this.getTurnOrderFrom(actor.playerId, false).map((p) => p.playerId);
      this.addLog(
        `【${this.labelPlayer(actor)}】发动【南蛮入侵】！所有其他角色依次打出【杀】！`,
        'action',
        actor.playerId,
        undefined,
        card,
      );
      this.state.taskStack.push({
        kind: 'aoe_nanman',
        sourceId: actor.playerId,
        queue,
        card,
      });
      return;
    }

    if (treatAsKey === 'wanjian') {
      this.removeHandCards(actor, [card.id]);
      this.discardCards([card]);
      const queue = this.getTurnOrderFrom(actor.playerId, false).map((p) => p.playerId);
      this.addLog(
        `【${this.labelPlayer(actor)}】发动【万箭齐发】！所有其他角色依次打出【闪】！`,
        'action',
        actor.playerId,
        undefined,
        card,
      );
      this.state.taskStack.push({
        kind: 'aoe_wanjian',
        sourceId: actor.playerId,
        queue,
        card,
      });
      return;
    }

    if (treatAsKey === 'taoyuan') {
      this.removeHandCards(actor, [card.id]);
      this.discardCards([card]);
      const queue = this.getTurnOrderFrom(actor.playerId, true).map((p) => p.playerId);
      this.addLog(
        `【${this.labelPlayer(actor)}】发动【桃园结义】！受伤角色各回复 1 点体力！`,
        'heal',
        actor.playerId,
        undefined,
        card,
      );
      this.state.taskStack.push({
        kind: 'aoe_taoyuan',
        sourceId: actor.playerId,
        queue,
        card,
      });
      return;
    }

    if (treatAsKey === 'wugu') {
      this.removeHandCards(actor, [card.id]);
      this.discardCards([card]);
      const ordered = this.getTurnOrderFrom(actor.playerId, true);
      const pool: CardInstance[] = [];
      for (let i = 0; i < ordered.length; i++) {
        const c = this.drawSingleCard();
        if (c) pool.push(c);
      }
      this.addLog(
        `【${this.labelPlayer(actor)}】发动【五谷丰登】，亮出 ${pool.length} 张丰收牌！`,
        'action',
        actor.playerId,
        undefined,
        card,
      );
      this.state.taskStack.push({
        kind: 'aoe_wugu',
        sourceId: actor.playerId,
        queue: ordered.map((p) => p.playerId),
        pool,
        card,
      });
      return;
    }

    throw new Error(`卡牌【${card.name}】当前无法主动使用`);
  }

  private handleActiveSkill(actor: InternalPlayer, payload: GameActionPayload): void {
    const skillId = payload.skillId;
    if (!skillId || !this.hasSkill(actor, skillId)) {
      throw new Error('你没有该武将技能');
    }

    // 孙权【制衡】
    if (skillId === 'zhiheng') {
      if ((actor.skillUsedThisTurn.zhiheng ?? 0) >= 1) {
        throw new Error('「制衡」每回合限发动一次');
      }
      const ids = Array.from(new Set(payload.cardIds || []));
      if (ids.length === 0) throw new Error('请至少选择 1 张手牌进行制衡');
      const dropped = this.removeHandCards(actor, ids);
      this.discardCards(dropped);
      actor.skillUsedThisTurn.zhiheng = 1;
      this.drawCards(actor, dropped.length, false);
      this.addLog(
        `【${this.labelPlayer(actor)}】发动「制衡」，弃置 ${dropped.length} 张牌并重摸 ${dropped.length} 张牌！`,
        'skill',
        actor.playerId,
      );
      return;
    }

    // 刘备【仁德】
    if (skillId === 'rende') {
      const ids = Array.from(new Set(payload.cardIds || []));
      const targetId = payload.targetIds?.[0];
      if (ids.length === 0) throw new Error('请选择至少 1 张手牌交给队友');
      if (!targetId || targetId === actor.playerId) throw new Error('请选择一名其他角色');
      const target = this.getPlayer(targetId);
      if (!target.alive) throw new Error('目标已阵亡');
      const cards = this.removeHandCards(actor, ids);
      target.hand.push(...cards);
      const prevGiven = actor.rendeGivenThisTurn;
      actor.rendeGivenThisTurn += cards.length;
      this.addLog(
        `【${this.labelPlayer(actor)}】发动「仁德」，将 ${cards.length} 张手牌交给【${this.labelPlayer(target)}】`,
        'skill',
        actor.playerId,
        target.playerId,
      );
      if (prevGiven < 2 && actor.rendeGivenThisTurn >= 2 && actor.hp < actor.maxHp) {
        actor.hp += 1;
        this.addLog(
          `【${this.labelPlayer(actor)}】因「仁德」本回合给牌满 2 张，回复 1 点体力（${actor.hp}/${actor.maxHp}）！`,
          'heal',
          actor.playerId,
          actor.playerId,
        );
      }
      return;
    }

    // 华佗【青囊】
    if (skillId === 'qingnang') {
      if ((actor.skillUsedThisTurn.qingnang ?? 0) >= 1) {
        throw new Error('「青囊」每回合限发动一次');
      }
      const ids = Array.from(new Set(payload.cardIds || []));
      if (ids.length !== 1) throw new Error('「青囊」需要弃置 1 张手牌');
      const targetId = payload.targetIds?.[0] || actor.playerId;
      const target = this.getPlayer(targetId);
      if (!target.alive || target.hp >= target.maxHp) {
        throw new Error('目标未受伤，无需治疗');
      }
      const dropped = this.removeHandCards(actor, ids);
      this.discardCards(dropped);
      actor.skillUsedThisTurn.qingnang = 1;
      target.hp += 1;
      this.addLog(
        `【${this.labelPlayer(actor)}】发动「青囊」弃置 ${formatCardLabel(dropped[0])}，令【${this.labelPlayer(target)}】回复 1 点体力！`,
        'heal',
        actor.playerId,
        target.playerId,
      );
      return;
    }

    // 周瑜【反间】
    if (skillId === 'fanjian') {
      if ((actor.skillUsedThisTurn.fanjian ?? 0) >= 1) {
        throw new Error('「反间」每回合限发动一次');
      }
      if (actor.hand.length === 0) throw new Error('你没有手牌可发动「反间」');
      const targetId = payload.targetIds?.[0];
      if (!targetId || targetId === actor.playerId) throw new Error('请指定一名其他角色');
      const target = this.getPlayer(targetId);
      if (!target.alive) throw new Error('目标已阵亡');

      const pickedIdx = crypto.randomInt(0, actor.hand.length);
      const [given] = actor.hand.splice(pickedIdx, 1);
      target.hand.push(given);
      actor.skillUsedThisTurn.fanjian = 1;

      const guessedSuit = (['spade', 'heart', 'club', 'diamond'] as const)[
        crypto.randomInt(0, 4)
      ];
      if (guessedSuit !== given.suit) {
        this.addLog(
          `【${this.labelPlayer(actor)}】对【${this.labelPlayer(target)}】发动「反间」，对方猜错花色受到 1 点伤害！`,
          'skill',
          actor.playerId,
          target.playerId,
        );
        this.applyDamage(target, actor, 1, null);
      } else {
        this.addLog(
          `【${this.labelPlayer(actor)}】对【${this.labelPlayer(target)}】发动「反间」，对方识破花色安然无恙！`,
          'skill',
          actor.playerId,
          target.playerId,
        );
      }
      return;
    }

    // 貂蝉【离间】
    if (skillId === 'lijian') {
      if ((actor.skillUsedThisTurn.lijian ?? 0) >= 1) {
        throw new Error('「离间」每回合限发动一次');
      }
      const ids = Array.from(new Set(payload.cardIds || []));
      if (ids.length !== 1) throw new Error('「离间」需弃置 1 张手牌');
      const targetIds = payload.targetIds || [];
      if (targetIds.length !== 2 || targetIds[0] === targetIds[1]) {
        throw new Error('「离间」需选择两名不同的男性角色');
      }
      const t1 = this.getPlayer(targetIds[0]);
      const t2 = this.getPlayer(targetIds[1]);
      if (!t1.alive || !t2.alive) throw new Error('目标必须为存活角色');
      const g1 = t1.generalId ? getGeneralById(t1.generalId) : null;
      const g2 = t2.generalId ? getGeneralById(t2.generalId) : null;
      if (g1?.gender !== 'male' || g2?.gender !== 'male') {
        throw new Error('「离间」只能指定两名男性角色');
      }
      const dropped = this.removeHandCards(actor, ids);
      this.discardCards(dropped);
      actor.skillUsedThisTurn.lijian = 1;
      this.addLog(
        `【${this.labelPlayer(actor)}】发动「离间」，令【${this.labelPlayer(t1)}】与【${this.labelPlayer(t2)}】进行【决斗】！`,
        'skill',
        actor.playerId,
        t1.playerId,
      );
      const fakeDuelCard: CardInstance = {
        ...dropped[0],
        key: 'juedou',
        name: '离间·决斗',
      };
      this.state.taskStack.push({
        kind: 'duel_resolve',
        playerA: t1.playerId,
        playerB: t2.playerId,
        responderId: t2.playerId,
        card: fakeDuelCard,
        slashesNeeded: this.hasSkill(t1, 'wushuang') ? 2 : 1,
      });
      return;
    }

    throw new Error('该技能无法主动点击发动');
  }

  // ==========================================
  // Task Stack Processor (Serializable State Machine)
  // ==========================================

  private processTaskStack(): void {
    while (this.state.taskStack.length > 0 && !this.state.pendingPrompt) {
      if (this.checkVictory()) return;

      const task = this.state.taskStack[this.state.taskStack.length - 1];

      // 1. Dying Rescue
      if (task.kind === 'dying_rescue') {
        const dying = this.getPlayerOrNull(task.dyingId);
        if (!dying || !dying.alive || dying.hp > 0) {
          this.state.taskStack.pop();
          continue;
        }
        const nextAskerId = task.askQueue.shift();
        if (!nextAskerId) {
          // Nobody saved -> Player dies!
          this.state.taskStack.pop();
          const source = task.sourceId ? this.getPlayerOrNull(task.sourceId) : null;
          this.killPlayer(dying, source);
          continue;
        }
        const asker = this.getPlayerOrNull(nextAskerId);
        if (!asker || !asker.alive) continue;

        const isOutOfTurn =
          this.state.players[this.state.currentTurnSeat].playerId !== asker.playerId;
        const canSave = asker.hand.some((c) => this.canCardActAsPeach(asker, c, isOutOfTurn));
        if (!canSave) {
          // Auto-skip players who cannot possibly play a peach to keep mobile pace snappy!
          continue;
        }
        this.state.pendingPrompt = {
          id: this.nextPromptId(),
          type: 'respond_peach',
          targetPlayerId: asker.playerId,
          sourcePlayerId: dying.playerId,
          promptText: `【${this.labelPlayer(dying)}】濒死求救（当前 ${dying.hp} 血）！是否打出【桃】相救？`,
          minCards: 1,
          maxCards: 1,
          requiredCardKeys: ['peach'],
          deadlineAt: Date.now() + PROMPT_TIMEOUT_MS,
        };
        return;
      }

      // 2. After-damage Trigger Skills (奸雄 / 反馈 / 刚烈 / 遗计 / 麒麟弓)
      if (task.kind === 'after_damage_skills') {
        this.state.taskStack.pop();
        const target = this.getPlayerOrNull(task.targetId);
        const source = task.sourceId ? this.getPlayerOrNull(task.sourceId) : null;
        if (!target || !target.alive) continue;

        // 麒麟弓：弃置目标坐骑
        if (source && source.alive && source.equips.weapon?.key === 'qilin' && task.damageCard?.key === 'slash') {
          const horse = target.equips.plusHorse || target.equips.minusHorse;
          if (horse) {
            if (target.equips.plusHorse) target.equips.plusHorse = null;
            else target.equips.minusHorse = null;
            this.discardCards([horse]);
            this.addLog(
              `【${this.labelPlayer(source)}】的「麒麟弓」弃置了【${this.labelPlayer(target)}】的 ${formatCardLabel(horse)}！`,
              'skill',
              source.playerId,
              target.playerId,
            );
          }
        }

        // 曹操【奸雄】
        if (this.hasSkill(target, 'jianxiong') && task.damageCard) {
          const idx = this.state.discardPile.findIndex((c) => c.id === task.damageCard!.id);
          if (idx !== -1) {
            const [stolen] = this.state.discardPile.splice(idx, 1);
            target.hand.push(stolen);
            this.addLog(
              `【${this.labelPlayer(target)}】发动「奸雄」，收下了伤害牌 ${formatCardLabel(stolen)}！`,
              'skill',
              target.playerId,
            );
          }
        }

        // 郭嘉【遗计】
        if (this.hasSkill(target, 'yiji')) {
          const count = task.amount * 2;
          this.drawCards(target, count, false);
          this.addLog(
            `【${this.labelPlayer(target)}】发动「遗计」，摸 ${count} 张牌！`,
            'skill',
            target.playerId,
          );
        }

        // 司马懿【反馈】
        if (
          this.hasSkill(target, 'fankui') &&
          source &&
          source.alive &&
          source.playerId !== target.playerId &&
          this.countTotalRemovableCards(source, false) > 0
        ) {
          if (target.isAI) {
            const stolen = this.stealOneCardSmart(source, false);
            if (stolen) {
              target.hand.push(stolen);
              this.addLog(
                `【${this.labelPlayer(target)}】发动「反馈」，从【${this.labelPlayer(source)}】处获得 1 张牌！`,
                'skill',
                target.playerId,
                source.playerId,
              );
            }
          } else {
            this.state.taskStack.push({
              kind: 'choose_target_card',
              mode: 'fankui',
              sourceId: target.playerId,
              targetId: source.playerId,
              includeJudge: false,
            });
          }
        }

        // 夏侯惇【刚烈】
        if (
          this.hasSkill(target, 'ganglie') &&
          source &&
          source.alive &&
          source.playerId !== target.playerId
        ) {
          const judgeCard = this.runJudge(target, '刚烈');
          if (judgeCard && judgeCard.suit !== 'heart') {
            if (source.hand.length >= 2) {
              // Automatically discard 2 least-critical cards or take damage (for snappy pacing)
              const drop = source.hand.splice(0, 2);
              this.discardCards(drop);
              this.addLog(
                `【${this.labelPlayer(target)}】「刚烈」判定非红桃，【${this.labelPlayer(source)}】弃置 2 张手牌抵挡反击！`,
                'skill',
                target.playerId,
                source.playerId,
              );
            } else {
              this.addLog(
                `【${this.labelPlayer(target)}】「刚烈」判定非红桃，【${this.labelPlayer(source)}】无牌可弃，受到 1 点伤害！`,
                'damage',
                target.playerId,
                source.playerId,
              );
              this.applyDamage(source, target, 1, null);
            }
          }
        }
        continue;
      }

      // 3. Judge Phase Queue
      if (task.kind === 'judge_next') {
        const player = this.getPlayerOrNull(task.playerId);
        if (!player || !player.alive) {
          this.state.taskStack.pop();
          continue;
        }
        if (player.judgeZone.length === 0) {
          this.state.taskStack.pop();
          this.enterDrawAndPlay(player, task.skipPlay);
          continue;
        }
        // LIFO judge order per standard Sanguosha rules
        const delayed = player.judgeZone.pop()!;
        if (delayed.key === 'lebusishu') {
          const judged = this.runJudge(player, '乐不思蜀');
          this.discardCards([delayed]);
          if (judged && judged.suit !== 'heart') {
            task.skipPlay = true;
            this.addLog(
              `【${this.labelPlayer(player)}】「乐不思蜀」判定生效，本回合跳过出牌阶段！`,
              'info',
              player.playerId,
            );
          } else {
            this.addLog(
              `【${this.labelPlayer(player)}】「乐不思蜀」判定红桃，天助我也！`,
              'info',
              player.playerId,
            );
          }
        } else if (delayed.key === 'shandian') {
          const judged = this.runJudge(player, '闪电');
          if (
            judged &&
            judged.suit === 'spade' &&
            judged.rank >= 2 &&
            judged.rank <= 9
          ) {
            this.discardCards([delayed]);
            this.addLog(
              `天雷降世！【${this.labelPlayer(player)}】遭遇【闪电】劈中，受到 3 点雷电伤害！`,
              'damage',
              player.playerId,
            );
            this.applyDamage(player, null, 3, delayed);
          } else {
            // Pass lightning to next alive player without lightning
            const others = this.getTurnOrderFrom(player.playerId, false);
            const nextHolder = others.find(
              (o) => !o.judgeZone.some((z) => z.key === 'shandian'),
            );
            if (nextHolder) {
              nextHolder.judgeZone.push(delayed);
              this.addLog(
                `【闪电】未劈中，移至【${this.labelPlayer(nextHolder)}】判定区！`,
                'info',
                nextHolder.playerId,
              );
            } else {
              this.discardCards([delayed]);
            }
          }
        } else {
          this.discardCards([delayed]);
        }
        continue;
      }

      // 4. Slash Resolve
      if (task.kind === 'slash_resolve') {
        const source = this.getPlayerOrNull(task.sourceId);
        const target = this.getPlayerOrNull(task.targetId);
        if (!target || !target.alive) {
          this.state.taskStack.pop();
          continue;
        }
        if (task.dodgesNeeded <= 0) {
          this.state.taskStack.pop();
          this.addLog(
            `【${this.labelPlayer(target)}】成功闪避了【杀】！`,
            'info',
            target.playerId,
          );
          continue;
        }

        // 八卦阵 automatic red judge dodge (once per required dodge)
        if (!task.ignoreArmor && target.equips.armor?.key === 'bagua') {
          const judged = this.runJudge(target, '八卦阵');
          if (judged && isRedSuit(judged.suit)) {
            task.dodgesNeeded -= 1;
            this.addLog(
              `【${this.labelPlayer(target)}】「八卦阵」判定红色，视为打出一张【闪】！`,
              'skill',
              target.playerId,
            );
            continue;
          }
        }

        const canDodge = target.hand.some((c) => this.canCardActAsDodge(target, c));
        if (!canDodge) {
          this.state.taskStack.pop();
          this.applyDamage(target, source, 1, task.card);
          continue;
        }

        this.state.pendingPrompt = {
          id: this.nextPromptId(),
          type: 'respond_dodge',
          targetPlayerId: target.playerId,
          sourcePlayerId: task.sourceId,
          promptText: `你受到【${source ? this.labelPlayer(source) : '敌人'}】的【杀】，请打出【闪】（还需 ${task.dodgesNeeded} 张）`,
          minCards: 1,
          maxCards: 1,
          requiredCardKeys: ['dodge'],
          deadlineAt: Date.now() + PROMPT_TIMEOUT_MS,
        };
        return;
      }

      // 5. Duel Resolve
      if (task.kind === 'duel_resolve') {
        const responder = this.getPlayerOrNull(task.responderId);
        const otherId = task.responderId === task.playerA ? task.playerB : task.playerA;
        const other = this.getPlayerOrNull(otherId);
        if (!responder || !responder.alive || !other || !other.alive) {
          this.state.taskStack.pop();
          continue;
        }

        const canSlash = responder.hand.some((c) => this.canCardActAsSlash(responder, c));
        if (!canSlash) {
          this.state.taskStack.pop();
          this.addLog(
            `【${this.labelPlayer(responder)}】在【决斗】中无【杀】可出，落败受伤！`,
            'damage',
            responder.playerId,
          );
          this.applyDamage(responder, other, 1, task.card);
          continue;
        }

        this.state.pendingPrompt = {
          id: this.nextPromptId(),
          type: 'respond_duel',
          targetPlayerId: responder.playerId,
          sourcePlayerId: other.playerId,
          promptText: `与【${this.labelPlayer(other)}】决斗中！请打出【杀】（还需 ${task.slashesNeeded} 张）`,
          minCards: 1,
          maxCards: 1,
          requiredCardKeys: ['slash'],
          deadlineAt: Date.now() + PROMPT_TIMEOUT_MS,
        };
        return;
      }

      // 5.5 Interactive 诸葛亮【观星】
      if (task.kind === 'guanxing_pending') {
        const player = this.getPlayerOrNull(task.playerId);
        if (!player || !player.alive || task.cards.length === 0) {
          this.state.taskStack.pop();
          continue;
        }
        this.state.pendingPrompt = {
          id: this.nextPromptId(),
          type: 'guanxing_order',
          targetPlayerId: player.playerId,
          promptText: `【观星】请将这 ${task.cards.length} 张牌自由分配到「牌堆顶（先摸）」或「牌堆底」`,
          candidateCards: task.cards.map((c) => ({ ...c })),
          deadlineAt: Date.now() + 35_000,
        };
        this.state.updatedAt = Date.now();
        return;
      }

      // 5.6 Interactive Target Card Picker (顺手牵羊 / 过河拆桥 / 反馈)
      if (task.kind === 'choose_target_card') {
        const chooser = this.getPlayerOrNull(task.sourceId);
        const victim = this.getPlayerOrNull(task.targetId);
        if (
          !chooser ||
          !chooser.alive ||
          !victim ||
          !victim.alive ||
          this.countTotalRemovableCards(victim, task.includeJudge) === 0
        ) {
          this.state.taskStack.pop();
          continue;
        }
        const promptType =
          task.mode === 'shunshou'
            ? 'shunshou_choose'
            : task.mode === 'guohe'
              ? 'guohe_choose'
              : 'fankui_choose';
        const actionVerb = task.mode === 'guohe' ? '弃置' : '获得';
        const title =
          task.mode === 'shunshou'
            ? '顺手牵羊'
            : task.mode === 'guohe'
              ? '过河拆桥'
              : '反馈';
        this.state.pendingPrompt = {
          id: this.nextPromptId(),
          type: promptType,
          targetPlayerId: chooser.playerId,
          sourcePlayerId: victim.playerId,
          promptText: `【${title}】请选择要${actionVerb}【${this.labelPlayer(victim)}】的 1 张牌`,
          deadlineAt: Date.now() + PROMPT_TIMEOUT_MS,
          metadata: {
            mode: task.mode,
            victimPlayerId: victim.playerId,
            victimName: this.labelPlayer(victim),
            handCount: victim.hand.length,
            equips: {
              weapon: victim.equips.weapon ? { ...victim.equips.weapon } : null,
              armor: victim.equips.armor ? { ...victim.equips.armor } : null,
              plusHorse: victim.equips.plusHorse ? { ...victim.equips.plusHorse } : null,
              minusHorse: victim.equips.minusHorse ? { ...victim.equips.minusHorse } : null,
            },
            judgeZone: task.includeJudge ? victim.judgeZone.map((c) => ({ ...c })) : [],
          },
        };
        this.state.updatedAt = Date.now();
        return;
      }

      // 6. Single-target Tricks (无中生有 / 过河拆桥 / 顺手牵羊)
      if (task.kind === 'single_trick') {
        const source = this.getPlayerOrNull(task.sourceId);
        const target = this.getPlayerOrNull(task.targetId);
        if (!source || !source.alive || !target || !target.alive) {
          this.state.taskStack.pop();
          continue;
        }

        // Check if someone else holds 无懈可击 and prompt once
        if (this.maybePromptNullification(task.card, target, () => {})) {
          return;
        }

        this.state.taskStack.pop();

        if (task.trickKey === 'wuzhong') {
          this.drawCards(source, 2, true);
        } else if (task.trickKey === 'guohe') {
          if (this.countTotalRemovableCards(target, true) === 0) continue;
          if (!source.isAI) {
            this.state.taskStack.push({
              kind: 'choose_target_card',
              mode: 'guohe',
              sourceId: source.playerId,
              targetId: target.playerId,
              includeJudge: true,
            });
          } else {
            const removed = this.stealOneCardSmart(target, true);
            if (removed) {
              this.discardCards([removed]);
              this.addLog(
                `【${this.labelPlayer(source)}】用【过河拆桥】弃置了【${this.labelPlayer(target)}】的 ${formatCardLabel(removed)}`,
                'action',
                source.playerId,
                target.playerId,
              );
            }
          }
        } else if (task.trickKey === 'shunshou') {
          if (this.countTotalRemovableCards(target, true) === 0) continue;
          if (!source.isAI) {
            this.state.taskStack.push({
              kind: 'choose_target_card',
              mode: 'shunshou',
              sourceId: source.playerId,
              targetId: target.playerId,
              includeJudge: true,
            });
          } else {
            const stolen = this.stealOneCardSmart(target, true);
            if (stolen) {
              source.hand.push(stolen);
              this.addLog(
                `【${this.labelPlayer(source)}】用【顺手牵羊】获得了【${this.labelPlayer(target)}】的 1 张牌！`,
                'action',
                source.playerId,
                target.playerId,
              );
            }
          }
        }
        continue;
      }

      // 7. AOE Nanman
      if (task.kind === 'aoe_nanman') {
        if (task.queue.length === 0) {
          this.state.taskStack.pop();
          continue;
        }
        const nextId = task.queue[0];
        const target = this.getPlayerOrNull(nextId);
        const source = this.getPlayerOrNull(task.sourceId);
        if (!target || !target.alive) {
          task.queue.shift();
          continue;
        }
        const canSlash = target.hand.some((c) => this.canCardActAsSlash(target, c));
        if (!canSlash) {
          task.queue.shift();
          this.applyDamage(target, source, 1, task.card);
          continue;
        }
        this.state.pendingPrompt = {
          id: this.nextPromptId(),
          type: 'respond_nanman',
          targetPlayerId: target.playerId,
          sourcePlayerId: task.sourceId,
          promptText: `【南蛮入侵】来袭！请打出一张【杀】，否则受到 1 点伤害`,
          minCards: 1,
          maxCards: 1,
          requiredCardKeys: ['slash'],
          deadlineAt: Date.now() + PROMPT_TIMEOUT_MS,
        };
        return;
      }

      // 8. AOE Wanjian
      if (task.kind === 'aoe_wanjian') {
        if (task.queue.length === 0) {
          this.state.taskStack.pop();
          continue;
        }
        const nextId = task.queue[0];
        const target = this.getPlayerOrNull(nextId);
        const source = this.getPlayerOrNull(task.sourceId);
        if (!target || !target.alive) {
          task.queue.shift();
          continue;
        }
        if (target.equips.armor?.key === 'bagua') {
          const judged = this.runJudge(target, '八卦阵');
          if (judged && isRedSuit(judged.suit)) {
            task.queue.shift();
            this.addLog(
              `【${this.labelPlayer(target)}】「八卦阵」判定红色，闪过【万箭齐发】！`,
              'skill',
              target.playerId,
            );
            continue;
          }
        }
        const canDodge = target.hand.some((c) => this.canCardActAsDodge(target, c));
        if (!canDodge) {
          task.queue.shift();
          this.applyDamage(target, source, 1, task.card);
          continue;
        }
        this.state.pendingPrompt = {
          id: this.nextPromptId(),
          type: 'respond_wanjian',
          targetPlayerId: target.playerId,
          sourcePlayerId: task.sourceId,
          promptText: `【万箭齐发】来袭！请打出一张【闪】，否则受到 1 点伤害`,
          minCards: 1,
          maxCards: 1,
          requiredCardKeys: ['dodge'],
          deadlineAt: Date.now() + PROMPT_TIMEOUT_MS,
        };
        return;
      }

      // 9. AOE Taoyuan
      if (task.kind === 'aoe_taoyuan') {
        this.state.taskStack.pop();
        for (const pid of task.queue) {
          const p = this.getPlayerOrNull(pid);
          if (p && p.alive && p.hp < p.maxHp) {
            p.hp += 1;
            this.addLog(
              `【${this.labelPlayer(p)}】受「桃园结义」回复 1 点体力（${p.hp}/${p.maxHp}）`,
              'heal',
              p.playerId,
            );
          }
        }
        continue;
      }

      // 10. AOE Wugu
      if (task.kind === 'aoe_wugu') {
        if (task.queue.length === 0 || task.pool.length === 0) {
          if (task.pool.length > 0) this.discardCards(task.pool);
          this.state.taskStack.pop();
          continue;
        }
        const nextId = task.queue[0];
        const picker = this.getPlayerOrNull(nextId);
        if (!picker || !picker.alive) {
          task.queue.shift();
          continue;
        }
        if (task.pool.length === 1) {
          const lastCard = task.pool.pop()!;
          task.queue.shift();
          picker.hand.push(lastCard);
          this.addLog(
            `【${this.labelPlayer(picker)}】从【五谷丰登】获得了 ${formatCardLabel(lastCard)}`,
            'action',
            picker.playerId,
          );
          continue;
        }
        this.state.pendingPrompt = {
          id: this.nextPromptId(),
          type: 'wugu_choose',
          targetPlayerId: picker.playerId,
          promptText: '【五谷丰登】请选择 1 张牌收入手牌',
          candidateCards: task.pool.map((c) => ({ ...c })),
          minCards: 1,
          maxCards: 1,
          deadlineAt: Date.now() + PROMPT_TIMEOUT_MS,
        };
        return;
      }
    }
  }

  private maybePromptNullification(
    trickCard: CardInstance,
    target: InternalPlayer,
    _noop: () => void,
  ): boolean {
    // Only prompt if a player other than the caster (or anyone) holds wuxie and hasn't already been asked for this card
    const task = this.state.taskStack[this.state.taskStack.length - 1] as {
      _nullChecked?: boolean;
      sourceId?: string;
    };
    if (task._nullChecked) return false;
    task._nullChecked = true;

    const holder = this.getAlivePlayers().find(
      (p) =>
        p.playerId !== task.sourceId &&
        p.hand.some((c) => c.key === 'wuxie'),
    );
    if (!holder) return false;

    this.state.pendingPrompt = {
      id: this.nextPromptId(),
      type: 'respond_nullification',
      targetPlayerId: holder.playerId,
      sourcePlayerId: target.playerId,
      promptText: `【${trickCard.name}】即将对【${this.labelPlayer(target)}】生效，是否打出【无懈可击】抵消？`,
      minCards: 1,
      maxCards: 1,
      requiredCardKeys: ['wuxie'],
      deadlineAt: Date.now() + PROMPT_TIMEOUT_MS,
    };
    return true;
  }

  private resolvePromptResponse(
    actor: InternalPlayer,
    prompt: PendingPrompt,
    payload: GameActionPayload,
  ): void {
    const isPass = payload.type === 'pass_prompt';
    const cardIds = payload.cardIds || [];

    // Discard phase prompt
    if (prompt.type === 'discard_cards') {
      if (isPass) throw new Error('弃牌阶段不能跳过，请弃置多余手牌');
      this.handleDiscardPhaseAction(actor, cardIds);
      return;
    }

    // Wugu selection
    if (prompt.type === 'wugu_choose') {
      const task = this.state.taskStack[this.state.taskStack.length - 1];
      if (!task || task.kind !== 'aoe_wugu') {
        this.state.pendingPrompt = null;
        return;
      }
      const chosenId = cardIds[0] || task.pool[0]?.id;
      const idx = task.pool.findIndex((c) => c.id === chosenId);
      const [picked] = task.pool.splice(idx >= 0 ? idx : 0, 1);
      task.queue.shift();
      actor.hand.push(picked);
      this.addLog(
        `【${this.labelPlayer(actor)}】从【五谷丰登】挑选了 ${formatCardLabel(picked)}`,
        'action',
        actor.playerId,
      );
      this.state.pendingPrompt = null;
      this.processTaskStack();
      return;
    }

    // 诸葛亮【观星】交互排序（牌堆顶 + 牌堆底）
    if (prompt.type === 'guanxing_order') {
      const task = this.state.taskStack[this.state.taskStack.length - 1];
      this.state.pendingPrompt = null;
      if (!task || task.kind !== 'guanxing_pending') {
        this.processTaskStack();
        return;
      }
      this.state.taskStack.pop();

      const byId = new Map(task.cards.map((c) => [c.id, c]));
      const rawTop = Array.isArray(payload.choice?.topCardIds)
        ? (payload.choice?.topCardIds as string[])
        : [];
      const rawBottom = Array.isArray(payload.choice?.bottomCardIds)
        ? (payload.choice?.bottomCardIds as string[])
        : [];

      const topCards: CardInstance[] = [];
      const bottomCards: CardInstance[] = [];
      const used = new Set<string>();

      if (!isPass) {
        for (const id of rawTop) {
          const c = byId.get(id);
          if (c && !used.has(id)) {
            topCards.push(c);
            used.add(id);
          }
        }
        for (const id of rawBottom) {
          const c = byId.get(id);
          if (c && !used.has(id)) {
            bottomCards.push(c);
            used.add(id);
          }
        }
      }
      // Any leftover cards default to top in original order
      for (const c of task.cards) {
        if (!used.has(c.id)) {
          topCards.push(c);
          used.add(c.id);
        }
      }

      if (topCards.length > 0) this.state.deck.unshift(...topCards);
      if (bottomCards.length > 0) this.state.deck.push(...bottomCards);

      this.addLog(
        `【${this.labelPlayer(actor)}】发动「观星」，将 ${topCards.length} 张牌置于牌堆顶、${bottomCards.length} 张牌置于牌堆底！`,
        'skill',
        actor.playerId,
      );
      this.state.phase = 'judge';
      this.processTaskStack();
      return;
    }

    // 顺手牵羊 / 过河拆桥 / 反馈 交互选牌
    if (
      prompt.type === 'shunshou_choose' ||
      prompt.type === 'guohe_choose' ||
      prompt.type === 'fankui_choose'
    ) {
      const task = this.state.taskStack[this.state.taskStack.length - 1];
      this.state.pendingPrompt = null;
      if (!task || task.kind !== 'choose_target_card') {
        this.processTaskStack();
        return;
      }
      this.state.taskStack.pop();

      const victim = this.getPlayerOrNull(task.targetId);
      if (victim && victim.alive) {
        let chosen: { card: CardInstance; fromZone: 'hand' | 'equip' | 'judge' } | null = null;
        if (isPass) {
          const fallback = this.stealOneCardSmart(victim, task.includeJudge);
          if (fallback) chosen = { card: fallback, fromZone: 'hand' };
        } else {
          chosen = this.removeChosenCardFromTarget(victim, payload.choice, task.includeJudge);
        }

        if (chosen) {
          const isHandHidden = chosen.fromZone === 'hand';
          if (task.mode === 'guohe') {
            this.discardCards([chosen.card]);
            this.addLog(
              `【${this.labelPlayer(actor)}】用【过河拆桥】弃置了【${this.labelPlayer(victim)}】的 ${formatCardLabel(chosen.card)}`,
              'action',
              actor.playerId,
              victim.playerId,
            );
          } else if (task.mode === 'shunshou') {
            actor.hand.push(chosen.card);
            this.addLog(
              `【${this.labelPlayer(actor)}】用【顺手牵羊】获得了【${this.labelPlayer(victim)}】的${isHandHidden ? ' 1 张手牌' : ` ${formatCardLabel(chosen.card)}`}！`,
              'action',
              actor.playerId,
              victim.playerId,
            );
          } else {
            actor.hand.push(chosen.card);
            this.addLog(
              `【${this.labelPlayer(actor)}】发动「反馈」，获得了【${this.labelPlayer(victim)}】的${isHandHidden ? ' 1 张手牌' : ` ${formatCardLabel(chosen.card)}`}！`,
              'skill',
              actor.playerId,
              victim.playerId,
            );
          }
        }
      }

      this.processTaskStack();
      return;
    }

    // Nullification prompt
    if (prompt.type === 'respond_nullification') {
      this.state.pendingPrompt = null;
      if (!isPass) {
        const card = actor.hand.find((c) => c.id === cardIds[0] && c.key === 'wuxie');
        if (!card) throw new Error('请选择【无懈可击】打出');
        this.removeHandCards(actor, [card.id]);
        this.discardCards([card]);
        this.addLog(
          `【${this.labelPlayer(actor)}】打出【无懈可击】，成功抵消了该锦囊！`,
          'skill',
          actor.playerId,
          undefined,
          card,
        );
        // Cancel top trick task!
        this.state.taskStack.pop();
      }
      this.processTaskStack();
      return;
    }

    // Dying Peach Rescue
    if (prompt.type === 'respond_peach') {
      const task = this.state.taskStack[this.state.taskStack.length - 1];
      if (!task || task.kind !== 'dying_rescue') {
        this.state.pendingPrompt = null;
        return;
      }
      const dying = this.getPlayer(task.dyingId);
      this.state.pendingPrompt = null;
      if (!isPass) {
        const isOutOfTurn =
          this.state.players[this.state.currentTurnSeat].playerId !== actor.playerId;
        const card = actor.hand.find(
          (c) => c.id === cardIds[0] && this.canCardActAsPeach(actor, c, isOutOfTurn),
        );
        if (!card) throw new Error('请选择有效的【桃】（华佗回合外可用红色牌）');
        this.removeHandCards(actor, [card.id]);
        this.discardCards([card]);
        dying.hp += 1;
        this.addLog(
          `【${this.labelPlayer(actor)}】打出 ${formatCardLabel(card)} 救回【${this.labelPlayer(dying)}】（体力 ${dying.hp}/${dying.maxHp}）！`,
          'heal',
          actor.playerId,
          dying.playerId,
          card,
        );
        if (dying.hp <= 0) {
          // Still dying -> re-ask actor if they have more peaches
          task.askQueue.unshift(actor.playerId);
        }
      } else {
        this.addLog(`【${this.labelPlayer(actor)}】放弃了对【${this.labelPlayer(dying)}】的救援`, 'info');
      }
      this.processTaskStack();
      return;
    }

    // Slash Dodge Response
    if (prompt.type === 'respond_dodge') {
      const task = this.state.taskStack[this.state.taskStack.length - 1];
      if (!task || task.kind !== 'slash_resolve') {
        this.state.pendingPrompt = null;
        return;
      }
      const source = this.getPlayerOrNull(task.sourceId);
      this.state.pendingPrompt = null;
      if (isPass) {
        this.state.taskStack.pop();
        this.applyDamage(actor, source, 1, task.card);
      } else {
        const card = actor.hand.find(
          (c) => c.id === cardIds[0] && this.canCardActAsDodge(actor, c),
        );
        if (!card) throw new Error('请打出有效的【闪】');
        this.removeHandCards(actor, [card.id]);
        this.discardCards([card]);
        task.dodgesNeeded -= 1;
        this.addLog(
          `【${this.labelPlayer(actor)}】打出 ${formatCardLabel(card)} 当【闪】抵御！`,
          'action',
          actor.playerId,
          undefined,
          card,
        );
      }
      this.processTaskStack();
      return;
    }

    // Duel Response
    if (prompt.type === 'respond_duel') {
      const task = this.state.taskStack[this.state.taskStack.length - 1];
      if (!task || task.kind !== 'duel_resolve') {
        this.state.pendingPrompt = null;
        return;
      }
      const otherId = task.responderId === task.playerA ? task.playerB : task.playerA;
      const other = this.getPlayerOrNull(otherId);
      this.state.pendingPrompt = null;
      if (isPass) {
        this.state.taskStack.pop();
        this.applyDamage(actor, other, 1, task.card);
      } else {
        const card = actor.hand.find(
          (c) => c.id === cardIds[0] && this.canCardActAsSlash(actor, c),
        );
        if (!card) throw new Error('决斗中请打出【杀】');
        this.removeHandCards(actor, [card.id]);
        this.discardCards([card]);
        task.slashesNeeded -= 1;
        this.addLog(
          `【${this.labelPlayer(actor)}】在决斗中打出 ${formatCardLabel(card)}！`,
          'action',
          actor.playerId,
          undefined,
          card,
        );
        if (task.slashesNeeded <= 0) {
          // Flip turn in duel!
          task.responderId = otherId;
          task.slashesNeeded = this.hasSkill(actor, 'wushuang') ? 2 : 1;
        }
      }
      this.processTaskStack();
      return;
    }

    // Nanman Response
    if (prompt.type === 'respond_nanman') {
      const task = this.state.taskStack[this.state.taskStack.length - 1];
      if (!task || task.kind !== 'aoe_nanman') {
        this.state.pendingPrompt = null;
        return;
      }
      const source = this.getPlayerOrNull(task.sourceId);
      this.state.pendingPrompt = null;
      task.queue.shift();
      if (isPass) {
        this.applyDamage(actor, source, 1, task.card);
      } else {
        const card = actor.hand.find(
          (c) => c.id === cardIds[0] && this.canCardActAsSlash(actor, c),
        );
        if (!card) throw new Error('请打出【杀】抵御南蛮入侵');
        this.removeHandCards(actor, [card.id]);
        this.discardCards([card]);
        this.addLog(
          `【${this.labelPlayer(actor)}】打出 ${formatCardLabel(card)} 抵挡【南蛮入侵】！`,
          'action',
          actor.playerId,
        );
      }
      this.processTaskStack();
      return;
    }

    // Wanjian Response
    if (prompt.type === 'respond_wanjian') {
      const task = this.state.taskStack[this.state.taskStack.length - 1];
      if (!task || task.kind !== 'aoe_wanjian') {
        this.state.pendingPrompt = null;
        return;
      }
      const source = this.getPlayerOrNull(task.sourceId);
      this.state.pendingPrompt = null;
      task.queue.shift();
      if (isPass) {
        this.applyDamage(actor, source, 1, task.card);
      } else {
        const card = actor.hand.find(
          (c) => c.id === cardIds[0] && this.canCardActAsDodge(actor, c),
        );
        if (!card) throw new Error('请打出【闪】抵御万箭齐发');
        this.removeHandCards(actor, [card.id]);
        this.discardCards([card]);
        this.addLog(
          `【${this.labelPlayer(actor)}】打出 ${formatCardLabel(card)} 闪过【万箭齐发】！`,
          'action',
          actor.playerId,
        );
      }
      this.processTaskStack();
      return;
    }
  }

  // ==========================================
  // Damage, Judge, Death, & Victory Resolution
  // ==========================================

  private applyDamage(
    target: InternalPlayer,
    source: InternalPlayer | null,
    amount: number,
    damageCard: CardInstance | null,
  ): void {
    if (!target.alive || amount <= 0) return;
    const suddenDeathBonus = this.state.round >= 15 ? 1 : 0;
    const finalAmount = amount + suddenDeathBonus;
    target.hp -= finalAmount;
    this.addLog(
      `【${this.labelPlayer(target)}】受到 ${finalAmount} 点伤害${suddenDeathBonus ? '（血战+1）' : ''}（剩余体力 ${target.hp}/${target.maxHp}）`,
      'damage',
      source?.playerId,
      target.playerId,
    );

    // Push after-damage trigger skills first (so they run after dying rescue if target survives!)
    this.state.taskStack.push({
      kind: 'after_damage_skills',
      targetId: target.playerId,
      sourceId: source?.playerId ?? null,
      amount: finalAmount,
      damageCard,
    });

    if (target.hp <= 0) {
      const currentTurnPlayer = this.state.players[this.state.currentTurnSeat];
      const askOrder = this.getTurnOrderFrom(currentTurnPlayer.playerId, true).map(
        (p) => p.playerId,
      );
      this.addLog(
        `【${this.labelPlayer(target)}】陷入濒死状态！开始依次求桃救援！`,
        'damage',
        target.playerId,
      );
      this.state.taskStack.push({
        kind: 'dying_rescue',
        dyingId: target.playerId,
        sourceId: source?.playerId ?? null,
        damageCard,
        askQueue: askOrder,
      });
    }
  }

  private killPlayer(victim: InternalPlayer, killer: InternalPlayer | null): void {
    if (!victim.alive) return;
    victim.alive = false;
    victim.hp = 0;

    // Discard all cards of dead player
    const allCards: CardInstance[] = [...victim.hand, ...victim.judgeZone];
    victim.hand = [];
    victim.judgeZone = [];
    for (const slot of ['weapon', 'armor', 'plusHorse', 'minusHorse'] as const) {
      if (victim.equips[slot]) {
        allCards.push(victim.equips[slot]!);
        victim.equips[slot] = null;
      }
    }
    this.discardCards(allCards);

    this.addLog(
      `【${this.labelPlayer(victim)}】阵亡！亮明真实身份：【${IDENTITY_LABELS[victim.identity]}】！`,
      'death',
      killer?.playerId,
      victim.playerId,
    );

    if (this.checkVictory()) return;

    // Classic Sanguosha Kill Reward / Penalty
    if (killer && killer.alive) {
      if (victim.identity === 'rebel') {
        this.drawCards(killer, 3, false);
        this.addLog(
          `【${this.labelPlayer(killer)}】击杀反贼，获得奖赏摸 3 张牌！`,
          'skill',
          killer.playerId,
        );
      } else if (victim.identity === 'loyalist' && killer.identity === 'lord') {
        const penaltyCards: CardInstance[] = [...killer.hand];
        killer.hand = [];
        for (const slot of ['weapon', 'armor', 'plusHorse', 'minusHorse'] as const) {
          if (killer.equips[slot]) {
            penaltyCards.push(killer.equips[slot]!);
            killer.equips[slot] = null;
          }
        }
        this.discardCards(penaltyCards);
        this.addLog(
          `主公【${this.labelPlayer(killer)}】误杀忠臣，须弃置所有手牌与装备牌！`,
          'damage',
          killer.playerId,
        );
      }
    }

    // If current turn player died, advance turn cleanly
    if (this.state.players[this.state.currentTurnSeat].playerId === victim.playerId) {
      this.state.taskStack = [];
      this.state.pendingPrompt = null;
      this.advanceToNextTurn();
    }
  }

  public checkVictory(): boolean {
    if (this.state.stage === 'finished') return true;

    const alive = this.getAlivePlayers();
    const lord = this.state.players.find((p) => p.identity === 'lord')!;

    if (!lord.alive) {
      // Lord died -> Renegade wins ONLY if they are the sole survivor!
      if (alive.length === 1 && alive[0].identity === 'renegade') {
        this.finishGame(
          'renegade',
          '内奸独霸天下！',
          '主公陨落，内奸成为全场唯一存活者，笑到最后！',
          [alive[0].playerId],
        );
        return true;
      }
      const rebelIds = this.state.players
        .filter((p) => p.identity === 'rebel')
        .map((p) => p.playerId);
      this.finishGame(
        'rebel',
        '反贼起义获胜！',
        '主公阵亡，反贼阵营成功推翻朝纲！',
        rebelIds,
      );
      return true;
    }

    // Lord alive -> Check if all rebels and renegades are dead
    const aliveThreats = alive.filter(
      (p) => p.identity === 'rebel' || p.identity === 'renegade',
    );
    if (aliveThreats.length === 0) {
      const winnerIds = this.state.players
        .filter((p) => p.identity === 'lord' || p.identity === 'loyalist')
        .map((p) => p.playerId);
      this.finishGame(
        'lord_loyalist',
        '主公与忠臣获胜！',
        '反贼与内奸已被尽数肃清，江山永固！',
        winnerIds,
      );
      return true;
    }

    return false;
  }

  private finishGame(
    faction: 'lord_loyalist' | 'rebel' | 'renegade',
    title: string,
    description: string,
    winnerPlayerIds: string[],
  ): void {
    this.state.stage = 'finished';
    this.state.pendingPrompt = null;
    this.state.taskStack = [];
    this.state.winner = {
      faction,
      title,
      description,
      winnerPlayerIds,
    };
    this.addLog(`🏆 对局结束：${title} ${description}`, 'system');
    this.state.updatedAt = Date.now();
  }

  // ==========================================
  // Deck, Judge & Card Utilities
  // ==========================================

  private runJudge(player: InternalPlayer, reason: string): CardInstance | null {
    const card = this.drawSingleCard();
    if (!card) return null;
    this.addLog(
      `【${this.labelPlayer(player)}】进行「${reason}」判定：${formatCardLabel(card)}`,
      'info',
      player.playerId,
      undefined,
      card,
    );
    // 郭嘉【天妒】
    if (this.hasSkill(player, 'tiandu')) {
      player.hand.push(card);
      this.addLog(
        `【${this.labelPlayer(player)}】发动「天妒」，收下判定牌 ${formatCardLabel(card)}！`,
        'skill',
        player.playerId,
      );
    } else {
      this.discardCards([card]);
    }
    return card;
  }

  private reshuffleDiscardIntoDeck(): void {
    if (this.state.discardPile.length === 0) return;
    this.state.deck.push(...shuffleArray(this.state.discardPile));
    this.state.discardPile = [];
    this.addLog('牌堆已空，重新洗切弃牌堆！', 'system');
  }

  private drawSingleCard(): CardInstance | null {
    if (this.state.deck.length === 0) {
      this.reshuffleDiscardIntoDeck();
    }
    return this.state.deck.shift() ?? null;
  }

  private drawCards(player: InternalPlayer, count: number, logDraw: boolean): void {
    let drawn = 0;
    for (let i = 0; i < count; i++) {
      const c = this.drawSingleCard();
      if (!c) break;
      player.hand.push(c);
      drawn += 1;
    }
    if (logDraw && drawn > 0) {
      this.addLog(
        `【${this.labelPlayer(player)}】摸了 ${drawn} 张牌`,
        'info',
        player.playerId,
      );
    }
  }

  private removeHandCards(player: InternalPlayer, cardIds: string[]): CardInstance[] {
    const removed: CardInstance[] = [];
    for (const id of cardIds) {
      const idx = player.hand.findIndex((c) => c.id === id);
      if (idx === -1) throw new Error('手牌校验失败，请刷新重试');
      removed.push(player.hand.splice(idx, 1)[0]);
    }
    return removed;
  }

  private discardCards(cards: CardInstance[]): void {
    this.state.discardPile.push(...cards);
  }

  private countTotalRemovableCards(player: InternalPlayer, includeJudge = true): number {
    let n = player.hand.length;
    if (player.equips.weapon) n++;
    if (player.equips.armor) n++;
    if (player.equips.plusHorse) n++;
    if (player.equips.minusHorse) n++;
    if (includeJudge) n += player.judgeZone.length;
    return n;
  }

  private stealOneCardSmart(target: InternalPlayer, includeJudge = false): CardInstance | null {
    // Priority: armor/plusHorse/weapon -> hand -> judgeZone
    for (const slot of ['armor', 'plusHorse', 'weapon', 'minusHorse'] as const) {
      if (target.equips[slot]) {
        const c = target.equips[slot]!;
        target.equips[slot] = null;
        return c;
      }
    }
    if (target.hand.length > 0) {
      const idx = crypto.randomInt(0, target.hand.length);
      return target.hand.splice(idx, 1)[0];
    }
    if (includeJudge && target.judgeZone.length > 0) {
      return target.judgeZone.pop()!;
    }
    return null;
  }

  private removeChosenCardFromTarget(
    target: InternalPlayer,
    choice: Record<string, unknown> | undefined,
    includeJudge: boolean,
  ): { card: CardInstance; fromZone: 'hand' | 'equip' | 'judge' } | null {
    const zone = typeof choice?.zone === 'string' ? choice.zone : '';

    if (zone === 'equip') {
      const slot = String(choice?.slot || '') as 'weapon' | 'armor' | 'plusHorse' | 'minusHorse';
      if (
        (slot === 'weapon' || slot === 'armor' || slot === 'plusHorse' || slot === 'minusHorse') &&
        target.equips[slot]
      ) {
        const card = target.equips[slot]!;
        target.equips[slot] = null;
        return { card, fromZone: 'equip' };
      }
    }

    if (zone === 'judge' && includeJudge && target.judgeZone.length > 0) {
      const cardId = typeof choice?.cardId === 'string' ? choice.cardId : '';
      const idx = target.judgeZone.findIndex((c) => c.id === cardId);
      const [card] = target.judgeZone.splice(idx >= 0 ? idx : target.judgeZone.length - 1, 1);
      return { card, fromZone: 'judge' };
    }

    if (zone === 'hand' && target.hand.length > 0) {
      const rawIdx = typeof choice?.handIndex === 'number' ? choice.handIndex : -1;
      const idx =
        rawIdx >= 0 && rawIdx < target.hand.length
          ? rawIdx
          : crypto.randomInt(0, target.hand.length);
      return { card: target.hand.splice(idx, 1)[0], fromZone: 'hand' };
    }

    // Fallback to smart pick if chosen zone became empty
    const fallback = this.stealOneCardSmart(target, includeJudge);
    return fallback ? { card: fallback, fromZone: 'hand' } : null;
  }

  private labelPlayer(p: InternalPlayer): string {
    const gen = p.generalId ? getGeneralById(p.generalId) : null;
    return gen ? `${gen.name}(${p.nickname})` : p.nickname;
  }

  private nextPromptId(): string {
    return `pr_${crypto.randomUUID().slice(0, 10)}`;
  }

  private addLog(
    text: string,
    type: GameLogEntry['type'],
    actorId?: string,
    targetId?: string,
    card?: CardInstance,
  ): void {
    this.state.logs.push({
      id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      text,
      type,
      actorId,
      targetId,
      card,
    });
    if (this.state.logs.length > 80) {
      this.state.logs = this.state.logs.slice(-60);
    }
  }
}
