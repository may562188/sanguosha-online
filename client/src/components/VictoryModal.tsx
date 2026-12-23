import { Trophy, RotateCcw, LogOut } from 'lucide-react';
import type { ClientGameView, Identity } from '../../../shared/src/types';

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4">
      <div className="sgs-panel w-full max-w-md rounded-2xl p-5 space-y-4 text-center">
        <div
          className={`w-16 h-16 mx-auto rounded-2xl flex items-center justify-center border ${
            iWon
              ? 'bg-[#d4a857]/25 border-[#f3ce83] text-[#f3ce83]'
              : 'bg-[#6b1a14]/40 border-red-400/40 text-red-300'
          }`}
        >
          <Trophy className="w-8 h-8" />
        </div>

        <div>
          <div className="text-xs font-bold tracking-widest text-[#d4a857]">
            {iWon ? '凯旋而归 · 本局胜利' : '胜败乃兵家常事 · 本局落败'}
          </div>
          <h2 className="font-serif-cn text-2xl font-bold text-[#f7eedc] mt-1">
            {game.winner.title}
          </h2>
          <p className="text-xs text-[#c7b391] mt-1.5">{game.winner.description}</p>
        </div>

        {/* All 5 Players Identity Reveal */}
        <div className="space-y-1.5 text-left">
          {game.players.map((p) => {
            const won = game.winner!.winnerPlayerIds.includes(p.playerId);
            return (
              <div
                key={p.playerId}
                className={`rounded-xl px-3 py-2 border flex items-center justify-between text-xs ${
                  won
                    ? 'bg-[#d4a857]/15 border-[#e6be73]/50'
                    : 'bg-black/30 border-white/10'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="px-1.5 py-0.5 rounded bg-black/45 text-[#e6be73] font-bold shrink-0">
                    {p.identity ? ID_LABEL[p.identity] : '?'}
                  </span>
                  <span className="font-serif-cn font-bold text-[#f4ead5] truncate">
                    {p.general?.name ?? '武将'}
                  </span>
                  <span className="text-[#9e8c70] truncate">({p.nickname})</span>
                </div>
                <span className={`font-bold shrink-0 ${won ? 'text-[#f3ce83]' : 'text-stone-400'}`}>
                  {won ? '胜' : p.alive ? '存活' : '阵亡'}
                </span>
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-2.5 pt-2">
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
            <div className="rounded-xl bg-black/30 border border-white/10 flex items-center justify-center text-[11px] text-[#b8a586] px-2">
              等待房主开启下一局
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
