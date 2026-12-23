import { Bot, Crown, Shield, Skull, Sword, Zap } from 'lucide-react';
import type { ClientPlayerView, Identity, Kingdom } from '../../../shared/src/types';
import { getGeneralArt } from '../assets/artRegistry';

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
  lord: { label: '主', cls: 'bg-gradient-to-b from-[#f5cf6e] to-[#b57e1f] text-[#211306] border-[#fff0b8]' },
  loyalist: { label: '忠', cls: 'bg-gradient-to-b from-[#e08b36] to-[#944d12] text-white border-[#ffd099]' },
  rebel: { label: '反', cls: 'bg-gradient-to-b from-[#339962] to-[#195735] text-white border-[#99f0bf]' },
  renegade: { label: '内', cls: 'bg-gradient-to-b from-[#4a74b0] to-[#233d63] text-white border-[#a3c7fa]' },
};

export interface SeatVfxEvent {
  id: string;
  kind: 'damage' | 'heal' | 'skill';
  text: string;
}

interface PlayerSeatCardProps {
  player: ClientPlayerView;
  isCurrentTurn: boolean;
  isPromptTarget: boolean;
  isSelectable: boolean;
  isSelectedTarget: boolean;
  distance?: number;
  variant?: 'far' | 'flank';
  vfx?: SeatVfxEvent | null;
  onSelect?: () => void;
}

