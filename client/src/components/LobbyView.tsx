import { useState } from 'react';
import {
  Lock,
  Plus,
  RefreshCw,
  Shield,
  Swords,
  Users,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
import { AVATAR_PRESETS } from '../../../shared/src/types';
import { useGameStore } from '../store/useGameStore';
import { AvatarBadge } from './AvatarBadge';

export function LobbyView() {
  const {
    connected,
    credential,
    draftNickname,
    draftAvatarId,
    pendingInviteRoomCode,
    inviteRoomPreview,
    publicRooms,
    loading,
    setDraftProfile,
    registerPlayer,
    createRoom,
    joinRoom,
    refreshPublicRooms,
  } = useGameStore();

  const [nickname, setNickname] = useState(draftNickname || '');
  const [avatarId, setAvatarId] = useState(draftAvatarId || AVATAR_PRESETS[0].id);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [roomName, setRoomName] = useState('');
  const [roomPassword, setRoomPassword] = useState('');
  const [isPrivate, setIsPrivate] = useState(true);

  const [joinCode, setJoinCode] = useState(pendingInviteRoomCode || '');
  const [joinPassword, setJoinPassword] = useState('');
  const [needPasswordForCode, setNeedPasswordForCode] = useState<string | null>(null);

  const handleEnterLobby = async (e: React.FormEvent) => {
    e.preventDefault();
    setDraftProfile(nickname, avatarId);
    const ok = await registerPlayer(nickname, avatarId);
    if (ok && pendingInviteRoomCode) {
      const res = await joinRoom(pendingInviteRoomCode);
      if (!res.ok && res.code === 'PASSWORD_REQUIRED') {
        setNeedPasswordForCode(pendingInviteRoomCode);
      }
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await createRoom({
      name: roomName.trim() || undefined,
      password: roomPassword.trim() || undefined,
      isPrivate,
    });
    if (ok) {
      setShowCreateModal(false);
      setRoomName('');
      setRoomPassword('');
    }
  };

  const handleJoinSubmit = async (codeToJoin: string, pwd?: string) => {
    const clean = codeToJoin.trim();
    if (!clean) return;
    const res = await joinRoom(clean, pwd);
    if (!res.ok && res.code === 'PASSWORD_REQUIRED') {
      setNeedPasswordForCode(clean);
      setJoinPassword('');
    } else if (res.ok) {
      setNeedPasswordForCode(null);
      setJoinPassword('');
    }
  };

  // Step 1: Quick Nickname Entry (Zero registration friction!)
  if (!credential) {
    return (
      <div className="sgs-min-viewport-h relative flex flex-col items-center justify-center px-4 py-6 safe-pt safe-pb safe-px overflow-hidden">
        <img
          src="/assets/bg/chibi.webp"
          alt=""
          className="fixed inset-0 w-full h-full object-cover pointer-events-none"
        />
        <div className="fixed inset-0 bg-gradient-to-b from-black/55 via-black/45 to-black/80 pointer-events-none" />
        <div className="relative z-10 w-full max-w-md">
          <header className="text-center mb-6">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#b83227]/20 border border-[#d4a857]/35 text-[#e6be73] text-xs mb-3">
              <Swords className="w-3.5 h-3.5" />
              经典五人身份场 · 实时联机
            </div>
            <h1 className="font-serif-cn text-4xl font-bold tracking-[0.14em] text-[#f5e7cb] drop-shadow">
              三国杀
            </h1>
            <p className="text-xs tracking-[0.25em] text-[#b89f74] mt-1.5 uppercase">
              Sanguosha Online · Mobile
            </p>
          </header>

          {pendingInviteRoomCode && (
            <div className="mb-4 rounded-2xl bg-[#2a1f16]/95 border border-[#d4a857]/50 p-3.5 flex items-center gap-3 shadow-lg">
              <div className="w-10 h-10 rounded-xl bg-[#b83227]/30 border border-[#d4a857]/40 flex items-center justify-center text-[#f3ce83] shrink-0">
                <Sparkles className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs text-[#e6be73] font-semibold">
                  好友邀请你加入房间 #{pendingInviteRoomCode}
                </div>
                <div className="text-xs text-[#c7b599] truncate mt-0.5">
                  {inviteRoomPreview
                    ? `${inviteRoomPreview.name} · ${inviteRoomPreview.playerCount}/5人${inviteRoomPreview.hasPassword ? ' · 需密码' : ''}`
                    : '填个昵称即可一键入座开局'}
                </div>
              </div>
            </div>
          )}

          <form onSubmit={handleEnterLobby} className="sgs-panel rounded-2xl p-5 space-y-5">
            <div>
              <label
                htmlFor="nickname-input"
                className="block text-xs font-semibold text-[#d4b987] mb-2"
              >
                主公名号（免注册，填昵称即玩）
              </label>
              <input
                id="nickname-input"
                type="text"
                maxLength={16}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="例如：常山赵子龙"
                className="w-full rounded-xl bg-black/40 border border-[#d4a857]/35 px-4 py-3 text-base text-[#f7eedc] placeholder-[#7d6c55] focus:outline-none focus:border-[#e6be73]"
                required
              />
            </div>

            <div>
              <div className="text-xs font-semibold text-[#d4b987] mb-2.5">选择阵营印记</div>
              <div className="grid grid-cols-4 gap-2.5">
                {AVATAR_PRESETS.map((preset) => {
                  const active = avatarId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setAvatarId(preset.id)}
                      className={`flex flex-col items-center gap-1 p-2 rounded-xl border transition ${
                        active
                          ? 'bg-[#d4a857]/20 border-[#e6be73] scale-[1.03]'
                          : 'bg-black/25 border-white/10 opacity-80'
                      }`}
                    >
                      <AvatarBadge avatarId={preset.id} size="sm" />
                      <span className="text-[11px] text-[#e8d9be] font-medium">{preset.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || !connected}
              className="sgs-btn-primary w-full py-3.5 rounded-xl font-bold text-base flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {!connected
                ? '正在连接联机服务器...'
                : pendingInviteRoomCode
                  ? `进入房间 #${pendingInviteRoomCode}`
                  : '踏入演武大厅'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <p className="text-center text-[11px] text-[#8a7a63] mt-4">
            支持真人 5 人联机与智能 AI 补位 · 断线刷新自动恢复对局
          </p>
        </div>
      </div>
    );
  }

  // Step 2: Logged-in Lobby
  return (
    <div className="sgs-min-viewport-h relative flex flex-col safe-pt safe-pb safe-px">
      <img
        src="/assets/bg/chibi.webp"
        alt=""
        className="fixed inset-0 w-full h-full object-cover pointer-events-none"
      />
      <div className="fixed inset-0 bg-gradient-to-b from-black/58 via-black/48 to-black/80 pointer-events-none" />
      <div className="relative z-10 flex flex-col flex-1">
      {/* Top Bar */}
      <header className="px-4 pt-2 pb-3 flex items-center justify-between max-w-lg mx-auto w-full">
        <div className="flex items-center gap-3 min-w-0">
          <AvatarBadge avatarId={credential.avatarId} size="md" showPresence isOnline={connected} />
          <div className="min-w-0">
            <h1 className="font-serif-cn text-lg font-bold text-[#f5e7cb] truncate">
              {credential.nickname}
            </h1>
            <div className="flex items-center gap-1.5 text-[11px] text-[#a99779]">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  connected ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
                }`}
              />
              {connected ? '已连接云端战区' : '断线重连中...'}
            </div>
          </div>
        </div>
        <div className="text-right">
          <div className="font-serif-cn text-sm font-bold text-[#e6be73] tracking-widest">
            三国杀
          </div>
          <div className="text-[10px] text-[#9b896d]">五人身份场</div>
        </div>
      </header>

      <main className="flex-1 px-4 pb-6 space-y-4 max-w-lg mx-auto w-full">
        {/* Primary Actions */}
        <section className="sgs-panel rounded-2xl p-4 space-y-3.5">
          <button
            onClick={() => setShowCreateModal(true)}
            disabled={loading}
            className="sgs-btn-primary w-full py-3.5 rounded-xl font-bold text-base flex items-center justify-center gap-2"
          >
            <Plus className="w-5 h-5" />
            创建私人对战房间
          </button>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleJoinSubmit(joinCode);
            }}
            className="flex gap-2"
          >
            <input
              type="tel"
              inputMode="numeric"
              maxLength={6}
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.replace(/\D/g, ''))}
              placeholder="输入 6 位房间号加入"
              className="flex-1 rounded-xl bg-black/40 border border-[#d4a857]/30 px-3.5 py-2.5 text-sm font-mono tracking-wider text-[#f7eedc] placeholder-[#7d6c55] focus:outline-none focus:border-[#e6be73]"
            />
            <button
              type="submit"
              disabled={loading || joinCode.length < 4}
              className="sgs-btn-gold px-4 py-2.5 rounded-xl text-sm font-bold disabled:opacity-45 shrink-0"
            >
              加入房间
            </button>
          </form>
        </section>

        {/* Rules Quick Info */}
        <section className="grid grid-cols-3 gap-2.5 text-center">
          <div className="rounded-xl bg-[#221a14]/85 border border-[#d4a857]/20 p-2.5">
            <div className="text-xs font-bold text-[#e6be73]">五人身份</div>
            <div className="text-[10px] text-[#a59377] mt-0.5">1主 1忠 2反 1内</div>
          </div>
          <div className="rounded-xl bg-[#221a14]/85 border border-[#d4a857]/20 p-2.5">
            <div className="text-xs font-bold text-[#e6be73]">AI 补位</div>
            <div className="text-[10px] text-[#a59377] mt-0.5">不满5人随时开局</div>
          </div>
          <div className="rounded-xl bg-[#221a14]/85 border border-[#d4a857]/20 p-2.5">
            <div className="text-xs font-bold text-[#e6be73]">微信直邀</div>
            <div className="text-[10px] text-[#a59377] mt-0.5">专属链接一键入座</div>
          </div>
        </section>

        {/* Open Public Rooms */}
        <section className="sgs-panel rounded-2xl p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[#d4a857]" />
              <h2 className="font-serif-cn text-sm font-bold text-[#f4ead5]">公开演武房间</h2>
            </div>
            <button
              onClick={refreshPublicRooms}
              className="p-1.5 rounded-lg text-[#b8a586] hover:bg-white/10 active:rotate-180 transition"
              aria-label="刷新房间列表"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>

          {publicRooms.length === 0 ? (
            <div className="text-center py-7 text-xs text-[#8f7e66]">
              暂无公开房间，点击上方创建一个私人房间并分享到微信群吧！
            </div>
          ) : (
            <div className="space-y-2.5">
              {publicRooms.map((r) => (
                <div
                  key={r.code}
                  className="rounded-xl bg-black/30 border border-[#d4a857]/20 p-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-semibold text-[#f4ead5] truncate">
                        {r.name}
                      </span>
                      {r.hasPassword && <Lock className="w-3.5 h-3.5 text-[#d4a857] shrink-0" />}
                    </div>
                    <div className="text-[11px] text-[#a69375] mt-0.5">
                      房号 <span className="font-mono text-[#e6be73]">{r.code}</span> · 房主{' '}
                      {r.hostNickname} · {r.playerCount}/{r.maxPlayers}人
                    </div>
                  </div>
                  <button
                    onClick={() => handleJoinSubmit(r.code)}
                    disabled={r.status !== 'waiting' || r.playerCount >= r.maxPlayers}
                    className="sgs-btn-ghost px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 disabled:opacity-40"
                  >
                    {r.status === 'playing'
                      ? '对局中'
                      : r.playerCount >= r.maxPlayers
                        ? '已满'
                        : '加入'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      {/* Create Room Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-3"
          onClick={() => setShowCreateModal(false)}
        >
          <form
            onSubmit={handleCreateSubmit}
            onClick={(e) => e.stopPropagation()}
            className="sgs-panel w-full max-w-md rounded-2xl p-5 space-y-4 safe-pb"
          >
            <div className="flex items-center gap-2">
              <Shield className="w-5 h-5 text-[#e6be73]" />
              <h3 className="font-serif-cn text-lg font-bold text-[#f4ead5]">创建五人身份场</h3>
            </div>

            <div>
              <label className="block text-xs text-[#cbb897] mb-1.5">房间名称（可选）</label>
              <input
                type="text"
                maxLength={20}
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                placeholder={`${credential.nickname}的五人局`}
                className="w-full rounded-xl bg-black/40 border border-[#d4a857]/30 px-3.5 py-2.5 text-sm text-[#f7eedc] placeholder-[#7d6c55] focus:outline-none focus:border-[#e6be73]"
              />
            </div>

            <div>
              <label className="block text-xs text-[#cbb897] mb-1.5">
                房间密码（可选，防止陌生人闯入）
              </label>
              <input
                type="text"
                maxLength={16}
                value={roomPassword}
                onChange={(e) => setRoomPassword(e.target.value)}
                placeholder="留空则凭链接/房号直接进入"
                className="w-full rounded-xl bg-black/40 border border-[#d4a857]/30 px-3.5 py-2.5 text-sm text-[#f7eedc] placeholder-[#7d6c55] focus:outline-none focus:border-[#e6be73]"
              />
            </div>

            <label className="flex items-center justify-between rounded-xl bg-black/25 border border-white/10 px-3.5 py-2.5 cursor-pointer">
              <div>
                <div className="text-xs font-semibold text-[#f4ead5]">仅限受邀好友（隐藏大厅列表）</div>
                <div className="text-[11px] text-[#9b896d]">好友可通过房号或微信邀请链接进入</div>
              </div>
              <input
                type="checkbox"
                checked={isPrivate}
                onChange={(e) => setIsPrivate(e.target.checked)}
                className="w-4 h-4 accent-[#c93b2f]"
              />
            </label>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="sgs-btn-ghost py-2.5 rounded-xl text-sm"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={loading}
                className="sgs-btn-primary py-2.5 rounded-xl text-sm font-bold"
              >
                立即创建
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Password Prompt Modal */}
      {needPasswordForCode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setNeedPasswordForCode(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleJoinSubmit(needPasswordForCode, joinPassword);
            }}
            onClick={(e) => e.stopPropagation()}
            className="sgs-panel w-full max-w-sm rounded-2xl p-5 space-y-4"
          >
            <div className="flex items-center gap-2">
              <Lock className="w-5 h-5 text-[#e6be73]" />
              <h3 className="font-serif-cn text-base font-bold text-[#f4ead5]">
                输入房间 #{needPasswordForCode} 密码
              </h3>
            </div>
            <input
              type="password"
              value={joinPassword}
              onChange={(e) => setJoinPassword(e.target.value)}
              placeholder="请输入房主设置的密码"
              autoFocus
              className="w-full rounded-xl bg-black/40 border border-[#d4a857]/35 px-3.5 py-2.5 text-sm text-[#f7eedc] focus:outline-none focus:border-[#e6be73]"
              required
            />
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setNeedPasswordForCode(null)}
                className="sgs-btn-ghost py-2.5 rounded-xl text-sm"
              >
                取消
              </button>
              <button type="submit" className="sgs-btn-primary py-2.5 rounded-xl text-sm font-bold">
                确认加入
              </button>
            </div>
          </form>
        </div>
      )}
      </div>
    </div>
  );
}
