import crypto from 'node:crypto';
import {
  AVATAR_PRESETS,
  ChatMessage,
  CreateRoomPayload,
  JoinRoomPayload,
  MAX_PLAYERS,
  PlayerIdentityCredential,
  PublicRoomState,
  RegisterPayload,
  RoomSeat,
  RoomStatus,
  RoomSummary,
} from '../../../shared/src/types.js';
import { PersistenceStore, PersistedPlayer } from '../db/store.js';

interface InternalRoom {
  code: string;
  name: string;
  hostId: string;
  passwordHash: string | null;
  isPrivate: boolean;
  status: RoomStatus;
  maxPlayers: number;
  seats: (RoomSeat | null)[];
  createdAt: number;
  updatedAt: number;
  chatMessages: ChatMessage[];
}

const AI_PROFILES = [
  { nickname: '军师·戏志才', avatarId: 'wei-cao' },
  { nickname: '虎将·魏延', avatarId: 'shu-guan' },
  { nickname: '水师·凌统', avatarId: 'wu-zhou' },
  { nickname: '谋士·陈宫', avatarId: 'qun-lv' },
  { nickname: '奇谋·法正', avatarId: 'shu-zhuge' },
  { nickname: '儒将·鲁肃', avatarId: 'wu-sun' },
];

