import { useState } from 'react';
import { Check, Copy, Share2, X, MessageCircle } from 'lucide-react';
import {
  buildRoomInviteUrl,
  buildWeChatInviteText,
  copyTextReliable,
  isWeChatBrowser,
  triggerSystemShare,
} from '../lib/share';

interface ShareModalProps {
  roomCode: string;
  roomName: string;
  playerCount: number;
  hasPassword: boolean;
  onClose: () => void;
}

export function ShareModal({
  roomCode,
  roomName,
  playerCount,
  hasPassword,
  onClose,
}: ShareModalProps) {
  const [copiedMode, setCopiedMode] = useState<'none' | 'url' | 'wechat'>('none');
  const inWeChat = isWeChatBrowser();
  const inviteUrl = buildRoomInviteUrl(roomCode);
  const inviteText = buildWeChatInviteText(roomCode, roomName, playerCount);

  const handleCopyUrl = async () => {
    const ok = await copyTextReliable(inviteUrl);
    if (ok) {
      setCopiedMode('url');
      setTimeout(() => setCopiedMode('none'), 2200);
    }
  };

  const handleCopyWeChatText = async () => {
    const ok = await copyTextReliable(inviteText);
    if (ok) {
      setCopiedMode('wechat');
      setTimeout(() => setCopiedMode('none'), 2200);
    }
  };

  const handleNativeShare = async () => {
    const result = await triggerSystemShare(roomCode, roomName, playerCount);
    if (result === 'copied') {
      setCopiedMode('wechat');
      setTimeout(() => setCopiedMode('none'), 2200);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs p-3"
      onClick={onClose}
    >
      <div
        className="sgs-panel w-full max-w-md rounded-2xl p-5 safe-pb relative"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute right-4 top-4 p-1.5 rounded-lg text-[#c7b79a] hover:bg-white/10"
          aria-label="关闭分享窗口"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2.5 mb-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-700/30 border border-emerald-500/40 flex items-center justify-center text-emerald-300">
            <MessageCircle className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-serif-cn text-lg font-bold text-[#f4ead5]">邀请微信好友开局</h3>
            <p className="text-xs text-[#b8a586]">
              房间号 <span className="text-[#e6be73] font-mono font-bold">{roomCode}</span> · 当前{' '}
              {playerCount}/5 人{hasPassword ? ' · 需密码' : ''}
            </p>
          </div>
        </div>

        {inWeChat ? (
          <div className="mb-3.5 rounded-xl bg-emerald-950/50 border border-emerald-500/35 px-3.5 py-2.5 text-xs text-emerald-100 leading-relaxed">
            <span className="font-semibold text-emerald-300">微信内快捷分享：</span>
            点击右上角 <span className="font-bold">「···」</span> → 选择{' '}
            <span className="font-bold">「转发给朋友 / 微信群」</span>，好友点击链接即可直接进入本房间！
          </div>
        ) : (
          <div className="mb-3.5 rounded-xl bg-[#d4a857]/10 border border-[#d4a857]/30 px-3.5 py-2.5 text-xs text-[#e6d5b8] leading-relaxed">
            点击下方按钮复制邀请文案，直接粘贴到<span className="font-semibold text-[#f3ce83]">微信群或好友对话框</span>，对方点击链接即可免下载进入房间。
          </div>
        )}

        <div className="rounded-xl bg-black/35 border border-[#d4a857]/20 p-3 mb-4">
          <div className="text-[11px] text-[#9e8c70] mb-1">房间专属邀请链接</div>
          <div className="text-xs font-mono text-[#f4ead5] break-all select-all">
            {inviteUrl}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5">
          <button
            onClick={handleCopyWeChatText}
            className="sgs-btn-primary w-full py-3 rounded-xl font-semibold text-sm flex items-center justify-center gap-2"
          >
            {copiedMode === 'wechat' ? (
              <>
                <Check className="w-4 h-4" /> 已复制微信邀请文案，快去群里粘贴吧！
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" /> 复制微信群邀请文案（含房号与链接）
              </>
            )}
          </button>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              onClick={handleCopyUrl}
              className="sgs-btn-ghost py-2.5 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5"
            >
              {copiedMode === 'url' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" /> 链接已复制
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" /> 仅复制链接
                </>
              )}
            </button>
            <button
              onClick={handleNativeShare}
              className="sgs-btn-gold py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <Share2 className="w-3.5 h-3.5" /> 调用系统分享
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
