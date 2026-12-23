import { create } from 'zustand';
import type {
  ApiAck,
  ChatMessage,
  ClientGameView,
  CreateRoomPayload,
  GameActionPayload,
  PlayerIdentityCredential,
  PublicRoomState,
  RoomSummary,
} from '../../../shared/src/types';
import { AVATAR_PRESETS } from '../../../shared/src/types';
import { getSocket } from '../lib/socket';
import { extractRoomCodeFromUrl, syncBrowserRoomUrl } from '../lib/share';

const STORAGE_KEY = 'sgs_online_credential_v1';

interface SavedCredential {
  playerId?: string;
  sessionToken?: string;
  nickname: string;
  avatarId: string;
}

function loadSavedCredential(): SavedCredential {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SavedCredential>;
      return {
        playerId: parsed.playerId,
        sessionToken: parsed.sessionToken,
        nickname: parsed.nickname || '',
        avatarId: parsed.avatarId || AVATAR_PRESETS[0].id,
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    nickname: '',
    avatarId: AVATAR_PRESETS[0].id,
  };
}

function saveCredential(cred: SavedCredential): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cred));
  } catch {
    // ignore private browsing quota errors
  }
}

interface ToastItem {
  id: string;
  message: string;
  type: 'info' | 'error' | 'success';
}

interface GameStoreState {
  connected: boolean;
  reconnecting: boolean;
  initialized: boolean;
  credential: PlayerIdentityCredential | null;
  draftNickname: string;
  draftAvatarId: string;
  pendingInviteRoomCode: string | null;
  inviteRoomPreview: RoomSummary | null;
  publicRooms: RoomSummary[];
  room: PublicRoomState | null;
  game: ClientGameView | null;
  loading: boolean;
  toast: ToastItem | null;

  initSocket: () => void;
  setDraftProfile: (nickname: string, avatarId: string) => void;
  showToast: (message: string, type?: 'info' | 'error' | 'success') => void;
  clearToast: () => void;
  registerPlayer: (nickname: string, avatarId: string) => Promise<boolean>;
  fetchInvitePreview: (roomCode: string) => Promise<RoomSummary | null>;
  refreshPublicRooms: () => void;
  createRoom: (payload: CreateRoomPayload) => Promise<boolean>;
  joinRoom: (roomCode: string, password?: string) => Promise<{ ok: boolean; code?: string; error?: string }>;
  leaveRoom: () => Promise<void>;
  toggleReady: () => Promise<void>;
  addAI: (fillAll?: boolean) => Promise<void>;
  removeAI: (targetPlayerId: string) => Promise<void>;
  kickPlayer: (targetPlayerId: string) => Promise<void>;
  sendChat: (content: string) => Promise<boolean>;
  startGame: () => Promise<void>;
  returnToRoomLobby: () => Promise<void>;
  sendGameAction: (action: Omit<GameActionPayload, 'actionId' | 'roomCode'>) => Promise<boolean>;
}

let listenersBound = false;

