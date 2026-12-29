'use strict';

const path = require('path');
const http = require('http');
const os = require('os');
const express = require('express');
const compression = require('compression');
const QRCode = require('qrcode');
const { Server } = require('socket.io');

const {
  PRIZE_DEFINITIONS,
  NUMBER_NICKNAMES,
  generateTicket,
  checkPrizePattern,
  createNumberDeck,
  sanitizeHousieRules,
} = require('./housie');
const { TRIVIA_CATEGORIES, getQuestionsForGame, sanitizeTriviaRules } = require('./triviaData');
const { createRoomManager, AVATAR_EMOJIS } = require('./roomManager');

const PORT = Number(process.env.PORT) || 3000;
const app = express();
app.set('trust proxy', 1);
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: true,
    methods: ['GET', 'POST'],
  },
  pingInterval: 15000,
  pingTimeout: 20000,
  maxHttpBufferSize: 1e5, // 100 KB anti-abuse limit
});

app.use(compression());
app.use(express.json({ limit: '50kb' }));

// Static security headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const publicDir = path.join(__dirname, '..', 'public');
app.use(express.static(publicDir, { maxAge: '1h', etag: true }));

const roomManager = createRoomManager();

// REST Endpoints
app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    service: 'utsav-family-games-hub',
    uptimeSeconds: Math.round(process.uptime()),
    stats: roomManager.getStats(),
  });
});

function resolveJoinBaseUrl(req) {
  const host = req.hostname || '';
  const isPrivateOrLocal =
    host === 'localhost' ||
    host === '127.0.0.1' ||
    /^192\.168\./.test(host) ||
    /^10\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host);
  if (isPrivateOrLocal) {
    return `http://${getLocalLanIp()}:${PORT}`;
  }
  return `https://${req.get('host')}`;
}

app.get('/api/meta', (req, res) => {
  const lanIp = getLocalLanIp();
  const joinBaseUrl = resolveJoinBaseUrl(req);
  res.json({
    avatars: AVATAR_EMOJIS,
    housiePrizes: PRIZE_DEFINITIONS,
    numberNicknames: NUMBER_NICKNAMES,
    triviaCategories: TRIVIA_CATEGORIES,
    questionCountTotal: 108,
    joinBaseUrl,
    lanUrl: `http://${lanIp}:${PORT}`,
    limits: {
      minPlayers: 2,
      maxPlayers: 60,
      defaultMaxPlayers: 40,
      maxTicketsPerPlayer: 3,
      maxNicknameLength: 20,
      maxRoomNameLength: 36,
      maxPasscodeLength: 16,
    },
  });
});

// Scannable QR Code SVG endpoint (works offline on Wi-Fi too!)
app.get('/api/qr/:code', async (req, res) => {
  try {
    const code = String(req.params.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (!code) return res.status(400).send('Invalid code');
    const baseUrl = resolveJoinBaseUrl(req);
    const joinUrl = `${baseUrl}/?room=${code}`;
    const svg = await QRCode.toString(joinUrl, {
      type: 'svg',
      width: 280,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0b0e21',
        light: '#fffdf5',
      },
    });
    res.setHeader('Content-Type', 'image/svg+xml');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.setHeader('X-Join-Url', joinUrl);
    return res.send(svg);
  } catch (err) {
    return res.status(500).send('Failed to generate QR code');
  }
});

app.get('/api/room/:code', (req, res) => {
  const room = roomManager.getRoom(req.params.code);
  if (!room) {
    return res.status(404).json({ error: 'Room not found' });
  }
  return res.json(roomManager.getPublicRoomSummary(room));
});

// SPA fallback
app.get('*', (req, res) => {
  res.sendFile(path.join(publicDir, 'index.html'));
});

