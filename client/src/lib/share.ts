export function isWeChatBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /MicroMessenger/i.test(navigator.userAgent);
}

export function buildRoomInviteUrl(roomCode: string): string {
  const origin = window.location.origin;
  return `${origin}/room/${encodeURIComponent(roomCode)}`;
}

export function extractRoomCodeFromUrl(): string | null {
  const pathMatch = window.location.pathname.match(/\/room\/([0-9]{4,8})\/?$/);
  if (pathMatch) return pathMatch[1];
  const params = new URLSearchParams(window.location.search);
  const queryCode = params.get('room');
  if (queryCode && /^[0-9]{4,8}$/.test(queryCode.trim())) {
    return queryCode.trim();
  }
  return null;
}

export function syncBrowserRoomUrl(roomCode: string | null): void {
  const targetPath = roomCode ? `/room/${roomCode}` : '/';
  if (window.location.pathname !== targetPath) {
    window.history.replaceState({}, '', targetPath);
  }
}

export function buildWeChatInviteText(roomCode: string, roomName: string, playerCount: number): string {
  const url = buildRoomInviteUrl(roomCode);
  return `【三国杀 Online 五人身份场】\n房间：${roomName}（房号 ${roomCode}，当前 ${playerCount}/5 人）\n免下载免注册，点击直接开局：\n${url}`;
}

export async function copyTextReliable(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below for iOS Safari / WeChat WebView
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export async function triggerSystemShare(
  roomCode: string,
  roomName: string,
  playerCount: number,
): Promise<'shared' | 'copied' | 'failed'> {
  const url = buildRoomInviteUrl(roomCode);
  const text = `来「${roomName}」（房号 ${roomCode}，${playerCount}/5人）一起玩三国杀五人身份场！`;
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: `三国杀 Online · 房间 ${roomCode}`,
        text,
        url,
      });
      return 'shared';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'failed';
      }
    }
  }
  const copied = await copyTextReliable(buildWeChatInviteText(roomCode, roomName, playerCount));
  return copied ? 'copied' : 'failed';
}
