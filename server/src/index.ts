import cors from 'cors';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import helmet from 'helmet';
import { Server as SocketIOServer } from 'socket.io';
import { config } from './config.js';
import { PersistenceStore } from './db/store.js';
import { GameController } from './engine/GameController.js';
import { RoomManager } from './rooms/RoomManager.js';
import {
  GameControllerHook,
  registerSocketHandlers,
} from './socket/registerSocketHandlers.js';

export interface ServerInstance {
  app: express.Express;
  httpServer: http.Server;
  io: SocketIOServer;
  store: PersistenceStore;
  roomManager: RoomManager;
  gameController: GameController;
  close: () => Promise<void>;
}

export async function createSanguoshaServer(options?: {
  port?: number;
  dataDir?: string;
  aiDelayMs?: number;
  gameControllerFactory?: (
    io: SocketIOServer,
    roomManager: RoomManager,
    store: PersistenceStore,
  ) => Promise<GameControllerHook>;
}): Promise<ServerInstance> {
  const store = new PersistenceStore(options?.dataDir ?? config.dataDir);
  await store.init();

  const roomManager = new RoomManager(store);
  await roomManager.init();

  const app = express();
  app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: false,
      crossOriginOpenerPolicy: false,
    }),
  );
  app.use(cors({ origin: config.corsOrigin, credentials: true }));
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'sanguosha-online',
      storage: store.getMode(),
      uptimeSec: Math.round(process.uptime()),
      timestamp: Date.now(),
    });
  });

  app.get('/api/rooms', (_req, res) => {
    res.json({ ok: true, rooms: roomManager.listPublicRooms() });
  });

  app.get('/api/rooms/:code', (req, res) => {
    const code = String(req.params.code || '').trim();
    const summary = roomManager.getRoomPreview(code);
    if (!summary) {
      res.status(404).json({ ok: false, error: '房间不存在或已解散' });
      return;
    }
    res.json({ ok: true, room: summary });
  });

  // Serve built React SPA if present
  if (fs.existsSync(config.clientDistDir)) {
    app.use(
      express.static(config.clientDistDir, {
        maxAge: '7d',
        setHeaders(res, filePath) {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      }),
    );
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/socket.io/')) {
        next();
        return;
      }
      res.sendFile(path.join(config.clientDistDir, 'index.html'));
    });
  } else {
    app.get('/', (_req, res) => {
      res.json({
        ok: true,
        message: '三国杀 Online 服务端运行中（前端尚未构建）',
      });
    });
  }

  const httpServer = http.createServer(app);
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: config.corsOrigin,
      methods: ['GET', 'POST'],
      credentials: true,
    },
    pingInterval: 20_000,
    pingTimeout: 25_000,
    transports: ['websocket', 'polling'],
  });

  const defaultController = new GameController(io, roomManager, store, {
    aiDelayMs: options?.aiDelayMs,
  });
  await defaultController.init();

  const gameController = options?.gameControllerFactory
    ? await options.gameControllerFactory(io, roomManager, store)
    : defaultController;

  registerSocketHandlers(io, roomManager, gameController);

  const port = options?.port ?? config.port;
  await new Promise<void>((resolve) => {
    httpServer.listen(port, config.host, () => {
      console.log(
        `[Server] 三国杀 Online listening on http://${config.host}:${port} (storage=${store.getMode()})`,
      );
      resolve();
    });
  });

  const close = async () => {
    defaultController.destroy();
    await new Promise<void>((resolve) => io.close(() => resolve()));
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    await store.close();
  };

  return { app, httpServer, io, store, roomManager, gameController: defaultController, close };
}

// Direct CLI entrypoint
const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);

if (isDirectRun) {
  createSanguoshaServer().catch((err) => {
    console.error('[Server] Fatal startup error:', err);
    process.exit(1);
  });
}