// Per-socket simple rate limiter
function createRateLimiter(maxPerWindow = 25, windowMs = 2000) {
  let count = 0;
  let resetAt = Date.now() + windowMs;
  return () => {
    const now = Date.now();
    if (now > resetAt) {
      count = 0;
      resetAt = now + windowMs;
    }
    count++;
    return count <= maxPerWindow;
  };
}

function broadcastLeaderboard(room) {
  io.to(room.code).emit('room:leaderboard', {
    leaderboard: roomManager.getLeaderboard(room),
    playerCount: room.players.size,
  });
}

// =============================================================================
// HOUSIE ENGINE ACTIONS
// =============================================================================

function stopAutoCall(room) {
  if (room.housie && room.housie.autoCallTimer) {
    clearInterval(room.housie.autoCallTimer);
    room.housie.autoCallTimer = null;
  }
  if (room.housie) {
    room.housie.autoCallActive = false;
  }
}

function drawNextHousieNumber(room) {
  const h = room.housie;
  if (!h || room.status !== 'playing') return null;

  if (h.deck.length === 0) {
    stopAutoCall(room);
    room.status = 'finished';
    h.endedAt = Date.now();
    io.to(room.code).emit('housie:finished', {
      reason: 'All 90 numbers have been called!',
      leaderboard: roomManager.getLeaderboard(room),
      claims: h.claims,
    });
    return null;
  }

  const num = h.deck.pop();
  h.calledNumbers.push(num);
  h.calledSet.add(num);
  h.lastCalled = num;
  room.updatedAt = Date.now();

  io.to(room.code).emit('housie:numberCalled', {
    number: num,
    nickname: NUMBER_NICKNAMES[num] || null,
    calledCount: h.calledNumbers.length,
    remainingCount: h.deck.length,
  });

  if (h.deck.length === 0) {
    stopAutoCall(room);
  }
  return num;
}

function startAutoCall(room, seconds) {
  const h = room.housie;
  if (!h || room.status !== 'playing') return;
  stopAutoCall(room);

  const validSeconds = [4, 6, 8, 12].includes(Number(seconds)) ? Number(seconds) : h.rules.autoCallSeconds || 6;
  h.rules.autoCallSeconds = validSeconds;
  h.autoCallActive = true;

  io.to(room.code).emit('housie:autoCallState', {
    active: true,
    seconds: validSeconds,
  });

  h.autoCallTimer = setInterval(() => {
    if (room.status !== 'playing' || !h.autoCallActive) {
      stopAutoCall(room);
      return;
    }
    drawNextHousieNumber(room);
  }, validSeconds * 1000);
}

function startHousieGame(room) {
  const h = room.housie;
  stopAutoCall(room);

  h.deck = createNumberDeck();
  h.calledNumbers = [];
  h.calledSet = new Set();
  h.lastCalled = null;
  h.claims = [];
  h.claimedPrizeIds = new Set();
  h.startedAt = Date.now();
  h.endedAt = null;
  room.status = 'playing';
  room.updatedAt = Date.now();

  const ticketCount = h.rules.ticketsPerPlayer;
  for (const player of room.players.values()) {
    player.score = 0;
    player.badges = [];
    player.daubs = new Set();
    player.bogeyCount = 0;
    player.tickets = [];
    for (let i = 0; i < ticketCount; i++) {
      player.tickets.push(generateTicket(`${player.id.slice(-4)}-T${i + 1}`));
    }
  }

  // Send personalized room snapshot (each player gets their own tickets)
  for (const player of room.players.values()) {
    if (player.socketId) {
      io.to(player.socketId).emit('room:state', roomManager.serializeRoomForPlayer(room, player.id));
    }
  }

  if (h.rules.autoCallSeconds > 0) {
    startAutoCall(room, h.rules.autoCallSeconds);
  }
}

// =============================================================================
// TRIVIA ROYALE ENGINE ACTIONS
// =============================================================================

