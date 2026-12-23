import { AVATAR_PRESETS, type Kingdom } from '../../../shared/src/types';
import { getGeneralArt } from '../assets/artRegistry';

const PRESET_TO_GENERAL: Record<string, string> = {
  'wei-cao': 'caocao',
  'shu-liu': 'liubei',
  'shu-guan': 'guanyu',
  'shu-zhuge': 'zhugeliang',
  'wu-sun': 'sunquan',
  'wu-zhou': 'zhouyu',
  'qun-lv': 'lvbu',
  'qun-diao': 'diaochan',
};

const KINGDOM_BORDER: Record<Kingdom, string> = {
  wei: 'border-[#73a4d9]/80',
  shu: 'border-[#e6a15c]/80',
  wu: 'border-[#7bc9a5]/80',
  qun: 'border-[#e0be72]/80',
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
  const generalId = PRESET_TO_GENERAL[preset.id] ?? 'caocao';
  const art = getGeneralArt(generalId);

  const sizeClass =
    size === 'sm'
      ? 'w-10 h-10'
      : size === 'lg'
        ? 'w-14 h-14'
        : 'w-11 h-11';

  return (
    <div className="relative shrink-0">
      <div
        className={`${sizeClass} rounded-xl overflow-hidden border-[1.5px] ${KINGDOM_BORDER[preset.kingdom]} shadow-md select-none bg-black/50`}
      >
        <img
          src={art.avatarUrl}
          alt={preset.label}
          draggable={false}
          className="w-full h-full object-cover object-top"
        />
      </div>
      {isAI && (
        <span className="absolute -bottom-1 -right-1 px-1 py-0.5 text-[9px] leading-none font-bold rounded bg-[#ffe08a] text-[#1c130c] shadow">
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
