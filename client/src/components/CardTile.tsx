import type { CardInstance, CardSuit } from '../../../shared/src/types';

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
  compact?: boolean;
  onClick?: () => void;
}

export function CardTile({
  card,
  selected = false,
  disabled = false,
  highlight = false,
  compact = false,
  onClick,
}: CardTileProps) {
  const isRed = card.suit === 'heart' || card.suit === 'diamond';
  const rank = RANK_TEXT[card.rank] ?? String(card.rank);
  const categoryBadge =
    card.category === 'basic'
      ? { text: '基本', cls: 'bg-[#7d261d] text-[#fff2dc]' }
      : card.category === 'trick'
        ? { text: '锦囊', cls: 'bg-[#2a547e] text-[#ebf4ff]' }
        : { text: '装备', cls: 'bg-[#2a6b4c] text-[#e7fff3]' };

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`relative shrink-0 select-none text-left rounded-xl transition-all duration-150 sgs-parchment-card ${
        compact ? 'w-[74px] h-[104px] p-1.5' : 'w-[84px] h-[122px] p-2'
      } ${
        selected
          ? '-translate-y-3 ring-2 ring-[#f3c460] shadow-[0_12px_24px_rgba(243,196,96,0.45)]'
          : highlight
            ? 'ring-2 ring-emerald-400/80'
            : ''
      } ${disabled ? 'opacity-45 grayscale-[30%]' : 'active:scale-95'}`}
    >
      {/* Top-left suit & rank */}
      <div
        className={`flex flex-col items-center leading-none w-5 ${
          isRed ? 'text-[#b8251e]' : 'text-[#1c1714]'
        }`}
      >
        <span className="text-xs font-extrabold font-mono">{rank}</span>
        <span className="text-sm leading-none mt-0.5">{SUIT_GLYPH[card.suit]}</span>
      </div>

      {/* Category pill top-right */}
      <span
        className={`absolute top-1.5 right-1.5 px-1 py-0.5 rounded text-[9px] font-bold leading-none ${categoryBadge.cls}`}
      >
        {categoryBadge.text}
      </span>

      {/* Center Calligraphy Name */}
      <div className="mt-2.5 flex items-center justify-center text-center px-0.5">
        <span
          className={`font-serif-cn font-bold leading-tight text-[#24160e] ${
            card.name.length <= 2
              ? compact
                ? 'text-xl'
                : 'text-2xl'
              : card.name.length <= 4
                ? 'text-sm'
                : 'text-[11px]'
          }`}
        >
          {card.name}
        </span>
      </div>

      {/* Bottom subtitle for weapon range or short hint */}
      <div className="absolute bottom-1.5 inset-x-1.5 text-center">
        {card.attackRange ? (
          <span className="text-[9px] font-semibold text-[#6e4d26]">
            射程 {card.attackRange}
          </span>
        ) : card.equipSlot === 'plusHorse' ? (
          <span className="text-[9px] font-semibold text-[#2a6b4c]">防御 +1</span>
        ) : card.equipSlot === 'minusHorse' ? (
          <span className="text-[9px] font-semibold text-[#9e2c22]">进攻 -1</span>
        ) : card.equipSlot === 'armor' ? (
          <span className="text-[9px] font-semibold text-[#2a547e]">防具</span>
        ) : null}
      </div>
    </button>
  );
}
