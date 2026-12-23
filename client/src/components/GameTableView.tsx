import { useMemo, useState, useEffect, useRef } from 'react';
import {
  Check,
  Crown,
  Flame,
  LogOut,
  ScrollText,
  Share2,
  Shield,
  Sparkles,
  Sword,
  X,
  Zap,
} from 'lucide-react';
import type {
  CardInstance,
  ClientGameView,
  ClientPlayerView,
  Identity,
  Kingdom,
} from '../../../shared/src/types';
import { BATTLEFIELD_THEMES, getGeneralArt } from '../assets/artRegistry';
import { useGameStore } from '../store/useGameStore';
import { CardTile } from './CardTile';
import { GeneralSelectModal } from './GeneralSelectModal';
import { PlayerSeatCard, type SeatVfxEvent } from './PlayerSeatCard';
import { ShareModal } from './ShareModal';
import { VictoryModal } from './VictoryModal';

const PHASE_LABEL: Record<string, string> = {
  prepare: '准备',
  judge: '判定',
  draw: '摸牌',
  play: '出牌',
  discard: '弃牌',
  end: '结束',
};

const ID_LABEL: Record<Identity, string> = {
  lord: '主公',
  loyalist: '忠臣',
  rebel: '反贼',
  renegade: '内奸',
};

const KINGDOM_BADGE: Record<Kingdom, { label: string; cls: string }> = {
  wei: { label: '魏', cls: 'bg-[#2a5b94] text-[#eaf4ff] border-[#8cc1fa]' },
  shu: { label: '蜀', cls: 'bg-[#b33025] text-[#fff2e0] border-[#f5a973]' },
  wu: { label: '吴', cls: 'bg-[#25734f] text-[#e6fff4] border-[#8ce6bd]' },
  qun: { label: '群', cls: 'bg-[#8f6b28] text-[#fff8e0] border-[#f5da89]' },
};

function isRed(c: CardInstance): boolean {
  return c.suit === 'heart' || c.suit === 'diamond';
}

function isBlack(c: CardInstance): boolean {
  return c.suit === 'spade' || c.suit === 'club';
}

function computeDistance(
  players: ClientPlayerView[],
  fromId: string,
  toId: string,
): number {
  if (fromId === toId) return 0;
  const alive = players.filter((p) => p.alive);
  const a = alive.findIndex((p) => p.playerId === fromId);
  const b = alive.findIndex((p) => p.playerId === toId);
  if (a === -1 || b === -1) return 99;
  const diff = Math.abs(a - b);
  const seatDist = Math.min(diff, alive.length - diff);
  let dist = seatDist;
  if (alive[b].equips.plusHorse) dist += 1;
  if (alive[a].equips.minusHorse) dist -= 1;
  return Math.max(1, dist);
}

function hasSkill(player: ClientPlayerView | undefined, skillId: string): boolean {
  return Boolean(player?.general?.skills.some((s) => s.id === skillId));
}

export function GameTableView() {
  const { game, room, credential, sendGameAction, returnToRoomLobby, leaveRoom } =
    useGameStore();

  if (!game || !credential) return null;

  if (game.stage === 'general_select') {
    return (
      <GeneralSelectModal
        game={game}
        onSelect={(generalId) => {
          void sendGameAction({
            type: 'select_general',
            generalId,
            promptId: game.pendingPrompt?.id,
          });
        }}
      />
    );
  }

  const me = game.players[game.mySeatIndex];
  if (!me) {
    return (
      <div className="min-h-dvh sgs-bg flex items-center justify-center p-6 text-center">
        <div className="sgs-panel rounded-2xl p-5 max-w-sm w-full space-y-3">
          <div className="font-serif-cn text-lg font-bold text-[#ffe08a]">正在同步座位信息...</div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="sgs-btn-gold w-full py-2.5 rounded-xl text-xs font-bold"
          >
            刷新重新连接
          </button>
        </div>
      </div>
    );
  }

  return (
    <ActiveBattleTable
      game={game}
      me={me}
      isHost={room?.hostId === credential.playerId}
      roomInfo={
        room
          ? {
              code: room.code,
              name: room.name,
              playerCount: room.playerCount,
              hasPassword: room.hasPassword,
            }
          : null
      }
      sendGameAction={sendGameAction}
      returnToRoomLobby={returnToRoomLobby}
      leaveRoom={leaveRoom}
    />
  );
}

interface ActiveBattleTableProps {
  game: ClientGameView;
  me: ClientPlayerView;
  isHost: boolean;
  roomInfo: {
    code: string;
    name: string;
    playerCount: number;
    hasPassword: boolean;
  } | null;
  sendGameAction: ReturnType<typeof useGameStore.getState>['sendGameAction'];
  returnToRoomLobby: () => Promise<void>;
  leaveRoom: () => Promise<void>;
}

interface CenterBanner {
  id: string;
  title: string;
  subtitle?: string;
  tone: 'damage' | 'heal' | 'skill' | 'turn';
}