function sha256(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function hashPassword(roomCode: string, password: string): string {
  return sha256(`sgs-room:${roomCode}:${password}`);
}

function sanitizeNickname(raw: string): string {
  const cleaned = (raw || '').trim().replace(/\s+/g, ' ').slice(0, 16);
  return cleaned || `无名侠客${Math.floor(100 + Math.random() * 900)}`;
}

function sanitizeAvatar(raw: string): string {
  if (AVATAR_PRESETS.some((a) => a.id === raw)) return raw;
  return AVATAR_PRESETS[0].id;
}

export class RoomManager {
  private players = new Map<string, PersistedPlayer>();
  private rooms = new Map<string, InternalRoom>();
  private playerRoomMap = new Map<string, string>(); // playerId -> roomCode
  private playerSockets = new Map<string, Set<string>>(); // playerId -> Set<socketId>
  private socketPlayerMap = new Map<string, string>(); // socketId -> playerId
  private seenActions = new Map<string, number>(); // actionId -> timestamp

  constructor(private store: PersistenceStore) {}

  async init(): Promise<void> {
    const savedPlayers = await this.store.loadPlayers();
    for (const p of savedPlayers) {
      this.players.set(p.playerId, p);
    }

    const savedRooms = await this.store.loadRooms();
    for (const r of savedRooms) {
      const state = r.stateJson as Partial<InternalRoom> | null;
      if (!state || !Array.isArray(state.seats)) continue;
      const seats = state.seats.map((seat) =>
        seat
          ? {
              ...seat,
              isOnline: seat.isAI ? true : false,
            }
          : null,
      );
      const room: InternalRoom = {
        code: r.code,
        name: r.name,
        hostId: r.hostId,
        passwordHash: r.passwordHash,
        isPrivate: r.isPrivate,
        status: (r.status as RoomStatus) || 'waiting',
        maxPlayers: MAX_PLAYERS,
        seats: seats.length === MAX_PLAYERS ? seats : Array(MAX_PLAYERS).fill(null),
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
        chatMessages: Array.isArray(state.chatMessages) ? state.chatMessages.slice(-50) : [],
      };
      this.rooms.set(room.code, room);
      for (const seat of room.seats) {
        if (seat && !seat.isAI) {
          this.playerRoomMap.set(seat.playerId, room.code);
        }
      }
    }
    console.log(
      `[RoomManager] Restored ${this.players.size} players and ${this.rooms.size} rooms.`,
    );
  }

  /**
   * Deduplicate repeated client actions (prevents double-tap / retry duplicate execution).
   */
  markActionProcessed(actionId: string): boolean {
    const now = Date.now();
    if (this.seenActions.size > 5000) {
      for (const [id, ts] of this.seenActions.entries()) {
        if (now - ts > 60_000) this.seenActions.delete(id);
      }
    }
    if (this.seenActions.has(actionId)) {
      return false;
    }
    this.seenActions.set(actionId, now);
    return true;
  }

  async registerOrAuthenticate(
    socketId: string,
    payload: RegisterPayload,
  ): Promise<{ credential: PlayerIdentityCredential; currentRoomCode: string | null }> {
    const nickname = sanitizeNickname(payload.nickname);
    const avatarId = sanitizeAvatar(payload.avatarId);
    const now = Date.now();

    if (payload.playerId && payload.sessionToken) {
      const existing = this.players.get(payload.playerId);
      if (existing) {
        const providedHash = sha256(payload.sessionToken);
        if (!safeEqualHex(existing.sessionTokenHash, providedHash)) {
          throw Object.assign(new Error('身份校验失败，请刷新页面重新进入'), {
            code: 'INVALID_SESSION',
          });
        }
        existing.nickname = nickname;
        existing.avatarId = avatarId;
        existing.lastSeenAt = now;
        await this.store.savePlayer(existing);
        this.bindSocket(socketId, existing.playerId);
        await this.syncPlayerProfileInRoom(existing.playerId, nickname, avatarId, true);
        return {
          credential: {
            playerId: existing.playerId,
            sessionToken: payload.sessionToken,
            nickname: existing.nickname,
            avatarId: existing.avatarId,
          },
          currentRoomCode: this.playerRoomMap.get(existing.playerId) ?? null,
        };
      }
    }

    // Issue fresh cryptographic identity
    const playerId = `p_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const sessionToken = crypto.randomBytes(24).toString('hex');
    const record: PersistedPlayer = {
      playerId,
      sessionTokenHash: sha256(sessionToken),
      nickname,
      avatarId,
      createdAt: now,
      lastSeenAt: now,
    };
    this.players.set(playerId, record);
    await this.store.savePlayer(record);
    this.bindSocket(socketId, playerId);

    return {
      credential: {
        playerId,
        sessionToken,
        nickname,
        avatarId,
      },
      currentRoomCode: null,
    };
  }

  private bindSocket(socketId: string, playerId: string): void {
    const prevPlayerId = this.socketPlayerMap.get(socketId);
    if (prevPlayerId && prevPlayerId !== playerId) {
      this.playerSockets.get(prevPlayerId)?.delete(socketId);
    }
    this.socketPlayerMap.set(socketId, playerId);
    let set = this.playerSockets.get(playerId);
    if (!set) {
      set = new Set();
      this.playerSockets.set(playerId, set);
    }
    set.add(socketId);
  }

  getPlayerIdBySocket(socketId: string): string | null {
    return this.socketPlayerMap.get(socketId) ?? null;
  }

  getSocketIdsForPlayer(playerId: string): string[] {
    return Array.from(this.playerSockets.get(playerId) ?? []);
  }

  getPlayer(playerId: string): PersistedPlayer | null {
    return this.players.get(playerId) ?? null;
  }

  getPlayerRoomCode(playerId: string): string | null {
    return this.playerRoomMap.get(playerId) ?? null;
  }

  async handleSocketDisconnect(socketId: string): Promise<{ roomCode: string | null; room: PublicRoomState | null }> {
    const playerId = this.socketPlayerMap.get(socketId);
    this.socketPlayerMap.delete(socketId);
    if (!playerId) return { roomCode: null, room: null };

    const sockets = this.playerSockets.get(playerId);
    if (sockets) {
      sockets.delete(socketId);
      if (sockets.size > 0) {
        // Player still has another active tab/socket
        return { roomCode: null, room: null };
      }
      this.playerSockets.delete(playerId);
    }

    const roomCode = this.playerRoomMap.get(playerId) ?? null;
    if (!roomCode) return { roomCode: null, room: null };

    const room = this.rooms.get(roomCode);
    if (!room) return { roomCode: null, room: null };

    const seat = room.seats.find((s) => s?.playerId === playerId);
    if (seat) {
      seat.isOnline = false;
      seat.lastSeenAt = Date.now();
      room.updatedAt = Date.now();
      await this.persistRoom(room);
    }
    return { roomCode, room: this.toPublicRoom(room) };
  }

  private async syncPlayerProfileInRoom(
    playerId: string,
    nickname: string,
    avatarId: string,
    isOnline: boolean,
  ): Promise<void> {
    const roomCode = this.playerRoomMap.get(playerId);
    if (!roomCode) return;
    const room = this.rooms.get(roomCode);
    if (!room) {
      this.playerRoomMap.delete(playerId);
      return;
    }
    const seat = room.seats.find((s) => s?.playerId === playerId);
    if (seat) {
      seat.nickname = nickname;
      seat.avatarId = avatarId;
      seat.isOnline = isOnline;
      seat.lastSeenAt = Date.now();
      room.updatedAt = Date.now();
      await this.persistRoom(room);
    }
  }

  private generateUniqueRoomCode(): string {
    for (let i = 0; i < 100; i++) {
      const code = String(crypto.randomInt(100000, 1000000));
      if (!this.rooms.has(code)) return code;
    }
    throw new Error('无法生成房间号，请稍后重试');
  }

  async createRoom(playerId: string, payload: CreateRoomPayload): Promise<PublicRoomState> {
    const player = this.players.get(playerId);
    if (!player) {
      throw Object.assign(new Error('请先设置昵称进入大厅'), { code: 'NOT_REGISTERED' });
    }

    // Leave existing waiting room if any (cannot abandon an in-progress room by creating a new one unless leaving first)
    const existingCode = this.playerRoomMap.get(playerId);
    if (existingCode) {
      const existingRoom = this.rooms.get(existingCode);
      if (existingRoom && existingRoom.status === 'playing') {
        throw Object.assign(new Error(`你正在对局房间 ${existingCode} 中，请先返回原房间`), {
          code: 'ALREADY_IN_GAME',
        });
      }
      await this.leaveRoom(playerId);
    }

    const code = this.generateUniqueRoomCode();
    const now = Date.now();
    const roomName =
      (payload.name || '').trim().slice(0, 20) || `${player.nickname}的五人局`;
    const cleanPassword = (payload.password || '').trim().slice(0, 20);
    const passwordHash = cleanPassword ? hashPassword(code, cleanPassword) : null;

    const hostSeat: RoomSeat = {
      seatIndex: 0,
      playerId: player.playerId,
      nickname: player.nickname,
      avatarId: player.avatarId,
      isHost: true,
      isAI: false,
      isReady: true,
      isOnline: (this.playerSockets.get(playerId)?.size ?? 0) > 0,
      joinedAt: now,
      lastSeenAt: now,
    };

    const seats: (RoomSeat | null)[] = [hostSeat, null, null, null, null];
    const room: InternalRoom = {
      code,
      name: roomName,
      hostId: playerId,
      passwordHash,
      isPrivate: Boolean(payload.isPrivate || passwordHash),
      status: 'waiting',
      maxPlayers: MAX_PLAYERS,
      seats,
      createdAt: now,
      updatedAt: now,
      chatMessages: [
        this.makeSystemMessage(code, `${player.nickname} 创建了房间 ${code}`),
      ],
    };

    this.rooms.set(code, room);
    this.playerRoomMap.set(playerId, code);
    await this.persistRoom(room);
    return this.toPublicRoom(room);
  }

  async joinRoom(
    playerId: string,
    payload: JoinRoomPayload,
  ): Promise<{ room: PublicRoomState; reconnected: boolean }> {
    const player = this.players.get(playerId);
    if (!player) {
      throw Object.assign(new Error('请先设置昵称'), { code: 'NOT_REGISTERED' });
    }

    const code = (payload.roomCode || '').trim();
    const room = this.rooms.get(code);
    if (!room) {
      throw Object.assign(new Error('房间不存在或已解散'), { code: 'ROOM_NOT_FOUND' });
    }

    // Check if player is ALREADY in this room -> reconnect & never duplicate seat!
    const existingSeat = room.seats.find((s) => s?.playerId === playerId);
    if (existingSeat) {
      existingSeat.isOnline = true;
      existingSeat.nickname = player.nickname;
      existingSeat.avatarId = player.avatarId;
      existingSeat.lastSeenAt = Date.now();
      room.updatedAt = Date.now();
      this.playerRoomMap.set(playerId, code);
      await this.persistRoom(room);
      return { room: this.toPublicRoom(room), reconnected: true };
    }

    // Password check for new entrants
    if (room.passwordHash) {
      const provided = (payload.password || '').trim();
      if (!provided) {
        throw Object.assign(new Error('该私人房间需要输入密码'), {
          code: 'PASSWORD_REQUIRED',
        });
      }
      const attemptHash = hashPassword(code, provided);
      if (!safeEqualHex(room.passwordHash, attemptHash)) {
        throw Object.assign(new Error('房间密码错误'), { code: 'WRONG_PASSWORD' });
      }
    }

    if (room.status !== 'waiting') {
      throw Object.assign(new Error('该房间对局已开始，无法新加入'), {
        code: 'GAME_ALREADY_STARTED',
      });
    }

    // Leave any other waiting room first
    const prevCode = this.playerRoomMap.get(playerId);
    if (prevCode && prevCode !== code) {
      const prevRoom = this.rooms.get(prevCode);
      if (prevRoom && prevRoom.status === 'playing') {
        throw Object.assign(new Error(`你正在房间 ${prevCode} 对局中，无法加入其他房间`), {
          code: 'ALREADY_IN_GAME',
        });
      }
      await this.leaveRoom(playerId);
    }

    const emptySeatIndex = room.seats.findIndex((s) => s === null);
    if (emptySeatIndex === -1) {
      throw Object.assign(new Error('房间已满（5/5）'), { code: 'ROOM_FULL' });
    }

    const now = Date.now();
    room.seats[emptySeatIndex] = {
      seatIndex: emptySeatIndex,
      playerId: player.playerId,
      nickname: player.nickname,
      avatarId: player.avatarId,
      isHost: false,
      isAI: false,
      isReady: false,
      isOnline: true,
      joinedAt: now,
      lastSeenAt: now,
    };
    room.updatedAt = now;
    room.chatMessages = [
      ...room.chatMessages.slice(-49),
      this.makeSystemMessage(code, `${player.nickname} 加入了房间`),
    ];
    this.playerRoomMap.set(playerId, code);
    await this.persistRoom(room);

    return { room: this.toPublicRoom(room), reconnected: false };
  }

  async leaveRoom(
    playerId: string,
  ): Promise<{ roomCode: string | null; room: PublicRoomState | null; dissolved: boolean }> {
    const code = this.playerRoomMap.get(playerId);
    if (!code) return { roomCode: null, room: null, dissolved: false };

    const room = this.rooms.get(code);
    if (!room) {
      this.playerRoomMap.delete(playerId);
      return { roomCode: null, room: null, dissolved: false };
    }

    const seatIdx = room.seats.findIndex((s) => s?.playerId === playerId);
    if (seatIdx === -1) {
      this.playerRoomMap.delete(playerId);
      return { roomCode: null, room: null, dissolved: false };
    }

    const leavingSeat = room.seats[seatIdx]!;

    // During active playing, leaving marks player offline rather than deleting seat so game integrity is preserved
    if (room.status === 'playing') {
      leavingSeat.isOnline = false;
      leavingSeat.lastSeenAt = Date.now();
      room.updatedAt = Date.now();
      room.chatMessages = [
        ...room.chatMessages.slice(-49),
        this.makeSystemMessage(code, `${leavingSeat.nickname} 暂时离开了房间（可随时重连）`),
      ];
      await this.persistRoom(room);
      return { roomCode: code, room: this.toPublicRoom(room), dissolved: false };
    }

    // Waiting or finished: remove from seat
    room.seats[seatIdx] = null;
    this.playerRoomMap.delete(playerId);

    const remainingHumans = room.seats.filter(
      (s): s is RoomSeat => s !== null && !s.isAI,
    );

    if (remainingHumans.length === 0) {
      // Dissolve empty room
      this.rooms.delete(code);
      await this.store.deleteRoom(code);
      return { roomCode: code, room: null, dissolved: true };
    }

    // Transfer host if host left
    if (room.hostId === playerId) {
      const nextHost = remainingHumans[0];
      room.hostId = nextHost.playerId;
      nextHost.isHost = true;
      nextHost.isReady = true;
      room.chatMessages = [
        ...room.chatMessages.slice(-49),
        this.makeSystemMessage(
          code,
          `${leavingSeat.nickname} 离开房间，${nextHost.nickname} 成为新房主`,
        ),
      ];
    } else {
      room.chatMessages = [
        ...room.chatMessages.slice(-49),
        this.makeSystemMessage(code, `${leavingSeat.nickname} 离开了房间`),
      ];
    }

    room.updatedAt = Date.now();
    await this.persistRoom(room);
    return { roomCode: code, room: this.toPublicRoom(room), dissolved: false };
  }

  async toggleReady(playerId: string, ready?: boolean): Promise<PublicRoomState> {
    const room = this.requirePlayerRoom(playerId);
    if (room.status !== 'waiting') {
      throw Object.assign(new Error('游戏已开始，无法切换准备状态'), { code: 'INVALID_PHASE' });
    }
    const seat = room.seats.find((s) => s?.playerId === playerId);
    if (!seat) throw new Error('你不在房间座位中');
    if (seat.isHost) {
      seat.isReady = true;
    } else {
      seat.isReady = typeof ready === 'boolean' ? ready : !seat.isReady;
    }
    room.updatedAt = Date.now();
    await this.persistRoom(room);
    return this.toPublicRoom(room);
  }

  async addAI(hostId: string, seatIndex?: number): Promise<PublicRoomState> {
    const room = this.requireHostRoom(hostId);
    if (room.status !== 'waiting') {
      throw Object.assign(new Error('对局已开始，无法添加 AI'), { code: 'INVALID_PHASE' });
    }

    let targetSeat =
      typeof seatIndex === 'number' &&
      seatIndex >= 0 &&
      seatIndex < MAX_PLAYERS &&
      room.seats[seatIndex] === null
        ? seatIndex
        : room.seats.findIndex((s) => s === null);

    if (targetSeat === -1) {
      throw Object.assign(new Error('房间已满，无需再补位 AI'), { code: 'ROOM_FULL' });
    }

    const usedNames = new Set(room.seats.filter(Boolean).map((s) => s!.nickname));
    const profile =
      AI_PROFILES.find((p) => !usedNames.has(p.nickname)) ??
      AI_PROFILES[targetSeat % AI_PROFILES.length];

    const now = Date.now();
    const aiId = `ai_${room.code}_${targetSeat}_${crypto.randomBytes(3).toString('hex')}`;
    room.seats[targetSeat] = {
      seatIndex: targetSeat,
      playerId: aiId,
      nickname: profile.nickname,
      avatarId: profile.avatarId,
      isHost: false,
      isAI: true,
      aiDifficulty: 'smart',
      isReady: true,
      isOnline: true,
      joinedAt: now,
      lastSeenAt: now,
    };
    room.updatedAt = now;
    room.chatMessages = [
      ...room.chatMessages.slice(-49),
      this.makeSystemMessage(room.code, `房主添加了电脑玩家 ${profile.nickname}`),
    ];
    await this.persistRoom(room);
    return this.toPublicRoom(room);
  }

  async fillWithAI(hostId: string): Promise<PublicRoomState> {
    const room = this.requireHostRoom(hostId);
    if (room.status !== 'waiting') {
      throw Object.assign(new Error('对局已开始，无法补位 AI'), { code: 'INVALID_PHASE' });
    }
    for (let i = 0; i < MAX_PLAYERS; i++) {
      if (room.seats[i] === null) {
        await this.addAI(hostId, i);
      }
    }
    return this.toPublicRoom(room);
  }

  async removeAI(hostId: string, targetPlayerId: string): Promise<PublicRoomState> {
    const room = this.requireHostRoom(hostId);
    if (room.status !== 'waiting') {
      throw Object.assign(new Error('对局已开始，无法移除 AI'), { code: 'INVALID_PHASE' });
    }
    const idx = room.seats.findIndex(
      (s) => s?.playerId === targetPlayerId && s.isAI,
    );
    if (idx === -1) {
      throw Object.assign(new Error('未找到该 AI 座位'), { code: 'SEAT_NOT_FOUND' });
    }
    const removed = room.seats[idx]!;
    room.seats[idx] = null;
    room.updatedAt = Date.now();
    room.chatMessages = [
      ...room.chatMessages.slice(-49),
      this.makeSystemMessage(room.code, `房主移除了 ${removed.nickname}`),
    ];
    await this.persistRoom(room);
    return this.toPublicRoom(room);
  }

  async kickPlayer(
    hostId: string,
    targetPlayerId: string,
  ): Promise<{ room: PublicRoomState; kickedPlayerId: string }> {
    const room = this.requireHostRoom(hostId);
    if (room.status !== 'waiting') {
      throw Object.assign(new Error('对局已开始，无法踢出玩家'), { code: 'INVALID_PHASE' });
    }
    if (targetPlayerId === hostId) {
      throw Object.assign(new Error('不能踢出自己'), { code: 'CANNOT_KICK_SELF' });
    }
    const idx = room.seats.findIndex((s) => s?.playerId === targetPlayerId);
    if (idx === -1) {
      throw Object.assign(new Error('未找到该玩家'), { code: 'SEAT_NOT_FOUND' });
    }
    const target = room.seats[idx]!;
    room.seats[idx] = null;
    if (!target.isAI) {
      this.playerRoomMap.delete(targetPlayerId);
    }
    room.updatedAt = Date.now();
    room.chatMessages = [
      ...room.chatMessages.slice(-49),
      this.makeSystemMessage(room.code, `${target.nickname} 已被房主移出房间`),
    ];
    await this.persistRoom(room);
    return { room: this.toPublicRoom(room), kickedPlayerId: targetPlayerId };
  }

  async addChatMessage(playerId: string, rawContent: string): Promise<{ roomCode: string; message: ChatMessage }> {
    const room = this.requirePlayerRoom(playerId);
    const seat = room.seats.find((s) => s?.playerId === playerId);
    if (!seat) throw new Error('你不在房间中');
    const content = (rawContent || '').trim().slice(0, 120);
    if (!content) throw new Error('消息不能为空');

    const msg: ChatMessage = {
      id: `m_${crypto.randomUUID().slice(0, 10)}`,
      roomCode: room.code,
      playerId: seat.playerId,
      nickname: seat.nickname,
      avatarId: seat.avatarId,
      content,
      timestamp: Date.now(),
    };
    room.chatMessages = [...room.chatMessages.slice(-49), msg];
    room.updatedAt = Date.now();
    await this.persistRoom(room);
    return { roomCode: room.code, message: msg };
  }

  validateStartGame(hostId: string): InternalRoom {
    const room = this.requireHostRoom(hostId);
    if (room.status === 'playing') {
      throw Object.assign(new Error('对局已经开始'), { code: 'ALREADY_PLAYING' });
    }
    const filledSeats = room.seats.filter((s): s is RoomSeat => s !== null);
    if (filledSeats.length !== MAX_PLAYERS) {
      throw Object.assign(
        new Error(`五人身份场需要 5 名玩家（当前 ${filledSeats.length}/5），可点击“一键补 AI”`),
        { code: 'NOT_ENOUGH_PLAYERS' },
      );
    }
    const unready = filledSeats.find((s) => !s.isHost && !s.isAI && !s.isReady);
    if (unready) {
      throw Object.assign(new Error(`玩家「${unready.nickname}」尚未准备`), {
        code: 'PLAYERS_NOT_READY',
      });
    }
    return room;
  }

  async setRoomStatus(roomCode: string, status: RoomStatus): Promise<PublicRoomState | null> {
    const room = this.rooms.get(roomCode);
    if (!room) return null;
    room.status = status;
    if (status === 'waiting') {
      for (const s of room.seats) {
        if (s && !s.isHost && !s.isAI) s.isReady = false;
      }
    }
    room.updatedAt = Date.now();
    await this.persistRoom(room);
    return this.toPublicRoom(room);
  }

  getRoom(roomCode: string): PublicRoomState | null {
    const room = this.rooms.get(roomCode);
    return room ? this.toPublicRoom(room) : null;
  }

  getRoomSeats(roomCode: string): RoomSeat[] {
    const room = this.rooms.get(roomCode);
    if (!room) return [];
    return room.seats.filter((s): s is RoomSeat => s !== null);
  }

  listPublicRooms(): RoomSummary[] {
    const list: RoomSummary[] = [];
    for (const room of this.rooms.values()) {
      if (room.isPrivate) continue;
      const host = room.seats.find((s) => s?.playerId === room.hostId);
      const playerCount = room.seats.filter(Boolean).length;
      list.push({
        code: room.code,
        name: room.name,
        hostNickname: host?.nickname ?? '未知房主',
        hasPassword: Boolean(room.passwordHash),
        status: room.status,
        playerCount,
        maxPlayers: room.maxPlayers,
        createdAt: room.createdAt,
      });
    }
    return list.sort((a, b) => b.createdAt - a.createdAt).slice(0, 30);
  }

  getRoomPreview(code: string): RoomSummary | null {
    const room = this.rooms.get(code);
    if (!room) return null;
    const host = room.seats.find((s) => s?.playerId === room.hostId);
    return {
      code: room.code,
      name: room.name,
      hostNickname: host?.nickname ?? '未知房主',
      hasPassword: Boolean(room.passwordHash),
      status: room.status,
      playerCount: room.seats.filter(Boolean).length,
      maxPlayers: room.maxPlayers,
      createdAt: room.createdAt,
    };
  }

  private requirePlayerRoom(playerId: string): InternalRoom {
    const code = this.playerRoomMap.get(playerId);
    if (!code) {
      throw Object.assign(new Error('你当前不在任何房间中'), { code: 'NOT_IN_ROOM' });
    }
    const room = this.rooms.get(code);
    if (!room) {
      this.playerRoomMap.delete(playerId);
      throw Object.assign(new Error('房间已解散'), { code: 'ROOM_NOT_FOUND' });
    }
    return room;
  }

  private requireHostRoom(hostId: string): InternalRoom {
    const room = this.requirePlayerRoom(hostId);
    if (room.hostId !== hostId) {
      throw Object.assign(new Error('仅房主可执行此操作'), { code: 'HOST_ONLY' });
    }
    return room;
  }

  private makeSystemMessage(roomCode: string, content: string): ChatMessage {
    return {
      id: `sys_${crypto.randomUUID().slice(0, 10)}`,
      roomCode,
      playerId: 'system',
      nickname: '系统',
      avatarId: 'shu-zhuge',
      content,
      isSystem: true,
      timestamp: Date.now(),
    };
  }

  private toPublicRoom(room: InternalRoom): PublicRoomState {
    const filled = room.seats.filter((s): s is RoomSeat => s !== null);
    return {
      code: room.code,
      name: room.name,
      hostId: room.hostId,
      hasPassword: Boolean(room.passwordHash),
      isPrivate: room.isPrivate,
      status: room.status,
      maxPlayers: room.maxPlayers,
      seats: room.seats.map((s) => (s ? { ...s } : null)),
      playerCount: filled.length,
      humanCount: filled.filter((s) => !s.isAI).length,
      aiCount: filled.filter((s) => s.isAI).length,
      createdAt: room.createdAt,
      updatedAt: room.updatedAt,
      chatMessages: room.chatMessages.slice(-40),
    };
  }

  private async persistRoom(room: InternalRoom): Promise<void> {
    await this.store.saveRoom({
      code: room.code,
      name: room.name,
      hostId: room.hostId,
      passwordHash: room.passwordHash,
      isPrivate: room.isPrivate,
      status: room.status,
      stateJson: {
        seats: room.seats,
        chatMessages: room.chatMessages.slice(-50),
      },
      createdAt: room.createdAt,
      updatedAt: room.updatedAt,
    });
  }
}
