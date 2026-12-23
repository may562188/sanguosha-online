import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const config = {
  port: Number(process.env.PORT || 8080),
  host: process.env.HOST || '0.0.0.0',
  nodeEnv: process.env.NODE_ENV || 'development',
  databaseUrl: process.env.DATABASE_URL || '',
  publicBaseUrl: process.env.PUBLIC_BASE_URL || '',
  corsOrigin: process.env.CORS_ORIGIN || '*',
  dataDir: process.env.DATA_DIR || path.resolve(__dirname, '../../../data'),
  clientDistDir:
    process.env.CLIENT_DIST_DIR ||
    path.resolve(__dirname, '../../../../client/dist'),
  roomIdleTtlMs: Number(process.env.ROOM_IDLE_TTL_MS || 1000 * 60 * 60 * 6), // 6 hours
  actionRateLimitPerSec: Number(process.env.ACTION_RATE_LIMIT_PER_SEC || 15),
};
