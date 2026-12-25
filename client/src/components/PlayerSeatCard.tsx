import { Bot, Crown, Heart, Shield, Skull, Sword, Zap } from 'lucide-react';
import type { ClientPlayerView, Identity, Kingdom } from '../../../shared/src/types';
import { getGeneralArt } from '../assets/artRegistry';
import { audioEngine } from '../lib/audioEngine';

const KINGDOM_FRAME: Record<Kingdom, { label: string; border: string; crest: string }> = {
  wei: {
    label: '魏',
    border: 'border-[#5a94d6]',
    crest: 'bg-gradient-to-b from-[#2f639e] to-[#1a3a61] text-[#eaf4ff] border-[#8cc1fa]',
  },
  shu: {
    label: '蜀',
    border: 'border-[#d9624c]',
    crest: 'bg-gradient-to-b from-[#b83227] to-[#6e1a13] text-[#fff2e0] border-[#f5a973]',
  },
  wu: {
    label: '吴',
    border: 'border-[#4bb383]',
    crest: 'bg-gradient-to-b from-[#257a54] to-[#12422d] text-[#e6fff4] border-[#8ce6bd]',
  },
  qun: {
    label: '群',
    border: 'border-[#d6ae58]',
    crest: 'bg-gradient-to-b from-[#997228] to-[#593f11] text-[#fff8e0] border-[#f5da89]',
  },
};

const IDENTITY_SEAL: Record<Identity, { label: string; cls: string }> = {
  lord: {
    label: '主',
    cls: 'bg-gradient-to-b from-[#f5cf6e] to-[#b57e1f] text-[#211306] border-[#fff0b8]',
  },
  loyalist: {
    label: '忠',
    cls: 'bg-gradient-to-b from-[#e08b36] to-[#944d12] text-white border-[#ffd099]',
  },
  rebel: {
    label: '反',
    cls: 'bg-gradient-to-b from-[#339962] to-[#195735] text-white border-[#99f0bf]',
  },
  renegade: {
    label: '内',
    cls: 'bg-gradient-to-b from-[#4a74b0] to-[#233d63] text-white border-[#a3c7fa]',
  },
};

export interface SeatVfxEvent {
  id: string;
  kind: 'damage' | 'heal' | 'skill' | 'dodge' | 'equip';
  text: string;
}

interface PlayerSeatCardProps {
  player: ClientPlayerView;
  isCurrentTurn: boolean;
  isPromptTarget: boolean;
  isSelectable: boolean;
  isSelectedTarget: boolean;
  targetTone?: 'attack' | 'support';
  distance?: number;
  variant?: 'far' | 'flank';
  vfx?: SeatVfxEvent | null;
  onSelect?: () => void;
  onInspect?: () => void;
}

