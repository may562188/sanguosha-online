import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createSanguoshaServer } from '../dist/server/src/index.js';
import { GameEngine } from '../dist/server/src/engine/GameEngine.js';
import { decideAIAction } from '../dist/server/src/ai/SmartAI.js';

const require = createRequire(new URL('../package.json', import.meta.url));
const { io: ioClient } = require('socket.io-client');

function emitAck(socket, event, payload = {}) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout on ${event}`)), 6000);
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

function waitFor(conditionFn, timeoutMs = 8000, intervalMs = 25) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const timer = setInterval(() => {
      const val = conditionFn();
      if (val) {
        clearInterval(timer);
        resolve(val);
      } else if (Date.now() - start > timeoutMs) {
        clearInterval(timer);
        reject(new Error('Condition timed out'));
      }
    }, intervalMs);
  });
}

async function run() {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sgs-stage23-'));
  const port = 18802;
  const baseUrl = `http://127.0.0.1:${port}`;

  console.log('=== Stage 2 & 3: 5-Player Engine, Security, Slash/Dodge, & AI Test ===');
  const srv = await createSanguoshaServer({ port, dataDir: tmpDir, aiDelayMs: 15 });

  try {
    // ---------------------------------------------------------
    // PART A: 5 Independent Human Socket Clients Real-Time Match
    // ---------------------------------------------------------
    const clients = [];
    const creds = [];
    const views = new Array(5).fill(null);

    for (let i = 0; i < 5; i++) {
      const s = await connectClient(baseUrl);
      s.on('game:state', (view) => {
        views[i] = view;
      });
      const reg = await emitAck(s, 'player:register', {
        nickname: `真人玩家${i + 1}`,
        avatarId: 'shu-liu',
      });
      assert.equal(reg.ok, true);
      clients.push(s);
      creds.push(reg.data.credential);
    }

    const created = await emitAck(clients[0], 'room:create', { name: '五人实时对战测试' });
    assert.equal(created.ok, true);
    const roomCode = created.data.code;

    for (let i = 1; i < 5; i++) {
      const j = await emitAck(clients[i], 'room:join', { roomCode });
      assert.equal(j.ok, true);
      const r = await emitAck(clients[i], 'room:ready', { ready: true });
      assert.equal(r.ok, true);
    }

    const started = await emitAck(clients[0], 'room:start');
    assert.equal(started.ok, true, `room:start failed: ${started.error}`);

    await waitFor(() => views.every((v) => v && v.stage === 'general_select'));
    console.log('[PASS] 5 humans started match & entered general selection');

    // Verify exact 5-player identity distribution & secrecy
    const identities = views.map((v) => v.myIdentity).sort();
    assert.deepEqual(identities, ['lord', 'loyalist', 'rebel', 'rebel', 'renegade']);

    for (let i = 0; i < 5; i++) {
      const view = views[i];
      for (const p of view.players) {
        if (p.playerId === creds[i].playerId) {
          assert.ok(Array.isArray(p.hand), 'Player must see own hand array');
          assert.equal(p.identity, view.myIdentity);
        } else {
          assert.equal(p.hand, undefined, 'Hidden hand MUST NOT leak to other players!');
          if (p.identity !== 'lord') {
            assert.equal(p.identity, undefined, 'Living non-lord identity MUST stay secret!');
          }
        }
      }
    }
    console.log('[PASS] Identity distribution (1主1忠2反1内) & zero hidden-info leakage verified');

    // All 5 players pick generals in prompt order
    for (let pick = 0; pick < 5; pick++) {
      const promptView = await waitFor(() =>
        views.find((v) => v.pendingPrompt && v.pendingPrompt.targetPlayerId === v.myPlayerId),
      );
      const idx = creds.findIndex((c) => c.playerId === promptView.myPlayerId);
      const gid = promptView.generalOptions[0].id;
      const actRes = await emitAck(clients[idx], 'game:action', {
        actionId: `pick_${pick}`,
        roomCode,
        type: 'select_general',
        generalId: gid,
        promptId: promptView.pendingPrompt.id,
      });
      assert.equal(actRes.ok, true, `General pick failed: ${actRes.error}`);
    }

    await waitFor(() => views.every((v) => v.stage === 'playing'));
    const lordIdx = views.findIndex((v) => v.myIdentity === 'lord');
    const lordView = views[lordIdx];
    const lordSelf = lordView.players[lordView.mySeatIndex];
    assert.ok(lordSelf.hand.length >= 6, 'Lord starts with at least 4 initial + 2 draw cards');
    console.log('[PASS] General selection completed; Lord turn began with drawn cards');

    // Security: Non-turn player tries to end turn -> rejected!
    const nonLordIdx = (lordIdx + 1) % 5;
    const illegalTurn = await emitAck(clients[nonLordIdx], 'game:action', {
      actionId: 'illegal_out_of_turn',
      roomCode,
      type: 'end_play_phase',
    });
    assert.equal(illegalTurn.ok, false, 'Out-of-turn action must be rejected');

    // Security: Duplicate actionId rejected!
    const dupAct1 = await emitAck(clients[lordIdx], 'game:action', {
      actionId: 'dup_test_id',
      roomCode,
      type: 'end_play_phase',
    });
    assert.equal(dupAct1.ok, true);
    const dupAct2 = await emitAck(clients[lordIdx], 'game:action', {
      actionId: 'dup_test_id',
      roomCode,
      type: 'end_play_phase',
    });
    assert.equal(dupAct2.ok, false);
    assert.equal(dupAct2.code, 'DUPLICATE_ACTION');
    console.log('[PASS] Out-of-turn rejection & duplicate action deduplication verified');

    // Deterministic Slash -> Dodge interactive flow check via server engine injection
    const engine = srv.gameController.getEngine(roomCode);
    // Clear any discard prompt from lord's end_play_phase
    if (engine.state.pendingPrompt) {
      const p = engine.getPlayer(engine.state.pendingPrompt.targetPlayerId);
      const pIdx = creds.findIndex((c) => c.playerId === p.playerId);
      const need = engine.state.pendingPrompt.minCards || 1;
      await emitAck(clients[pIdx], 'game:action', {
        actionId: 'clear_discard',
        roomCode,
        type: 'discard_cards',
        cardIds: p.hand.slice(0, need).map((c) => c.id),
      });
    }
    await waitFor(() => views[0].pendingPrompt === null);

    // Find current turn player and adjacent seat (distance 1)
    const activeSeat = engine.state.currentTurnSeat;
    const attacker = engine.state.players[activeSeat];
    const defender = engine.state.players[(activeSeat + 1) % 5];
    const attIdx = creds.findIndex((c) => c.playerId === attacker.playerId);
    const defIdx = creds.findIndex((c) => c.playerId === defender.playerId);

    // Give attacker a clean Slash and defender a clean Dodge (and clear Renwang/Bagua)
    defender.equips.armor = null;
    defender.equips.plusHorse = null;
    const testSlash = {
      id: 'test_slash_01',
      key: 'slash',
      name: '杀',
      suit: 'heart',
      rank: 10,
      category: 'basic',
      description: '杀',
    };
    const testDodge = {
      id: 'test_dodge_01',
      key: 'dodge',
      name: '闪',
      suit: 'diamond',
      rank: 2,
      category: 'basic',
      description: '闪',
    };
    attacker.hand.push(testSlash);
    defender.hand.push(testDodge);
    const hpBefore = defender.hp;

    const slashRes = await emitAck(clients[attIdx], 'game:action', {
      actionId: 'test_slash_act',
      roomCode,
      type: 'play_card',
      cardIds: [testSlash.id],
      targetIds: [defender.playerId],
    });
    assert.equal(slashRes.ok, true, `Slash failed: ${slashRes.error}`);

    await waitFor(() => views[defIdx]?.pendingPrompt?.type === 'respond_dodge');
    const dodgeRes = await emitAck(clients[defIdx], 'game:action', {
      actionId: 'test_dodge_act',
      roomCode,
      type: 'respond_prompt',
      cardIds: [testDodge.id],
      promptId: views[defIdx].pendingPrompt.id,
    });
    assert.equal(dodgeRes.ok, true, `Dodge failed: ${dodgeRes.error}`);
    await waitFor(() => views[defIdx]?.pendingPrompt === null);
    assert.equal(defender.hp, hpBefore, 'Defender HP should be unchanged after playing Dodge');
    console.log('[PASS] Real-time Slash -> Dodge response window verified across clients');

    // Mid-match disconnect & reconnect recovery
    clients[defIdx].disconnect();
    const reconnDef = await connectClient(baseUrl);
    let recoveredGame = null;
    reconnDef.on('game:state', (v) => {
      recoveredGame = v;
    });
    const recReg = await emitAck(reconnDef, 'player:register', creds[defIdx]);
    assert.equal(recReg.ok, true);
    await waitFor(() => recoveredGame !== null);
    assert.equal(recoveredGame.roomCode, roomCode);
    assert.ok(Array.isArray(recoveredGame.players[recoveredGame.mySeatIndex].hand));
    clients[defIdx] = reconnDef;
    console.log('[PASS] Mid-match disconnect & reconnect restored full filtered game state');

    for (const c of clients) c.disconnect();

    // ---------------------------------------------------------
    // PART B: 1 Human + 4 Smart AI Live Room + Full AI-to-Finish Simulation
    // ---------------------------------------------------------
    const soloClient = await connectClient(baseUrl);
    let soloView = null;
    soloClient.on('game:state', (v) => {
      soloView = v;
    });
    await emitAck(soloClient, 'player:register', { nickname: '单人带AI测试', avatarId: 'wu-zhou' });
    const aiRoom = await emitAck(soloClient, 'room:create', { name: '人机混战房' });
    await emitAck(soloClient, 'room:add_ai', { fillAll: true });
    const aiStart = await emitAck(soloClient, 'room:start');
    assert.equal(aiStart.ok, true);

    // Wait until solo human is asked to pick general (AI lord picks automatically if AI is lord!)
    await waitFor(
      () =>
        soloView &&
        (soloView.stage === 'playing' ||
          soloView.pendingPrompt?.targetPlayerId === soloView.myPlayerId),
    );
    if (soloView.stage === 'general_select') {
      await emitAck(soloClient, 'game:action', {
        actionId: 'solo_pick',
        roomCode: aiRoom.data.code,
        type: 'select_general',
        generalId: soloView.generalOptions[0].id,
      });
    }
    await waitFor(() => soloView && soloView.stage === 'playing');
    soloClient.disconnect();
    console.log('[PASS] 1 Human + 4 AI room auto-selected generals & entered active gameplay');

    // Run 3 complete 5-AI end-to-end games to verify victory conditions & zero deadlocks!
    const victoryCounts = { lord_loyalist: 0, rebel: 0, renegade: 0 };
    for (let match = 0; match < 3; match++) {
      const seats = Array.from({ length: 5 }, (_, idx) => ({
        seatIndex: idx,
        playerId: `sim_ai_${idx}`,
        nickname: `AI_${idx + 1}`,
        avatarId: 'wei-cao',
        isHost: idx === 0,
        isAI: true,
        isReady: true,
        isOnline: true,
        joinedAt: Date.now(),
        lastSeenAt: Date.now(),
      }));
      const simEngine = GameEngine.createFromSeats(`SIM${match}`, seats);
      let steps = 0;
      while (simEngine.state.stage !== 'finished' && steps < 2500) {
        const actorId = simEngine.state.pendingPrompt
          ? simEngine.state.pendingPrompt.targetPlayerId
          : simEngine.state.players[simEngine.state.currentTurnSeat].playerId;
        const move = decideAIAction(simEngine, actorId);
        assert.ok(move, `AI returned null move at step ${steps}`);
        simEngine.handleAction(actorId, {
          ...move,
          actionId: `sim_${match}_${steps}`,
          roomCode: `SIM${match}`,
        });
        steps++;
      }
      assert.equal(
        simEngine.state.stage,
        'finished',
        `Simulated match ${match + 1} did not finish within 2500 actions`,
      );
      assert.ok(simEngine.state.winner, 'Finished game must have winner');
      victoryCounts[simEngine.state.winner.faction] += 1;
      console.log(
        `  [SIM ${match + 1}] Finished in ${steps} actions (${simEngine.state.round} rounds) -> ${simEngine.state.winner.title}`,
      );
    }
    console.log('[PASS] 3 full 5-player SmartAI games completed cleanly:', victoryCounts);

    console.log('\nALL STAGE 2 & 3 TESTS PASSED!');
  } finally {
    await srv.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error('STAGE 2 & 3 TEST FAILED:', err);
  process.exit(1);
});
