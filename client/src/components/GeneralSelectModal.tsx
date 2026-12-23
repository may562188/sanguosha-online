import { Crown, Shield, Swords } from 'lucide-react';
import type { ClientGameView, Identity, Kingdom } from '../../../shared/src/types';
import { BATTLEFIELD_THEMES, getGeneralArt } from '../assets/artRegistry';

const IDENTITY_INFO: Record<Identity, { name: string; goal: string; color: string }> = {
  lord: {
    name: '主公',
    goal: '消灭所有反贼与内奸（额外 +1 体力上限，身份公开）',
    color: 'from-[#b5832c]/95 to-[#785111]/95 border-[#ffe08a]',
  },
  loyalist: {
    name: '忠臣',
    goal: '誓死护卫主公存活，协助消灭反贼与内奸',
    color: 'from-[#a65a1e]/95 to-[#63320b]/95 border-[#f0b475]',
  },
  rebel: {
    name: '反贼',
    goal: '合力击杀主公即可获胜（击杀反贼者摸 3 张牌）',
    color: 'from-[#246b48]/95 to-[#123d28]/95 border-[#7ce3ac]',
  },
  renegade: {
    name: '内奸',
    goal: '先除掉反贼与忠臣，最后单挑击杀主公独霸天下',
    color: 'from-[#2b4d78]/95 to-[#162a45]/95 border-[#8cc1fa]',
  },
};

const KINGDOM_LABEL: Record<Kingdom, { label: string; cls: string }> = {
  wei: { label: '魏', cls: 'bg-[#2a5b94] text-[#eaf4ff]' },
  shu: { label: '蜀', cls: 'bg-[#b33025] text-[#fff2e0]' },
  wu: { label: '吴', cls: 'bg-[#25734f] text-[#e6fff4]' },
  qun: { label: '群', cls: 'bg-[#8f6b28] text-[#fff8e0]' },
};

interface GeneralSelectModalProps {
  game: ClientGameView;
  onSelect: (generalId: string) => void;
}

