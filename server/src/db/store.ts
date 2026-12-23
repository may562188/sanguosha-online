import fs from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import { config } from '../config.js';

const { Pool } = pg;

export interface PersistedPlayer {
  playerId: string;
  sessionTokenHash: string;
  nickname: string;
  avatarId: string;
  createdAt: number;
  lastSeenAt: number;
}

export interface PersistedRoomRecord {
  code: string;
  name: string;
  hostId: string;
  passwordHash: string | null;
  isPrivate: boolean;
  status: string;
  stateJson: unknown;
  createdAt: number;
  updatedAt: number;
}

export interface PersistedGameSnapshot {
  roomCode: string;
  gameId: string;
  stage: string;
  stateJson: unknown;
  updatedAt: number;
}

export interface MatchHistoryRecord {
  gameId: string;
  roomCode: string;
  winnerFaction: string;
  summaryJson: unknown;
  finishedAt: number;
}

interface LocalStoreFile {
  players: Record<string, PersistedPlayer>;
  rooms: Record<string, PersistedRoomRecord>;
  games: Record<string, PersistedGameSnapshot>;
  matches: MatchHistoryRecord[];
}

export class PersistenceStore {
  private pool: pg.Pool | null = null;
  private mode: 'postgres' | 'file' = 'file';
  private localFilePath: string;
  private localData: LocalStoreFile = {
    players: {},
    rooms: {},
    games: {},
    matches: [],
  };
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(dataDir = config.dataDir) {
    this.localFilePath = path.join(dataDir, 'sanguosha-store.json');
  }

  getMode(): 'postgres' | 'file' {
    return this.mode;
  }

  async init(): Promise<void> {
    if (config.databaseUrl) {
      try {
        this.pool = new Pool({
          connectionString: config.databaseUrl,
          ssl:
            config.databaseUrl.includes('sslmode=disable') ||
            config.databaseUrl.includes('localhost') ||
            config.databaseUrl.includes('127.0.0.1')
              ? false
              : { rejectUnauthorized: false },
          max: 10,
          idleTimeoutMillis: 30_000,
        });
        await this.pool.query('SELECT 1');
        const schemaPath = path.resolve(
          path.dirname(new URL(import.meta.url).pathname),
          'schema.sql',
        );
        const schemaSql = await fs.readFile(schemaPath, 'utf8');
        await this.pool.query(schemaSql);
        this.mode = 'postgres';
        console.log('[DB] Connected to PostgreSQL and initialized schema.');
        return;
      } catch (err) {
        console.warn(
          '[DB] PostgreSQL connection failed, falling back to local persistent storage:',
          err instanceof Error ? err.message : String(err),
        );
        if (this.pool) {
          await this.pool.end().catch(() => {});
          this.pool = null;
        }
      }
    }

    this.mode = 'file';
    await fs.mkdir(path.dirname(this.localFilePath), { recursive: true });
    try {
      const raw = await fs.readFile(this.localFilePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<LocalStoreFile>;
      this.localData = {
        players: parsed.players ?? {},
        rooms: parsed.rooms ?? {},
        games: parsed.games ?? {},
        matches: parsed.matches ?? [],
      };
      console.log(
        `[DB] Loaded local persistent store (${Object.keys(this.localData.rooms).length} rooms, ${Object.keys(this.localData.players).length} players).`,
      );
    } catch {
      await this.flushLocalFile();
      console.log('[DB] Initialized fresh local persistent store.');
    }
  }

  private flushLocalFile(): Promise<void> {
    const tmpPath = `${this.localFilePath}.tmp`;
    const payload = JSON.stringify(this.localData, null, 2);
    this.writeQueue = this.writeQueue
      .then(async () => {
        await fs.mkdir(path.dirname(this.localFilePath), { recursive: true });
        await fs.writeFile(tmpPath, payload, 'utf8');
        await fs.rename(tmpPath, this.localFilePath);
      })
      .catch((err) => {
        console.error('[DB] Failed to flush local store:', err);
      });
    return this.writeQueue;
  }

  async close(): Promise<void> {
    await this.writeQueue;
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
    }
  }

  async savePlayer(player: PersistedPlayer): Promise<void> {
    if (this.pool) {
      await this.pool.query(
        `INSERT INTO players (player_id, session_token_hash, nickname, avatar_id, created_at, last_seen_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (player_id) DO UPDATE SET
           nickname = EXCLUDED.nickname,
           avatar_id = EXCLUDED.avatar_id,
           last_seen_at = EXCLUDED.last_seen_at`,
        [
          player.playerId,
          player.sessionTokenHash,
          player.nickname,
          player.avatarId,
          player.createdAt,
          player.lastSeenAt,
        ],
      );
      return;
    }
    this.localData.players[player.playerId] = player;
    await this.flushLocalFile();
  }

