import { Component, type ReactNode, useEffect } from 'react';
import { useGameStore } from './store/useGameStore';
import { LobbyView } from './components/LobbyView';
import { WaitingRoomView } from './components/WaitingRoomView';
import { GameTableView } from './components/GameTableView';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends Component<
  { children: ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || '界面渲染出现异常',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('[AppErrorBoundary]', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="sgs-min-viewport-h sgs-bg flex items-center justify-center p-5 text-center">
          <div className="sgs-panel rounded-2xl p-6 max-w-sm w-full space-y-4">
            <h2 className="font-serif-cn text-xl font-bold text-[#f3ce83]">
              页面遇到了一个小波动
            </h2>
            <p className="text-xs text-[#cbb897] break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="sgs-btn-primary w-full py-3 rounded-xl text-sm font-bold"
            >
              刷新恢复房间对局
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function App() {
  const { initSocket, room, game, toast, clearToast, reconnecting } = useGameStore();

  useEffect(() => {
    initSocket();
  }, [initSocket]);

  // Sync real dynamic viewport height (--app-vh) across iOS Safari, Android Chrome, Huawei HarmonyOS & WeChat X5
  useEffect(() => {
    const syncVh = () => {
      const h = window.visualViewport?.height || window.innerHeight;
      if (h > 0) {
        document.documentElement.style.setProperty('--app-vh', `${h * 0.01}px`);
      }
    };
    syncVh();
    window.addEventListener('resize', syncVh);
    window.addEventListener('orientationchange', syncVh);
    window.visualViewport?.addEventListener('resize', syncVh);
    return () => {
      window.removeEventListener('resize', syncVh);
      window.removeEventListener('orientationchange', syncVh);
      window.visualViewport?.removeEventListener('resize', syncVh);
    };
  }, []);

  return (
    <AppErrorBoundary>
      <div className="sgs-min-viewport-h relative w-full overflow-x-hidden">
        {reconnecting && (
          <div className="fixed top-0 inset-x-0 z-50 bg-amber-900/95 text-amber-100 text-xs text-center py-1.5 font-medium shadow safe-pt">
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
    </AppErrorBoundary>
  );
}

export default App;
