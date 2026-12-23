import type { Server, Socket } from 'socket.io';
import type {
  ApiAck,
  CreateRoomPayload,
  GameActionPayload,
  JoinRoomPayload,
  RegisterPayload,
} from '../../../shared/src/types.js';
import { config } from '../config.js';
import { RoomManager } from '../rooms/RoomManager.js';

export interface GameControllerHook {
  startGame(roomCode: string): Promise<void>;
  handleAction(playerId: string, payload: GameActionPayload): Promise<void>;
  sendStateToPlayer(roomCode: string, playerId: string): void;
  hasActiveGame(roomCode: string): boolean;
  resetRoomGame(roomCode: string): Promise<void>;
}

export function registerSocketHandlers(
  io: Server,
  roomManager: RoomManager,
  gameController?: GameControllerHook,
): void {
  const rateBuckets = new Map<string, { count: number; windowStart: number }>();

  function checkRateLimit(socketId: string): boolean {
    const now = Date.now();
    const bucket = rateBuckets.get(socketId);
    if (!bucket || now - bucket.windowStart >= 1000) {
      rateBuckets.set(socketId, { count: 1, windowStart: now });
      return true;
    }
    bucket.count += 1;
    return bucket.count <= config.actionRateLimitPerSec;
  }

  function safeAck<T>(ack: unknown, res: ApiAck<T>): void {
    if (typeof ack === 'function') {
      ack(res);
    }
  }

  function errAck(err: unknown): ApiAck<never> {
    if (err && typeof err === 'object') {
      const e = err as { message?: string; code?: string };
      return {
        ok: false,
        error: e.message || '服务器处理请求失败',
        code: e.code || 'INTERNAL_ERROR',
      };
    }
    return { ok: false, error: '服务器处理请求失败', code: 'INTERNAL_ERROR' };
  }

  function broadcastLobbyList(): void {
    io.to('lobby').emit('lobby:rooms', roomManager.listPublicRooms());
  }

  function broadcastRoom(roomCode: string): void {
    const room = roomManager.getRoom(roomCode);
    if (room) {
      io.to(`room:${roomCode}`).emit('room:updated', room);
    }
    broadcastLobbyList();
  }

  io.on('connection', (socket: Socket) => {
    socket.join('lobby');

    socket.on('lobby:list', (_payload, ack) => {
      safeAck(ack, { ok: true, data: roomManager.listPublicRooms() });
    });

    socket.on('player:register', async (payload: RegisterPayload, ack) => {
      if (!checkRateLimit(socket.id)) {
        return safeAck(ack, { ok: false, error: '操作过于频繁，请稍候', code: 'RATE_LIMITED' });
      }
      try {
        const result = await roomManager.registerOrAuthenticate(socket.id, payload);
        if (result.currentRoomCode) {
          socket.join(`room:${result.currentRoomCode}`);
          broadcastRoom(result.currentRoomCode);
          if (gameController?.hasActiveGame(result.currentRoomCode)) {
            gameController.sendStateToPlayer(
              result.currentRoomCode,
              result.credential.playerId,
            );
          }
        }
        const currentRoom = result.currentRoomCode
          ? roomManager.getRoom(result.currentRoomCode)
          : null;
        safeAck(ack, {
          ok: true,
          data: {
            credential: result.credential,
            room: currentRoom,
          },
        });
      } catch (err) {
        safeAck(ack, errAck(err));
      }
    });

    socket.on('room:create', async (payload: CreateRoomPayload, ack) => {
      if (!checkRateLimit(socket.id)) {
        return safeAck(ack, { ok: false, error: '操作过于频繁', code: 'RATE_LIMITED' });
      }
      try {
        const playerId = roomManager.getPlayerIdBySocket(socket.id);
        if (!playerId) {
          return safeAck(ack, { ok: false, error: '请先进入大厅设置昵称', code: 'NOT_REGISTERED' });
        }
        const room = await roomManager.createRoom(playerId, payload || {});
        socket.join(`room:${room.code}`);
        broadcastRoom(room.code);
        safeAck(ack, { ok: true, data: room });
      } catch (err) {
        safeAck(ack, errAck(err));
      }
    });

    socket.on('room:join', async (payload: JoinRoomPayload, ack) => {
      if (!checkRateLimit(socket.id)) {
        return safeAck(ack, { ok: false, error: '操作过于频繁', code: 'RATE_LIMITED' });
      }
      try {
        const playerId = roomManager.getPlayerIdBySocket(socket.id);
        if (!playerId) {
          return safeAck(ack, { ok: false, error: '请先设置昵称', code: 'NOT_REGISTERED' });
        }
        const { room, reconnected } = await roomManager.joinRoom(playerId, payload);
        socket.join(`room:${room.code}`);
        broadcastRoom(room.code);
        if (gameController?.hasActiveGame(room.code)) {
          gameController.sendStateToPlayer(room.code, playerId);
        }
        safeAck(ack, { ok: true, data: { room, reconnected } });
      } catch (err) {
        safeAck(ack, errAck(err));
      }
    });

    socket.on('room:leave', async (_payload, ack) => {
      try {
        const playerId = roomManager.getPlayerIdBySocket(socket.id);
        if (!playerId) return safeAck(ack, { ok: true });
        const { roomCode, room, dissolved } = await roomManager.leaveRoom(playerId);
        if (roomCode) {
          socket.leave(`room:${roomCode}`);
          if (dissolved) {
            await gameController?.resetRoomGame(roomCode);
            io.to(`room:${roomCode}`).emit('room:dissolved', { roomCode });
          } else if (room) {
            io.to(`room:${roomCode}`).emit('room:updated', room);
          }
          broadcastLobbyList();
        }
        safeAck(ack, { ok: true, data: { roomCode, dissolved } });
      } catch (err) {
        safeAck(ack, errAck(err));
      }
    });

    socket.on('room:ready', async (payload: { ready?: boolean }, ack) => {
      if (!checkRateLimit(socket.id)) {
        return safeAck(ack, { ok: false, error: '操作过于频繁', code: 'RATE_LIMITED' });
      }
      try {
        const playerId = roomManager.getPlayerIdBySocket(socket.id);
        if (!playerId) {
          return safeAck(ack, { ok: false, error: '未登录', code: 'NOT_REGISTERED' });
        }
        const room = await roomManager.toggleReady(playerId, payload?.ready);
        broadcastRoom(room.code);
        safeAck(ack, { ok: true, data: room });
      } catch (err) {
        safeAck(ack, errAck(err));
      }
    });

    socket.on('room:add_ai', async (payload: { seatIndex?: number; fillAll?: boolean }, ack) => {
      if (!checkRateLimit(socket.id)) {
        return safeAck(ack, { ok: false, error: '操作过于频繁', code: 'RATE_LIMITED' });
      }
      try {
        const playerId = roomManager.getPlayerIdBySocket(socket.id);
        if (!playerId) {
          return safeAck(ack, { ok: false, error: '未登录', code: 'NOT_REGISTERED' });
        }
        const room = payload?.fillAll
          ? await roomManager.fillWithAI(playerId)
          : await roomManager.addAI(playerId, payload?.seatIndex);
        broadcastRoom(room.code);
        safeAck(ack, { ok: true, data: room });
      } catch (err) {
        safeAck(ack, errAck(err));
      }
    });

    socket.on('room:remove_ai', async (payload: { targetPlayerId: string }, ack) => {
      try {
        const playerId = roomManager.getPlayerIdBySocket(socket.id);
        if (!playerId) {
          return safeAck(ack, { ok: false, error: '未登录', code: 'NOT_REGISTERED' });
        }
        const room = await roomManager.removeAI(playerId, payload.targetPlayerId);
        broadcastRoom(room.code);
        safeAck(ack, { ok: true, data: room });
      } catch (err) {
        safeAck(ack, errAck(err));
      }
    });

    socket.on('room:kick', async (payload: { targetPlayerId: string }, ack) => {
      try {
        const playerId = roomManager.getPlayerIdBySocket(socket.id);
        if (!playerId) {
          return safeAck(ack, { ok: false, error: '未登录', code: 'NOT_REGISTERED' });
        }
        const { room, kickedPlayerId } = await roomManager.kickPlayer(
          playerId,
          payload.targetPlayerId,
        );
        for (const sid of roomManager.getSocketIdsForPlayer(kickedPlayerId)) {
          const targetSocket = io.sockets.sockets.get(sid);
          if (targetSocket) {
            targetSocket.leave(`room:${room.code}`);
            targetSocket.emit('room:kicked', {
              roomCode: room.code,
              reason: '你已被房主移出房间',
            });
          }
        }
        broadcastRoom(room.code);
        safeAck(ack, { ok: true, data: room });
      } catch (err) {
        safeAck(ack, errAck(err));
      }
    });

    socket.on('room:chat', async (payload: { content: string }, ack) => {
      if (!checkRateLimit(socket.id)) {
        return safeAck(ack, { ok: false, error: '发送消息过快', code: 'RATE_LIMITED' });
      }
      try {
        const playerId = roomManager.getPlayerIdBySocket(socket.id);
        if (!playerId) {
          return safeAck(ack, { ok: false, error: '未登录', code: 'NOT_REGISTERED' });
        }
        const { roomCode, message } = await roomManager.addChatMessage(
          playerId,
          payload?.content,
        );
        io.to(`room:${roomCode}`).emit('room:chat', message);
        safeAck(ack, { ok: true, data: message });
      } catch (err) {
        safeAck(ack, errAck(err));
      }
    });

    socket.on('room:start', async (_payload, ack) => {
      try {
        const playerId = roomManager.getPlayerIdBySocket(socket.id);
        if (!playerId) {
          return safeAck(ack, { ok: false, error: '未登录', code: 'NOT_REGISTERED' });
        }
        const validatedRoom = roomManager.validateStartGame(playerId);
        if (gameController) {
          await gameController.startGame(validatedRoom.code);
          broadcastRoom(validatedRoom.code);
          safeAck(ack, { ok: true });
        } else {
          safeAck(ack, {
            ok: false,
            error: '对局引擎尚未初始化',
            code: 'ENGINE_NOT_READY',
          });
        }
      } catch (err) {
        safeAck(ack, errAck(err));
      }
    });

    socket.on('room:return_lobby', async (_payload, ack) => {
      try {
        const playerId = roomManager.getPlayerIdBySocket(socket.id);
        if (!playerId) {
          return safeAck(ack, { ok: false, error: '未登录', code: 'NOT_REGISTERED' });
        }
        const code = roomManager.getPlayerRoomCode(playerId);
        if (!code) {
          return safeAck(ack, { ok: false, error: '未在房间内', code: 'NOT_IN_ROOM' });
        }
        const room = roomManager.getRoom(code);
        if (!room || room.hostId !== playerId) {
          return safeAck(ack, { ok: false, error: '仅房主可重置房间进入下一局', code: 'HOST_ONLY' });
        }
        await gameController?.resetRoomGame(code);
        await roomManager.setRoomStatus(code, 'waiting');
        io.to(`room:${code}`).emit('game:ended_to_lobby', { roomCode: code });
        broadcastRoom(code);
        safeAck(ack, { ok: true });
      } catch (err) {
        safeAck(ack, errAck(err));
      }
    });

    socket.on('game:action', async (payload: GameActionPayload, ack) => {
      if (!checkRateLimit(socket.id)) {
        return safeAck(ack, { ok: false, error: '操作过于频繁', code: 'RATE_LIMITED' });
      }
      try {
        const playerId = roomManager.getPlayerIdBySocket(socket.id);
        if (!playerId) {
          return safeAck(ack, { ok: false, error: '未登录', code: 'NOT_REGISTERED' });
        }
        if (!payload?.actionId || !roomManager.markActionProcessed(`${playerId}:${payload.actionId}`)) {
          return safeAck(ack, { ok: false, error: '重复操作已忽略', code: 'DUPLICATE_ACTION' });
        }
        if (!gameController) {
          return safeAck(ack, { ok: false, error: '引擎未就绪', code: 'ENGINE_NOT_READY' });
        }
        await gameController.handleAction(playerId, payload);
        safeAck(ack, { ok: true });
      } catch (err) {
        safeAck(ack, errAck(err));
      }
    });

    socket.on('disconnect', async () => {
      rateBuckets.delete(socket.id);
      const { roomCode, room } = await roomManager.handleSocketDisconnect(socket.id);
      if (roomCode && room) {
        io.to(`room:${roomCode}`).emit('room:updated', room);
      }
    });
  });
}