export function GeneralSelectModal({ game, onSelect }: GeneralSelectModalProps) {
  const idInfo = IDENTITY_INFO[game.myIdentity];
  const isMyPick = game.pendingPrompt?.targetPlayerId === game.myPlayerId;
  const pickingPlayer = game.players.find(
    (p) => p.playerId === game.pendingPrompt?.targetPlayerId,
  );
  const myPlayer = game.players[game.mySeatIndex];

  return (
    <div className="min-h-dvh relative flex flex-col px-3.5 py-4 safe-pt safe-pb overflow-y-auto">
      {/* Full-Screen Battlefield Backdrop */}
      <img
        src={BATTLEFIELD_THEMES.chibi.bgUrl}
        alt=""
        className="fixed inset-0 w-full h-full object-cover pointer-events-none"
      />
      <div className="fixed inset-0 bg-gradient-to-b from-black/55 via-black/40 to-black/75 pointer-events-none" />

      <div className="relative z-10 max-w-lg mx-auto w-full space-y-3.5 flex-1 flex flex-col">
        {/* Identity Banner */}
        <div className={`rounded-2xl bg-gradient-to-br ${idInfo.color} border p-3.5 shadow-xl backdrop-blur-xs`}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              {game.myIdentity === 'lord' ? (
                <Crown className="w-4 h-4 text-amber-200" />
              ) : game.myIdentity === 'loyalist' ? (
                <Shield className="w-4 h-4 text-amber-200" />
              ) : (
                <Swords className="w-4 h-4 text-amber-200" />
              )}
              <span className="text-xs text-white/85 font-medium">本局隐秘身份</span>
            </div>
            <span className="font-mono text-xs text-white/80">房号 {game.roomCode}</span>
          </div>
          <div className="flex items-baseline gap-2.5 mt-1">
            <span className="font-serif-cn text-2xl font-bold text-white">{idInfo.name}</span>
            <span className="text-[11px] text-white/90">{idInfo.goal}</span>
          </div>
        </div>

        {/* Selection Cards with Full Portraits */}
        {isMyPick && game.generalOptions ? (
          <div className="space-y-2.5 flex-1 pb-4">
            <div className="text-sm font-serif-cn font-bold text-[#ffe08a] text-shadow-strong">
              点选你的出战武将（即刻登坛点将）
            </div>
            <div className="space-y-2.5">
              {game.generalOptions.map((gen) => {
                const hp = gen.maxHp + (game.myIdentity === 'lord' ? 1 : 0);
                const art = getGeneralArt(gen.id);
                const k = KINGDOM_LABEL[gen.kingdom];
                return (
                  <button
                    key={gen.id}
                    type="button"
                    onClick={() => onSelect(gen.id)}
                    className="sgs-panel w-full text-left rounded-2xl overflow-hidden flex active:scale-[0.98] transition hover:border-[#ffe08a] shadow-xl"
                  >
                    {/* Left Character Portrait */}
                    <div className="relative w-[96px] shrink-0 bg-black/50">
                      <img
                        src={art.portraitUrl}
                        alt={gen.name}
                        className="w-full h-full object-cover object-top min-h-[132px]"
                      />
                      <span className={`absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded text-[10px] font-bold shadow ${k.cls}`}>
                        {k.label}
                      </span>
                    </div>

                    {/* Right Info & Skills */}
                    <div className="flex-1 p-3 min-w-0 flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-baseline gap-1.5 min-w-0">
                            <span className="font-serif-cn text-lg font-bold text-[#fff3d6] truncate">
                              {gen.name}
                            </span>
                            <span className="text-[11px] text-[#cbb794] truncate">
                              {gen.title}
                            </span>
                          </div>
                          <span className="px-2 py-0.5 rounded-full bg-emerald-900/75 border border-emerald-400/50 text-emerald-200 text-[11px] font-bold shrink-0">
                            {hp} 体力
                          </span>
                        </div>
                        <p className="text-[10.5px] text-[#b8a586] mt-0.5 line-clamp-1">
                          {art.lore}
                        </p>
                      </div>

                      <div className="mt-2 space-y-1">
                        {gen.skills.map((sk) => (
                          <div key={sk.id} className="text-[11px] leading-snug text-[#f2e4c9]">
                            <span className="inline-block px-1.5 py-[1px] mr-1 rounded bg-[#d4a857]/25 border border-[#e6be73]/40 text-[#ffe08a] font-bold text-[10px]">
                              {sk.name}
                            </span>
                            {sk.description}
                          </div>
                        ))}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="sgs-panel rounded-2xl p-5 text-center space-y-4 my-auto">
            <div className="font-serif-cn text-lg font-bold text-[#ffe08a]">
              {myPlayer?.general
                ? `已点将【${myPlayer.general.name}】，静候开战`
                : '正在按座次登坛点将'}
            </div>
            <p className="text-xs text-[#dfd0b4]">
              等待{' '}
              <span className="text-[#ffe08a] font-bold">
                {pickingPlayer ? `${pickingPlayer.seatIndex + 1}号位「${pickingPlayer.nickname}」` : '其他玩家'}
              </span>{' '}
              选将中...
            </p>
            <div className="grid grid-cols-5 gap-1.5 pt-1">
              {game.players.map((p) => {
                const art = p.general ? getGeneralArt(p.general.id) : null;
                return (
                  <div
                    key={p.playerId}
                    className={`rounded-xl overflow-hidden border ${
                      p.general
                        ? 'border-emerald-400/60 bg-black/50'
                        : 'border-white/15 bg-black/35'
                    }`}
                  >
                    <div className="h-14 bg-black/40 flex items-center justify-center overflow-hidden">
                      {art ? (
                        <img
                          src={art.portraitUrl}
                          alt={p.general?.name}
                          className="w-full h-full object-cover object-top"
                        />
                      ) : (
                        <span className="text-[10px] text-[#9c8a6e]">选将中</span>
                      )}
                    </div>
                    <div className="p-1 text-[9.5px]">
                      <div className="font-serif-cn font-bold text-[#f7eedc] truncate">
                        {p.general ? p.general.name : `${p.seatIndex + 1}号`}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