function startTriviaGame(room) {
  const t = room.trivia;
  if (t.phaseTimer) {
    clearTimeout(t.phaseTimer);
    t.phaseTimer = null;
  }

  t.questions = getQuestionsForGame(t.rules.category, t.rules.questionCount);
  t.currentIndex = -1;
  t.answers = new Map();
  t.lastReveal = null;
  room.status = 'playing';
  room.updatedAt = Date.now();

  for (const player of room.players.values()) {
    player.score = 0;
    player.streak = 0;
    player.bestStreak = 0;
    player.correctCount = 0;
    player.used5050 = false;
    player.badges = [];
  }

  advanceTriviaQuestion(room);
}

function advanceTriviaQuestion(room) {
  const t = room.trivia;
  if (t.phaseTimer) {
    clearTimeout(t.phaseTimer);
    t.phaseTimer = null;
  }

  t.currentIndex++;
  if (t.currentIndex >= t.questions.length) {
    t.phase = 'podium';
    t.questionEndsAt = null;
    room.status = 'finished';
    room.updatedAt = Date.now();
    io.to(room.code).emit('trivia:podium', {
      leaderboard: roomManager.getLeaderboard(room),
      totalQuestions: t.questions.length,
    });
    return;
  }

  const q = t.questions[t.currentIndex];
  const timerMs = t.rules.timerSeconds * 1000;
  t.phase = 'question';
  t.answers = new Map();
  t.lastReveal = null;
  t.questionEndsAt = Date.now() + timerMs;
  room.updatedAt = Date.now();

  io.to(room.code).emit('trivia:question', {
    index: t.currentIndex,
    total: t.questions.length,
    question: {
      id: q.id,
      category: q.category,
      q: q.q,
      options: q.options,
    },
    timerSeconds: t.rules.timerSeconds,
    endsAt: t.questionEndsAt,
    playerCount: room.players.size,
  });

  t.phaseTimer = setTimeout(() => {
    revealTriviaAnswer(room);
  }, timerMs + 250);
}

function revealTriviaAnswer(room) {
  const t = room.trivia;
  if (t.phase !== 'question') return;
  if (t.phaseTimer) {
    clearTimeout(t.phaseTimer);
    t.phaseTimer = null;
  }

  const q = t.questions[t.currentIndex];
  t.phase = 'reveal';
  t.questionEndsAt = null;
  room.updatedAt = Date.now();

  const optionCounts = [0, 0, 0, 0];
  let correctCount = 0;

  for (const player of room.players.values()) {
    const ans = t.answers.get(player.id);
    if (!ans) {
      player.streak = 0;
      continue;
    }
    if (ans.optionIndex >= 0 && ans.optionIndex < 4) {
      optionCounts[ans.optionIndex]++;
    }
    if (ans.correct) {
      correctCount++;
      player.score += ans.pointsGained;
      player.correctCount++;
      player.streak++;
      if (player.streak > player.bestStreak) player.bestStreak = player.streak;
    } else {
      player.streak = 0;
    }
  }

  const revealPayload = {
    index: t.currentIndex,
    total: t.questions.length,
    correctIndex: q.answer,
    correctOption: q.options[q.answer],
    optionCounts,
    totalAnswered: t.answers.size,
    correctCount,
    leaderboard: roomManager.getLeaderboard(room),
  };

  t.lastReveal = revealPayload;

  // Send personalized reveal result so each player sees exact points gained
  for (const player of room.players.values()) {
    if (!player.socketId) continue;
    const ans = t.answers.get(player.id);
    io.to(player.socketId).emit('trivia:reveal', {
      ...revealPayload,
      myResult: ans
        ? {
            optionIndex: ans.optionIndex,
            correct: ans.correct,
            pointsGained: ans.pointsGained,
            speedBonus: ans.speedBonus,
            streakMultiplier: ans.streakMultiplier,
            newStreak: player.streak,
          }
        : {
            optionIndex: null,
            correct: false,
            pointsGained: 0,
            speedBonus: 0,
            streakMultiplier: 1,
            newStreak: 0,
          },
    });
  }
}

