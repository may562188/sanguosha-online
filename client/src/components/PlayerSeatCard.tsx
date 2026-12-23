import { Crown, Shield, Sword, Zap, Bot, Skull } from 'lucide-react';
import type { ClientPlayerView, Identity, Kingdom } from '../../../shared/src/types';

const KINGDOM_BADGE: Record<Kingdom, { label: string; cls: string }> = {
  wei: { label: '魏', cls: 'bg-[#2a5280] text-[#e6f1ff]' },
  shu: { label: '蜀', cls: 'bg-[#a62e24] text-[#fff1e0]' },
  wu: { label: '吴', cls: 'bg-[#256b4c] text-[#e6fff4]' },
  qun: { label: '群', cls: 'bg-[#87662a] text-[#fff6df]' },
};

const IDENTITY_TAG: Record<Identity, { label: string; cls: string }> = {
  lord: { label: '主公', cls: 'bg-[#d4a857] text-[#1c120a]' },
  loyalist: { label: '忠臣', cls: 'bg-[#c97a2b] text-white' },
  rebel: { label: '反贼', cls: 'bg-[#2d7a4f] text-white' },
  renegade: { label: '内奸', cls: 'bg-[#45608a] text-white' },
};

interface PlayerSeatCardProps {
  player: ClientPlayerView;
  isCurrentTurn: boolean;
  isPromptTarget: boolean;
  isSelectable: boolean;
  isSelectedTarget: boolean;
  distance?: number;
  onSelect?: () => void;
}

export function PlayerSeatCard({
  player,
  isCurrentTurn,
  isPromptTarget,
  isSelectable,
  isSelectedTarget,
  distance,
  onSelect,
}: PlayerSeatCardProps) {
  const kBadge = player.general ? KINGDOM_BADGE[player.general.kingdom] : null;
  const idTag = player.identity ? IDENTITY_TAG[player.identity] : null;

  return (
    <button
      type="button"
      onClick={isSelectable ? onSelect : undefined}
      disabled={!isSelectable}
      className={`relative w-full text-left rounded-xl p-2.5 transition-all border ${
        !player.alive
          ? 'bg-black/50 border-white/10 opacity-55 grayscale'
          : isSelectedTarget
            ? 'bg-[#6b1d16]/90 border-[#f3c460] ring-2 ring-[#f3c460] scale-[1.01]'
            : isSelectable
              ? 'bg-[#352118]/95 border-[#e6be73] ring-1 ring-[#e6be73]/70 active:scale-[0.98]'
              : isCurrentTurn || isPromptTarget
                ? 'bg-[#2d2118]/95 border-[#e6be73]/80 shadow-[0_0_16px_rgba(230,190,115,0.22)]'
                : 'bg-[#211914]/92 border-[#d4a857]/25'
      }`}
    >
      {/* Top Row: Seat, General Name, Identity */}
      <div className="flex items-center justify-between gap-1">
        <div className="flex items-center gap-1.5 min-w-0">
          {kBadge && (
            <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${kBadge.cls}`}>
              {kBadge.label}
            </span>
          )}
          <span className="font-serif-cn text-sm font-bold text-[#f6ebd4] truncate">
            {player.general ? player.general.name : player.nickname}
          </span>
          {player.isAI && <Bot className="w-3 h-3 text-[#d4a857] shrink-0" />}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {idTag ? (
            <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold leading-none ${idTag.cls}`}>
              {idTag.label}
            </span>
          ) : (
            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold leading-none bg-white/10 text-[#b8a586]">
              暗
            </span>
          )}
        </div>
      </div>

      {/* Sub Row: Nickname + Distance + Hand count */}
      <div className="flex items-center justify-between text-[10px] text-[#a79578] mt-1">
        <span className="truncate max-w-[92px]">
          {player.seatIndex + 1}号·{player.nickname}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          {typeof distance === 'number' && player.alive && (
            <span className="text-[#c7b391]">距{distance}</span>
          )}
          <span className="px-1.5 py-0.5 rounded bg-black/40 text-[#e6be73] font-mono font-bold">
            牌{player.handCount}
          </span>
        </div>
      </div>

      {/* HP Magatama Beads */}
      <div className="flex items-center justify-between mt-1.5">
        <div className="flex items-center gap-1">
          {player.alive ? (
            Array.from({ length: player.maxHp }).map((_, i) => (
              <span
                key={i}
                className={`w-3 h-3 rounded-full border ${
                  i < player.hp
                    ? player.hp <= 1
                      ? 'bg-[#d93829] border-[#ff9d94] shadow-[0_0_6px_rgba(217,56,41,0.7)]'
                      : 'bg-[#36a869] border-[#8ce6b5]'
                    : 'bg-black/45 border-white/15'
                }`}
              />
            ))
          ) : (
            <span className="inline-flex items-center gap-1 text-[10px] text-red-400 font-bold">
              <Skull className="w-3 h-3" /> 已阵亡
            </span>
          )}
        </div>

        {/* Turn / Prompt Indicator */}
        {isPromptTarget && player.alive ? (
          <span className="text-[9px] font-bold text-amber-300 animate-pulse">响应中</span>
        ) : isCurrentTurn && player.alive ? (
          <span className="text-[9px] font-bold text-[#f3ce83]">行动中</span>
        ) : !player.isOnline && !player.isAI ? (
          <span className="text-[9px] text-stone-400">离线</span>
        ) : null}
      </div>

      {/* Equips & Judge Zone Pills */}
      {(player.equips.weapon ||
        player.equips.armor ||
        player.equips.plusHorse ||
        player.equips.minusHorse ||
        player.judgeZone.length > 0) && (
        <div className="mt-1.5 pt-1.5 border-t border-white/10 flex flex-wrap gap-1">
          {player.equips.weapon && (
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#5c251f]/80 text-[9px] text-[#ffd7cf]">
              <Sword className="w-2.5 h-2.5" />
              {player.equips.weapon.name}
            </span>
          )}
          {player.equips.armor && (
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#1f3f5c]/80 text-[9px] text-[#d4ecff]">
              <Shield className="w-2.5 h-2.5" />
              {player.equips.armor.name}
            </span>
          )}
          {player.equips.plusHorse && (
            <span className="px-1.5 py-0.5 rounded bg-[#1f4d36]/80 text-[9px] text-[#c8f7df]">
              +1马
            </span>
          )}
          {player.equips.minusHorse && (
            <span className="px-1.5 py-0.5 rounded bg-[#6b391a]/80 text-[9px] text-[#ffe1c7]">
              -1马
            </span>
          )}
          {player.judgeZone.map((j) => (
            <span
              key={j.id}
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-700/80 text-[9px] text-amber-100 font-bold"
            >
              <Zap className="w-2.5 h-2.5" />
              {j.key === 'lebusishu' ? '乐' : '闪'}
            </span>
          ))}
        </div>
      )}

      {/* Selectable overlay label */}
      {isSelectable && (
        <div className="absolute -top-2 right-2 px-1.5 py-0.5 rounded bg-[#f3c460] text-[#1c120a] text-[9px] font-extrabold shadow">
          {isSelectedTarget ? '已选目标' : '点选目标'}
        </div>
      )}
      {player.identity === 'lord' && (
        <Crown className="w-3.5 h-3.5 text-[#f3c460] absolute -top-1.5 -left-1.5 drop-shadow" />
      )}
    </button>
  );
}
