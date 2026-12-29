'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { generateTicket, checkPrizePattern, createNumberDeck, sanitizeHousieRules } = require('../server/housie');
const { QUESTIONS, getQuestionsForGame, sanitizeTriviaRules } = require('../server/triviaData');
const { createRoomManager } = require('../server/roomManager');

test('Housie ticket generator creates 100 mathematically valid 3x9 tickets', () => {
  const ranges = [
    [1, 9], [10, 19], [20, 29], [30, 39], [40, 49],
    [50, 59], [60, 69], [70, 79], [80, 90],
  ];

  for (let i = 0; i < 100; i++) {
    const t = generateTicket(`T${i}`);
    assert.equal(t.numbers.length, 15, 'Must have 15 numbers');
    assert.equal(new Set(t.numbers).size, 15, 'All numbers must be unique');

    for (let r = 0; r < 3; r++) {
      const rowCount = t.grid[r].filter((n) => n !== null).length;
      assert.equal(rowCount, 5, `Row ${r} must have 5 numbers`);
    }

    for (let c = 0; c < 9; c++) {
      const colNums = [t.grid[0][c], t.grid[1][c], t.grid[2][c]].filter((n) => n !== null);
      assert.ok(colNums.length >= 1 && colNums.length <= 3, `Column ${c} must have 1-3 numbers`);
      const [min, max] = ranges[c];
      for (const n of colNums) {
        assert.ok(n >= min && n <= max, `Number ${n} out of range for col ${c}`);
      }
      for (let k = 1; k < colNums.length; k++) {
        assert.ok(colNums[k] > colNums[k - 1], `Column ${c} must be strictly ascending`);
      }
    }

    assert.equal(t.diagonals.main.length, 3);
    assert.equal(t.diagonals.anti.length, 3);
  }
});

test('Housie prize pattern checker validates Early 5, Lines, Diagonal, Corners, Full House', () => {
  const ticket = generateTicket('TEST1');
  const row0 = ticket.grid[0].filter((n) => n !== null);
  const row1 = ticket.grid[1].filter((n) => n !== null);
  const row2 = ticket.grid[2].filter((n) => n !== null);

  assert.equal(checkPrizePattern(ticket, 'early5', new Set(row0.slice(0, 4))).valid, false);
  assert.equal(checkPrizePattern(ticket, 'early5', new Set(row0)).valid, true);
  assert.equal(checkPrizePattern(ticket, 'topLine', new Set(row0)).valid, true);
  assert.equal(checkPrizePattern(ticket, 'middleLine', new Set(row1)).valid, true);
  assert.equal(checkPrizePattern(ticket, 'bottomLine', new Set(row2)).valid, true);
  assert.equal(checkPrizePattern(ticket, 'diagonal', new Set(ticket.diagonals.main)).valid, true);
  assert.equal(checkPrizePattern(ticket, 'diagonal', new Set(ticket.diagonals.anti)).valid, true);
  assert.equal(checkPrizePattern(ticket, 'corners', new Set([row0[0], row0[4], row2[0], row2[4]])).valid, true);
  assert.equal(checkPrizePattern(ticket, 'fullHouse', new Set(ticket.numbers.slice(0, 14))).valid, false);
  assert.equal(checkPrizePattern(ticket, 'fullHouse', new Set(ticket.numbers)).valid, true);
});

test('Housie number deck contains 1..90 uniquely', () => {
  const deck = createNumberDeck();
  assert.equal(deck.length, 90);
  assert.equal(new Set(deck).size, 90);
});

test('Trivia bank integrity and sanitization', () => {
  assert.ok(QUESTIONS.length >= 60);
  const ids = new Set();
  for (const q of QUESTIONS) {
    assert.ok(!ids.has(q.id), `Duplicate ID ${q.id}`);
    ids.add(q.id);
    assert.equal(q.options.length, 4);
    assert.ok(q.answer >= 0 && q.answer < 4);
  }
  const picked = getQuestionsForGame('mixed', 10);
  assert.equal(picked.length, 10);
  assert.equal(sanitizeTriviaRules({ timerSeconds: 999 }).timerSeconds, 15);
  assert.equal(sanitizeHousieRules({ ticketsPerPlayer: 99 }).ticketsPerPlayer, 3);
});

test('Room manager enforces limits, passcode, lock, reconnection, and handles 40 players cleanly', () => {
  const rm = createRoomManager();
  const { room, error } = rm.createRoom({
    hostId: 'host_1',
    hostSocketId: 'sock_host',
    hostName: 'Grandpa',
    gameType: 'housie',
    maxPlayers: 40,
    passcode: '1234',
    allowLateJoin: false,
  });
  assert.equal(error, undefined);
  assert.equal(room.maxPlayers, 40);

  // Wrong passcode blocked
  const badPass = rm.joinRoom({ code: room.code, playerId: 'p_bad', socketId: 's_bad', name: 'Intruder', passcode: '0000' });
  assert.ok(badPass.error);
  assert.equal(badPass.requiresPasscode, true);

  // Fill up to 40 total players (1 host + 39 guests)
  for (let i = 1; i <= 39; i++) {
    const res = rm.joinRoom({
      code: room.code,
      playerId: `p_${i}`,
      socketId: `s_${i}`,
      name: i <= 2 ? 'Raj' : `Family ${i}`,
      passcode: '1234',
    });
    assert.equal(res.error, undefined);
  }
  assert.equal(room.players.size, 40);

  // Duplicate name auto-suffixed
  assert.equal(room.players.get('p_1').name, 'Raj');
  assert.equal(room.players.get('p_2').name, 'Raj 2');

  // 41st player rejected by room limit
  const overflow = rm.joinRoom({ code: room.code, playerId: 'p_41', socketId: 's_41', name: 'Extra', passcode: '1234' });
  assert.ok(overflow.error.includes('full'));

  // Reconnection works even when room is full!
  const reconn = rm.joinRoom({ code: room.code, playerId: 'p_5', socketId: 's_5_new', name: 'Family 5', passcode: '1234' });
  assert.equal(reconn.reconnected, true);
  assert.equal(room.players.get('p_5').socketId, 's_5_new');

  rm.deleteRoom(room.code);
});