// =============================================================================
// SOCKET.IO HANDLERS
// =============================================================================

io.on('connection', (socket) => {
  const allowEvent = createRateLimiter(120, 2000);
  let activeRoomCode = null;
  let activePlayerId = null;

  function requireHost(cb) {
    const room = roomManager.getRoom(activeRoomCode);
    if (!room) {
      cb && cb({ error: 'Room not found.' });
      return null;
    }
    if (room.hostId !== activePlayerId) {
      cb && cb({ error: 'Only the host can perform this action.' });
      return null;
    }
    return room;
  }

  function requireMember(cb) {
    const room = roomManager.getRoom(activeRoomCode);
    if (!room) {
      cb && cb({ error: 'Room not found.' });
      return null;
    }
    const player = room.players.get(activePlayerId);
    if (!player) {
      cb && cb({ error: 'You are not in this room.' });
      return null;
    }
    return { room, player };
  }

  // Create Room
  socket.on('room:create', (payload = {}, cb = () => {}) => {
    if (!allowEvent()) return cb({ error: 'Slow down a moment!' });

    const playerId = typeof payload.playerId === 'string' && payload.playerId.length >= 6
      ? payload.playerId.slice(0, 64)
      : `p_${socket.id}`;

    const result = roomManager.createRoom({
      hostId: playerId,
      hostSocketId: socket.id,
      hostName: payload.hostName,
      hostAvatar: payload.hostAvatar,
      roomName: payload.roomName,
      gameType: payload.gameType,
      maxPlayers: payload.maxPlayers,
      passcode: payload.passcode,
      allowLateJoin: payload.allowLateJoin,
      rules: payload.rules,
    });

    if (result.error) return cb({ error: result.error });

    const { room } = result;
    if (activeRoomCode && activeRoomCode !== room.code) {
      socket.leave(activeRoomCode);
    }
    activeRoomCode = room.code;
    activePlayerId = playerId;
    socket.join(room.code);

    cb({ ok: true, state: roomManager.serializeRoomForPlayer(room, playerId) });
  });

  // Join Room
  socket.on('room:join', (payload = {}, cb = () => {}) => {
    if (!allowEvent()) return cb({ error: 'Slow down a moment!' });

    const playerId = typeof payload.playerId === 'string' && payload.playerId.length >= 6
      ? payload.playerId.slice(0, 64)
      : `p_${socket.id}`;

    const result = roomManager.joinRoom({
      code: payload.code,
      playerId,
      socketId: socket.id,
      name: payload.name,
      avatar: payload.avatar,
      passcode: payload.passcode,
    });

    if (result.error) {
      return cb({ error: result.error, requiresPasscode: Boolean(result.requiresPasscode) });
    }

    const { room, player, reconnected } = result;
    if (activeRoomCode && activeRoomCode !== room.code) {
      socket.leave(activeRoomCode);
    }
    activeRoomCode = room.code;
    activePlayerId = player.id;
    socket.join(room.code);

    if (!reconnected) {
      socket.to(room.code).emit('room:toast', {
        type: 'join',
        message: `${player.avatar} ${player.name} joined the room!`,
      });
    }
    broadcastLeaderboard(room);

    cb({ ok: true, reconnected, state: roomManager.serializeRoomForPlayer(room, player.id) });
  });

  // Host: Toggle Room Lock
  socket.on('room:toggleLock', (payload = {}, cb = () => {}) => {
    const room = requireHost(cb);
    if (!room) return;
    room.locked = typeof payload.locked === 'boolean' ? payload.locked : !room.locked;
    room.updatedAt = Date.now();
    io.to(room.code).emit('room:settings', {
      locked: room.locked,
      allowLateJoin: room.allowLateJoin,
      maxPlayers: room.maxPlayers,
    });
    io.to(room.code).emit('room:toast', {
      type: 'info',
      message: room.locked ? '🔒 Host locked the room' : '🔓 Host unlocked the room',
    });
    cb({ ok: true, locked: room.locked });
  });

  // Host: Update Rules before game starts
  socket.on('room:updateRules', (payload = {}, cb = () => {}) => {
    const room = requireHost(cb);
    if (!room) return;
    if (room.status === 'playing') {
      return cb({ error: 'Cannot change rules while a game is in progress.' });
    }
    if (typeof payload.maxPlayers !== 'undefined') {
      const targetMax = Math.min(60, Math.max(2, Number(payload.maxPlayers) || room.maxPlayers));
      room.maxPlayers = Math.max(room.players.size, targetMax);
    }
    if (typeof payload.allowLateJoin === 'boolean') {
      room.allowLateJoin = payload.allowLateJoin;
    }
    if (room.gameType === 'housie' && room.housie && payload.rules) {
      room.housie.rules = sanitizeHousieRules(payload.rules);
    }
    if (room.gameType === 'trivia' && room.trivia && payload.rules) {
      room.trivia.rules = sanitizeTriviaRules(payload.rules);
    }
    room.updatedAt = Date.now();

    io.to(room.code).emit('room:rulesUpdated', {
      maxPlayers: room.maxPlayers,
      allowLateJoin: room.allowLateJoin,
      rules: room.gameType === 'housie' ? room.housie.rules : room.trivia.rules,
    });
    cb({ ok: true });
  });

  // Host: Kick Player
  socket.on('room:kick', (payload = {}, cb = () => {}) => {
    const room = requireHost(cb);
    if (!room) return;
    const res = roomManager.kickPlayer(room, activePlayerId, payload.targetPlayerId);
    if (res.error) return cb({ error: res.error });
    if (res.removed.socketId) {
      io.to(res.removed.socketId).emit('room:kicked', { message: 'The host removed you from the room.' });
      const targetSock = io.sockets.sockets.get(res.removed.socketId);
      if (targetSock) targetSock.leave(room.code);
    }
    broadcastLeaderboard(room);
    cb({ ok: true });
  });

  // Leave Room
  socket.on('room:leave', (cb = () => {}) => {
    if (activeRoomCode) {
      socket.leave(activeRoomCode);
      const room = roomManager.getRoom(activeRoomCode);
      if (room && activePlayerId && room.players.has(activePlayerId)) {
        const p = room.players.get(activePlayerId);
        p.connected = false;
        broadcastLeaderboard(room);
      }
      activeRoomCode = null;
      activePlayerId = null;
    }
    cb && cb({ ok: true });
  });

  // Host: Start Game (works for both Housie & Trivia and Restart / Play Again)
  socket.on('game:start', (cb = () => {}) => {
    const room = requireHost(cb);
    if (!room) return;
    if (room.gameType === 'housie') {
      startHousieGame(room);
    } else {
      startTriviaGame(room);
    }
    cb({ ok: true });
  });

  // Host: Back to Lobby
  socket.on('game:returnToLobby', (cb = () => {}) => {
    const room = requireHost(cb);
    if (!room) return;
    roomManager.clearRoomTimers(room);
    room.status = 'lobby';
    if (room.trivia) {
      room.trivia.phase = 'lobby';
      room.trivia.currentIndex = -1;
      room.trivia.lastReveal = null;
    }
    room.updatedAt = Date.now();
    for (const player of room.players.values()) {
      if (player.socketId) {
        io.to(player.socketId).emit('room:state', roomManager.serializeRoomForPlayer(room, player.id));
      }
    }
    cb({ ok: true });
  });

  // Quick Emoji Reaction (great energy for 30-40 family members!)
  socket.on('room:reaction', (payload = {}) => {
    if (!allowEvent()) return;
    const ctx = requireMember();
    if (!ctx) return;
    const allowed = ['🎉', '🔥', '👏', '😂', '😱', '👑', '❤️', '🙏'];
    if (!allowed.includes(payload.emoji)) return;
    io.to(ctx.room.code).emit('room:reaction', {
      emoji: payload.emoji,
      name: ctx.player.name,
      avatar: ctx.player.avatar,
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    });
  });

  // Host Announcement Banner
  socket.on('room:announce', (payload = {}, cb = () => {}) => {
    if (!allowEvent()) return cb({ error: 'Slow down!' });
    const room = requireHost(cb);
    if (!room) return;
    const raw = typeof payload.message === 'string' ? payload.message : '';
    const msg = raw.replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, 90);
    if (!msg) return cb({ error: 'Please type a message.' });
    io.to(room.code).emit('room:announce', {
      message: msg,
      at: Date.now(),
    });
    cb({ ok: true });
  });

  // Lightweight latency ping
  socket.on('net:ping', (cb = () => {}) => {
    if (typeof cb === 'function') cb(Date.now());
  });

  // =========================================================================
  // HOUSIE SOCKET EVENTS
  // =========================================================================

  socket.on('housie:drawNext', (cb = () => {}) => {
    if (!allowEvent()) return cb({ error: 'Too fast!' });
    const room = requireHost(cb);
    if (!room || room.gameType !== 'housie') return;
    if (room.status !== 'playing') return cb({ error: 'Game is not running.' });
    const num = drawNextHousieNumber(room);
    cb({ ok: true, number: num });
  });

  socket.on('housie:toggleAutoCall', (payload = {}, cb = () => {}) => {
    const room = requireHost(cb);
    if (!room || room.gameType !== 'housie') return;
    if (room.status !== 'playing') return cb({ error: 'Game is not running.' });

    if (room.housie.autoCallActive && payload.active !== true) {
      stopAutoCall(room);
      io.to(room.code).emit('housie:autoCallState', { active: false, seconds: room.housie.rules.autoCallSeconds });
      return cb({ ok: true, active: false });
    }

    const sec = Number(payload.seconds) || room.housie.rules.autoCallSeconds || 6;
    startAutoCall(room, sec);
    return cb({ ok: true, active: true, seconds: room.housie.rules.autoCallSeconds });
  });

  socket.on('housie:daub', (payload = {}, cb = () => {}) => {
    if (!allowEvent()) return cb({ error: 'Too fast!' });
    const ctx = requireMember(cb);
    if (!ctx || ctx.room.gameType !== 'housie') return;
    const { room, player } = ctx;
    const num = Number(payload.number);
    if (!Number.isInteger(num) || num < 1 || num > 90) return cb({ error: 'Invalid number.' });

    // Only allow popping numbers that exist on player's tickets AND have been called
    const hasNumber = player.tickets.some((t) => t.numbers.includes(num));
    if (!hasNumber) return cb({ error: 'Number not on your tickets.' });
    if (!room.housie.calledSet.has(num)) {
      return cb({ error: `Number ${num} has not been called yet!` });
    }

    player.daubs.add(num);
    room.updatedAt = Date.now();
    cb({ ok: true, number: num, daubCount: player.daubs.size });
  });

  socket.on('housie:claimPrize', (payload = {}, cb = () => {}) => {
    if (!allowEvent()) return cb({ error: 'Slow down!' });
    const ctx = requireMember(cb);
    if (!ctx || ctx.room.gameType !== 'housie') return;
    const { room, player } = ctx;
    const h = room.housie;

    if (room.status !== 'playing') return cb({ error: 'Game is not active.' });
    const prizeId = String(payload.prizeId || '');
    const prizeDef = PRIZE_DEFINITIONS[prizeId];
    if (!prizeDef || !h.rules.enabledPrizes.includes(prizeId)) {
      return cb({ error: 'That prize is not active in this room.' });
    }
    if (h.claimedPrizeIds.has(prizeId)) {
      return cb({ error: `${prizeDef.label} has already been claimed!` });
    }
    if (prizeId === 'fullHouse2' && !h.claimedPrizeIds.has('fullHouse')) {
      return cb({ error: '1st Full House must be claimed before 2nd Full House.' });
    }

    // Check against player's tickets authoritatively
    const targetTicketId = payload.ticketId;
    const ticketsToCheck = targetTicketId
      ? player.tickets.filter((t) => t.id === targetTicketId)
      : player.tickets;

    let winningTicket = null;
    let matchedNumbers = [];
    for (const ticket of ticketsToCheck) {
      const check = checkPrizePattern(ticket, prizeId, h.calledSet);
      if (check.valid) {
        winningTicket = ticket;
        matchedNumbers = check.matchedNumbers;
        break;
      }
    }

    if (!winningTicket) {
      // Friendly bogey penalty if host configured one
      if (h.rules.bogeyPenalty > 0) {
        player.score = Math.max(0, player.score - h.rules.bogeyPenalty);
        player.bogeyCount++;
        broadcastLeaderboard(room);
      }
      return cb({
        ok: false,
        bogey: true,
        error:
          h.rules.bogeyPenalty > 0
            ? `Not complete yet for ${prizeDef.label}! (-${h.rules.bogeyPenalty} pts bogey)`
            : `Not complete yet for ${prizeDef.label}! Keep watching the numbers.`,
      });
    }

    // Prevent same player from claiming both 1st and 2nd Full House with the same ticket
    if (prizeId === 'fullHouse2') {
      const firstClaim = h.claims.find((c) => c.prizeId === 'fullHouse');
      if (firstClaim && firstClaim.playerId === player.id && firstClaim.ticketId === winningTicket.id) {
        return cb({ ok: false, error: 'That ticket already won 1st Full House!' });
      }
    }

    const points = h.rules.prizePoints[prizeId] || prizeDef.defaultPoints;
    h.claimedPrizeIds.add(prizeId);
    player.score += points;
    player.badges.push(prizeId);

    const claimRecord = {
      id: `cl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      prizeId,
      label: prizeDef.label,
      icon: prizeDef.icon,
      playerId: player.id,
      playerName: player.name,
      avatar: player.avatar,
      ticketId: winningTicket.id,
      points,
      matchedNumbers,
      atCallCount: h.calledNumbers.length,
      at: Date.now(),
    };
    h.claims.unshift(claimRecord);
    room.updatedAt = Date.now();

    io.to(room.code).emit('housie:prizeClaimed', {
      claim: claimRecord,
      claimedPrizeIds: Array.from(h.claimedPrizeIds),
      leaderboard: roomManager.getLeaderboard(room),
    });

    // Auto-finish if all enabled prizes are claimed!
    const allClaimed = h.rules.enabledPrizes.every((id) => h.claimedPrizeIds.has(id));
    if (allClaimed) {
      stopAutoCall(room);
      room.status = 'finished';
      h.endedAt = Date.now();
      io.to(room.code).emit('housie:finished', {
        reason: 'All prizes have been won! 🎉',
        leaderboard: roomManager.getLeaderboard(room),
        claims: h.claims,
      });
    }

    cb({ ok: true, claim: claimRecord });
  });

  // =========================================================================
  // TRIVIA SOCKET EVENTS
  // =========================================================================

  socket.on('trivia:submitAnswer', (payload = {}, cb = () => {}) => {
    if (!allowEvent()) return cb({ error: 'Slow down!' });
    const ctx = requireMember(cb);
    if (!ctx || ctx.room.gameType !== 'trivia') return;
    const { room, player } = ctx;
    const t = room.trivia;

    if (t.phase !== 'question') return cb({ error: 'Answering window is closed.' });
    if (t.answers.has(player.id)) return cb({ error: 'Already answered!' });

    const optionIndex = Number(payload.optionIndex);
    if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex > 3) {
      return cb({ error: 'Invalid option.' });
    }

    const q = t.questions[t.currentIndex];
    const now = Date.now();
    const totalMs = t.rules.timerSeconds * 1000;
    const remainingMs = Math.max(0, (t.questionEndsAt || now) - now);
    const speedRatio = Math.min(1, remainingMs / totalMs);
    const correct = optionIndex === q.answer;

    let pointsGained = 0;
    let speedBonus = 0;
    let streakMultiplier = 1;

    if (correct) {
      speedBonus = Math.round(500 * speedRatio);
      const nextStreak = player.streak + 1;
      if (t.rules.streakBonus) {
        if (nextStreak >= 5) streakMultiplier = 2;
        else if (nextStreak >= 3) streakMultiplier = 1.5;
        else if (nextStreak >= 2) streakMultiplier = 1.2;
      }
      pointsGained = Math.round((500 + speedBonus) * streakMultiplier);
    }

    t.answers.set(player.id, {
      optionIndex,
      at: now,
      correct,
      pointsGained,
      speedBonus,
      streakMultiplier,
    });
    room.updatedAt = now;

    io.to(room.code).emit('trivia:answerCount', {
      answeredCount: t.answers.size,
      playerCount: room.players.size,
    });

    cb({ ok: true, lockedIn: optionIndex });

    // If everyone connected has answered, reveal immediately (zero waiting!)
    const connectedCount = Array.from(room.players.values()).filter((p) => p.connected).length;
    if (t.answers.size >= Math.max(1, connectedCount)) {
      setTimeout(() => revealTriviaAnswer(room), 450);
    }
  });

  socket.on('trivia:use5050', (cb = () => {}) => {
    if (!allowEvent()) return cb({ error: 'Slow down!' });
    const ctx = requireMember(cb);
    if (!ctx || ctx.room.gameType !== 'trivia') return;
    const { room, player } = ctx;
    const t = room.trivia;
    if (t.phase !== 'question') return cb({ error: '50/50 can only be used while answering.' });
    if (player.used5050) return cb({ error: 'You already used your 50/50 lifeline!' });
    if (t.answers.has(player.id)) return cb({ error: 'You already answered this question.' });

    const q = t.questions[t.currentIndex];
    const wrongIndices = [0, 1, 2, 3].filter((idx) => idx !== q.answer);
    // Shuffle and eliminate 2 wrong answers
    for (let i = wrongIndices.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [wrongIndices[i], wrongIndices[j]] = [wrongIndices[j], wrongIndices[i]];
    }
    const removed = wrongIndices.slice(0, 2);
    player.used5050 = true;
    cb({ ok: true, removed });
  });

  socket.on('trivia:revealNow', (cb = () => {}) => {
    const room = requireHost(cb);
    if (!room || room.gameType !== 'trivia') return;
    revealTriviaAnswer(room);
    cb({ ok: true });
  });

  socket.on('trivia:nextQuestion', (cb = () => {}) => {
    const room = requireHost(cb);
    if (!room || room.gameType !== 'trivia') return;
    if (room.trivia.phase !== 'reveal') return cb({ error: 'Not ready for next question.' });
    advanceTriviaQuestion(room);
    cb({ ok: true });
  });

  // Disconnect handling
  socket.on('disconnect', () => {
    const affected = roomManager.disconnectSocket(socket.id);
    for (const { room } of affected) {
      broadcastLeaderboard(room);
    }
  });
});

function getLocalLanIp() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return 'localhost';
}

if (require.main === module) {
  server.listen(PORT, '0.0.0.0', () => {
    const lanIp = getLocalLanIp();
    console.log('====================================================');
    console.log('  🎉 UTSAV FAMILY GAMES HUB is LIVE!');
    console.log(`  Local:   http://localhost:${PORT}`);
    console.log(`  Family:  http://${lanIp}:${PORT}  (same Wi-Fi)`);
    console.log('====================================================');
  });
}

module.exports = { app, server, io, roomManager };