function ActiveBattleTable({
  game,
  me,
  isHost,
  roomInfo,
  sendGameAction,
  returnToRoomLobby,
  leaveRoom,
}: ActiveBattleTableProps) {
  const [selectedCardIds, setSelectedCardIds] = useState<string[]>([]);
  const [selectedTargetIds, setSelectedTargetIds] = useState<string[]>([]);
  const [activeSkillMode, setActiveSkillMode] = useState<string | null>(null);
  const [asCardKey, setAsCardKey] = useState<string | null>(null);
  const [showLogs, setShowLogs] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [showSkillInfo, setShowSkillInfo] = useState(false);

  // Real-time non-blocking Combat VFX state
  const [seatVfx, setSeatVfx] = useState<Record<string, SeatVfxEvent | null>>({});
  const [centerBanner, setCenterBanner] = useState<CenterBanner | null>(null);
  const prevHpRef = useRef<Record<string, number>>({});
  const lastLogIdRef = useRef<string | null>(null);

  // Reset local selection whenever phase, turn, or prompt changes
  useEffect(() => {
    setSelectedCardIds([]);
    setSelectedTargetIds([]);
    setActiveSkillMode(null);
    setAsCardKey(null);
  }, [game.currentTurnSeat, game.phase, game.pendingPrompt?.id, game.stage]);

  // Detect HP deltas for damage shake & heal floating numbers
  useEffect(() => {
    const prev = prevHpRef.current;
    const nextVfx: Record<string, SeatVfxEvent> = {};
    let changed = false;

    for (const p of game.players) {
      const oldHp = prev[p.playerId];
      if (typeof oldHp === 'number' && oldHp !== p.hp) {
        const diff = p.hp - oldHp;
        nextVfx[p.playerId] = {
          id: `hp_${p.playerId}_${Date.now()}`,
          kind: diff < 0 ? 'damage' : 'heal',
          text: diff < 0 ? `${diff}` : `+${diff}`,
        };
        changed = true;
      }
      prev[p.playerId] = p.hp;
    }

    if (changed) {
      setSeatVfx((curr) => ({ ...curr, ...nextVfx }));
      const timer = window.setTimeout(() => {
        setSeatVfx((curr) => {
          const copy = { ...curr };
          for (const k of Object.keys(nextVfx)) {
            if (copy[k]?.id === nextVfx[k].id) copy[k] = null;
          }
          return copy;
        });
      }, 1450);
      return () => window.clearTimeout(timer);
    }
  }, [game.players]);

  // Detect new battle logs for skill & combat callout banners
  useEffect(() => {
    const latest = game.logs[game.logs.length - 1];
    if (!latest || latest.id === lastLogIdRef.current) return;
    lastLogIdRef.current = latest.id;

    let banner: CenterBanner | null = null;
    if (latest.type === 'skill') {
      const match = latest.text.match(/「([^」]+)」/);
      banner = {
        id: latest.id,
        title: match ? `发动 · ${match[1]}` : '武将技能触发',
        subtitle: latest.text,
        tone: 'skill',
      };
      if (latest.actorId) {
        const vfxItem: SeatVfxEvent = {
          id: `sk_${latest.id}`,
          kind: 'skill',
          text: match ? match[1] : '技能',
        };
        setSeatVfx((curr) => ({ ...curr, [latest.actorId!]: vfxItem }));
        window.setTimeout(() => {
          setSeatVfx((curr) =>
            curr[latest.actorId!]?.id === vfxItem.id
              ? { ...curr, [latest.actorId!]: null }
              : curr,
          );
        }, 1450);
      }
    } else if (latest.type === 'action' && latest.card) {
      if (['nanman', 'wanjian', 'juedou', 'taoyuan', 'wugu', 'wuzhong'].includes(latest.card.key)) {
        banner = {
          id: latest.id,
          title: `【${latest.card.name}】`,
          subtitle: latest.text,
          tone: latest.card.key === 'taoyuan' ? 'heal' : 'skill',
        };
      }
    } else if (latest.type === 'death') {
      banner = {
        id: latest.id,
        title: '武将阵亡',
        subtitle: latest.text,
        tone: 'damage',
      };
    }

    if (banner) {
      setCenterBanner(banner);
      const t = window.setTimeout(() => {
        setCenterBanner((curr) => (curr?.id === banner!.id ? null : curr));
      }, 1850);
      return () => window.clearTimeout(t);
    }
  }, [game.logs]);

  const myHand = me.hand ?? [];
  const prompt = game.pendingPrompt;
  const isMyPrompt = Boolean(prompt && prompt.targetPlayerId === game.myPlayerId);
  const isMyPlayTurn =
    game.stage === 'playing' &&
    !prompt &&
    game.currentTurnSeat === game.mySeatIndex &&
    game.phase === 'play' &&
    me.alive;

  // Clockwise 4 opponents:
  // [0] = Right Flank (下家, seat+1)
  // [1] = Top-Right Far (seat+2)
  // [2] = Top-Left Far (seat+3)
  // [3] = Left Flank (上家, seat+4)
  const opponents = useMemo(() => {
    const list: ClientPlayerView[] = [];
    for (let offset = 1; offset < game.players.length; offset++) {
      const idx = (game.mySeatIndex + offset) % game.players.length;
      list.push(game.players[idx]);
    }
    return list;
  }, [game.players, game.mySeatIndex]);

  const rightFlank = opponents[0];
  const topRight = opponents[1];
  const topLeft = opponents[2];
  const leftFlank = opponents[3];

  const attackRange = me.equips.weapon?.attackRange ?? 1;
  const unlimitedSlash =
    hasSkill(me, 'paoxiao') || me.equips.weapon?.key === 'zhuge';

  const isCardEligible = (card: CardInstance): boolean => {
    if (isMyPrompt && prompt) {
      if (prompt.type === 'discard_cards') return true;
      if (prompt.type === 'respond_dodge' || prompt.type === 'respond_wanjian') {
        return (
          card.key === 'dodge' ||
          (hasSkill(me, 'qingguo') && isBlack(card)) ||
          (hasSkill(me, 'longdan') && card.key === 'slash')
        );
      }
      if (prompt.type === 'respond_duel' || prompt.type === 'respond_nanman') {
        return (
          card.key === 'slash' ||
          (hasSkill(me, 'wusheng') && isRed(card)) ||
          (hasSkill(me, 'longdan') && card.key === 'dodge')
        );
      }
      if (prompt.type === 'respond_peach') {
        const outOfTurn = game.currentTurnSeat !== game.mySeatIndex;
        return card.key === 'peach' || (outOfTurn && hasSkill(me, 'jijiu') && isRed(card));
      }
      if (prompt.type === 'respond_nullification') {
        return card.key === 'wuxie';
      }
      return false;
    }

    if (!isMyPlayTurn) return false;
    if (
      activeSkillMode === 'zhiheng' ||
      activeSkillMode === 'rende' ||
      activeSkillMode === 'qingnang' ||
      activeSkillMode === 'lijian'
    ) {
      return true;
    }
    if (activeSkillMode === 'fanjian') return false;
    if (card.key === 'dodge') {
      return hasSkill(me, 'longdan') || (hasSkill(me, 'wusheng') && isRed(card));
    }
    if (card.key === 'wuxie') {
      return (hasSkill(me, 'wusheng') && isRed(card)) || (hasSkill(me, 'qixi') && isBlack(card));
    }
    return true;
  };

  const primaryCard =
    selectedCardIds.length === 1
      ? myHand.find((c) => c.id === selectedCardIds[0]) ?? null
      : null;

  const effectiveKey = asCardKey || primaryCard?.key || null;

  const targetRequirement = useMemo(() => {
    if (!isMyPlayTurn) return { needed: 0, allowSelf: false };
    if (activeSkillMode === 'rende' || activeSkillMode === 'fanjian') {
      return { needed: 1, allowSelf: false };
    }
    if (activeSkillMode === 'qingnang') {
      return { needed: 1, allowSelf: true };
    }
    if (activeSkillMode === 'lijian') {
      return { needed: 2, allowSelf: false };
    }
    if (!effectiveKey) return { needed: 0, allowSelf: false };
    if (['slash', 'guohe', 'shunshou', 'juedou', 'lebusishu'].includes(effectiveKey)) {
      return { needed: 1, allowSelf: false };
    }
    return { needed: 0, allowSelf: false };
  }, [isMyPlayTurn, activeSkillMode, effectiveKey]);

  const isTargetValid = (target: ClientPlayerView): boolean => {
    if (!target.alive || targetRequirement.needed === 0) return false;
    if (target.playerId === me.playerId && !targetRequirement.allowSelf) return false;

    if (activeSkillMode === 'qingnang') return target.hp < target.maxHp;
    if (activeSkillMode === 'lijian') return target.general?.gender === 'male';
    if (activeSkillMode === 'rende' || activeSkillMode === 'fanjian') {
      return target.playerId !== me.playerId;
    }

    if (effectiveKey === 'slash') {
      if (me.slashUsedThisTurn >= 1 && !unlimitedSlash) return false;
      if (hasSkill(target, 'kongcheng') && target.handCount === 0) return false;
      return computeDistance(game.players, me.playerId, target.playerId) <= attackRange;
    }
    if (effectiveKey === 'shunshou') {
      const hasAny =
        target.handCount > 0 ||
        Boolean(
          target.equips.weapon ||
            target.equips.armor ||
            target.equips.plusHorse ||
            target.equips.minusHorse ||
            target.judgeZone.length,
        );
      return hasAny && computeDistance(game.players, me.playerId, target.playerId) <= 1;
    }
    if (effectiveKey === 'guohe') {
      return (
        target.handCount > 0 ||
        Boolean(
          target.equips.weapon ||
            target.equips.armor ||
            target.equips.plusHorse ||
            target.equips.minusHorse ||
            target.judgeZone.length,
        )
      );
    }
    if (effectiveKey === 'juedou') {
      return !(hasSkill(target, 'kongcheng') && target.handCount === 0);
    }
    if (effectiveKey === 'lebusishu') {
      return !target.judgeZone.some((z) => z.key === 'lebusishu');
    }
    return false;
  };

  const handleCardClick = (card: CardInstance) => {
    if (!isCardEligible(card)) return;
    setAsCardKey(null);

    const multiMax =
      isMyPrompt && prompt?.type === 'discard_cards'
        ? prompt.maxCards ?? 1
        : activeSkillMode === 'zhiheng' || activeSkillMode === 'rende'
          ? myHand.length
          : 1;

    if (multiMax > 1) {
      setSelectedCardIds((prev) => {
        if (prev.includes(card.id)) return prev.filter((id) => id !== card.id);
        if (prev.length >= multiMax) return [...prev.slice(1), card.id];
        return [...prev, card.id];
      });
      return;
    }

    setSelectedCardIds((prev) => (prev[0] === card.id ? [] : [card.id]));
    setSelectedTargetIds([]);
  };

  const handleSwipeUpCard = (card: CardInstance) => {
    if (!isCardEligible(card)) return;
    // Quick swipe-up auto-plays self/AOE/equip cards or single-card prompt responses!
    if (isMyPrompt && prompt && prompt.type !== 'discard_cards') {
      void sendGameAction({
        type: 'respond_prompt',
        cardIds: [card.id],
        promptId: prompt.id,
      });
      return;
    }
    if (
      isMyPlayTurn &&
      !activeSkillMode &&
      ['equip', 'basic', 'trick'].includes(card.category) &&
      (card.category === 'equip' ||
        ['peach', 'wuzhong', 'nanman', 'wanjian', 'taoyuan', 'wugu', 'shandian'].includes(
          card.key,
        ))
    ) {
      if (card.key === 'peach' && me.hp >= me.maxHp) return;
      void sendGameAction({
        type: 'play_card',
        cardIds: [card.id],
      });
      return;
    }
    handleCardClick(card);
  };

  const handleToggleTarget = (playerId: string) => {
    setSelectedTargetIds((prev) => {
      if (prev.includes(playerId)) return prev.filter((id) => id !== playerId);
      if (prev.length >= targetRequirement.needed) {
        return [...prev.slice(1), playerId];
      }
      return [...prev, playerId];
    });
  };

  const canSubmitAction = useMemo(() => {
    if (isMyPrompt && prompt) {
      if (prompt.type === 'discard_cards') {
        return selectedCardIds.length === (prompt.minCards ?? 1);
      }
      return selectedCardIds.length === 1;
    }
    if (!isMyPlayTurn) return false;

    if (activeSkillMode === 'zhiheng') return selectedCardIds.length >= 1;
    if (activeSkillMode === 'rende') {
      return selectedCardIds.length >= 1 && selectedTargetIds.length === 1;
    }
    if (activeSkillMode === 'qingnang') {
      return selectedCardIds.length === 1 && selectedTargetIds.length === 1;
    }
    if (activeSkillMode === 'fanjian') {
      return myHand.length >= 1 && selectedTargetIds.length === 1;
    }
    if (activeSkillMode === 'lijian') {
      return selectedCardIds.length === 1 && selectedTargetIds.length === 2;
    }

    if (!primaryCard || !effectiveKey) return false;
    if (effectiveKey === 'peach' && me.hp >= me.maxHp) return false;
    if (effectiveKey === 'slash' && me.slashUsedThisTurn >= 1 && !unlimitedSlash) return false;
    if (effectiveKey === 'dodge' || effectiveKey === 'wuxie') return false;
    return selectedTargetIds.length === targetRequirement.needed;
  }, [
    isMyPrompt,
    prompt,
    selectedCardIds,
    selectedTargetIds,
    isMyPlayTurn,
    activeSkillMode,
    primaryCard,
    effectiveKey,
    targetRequirement.needed,
    me.hp,
    me.maxHp,
    me.slashUsedThisTurn,
    unlimitedSlash,
    myHand.length,
  ]);

  const handleConfirm = async () => {
    if (isMyPrompt && prompt) {
      if (prompt.type === 'discard_cards') {
        await sendGameAction({
          type: 'discard_cards',
          cardIds: selectedCardIds,
          promptId: prompt.id,
        });
      } else {
        await sendGameAction({
          type: 'respond_prompt',
          cardIds: selectedCardIds,
          promptId: prompt.id,
        });
      }
      setSelectedCardIds([]);
      return;
    }

    if (activeSkillMode) {
      await sendGameAction({
        type: 'use_skill',
        skillId: activeSkillMode,
        cardIds: selectedCardIds,
        targetIds: selectedTargetIds,
      });
      setSelectedCardIds([]);
      setSelectedTargetIds([]);
      setActiveSkillMode(null);
      return;
    }

    if (primaryCard) {
      await sendGameAction({
        type: 'play_card',
        cardIds: [primaryCard.id],
        targetIds: selectedTargetIds,
        choice: asCardKey ? { asCardKey } : undefined,
      });
      setSelectedCardIds([]);
      setSelectedTargetIds([]);
      setAsCardKey(null);
    }
  };

  const activeSkills = (me.general?.skills ?? []).filter((s) => s.type === 'active');
  const latestLog = game.logs[game.logs.length - 1];
  const currentActor = game.players[game.currentTurnSeat];
  const myArt = getGeneralArt(me.general?.id);
  const myKingdom = KINGDOM_BADGE[me.general?.kingdom ?? myArt.kingdom];
  const myVfx = seatVfx[me.playerId] ?? null;

  // Show up to 2 most recently played cards in the center battlefield arena!
  const arenaCards = game.discardTop.slice(-2);

  return (
    <div className="sgs-viewport-h relative flex flex-col overflow-hidden select-none">
      {/* FULL-SCREEN PAINTED THREE KINGDOMS BATTLEFIELD SCENE */}
      <img
        src={BATTLEFIELD_THEMES.chibi.bgUrl}
        alt="三国赤壁战场"
        draggable={false}
        className="absolute inset-0 w-full h-full object-cover pointer-events-none"
      />
      {/* Atmospheric vignette keeping landscape bright in center & HUD crisp at top/bottom */}
      <div className="absolute inset-0 bg-gradient-to-b from-black/42 via-black/12 to-black/78 pointer-events-none" />

      {/* 1. Minimalist Floating Top HUD */}
      <header className="relative z-20 px-2.5 pt-1.5 pb-1 flex items-center justify-between gap-2 safe-pt shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => void leaveRoom()}
            className="sgs-glass px-2 py-1 rounded-lg text-[10.5px] font-semibold text-[#fff3dc] flex items-center gap-1 active:scale-95"
            aria-label="退出房间"
          >
            <LogOut className="w-3 h-3 text-[#ff9f94]" /> 退出
          </button>
          <div className="sgs-glass px-2.5 py-1 rounded-lg flex items-center gap-2 text-[10.5px]">
            <span className="font-bold text-[#ffe08a]">第{game.round}轮</span>
            <span className="text-[#f4ead5]">{PHASE_LABEL[game.phase] || game.phase}</span>
            <span className="text-[#cbb897] font-mono">牌{game.deckCount}</span>
          </div>
          {game.round >= 15 && (
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-lg bg-[#c4281d]/90 border border-[#ffd08a] text-[10px] text-white font-bold animate-pulse shrink-0">
              <Flame className="w-3 h-3" /> 血战+1
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowLogs(true)}
            className="sgs-glass px-2 py-1 rounded-lg text-[10.5px] font-semibold text-[#fff3dc] flex items-center gap-1 active:scale-95"
          >
            <ScrollText className="w-3 h-3 text-[#ffe08a]" /> 战报
          </button>
          <button
            type="button"
            onClick={() => setShowShare(true)}
            className="sgs-glass p-1.5 rounded-lg text-[#ffe08a] active:scale-95"
            aria-label="分享房间"
          >
            <Share2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* 2. RING BATTLEFIELD STAGE (Top 2 Far Opponents + Middle Left/Center-Cards/Right) */}
      <main className="relative z-10 flex-1 min-h-0 flex flex-col justify-between px-2 py-1">
        {/* Top Row: 2 Far Opponents (Seat +3 Left, Seat +2 Right) */}
        <div className="flex items-start justify-around gap-3 pt-0.5">
          {topLeft && (
            <PlayerSeatCard
              player={topLeft}
              variant="far"
              isCurrentTurn={game.currentTurnSeat === topLeft.seatIndex}
              isPromptTarget={prompt?.targetPlayerId === topLeft.playerId}
              isSelectable={isTargetValid(topLeft)}
              isSelectedTarget={selectedTargetIds.includes(topLeft.playerId)}
              distance={computeDistance(game.players, me.playerId, topLeft.playerId)}
              vfx={seatVfx[topLeft.playerId] ?? null}
              onSelect={() => handleToggleTarget(topLeft.playerId)}
            />
          )}
          {topRight && (
            <PlayerSeatCard
              player={topRight}
              variant="far"
              isCurrentTurn={game.currentTurnSeat === topRight.seatIndex}
              isPromptTarget={prompt?.targetPlayerId === topRight.playerId}
              isSelectable={isTargetValid(topRight)}
              isSelectedTarget={selectedTargetIds.includes(topRight.playerId)}
              distance={computeDistance(game.players, me.playerId, topRight.playerId)}
              vfx={seatVfx[topRight.playerId] ?? null}
              onSelect={() => handleToggleTarget(topRight.playerId)}
            />
          )}
        </div>

        {/* Middle Ring: Left Flank Seat + CENTRAL ILLUSTRATED PLAYED CARDS + Right Flank Seat */}
        <div className="flex items-center justify-between gap-1 my-auto">
          {leftFlank && (
            <PlayerSeatCard
              player={leftFlank}
              variant="flank"
              isCurrentTurn={game.currentTurnSeat === leftFlank.seatIndex}
              isPromptTarget={prompt?.targetPlayerId === leftFlank.playerId}
              isSelectable={isTargetValid(leftFlank)}
              isSelectedTarget={selectedTargetIds.includes(leftFlank.playerId)}
              distance={computeDistance(game.players, me.playerId, leftFlank.playerId)}
              vfx={seatVfx[leftFlank.playerId] ?? null}
              onSelect={() => handleToggleTarget(leftFlank.playerId)}
            />
          )}

          {/* Center Battlefield Arena: Real Played Cards + Live Action Bubble */}
          <div className="flex-1 min-w-0 flex flex-col items-center justify-center gap-1.5 px-1">
            {arenaCards.length > 0 ? (
              <div className="flex items-center justify-center gap-1.5">
                {arenaCards.map((c) => (
                  <div key={c.id} className="animate-card-pop">
                    <CardTile card={c} size="arena" />
                  </div>
                ))}
              </div>
            ) : (
              <div className="sgs-glass rounded-xl px-3 py-2 text-center">
                <div className="font-serif-cn text-xs font-bold text-[#ffe08a]">
                  五人身份场
                </div>
                <div className="text-[10px] text-[#e8d9be] mt-0.5">战鼓已擂响</div>
              </div>
            )}

            {/* Compact Live Log Pill */}
            <div className="max-w-[178px] rounded-full bg-black/62 border border-[#e6be73]/35 px-2.5 py-1 text-center backdrop-blur-xs">
              <p
                key={latestLog?.id}
                className={`text-[10px] leading-tight line-clamp-2 ${
                  latestLog?.type === 'damage'
                    ? 'text-[#ff9c94] font-semibold'
                    : latestLog?.type === 'heal'
                      ? 'text-emerald-300 font-semibold'
                      : latestLog?.type === 'skill'
                        ? 'text-[#ffe08a] font-semibold'
                        : 'text-[#f7eedc]'
                }`}
              >
                {latestLog?.text || '请出牌'}
              </p>
            </div>
          </div>

          {rightFlank && (
            <PlayerSeatCard
              player={rightFlank}
              variant="flank"
              isCurrentTurn={game.currentTurnSeat === rightFlank.seatIndex}
              isPromptTarget={prompt?.targetPlayerId === rightFlank.playerId}
              isSelectable={isTargetValid(rightFlank)}
              isSelectedTarget={selectedTargetIds.includes(rightFlank.playerId)}
              distance={computeDistance(game.players, me.playerId, rightFlank.playerId)}
              vfx={seatVfx[rightFlank.playerId] ?? null}
              onSelect={() => handleToggleTarget(rightFlank.playerId)}
            />
          )}
        </div>

        {/* Dramatic Skill / Trick / Death Banner Overlay */}
        {centerBanner && (
          <div
            key={centerBanner.id}
            className="absolute inset-x-4 top-[44%] -translate-y-1/2 z-30 pointer-events-none flex justify-center"
          >
            <div
              className={`animate-skill-banner px-5 py-2 rounded-2xl border-2 shadow-2xl text-center backdrop-blur-sm ${
                centerBanner.tone === 'damage'
                  ? 'bg-gradient-to-r from-[#5e120d]/92 via-[#991f17]/95 to-[#5e120d]/92 border-[#ff8f7d]'
                  : centerBanner.tone === 'heal'
                    ? 'bg-gradient-to-r from-[#12422d]/92 via-[#237551]/95 to-[#12422d]/92 border-[#8ff2c0]'
                    : 'bg-gradient-to-r from-[#38230c]/92 via-[#7a4b15]/95 to-[#38230c]/92 border-[#ffe08a]'
              }`}
            >
              <div className="font-serif-cn text-lg font-black tracking-wider text-[#fff7e0] text-shadow-strong">
                {centerBanner.title}
              </div>
            </div>
          </div>
        )}

        {/* Wugu Card Picker Modal Overlay */}
        {isMyPrompt && prompt?.type === 'wugu_choose' && prompt.candidateCards && (
          <div className="absolute inset-x-3 top-1/2 -translate-y-1/2 z-30">
            <div className="sgs-panel rounded-2xl p-3.5 space-y-2.5 shadow-2xl">
              <div className="text-xs font-bold text-[#ffe08a] text-center">
                【五谷丰登】点选 1 张牌收入手牌
              </div>
              <div className="flex items-center justify-center gap-2 overflow-x-auto py-1">
                {prompt.candidateCards.map((c) => (
                  <CardTile
                    key={c.id}
                    card={c}
                    size="compact"
                    highlight
                    onClick={() => {
                      void sendGameAction({
                        type: 'respond_prompt',
                        cardIds: [c.id],
                        promptId: prompt.id,
                      });
                    }}
                  />
                ))}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* 3. FLOATING ACTION & SKILL CONTROL BAR (Right above Hand & Self Portrait) */}
      <section className="relative z-20 px-2.5 pb-1.5 shrink-0 space-y-1">
        {/* Selected card description + skill conversion toggles */}
        {primaryCard && (
          <div className="sgs-glass rounded-xl px-2.5 py-1 text-[10.5px] text-[#f5e7cb] flex items-center justify-between gap-2">
            <span className="line-clamp-1 flex-1">
              <strong className="text-[#ffe08a]">【{primaryCard.name}】</strong>
              {primaryCard.description}
            </span>
            <div className="flex gap-1 shrink-0">
              {isMyPlayTurn &&
                hasSkill(me, 'wusheng') &&
                isRed(primaryCard) &&
                primaryCard.key !== 'slash' && (
                  <button
                    type="button"
                    onClick={() => setAsCardKey(asCardKey === 'slash' ? null : 'slash')}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      asCardKey === 'slash'
                        ? 'bg-[#c93b2f] text-white'
                        : 'bg-[#d4a857]/30 text-[#ffe08a]'
                    }`}
                  >
                    武圣当杀
                  </button>
                )}
              {isMyPlayTurn && hasSkill(me, 'longdan') && primaryCard.key === 'dodge' && (
                <button
                  type="button"
                  onClick={() => setAsCardKey(asCardKey === 'slash' ? null : 'slash')}
                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                    asCardKey === 'slash'
                      ? 'bg-[#c93b2f] text-white'
                      : 'bg-[#d4a857]/30 text-[#ffe08a]'
                  }`}
                >
                  龙胆当杀
                </button>
              )}
              {isMyPlayTurn &&
                hasSkill(me, 'qixi') &&
                isBlack(primaryCard) &&
                primaryCard.key !== 'guohe' && (
                  <button
                    type="button"
                    onClick={() => setAsCardKey(asCardKey === 'guohe' ? null : 'guohe')}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      asCardKey === 'guohe'
                        ? 'bg-[#2a547e] text-white'
                        : 'bg-[#d4a857]/30 text-[#ffe08a]'
                    }`}
                  >
                    奇袭拆桥
                  </button>
                )}
            </div>
          </div>
        )}

        {/* Contextual Controls: Response Prompt vs Play Turn vs Waiting */}
        {isMyPrompt && prompt && prompt.type !== 'wugu_choose' ? (
          <div className="rounded-xl bg-[#541812]/92 border border-[#ffe08a] px-2.5 py-2 space-y-1.5 shadow-xl backdrop-blur-xs">
            <div className="text-[11px] font-bold text-[#ffebb8] text-center">
              {prompt.promptText}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!canSubmitAction}
                onClick={() => void handleConfirm()}
                className="sgs-btn-primary flex-1 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1 disabled:opacity-40"
              >
                <Check className="w-3.5 h-3.5" />
                {prompt.type === 'discard_cards'
                  ? `确认弃牌 (${selectedCardIds.length}/${prompt.minCards})`
                  : '确认打出'}
              </button>
              {prompt.type !== 'discard_cards' && (
                <button
                  type="button"
                  onClick={() =>
                    void sendGameAction({
                      type: 'pass_prompt',
                      promptId: prompt.id,
                    })
                  }
                  className="sgs-btn-ghost px-4 py-2 rounded-xl text-xs font-semibold"
                >
                  放弃
                </button>
              )}
            </div>
          </div>
        ) : isMyPlayTurn ? (
          <div className="flex items-center gap-1.5">
            {/* Active Skill Pills */}
            {activeSkills.map((sk) => {
              const used = sk.id !== 'rende' && (me.skillUsedThisTurn[sk.id] ?? 0) >= 1;
              const active = activeSkillMode === sk.id;
              return (
                <button
                  key={sk.id}
                  type="button"
                  disabled={used}
                  onClick={() => {
                    setSelectedCardIds([]);
                    setSelectedTargetIds([]);
                    setAsCardKey(null);
                    setActiveSkillMode(active ? null : sk.id);
                  }}
                  className={`px-2.5 py-2 rounded-xl text-[11px] font-bold flex items-center gap-1 shrink-0 border transition ${
                    active
                      ? 'bg-[#ffe08a] text-[#1c120a] border-white'
                      : 'sgs-glass text-[#ffe08a]'
                  } disabled:opacity-35`}
                >
                  <Sparkles className="w-3 h-3" /> {sk.name}
                </button>
              );
            })}

            {activeSkillMode === 'qingnang' && me.hp < me.maxHp && (
              <button
                type="button"
                onClick={() => handleToggleTarget(me.playerId)}
                className={`px-2 py-2 rounded-xl text-[10.5px] font-bold shrink-0 border ${
                  selectedTargetIds.includes(me.playerId)
                    ? 'bg-emerald-600 text-white border-emerald-200'
                    : 'bg-emerald-950/80 text-emerald-200 border-emerald-400/50'
                }`}
              >
                治自己
              </button>
            )}

            <button
              type="button"
              disabled={!canSubmitAction}
              onClick={() => void handleConfirm()}
              className="sgs-btn-primary flex-1 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1 disabled:opacity-45 truncate"
            >
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {activeSkillMode
                  ? `发动(${selectedCardIds.length}牌/${selectedTargetIds.length}目标)`
                  : targetRequirement.needed > 0 && selectedTargetIds.length < targetRequirement.needed
                    ? `点选上方目标`
                    : primaryCard
                      ? `出【${asCardKey === 'slash' ? '杀' : asCardKey === 'guohe' ? '拆桥' : primaryCard.name}】`
                      : '选牌或上滑出牌'}
              </span>
            </button>

            {(selectedCardIds.length > 0 || activeSkillMode) && (
              <button
                type="button"
                onClick={() => {
                  setSelectedCardIds([]);
                  setSelectedTargetIds([]);
                  setActiveSkillMode(null);
                  setAsCardKey(null);
                }}
                className="sgs-btn-ghost px-2.5 py-2 rounded-xl text-xs font-semibold shrink-0"
              >
                取消
              </button>
            )}

            <button
              type="button"
              onClick={() => void sendGameAction({ type: 'end_play_phase' })}
              className="sgs-btn-gold px-3 py-2 rounded-xl text-xs font-extrabold shrink-0"
            >
              结束
            </button>
          </div>
        ) : (
          <div className="sgs-glass rounded-xl py-1.5 px-3 text-center text-[11px] text-[#f4ead5]">
            {prompt
              ? `等待【${game.players.find((p) => p.playerId === prompt.targetPlayerId)?.general?.name ?? '玩家'}】响应...`
              : `当前回合：【${currentActor?.general?.name ?? currentActor?.nickname}】行动中...`}
          </div>
        )}
      </section>

      {/* 4. COMMERCIAL BOTTOM DOCK: Left 68% Large Hand Tray + Right 32% Prominent Self Portrait */}
      <section className="relative z-20 bg-gradient-to-t from-[#0b0806]/96 via-[#17110d]/92 to-[#211812]/80 border-t border-[#e0b45c]/50 px-2 pt-1.5 pb-1.5 safe-pb shrink-0">
        <div className="flex items-end gap-2">
          {/* LEFT: Scrollable / Overlapping Hand Cards + Self Equip Strip */}
          <div className="flex-1 min-w-0 flex flex-col">
            {/* Compact Self Equips & Judge Strip above Hand */}
            <div className="flex items-center gap-1 mb-1 min-h-[18px] overflow-x-auto no-scrollbar">
              <span className="px-1.5 py-[1px] rounded bg-[#d4a857]/20 border border-[#e6be73]/40 text-[9.5px] font-bold text-[#ffe08a] shrink-0">
                手牌 {myHand.length}
              </span>
              {me.equips.weapon && (
                <span className="inline-flex items-center gap-0.5 px-1.5 py-[1px] rounded bg-[#69261f]/90 border border-[#f5c26b]/45 text-[9.5px] text-[#ffe8d6] shrink-0">
                  <Sword className="w-2.5 h-2.5" /> {me.equips.weapon.name}
                </span>
              )}
              {me.equips.armor && (
                <span className="inline-flex items-center gap-0.5 px-1.5 py-[1px] rounded bg-[#1d4469]/90 border border-sky-300/45 text-[9.5px] text-sky-100 shrink-0">
                  <Shield className="w-2.5 h-2.5" /> {me.equips.armor.name}
                </span>
              )}
              {me.equips.plusHorse && (
                <span className="px-1.5 py-[1px] rounded bg-emerald-900/90 text-[9.5px] text-emerald-100 shrink-0">
                  +1马
                </span>
              )}
              {me.equips.minusHorse && (
                <span className="px-1.5 py-[1px] rounded bg-orange-900/90 text-[9.5px] text-orange-100 shrink-0">
                  -1马
                </span>
              )}
              {me.judgeZone.map((j) => (
                <span
                  key={j.id}
                  className="inline-flex items-center gap-0.5 px-1.5 py-[1px] rounded bg-amber-600/95 text-[9.5px] text-white font-bold shrink-0"
                >
                  <Zap className="w-2.5 h-2.5" /> {j.name}
                </span>
              ))}
            </div>

            {/* Hand Cards Fan */}
            <div className="flex items-end overflow-x-auto no-scrollbar pt-4 pb-0.5 px-0.5 min-h-[132px]">
              {myHand.length === 0 ? (
                <div className="w-full h-[112px] rounded-xl border border-dashed border-[#e0b45c]/30 bg-black/25 flex items-center justify-center text-xs text-[#a99779]">
                  {hasSkill(me, 'kongcheng') ? '空城计生效中（无手牌）' : '当前暂无手牌'}
                </div>
              ) : (
                myHand.map((card) => {
                  const eligible = isCardEligible(card);
                  const selected = selectedCardIds.includes(card.id);
                  return (
                    <CardTile
                      key={card.id}
                      card={card}
                      size="hand"
                      overlapped={myHand.length >= 4}
                      selected={selected}
                      disabled={!eligible}
                      highlight={isMyPrompt && eligible}
                      onClick={() => handleCardClick(card)}
                      onSwipeUp={() => handleSwipeUpCard(card)}
                    />
                  );
                })
              )}
            </div>
          </div>

          {/* RIGHT: Prominent Large Self General Portrait Card (Tap to view full skill details!) */}
          <div className="shrink-0 flex flex-col items-center relative">
            <button
              type="button"
              onClick={() => setShowSkillInfo(true)}
              className={`relative w-[104px] h-[144px] rounded-xl overflow-hidden border-2 transition-all ${
                !me.alive
                  ? 'border-stone-600 grayscale brightness-55'
                  : isMyPlayTurn || isMyPrompt
                    ? 'border-[#5ef29e] shadow-[0_0_20px_rgba(94,242,158,0.6)]'
                    : 'border-[#e6be73] shadow-[0_8px_20px_rgba(0,0,0,0.65)]'
              } ${myVfx?.kind === 'damage' ? 'animate-damage-shake' : ''}`}
            >
              <img
                src={myArt.portraitUrl}
                alt={me.general?.name ?? me.nickname}
                draggable={false}
                className="absolute inset-0 w-full h-full object-cover object-top"
              />
              <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-transparent to-black/82 pointer-events-none" />

              {/* Left Kingdom + Vertical Calligraphy Name */}
              <div className="absolute top-1.5 left-1.5 flex flex-col items-center gap-0.5 z-10">
                <span
                  className={`w-[18px] h-[18px] rounded-full border text-[9.5px] font-black flex items-center justify-center shadow ${myKingdom.cls}`}
                >
                  {myKingdom.label}
                </span>
                <span className="vertical-cn font-serif-cn text-[13px] font-bold text-[#fff8e6] text-shadow-strong leading-none">
                  {me.general?.name ?? me.nickname}
                </span>
              </div>

              {/* Top-Right Secret Identity Seal */}
              <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-gradient-to-b from-[#f5cf6e] to-[#b57e1f] border border-[#fff0b8] text-[#1c1106] text-[9.5px] font-black shadow z-10">
                {ID_LABEL[game.myIdentity]}
              </span>

              {/* Bottom HP Jade Beads + Skill Tap Hint */}
              <div className="absolute inset-x-0 bottom-0 px-1.5 pb-1.5 pt-2 flex flex-col gap-1 z-10">
                <div className="flex items-center justify-center gap-1">
                  {Array.from({ length: me.maxHp }).map((_, i) => (
                    <span
                      key={i}
                      className={`w-[11px] h-[11px] rounded-full border ${
                        i < me.hp
                          ? me.hp <= 1
                            ? 'bg-[#e6392e] border-[#ffb4ad] shadow-[0_0_6px_#ff4d42]'
                            : 'bg-[#3bc476] border-[#b5f7d0]'
                          : 'bg-black/60 border-white/25'
                      }`}
                    />
                  ))}
                </div>
                <div className="text-[9px] text-center font-semibold text-[#ffe08a] bg-black/55 rounded py-[1px]">
                  点击看技能 · {me.seatIndex + 1}号位
                </div>
              </div>

              {/* Self Floating Damage / Heal VFX */}
              {myVfx && (
                <div
                  key={myVfx.id}
                  className={`absolute left-1/2 top-1/2 z-30 pointer-events-none animate-float-combat font-serif-cn font-black text-shadow-strong ${
                    myVfx.kind === 'damage'
                      ? 'text-2xl text-[#ff4d3d]'
                      : myVfx.kind === 'heal'
                        ? 'text-xl text-[#5ef29e]'
                        : 'text-xs px-2 py-0.5 rounded-full bg-[#b83227]/95 border border-[#ffe08a] text-[#fff6d6]'
                  }`}
                >
                  {myVfx.text}
                </div>
              )}
            </button>

            {game.myIdentity === 'lord' && (
              <Crown className="w-4 h-4 text-[#ffe08a] drop-shadow absolute -top-2 left-0 z-20" />
            )}
          </div>
        </div>
      </section>

      {/* Modals: Battle Log Drawer */}
      {showLogs && (
        <div
          className="fixed inset-0 z-50 bg-black/72 flex items-end justify-center p-3"
          onClick={() => setShowLogs(false)}
        >
          <div
            className="sgs-panel w-full max-w-md max-h-[68dvh] rounded-2xl p-4 flex flex-col safe-pb"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-serif-cn text-base font-bold text-[#ffe08a]">实时战报记录</h3>
              <button onClick={() => setShowLogs(false)} className="p-1 text-[#cbb897]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto space-y-2 text-xs">
              {game.logs.map((l) => (
                <div
                  key={l.id}
                  className={`leading-relaxed ${
                    l.type === 'damage'
                      ? 'text-red-300'
                      : l.type === 'heal'
                        ? 'text-emerald-300'
                        : l.type === 'skill'
                          ? 'text-[#ffe08a]'
                          : l.type === 'system'
                            ? 'text-[#e0b45c] font-semibold'
                            : 'text-[#efe2c8]'
                  }`}
                >
                  {l.text}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modals: Detailed General & Skill Inspector */}
      {showSkillInfo && me.general && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setShowSkillInfo(false)}
        >
          <div
            className="sgs-panel w-full max-w-sm rounded-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative h-44 bg-black/50">
              <img
                src={myArt.portraitUrl}
                alt={me.general.name}
                className="w-full h-full object-cover object-top"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#1a130e] via-transparent to-black/40" />
              <button
                onClick={() => setShowSkillInfo(false)}
                className="absolute right-3 top-3 p-1.5 rounded-full bg-black/55 text-[#f4ead5]"
              >
                <X className="w-4 h-4" />
              </button>
              <div className="absolute bottom-3 left-4 right-4">
                <div className="flex items-center gap-2">
                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${myKingdom.cls}`}>
                    {myKingdom.label}
                  </span>
                  <h3 className="font-serif-cn text-xl font-bold text-[#fff5df] text-shadow-strong">
                    {me.general.name} · <span className="text-sm text-[#ffe08a]">{me.general.title}</span>
                  </h3>
                </div>
                <p className="text-[11px] text-[#e0d0b4] mt-0.5">{myArt.lore}</p>
              </div>
            </div>

            <div className="p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs text-[#cbb897]">
                <span>身份：{ID_LABEL[game.myIdentity]}</span>
                <span>
                  体力：{me.hp}/{me.maxHp} · 攻击范围：{attackRange}
                </span>
              </div>

              <div className="space-y-2">
                {me.general.skills.map((sk) => {
                  const used =
                    sk.type === 'active' &&
                    sk.id !== 'rende' &&
                    (me.skillUsedThisTurn[sk.id] ?? 0) >= 1;
                  const statusLabel =
                    sk.type === 'passive'
                      ? '锁定/常驻生效'
                      : sk.type === 'trigger'
                        ? '满足时机自动触发'
                        : used
                          ? '本回合已发动'
                          : isMyPlayTurn
                            ? '当前可发动'
                            : '出牌阶段可发动';
                  return (
                    <div
                      key={sk.id}
                      className="rounded-xl bg-black/40 border border-[#e0b45c]/30 p-3 text-xs leading-relaxed text-[#f2e4c9]"
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-bold text-[#ffe08a]">【{sk.name}】</span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                            statusLabel === '当前可发动'
                              ? 'bg-emerald-700/80 text-emerald-100'
                              : 'bg-white/10 text-[#cbb897]'
                          }`}
                        >
                          {statusLabel}
                        </span>
                      </div>
                      <p>{sk.description}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {showShare && roomInfo && (
        <ShareModal
          roomCode={roomInfo.code}
          roomName={roomInfo.name}
          playerCount={roomInfo.playerCount}
          hasPassword={roomInfo.hasPassword}
          onClose={() => setShowShare(false)}
        />
      )}

      {game.stage === 'finished' && (
        <VictoryModal
          game={game}
          isHost={isHost}
          onReturnLobby={() => void returnToRoomLobby()}
          onLeave={() => void leaveRoom()}
        />
      )}
    </div>
  );
}
