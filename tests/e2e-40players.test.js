'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { io: ioClient } = require('socket.io-client');
const { server, roomManager } = require('../server/index');
const { checkPrizePattern } = require('../server/housie');

function startTestServer() {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve(`http://127.0.0.1:${addr.port}`);
    });
  });
}

function connectClient(baseUrl) {
  return new Promise((resolve, reject) => {
    const socket = ioClient(baseUrl, { transports: ['websocket'], forceNew: true });
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
}

function emitAck(socket, event, payload) {
  return new Promise((resolve) => {
    if (payload === undefined) {
      socket.emit(event, resolve);
    } else {
      socket.emit(event, payload, resolve);
    }
  });
}

test('End-to-end 40-player Housie + QR + Shoutout + Trivia 50/50 test', async (t) => {
  const baseUrl = await startTestServer();
  const sockets = [];

  t.after(async () => {
    for (const s of sockets) s.disconnect();
    await new Promise((resolve) => server.close(resolve));
  });

  // 1. Verify /api/meta & /api/qr/:code
  const metaRes = await fetch(`${baseUrl}/api/meta`);
  assert.equal(metaRes.status, 200);
  const meta = await metaRes.json();
  assert.equal(meta.questionCountTotal, 108);
  assert.ok(meta.joinBaseUrl.includes('http'));

  const qrRes = await fetch(`${baseUrl}/api/qr/TEST42`);
  assert.equal(qrRes.status, 200);
  assert.ok(qrRes.headers.get('content-type').includes('image/svg+xml'));
  const qrSvg = await qrRes.text();
  assert.ok(qrSvg.includes('<svg') && qrSvg.includes('</svg>'));
  assert.ok(qrRes.headers.get('x-join-url').includes('?room=TEST42'));

  // 2. Connect 40 real Socket.IO clients
  for (let i = 0; i < 40; i++) {
    sockets.push(await connectClient(baseUrl));
  }
  const host = sockets[0];

  // Test ping
  const pingAck = await emitAck(host, 'net:ping');
  assert.equal(typeof pingAck, 'number');

  // 3. Create 40-player Housie room
  const createRes = await emitAck(host, 'room:create', {
    playerId: 'host_e2e',
    hostName: 'FamilyHost',
    roomName: 'Mega 40 Family Night',
    gameType: 'housie',
    maxPlayers: 40,
    allowLateJoin: false,
    rules: {
      ticketsPerPlayer: 2,
      autoCallSeconds: 0,
      enabledPrizes: ['early5', 'topLine', 'middleLine', 'bottomLine', 'diagonal', 'corners', 'fullHouse'],
    },
  });
  assert.equal(createRes.ok, true);
  const roomCode = createRes.state.code;

  // 4. All 39 guests join concurrently
  const joinResults = await Promise.all(
    sockets.slice(1).map((sock, idx) =>
      emitAck(sock, 'room:join', {
        code: roomCode,
        playerId: `guest_${idx + 1}`,
        name: `Member ${idx + 1}`,
      })
    )
  );
  for (const res of joinResults) {
    assert.equal(res.ok, true);
  }
  const roomObj = roomManager.getRoom(roomCode);
  assert.equal(roomObj.players.size, 40);

  // 5. Verify Host Shoutout Banner reaches guests
  const announcePromise = new Promise((resolve) => {
    sockets[39].once('room:announce', resolve);
  });
  const annAck = await emitAck(host, 'room:announce', { message: 'Chai break after this round!' });
  assert.equal(annAck.ok, true);
  const annData = await announcePromise;
  assert.equal(annData.message, 'Chai break after this round!');

  // 6. Start Housie & draw numbers until Early 5 and Diagonal are won
  const hostStatePromise = new Promise((resolve) => host.once('room:state', resolve));
  await emitAck(host, 'game:start');
  const startState = await hostStatePromise;
  assert.equal(startState.me.tickets.length, 2);

  let early5Claimed = false;
  let diagClaimed = false;
  const calledSet = new Set();

  for (let i = 0; i < 90 && (!early5Claimed || !diagClaimed); i++) {
    const draw = await emitAck(host, 'housie:drawNext');
    assert.equal(draw.ok, true);
    if (!draw.number) break;
    calledSet.add(draw.number);

    const hostTicket = startState.me.tickets[0];
    if (!early5Claimed && checkPrizePattern(hostTicket, 'early5', calledSet).valid) {
      const claim = await emitAck(host, 'housie:claimPrize', { prizeId: 'early5', ticketId: hostTicket.id });
      assert.equal(claim.ok, true);
      early5Claimed = true;
    }
    if (!diagClaimed && checkPrizePattern(hostTicket, 'diagonal', calledSet).valid) {
      const claim = await emitAck(host, 'housie:claimPrize', { prizeId: 'diagonal', ticketId: hostTicket.id });
      assert.equal(claim.ok, true);
      diagClaimed = true;
    }
  }
  assert.equal(early5Claimed, true, 'Early 5 should be claimed cleanly');
  assert.equal(diagClaimed, true, 'Diagonal should be claimed cleanly');

  roomManager.deleteRoom(roomCode);

  // 7. Verify Trivia Royale + 50/50 Lifeline
  const tCreate = await emitAck(host, 'room:create', {
    playerId: 'host_trivia',
    hostName: 'QuizMaster',
    gameType: 'trivia',
    maxPlayers: 40,
    rules: { category: 'mixed', questionCount: 5, timerSeconds: 15, streakBonus: true },
  });
  assert.equal(tCreate.ok, true);
  const tCode = tCreate.state.code;
  await emitAck(sockets[1], 'room:join', { code: tCode, playerId: 'player_q1', name: 'Asha' });

  const qPromise = new Promise((resolve) => sockets[1].once('trivia:question', resolve));
  await emitAck(host, 'game:start');
  const qData = await qPromise;
  assert.equal(qData.question.options.length, 4);

  // Use 50/50 lifeline
  const lifeRes = await emitAck(sockets[1], 'trivia:use5050');
  assert.equal(lifeRes.ok, true);
  assert.equal(lifeRes.removed.length, 2);

  // Reuse blocked
  const lifeRes2 = await emitAck(sockets[1], 'trivia:use5050');
  assert.ok(lifeRes2.error);

  roomManager.deleteRoom(tCode);
});
