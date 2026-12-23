import { Trophy, RotateCcw, LogOut } from 'lucide-react';
import type { ClientGameView, Identity } from '../../../shared/src/types';
import { getGeneralArt } from '../assets/artRegistry';

const ID_LABEL: Record<Identity, string> = {
  lord: '主公',
  loyalist: '忠臣',
  rebel: '反贼',
  renegade: '内奸',
};

interface VictoryModalProps {
  game: ClientGameView;
  isHost: boolean;
  onReturnLobby: () => void;
  onLeave: () => void;
}

export function VictoryModal({
  game,
  isHost,
  onReturnLobby,
  onLeave,
}: VictoryModalProps) {
  if (!game.winner) return null;
  const iWon = game.winner.winnerPlayerIds.includes(game.myPlayerId);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/78 backdrop-blur-xs p-4">
      <div className="sgs-panel w-full max-w-md rounded-2xl p-5 space-y-4 text-center animate-card-pop">
        <div
          className={`w-16 h-16 mx-auto rounded-2xl flex items-center justify-center border shadow-lg ${
            iWon
              ? 'bg-gradient-to-b from-[#f0c764]/35 to-[#996b1f]/40 border-[#ffe08a] text-[#ffe08a]'
              : 'bg-[#6b1a14]/50 border-red-400/50 text-red-300'
          }`}
        >
          <Trophy className="w-8 h-8" />
        </div>

        <div>
          <div className="text-xs font-bold tracking-widest text-[#ffe08a]">
            {iWon ? '凯旋而归 · 本局大捷' : '胜败乃兵家常事 · 再战沙场'}
          </div>
          <h2 className="font-serif-cn text-2xl font-bold text-[#fff5df] mt-1">
            {game.winner.title}
          </h2>
          <p className="text-xs text-[#d4c2a3] mt-1">{game.winner.description}</p>
        </div>

        {/* All 5 Players with Portraits & Revealed Identities */}
        <div className="space-y-1.5 text-left">
          {game.players.map((p) => {
            const won = game.winner!.winnerPlayerIds.includes(p.playerId);
            const art = getGeneralArt(p.general?.id);
            return (
              <div
                key={p.playerId}
                className={`rounded-xl px-2.5 py-1.5 border flex items-center justify-between text-xs ${
                  won
                    ? 'bg-[#d4a857]/18 border-[#ffe08a]/55'
                    : 'bg-black/35 border-white/10'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={art.portraitUrl}
                    alt={p.general?.name}
                    className={`w-9 h-9 rounded-lg object-cover object-top border border-[#d4a857]/45 shrink-0 ${
                      !p.alive ? 'grayscale opacity-70' : ''
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="px-1.5 py-0.5 rounded bg-black/55 text-[#ffe08a] font-bold text-[10px] shrink-0">
                        {p.identity ? ID_LABEL[p.identity] : '?'}
                      </span>
                      <span className="font-serif-cn font-bold text-[#fff4dd] truncate">
                        {p.general?.name ?? '武将'}
                      </span>
                    </div>
                    <div className="text-[10px] text-[#a99779] truncate">{p.nickname}</div>
                  </div>
                </div>
                <span className={`font-bold shrink-0 px-2 py-0.5 rounded text-[11px] ${won ? 'bg-[#d4a857]/25 text-[#ffe08a]' : 'text-stone-400'}`}>
                  {won ? '胜' : p.alive ? '存活' : '阵亡'}
                </span>
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            onClick={onLeave}
            className="sgs-btn-ghost py-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5"
          >
            <LogOut className="w-4 h-4" /> 离开房间
          </button>
          {isHost ? (
            <button
              onClick={onReturnLobby}
              className="sgs-btn-primary py-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-4 h-4" /> 再来一局
            </button>
          ) : (
            <div className="rounded-xl bg-black/35 border border-white/15 flex items-center justify-center text-[11px] text-[#cbb897] px-2">
              等待房主开下一局
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
