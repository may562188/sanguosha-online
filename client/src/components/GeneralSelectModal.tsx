import { Crown, Shield, Swords } from 'lucide-react';
import type { ClientGameView, Identity, Kingdom } from '../../../shared/src/types';

const IDENTITY_INFO: Record<Identity, { name: string; goal: string; color: string }> = {
  lord: {
    name: '主公',
    goal: '消灭所有反贼与内奸（额外 +1 体力上限，身份公开）',
    color: 'from-[#b5832c] to-[#785111] border-[#f3ce83]',
  },
  loyalist: {
    name: '忠臣',
    goal: '誓死护卫主公存活，协助消灭反贼与内奸',
    color: 'from-[#a65a1e] to-[#63320b] border-[#e6a465]',
  },
  rebel: {
    name: '反贼',
    goal: '合力击杀主公即可获胜（击杀反贼者摸 3 张牌）',
    color: 'from-[#246b48] to-[#123d28] border-[#6cd49e]',
  },
  renegade: {
    name: '内奸',
    goal: '先除掉反贼与忠臣，最后单挑击杀主公独霸天下',
    color: 'from-[#2b4d78] to-[#162a45] border-[#7fb0eb]',
  },
};

const KINGDOM_LABEL: Record<Kingdom, string> = {
  wei: '魏',
  shu: '蜀',
  wu: '吴',
  qun: '群',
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
    <div className="min-h-dvh sgs-bg flex flex-col px-4 py-5 safe-pt safe-pb">
      <div className="max-w-lg mx-auto w-full space-y-4 flex-1 flex flex-col">
        {/* Identity Banner */}
        <div className={`rounded-2xl bg-gradient-to-br ${idInfo.color} border p-4 shadow-xl`}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              {game.myIdentity === 'lord' ? (
                <Crown className="w-5 h-5 text-amber-200" />
              ) : game.myIdentity === 'loyalist' ? (
                <Shield className="w-5 h-5 text-amber-200" />
              ) : (
                <Swords className="w-5 h-5 text-amber-200" />
              )}
              <span className="text-xs text-white/80">本局你的隐秘身份</span>
            </div>
            <span className="font-mono text-xs text-white/75">房号 {game.roomCode}</span>
          </div>
          <div className="font-serif-cn text-2xl font-bold text-white mt-1">{idInfo.name}</div>
          <p className="text-xs text-white/90 mt-1">{idInfo.goal}</p>
        </div>

        {/* Selection Area */}
        {isMyPick && game.generalOptions ? (
          <div className="space-y-3 flex-1">
            <div className="text-sm font-serif-cn font-bold text-[#f3ce83]">
              请选择你的出战武将（点击即确认）
            </div>
            <div className="space-y-2.5">
              {game.generalOptions.map((gen) => {
                const hp = gen.maxHp + (game.myIdentity === 'lord' ? 1 : 0);
                return (
                  <button
                    key={gen.id}
                    type="button"
                    onClick={() => onSelect(gen.id)}
                    className="sgs-panel w-full text-left rounded-2xl p-4 active:scale-[0.98] transition hover:border-[#f3ce83]"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-[#b83227] text-white text-xs font-bold">
                          {KINGDOM_LABEL[gen.kingdom]}
                        </span>
                        <span className="font-serif-cn text-lg font-bold text-[#f5e7cb]">
                          {gen.name}
                        </span>
                        <span className="text-xs text-[#b8a586]">· {gen.title}</span>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-900/60 border border-emerald-500/40 text-emerald-300 text-xs font-bold">
                        {hp} 体力
                      </span>
                    </div>
                    <div className="mt-2.5 space-y-1.5">
                      {gen.skills.map((sk) => (
                        <div key={sk.id} className="text-xs leading-relaxed text-[#e6d5b8]">
                          <span className="inline-block px-1.5 py-0.5 mr-1.5 rounded bg-[#d4a857]/20 text-[#f3ce83] font-bold">
                            {sk.name}
                          </span>
                          {sk.description}
                        </div>
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="sgs-panel rounded-2xl p-6 text-center space-y-3 my-auto">
            <div className="font-serif-cn text-lg font-bold text-[#f3ce83]">
              {myPlayer?.general
                ? `你已选定【${myPlayer.general.name}】`
                : '等待按座次选将'}
            </div>
            <p className="text-xs text-[#c7b391]">
              正在等待{' '}
              <span className="text-[#f3ce83] font-bold">
                {pickingPlayer ? `${pickingPlayer.seatIndex + 1}号位「${pickingPlayer.nickname}」` : '其他玩家'}
              </span>{' '}
              选择出战武将...
            </p>
            <div className="grid grid-cols-5 gap-1.5 pt-2">
              {game.players.map((p) => (
                <div
                  key={p.playerId}
                  className={`rounded-lg p-1.5 text-[10px] border ${
                    p.general
                      ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-200'
                      : 'bg-black/30 border-white/10 text-[#9c8a6e]'
                  }`}
                >
                  <div className="truncate font-semibold">{p.nickname}</div>
                  <div className="mt-0.5 font-serif-cn">
                    {p.general ? p.general.name : '选将中'}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
