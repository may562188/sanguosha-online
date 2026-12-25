import { useMemo, useState, useEffect, useRef } from 'react';
import {
  Check,
  Crown,
  Flame,
  LogOut,
  Mic,
  MicOff,
  Music,
  ScrollText,
  Share2,
  Shield,
  Sparkles,
  Sword,
  Volume2,
  VolumeX,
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
import { audioEngine, type AudioSettings } from '../lib/audioEngine';
import { useGameStore } from '../store/useGameStore';
import { CardTile } from './CardTile';
import { GeneralSelectModal } from './GeneralSelectModal';
import { GuanxingModal, TargetCardPickerModal } from './InteractivePromptModals';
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

const SKILL_NAME_TO_ID: Record<string, string> = {
  奸雄: 'jianxiong',
  护驾: 'hujia',
  反馈: 'fankui',
  鬼才: 'guicai',
  刚烈: 'ganglie',
  天妒: 'tiandu',
  遗计: 'yiji',
  倾国: 'qingguo',
  洛神: 'luoshen',
  仁德: 'rende',
  激将: 'jijiang',
  武圣: 'wusheng',
  咆哮: 'paoxiao',
  观星: 'guanxing',
  空城: 'kongcheng',
  龙胆: 'longdan',
  制衡: 'zhiheng',
  英姿: 'yingzi',
  反间: 'fanjian',
  奇袭: 'qixi',
  无双: 'wushuang',
  急救: 'jijiu',
  青囊: 'qingnang',
  离间: 'lijian',
  闭月: 'biyue',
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

type FlightOrigin = 'bottom' | 'right' | 'top-right' | 'top-left' | 'left';

const FLIGHT_CLASS: Record<FlightOrigin, string> = {
  bottom: 'animate-fly-bottom',
  right: 'animate-fly-right',
  'top-right': 'animate-fly-top-right',
  'top-left': 'animate-fly-top-left',
  left: 'animate-fly-left',
};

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
      <div className="sgs-min-viewport-h sgs-bg flex items-center justify-center p-6 text-center">
        <div className="sgs-panel rounded-2xl p-5 max-w-sm w-full space-y-3">
          <div className="font-serif-cn text-lg font-bold text-[#ffe08a]">
            正在同步座位信息...
          </div>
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

interface TurnNotice {
  id: string;
  isSelf: boolean;
  name: string;
  portraitUrl: string;
}

interface ArenaFlightCard {
  card: CardInstance;
  origin: FlightOrigin;
}

interface TargetBeamEffect {
  id: string;
  from: FlightOrigin;
  to: FlightOrigin;
  tone: 'attack' | 'trick' | 'support';
}

const SEAT_COORDS: Record<FlightOrigin, { x: number; y: number }> = {
  bottom: { x: 76, y: 97 },
  right: { x: 86, y: 58 },
  'top-right': { x: 73, y: 18 },
  'top-left': { x: 27, y: 18 },
  left: { x: 14, y: 58 },
};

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
  const [showAudioPanel, setShowAudioPanel] = useState(false);
  const [inspectedPlayerId, setInspectedPlayerId] = useState<string | null>(null);
  const [audioSettings, setAudioSettings] = useState<AudioSettings>(() =>
    audioEngine.getSettings(),
  );

  // Opening ceremony & dealing animation
  const [showBattleStart, setShowBattleStart] = useState(false);
  const [isInitialDeal, setIsInitialDeal] = useState(false);
  const battleCeremonyGameIdRef = useRef<string | null>(null);

  // Turn transition ink-wash banner
  const [turnNotice, setTurnNotice] = useState<TurnNotice | null>(null);
  const prevTurnKeyRef = useRef<string | null>(null);

  // Action countdown progress bar (0..100%)
  const [timerPct, setTimerPct] = useState<number>(100);
  const turnTimerStartRef = useRef<number>(Date.now());

  // Real-time non-blocking Combat VFX state
  const [seatVfx, setSeatVfx] = useState<Record<string, SeatVfxEvent | null>>({});
  const [centerBanner, setCenterBanner] = useState<CenterBanner | null>(null);
  const [arenaFlights, setArenaFlights] = useState<ArenaFlightCard[]>([]);
  const [targetBeams, setTargetBeams] = useState<TargetBeamEffect[]>([]);
  const prevHpRef = useRef<Record<string, number>>({});
  const seenLogIdsRef = useRef<Set<string> | null>(null);
  const matchEndPlayedRef = useRef<string | null>(null);

  // Subscribe to audio settings & start battle BGM
  useEffect(() => {
    const unsub = audioEngine.subscribe(setAudioSettings);
    audioEngine.enterBattleMusic();
    return () => {
      unsub();
      audioEngine.leaveBattleMusic();
    };
  }, []);

  // Opening "开战!" ceremony + staggered 3D card-flip deal animation
  useEffect(() => {
    if (game.stage !== 'playing') return;
    if (battleCeremonyGameIdRef.current === game.gameId) return;
    battleCeremonyGameIdRef.current = game.gameId;

    if (game.round <= 1) {
      setShowBattleStart(true);
      setIsInitialDeal(true);
      audioEngine.playBattleStart();
      const dealSfxTimer = window.setTimeout(() => audioEngine.playDeal(), 280);
      const hideBannerTimer = window.setTimeout(() => setShowBattleStart(false), 1480);
      const endDealTimer = window.setTimeout(() => setIsInitialDeal(false), 1200);
      return () => {
        window.clearTimeout(dealSfxTimer);
        window.clearTimeout(hideBannerTimer);
        window.clearTimeout(endDealTimer);
      };
    }
  }, [game.gameId, game.stage, game.round]);

  // Victory / Defeat fanfare
  useEffect(() => {
    if (game.stage !== 'finished' || !game.winner) return;
    if (matchEndPlayedRef.current === game.gameId) return;
    matchEndPlayedRef.current = game.gameId;
    const won = game.winner.winnerPlayerIds.includes(game.myPlayerId);
    audioEngine.playMatchEnd(won);
  }, [game.stage, game.winner, game.gameId, game.myPlayerId]);

  // Reset local selection whenever phase, turn, or prompt changes
  useEffect(() => {
    setSelectedCardIds([]);
    setSelectedTargetIds([]);
    setActiveSkillMode(null);
    setAsCardKey(null);
    turnTimerStartRef.current = Date.now();
  }, [game.currentTurnSeat, game.phase, game.pendingPrompt?.id, game.stage]);

  // Turn transition banner ("自己行动" / "【关羽】行动")
  useEffect(() => {
    if (game.stage !== 'playing') return;
    const turnKey = `${game.round}_${game.currentTurnSeat}`;
    if (prevTurnKeyRef.current === turnKey) return;
    prevTurnKeyRef.current = turnKey;

    const actor = game.players[game.currentTurnSeat];
    if (!actor) return;
    const isSelf = actor.seatIndex === game.mySeatIndex;
    const art = getGeneralArt(actor.general?.id);

    if (isSelf) {
      audioEngine.playTurnStart();
    }

    const notice: TurnNotice = {
      id: `turn_${turnKey}_${Date.now()}`,
      isSelf,
      name: actor.general?.name ?? actor.nickname,
      portraitUrl: art.portraitUrl,
    };
    setTurnNotice(notice);
    const t = window.setTimeout(() => {
      setTurnNotice((curr) => (curr?.id === notice.id ? null : curr));
    }, 1350);
    return () => window.clearTimeout(t);
  }, [game.round, game.currentTurnSeat, game.stage, game.players, game.mySeatIndex]);

  // Smooth action countdown progress bar (synced to prompt deadline or 30s turn window)
  const prompt = game.pendingPrompt;
  const isMyPrompt = Boolean(prompt && prompt.targetPlayerId === game.myPlayerId);
  const isMyPlayTurn =
    game.stage === 'playing' &&
    !prompt &&
    game.currentTurnSeat === game.mySeatIndex &&
    game.phase === 'play' &&
    me.alive;

  useEffect(() => {
    if (!isMyPrompt && !isMyPlayTurn) {
      setTimerPct(100);
      return;
    }
    const deadline = isMyPrompt && prompt?.deadlineAt ? prompt.deadlineAt : null;
    const totalMs = deadline ? Math.max(4000, deadline - Date.now()) : 30000;
    const started = Date.now();

    const tick = () => {
      const now = Date.now();
      const left = deadline ? Math.max(0, deadline - now) : Math.max(0, totalMs - (now - started));
      setTimerPct(Math.max(0, Math.min(100, (left / totalMs) * 100)));
    };
    tick();
    const timer = window.setInterval(tick, 120);
    return () => window.clearInterval(timer);
  }, [isMyPrompt, isMyPlayTurn, prompt?.id, prompt?.deadlineAt, game.currentTurnSeat, game.round]);

  // Helper to resolve which seat direction a player sits in relative to self
  const getPlayerOrigin = (playerId?: string): FlightOrigin => {
    if (!playerId || playerId === me.playerId) return 'bottom';
    const idx = game.players.findIndex((p) => p.playerId === playerId);
    if (idx === -1) return 'bottom';
    const offset = (idx - game.mySeatIndex + game.players.length) % game.players.length;
    if (offset === 1) return 'right';
    if (offset === 2) return 'top-right';
    if (offset === 3) return 'top-left';
    return 'left';
  };

  // Detect HP deltas for damage blade-slash shake & heal emerald ring + SFX
  useEffect(() => {
    const prev = prevHpRef.current;
    const nextVfx: Record<string, SeatVfxEvent> = {};
    let hasDamage = false;
    let hasHeal = false;

    for (const p of game.players) {
      const oldHp = prev[p.playerId];
      if (typeof oldHp === 'number' && oldHp !== p.hp) {
        const diff = p.hp - oldHp;
        nextVfx[p.playerId] = {
          id: `hp_${p.playerId}_${Date.now()}`,
          kind: diff < 0 ? 'damage' : 'heal',
          text: diff < 0 ? `${diff}` : `+${diff}`,
        };
        if (diff < 0) hasDamage = true;
        else hasHeal = true;
      }
      prev[p.playerId] = p.hp;
    }

    if (hasDamage) audioEngine.playDamage();
    else if (hasHeal) audioEngine.playHeal();

    if (hasDamage || hasHeal) {
      setSeatVfx((curr) => ({ ...curr, ...nextVfx }));
      const timer = window.setTimeout(() => {
        setSeatVfx((curr) => {
          const copy = { ...curr };
          for (const k of Object.keys(nextVfx)) {
            if (copy[k]?.id === nextVfx[k].id) copy[k] = null;
          }
          return copy;
        });
      }, 1500);
      return () => window.clearTimeout(timer);
    }
  }, [game.players]);

  // Process EVERY newly arrived battle log in order (never misses card plays, dodges, beams, or voice lines!)
  useEffect(() => {
    if (seenLogIdsRef.current === null) {
      seenLogIdsRef.current = new Set(game.logs.map((l) => l.id));
      return;
    }

    const seen = seenLogIdsRef.current;
    const newLogs = game.logs.filter((l) => !seen.has(l.id));
    if (newLogs.length === 0) return;
    for (const l of newLogs) seen.add(l.id);

    let lastBanner: CenterBanner | null = null;
    const newBeams: TargetBeamEffect[] = [];

    const triggerSeatVfx = (playerId: string, item: SeatVfxEvent, durationMs = 1400) => {
      setSeatVfx((curr) => ({ ...curr, [playerId]: item }));
      window.setTimeout(() => {
        setSeatVfx((curr) =>
          curr[playerId]?.id === item.id ? { ...curr, [playerId]: null } : curr,
        );
      }, durationMs);
    };

    for (const entry of newLogs) {
      const actor = entry.actorId
        ? game.players.find((p) => p.playerId === entry.actorId)
        : undefined;
      const gender = actor?.general?.gender ?? 'male';

      // 1. Detect Dodge UI animation & voice (works for 闪, 倾国, 龙胆, 八卦阵, 万箭齐发闪避!)
      const isDodgePlay =
        entry.text.includes('当【闪】抵御') ||
        entry.text.includes('闪过【万箭齐发】') ||
        entry.text.includes('视为打出一张【闪】');

      if (isDodgePlay) {
        audioEngine.playDodge();
        audioEngine.speakCard('dodge', gender);
        if (entry.card) {
          const origin = getPlayerOrigin(entry.actorId);
          setArenaFlights((prev) =>
            prev.some((f) => f.card.id === entry.card!.id)
              ? prev
              : [...prev.slice(-2), { card: entry.card!, origin }],
          );
        }
        if (entry.actorId) {
          triggerSeatVfx(
            entry.actorId,
            { id: `dg_${entry.id}`, kind: 'dodge', text: '闪！' },
            1250,
          );
        }
        continue;
      }

      // 2. Detect Nullification (无懈可击)
      if (entry.text.includes('打出【无懈可击】')) {
        audioEngine.playTrick();
        audioEngine.speakCard('wuxie', gender);
        if (entry.card) {
          const origin = getPlayerOrigin(entry.actorId);
          setArenaFlights((prev) =>
            prev.some((f) => f.card.id === entry.card!.id)
              ? prev
              : [...prev.slice(-2), { card: entry.card!, origin }],
          );
        }
        lastBanner = {
          id: entry.id,
          title: '【无懈可击】',
          subtitle: entry.text,
          tone: 'skill',
        };
        continue;
      }

      // 3. Detect Skill activation & targeted skill beams (仁德 / 青囊 / 反间 / 离间)
      if (entry.type === 'skill') {
        const match = entry.text.match(/「([^」]+)」/);
        const skillName = match ? match[1] : '';
        const skillId = SKILL_NAME_TO_ID[skillName] || '';

        if (skillId) {
          audioEngine.playSkill();
          audioEngine.speakSkill(skillId);
          lastBanner = {
            id: entry.id,
            title: `发动 · ${skillName}`,
            subtitle: entry.text,
            tone: 'skill',
          };
          if (entry.actorId) {
            triggerSeatVfx(
              entry.actorId,
              { id: `sk_${entry.id}`, kind: 'skill', text: skillName },
              1450,
            );
          }
          if (entry.actorId && entry.targetId && entry.actorId !== entry.targetId) {
            newBeams.push({
              id: `bm_${entry.id}`,
              from: getPlayerOrigin(entry.actorId),
              to: getPlayerOrigin(entry.targetId),
              tone: skillId === 'rende' ? 'support' : 'attack',
            });
          }
        }
        continue;
      }

      // 4. Detect Peach / Taoyuan / Qingnang heal actions (these arrive with type === 'heal')
      if (entry.type === 'heal') {
        if (entry.card?.key === 'taoyuan') {
          audioEngine.playHeal();
          audioEngine.speakCard('taoyuan', gender);
          const origin = getPlayerOrigin(entry.actorId);
          setArenaFlights((prev) =>
            prev.some((f) => f.card.id === entry.card!.id)
              ? prev
              : [...prev.slice(-2), { card: entry.card!, origin }],
          );
          lastBanner = {
            id: entry.id,
            title: '【桃园结义】',
            subtitle: entry.text,
            tone: 'heal',
          };
        } else if (entry.card && (entry.card.key === 'peach' || entry.text.includes('救回'))) {
          audioEngine.playHeal();
          audioEngine.speakCard('peach', gender);
          const origin = getPlayerOrigin(entry.actorId);
          setArenaFlights((prev) =>
            prev.some((f) => f.card.id === entry.card!.id)
              ? prev
              : [...prev.slice(-2), { card: entry.card!, origin }],
          );
          if (entry.actorId && entry.targetId && entry.actorId !== entry.targetId) {
            newBeams.push({
              id: `bm_${entry.id}`,
              from: getPlayerOrigin(entry.actorId),
              to: getPlayerOrigin(entry.targetId),
              tone: 'support',
            });
          }
        } else if (entry.text.includes('发动「青囊」')) {
          audioEngine.playSkill();
          audioEngine.speakSkill('qingnang');
          if (entry.actorId && entry.targetId && entry.actorId !== entry.targetId) {
            newBeams.push({
              id: `bm_${entry.id}`,
              from: getPlayerOrigin(entry.actorId),
              to: getPlayerOrigin(entry.targetId),
              tone: 'support',
            });
          }
        }
        continue;
      }

      // 5. Detect Card Plays (type === 'action'): 杀 / 无中生有 / 过河拆桥 / 顺手牵羊 / 决斗 / 南蛮 / 万箭 / 五谷 / 乐不思蜀 / 闪电 / 装备
      if (entry.type === 'action') {
        const card = entry.card;
        if (card) {
          const origin = getPlayerOrigin(entry.actorId);
          setArenaFlights((prev) =>
            prev.some((f) => f.card.id === card.id)
              ? prev
              : [...prev.slice(-2), { card, origin }],
          );
        }

        // Determine effective card voice key (handles 武圣/龙胆当杀, 奇袭当过河拆桥, 南蛮/决斗出杀!)
        let effectiveVoiceKey: string | null = null;
        if (
          entry.text.includes('当【杀】攻向') ||
          entry.text.includes('在决斗中打出') ||
          entry.text.includes('抵挡【南蛮入侵】')
        ) {
          effectiveVoiceKey = 'slash';
        } else if (entry.text.includes('使用【无中生有】')) {
          effectiveVoiceKey = 'wuzhong';
        } else if (
          entry.text.includes('使用【过河拆桥】') ||
          entry.text.includes('当【过河拆桥】')
        ) {
          effectiveVoiceKey = 'guohe';
        } else if (entry.text.includes('使用【顺手牵羊】')) {
          effectiveVoiceKey = 'shunshou';
        } else if (entry.text.includes('发起【决斗】')) {
          effectiveVoiceKey = 'juedou';
        } else if (entry.text.includes('发动【南蛮入侵】')) {
          effectiveVoiceKey = 'nanman';
        } else if (entry.text.includes('发动【万箭齐发】')) {
          effectiveVoiceKey = 'wanjian';
        } else if (entry.text.includes('发动【五谷丰登】')) {
          effectiveVoiceKey = 'wugu';
        } else if (entry.text.includes('延时锦囊【乐不思蜀】')) {
          effectiveVoiceKey = 'lebusishu';
        } else if (entry.text.includes('挂起了【闪电】')) {
          effectiveVoiceKey = 'shandian';
        } else if (card && card.category !== 'equip') {
          effectiveVoiceKey = card.key;
        }

        if (card?.category === 'equip' && entry.text.includes('装备了')) {
          audioEngine.playEquip();
          if (entry.actorId) {
            triggerSeatVfx(
              entry.actorId,
              { id: `eq_${entry.id}`, kind: 'equip', text: `装备 ${card.name}` },
              1300,
            );
          }
        } else if (effectiveVoiceKey === 'slash') {
          audioEngine.playSlash();
          audioEngine.speakCard('slash', gender);
        } else if (effectiveVoiceKey) {
          audioEngine.playTrick();
          audioEngine.speakCard(effectiveVoiceKey, gender);
        } else {
          audioEngine.playCardPlay();
        }

        // Fire Glowing Target Light Beam from actor -> target!
        if (
          entry.actorId &&
          entry.targetId &&
          entry.actorId !== entry.targetId &&
          effectiveVoiceKey &&
          ['slash', 'juedou', 'guohe', 'shunshou', 'lebusishu'].includes(effectiveVoiceKey)
        ) {
          newBeams.push({
            id: `bm_${entry.id}`,
            from: getPlayerOrigin(entry.actorId),
            to: getPlayerOrigin(entry.targetId),
            tone: effectiveVoiceKey === 'slash' || effectiveVoiceKey === 'juedou' ? 'attack' : 'trick',
          });
        }

        if (
          effectiveVoiceKey &&
          ['nanman', 'wanjian', 'juedou', 'wugu', 'wuzhong', 'shandian', 'guohe', 'shunshou', 'lebusishu'].includes(
            effectiveVoiceKey,
          )
        ) {
          const titleMap: Record<string, string> = {
            nanman: '南蛮入侵',
            wanjian: '万箭齐发',
            juedou: '决斗',
            wugu: '五谷丰登',
            wuzhong: '无中生有',
            shandian: '闪电',
            guohe: '过河拆桥',
            shunshou: '顺手牵羊',
            lebusishu: '乐不思蜀',
          };
          lastBanner = {
            id: entry.id,
            title: `【${titleMap[effectiveVoiceKey] || card?.name || ''}】`,
            subtitle: entry.text,
            tone: 'skill',
          };
        }
        continue;
      }

      // 6. Death callout
      if (entry.type === 'death') {
        audioEngine.playDeath();
        lastBanner = {
          id: entry.id,
          title: '武将阵亡',
          subtitle: entry.text,
          tone: 'damage',
        };
      }
    }

    if (newBeams.length > 0) {
      setTargetBeams((prev) => [...prev.slice(-3), ...newBeams]);
      const ids = new Set(newBeams.map((b) => b.id));
      window.setTimeout(() => {
        setTargetBeams((curr) => curr.filter((b) => !ids.has(b.id)));
      }, 880);
    }

    if (lastBanner) {
      const b = lastBanner;
      setCenterBanner(b);
      window.setTimeout(() => {
        setCenterBanner((curr) => (curr?.id === b.id ? null : curr));
      }, 1750);
    }
  }, [game.logs]);

  // Sync arena cards fallback if discardTop changes without an action log card
  const displayArenaFlights = useMemo<ArenaFlightCard[]>(() => {
    if (arenaFlights.length > 0) return arenaFlights.slice(-3);
    return game.discardTop.slice(-2).map((card) => ({ card, origin: 'bottom' as FlightOrigin }));
  }, [arenaFlights, game.discardTop]);

  const myHand = me.hand ?? [];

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
      return (
        (hasSkill(me, 'wusheng') && isRed(card)) || (hasSkill(me, 'qixi') && isBlack(card))
      );
    }
    if (card.key === 'peach' && me.hp >= me.maxHp) {
      return (
        (hasSkill(me, 'wusheng') && isRed(card)) || (hasSkill(me, 'qixi') && isBlack(card))
      );
    }
    if (card.key === 'slash' && me.slashUsedThisTurn >= 1 && !unlimitedSlash) {
      return hasSkill(me, 'qixi') && isBlack(card);
    }
    return true;
  };

  const primaryCard =
    selectedCardIds.length === 1
      ? myHand.find((c) => c.id === selectedCardIds[0]) ?? null
      : null;

  const effectiveKey = asCardKey || primaryCard?.key || null;

  const targetRequirement = useMemo(() => {
    if (!isMyPlayTurn) return { needed: 0, allowSelf: false, tone: 'attack' as const };
    if (activeSkillMode === 'rende') {
      return { needed: 1, allowSelf: false, tone: 'support' as const };
    }
    if (activeSkillMode === 'fanjian') {
      return { needed: 1, allowSelf: false, tone: 'attack' as const };
    }
    if (activeSkillMode === 'qingnang') {
      return { needed: 1, allowSelf: true, tone: 'support' as const };
    }
    if (activeSkillMode === 'lijian') {
      return { needed: 2, allowSelf: false, tone: 'attack' as const };
    }
    if (!effectiveKey) return { needed: 0, allowSelf: false, tone: 'attack' as const };
    if (['slash', 'guohe', 'shunshou', 'juedou', 'lebusishu'].includes(effectiveKey)) {
      return { needed: 1, allowSelf: false, tone: 'attack' as const };
    }
    return { needed: 0, allowSelf: false, tone: 'attack' as const };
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
    audioEngine.unlock();
    audioEngine.playClick();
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

  const mySkills = me.general?.skills ?? [];
  const latestLog = game.logs[game.logs.length - 1];
  const currentActor = game.players[game.currentTurnSeat];
  const myArt = getGeneralArt(me.general?.id);
  const myKingdom = KINGDOM_BADGE[me.general?.kingdom ?? myArt.kingdom];
  const myVfx = seatVfx[me.playerId] ?? null;

  const inspectedPlayer = inspectedPlayerId
    ? game.players.find((p) => p.playerId === inspectedPlayerId) ?? null
    : null;

  const anyAudioOn =
    audioSettings.bgmEnabled || audioSettings.sfxEnabled || audioSettings.voiceEnabled;

  // Dynamic hint text right under the countdown bar (just like the video!)
  const hintLine = useMemo(() => {
    if (isMyPrompt && prompt) return prompt.promptText;
    if (!isMyPlayTurn) {
      return prompt
        ? `等待【${game.players.find((p) => p.playerId === prompt.targetPlayerId)?.general?.name ?? '玩家'}】响应...`
        : `【${currentActor?.general?.name ?? currentActor?.nickname}】行动中...`;
    }
    if (activeSkillMode === 'zhiheng') return '请选择任意张手牌弃置并摸等量新牌';
    if (activeSkillMode === 'rende') return '请选择手牌并点选 1 名其他角色交给对方';
    if (activeSkillMode === 'qingnang') return '请选 1 张手牌并点选 1 名已受伤角色回复体力';
    if (activeSkillMode === 'fanjian') return '请点选 1 名其他角色发动反间';
    if (activeSkillMode === 'lijian') return '请弃置 1 张牌并依次点选 2 名男性角色决斗';
    if (primaryCard && targetRequirement.needed > 0 && selectedTargetIds.length < targetRequirement.needed) {
      return `请选择【${asCardKey === 'slash' ? '杀' : asCardKey === 'guohe' ? '过河拆桥' : primaryCard.name}】的目标`;
    }
    if (primaryCard) return `【${primaryCard.name}】${primaryCard.description}`;
    return '当前应当你出牌了（点击或上滑出牌）';
  }, [
    isMyPrompt,
    prompt,
    isMyPlayTurn,
    game.players,
    currentActor,
    activeSkillMode,
    primaryCard,
    targetRequirement.needed,
    selectedTargetIds.length,
    asCardKey,
  ]);

  return (
    <div className="sgs-viewport-h relative flex flex-col overflow-hidden select-none w-full">
      {/* FULL-BLEED EDGE-TO-EDGE THREE KINGDOMS BATTLEFIELD SCENE (Zero black bars on all screens!) */}
      <img
        src={BATTLEFIELD_THEMES.chibi.bgUrl}
        alt="三国赤壁战场"
        draggable={false}
        className="fixed inset-0 w-full h-full object-cover pointer-events-none"
      />
      <div className="fixed inset-0 bg-gradient-to-b from-black/44 via-black/10 to-black/80 pointer-events-none" />

      {/* 1. MINIMALIST FLOATING TOP HUD */}
      <header className="relative z-30 px-2.5 pt-1.5 pb-1 flex items-center justify-between gap-1.5 safe-pt safe-px max-w-3xl mx-auto w-full shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => {
              audioEngine.playClick();
              void leaveRoom();
            }}
            className="sgs-glass px-2 py-1 rounded-lg text-[10.5px] font-semibold text-[#fff3dc] flex items-center gap-1 active:scale-95 shrink-0"
            aria-label="退出房间"
          >
            <LogOut className="w-3 h-3 text-[#ff9f94]" /> 退出
          </button>
          <div className="sgs-glass px-2 min-[380px]:px-2.5 py-1 rounded-lg flex items-center gap-1.5 min-[380px]:gap-2 text-[10px] min-[380px]:text-[10.5px] truncate">
            <span className="font-bold text-[#ffe08a] shrink-0">第{game.round}轮</span>
            <span className="text-[#f4ead5] shrink-0">{PHASE_LABEL[game.phase] || game.phase}</span>
            <span className="text-[#cbb897] font-mono shrink-0">牌{game.deckCount}</span>
          </div>
          {game.round >= 15 && (
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-lg bg-[#c4281d]/90 border border-[#ffd08a] text-[9.5px] text-white font-bold animate-pulse shrink-0">
              <Flame className="w-3 h-3" /> 血战+1
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0 relative">
          <button
            type="button"
            onClick={() => {
              audioEngine.unlock();
              audioEngine.playClick();
              setShowAudioPanel((v) => !v);
            }}
            className={`sgs-glass p-1.5 rounded-lg active:scale-95 ${
              anyAudioOn ? 'text-[#ffe08a]' : 'text-[#9e9280]'
            }`}
            aria-label="声音与背景音乐设置"
          >
            {anyAudioOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => {
              audioEngine.playClick();
              setShowLogs(true);
            }}
            className="sgs-glass px-2 py-1 rounded-lg text-[10.5px] font-semibold text-[#fff3dc] flex items-center gap-1 active:scale-95"
          >
            <ScrollText className="w-3 h-3 text-[#ffe08a]" /> 战报
          </button>

          <button
            type="button"
            onClick={() => {
              audioEngine.playClick();
              setShowShare(true);
            }}
            className="sgs-glass p-1.5 rounded-lg text-[#ffe08a] active:scale-95"
            aria-label="分享房间"
          >
            <Share2 className="w-3.5 h-3.5" />
          </button>

          {/* Compact Audio Popover (BGM / SFX / General Voice) */}
          {showAudioPanel && (
            <div className="absolute right-0 top-9 w-48 sgs-panel rounded-2xl p-3 space-y-2 shadow-2xl z-50">
              <div className="flex items-center justify-between border-b border-[#e0b45c]/25 pb-1.5">
                <span className="font-serif-cn text-xs font-bold text-[#ffe08a]">声音设置</span>
                <button
                  type="button"
                  onClick={() => setShowAudioPanel(false)}
                  className="text-[#cbb897] p-0.5"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => audioEngine.setBgmEnabled(!audioSettings.bgmEnabled)}
                className="w-full flex items-center justify-between text-xs py-1 px-1.5 rounded-lg hover:bg-white/5"
              >
                <span className="flex items-center gap-1.5 text-[#f4ead5]">
                  <Music className="w-3.5 h-3.5 text-[#ffe08a]" /> 古风 BGM
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    audioSettings.bgmEnabled
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white/10 text-[#9c8a6e]'
                  }`}
                >
                  {audioSettings.bgmEnabled ? '开' : '关'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => audioEngine.setSfxEnabled(!audioSettings.sfxEnabled)}
                className="w-full flex items-center justify-between text-xs py-1 px-1.5 rounded-lg hover:bg-white/5"
              >
                <span className="flex items-center gap-1.5 text-[#f4ead5]">
                  <Volume2 className="w-3.5 h-3.5 text-[#ffe08a]" /> 战斗音效
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    audioSettings.sfxEnabled
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white/10 text-[#9c8a6e]'
                  }`}
                >
                  {audioSettings.sfxEnabled ? '开' : '关'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => audioEngine.setVoiceEnabled(!audioSettings.voiceEnabled)}
                className="w-full flex items-center justify-between text-xs py-1 px-1.5 rounded-lg hover:bg-white/5"
              >
                <span className="flex items-center gap-1.5 text-[#f4ead5]">
                  {audioSettings.voiceEnabled ? (
                    <Mic className="w-3.5 h-3.5 text-[#ffe08a]" />
                  ) : (
                    <MicOff className="w-3.5 h-3.5 text-[#9c8a6e]" />
                  )}
                  武将台词
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    audioSettings.voiceEnabled
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white/10 text-[#9c8a6e]'
                  }`}
                >
                  {audioSettings.voiceEnabled ? '开' : '关'}
                </span>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* 2. RING BATTLEFIELD STAGE */}
      <main className="relative z-10 flex-1 min-h-0 flex flex-col justify-between px-2 py-0.5 max-w-3xl mx-auto w-full safe-px">
        {/* Top Row: 2 Far Opponents */}
        <div className="flex items-start justify-around gap-3 pt-0.5">
          {topLeft && (
            <PlayerSeatCard
              player={topLeft}
              variant="far"
              isCurrentTurn={game.currentTurnSeat === topLeft.seatIndex}
              isPromptTarget={prompt?.targetPlayerId === topLeft.playerId}
              isSelectable={isTargetValid(topLeft)}
              isSelectedTarget={selectedTargetIds.includes(topLeft.playerId)}
              targetTone={targetRequirement.tone}
              distance={computeDistance(game.players, me.playerId, topLeft.playerId)}
              vfx={seatVfx[topLeft.playerId] ?? null}
              onSelect={() => handleToggleTarget(topLeft.playerId)}
              onInspect={() => setInspectedPlayerId(topLeft.playerId)}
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
              targetTone={targetRequirement.tone}
              distance={computeDistance(game.players, me.playerId, topRight.playerId)}
              vfx={seatVfx[topRight.playerId] ?? null}
              onSelect={() => handleToggleTarget(topRight.playerId)}
              onInspect={() => setInspectedPlayerId(topRight.playerId)}
            />
          )}
        </div>

        {/* Middle Ring: Left Flank Seat + DIRECTIONAL FLYING PLAYED CARDS + Right Flank Seat */}
        <div className="flex items-center justify-between gap-1 my-auto">
          {leftFlank && (
            <PlayerSeatCard
              player={leftFlank}
              variant="flank"
              isCurrentTurn={game.currentTurnSeat === leftFlank.seatIndex}
              isPromptTarget={prompt?.targetPlayerId === leftFlank.playerId}
              isSelectable={isTargetValid(leftFlank)}
              isSelectedTarget={selectedTargetIds.includes(leftFlank.playerId)}
              targetTone={targetRequirement.tone}
              distance={computeDistance(game.players, me.playerId, leftFlank.playerId)}
              vfx={seatVfx[leftFlank.playerId] ?? null}
              onSelect={() => handleToggleTarget(leftFlank.playerId)}
              onInspect={() => setInspectedPlayerId(leftFlank.playerId)}
            />
          )}

          {/* Center Battlefield Arena: Directional Flying Played Cards + Live Log Subtitle */}
          <div className="flex-1 min-w-0 flex flex-col items-center justify-center gap-1.5 px-1">
            {displayArenaFlights.length > 0 ? (
              <div className="flex items-center justify-center">
                {displayArenaFlights.map((item, idx) => {
                  const isNewest = idx === displayArenaFlights.length - 1;
                  return (
                    <div
                      key={item.card.id}
                      className={`${FLIGHT_CLASS[item.origin]} ${
                        idx > 0 ? '-ml-5 min-[380px]:-ml-4' : ''
                      } ${isNewest ? 'z-20 scale-[1.03]' : 'z-10 opacity-85 scale-[0.93]'}`}
                    >
                      <CardTile card={item.card} size="arena" />
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="sgs-glass rounded-xl px-3 py-2 text-center">
                <div className="font-serif-cn text-xs font-bold text-[#ffe08a]">五人身份场</div>
                <div className="text-[10px] text-[#e8d9be] mt-0.5">战鼓已擂响</div>
              </div>
            )}

            {/* Compact Live Log Pill */}
            <div className="max-w-[175px] min-[380px]:max-w-[200px] md:max-w-[280px] rounded-full bg-black/65 border border-[#e6be73]/35 px-2.5 py-1 text-center backdrop-blur-xs">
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
              targetTone={targetRequirement.tone}
              distance={computeDistance(game.players, me.playerId, rightFlank.playerId)}
              vfx={seatVfx[rightFlank.playerId] ?? null}
              onSelect={() => handleToggleTarget(rightFlank.playerId)}
              onInspect={() => setInspectedPlayerId(rightFlank.playerId)}
            />
          )}
        </div>

        {/* Glowing Directional Target Light Beam Overlay (Actor -> Target on 杀/决斗/拆桥/顺手/乐不思蜀/技能!) */}
        {targetBeams.length > 0 && (
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 w-full h-full z-30 pointer-events-none overflow-visible"
          >
            <defs>
              <filter id="sgsBeamGlow" x="-40%" y="-40%" width="180%" height="180%">
                <feGaussianBlur stdDeviation="1.4" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>
            {targetBeams.map((beam) => {
              const p1 = SEAT_COORDS[beam.from];
              const p2 = SEAT_COORDS[beam.to];
              // Slight elegant curve pulled toward center of battlefield
              const cx = (p1.x + p2.x) * 0.5 + (50 - (p1.x + p2.x) * 0.5) * 0.35;
              const cy = (p1.y + p2.y) * 0.5 + (50 - (p1.y + p2.y) * 0.5) * 0.35;
              const pathD = `M ${p1.x} ${p1.y} Q ${cx} ${cy} ${p2.x} ${p2.y}`;
              const outerColor =
                beam.tone === 'attack'
                  ? '#ff3d24'
                  : beam.tone === 'support'
                    ? '#2ee68a'
                    : '#38bdf8';
              const coreColor =
                beam.tone === 'attack'
                  ? '#fff3b8'
                  : beam.tone === 'support'
                    ? '#d8ffec'
                    : '#e0f7ff';
              return (
                <g key={beam.id} filter="url(#sgsBeamGlow)">
                  <path
                    d={pathD}
                    fill="none"
                    stroke={outerColor}
                    strokeWidth="2.8"
                    strokeLinecap="round"
                    className="animate-beam-shoot"
                    opacity="0.92"
                  />
                  <path
                    d={pathD}
                    fill="none"
                    stroke={coreColor}
                    strokeWidth="1.15"
                    strokeLinecap="round"
                    className="animate-beam-shoot"
                  />
                  {/* Glowing Impact Flare at Target */}
                  <circle
                    cx={p2.x}
                    cy={p2.y}
                    r="5.5"
                    fill="none"
                    stroke={outerColor}
                    strokeWidth="1.6"
                    className="animate-beam-impact"
                  />
                  <circle
                    cx={p2.x}
                    cy={p2.y}
                    r="2.4"
                    fill={coreColor}
                    className="animate-beam-impact"
                  />
                </g>
              );
            })}
          </svg>
        )}

        {/* Turn Transition Ink-Wash Banner ("自己行动" / "【武将】行动", like 00:39 & 01:03!) */}
        {turnNotice && !showBattleStart && (
          <div
            key={turnNotice.id}
            className="absolute inset-x-4 top-[36%] -translate-y-1/2 z-30 pointer-events-none flex justify-center"
          >
            <div
              className={`animate-turn-banner flex items-center gap-2.5 px-4 py-1.5 rounded-full border shadow-2xl backdrop-blur-md ${
                turnNotice.isSelf
                  ? 'bg-gradient-to-r from-[#134733]/92 via-[#1e6e4d]/95 to-[#134733]/92 border-[#8ff7c5]'
                  : 'bg-gradient-to-r from-[#291a10]/90 via-[#4a2e19]/92 to-[#291a10]/90 border-[#e6be73]/70'
              }`}
            >
              <img
                src={turnNotice.portraitUrl}
                alt=""
                className="w-7 h-7 rounded-full object-cover object-top border border-[#ffe08a]"
              />
              <span className="font-serif-cn text-sm font-black tracking-wider text-[#fff7e3] text-shadow-strong">
                {turnNotice.isSelf ? '自己行动' : `【${turnNotice.name}】行动`}
              </span>
            </div>
          </div>
        )}

        {/* Dramatic Skill / Trick / Death Banner Overlay */}
        {centerBanner && !showBattleStart && (
          <div
            key={centerBanner.id}
            className="absolute inset-x-4 top-[48%] -translate-y-1/2 z-30 pointer-events-none flex justify-center"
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

        {/* Opening Ceremony "开战" Splash (like 00:23 in video!) */}
        {showBattleStart && (
          <div className="fixed inset-0 z-40 pointer-events-none flex items-center justify-center bg-black/28">
            <div className="animate-battle-start text-center px-8 py-4 rounded-3xl bg-gradient-to-r from-transparent via-[#7a1c12]/88 to-transparent border-y-2 border-[#ffe08a]/85 shadow-[0_0_50px_rgba(245,180,66,0.65)]">
              <div className="font-serif-cn text-5xl font-black tracking-[0.3em] text-transparent bg-clip-text bg-gradient-to-b from-[#fff9db] via-[#f7cd63] to-[#cc7a18] drop-shadow-[0_4px_12px_rgba(0,0,0,0.95)] pl-[0.3em]">
                开战
              </div>
              <div className="text-xs font-serif-cn tracking-[0.25em] text-[#ffebb8] mt-1">
                五人身份场 · 逐鹿中原
              </div>
            </div>
          </div>
        )}

        {/* Wugu Card Picker Modal Overlay */}
        {isMyPrompt && prompt?.type === 'wugu_choose' && prompt.candidateCards && (
          <div className="absolute inset-x-3 top-1/2 -translate-y-1/2 z-30">
            <div className="sgs-panel rounded-2xl p-3.5 space-y-2.5 shadow-2xl max-w-md mx-auto">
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

        {/* Interactive Target Card Picker Modal (顺手牵羊 / 过河拆桥 / 司马懿反馈) */}
        {isMyPrompt &&
          prompt &&
          (prompt.type === 'shunshou_choose' ||
            prompt.type === 'guohe_choose' ||
            prompt.type === 'fankui_choose') && (
            <TargetCardPickerModal
              prompt={prompt}
              onSubmit={(choice) => {
                void sendGameAction({
                  type: 'respond_prompt',
                  promptId: prompt.id,
                  choice,
                });
              }}
            />
          )}

        {/* Interactive 诸葛亮【观星】 Top/Bottom Ordering Modal */}
        {isMyPrompt &&
          prompt?.type === 'guanxing_order' &&
          prompt.candidateCards &&
          prompt.candidateCards.length > 0 && (
            <GuanxingModal
              prompt={prompt}
              onSubmit={(topCardIds, bottomCardIds) => {
                void sendGameAction({
                  type: 'respond_prompt',
                  promptId: prompt.id,
                  choice: { topCardIds, bottomCardIds },
                });
              }}
            />
          )}
      </main>

      {/* 3. COMMERCIAL ACTION CONTROLS + COUNTDOWN BAR (Inspired by 00:41-00:57!) */}
      <section className="relative z-20 px-2.5 pb-1 shrink-0 max-w-3xl mx-auto w-full safe-px space-y-1">
        {/* Contextual Action Buttons */}
        {isMyPrompt &&
        prompt &&
        ![
          'wugu_choose',
          'shunshou_choose',
          'guohe_choose',
          'fankui_choose',
          'guanxing_order',
        ].includes(prompt.type) ? (
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              disabled={!canSubmitAction}
              onClick={() => void handleConfirm()}
              className="sgs-btn-gold flex-1 max-w-[200px] py-2 rounded-xl text-xs font-black flex items-center justify-center gap-1 disabled:opacity-40"
            >
              <Check className="w-3.5 h-3.5 stroke-[3]" />
              {prompt.type === 'discard_cards'
                ? `确认弃牌 (${selectedCardIds.length}/${prompt.minCards})`
                : '确定'}
            </button>
            {prompt.type !== 'discard_cards' && (
              <button
                type="button"
                onClick={() => {
                  audioEngine.playClick();
                  void sendGameAction({
                    type: 'pass_prompt',
                    promptId: prompt.id,
                  });
                }}
                className="sgs-btn-ghost px-5 py-2 rounded-xl text-xs font-bold"
              >
                取消
              </button>
            )}
          </div>
        ) : isMyPlayTurn ? (
          <div className="flex items-center justify-center gap-2">
            {activeSkillMode === 'qingnang' && me.hp < me.maxHp && (
              <button
                type="button"
                onClick={() => {
                  audioEngine.playClick();
                  handleToggleTarget(me.playerId);
                }}
                className={`px-3 py-2 rounded-xl text-[11px] font-bold shrink-0 border ${
                  selectedTargetIds.includes(me.playerId)
                    ? 'bg-emerald-600 text-white border-emerald-200'
                    : 'bg-emerald-950/85 text-emerald-200 border-emerald-400/55'
                }`}
              >
                治自己
              </button>
            )}

            <button
              type="button"
              disabled={!canSubmitAction}
              onClick={() => void handleConfirm()}
              className={`flex-1 max-w-[190px] py-2 rounded-xl text-xs font-black flex items-center justify-center gap-1 transition disabled:opacity-40 ${
                canSubmitAction ? 'sgs-btn-gold' : 'sgs-btn-primary'
              }`}
            >
              <Check className="w-3.5 h-3.5 stroke-[3] shrink-0" />
              <span className="truncate">
                {activeSkillMode
                  ? '确定发动'
                  : primaryCard
                    ? `确定出牌`
                    : '确定'}
              </span>
            </button>

            {selectedCardIds.length > 0 || activeSkillMode ? (
              <button
                type="button"
                onClick={() => {
                  audioEngine.playClick();
                  setSelectedCardIds([]);
                  setSelectedTargetIds([]);
                  setActiveSkillMode(null);
                  setAsCardKey(null);
                }}
                className="sgs-btn-ghost px-4 py-2 rounded-xl text-xs font-bold shrink-0"
              >
                取消
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  audioEngine.playClick();
                  void sendGameAction({ type: 'end_play_phase' });
                }}
                className="sgs-btn-jade px-4 py-2 rounded-xl text-xs font-bold shrink-0"
              >
                结束出牌
              </button>
            )}
          </div>
        ) : null}

        {/* Smooth Action Countdown Progress Bar + Subtle Prompt Hint (like 00:41!) */}
        <div className="flex flex-col items-center gap-0.5">
          {(isMyPlayTurn || isMyPrompt) && (
            <div className="w-full max-w-[290px] h-[5px] rounded-full bg-black/55 border border-white/15 overflow-hidden">
              <div
                className={`h-full transition-all duration-150 rounded-full ${
                  timerPct < 25
                    ? 'bg-gradient-to-r from-[#ff4d3d] to-[#ff9b5e]'
                    : 'bg-gradient-to-r from-[#5ef29e] via-[#f5cf6e] to-[#ff9b5e]'
                }`}
                style={{ width: `${timerPct}%` }}
              />
            </div>
          )}
          <div className="text-[10.5px] font-medium text-[#fff2d6] text-shadow-strong text-center line-clamp-1 px-2">
            {hintLine}
          </div>
        </div>
      </section>

      {/* 4. COMMERCIAL BOTTOM DOCK: Dedicated Skill Strip + Hand Cards + Prominent Self Portrait */}
      <section className="relative z-20 bg-gradient-to-t from-[#090705]/98 via-[#15100c]/95 to-[#211812]/86 border-t border-[#e0b45c]/50 px-2 pt-1.5 pb-1.5 safe-pb safe-px shrink-0">
        <div className="max-w-3xl mx-auto w-full flex items-end gap-2">
          {/* LEFT: Dedicated Skill Capsule Bar + Equips + Large Overlapping Hand Cards */}
          <div className="flex-1 min-w-0 flex flex-col">
            {/* Commercial Horizontal Skill Bar right above Hand Cards (like 00:40-00:55!) */}
            <div className="flex items-center gap-1.5 mb-1 overflow-x-auto no-scrollbar">
              {mySkills.map((sk) => {
                const isActiveType = sk.type === 'active';
                const usedCount = me.skillUsedThisTurn[sk.id] ?? 0;
                const usedUp = isActiveType && sk.id !== 'rende' && usedCount >= 1;
                const isModeOn = activeSkillMode === sk.id;

                // Conversion skill activation checks (武圣 / 龙胆 / 奇袭)
                const canConvertWusheng =
                  sk.id === 'wusheng' &&
                  isMyPlayTurn &&
                  Boolean(primaryCard && isRed(primaryCard) && primaryCard.key !== 'slash');
                const canConvertLongdan =
                  sk.id === 'longdan' &&
                  isMyPlayTurn &&
                  Boolean(primaryCard && primaryCard.key === 'dodge');
                const canConvertQixi =
                  sk.id === 'qixi' &&
                  isMyPlayTurn &&
                  Boolean(primaryCard && isBlack(primaryCard) && primaryCard.key !== 'guohe');

                const isConvertReady = canConvertWusheng || canConvertLongdan || canConvertQixi;
                const isConvertOn =
                  (canConvertWusheng && asCardKey === 'slash') ||
                  (canConvertLongdan && asCardKey === 'slash') ||
                  (canConvertQixi && asCardKey === 'guohe');

                const canClickActive = isActiveType && isMyPlayTurn && !usedUp;

                return (
                  <button
                    key={sk.id}
                    type="button"
                    onClick={() => {
                      audioEngine.unlock();
                      audioEngine.playClick();
                      if (canConvertWusheng || canConvertLongdan) {
                        setAsCardKey(asCardKey === 'slash' ? null : 'slash');
                        return;
                      }
                      if (canConvertQixi) {
                        setAsCardKey(asCardKey === 'guohe' ? null : 'guohe');
                        return;
                      }
                      if (canClickActive) {
                        setSelectedCardIds([]);
                        setSelectedTargetIds([]);
                        setAsCardKey(null);
                        setActiveSkillMode(isModeOn ? null : sk.id);
                        return;
                      }
                      setInspectedPlayerId(me.playerId);
                    }}
                    className={`relative px-2.5 py-1 rounded-lg text-[11px] font-serif-cn font-bold flex items-center gap-1 shrink-0 border transition-all ${
                      isModeOn || isConvertOn
                        ? 'bg-gradient-to-b from-[#ffe494] to-[#c98b24] text-[#1c1106] border-white shadow-[0_0_12px_rgba(255,224,138,0.75)] scale-[1.03]'
                        : canClickActive || isConvertReady
                          ? 'bg-gradient-to-b from-[#335e46] to-[#1b3828] text-[#d6ffe8] border-[#6ef5a9]/80 shadow-[0_0_10px_rgba(94,242,158,0.35)]'
                          : 'bg-black/45 text-[#bfb097] border-white/15'
                    }`}
                  >
                    {(canClickActive || isConvertReady) && (
                      <Sparkles className="w-2.5 h-2.5 shrink-0" />
                    )}
                    <span>{sk.name}</span>
                    {isActiveType && sk.id !== 'rende' && (
                      <span
                        className={`ml-0.5 text-[9px] font-mono px-1 rounded-full ${
                          usedUp
                            ? 'bg-black/50 text-[#7d7262]'
                            : 'bg-black/40 text-[#ffe08a]'
                        }`}
                      >
                        {usedUp ? 0 : 1}
                      </span>
                    )}
                  </button>
                );
              })}

              {/* Self Judge / Hand Counter Badges inline */}
              <span className="ml-auto px-1.5 py-0.5 rounded bg-[#d4a857]/18 border border-[#e6be73]/35 text-[9.5px] font-bold text-[#ffe08a] shrink-0">
                手牌 {myHand.length}
              </span>
              {me.judgeZone.map((j) => (
                <span
                  key={j.id}
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-600/95 text-[9.5px] text-white font-bold shrink-0"
                >
                  <Zap className="w-2.5 h-2.5" /> {j.name}
                </span>
              ))}
            </div>

            {/* Hand Cards Fan */}
            <div className="flex items-end overflow-x-auto no-scrollbar pt-4 pb-0.5 px-0.5 min-h-[120px] min-[380px]:min-h-[130px] md:min-h-[144px]">
              {myHand.length === 0 ? (
                <div className="w-full h-[104px] rounded-xl border border-dashed border-[#e0b45c]/30 bg-black/25 flex items-center justify-center text-xs text-[#a99779]">
                  {hasSkill(me, 'kongcheng') ? '空城计生效中（无手牌）' : '当前暂无手牌'}
                </div>
              ) : (
                myHand.map((card, idx) => {
                  const eligible = isCardEligible(card);
                  const selected = selectedCardIds.includes(card.id);
                  return (
                    <CardTile
                      key={card.id}
                      card={card}
                      size="hand"
                      overlapped={myHand.length >= 4}
                      dealIndex={isInitialDeal ? idx : undefined}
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

          {/* RIGHT: Prominent Large Self General Portrait + Attached Equip Strip */}
          <div className="shrink-0 flex flex-col items-center relative">
            <button
              type="button"
              onClick={() => {
                audioEngine.unlock();
                audioEngine.playClick();
                setInspectedPlayerId(me.playerId);
              }}
              className={`relative w-[96px] h-[138px] min-[380px]:w-[106px] min-[380px]:h-[148px] md:w-[122px] md:h-[168px] rounded-xl overflow-hidden border-2 transition-all ${
                !me.alive
                  ? 'border-stone-600 grayscale brightness-55'
                  : isMyPlayTurn || isMyPrompt
                    ? 'border-[#5ef29e] shadow-[0_0_22px_rgba(94,242,158,0.65)]'
                    : 'border-[#e6be73] shadow-[0_8px_20px_rgba(0,0,0,0.65)]'
              } ${myVfx?.kind === 'damage' ? 'animate-damage-shake' : ''} ${
                myVfx?.kind === 'dodge' ? 'animate-dodge-slide' : ''
              }`}
            >
              <img
                src={myArt.portraitUrl}
                alt={me.general?.name ?? me.nickname}
                draggable={false}
                className="absolute inset-0 w-full h-full object-cover object-top"
              />
              <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-transparent to-black/86 pointer-events-none" />

              {/* Left Kingdom + Vertical Calligraphy Name */}
              <div className="absolute top-1.5 left-1.5 flex flex-col items-center gap-0.5 z-10">
                <span
                  className={`w-[18px] h-[18px] rounded-full border text-[9.5px] font-black flex items-center justify-center shadow ${myKingdom.cls}`}
                >
                  {myKingdom.label}
                </span>
                <span className="vertical-cn font-serif-cn text-[12.5px] min-[380px]:text-[13px] font-bold text-[#fff8e6] text-shadow-strong leading-none">
                  {me.general?.name ?? me.nickname}
                </span>
              </div>

              {/* Top-Right Secret Identity Seal */}
              <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-gradient-to-b from-[#f5cf6e] to-[#b57e1f] border border-[#fff0b8] text-[#1c1106] text-[9px] min-[380px]:text-[9.5px] font-black shadow z-10">
                {ID_LABEL[game.myIdentity]}
              </span>

              {/* Bottom Attached Equips + HP Jade Beads (just like 00:54 in video!) */}
              <div className="absolute inset-x-0 bottom-0 px-1.5 pb-1 pt-2 flex flex-col gap-0.5 z-10">
                {(me.equips.weapon ||
                  me.equips.armor ||
                  me.equips.plusHorse ||
                  me.equips.minusHorse) && (
                  <div className="flex flex-col gap-[2px] mb-0.5">
                    {me.equips.weapon && (
                      <span className="inline-flex items-center justify-between gap-0.5 px-1.5 py-[1px] rounded bg-[#5e221b]/90 border border-[#f5c26b]/55 text-[8.5px] font-semibold text-[#ffe8d6] truncate">
                        <span className="inline-flex items-center gap-0.5 truncate">
                          <Sword className="w-2.5 h-2.5 shrink-0 text-[#ffab73]" />
                          <span className="truncate">{me.equips.weapon.name}</span>
                        </span>
                        <span className="font-mono text-[#ffe08a] shrink-0">
                          {me.equips.weapon.attackRange ?? 1}
                        </span>
                      </span>
                    )}
                    {me.equips.armor && (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-[1px] rounded bg-[#183b5c]/90 border border-sky-300/50 text-[8.5px] text-sky-100 truncate">
                        <Shield className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate">{me.equips.armor.name}</span>
                      </span>
                    )}
                    {(me.equips.plusHorse || me.equips.minusHorse) && (
                      <div className="flex gap-1">
                        {me.equips.plusHorse && (
                          <span className="px-1 py-[0.5px] rounded bg-emerald-900/90 text-[8px] font-bold text-emerald-100">
                            +1马
                          </span>
                        )}
                        {me.equips.minusHorse && (
                          <span className="px-1 py-[0.5px] rounded bg-orange-900/90 text-[8px] font-bold text-orange-100">
                            -1马
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-center gap-1">
                  {Array.from({ length: me.maxHp }).map((_, i) => (
                    <span
                      key={i}
                      className={`w-[10px] h-[10px] min-[380px]:w-[11px] min-[380px]:h-[11px] rounded-full border ${
                        i < me.hp
                          ? me.hp <= 1
                            ? 'bg-[#e6392e] border-[#ffb4ad] shadow-[0_0_6px_#ff4d42]'
                            : 'bg-gradient-to-b from-[#6ef5a9] to-[#239957] border-[#c8ffe0]'
                          : 'bg-black/62 border-white/25'
                      }`}
                    />
                  ))}
                </div>
                <div className="text-[8.5px] text-center font-semibold text-[#ffe08a] bg-black/55 rounded py-[1px]">
                  {me.seatIndex + 1}号位 · 详情
                </div>
              </div>

              {/* Self Damage Slash / Heal Ring / Floating VFX */}
              {myVfx?.kind === 'damage' && (
                <div
                  key={`self_slash_${myVfx.id}`}
                  className="absolute left-1/2 top-1/2 w-[150%] h-[7px] z-30 pointer-events-none animate-slash-cut bg-gradient-to-r from-transparent via-[#fff8d6] to-transparent shadow-[0_0_16px_4px_rgba(255,70,30,0.95)]"
                />
              )}
              {myVfx?.kind === 'heal' && (
                <div
                  key={`self_heal_${myVfx.id}`}
                  className="absolute inset-2 rounded-full border-4 border-[#6ef5a9] z-30 pointer-events-none animate-heal-ring"
                />
              )}
              {myVfx?.kind === 'dodge' && (
                <div
                  key={`self_dodge_shield_${myVfx.id}`}
                  className="absolute inset-0 z-30 pointer-events-none flex items-center justify-center animate-dodge-shield"
                >
                  <div className="w-[82%] h-[82%] rounded-full border-[3px] border-[#9be7ff] bg-gradient-to-br from-sky-300/35 via-transparent to-cyan-400/25 shadow-[0_0_22px_rgba(125,225,255,0.95),inset_0_0_16px_rgba(186,242,255,0.65)]" />
                </div>
              )}
              {myVfx && (
                <div
                  key={myVfx.id}
                  className={`absolute left-1/2 top-1/2 z-30 pointer-events-none animate-float-combat font-serif-cn font-black text-shadow-strong whitespace-nowrap ${
                    myVfx.kind === 'damage'
                      ? 'text-3xl text-[#ff3b2f]'
                      : myVfx.kind === 'heal'
                        ? 'text-2xl text-[#5ef29e]'
                        : myVfx.kind === 'dodge'
                          ? 'text-2xl px-2.5 py-0.5 rounded-full bg-gradient-to-b from-sky-500/90 to-blue-900/95 border-2 border-[#d4f6ff] text-[#ffffff] shadow-[0_0_18px_rgba(125,225,255,0.95)]'
                          : 'text-xs px-2 py-0.5 rounded-full bg-[#b83227]/95 border border-[#ffe08a] text-[#fff6d6]'
                  }`}
                >
                  {myVfx.text}
                </div>
              )}
            </button>

            {game.myIdentity === 'lord' && (
              <Crown className="w-4 h-4 text-[#ffe08a] drop-shadow absolute -top-2 left-0 z-20 pointer-events-none" />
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

      {/* Modals: Commercial Parchment Scroll General & Skill Inspector (Works for Self & ALL Opponents!) */}
      {inspectedPlayer && inspectedPlayer.general && (
        <GeneralScrollInspector
          player={inspectedPlayer}
          isSelf={inspectedPlayer.playerId === me.playerId}
          myIdentity={game.myIdentity}
          isMyPlayTurn={isMyPlayTurn}
          onClose={() => setInspectedPlayerId(null)}
        />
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

/** Commercial Guofeng Parchment Scroll Inspector Modal (Matches 00:29 & 01:06 in reference video!) */
function GeneralScrollInspector({
  player,
  isSelf,
  myIdentity,
  isMyPlayTurn,
  onClose,
}: {
  player: ClientPlayerView;
  isSelf: boolean;
  myIdentity: Identity;
  isMyPlayTurn: boolean;
  onClose: () => void;
}) {
  const gen = player.general!;
  const art = getGeneralArt(gen.id);
  const kBadge = KINGDOM_BADGE[gen.kingdom];
  const displayIdentity = isSelf ? myIdentity : player.identity;
  const range = player.equips.weapon?.attackRange ?? 1;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3.5"
      onClick={onClose}
    >
      <div
        className="sgs-scroll-card w-full max-w-md rounded-2xl overflow-hidden text-[#2a1c12]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Wood/Gold Header Bar */}
        <div className="bg-gradient-to-r from-[#2c1d13] via-[#4a311e] to-[#2c1d13] px-4 py-2.5 flex items-center justify-between border-b border-[#d4a857]/60">
          <div className="flex items-center gap-2 min-w-0">
            <span className={`px-1.5 py-0.5 rounded text-[10px] font-black border ${kBadge.cls}`}>
              {kBadge.label}
            </span>
            <h3 className="font-serif-cn text-base font-black text-[#fff3d6] truncate">
              {gen.name} · <span className="text-xs text-[#ffe08a] font-semibold">{gen.title}</span>
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-full bg-black/35 text-[#f4ead5] active:scale-95"
            aria-label="关闭武将详情"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Left Portrait + Right Skill Scroll Body */}
        <div className="p-3.5 flex gap-3 max-h-[72dvh] overflow-y-auto">
          {/* Left Column: Tall Portrait & Stats */}
          <div className="w-[106px] shrink-0 space-y-2">
            <div className="relative w-full aspect-[3/4] rounded-xl overflow-hidden border-2 border-[#b58435] shadow-md">
              <img
                src={art.portraitUrl}
                alt={gen.name}
                className="w-full h-full object-cover object-top"
              />
            </div>
            <div className="rounded-xl bg-[#2a1c12]/10 border border-[#b58435]/35 p-2 text-[10.5px] space-y-1">
              <div className="flex justify-between">
                <span className="text-[#6b533b]">座位</span>
                <span className="font-bold">{player.seatIndex + 1}号位</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6b533b]">身份</span>
                <span className="font-bold">
                  {displayIdentity ? ID_LABEL[displayIdentity] : '暗置'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6b533b]">体力</span>
                <span className="font-bold text-emerald-800">
                  {player.hp}/{player.maxHp}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6b533b]">攻击距</span>
                <span className="font-bold">{range}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6b533b]">手牌</span>
                <span className="font-bold">{player.handCount} 张</span>
              </div>
            </div>
          </div>

          {/* Right Column: Lore + Skills + Equips */}
          <div className="flex-1 min-w-0 space-y-2.5">
            <p className="text-[11px] text-[#5e4630] leading-snug italic border-b border-[#b58435]/30 pb-2">
              {art.lore}
            </p>

            <div className="space-y-2">
              {gen.skills.map((sk) => {
                const used =
                  sk.type === 'active' &&
                  sk.id !== 'rende' &&
                  (player.skillUsedThisTurn[sk.id] ?? 0) >= 1;
                const statusLabel =
                  sk.type === 'passive'
                    ? '锁定/常驻'
                    : sk.type === 'trigger'
                      ? '自动触发'
                      : !isSelf
                        ? '主动技能'
                        : used
                          ? '本回合已用'
                          : isMyPlayTurn
                            ? '当前可发动'
                            : '出牌阶段可用';
                return (
                  <div
                    key={sk.id}
                    className="rounded-xl bg-white/55 border border-[#c4994f]/55 p-2.5 space-y-1 shadow-xs"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-serif-cn text-xs font-black text-[#8f241b]">
                        【{sk.name}】
                      </span>
                      <span
                        className={`px-1.5 py-[1px] rounded text-[9.5px] font-bold ${
                          statusLabel === '当前可发动'
                            ? 'bg-emerald-700 text-white'
                            : 'bg-[#2a1c12]/12 text-[#5c4530]'
                        }`}
                      >
                        {statusLabel}
                      </span>
                    </div>
                    <p className="text-[11.5px] leading-relaxed text-[#2c1e14]">
                      {sk.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
