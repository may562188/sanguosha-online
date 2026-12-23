import { AVATAR_PRESETS, type Kingdom } from '../../../shared/src/types';

const KINGDOM_STYLE: Record<Kingdom, { bg: string; border: string; text: string }> = {
  wei: {
    bg: 'from-[#284c75] to-[#172d48]',
    border: 'border-[#73a4d9]/60',
    text: 'text-[#e7f1ff]',
  },
  shu: {
    bg: 'from-[#9e2c22] to-[#5e1711]',
    border: 'border-[#e6a15c]/65',
    text: 'text-[#fff3e0]',
  },
  wu: {
    bg: 'from-[#24684b] to-[#133b2a]',
    border: 'border-[#7bc9a5]/60',
    text: 'text-[#e6fff4]',
  },
  qun: {
    bg: 'from-[#7d5e27] to-[#473311]',
    border: 'border-[#e0be72]/65',
    text: 'text-[#fff8e4]',
  },
};

interface AvatarBadgeProps {
  avatarId: string;
  size?: 'sm' | 'md' | 'lg';
  isAI?: boolean;
  isOnline?: boolean;
  showPresence?: boolean;
}

export function AvatarBadge({
  avatarId,
  size = 'md',
  isAI = false,
  isOnline = true,
  showPresence = false,
}: AvatarBadgeProps) {
  const preset = AVATAR_PRESETS.find((a) => a.id === avatarId) ?? AVATAR_PRESETS[0];
  const style = KINGDOM_STYLE[preset.kingdom];

  const sizeClass =
    size === 'sm'
      ? 'w-9 h-9 text-base'
      : size === 'lg'
        ? 'w-14 h-14 text-2xl'
        : 'w-11 h-11 text-lg';

  return (
    <div className="relative shrink-0">
      <div
        className={`${sizeClass} rounded-xl bg-gradient-to-br ${style.bg} border ${style.border} ${style.text} font-serif-cn font-bold flex items-center justify-center shadow-md select-none`}
      >
        {preset.monogram}
      </div>
      {isAI && (
        <span className="absolute -bottom-1 -right-1 px-1 py-0.5 text-[9px] leading-none font-bold rounded bg-[#d4a857] text-[#1c130c] shadow">
          AI
        </span>
      )}
      {showPresence && !isAI && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#1d1612] ${
            isOnline ? 'bg-emerald-400' : 'bg-stone-500'
          }`}
          title={isOnline ? '在线' : '离线'}
        />
      )}
    </div>
  );
}