  async loadPlayers(): Promise<PersistedPlayer[]> {
    if (this.pool) {
      const res = await this.pool.query(
        `SELECT player_id, session_token_hash, nickname, avatar_id, created_at, last_seen_at FROM players`,
      );
      return res.rows.map((r) => ({
        playerId: r.player_id,
        sessionTokenHash: r.session_token_hash,
        nickname: r.nickname,
        avatarId: r.avatar_id,
        createdAt: Number(r.created_at),
        lastSeenAt: Number(r.last_seen_at),
      }));
    }
    return Object.values(this.localData.players);
  }

  async saveRoom(room: PersistedRoomRecord): Promise<void> {
    if (this.pool) {
      await this.pool.query(
        `INSERT INTO rooms (code, name, host_id, password_hash, is_private, status, state_json, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9)
         ON CONFLICT (code) DO UPDATE SET
           name = EXCLUDED.name,
           host_id = EXCLUDED.host_id,
           password_hash = EXCLUDED.password_hash,
           is_private = EXCLUDED.is_private,
           status = EXCLUDED.status,
           state_json = EXCLUDED.state_json,
           updated_at = EXCLUDED.updated_at`,
        [
          room.code,
          room.name,
          room.hostId,
          room.passwordHash,
          room.isPrivate,
          room.status,
          JSON.stringify(room.stateJson),
          room.createdAt,
          room.updatedAt,
        ],
      );
      return;
    }
    this.localData.rooms[room.code] = room;
    await this.flushLocalFile();
  }

  async deleteRoom(code: string): Promise<void> {
    if (this.pool) {
      await this.pool.query(`DELETE FROM rooms WHERE code = $1`, [code]);
      return;
    }
    delete this.localData.rooms[code];
    delete this.localData.games[code];
    await this.flushLocalFile();
  }

  async loadRooms(): Promise<PersistedRoomRecord[]> {
    if (this.pool) {
      const res = await this.pool.query(
        `SELECT code, name, host_id, password_hash, is_private, status, state_json, created_at, updated_at
         FROM rooms ORDER BY updated_at DESC`,
      );
      return res.rows.map((r) => ({
        code: r.code,
        name: r.name,
        hostId: r.host_id,
        passwordHash: r.password_hash,
        isPrivate: Boolean(r.is_private),
        status: r.status,
        stateJson: r.state_json,
        createdAt: Number(r.created_at),
        updatedAt: Number(r.updated_at),
      }));
    }
    return Object.values(this.localData.rooms);
  }

  async saveGameSnapshot(snapshot: PersistedGameSnapshot): Promise<void> {
    if (this.pool) {
      await this.pool.query(
        `INSERT INTO game_snapshots (room_code, game_id, stage, state_json, updated_at)
         VALUES ($1, $2, $3, $4::jsonb, $5)
         ON CONFLICT (room_code) DO UPDATE SET
           game_id = EXCLUDED.game_id,
           stage = EXCLUDED.stage,
           state_json = EXCLUDED.state_json,
           updated_at = EXCLUDED.updated_at`,
        [
          snapshot.roomCode,
          snapshot.gameId,
          snapshot.stage,
          JSON.stringify(snapshot.stateJson),
          snapshot.updatedAt,
        ],
      );
      return;
    }
    this.localData.games[snapshot.roomCode] = snapshot;
    await this.flushLocalFile();
  }

  async deleteGameSnapshot(roomCode: string): Promise<void> {
    if (this.pool) {
      await this.pool.query(`DELETE FROM game_snapshots WHERE room_code = $1`, [
        roomCode,
      ]);
      return;
    }
    delete this.localData.games[roomCode];
    await this.flushLocalFile();
  }

  async loadGameSnapshots(): Promise<PersistedGameSnapshot[]> {
    if (this.pool) {
      const res = await this.pool.query(
        `SELECT room_code, game_id, stage, state_json, updated_at FROM game_snapshots`,
      );
      return res.rows.map((r) => ({
        roomCode: r.room_code,
        gameId: r.game_id,
        stage: r.stage,
        stateJson: r.state_json,
        updatedAt: Number(r.updated_at),
      }));
    }
    return Object.values(this.localData.games);
  }

  async saveMatchHistory(record: MatchHistoryRecord): Promise<void> {
    if (this.pool) {
      await this.pool.query(
        `INSERT INTO match_history (game_id, room_code, winner_faction, summary_json, finished_at)
         VALUES ($1, $2, $3, $4::jsonb, $5)`,
        [
          record.gameId,
          record.roomCode,
          record.winnerFaction,
          JSON.stringify(record.summaryJson),
          record.finishedAt,
        ],
      );
      return;
    }
    this.localData.matches.unshift(record);
    if (this.localData.matches.length > 100) {
      this.localData.matches.length = 100;
    }
    await this.flushLocalFile();
  }
}
