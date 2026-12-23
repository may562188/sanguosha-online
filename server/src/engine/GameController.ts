import type { Server } from 'socket.io';
import type { GameActionPayload } from '../../../shared/src/types.js';
import { PersistenceStore } from '../db/store.js';
import { RoomManager } from '../rooms/RoomManager.js';
import type { GameControllerHook } from '../socket/registerSocketHandlers.js';
import { decideAIAction } from '../ai/SmartAI.js';
import { GameEngine, InternalGameState } from './GameEngine.js';

export class GameController implements GameControllerHook {
  private games = new Map<string, GameEngine>();
  private aiTimers = new Map<string, NodeJS.Timeout>();
  private aiDelayMs: number;

  constructor(
    private io: Server,
    private roomManager: RoomManager,
    private store: PersistenceStore,
    options?: { aiDelayMs?: number },
  ) {
    this.aiDelayMs = options?.aiDelayMs ?? 650;
  }

  async init(): Promise<void> {
    const snapshots = await this.store.loadGameSnapshots();
    for (const snap of snapshots) {
      const room = this.roomManager.getRoom(snap.roomCode);
      if (!room) continue;
      const state = snap.stateJson as InternalGameState;
      if (!state || !Array.isArray(state.players)) continue;
      const engine = GameEngine.restore(state);
      engine.syncOnlineStatus(this.roomManager.getRoomSeats(snap.roomCode));
      this.games.set(snap.roomCode, engine);
      if (engine.state.stage !== 'finished') {
        this.scheduleAIIfNeeded(snap.roomCode);
      }
    }
    console.log(`[GameController] Restored ${this.games.size} active/recent game snapshots.`);
  }

  hasActiveGame(roomCode: string): boolean {
    return this.games.has(roomCode);
  }

  getEngine(roomCode: string): GameEngine | undefined {
    return this.games.get(roomCode);
  }

  async startGame(roomCode: string): Promise<void> {
    const seats = this.roomManager.getRoomSeats(roomCode);
    const engine = GameEngine.createFromSeats(roomCode, seats);
    this.games.set(roomCode, engine);
    await this.roomManager.setRoomStatus(roomCode, 'playing');
    await this.persistSnapshot(roomCode, engine);
    this.broadcastGameState(roomCode);
    this.scheduleAIIfNeeded(roomCode);
  }

  async handleAction(playerId: string, payload: GameActionPayload): Promise<void> {
    const roomCode = payload.roomCode || this.roomManager.getPlayerRoomCode(playerId);
    if (!roomCode) throw new Error('未找到对应的对局房间');

    const engine = this.games.get(roomCode);
    if (!engine) throw new Error('该房间尚未开始对局');

    engine.handleAction(playerId, payload);
    await this.afterStateChanged(roomCode, engine);
  }

  sendStateToPlayer(roomCode: string, playerId: string): void {
    const engine = this.games.get(roomCode);
    if (!engine) return;
    engine.syncOnlineStatus(this.roomManager.getRoomSeats(roomCode));
    const view = engine.getClientView(playerId);
    for (const sid of this.roomManager.getSocketIdsForPlayer(playerId)) {
      this.io.to(sid).emit('game:state', view);
    }
  }

  async resetRoomGame(roomCode: string): Promise<void> {
    this.clearAITimer(roomCode);
    this.games.delete(roomCode);
    await this.store.deleteGameSnapshot(roomCode);
  }

  destroy(): void {
    for (const timer of this.aiTimers.values()) {
      clearTimeout(timer);
    }
    this.aiTimers.clear();
  }

  private async afterStateChanged(roomCode: string, engine: GameEngine): Promise<void> {
    if (engine.state.stage === 'finished') {
      this.clearAITimer(roomCode);
      await this.roomManager.setRoomStatus(roomCode, 'finished');
      const room = this.roomManager.getRoom(roomCode);
      if (room) {
        this.io.to(`room:${roomCode}`).emit('room:updated', room);
      }
      if (engine.state.winner) {
        await this.store.saveMatchHistory({
          gameId: engine.state.gameId,
          roomCode,
          winnerFaction: engine.state.winner.faction,
          summaryJson: {
            winner: engine.state.winner,
            round: engine.state.round,
            players: engine.state.players.map((p) => ({
              playerId: p.playerId,
              nickname: p.nickname,
              identity: p.identity,
              generalId: p.generalId,
              alive: p.alive,
            })),
          },
          finishedAt: Date.now(),
        });
      }
    }

    await this.persistSnapshot(roomCode, engine);
    this.broadcastGameState(roomCode);

    if (engine.state.stage !== 'finished') {
      this.scheduleAIIfNeeded(roomCode);
    }
  }

