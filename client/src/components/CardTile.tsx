import type { CardInstance, CardSuit } from '../../../shared/src/types';
import { getCardArtUrl } from '../assets/artRegistry';
import { audioEngine } from '../lib/audioEngine';

const SUIT_GLYPH: Record<CardSuit, string> = {
  spade: '♠',
  heart: '♥',
  club: '♣',
  diamond: '♦',
};

const RANK_TEXT: Record<number, string> = {
  1: 'A',
  11: 'J',
  12: 'Q',
  13: 'K',
};

interface CardTileProps {
  card: CardInstance;
  selected?: boolean;
  disabled?: boolean;
  highlight?: boolean;
  size?: 'arena' | 'hand' | 'compact';
  overlapped?: boolean;
  dealIndex?: number;
  onClick?: () => void;
  onSwipeUp?: () => void;
}

export function CardTile({
  card,
  selected = false,
  disabled = false,
  highlight = false,
  size = 'hand',
  overlapped = false,
  dealIndex,
  onClick,
  onSwipeUp,
}: CardTileProps) {
  const isRed = card.suit === 'heart' || card.suit === 'diamond';
  const rank = RANK_TEXT[card.rank] ?? String(card.rank);
  const artUrl = getCardArtUrl(card);

  const categoryStyle =
    card.category === 'basic'
      ? { label: '基本', border: 'border-[#c2984e]', tag: 'bg-[#8f241b]/90 text-[#fff3e0]' }
      : card.category === 'trick'
        ? { label: '锦囊', border: 'border-[#5a92c9]', tag: 'bg-[#214f7d]/92 text-[#eaf5ff]' }
        : { label: '装备', border: 'border-[#4da67b]', tag: 'bg-[#1f6343]/92 text-[#e8fff3]' };

  const dimensions =
    size === 'arena'
      ? 'w-[68px] h-[98px] min-[380px]:w-[74px] min-[380px]:h-[106px] md:w-[84px] md:h-[120px]'
      : size === 'compact'
        ? 'w-[64px] h-[94px] min-[380px]:w-[70px] min-[380px]:h-[100px]'
        : 'w-[68px] h-[104px] min-[380px]:w-[76px] min-[380px]:h-[114px] md:w-[86px] md:h-[128px]';

  let touchStartY = 0;

  return (
    <button
      type="button"
      onClick={() => {
        if (disabled) return;
        audioEngine.unlock();
        audioEngine.playCardSelect();
        onClick?.();
      }}
      disabled={disabled}
      style={
        typeof dealIndex === 'number'
          ? { animationDelay: `${Math.min(dealIndex, 8) * 65}ms` }
          : undefined
      }
      onTouchStart={(e) => {
        touchStartY = e.touches[0]?.clientY ?? 0;
      }}
      onTouchEnd={(e) => {
        if (!onSwipeUp || disabled) return;
        const endY = e.changedTouches[0]?.clientY ?? touchStartY;
        if (touchStartY - endY > 42) {
          audioEngine.unlock();
          audioEngine.playCardPlay();
          onSwipeUp();
        }
      }}
      className={`relative shrink-0 select-none text-left rounded-[10px] overflow-hidden sgs-card-shell ${categoryStyle.border} ${dimensions} ${
        overlapped ? '-ml-3.5 min-[380px]:-ml-3 first:ml-0' : ''
      } ${typeof dealIndex === 'number' ? 'animate-card-deal' : ''} transition-all duration-150 ${
        selected
          ? '-translate-y-4 z-30 ring-2 ring-[#ffe07d] shadow-[0_14px_26px_rgba(245,194,76,0.65)] scale-[1.05]'
          : highlight
            ? 'ring-2 ring-emerald-400 shadow-[0_0_16px_rgba(52,211,153,0.6)] z-20'
            : 'z-10'
      } ${
        disabled
          ? 'opacity-55 brightness-[0.58] saturate-[0.45]'
          : 'active:scale-95 hover:brightness-105'
      }`}
    >
      {/* Left Parchment Strip: Rank, Suit & Vertical Chinese Card Name */}
      <div className="absolute inset-y-0 left-0 w-[21px] min-[380px]:w-[23px] bg-gradient-to-b from-[#faf2df] via-[#f2e4c7] to-[#e4d0a8] border-r border-[#c8a361]/70 flex flex-col items-center pt-1 pb-1 z-10">
        <span
          className={`text-[10.5px] min-[380px]:text-[11px] font-black leading-none font-mono ${
            isRed ? 'text-[#c4231c]' : 'text-[#1c1614]'
          }`}
        >
          {rank}
        </span>
        <span
          className={`text-[10.5px] min-[380px]:text-[11px] leading-none mt-0.5 ${
            isRed ? 'text-[#c4231c]' : 'text-[#1c1614]'
          }`}
        >
          {SUIT_GLYPH[card.suit]}
        </span>
        <div
          className={`vertical-cn font-serif-cn font-bold text-[#1f130c] mt-1 leading-none tracking-tight ${
            card.name.length >= 4
              ? 'text-[9.5px] min-[380px]:text-[10.5px]'
              : card.name.length === 3
                ? 'text-[10.5px] min-[380px]:text-[11.5px]'
                : 'text-[12px] min-[380px]:text-[13px]'
          }`}
        >
          {card.name.replace(/\s*\([+-]1\)/, '')}
        </div>
      </div>

      {/* Right Full-Height Card Artwork */}
      <div className="absolute inset-y-0 left-[21px] min-[380px]:left-[23px] right-0 bg-[#1e1713]">
        <img
          src={artUrl}
          alt={card.name}
          draggable={false}
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/22 pointer-events-none" />
      </div>

      {/* Top-Right Type Seal */}
      <span
        className={`absolute top-1 right-1 px-1 py-[1px] rounded text-[8px] min-[380px]:text-[8.5px] font-bold leading-none z-10 shadow ${categoryStyle.tag}`}
      >
        {categoryStyle.label}
      </span>

      {/* Bottom Info Badge (Weapon Range / Horse +/-1) */}
      {(card.attackRange ||
        card.equipSlot === 'plusHorse' ||
        card.equipSlot === 'minusHorse') && (
        <span className="absolute bottom-1 right-1 px-1 py-[1px] rounded bg-black/75 border border-[#e6be73]/50 text-[8px] min-[380px]:text-[8.5px] font-bold text-[#ffdf94] z-10 leading-none">
          {card.attackRange
            ? `距${card.attackRange}`
            : card.equipSlot === 'plusHorse'
              ? '+1马'
              : '-1马'}
        </span>
      )}
    </button>
  );
}
