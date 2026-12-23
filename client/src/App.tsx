import { useEffect } from 'react';
import { useGameStore } from './store/useGameStore';
import { LobbyView } from './components/LobbyView';
import { WaitingRoomView } from './components/WaitingRoomView';
import { GameTableView } from './components/GameTableView';

export function App() {
  const { initSocket, room, game, toast, clearToast, reconnecting } = useGameStore();

  useEffect(() => {
    initSocket();
  }, [initSocket]);

  return (
    <div className="min-h-dvh relative">
      {reconnecting && (
        <div className="fixed top-0 inset-x-0 z-50 bg-amber-900/95 text-amber-100 text-xs text-center py-1.5 font-medium shadow">
          网络波动，正在自动重连并恢复房间状态...
        </div>
      )}

      {toast && (
        <div
          onClick={clearToast}
          className={`fixed top-12 left-1/2 -translate-x-1/2 z-50 max-w-[90vw] px-4 py-2.5 rounded-xl text-xs font-semibold shadow-xl border cursor-pointer ${
            toast.type === 'error'
              ? 'bg-[#6b1a14]/95 border-red-400/50 text-red-50'
              : toast.type === 'success'
                ? 'bg-emerald-900/95 border-emerald-400/50 text-emerald-50'
                : 'bg-[#2a2018]/95 border-[#d4a857]/50 text-[#f4ead5]'
          }`}
        >
          {toast.message}
        </div>
      )}

      {game ? (
        <GameTableView />
      ) : room ? (
        <WaitingRoomView />
      ) : (
        <LobbyView />
      )}
    </div>
  );
}

export default App;