  /**
   * Sends individually filtered state views to each player so hidden hands & secret identities
   * are NEVER broadcast to unauthorized clients.
   */
  private broadcastGameState(roomCode: string): void {
    const engine = this.games.get(roomCode);
    if (!engine) return;
    engine.syncOnlineStatus(this.roomManager.getRoomSeats(roomCode));

    for (const player of engine.state.players) {
      if (player.isAI) continue;
      const view = engine.getClientView(player.playerId);
      for (const sid of this.roomManager.getSocketIdsForPlayer(player.playerId)) {
        this.io.to(sid).emit('game:state', view);
      }
    }
  }

  private scheduleAIIfNeeded(roomCode: string): void {
    this.clearAITimer(roomCode);
    const engine = this.games.get(roomCode);
    if (!engine || engine.state.stage === 'finished') return;

    const actingPlayerId = this.getExpectedActorId(engine);
    if (!actingPlayerId) return;
    const actor = engine.getPlayerOrNull(actingPlayerId);
    if (!actor || !actor.isAI) return;

    const timer = setTimeout(async () => {
      this.aiTimers.delete(roomCode);
      const currentEngine = this.games.get(roomCode);
      if (!currentEngine || currentEngine.state.stage === 'finished') return;
      try {
        const move = decideAIAction(currentEngine, actingPlayerId);
        if (!move) return;
        currentEngine.handleAction(actingPlayerId, {
          ...move,
          actionId: `ai_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          roomCode,
        });
        await this.afterStateChanged(roomCode, currentEngine);
      } catch (err) {
        console.error(`[AI] Error in room ${roomCode} for ${actingPlayerId}:`, err);
        // Safe fallback so AI can never deadlock a game
        try {
          if (currentEngine.state.pendingPrompt?.targetPlayerId === actingPlayerId) {
            if (currentEngine.state.pendingPrompt.type === 'discard_cards') {
              const p = currentEngine.getPlayer(actingPlayerId);
              const need = currentEngine.state.pendingPrompt.minCards ?? 1;
              currentEngine.handleAction(actingPlayerId, {
                actionId: `ai_fb_${Date.now()}`,
                roomCode,
                type: 'discard_cards',
                cardIds: p.hand.slice(0, need).map((c) => c.id),
                promptId: currentEngine.state.pendingPrompt.id,
              });
            } else {
              currentEngine.handleAction(actingPlayerId, {
                actionId: `ai_fb_${Date.now()}`,
                roomCode,
                type: 'pass_prompt',
                promptId: currentEngine.state.pendingPrompt.id,
              });
            }
          } else if (
            currentEngine.state.phase === 'play' &&
            currentEngine.state.players[currentEngine.state.currentTurnSeat].playerId === actingPlayerId
          ) {
            currentEngine.handleAction(actingPlayerId, {
              actionId: `ai_fb_${Date.now()}`,
              roomCode,
              type: 'end_play_phase',
            });
          }
          await this.afterStateChanged(roomCode, currentEngine);
        } catch (fbErr) {
          console.error('[AI] Fallback failed:', fbErr);
        }
      }
    }, this.aiDelayMs);

    this.aiTimers.set(roomCode, timer);
  }

  private getExpectedActorId(engine: GameEngine): string | null {
    if (engine.state.pendingPrompt) {
      return engine.state.pendingPrompt.targetPlayerId;
    }
    if (engine.state.stage === 'playing') {
      return engine.state.players[engine.state.currentTurnSeat]?.playerId ?? null;
    }
    return null;
  }

  private clearAITimer(roomCode: string): void {
    const existing = this.aiTimers.get(roomCode);
    if (existing) {
      clearTimeout(existing);
      this.aiTimers.delete(roomCode);
    }
  }

  private async persistSnapshot(roomCode: string, engine: GameEngine): Promise<void> {
    await this.store.saveGameSnapshot({
      roomCode,
      gameId: engine.state.gameId,
      stage: engine.state.stage,
      stateJson: engine.state,
      updatedAt: engine.state.updatedAt,
    });
  }
}