export const useGameStore = create<GameStoreState>((set, get) => {
  const initialSaved = loadSavedCredential();
  const urlRoomCode = typeof window !== 'undefined' ? extractRoomCodeFromUrl() : null;

  return {
    connected: false,
    reconnecting: false,
    initialized: false,
    credential: null,
    draftNickname: initialSaved.nickname,
    draftAvatarId: initialSaved.avatarId,
    pendingInviteRoomCode: urlRoomCode,
    inviteRoomPreview: null,
    publicRooms: [],
    room: null,
    game: null,
    loading: false,
    toast: null,

    showToast: (message, type = 'info') => {
      const id = String(Date.now() + Math.random());
      set({ toast: { id, message, type } });
      window.setTimeout(() => {
        if (get().toast?.id === id) {
          set({ toast: null });
        }
      }, 3200);
    },

    clearToast: () => set({ toast: null }),

    setDraftProfile: (nickname, avatarId) => {
      set({ draftNickname: nickname, draftAvatarId: avatarId });
    },

    fetchInvitePreview: async (roomCode: string) => {
      try {
        const res = await fetch(`/api/rooms/${encodeURIComponent(roomCode)}`);
        const json = (await res.json()) as { ok: boolean; room?: RoomSummary };
        if (json.ok && json.room) {
          set({ inviteRoomPreview: json.room });
          return json.room;
        }
        set({ inviteRoomPreview: null });
        return null;
      } catch {
        return null;
      }
    },

    initSocket: () => {
      const socket = getSocket();
      if (listenersBound) return;
      listenersBound = true;

      if (urlRoomCode) {
        void get().fetchInvitePreview(urlRoomCode);
      }

      const authenticateIfSaved = () => {
        const saved = loadSavedCredential();
        if (saved.playerId && saved.sessionToken && saved.nickname) {
          socket.emit(
            'player:register',
            {
              playerId: saved.playerId,
              sessionToken: saved.sessionToken,
              nickname: saved.nickname,
              avatarId: saved.avatarId,
            },
            (res: ApiAck<{ credential: PlayerIdentityCredential; room: PublicRoomState | null }>) => {
              if (res.ok && res.data) {
                saveCredential(res.data.credential);
                set({
                  credential: res.data.credential,
                  draftNickname: res.data.credential.nickname,
                  draftAvatarId: res.data.credential.avatarId,
                  room: res.data.room,
                  initialized: true,
                });
                if (res.data.room) {
                  syncBrowserRoomUrl(res.data.room.code);
                }
              } else {
                // Saved session invalid (e.g., server wiped) -> clear token, keep nickname
                saveCredential({
                  nickname: saved.nickname,
                  avatarId: saved.avatarId,
                });
                set({ credential: null, initialized: true });
              }
            },
          );
        } else {
          set({ initialized: true });
        }
      };

      socket.on('connect', () => {
        set({ connected: true, reconnecting: false });
        socket.emit('lobby:list', {}, (res: ApiAck<RoomSummary[]>) => {
          if (res.ok && res.data) set({ publicRooms: res.data });
        });
        authenticateIfSaved();
      });

      socket.on('disconnect', () => {
        set({ connected: false, reconnecting: true });
      });

      socket.on('lobby:rooms', (rooms: RoomSummary[]) => {
        set({ publicRooms: rooms });
      });

      socket.on('room:updated', (room: PublicRoomState) => {
        set({ room });
        syncBrowserRoomUrl(room.code);
      });

      socket.on('room:chat', (msg: ChatMessage) => {
        const current = get().room;
        if (current && current.code === msg.roomCode) {
          set({
            room: {
              ...current,
              chatMessages: [...current.chatMessages.slice(-49), msg],
            },
          });
        }
      });

      socket.on('room:kicked', (payload: { reason?: string }) => {
        set({ room: null, game: null });
        syncBrowserRoomUrl(null);
        get().showToast(payload?.reason || '你已被房主移出房间', 'error');
      });

      socket.on('room:dissolved', () => {
        set({ room: null, game: null });
        syncBrowserRoomUrl(null);
        get().showToast('房间已解散', 'info');
      });

      socket.on('game:state', (view: ClientGameView) => {
        set({ game: view });
      });

      socket.on('game:ended_to_lobby', () => {
        set({ game: null });
      });

      if (socket.connected) {
        set({ connected: true });
        authenticateIfSaved();
      }
    },

    refreshPublicRooms: () => {
      const socket = getSocket();
      socket.emit('lobby:list', {}, (res: ApiAck<RoomSummary[]>) => {
        if (res.ok && res.data) set({ publicRooms: res.data });
      });
    },

    registerPlayer: async (nickname, avatarId) => {
      const cleanName = nickname.trim();
      if (!cleanName) {
        get().showToast('请输入你的游戏昵称', 'error');
        return false;
      }
      set({ loading: true });
      const socket = getSocket();
      const saved = loadSavedCredential();
      return new Promise<boolean>((resolve) => {
        socket.emit(
          'player:register',
          {
            playerId: saved.playerId,
            sessionToken: saved.sessionToken,
            nickname: cleanName,
            avatarId,
          },
          (res: ApiAck<{ credential: PlayerIdentityCredential; room: PublicRoomState | null }>) => {
            set({ loading: false });
            if (res.ok && res.data) {
              saveCredential(res.data.credential);
              set({
                credential: res.data.credential,
                draftNickname: res.data.credential.nickname,
                draftAvatarId: res.data.credential.avatarId,
                room: res.data.room,
              });
              if (res.data.room) {
                syncBrowserRoomUrl(res.data.room.code);
              }
              resolve(true);
            } else {
              get().showToast(res.error || '进入大厅失败', 'error');
              resolve(false);
            }
          },
        );
      });
    },

    createRoom: async (payload) => {
      set({ loading: true });
      const socket = getSocket();
      return new Promise<boolean>((resolve) => {
        socket.emit('room:create', payload, (res: ApiAck<PublicRoomState>) => {
          set({ loading: false });
          if (res.ok && res.data) {
            set({ room: res.data, pendingInviteRoomCode: null, inviteRoomPreview: null });
            syncBrowserRoomUrl(res.data.code);
            get().showToast(`房间 ${res.data.code} 创建成功`, 'success');
            resolve(true);
          } else {
            get().showToast(res.error || '创建房间失败', 'error');
            resolve(false);
          }
        });
      });
    },

    joinRoom: async (roomCode, password) => {
      set({ loading: true });
      const socket = getSocket();
      return new Promise((resolve) => {
        socket.emit(
          'room:join',
          { roomCode: roomCode.trim(), password },
          (res: ApiAck<{ room: PublicRoomState; reconnected: boolean }>) => {
            set({ loading: false });
            if (res.ok && res.data) {
              set({
                room: res.data.room,
                pendingInviteRoomCode: null,
                inviteRoomPreview: null,
              });
              syncBrowserRoomUrl(res.data.room.code);
              if (res.data.reconnected) {
                get().showToast('已恢复你在此房间的座位', 'success');
              }
              resolve({ ok: true });
            } else {
              if (res.code !== 'PASSWORD_REQUIRED') {
                get().showToast(res.error || '加入房间失败', 'error');
              }
              resolve({ ok: false, code: res.code, error: res.error });
            }
          },
        );
      });
    },

    leaveRoom: async () => {
      const socket = getSocket();
      return new Promise<void>((resolve) => {
        socket.emit('room:leave', {}, (res: ApiAck) => {
          if (res.ok) {
            set({ room: null, game: null });
            syncBrowserRoomUrl(null);
          } else {
            get().showToast(res.error || '离开房间失败', 'error');
          }
          resolve();
        });
      });
    },

    toggleReady: async () => {
      const socket = getSocket();
      socket.emit('room:ready', {}, (res: ApiAck<PublicRoomState>) => {
        if (!res.ok) get().showToast(res.error || '操作失败', 'error');
      });
    },

    addAI: async (fillAll = false) => {
      const socket = getSocket();
      socket.emit('room:add_ai', { fillAll }, (res: ApiAck<PublicRoomState>) => {
        if (!res.ok) get().showToast(res.error || '添加 AI 失败', 'error');
      });
    },

    removeAI: async (targetPlayerId) => {
      const socket = getSocket();
      socket.emit('room:remove_ai', { targetPlayerId }, (res: ApiAck<PublicRoomState>) => {
        if (!res.ok) get().showToast(res.error || '移除 AI 失败', 'error');
      });
    },

    kickPlayer: async (targetPlayerId) => {
      const socket = getSocket();
      socket.emit('room:kick', { targetPlayerId }, (res: ApiAck<PublicRoomState>) => {
        if (!res.ok) get().showToast(res.error || '移出玩家失败', 'error');
      });
    },

    sendChat: async (content) => {
      const socket = getSocket();
      return new Promise<boolean>((resolve) => {
        socket.emit('room:chat', { content }, (res: ApiAck<ChatMessage>) => {
          if (!res.ok) {
            get().showToast(res.error || '发送失败', 'error');
            resolve(false);
          } else {
            resolve(true);
          }
        });
      });
    },

    startGame: async () => {
      const socket = getSocket();
      socket.emit('room:start', {}, (res: ApiAck) => {
        if (!res.ok) {
          get().showToast(res.error || '无法开始对局', 'error');
        }
      });
    },

    returnToRoomLobby: async () => {
      const socket = getSocket();
      socket.emit('room:return_lobby', {}, (res: ApiAck) => {
        if (!res.ok) {
          get().showToast(res.error || '返回房间失败', 'error');
        }
      });
    },

    sendGameAction: async (action) => {
      const room = get().room;
      if (!room) return false;
      const socket = getSocket();
      const actionId = `act_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      return new Promise<boolean>((resolve) => {
        socket.emit(
          'game:action',
          {
            ...action,
            actionId,
            roomCode: room.code,
          },
          (res: ApiAck) => {
            if (!res.ok) {
              get().showToast(res.error || '出牌或操作无效', 'error');
              resolve(false);
            } else {
              resolve(true);
            }
          },
        );
      });
    },
  };
});