export function PlayerSeatCard({
  player,
  isCurrentTurn,
  isPromptTarget,
  isSelectable,
  isSelectedTarget,
  targetTone = 'attack',
  distance,
  variant = 'far',
  vfx = null,
  onSelect,
  onInspect,
}: PlayerSeatCardProps) {
  const art = getGeneralArt(player.general?.id);
  const kStyle = KINGDOM_FRAME[player.general?.kingdom ?? art.kingdom];
  const idSeal = player.identity ? IDENTITY_SEAL[player.identity] : null;
  const generalName = player.general?.name ?? player.nickname;

  const cardSize =
    variant === 'flank'
      ? 'w-[86px] h-[124px] min-[380px]:w-[96px] min-[380px]:h-[136px] md:w-[118px] md:h-[164px]'
      : 'w-[84px] h-[118px] min-[380px]:w-[92px] min-[380px]:h-[128px] md:w-[114px] md:h-[156px]';

  const hasEquips = Boolean(
    player.equips.weapon ||
      player.equips.armor ||
      player.equips.plusHorse ||
      player.equips.minusHorse,
  );

  const handleTap = () => {
    audioEngine.unlock();
    if (isSelectable && onSelect) {
      audioEngine.playClick();
      onSelect();
      return;
    }
    if (onInspect) {
      audioEngine.playClick();
      onInspect();
    }
  };

  return (
    <div className="flex flex-col items-center select-none relative">
      {/* Main Tall Portrait Card */}
      <button
        type="button"
        onClick={handleTap}
        className={`relative ${cardSize} rounded-[11px] overflow-hidden border-[1.8px] transition-all duration-200 ${
          !player.alive
            ? 'border-stone-600 grayscale brightness-55'
            : isSelectedTarget
              ? 'border-[#ffe07d] scale-[1.06] z-20 animate-target-glow'
              : isSelectable
                ? targetTone === 'support'
                  ? 'border-[#6ef5a9] z-20 shadow-[0_0_20px_rgba(94,242,158,0.65)] active:scale-95'
                  : 'border-[#ff6b52] z-20 animate-target-glow active:scale-95'
                : isCurrentTurn || isPromptTarget
                  ? 'border-[#ffe07d] z-10 animate-turn-glow'
                  : `${kStyle.border} shadow-[0_8px_18px_rgba(0,0,0,0.58)] active:scale-[0.97]`
        } ${vfx?.kind === 'damage' ? 'animate-damage-shake' : ''} ${
          vfx?.kind === 'dodge' ? 'animate-dodge-slide' : ''
        }`}
      >
        {/* Full-Bleed Character Portrait */}
        <img
          src={art.portraitUrl}
          alt={generalName}
          draggable={false}
          className="absolute inset-0 w-full h-full object-cover object-top"
        />

        {/* Subtle Top/Bottom Readability Vignette (keeps face completely unobstructed!) */}
        <div className="absolute inset-0 bg-gradient-to-b from-black/38 via-transparent to-black/84 pointer-events-none" />

        {/* Left Vertical Name + Kingdom Crest */}
        <div className="absolute top-1 left-1 flex flex-col items-center gap-0.5 z-10">
          <span
            className={`w-[17px] h-[17px] rounded-full border text-[9px] font-extrabold flex items-center justify-center shadow ${kStyle.crest}`}
          >
            {kStyle.label}
          </span>
          <span className="vertical-cn font-serif-cn text-[11.5px] min-[380px]:text-[12px] font-bold text-[#fff7e6] text-shadow-strong tracking-tight leading-none">
            {generalName}
          </span>
        </div>

        {/* Top-Right Identity Seal & Judge Markers */}
        <div className="absolute top-1 right-1 flex flex-col items-end gap-1 z-10">
          {idSeal ? (
            <span
              className={`w-[19px] h-[19px] rounded-full border text-[10px] font-black flex items-center justify-center shadow ${idSeal.cls}`}
            >
              {idSeal.label}
            </span>
          ) : (
            <span className="w-[18px] h-[18px] rounded-full bg-black/62 border border-[#e6be73]/40 text-[9px] font-bold text-[#d4c3a3] flex items-center justify-center">
              暗
            </span>
          )}
          {player.judgeZone.map((j) => (
            <span
              key={j.id}
              className="px-1 py-[1px] rounded bg-amber-600/92 border border-amber-200/70 text-[8.5px] font-bold text-white shadow flex items-center gap-0.5"
            >
              <Zap className="w-2 h-2" />
              {j.key === 'lebusishu' ? '乐' : '闪'}
            </span>
          ))}
        </div>

        {/* Bottom Overlay inside Portrait: Compact Equips + HP Magatama + Hand Count */}
        <div className="absolute inset-x-0 bottom-0 px-1.5 pb-1 pt-2 flex flex-col gap-0.5 z-10">
          {hasEquips && (
            <div className="flex flex-wrap items-center gap-0.5">
              {player.equips.weapon && (
                <span className="inline-flex items-center gap-0.5 px-1 py-[1px] rounded bg-black/78 border border-[#f5c26b]/60 text-[8px] font-semibold text-[#ffe4ad] truncate max-w-full">
                  <Sword className="w-2 h-2 shrink-0 text-[#ff9b70]" />
                  <span className="truncate">
                    {player.equips.weapon.name}
                    {player.equips.weapon.attackRange ? ` ${player.equips.weapon.attackRange}` : ''}
                  </span>
                </span>
              )}
              {player.equips.armor && (
                <span className="inline-flex items-center gap-0.5 px-1 py-[1px] rounded bg-[#15314d]/88 border border-sky-300/55 text-[8px] text-sky-100">
                  <Shield className="w-2 h-2 shrink-0" />
                  {player.equips.armor.name.slice(0, 2)}
                </span>
              )}
              {player.equips.plusHorse && (
                <span className="px-1 py-[1px] rounded bg-emerald-900/90 text-[7.5px] font-bold text-emerald-200">
                  +1
                </span>
              )}
              {player.equips.minusHorse && (
                <span className="px-1 py-[1px] rounded bg-orange-900/90 text-[7.5px] font-bold text-orange-200">
                  -1
                </span>
              )}
            </div>
          )}

          {/* HP Magatama + Hand Card Counter */}
          <div className="flex items-center justify-between gap-1">
            <div className="flex items-center gap-[2.5px]">
              {Array.from({ length: Math.min(player.maxHp, 5) }).map((_, i) => (
                <span
                  key={i}
                  className={`w-[8.5px] h-[8.5px] min-[380px]:w-[9.5px] min-[380px]:h-[9.5px] rounded-full border ${
                    i < player.hp
                      ? player.hp <= 1
                        ? 'bg-[#e6392e] border-[#ffb4ad] shadow-[0_0_5px_#ff4d42]'
                        : 'bg-gradient-to-b from-[#6ef5a9] to-[#239957] border-[#c8ffe0]'
                      : 'bg-black/62 border-white/25'
                  }`}
                />
              ))}
            </div>
            <span className="px-1.5 py-[1px] rounded bg-black/78 border border-[#e6be73]/60 text-[9px] font-mono font-bold text-[#ffdf94] leading-none">
              {player.handCount}
            </span>
          </div>
        </div>

        {/* Active / Prompting Ribbon */}
        {(isCurrentTurn || isPromptTarget) && player.alive && (
          <div className="absolute top-0 inset-x-0 flex justify-center pointer-events-none z-10">
            <span className="px-1.5 py-[1px] rounded-b bg-gradient-to-r from-[#b83227] via-[#e35a36] to-[#b83227] text-[8.5px] font-bold text-[#fff4d6] shadow">
              {isPromptTarget ? '响应中…' : '行动中'}
            </span>
          </div>
        )}

        {/* Commercial Red Crossed-Swords / Reticle Target Overlay (like 00:57 in video!) */}
        {isSelectable && (
          <div
            className={`absolute inset-0 flex flex-col items-center justify-center z-20 ${
              targetTone === 'support' ? 'bg-emerald-500/20' : 'bg-[#d9261c]/22'
            }`}
          >
            <div className="animate-reticle relative flex items-center justify-center">
              {targetTone === 'support' ? (
                <div className="w-11 h-11 rounded-full bg-emerald-600/85 border-2 border-[#c8ffe0] flex items-center justify-center shadow-[0_0_18px_rgba(52,211,153,0.9)]">
                  <Heart className="w-6 h-6 text-white fill-white" />
                </div>
              ) : (
                <svg
                  viewBox="0 0 64 64"
                  className="w-12 h-12 drop-shadow-[0_0_10px_rgba(255,40,24,0.95)]"
                >
                  <circle
                    cx="32"
                    cy="32"
                    r="24"
                    fill="rgba(160,18,12,0.45)"
                    stroke={isSelectedTarget ? '#ffe07d' : '#ff5e47'}
                    strokeWidth="3"
                  />
                  <path
                    d="M17 17 L47 47 M47 17 L17 47"
                    stroke={isSelectedTarget ? '#fff5c2' : '#ffffff'}
                    strokeWidth="6.5"
                    strokeLinecap="round"
                  />
                  <path
                    d="M17 17 L47 47 M47 17 L17 47"
                    stroke={isSelectedTarget ? '#ffae33' : '#ff3b2f'}
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                </svg>
              )}
            </div>
            <span
              className={`mt-0.5 px-2 py-[1px] rounded-full text-[9px] font-black shadow-lg ${
                isSelectedTarget
                  ? 'bg-[#ffe07d] text-[#1f1208]'
                  : targetTone === 'support'
                    ? 'bg-emerald-400 text-[#0c2618]'
                    : 'bg-[#d92b1e] text-[#fff6e0] border border-[#ffd08a]/70'
              }`}
            >
              {isSelectedTarget ? '✓ 已锁定' : targetTone === 'support' ? '点选施援' : '锁定目标'}
            </span>
          </div>
        )}

        {/* Eliminated Stamp */}
        {!player.alive && (
          <div className="absolute inset-0 bg-black/48 flex flex-col items-center justify-center z-20">
            <div className="px-2 py-0.5 rounded border-2 border-[#d93829] bg-black/78 text-[#ff6b5e] font-serif-cn text-sm font-black tracking-widest -rotate-12 shadow-lg flex items-center gap-1">
              <Skull className="w-3.5 h-3.5" /> 阵亡
            </div>
          </div>
        )}

        {/* Diagonal Blade Slash VFX on Damage */}
        {vfx?.kind === 'damage' && (
          <div
            key={`slash_${vfx.id}`}
            className="absolute left-1/2 top-1/2 w-[150%] h-[7px] z-30 pointer-events-none animate-slash-cut bg-gradient-to-r from-transparent via-[#fff8d6] to-transparent shadow-[0_0_16px_4px_rgba(255,70,30,0.95)]"
          />
        )}

        {/* Rising Emerald Aura on Heal */}
        {vfx?.kind === 'heal' && (
          <div
            key={`heal_${vfx.id}`}
            className="absolute inset-2 rounded-full border-4 border-[#6ef5a9] z-30 pointer-events-none animate-heal-ring shadow-[0_0_20px_rgba(94,242,158,0.85)]"
          />
        )}

        {/* Silver-Blue Crescent Shield & Wind Barrier on Dodge (闪!) */}
        {vfx?.kind === 'dodge' && (
          <div
            key={`dodge_shield_${vfx.id}`}
            className="absolute inset-0 z-30 pointer-events-none flex items-center justify-center animate-dodge-shield"
          >
            <div className="w-[82%] h-[82%] rounded-full border-[3px] border-[#9be7ff] bg-gradient-to-br from-sky-300/35 via-transparent to-cyan-400/25 shadow-[0_0_22px_rgba(125,225,255,0.95),inset_0_0_16px_rgba(186,242,255,0.65)]" />
          </div>
        )}

        {/* Floating Damage / Heal / Dodge / Skill / Equip VFX */}
        {vfx && (
          <div
            key={vfx.id}
            className={`absolute left-1/2 top-1/2 z-30 pointer-events-none animate-float-combat font-serif-cn font-black text-shadow-strong whitespace-nowrap ${
              vfx.kind === 'damage'
                ? 'text-3xl text-[#ff3b2f] drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]'
                : vfx.kind === 'heal'
                  ? 'text-2xl text-[#5ef29e]'
                  : vfx.kind === 'dodge'
                    ? 'text-2xl px-2.5 py-0.5 rounded-full bg-gradient-to-b from-sky-500/90 to-blue-900/95 border-2 border-[#d4f6ff] text-[#ffffff] shadow-[0_0_18px_rgba(125,225,255,0.95)]'
                    : vfx.kind === 'equip'
                      ? 'text-xs px-2 py-0.5 rounded-full bg-amber-900/92 border border-[#ffe08a] text-[#fff4d6]'
                      : 'text-sm px-2 py-0.5 rounded-full bg-[#b83227]/92 border border-[#ffe07d] text-[#fff6d6]'
            }`}
          >
            {vfx.text}
          </div>
        )}
      </button>

      {/* Lord Crown Badge */}
      {player.identity === 'lord' && (
        <Crown className="w-4 h-4 text-[#ffe07d] drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)] absolute -top-2 left-0 z-20 pointer-events-none" />
      )}

      {/* Clean Caption Underneath Portrait */}
      <div className="mt-1 text-center leading-tight max-w-[96px]">
        <div className="flex items-center justify-center gap-0.5 text-[9.5px] min-[380px]:text-[10px] font-semibold text-[#fff7e8] text-shadow-strong truncate">
          {player.isAI && <Bot className="w-2.5 h-2.5 text-[#ffe07d] shrink-0" />}
          <span className="truncate">{player.nickname}</span>
        </div>
        <div className="text-[8.5px] min-[380px]:text-[9px] font-medium text-[#f0dec0] text-shadow-strong">
          {player.seatIndex + 1}号位
          {typeof distance === 'number' && player.alive ? ` 距离:${distance}` : ''}
          {!player.isOnline && !player.isAI ? ' · 离线' : ''}
        </div>
      </div>
    </div>
  );
}
