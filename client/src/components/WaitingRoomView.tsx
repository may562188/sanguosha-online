import { useState, useRef, useEffect } from 'react';
import {
  Bot,
  CheckCircle2,
  Crown,
  Lock,
  LogOut,
  Send,
  Share2,
  Swords,
  UserMinus,
  UserPlus,
} from 'lucide-react';
import { useGameStore } from '../store/useGameStore';
import { AvatarBadge } from './AvatarBadge';
import { ShareModal } from './ShareModal';

export function WaitingRoomView() {
  const {
    credential,
    room,
    leaveRoom,
    toggleReady,
    addAI,
    removeAI,
    kickPlayer,
    sendChat,
    startGame,
  } = useGameStore();

  const [showShare, setShowShare] = useState(false);
  const [chatText, setChatText] = useState('');
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [room?.chatMessages.length]);

  if (!room || !credential) return null;

  const isHost = room.hostId === credential.playerId;
  const mySeat = room.seats.find((s) => s?.playerId === credential.playerId);
  const emptyCount = room.maxPlayers - room.playerCount;
  const allHumansReady = room.seats
    .filter((s) => s && !s.isAI && !s.isHost)
    .every((s) => s!.isReady);
  const canStart = isHost && room.playerCount === room.maxPlayers && allHumansReady;

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    const ok = await sendChat(chatText);
    if (ok) setChatText('');
  };

  return (
    <div className="sgs-min-viewport-h relative flex flex-col safe-pt safe-pb safe-px">
      <img
        src="/assets/bg/chibi.webp"
        alt=""
        className="fixed inset-0 w-full h-full object-cover pointer-events-none"
      />
      <div className="fixed inset-0 bg-gradient-to-b from-black/55 via-black/45 to-black/82 pointer-events-none" />
      <div className="relative z-10 flex flex-col flex-1">
      {/* Header */}
      <header className="px-4 pt-2 pb-3 max-w-lg mx-auto w-full flex items-center justify-between gap-2">
        <button
          onClick={() => void leaveRoom()}
          className="sgs-btn-ghost px-3 py-2 rounded-xl text-xs flex items-center gap-1.5"
        >
          <LogOut className="w-3.5 h-3.5" /> 退出
        </button>

        <div className="text-center min-w-0 flex-1">
          <div className="flex items-center justify-center gap-1.5">
            <h1 className="font-serif-cn text-base font-bold text-[#f4ead5] truncate">
              {room.name}
            </h1>
            {room.hasPassword && <Lock className="w-3.5 h-3.5 text-[#e6be73] shrink-0" />}
          </div>
          <div className="text-[11px] text-[#b8a586] font-mono">
            房号 <span className="text-[#f3ce83] font-bold">{room.code}</span> ·{' '}
            {room.playerCount}/{room.maxPlayers} 人
          </div>
        </div>

        <button
          onClick={() => setShowShare(true)}
          className="sgs-btn-gold px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0"
        >
          <Share2 className="w-3.5 h-3.5" /> 邀请
        </button>
      </header>

      <main className="flex-1 px-4 pb-4 max-w-lg mx-auto w-full flex flex-col gap-3.5">
        {/* Invite Highlight Strip */}
        <button
          onClick={() => setShowShare(true)}
          className="w-full rounded-xl bg-emerald-950/45 border border-emerald-500/35 px-3.5 py-2.5 flex items-center justify-between text-left active:scale-[0.99] transition"
        >
          <div>
            <div className="text-xs font-semibold text-emerald-200">
              转发本房间链接到微信群，好友点击即进
            </div>
            <div className="text-[11px] text-emerald-300/75 mt-0.5">
              房号 {room.code} · {emptyCount > 0 ? `还差 ${emptyCount} 位武将入席` : '已满 5 人，随时开战！'}
            </div>
          </div>
          <span className="text-xs font-bold text-emerald-300 shrink-0 ml-2">去分享 →</span>
        </button>

        {/* 5 Seats List */}
        <section className="sgs-panel rounded-2xl p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="font-serif-cn text-sm font-bold text-[#e6be73]">
              演武席位（五人身份场）
            </span>
            {isHost && emptyCount > 0 && (
              <button
                onClick={() => void addAI(true)}
                className="px-2.5 py-1 rounded-lg bg-[#d4a857]/15 border border-[#d4a857]/40 text-[11px] font-semibold text-[#f3ce83] flex items-center gap-1 active:scale-95"
              >
                <Bot className="w-3.5 h-3.5" /> 一键补满 AI
              </button>
            )}
          </div>

          <div className="space-y-2">
            {room.seats.map((seat, idx) => {
              if (!seat) {
                return (
                  <div
                    key={idx}
                    className="rounded-xl border border-dashed border-[#d4a857]/25 bg-black/20 px-3.5 py-3 flex items-center justify-between"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-xs font-mono text-[#7d6c55]">
                        {idx + 1}号
                      </div>
                      <div>
                        <div className="text-xs text-[#9c8a6e]">虚位以待</div>
                        <div className="text-[10px] text-[#72624c]">等待微信好友加入或 AI 补位</div>
                      </div>
                    </div>
                    {isHost && (
                      <button
                        onClick={() => void addAI(false)}
                        className="sgs-btn-ghost px-2.5 py-1.5 rounded-lg text-[11px] flex items-center gap-1"
                      >
                        <UserPlus className="w-3.5 h-3.5 text-[#e6be73]" /> +AI
                      </button>
                    )}
                  </div>
                );
              }

              const isMe = seat.playerId === credential.playerId;

              return (
                <div
                  key={seat.playerId}
                  className={`rounded-xl px-3 py-2.5 border flex items-center justify-between gap-2 ${
                    isMe
                      ? 'bg-[#d4a857]/12 border-[#e6be73]/50'
                      : 'bg-black/30 border-[#d4a857]/20'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-[11px] font-mono text-[#968366] w-4 shrink-0">
                      {idx + 1}
                    </span>
                    <AvatarBadge
                      avatarId={seat.avatarId}
                      size="sm"
                      isAI={seat.isAI}
                      isOnline={seat.isOnline}
                      showPresence
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-semibold text-[#f4ead5] truncate">
                          {seat.nickname}
                        </span>
                        {seat.isHost && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#d4a857]/25 text-[#f3ce83] text-[10px] font-bold shrink-0">
                            <Crown className="w-2.5 h-2.5" /> 房主
                          </span>
                        )}
                        {isMe && (
                          <span className="text-[10px] text-[#b8a586] shrink-0">(我)</span>
                        )}
                      </div>
                      <div className="text-[10px] text-[#9c8a6e] mt-0.5">
                        {seat.isAI
                          ? '智能 AI 武将 · 自动就绪'
                          : seat.isOnline
                            ? '在线'
                            : '已离线（可重连）'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {seat.isReady ? (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[11px] font-semibold">
                        <CheckCircle2 className="w-3 h-3" /> 已准备
                      </span>
                    ) : (
                      <span className="px-2 py-1 rounded-lg bg-white/5 text-[#9c8a6e] text-[11px]">
                        未准备
                      </span>
                    )}

                    {isHost && !seat.isHost && (
                      <button
                        onClick={() =>
                          seat.isAI
                            ? void removeAI(seat.playerId)
                            : void kickPlayer(seat.playerId)
                        }
                        className="p-1.5 rounded-lg text-[#c77d76] hover:bg-red-950/50"
                        title={seat.isAI ? '移除 AI' : '移出房间'}
                      >
                        <UserMinus className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Room Chat */}
        <section className="sgs-panel rounded-2xl p-3.5 flex flex-col flex-1 min-h-[160px] max-h-[230px]">
          <div className="text-xs font-semibold text-[#c7b391] mb-2">房间实时频道</div>
          <div className="flex-1 overflow-y-auto space-y-1.5 pr-1 text-xs">
            {room.chatMessages.map((m) => (
              <div key={m.id} className={m.isSystem ? 'text-[#c9a35b]' : 'text-[#efe2c8]'}>
                {m.isSystem ? (
                  <span>【公告】{m.content}</span>
                ) : (
                  <>
                    <span className="font-semibold text-[#e6be73]">{m.nickname}：</span>
                    <span>{m.content}</span>
                  </>
                )}
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>
          <form onSubmit={handleSendChat} className="mt-2.5 flex gap-2">
            <input
              type="text"
              maxLength={100}
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              placeholder="说点什么，招呼好友准备..."
              className="flex-1 rounded-xl bg-black/40 border border-[#d4a857]/25 px-3 py-2 text-xs text-[#f7eedc] placeholder-[#7d6c55] focus:outline-none focus:border-[#e6be73]"
            />
            <button
              type="submit"
              className="sgs-btn-ghost px-3 py-2 rounded-xl text-xs flex items-center justify-center"
              aria-label="发送聊天消息"
            >
              <Send className="w-3.5 h-3.5 text-[#e6be73]" />
            </button>
          </form>
        </section>

        {/* Bottom Primary Control */}
        <div className="pt-1">
          {isHost ? (
            <button
              onClick={() => void startGame()}
              disabled={!canStart}
              className="sgs-btn-primary w-full py-3.5 rounded-2xl font-bold text-base flex items-center justify-center gap-2 disabled:opacity-45"
            >
              <Swords className="w-5 h-5" />
              {room.playerCount < room.maxPlayers
                ? `等待凑齐 5 人（当前 ${room.playerCount}/5）`
                : !allHumansReady
                  ? '等待全部玩家点击准备'
                  : '鸣鼓开战！开始五人身份场'}
            </button>
          ) : (
            <button
              onClick={() => void toggleReady()}
              className={`w-full py-3.5 rounded-2xl font-bold text-base flex items-center justify-center gap-2 ${
                mySeat?.isReady ? 'sgs-btn-ghost' : 'sgs-btn-gold'
              }`}
            >
              <CheckCircle2 className="w-5 h-5" />
              {mySeat?.isReady ? '已准备（点击取消准备）' : '点击准备，等待房主开局'}
            </button>
          )}
        </div>
      </main>

      {showShare && (
        <ShareModal
          roomCode={room.code}
          roomName={room.name}
          playerCount={room.playerCount}
          hasPassword={room.hasPassword}
          onClose={() => setShowShare(false)}
        />
      )}
      </div>
    </div>
  );
}
