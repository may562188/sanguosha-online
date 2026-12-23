import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createSanguoshaServer } from '../dist/server/src/index.js';

const require = createRequire(new URL('../package.json', import.meta.url));
const { io: ioClient } = require('socket.io-client');

function emitAck(socket, event, payload = {}) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout on ${event}`)), 5000);
    socket.emit(event, payload, (res) => {
      clearTimeout(timer);
      resolve(res);
    });
  });
}

async function connectClient(url) {
  const socket = ioClient(url, {
    transports: ['websocket'],
    forceNew: true,
    reconnection: false,
  });
  await new Promise((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
  });
  return socket;
}

async function run() {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sgs-stage1-'));
  const port = 18801;
  const baseUrl = `http://127.0.0.1:${port}`;

  console.log('=== Stage 1: 5-Player Room & Realtime Sync Test ===');
  let srv = await createSanguoshaServer({ port, dataDir: tmpDir });

  try {
    // Health endpoint check
    const healthRes = await fetch(`${baseUrl}/api/health`);
    const health = await healthRes.json();
    assert.equal(health.ok, true, 'Health endpoint should be ok');

    // Connect 5 independent Socket.IO clients
    const clients = [];
    const creds = [];
    for (let i = 0; i < 5; i++) {
      const s = await connectClient(baseUrl);
      const reg = await emitAck(s, 'player:register', {
        nickname: `武将测试${i + 1}`,
        avatarId: 'shu-guan',
      });
      assert.equal(reg.ok, true, `Player ${i + 1} register failed`);
      assert.ok(reg.data.credential.playerId);
      assert.ok(reg.data.credential.sessionToken);
      clients.push(s);
      creds.push(reg.data.credential);
    }
    console.log('[PASS] 5 independent clients registered with cryptographic tokens');

    // Anti-spoofing check: try to impersonate player 0 with wrong sessionToken
    const attacker = await connectClient(baseUrl);
    const spoofRes = await emitAck(attacker, 'player:register', {
      playerId: creds[0].playerId,
      sessionToken: 'forged-token-123456',
      nickname: '伪造者',
      avatarId: 'wei-cao',
    });
    assert.equal(spoofRes.ok, false);
    assert.equal(spoofRes.code, 'INVALID_SESSION');
    attacker.disconnect();
    console.log('[PASS] Identity spoofing rejected with INVALID_SESSION');

    // Host creates password-protected private room
    const createRes = await emitAck(clients[0], 'room:create', {
      name: '桃园结义测试房',
      password: '888',
      isPrivate: true,
    });
    assert.equal(createRes.ok, true);
    const roomCode = createRes.data.code;
    assert.match(roomCode, /^[0-9]{6}$/);
    assert.equal(createRes.data.hasPassword, true);
    assert.equal(createRes.data.playerCount, 1);

    // Public list should NOT leak private room
    const pubListRes = await emitAck(clients[1], 'lobby:list');
    assert.equal(pubListRes.data.some((r) => r.code === roomCode), false);
    console.log(`[PASS] Private room #${roomCode} created & hidden from public list`);

    // Wrong password rejected
    const badPwd = await emitAck(clients[1], 'room:join', {
      roomCode,
      password: 'wrong',
    });
    assert.equal(badPwd.ok, false);
    assert.equal(badPwd.code, 'WRONG_PASSWORD');
    console.log('[PASS] Wrong room password rejected');

    // Remaining 4 players join with correct password
    for (let i = 1; i < 5; i++) {
      const joinRes = await emitAck(clients[i], 'room:join', {
        roomCode,
        password: '888',
      });
      assert.equal(joinRes.ok, true, `Player ${i + 1} join failed`);
      assert.equal(joinRes.data.room.playerCount, i + 1);
    }
    console.log('[PASS] All 5 players joined the same room (5/5)');

    // Duplicate seat prevention check
    const dupJoin = await emitAck(clients[2], 'room:join', {
      roomCode,
      password: '888',
    });
    assert.equal(dupJoin.ok, true);
    assert.equal(dupJoin.data.reconnected, true);
    assert.equal(dupJoin.data.room.playerCount, 5);
    console.log('[PASS] Duplicate join prevented (seat count stayed 5/5)');

    // Non-host players toggle ready
    for (let i = 1; i < 5; i++) {
      const rdy = await emitAck(clients[i], 'room:ready', { ready: true });
      assert.equal(rdy.ok, true);
      const seat = rdy.data.seats.find((s) => s?.playerId === creds[i].playerId);
      assert.equal(seat.isReady, true);
    }
    console.log('[PASS] All non-host players marked ready');

    // Chat broadcast check
    const chatPromise = new Promise((resolve) => {
      clients[4].once('room:chat', resolve);
    });
    const chatAck = await emitAck(clients[0], 'room:chat', { content: '各位准备好开战了吗？' });
    assert.equal(chatAck.ok, true);
    const receivedChat = await chatPromise;
    assert.equal(receivedChat.content, '各位准备好开战了吗？');
    console.log('[PASS] Real-time chat broadcast verified');

    // Disconnect & reconnect recovery check
    const offlineNotice = new Promise((resolve) => {
      clients[0].once('room:updated', resolve);
    });
    clients[3].disconnect();
    const afterDisconnect = await offlineNotice;
    const seat3Off = afterDisconnect.seats.find((s) => s?.playerId === creds[3].playerId);
    assert.equal(seat3Off.isOnline, false);

    const reconnected3 = await connectClient(baseUrl);
    const reconnAck = await emitAck(reconnected3, 'player:register', {
      playerId: creds[3].playerId,
      sessionToken: creds[3].sessionToken,
      nickname: creds[3].nickname,
      avatarId: creds[3].avatarId,
    });
    assert.equal(reconnAck.ok, true);
    assert.equal(reconnAck.data.room.code, roomCode);
    const seat3On = reconnAck.data.room.seats.find((s) => s?.playerId === creds[3].playerId);
    assert.equal(seat3On.isOnline, true);
    clients[3] = reconnected3;
    console.log('[PASS] Disconnect & reconnect seat recovery verified');

    // Kick + AI fill check
    const kickRes = await emitAck(clients[0], 'room:kick', { targetPlayerId: creds[4].playerId });
    assert.equal(kickRes.ok, true);
    assert.equal(kickRes.data.playerCount, 4);

    const aiRes = await emitAck(clients[0], 'room:add_ai', { fillAll: true });
    assert.equal(aiRes.ok, true);
    assert.equal(aiRes.data.playerCount, 5);
    assert.equal(aiRes.data.aiCount, 1);
    console.log('[PASS] Host kick & AI backfill verified');

    // Disconnect all clients & restart server to test persistence recovery
    for (const c of clients) c.disconnect();
    await srv.close();

    srv = await createSanguoshaServer({ port, dataDir: tmpDir });
    const previewRes = await fetch(`${baseUrl}/api/rooms/${roomCode}`);
    const preview = await previewRes.json();
    assert.equal(preview.ok, true);
    assert.equal(preview.room.code, roomCode);
    assert.equal(preview.room.playerCount, 5);

    // Host reconnects after server restart
    const hostAfterRestart = await connectClient(baseUrl);
    const hostReg = await emitAck(hostAfterRestart, 'player:register', {
      playerId: creds[0].playerId,
      sessionToken: creds[0].sessionToken,
      nickname: creds[0].nickname,
      avatarId: creds[0].avatarId,
    });
    assert.equal(hostReg.ok, true);
    assert.equal(hostReg.data.room.code, roomCode);
    hostAfterRestart.disconnect();
    console.log('[PASS] Server restart persistence & session recovery verified');

    console.log('\nALL STAGE 1 TESTS PASSED!');
  } finally {
    await srv.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error('STAGE 1 TEST FAILED:', err);
  process.exit(1);
});