export function PlayerSeatCard({
  player,
  isCurrentTurn,
  isPromptTarget,
  isSelectable,
  isSelectedTarget,
  distance,
  variant = 'far',
  vfx = null,
  onSelect,
}: PlayerSeatCardProps) {
  const art = getGeneralArt(player.general?.id);
  const kStyle = KINGDOM_FRAME[player.general?.kingdom ?? art.kingdom];
  const idSeal = player.identity ? IDENTITY_SEAL[player.identity] : null;
  const generalName = player.general?.name ?? player.nickname;

  const cardSize =
    variant === 'flank'
      ? 'w-[94px] h-[132px]'
      : 'w-[90px] h-[124px]';

  const hasEquips = Boolean(
    player.equips.weapon ||
      player.equips.armor ||
      player.equips.plusHorse ||
      player.equips.minusHorse,
  );

  return (
    <div className="flex flex-col items-center select-none relative">
      {/* Main Tall Portrait Card */}
      <button
        type="button"
        onClick={isSelectable ? onSelect : undefined}
        disabled={!isSelectable}
        className={`relative ${cardSize} rounded-[11px] overflow-hidden border-[1.8px] transition-all duration-200 ${
          !player.alive
            ? 'border-stone-600 grayscale brightness-55'
            : isSelectedTarget
              ? 'border-[#ffe07d] scale-[1.05] z-20 animate-target-glow'
              : isSelectable
                ? 'border-[#ff8a65] z-20 animate-target-glow active:scale-95'
                : isCurrentTurn || isPromptTarget
                  ? 'border-[#ffe07d] z-10 animate-turn-glow'
                  : `${kStyle.border} shadow-[0_8px_18px_rgba(0,0,0,0.55)]`
        } ${vfx?.kind === 'damage' ? 'animate-damage-shake' : ''}`}
      >
        {/* Full-Bleed Character Portrait */}
        <img
          src={art.portraitUrl}
          alt={generalName}
          draggable={false}
          className="absolute inset-0 w-full h-full object-cover object-top"
        />

        {/* Subtle Top/Bottom Readability Vignette (keeps face completely unobstructed!) */}
        <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-transparent to-black/82 pointer-events-none" />

        {/* Left Vertical Name + Kingdom Crest (authentic commercial Sanguosha layout) */}
        <div className="absolute top-1 left-1 flex flex-col items-center gap-0.5 z-10">
          <span
            className={`w-[17px] h-[17px] rounded-full border text-[9px] font-extrabold flex items-center justify-center shadow ${kStyle.crest}`}
          >
            {kStyle.label}
          </span>
          <span className="vertical-cn font-serif-cn text-[12px] font-bold text-[#fff7e6] text-shadow-strong tracking-tight leading-none">
            {generalName}
          </span>
        </div>

        {/* Top-Right Identity Seal */}
        <div className="absolute top-1 right-1 flex flex-col items-end gap-1 z-10">
          {idSeal ? (
            <span
              className={`w-[19px] h-[19px] rounded-full border text-[10px] font-black flex items-center justify-center shadow ${idSeal.cls}`}
            >
              {idSeal.label}
            </span>
          ) : (
            <span className="w-[18px] h-[18px] rounded-full bg-black/60 border border-[#e6be73]/40 text-[9px] font-bold text-[#d4c3a3] flex items-center justify-center">
              暗
            </span>
          )}
          {player.judgeZone.map((j) => (
            <span
              key={j.id}
              className="px-1 py-[1px] rounded bg-amber-600/90 border border-amber-200/70 text-[8.5px] font-bold text-white shadow flex items-center gap-0.5"
            >
              <Zap className="w-2 h-2" />
              {j.key === 'lebusishu' ? '乐' : '闪'}
            </span>
          ))}
        </div>

        {/* Bottom Overlay inside Portrait: Equips + HP Magatama + Hand Count */}
        <div className="absolute inset-x-0 bottom-0 px-1.5 pb-1 pt-2 flex flex-col gap-0.5 z-10">
          {/* Compact Equip Line */}
          {hasEquips && (
            <div className="flex flex-wrap items-center gap-0.5">
              {player.equips.weapon && (
                <span className="inline-flex items-center gap-0.5 px-1 py-[1px] rounded bg-black/72 border border-[#f5c26b]/55 text-[8px] font-semibold text-[#ffe4ad] truncate max-w-full">
                  <Sword className="w-2 h-2 shrink-0 text-[#ff9b70]" />
                  <span className="truncate">{player.equips.weapon.name}</span>
                </span>
              )}
              {player.equips.armor && (
                <span className="inline-flex items-center gap-0.5 px-1 py-[1px] rounded bg-[#15314d]/85 border border-sky-300/50 text-[8px] text-sky-100">
                  <Shield className="w-2 h-2 shrink-0" />
                  {player.equips.armor.name.slice(0, 2)}
                </span>
              )}
              {player.equips.plusHorse && (
                <span className="px-1 py-[1px] rounded bg-emerald-900/85 text-[7.5px] font-bold text-emerald-200">
                  +1
                </span>
              )}
              {player.equips.minusHorse && (
                <span className="px-1 py-[1px] rounded bg-orange-900/85 text-[7.5px] font-bold text-orange-200">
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
                  className={`w-[9px] h-[9px] rounded-full border ${
                    i < player.hp
                      ? player.hp <= 1
                        ? 'bg-[#e6392e] border-[#ffb4ad] shadow-[0_0_5px_#ff4d42]'
                        : 'bg-[#3bc476] border-[#b5f7d0]'
                      : 'bg-black/60 border-white/25'
                  }`}
                />
              ))}
            </div>
            <span className="px-1.5 py-[1px] rounded bg-black/75 border border-[#e6be73]/55 text-[9px] font-mono font-bold text-[#ffdf94] leading-none">
              {player.handCount}
            </span>
          </div>
        </div>

        {/* Active / Prompting Ribbon */}
        {(isCurrentTurn || isPromptTarget) && player.alive && (
          <div className="absolute top-0 inset-x-0 flex justify-center pointer-events-none z-10">
            <span className="px-1.5 py-[1px] rounded-b bg-gradient-to-r from-[#b83227] via-[#d94d32] to-[#b83227] text-[8.5px] font-bold text-[#fff4d6] shadow">
              {isPromptTarget ? '响应中…' : '行动中'}
            </span>
          </div>
        )}

        {/* Selectable Target Overlay */}
        {isSelectable && (
          <div className="absolute inset-0 bg-[#ff5e3a]/15 flex items-center justify-center z-20">
            <span className="px-2 py-0.5 rounded-full bg-[#ffe07d] text-[#1f1208] text-[9.5px] font-black shadow-lg">
              {isSelectedTarget ? '✓ 已锁定' : '点选目标'}
            </span>
          </div>
        )}

        {/* Eliminated Stamp */}
        {!player.alive && (
          <div className="absolute inset-0 bg-black/45 flex flex-col items-center justify-center z-20">
            <div className="px-2 py-0.5 rounded border-2 border-[#d93829] bg-black/75 text-[#ff6b5e] font-serif-cn text-sm font-black tracking-widest -rotate-12 shadow-lg flex items-center gap-1">
              <Skull className="w-3.5 h-3.5" /> 阵亡
            </div>
          </div>
        )}

        {/* Floating Damage / Heal / Skill VFX */}
        {vfx && (
          <div
            key={vfx.id}
            className={`absolute left-1/2 top-1/2 z-30 pointer-events-none animate-float-combat font-serif-cn font-black text-shadow-strong whitespace-nowrap ${
              vfx.kind === 'damage'
                ? 'text-2xl text-[#ff4d3d]'
                : vfx.kind === 'heal'
                  ? 'text-xl text-[#5ef29e]'
                  : 'text-sm px-2 py-0.5 rounded-full bg-[#b83227]/90 border border-[#ffe07d] text-[#fff6d6]'
            }`}
          >
            {vfx.text}
          </div>
        )}
      </button>

      {/* Lord Crown Badge */}
      {player.identity === 'lord' && (
        <Crown className="w-4 h-4 text-[#ffe07d] drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)] absolute -top-2 left-0 z-20" />
      )}

      {/* Clean Caption Underneath Portrait (Matches reference screenshot!) */}
      <div className="mt-1 text-center leading-tight max-w-[98px]">
        <div className="flex items-center justify-center gap-0.5 text-[10px] font-semibold text-[#fff7e8] text-shadow-strong truncate">
          {player.isAI && <Bot className="w-2.5 h-2.5 text-[#ffe07d] shrink-0" />}
          <span className="truncate">{player.nickname}</span>
        </div>
        <div className="text-[9px] font-medium text-[#f0dec0] text-shadow-strong">
          {player.seatIndex + 1}号位
          {typeof distance === 'number' && player.alive ? ` 距离:${distance}` : ''}
          {!player.isOnline && !player.isAI ? ' · 离线' : ''}
        </div>
      </div>
    </div>
  );
}
