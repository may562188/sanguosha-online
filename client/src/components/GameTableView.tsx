import { useMemo, useState, useEffect } from 'react';
import {
  BookOpen,
  Check,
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
} from '../../../shared/src/types';
import { useGameStore } from '../store/useGameStore';
import { CardTile } from './CardTile';
import { GeneralSelectModal } from './GeneralSelectModal';
import { PlayerSeatCard } from './PlayerSeatCard';
import { ShareModal } from './ShareModal';
import { VictoryModal } from './VictoryModal';

const PHASE_LABEL: Record<string, string> = {
  prepare: '准备阶段',
  judge: '判定阶段',
  draw: '摸牌阶段',
  play: '出牌阶段',
  discard: '弃牌阶段',
  end: '结束阶段',
};

const ID_LABEL: Record<Identity, string> = {
  lord: '主公',
  loyalist: '忠臣',
  rebel: '反贼',
  renegade: '内奸',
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
          <div className="font-serif-cn text-lg font-bold text-[#f3ce83]">正在同步座位信息...</div>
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

  // Reset local selection whenever phase, turn, or prompt changes
  useEffect(() => {
    setSelectedCardIds([]);
    setSelectedTargetIds([]);
    setActiveSkillMode(null);
    setAsCardKey(null);
  }, [game.currentTurnSeat, game.phase, game.pendingPrompt?.id, game.stage]);

  const myHand = me.hand ?? [];
  const prompt = game.pendingPrompt;
  const isMyPrompt = Boolean(prompt && prompt.targetPlayerId === game.myPlayerId);
  const isMyPlayTurn =
    game.stage === 'playing' &&
    !prompt &&
    game.currentTurnSeat === game.mySeatIndex &&
    game.phase === 'play' &&
    me.alive;

  // Order the 4 other seats clockwise starting from next seat
  const opponents = useMemo(() => {
    const list: ClientPlayerView[] = [];
    for (let offset = 1; offset < game.players.length; offset++) {
      const idx = (game.mySeatIndex + offset) % game.players.length;
      list.push(game.players[idx]);
    }
    return list;
  }, [game.players, game.mySeatIndex]);

  const attackRange = me.equips.weapon?.attackRange ?? 1;
  const unlimitedSlash =
    hasSkill(me, 'paoxiao') || me.equips.weapon?.key === 'zhuge';

  // Determine card eligibility for current prompt or play phase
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
    if (activeSkillMode === 'zhiheng' || activeSkillMode === 'rende' || activeSkillMode === 'qingnang' || activeSkillMode === 'lijian') {
      return true;
    }
    if (activeSkillMode === 'fanjian') return false;
    if (card.key === 'dodge') return hasSkill(me, 'longdan') || (hasSkill(me, 'wusheng') && isRed(card));
    if (card.key === 'wuxie') return (hasSkill(me, 'wusheng') && isRed(card)) || (hasSkill(me, 'qixi') && isBlack(card));
    return true;
  };

  const primaryCard =
    selectedCardIds.length === 1
      ? myHand.find((c) => c.id === selectedCardIds[0]) ?? null
      : null;

  const effectiveKey = asCardKey || primaryCard?.key || null;

  // Determine how many targets are needed & which opponents are valid targets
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

    if (activeSkillMode === 'qingnang') {
      return target.hp < target.maxHp;
    }
    if (activeSkillMode === 'lijian') {
      return target.general?.gender === 'male';
    }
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

    // Multi-card modes: discard_cards, zhiheng, rende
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
    me?.hp,
    me?.maxHp,
    me?.slashUsedThisTurn,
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

  return (
    <div className="sgs-viewport-h sgs-bg flex flex-col overflow-hidden select-none">
      {/* 1. Compact Top Status Bar */}
      <header className="px-3 pt-2 pb-1.5 flex items-center justify-between gap-2 bg-black/35 border-b border-[#d4a857]/20 safe-pt shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="px-2 py-0.5 rounded bg-[#b83227]/85 text-[11px] font-bold text-white shrink-0">
            第{game.round}轮
          </span>
          <span className="text-[11px] text-[#e6be73] font-semibold truncate">
            {PHASE_LABEL[game.phase] || game.phase}
          </span>
          <span className="text-[10px] text-[#9b896d] font-mono shrink-0">
            牌堆 {game.deckCount}
          </span>
          {game.round >= 15 && (
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-red-600/80 text-[10px] text-white font-bold animate-pulse shrink-0">
              <Flame className="w-3 h-3" /> 血战+1
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => setShowLogs(true)}
            className="sgs-btn-ghost px-2 py-1 rounded-lg text-[11px] flex items-center gap-1"
          >
            <ScrollText className="w-3.5 h-3.5 text-[#e6be73]" /> 战报
          </button>
          <button
            onClick={() => setShowShare(true)}
            className="sgs-btn-ghost p-1.5 rounded-lg"
            aria-label="分享房间"
          >
            <Share2 className="w-3.5 h-3.5 text-[#e6be73]" />
          </button>
          <button
            onClick={() => void leaveRoom()}
            className="sgs-btn-ghost p-1.5 rounded-lg"
            aria-label="退出房间"
          >
            <LogOut className="w-3.5 h-3.5 text-[#c9958f]" />
          </button>
        </div>
      </header>

      {/* 2. Opponents 2x2 Grid */}
      <section className="px-2.5 pt-2 grid grid-cols-2 gap-2 shrink-0">
        {opponents.map((opp) => (
          <PlayerSeatCard
            key={opp.playerId}
            player={opp}
            isCurrentTurn={game.currentTurnSeat === opp.seatIndex}
            isPromptTarget={prompt?.targetPlayerId === opp.playerId}
            isSelectable={isTargetValid(opp)}
            isSelectedTarget={selectedTargetIds.includes(opp.playerId)}
            distance={computeDistance(game.players, me.playerId, opp.playerId)}
            onSelect={() => handleToggleTarget(opp.playerId)}
          />
        ))}
      </section>

      {/* 3. Center Battlefield & Live Event Strip */}
      <section className="flex-1 min-h-0 px-3 py-2 flex flex-col items-center justify-center gap-2 relative">
        {/* Wugu Card Picker Modal inside center */}
        {isMyPrompt && prompt?.type === 'wugu_choose' && prompt.candidateCards ? (
          <div className="sgs-panel rounded-2xl p-3.5 w-full max-w-md space-y-2.5 z-20">
            <div className="text-xs font-bold text-[#f3ce83] text-center">
              【五谷丰登】点击选择 1 张牌收入手牌
            </div>
            <div className="flex items-center justify-center gap-2 overflow-x-auto py-1">
              {prompt.candidateCards.map((c) => (
                <CardTile
                  key={c.id}
                  card={c}
                  compact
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
        ) : (
          <>
            {/* Discard pile preview + latest battle log */}
            <div className="w-full max-w-md flex items-center gap-2.5 rounded-xl bg-black/35 border border-[#d4a857]/20 px-3 py-2">
              {game.discardTop.length > 0 && (
                <div className="shrink-0">
                  <div className="px-2 py-1 rounded-lg bg-[#f4ead5] text-[#231811] font-serif-cn text-xs font-bold border border-[#b88b3d] shadow">
                    {game.discardTop[game.discardTop.length - 1].name}
                  </div>
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div
                  key={latestLog?.id}
                  className={`text-xs leading-snug line-clamp-2 ${
                    latestLog?.type === 'damage'
                      ? 'text-red-300 font-semibold'
                      : latestLog?.type === 'heal'
                        ? 'text-emerald-300 font-semibold'
                        : latestLog?.type === 'skill'
                          ? 'text-[#f3ce83] font-semibold'
                          : 'text-[#efe2c8]'
                  }`}
                >
                  {latestLog?.text || '战场准备就绪'}
                </div>
              </div>
            </div>

            {/* Selected Card Description Hint */}
            {primaryCard && (
              <div className="w-full max-w-md rounded-xl bg-[#291e16]/95 border border-[#e6be73]/40 px-3 py-1.5 text-[11px] text-[#e6d5b8] flex items-center justify-between gap-2">
                <span className="line-clamp-2">
                  <strong className="text-[#f3ce83]">【{primaryCard.name}】</strong>
                  {primaryCard.description}
                </span>
                {/* Skill conversion toggle chips */}
                <div className="flex gap-1 shrink-0">
                  {isMyPlayTurn &&
                    hasSkill(me, 'wusheng') &&
                    isRed(primaryCard) &&
                    primaryCard.key !== 'slash' && (
                      <button
                        type="button"
                        onClick={() => setAsCardKey(asCardKey === 'slash' ? null : 'slash')}
                        className={`px-2 py-1 rounded text-[10px] font-bold ${
                          asCardKey === 'slash'
                            ? 'bg-[#c93b2f] text-white'
                            : 'bg-[#d4a857]/25 text-[#f3ce83]'
                        }`}
                      >
                        武圣当杀
                      </button>
                    )}
                  {isMyPlayTurn &&
                    hasSkill(me, 'longdan') &&
                    primaryCard.key === 'dodge' && (
                      <button
                        type="button"
                        onClick={() => setAsCardKey(asCardKey === 'slash' ? null : 'slash')}
                        className={`px-2 py-1 rounded text-[10px] font-bold ${
                          asCardKey === 'slash'
                            ? 'bg-[#c93b2f] text-white'
                            : 'bg-[#d4a857]/25 text-[#f3ce83]'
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
                        className={`px-2 py-1 rounded text-[10px] font-bold ${
                          asCardKey === 'guohe'
                            ? 'bg-[#2a547e] text-white'
                            : 'bg-[#d4a857]/25 text-[#f3ce83]'
                        }`}
                      >
                        奇袭拆桥
                      </button>
                    )}
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {/* 4. Action Prompt & Controls (Thumb Zone) */}
      <section className="px-3 pb-2 shrink-0 space-y-1.5">
        {isMyPrompt && prompt && prompt.type !== 'wugu_choose' ? (
          <div className="rounded-xl bg-[#4a1a14]/95 border border-[#f3c460]/70 p-2.5 space-y-2 shadow-lg">
            <div className="text-xs font-bold text-[#ffe6b0] text-center">
              {prompt.promptText}
            </div>
            <div className="flex items-center justify-center gap-2.5">
              <button
                type="button"
                disabled={!canSubmitAction}
                onClick={() => void handleConfirm()}
                className="sgs-btn-primary flex-1 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1 disabled:opacity-40"
              >
                <Check className="w-4 h-4" />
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
          <div className="space-y-1.5">
            {/* Active Skill Pills */}
            {activeSkills.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {activeSkills.map((sk) => {
                  const used =
                    sk.id !== 'rende' && (me.skillUsedThisTurn[sk.id] ?? 0) >= 1;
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
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 shrink-0 border transition ${
                        active
                          ? 'bg-[#d4a857] text-[#1c120a] border-[#fff0c4]'
                          : 'bg-[#2a1f16] text-[#f3ce83] border-[#d4a857]/40'
                      } disabled:opacity-35`}
                    >
                      <Sparkles className="w-3 h-3" /> {sk.name}
                      {active ? '（已启用）' : ''}
                    </button>
                  );
                })}
                {activeSkillMode === 'qingnang' && me.hp < me.maxHp && (
                  <button
                    type="button"
                    onClick={() => handleToggleTarget(me.playerId)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 border ${
                      selectedTargetIds.includes(me.playerId)
                        ? 'bg-emerald-600 text-white border-emerald-300'
                        : 'bg-emerald-950/60 text-emerald-300 border-emerald-500/40'
                    }`}
                  >
                    治疗自己
                  </button>
                )}
              </div>
            )}

            {/* Main Play Action Buttons */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!canSubmitAction}
                onClick={() => void handleConfirm()}
                className="sgs-btn-primary flex-1 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-40"
              >
                <Check className="w-4 h-4" />
                {activeSkillMode
                  ? `发动技能（已选${selectedCardIds.length}牌 / ${selectedTargetIds.length}目标）`
                  : targetRequirement.needed > 0 && selectedTargetIds.length < targetRequirement.needed
                    ? `请点选上方 ${targetRequirement.needed} 名目标`
                    : primaryCard
                      ? `打出【${asCardKey === 'slash' ? '杀' : asCardKey === 'guohe' ? '过河拆桥' : primaryCard.name}】`
                      : '请选择手牌出牌'}
              </button>
              <button
                type="button"
                onClick={() => void sendGameAction({ type: 'end_play_phase' })}
                className="sgs-btn-gold px-4 py-2.5 rounded-xl text-xs font-bold shrink-0"
              >
                结束出牌
              </button>
            </div>
          </div>
        ) : (
          <div className="text-center text-xs text-[#cbb897] py-1.5 rounded-xl bg-black/25 border border-white/10">
            {prompt
              ? `等待【${game.players.find((p) => p.playerId === prompt.targetPlayerId)?.general?.name ?? '玩家'}】响应...`
              : `正在等待【${currentActor?.general?.name ?? currentActor?.nickname}】行动...`}
          </div>
        )}
      </section>

      {/* 5. Bottom Self Status + Horizontal Hand Fan */}
      <section className="bg-gradient-to-t from-[#0d0907] via-[#1a130e] to-[#231912] border-t border-[#d4a857]/35 px-3 pt-2 pb-2 safe-pb shrink-0">
        {/* Self Info Strip */}
        <div className="flex items-center justify-between gap-2 mb-2">
          <button
            type="button"
            onClick={() => setShowSkillInfo(true)}
            className="flex items-center gap-2 min-w-0 text-left"
          >
            <span className="px-2 py-0.5 rounded bg-[#d4a857] text-[#1c120a] text-[10px] font-extrabold shrink-0">
              {ID_LABEL[game.myIdentity]}
            </span>
            <span className="font-serif-cn text-base font-bold text-[#f7eedc] truncate">
              {me?.general?.name ?? me?.nickname}
            </span>
            <BookOpen className="w-3.5 h-3.5 text-[#d4a857] shrink-0" />
          </button>

          {/* My HP + Equips */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-1">
              {Array.from({ length: me?.maxHp ?? 0 }).map((_, i) => (
                <span
                  key={i}
                  className={`w-3.5 h-3.5 rounded-full border ${
                    i < (me?.hp ?? 0)
                      ? (me?.hp ?? 0) <= 1
                        ? 'bg-[#d93829] border-[#ff9d94]'
                        : 'bg-[#36a869] border-[#8ce6b5]'
                      : 'bg-black/50 border-white/15'
                  }`}
                />
              ))}
            </div>
            <span className="text-[11px] font-mono text-[#e6be73] font-bold">
              手牌 {myHand.length}
            </span>
          </div>
        </div>

        {/* Self Equips & Judge Zone */}
        {(me?.equips.weapon ||
          me?.equips.armor ||
          me?.equips.plusHorse ||
          me?.equips.minusHorse ||
          (me?.judgeZone.length ?? 0) > 0) && (
          <div className="flex items-center gap-1.5 mb-2 overflow-x-auto no-scrollbar">
            {me.equips.weapon && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#5c251f] border border-[#d4a857]/30 text-[10px] text-[#ffe1d9] shrink-0">
                <Sword className="w-3 h-3" /> {me.equips.weapon.name} (距{me.equips.weapon.attackRange})
              </span>
            )}
            {me.equips.armor && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#1f3f5c] border border-sky-400/30 text-[10px] text-sky-100 shrink-0">
                <Shield className="w-3 h-3" /> {me.equips.armor.name}
              </span>
            )}
            {me.equips.plusHorse && (
              <span className="px-2 py-0.5 rounded-md bg-[#1f4d36] text-[10px] text-emerald-100 shrink-0">
                {me.equips.plusHorse.name}
              </span>
            )}
            {me.equips.minusHorse && (
              <span className="px-2 py-0.5 rounded-md bg-[#6b391a] text-[10px] text-orange-100 shrink-0">
                {me.equips.minusHorse.name}
              </span>
            )}
            {me.judgeZone.map((j) => (
              <span
                key={j.id}
                className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-amber-700 text-[10px] text-amber-100 font-bold shrink-0"
              >
                <Zap className="w-3 h-3" /> {j.name}
              </span>
            ))}
          </div>
        )}

        {/* Scrollable Hand Cards */}
        <div className="flex items-end gap-2 overflow-x-auto no-scrollbar pt-3 pb-1 px-0.5 min-h-[132px]">
          {myHand.length === 0 ? (
            <div className="w-full text-center text-xs text-[#8f7e66] py-8">
              当前暂无手牌
            </div>
          ) : (
            myHand.map((card) => {
              const eligible = isCardEligible(card);
              const selected = selectedCardIds.includes(card.id);
              return (
                <CardTile
                  key={card.id}
                  card={card}
                  selected={selected}
                  disabled={!eligible}
                  highlight={isMyPrompt && eligible}
                  onClick={() => handleCardClick(card)}
                />
              );
            })
          )}
        </div>
      </section>

      {/* Modals */}
      {showLogs && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-end justify-center p-3"
          onClick={() => setShowLogs(false)}
        >
          <div
            className="sgs-panel w-full max-w-md max-h-[70dvh] rounded-2xl p-4 flex flex-col safe-pb"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-serif-cn text-base font-bold text-[#f3ce83]">实时战报记录</h3>
              <button onClick={() => setShowLogs(false)} className="p-1 text-[#b8a586]">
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
                          ? 'text-[#f3ce83]'
                          : l.type === 'system'
                            ? 'text-[#d4a857] font-semibold'
                            : 'text-[#e6d5b8]'
                  }`}
                >
                  {l.text}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {showSkillInfo && me?.general && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setShowSkillInfo(false)}
        >
          <div
            className="sgs-panel w-full max-w-sm rounded-2xl p-5 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-serif-cn text-xl font-bold text-[#f5e7cb]">
                  {me.general.name} · <span className="text-sm text-[#d4a857]">{me.general.title}</span>
                </h3>
                <div className="text-xs text-[#b8a586] mt-0.5">
                  我的身份：{ID_LABEL[game.myIdentity]} · 体力 {me.hp}/{me.maxHp}
                </div>
              </div>
              <button onClick={() => setShowSkillInfo(false)} className="p-1 text-[#b8a586]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2 pt-1">
              {me.general.skills.map((sk) => (
                <div
                  key={sk.id}
                  className="rounded-xl bg-black/35 border border-[#d4a857]/25 p-3 text-xs leading-relaxed text-[#efe2c8]"
                >
                  <div className="font-bold text-[#f3ce83] mb-1">【{sk.name}】</div>
                  {sk.description}
                </div>
              ))}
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
