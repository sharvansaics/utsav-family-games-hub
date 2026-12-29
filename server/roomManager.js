'use strict';

const crypto = require('crypto');
const { sanitizeHousieRules, PRIZE_DEFINITIONS, generateTicket, createNumberDeck } = require('./housie');
const { sanitizeTriviaRules } = require('./triviaData');

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const AVATAR_EMOJIS = ['🦁', '🐯', '🐼', '🦊', '🐨', '🦄', '🐸', '🐧', '🦉', '🦋', '🐙', '🐬', '🦩', '🦚', '🐢', '🐝', '🌟', '🚀', '🎨', '🎯', '👑', '💎', '🔥', '🍀'];
const MAX_ACTIVE_ROOMS = 100;
const STALE_ROOM_MS = 3 * 60 * 60 * 1000;

function generateRoomCode(existingRooms) {
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    if (!existingRooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function cleanText(raw, maxLen = 20, fallback = '') {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, maxLen);
  return cleaned || fallback;
}

function sanitizeAvatar(raw) {
  if (typeof raw === 'string' && AVATAR_EMOJIS.includes(raw)) return raw;
  return AVATAR_EMOJIS[Math.floor(Math.random() * AVATAR_EMOJIS.length)];
}

function createRoomManager() {
  const rooms = new Map();

  function createRoom({
    hostId,
    hostSocketId,
    hostName,
    hostAvatar,
    roomName,
    gameType,
    maxPlayers,
    passcode,
    allowLateJoin,
    rules,
  }) {
    if (rooms.size >= MAX_ACTIVE_ROOMS) {
      cleanupStaleRooms();
      if (rooms.size >= MAX_ACTIVE_ROOMS) {
        return { error: 'Server is currently full. Please try again in a moment.' };
      }
    }

    const validGame = gameType === 'trivia' ? 'trivia' : 'housie';
    const safeMaxPlayers = Math.min(60, Math.max(2, Number(maxPlayers) || 40));
    const safePasscode = cleanText(passcode, 16, '');
    const safeHostName = cleanText(hostName, 20, 'Host');
    const safeRoomName = cleanText(roomName, 36, `${safeHostName}'s Family Room`);
    const safeHostAvatar = sanitizeAvatar(hostAvatar);
    const code = generateRoomCode(rooms);
    const now = Date.now();

    const room = {
      code,
      name: safeRoomName,
      gameType: validGame,
      hostId,
      maxPlayers: safeMaxPlayers,
      passcode: safePasscode,
      allowLateJoin: Boolean(allowLateJoin),
      locked: false,
      status: 'lobby', // lobby | playing | finished
      createdAt: now,
      updatedAt: now,
      players: new Map(), // playerId -> player object
      housie:
        validGame === 'housie'
          ? {
              rules: sanitizeHousieRules(rules),
              deck: [],
              calledNumbers: [],
              calledSet: new Set(),
              lastCalled: null,
              autoCallActive: false,
              autoCallTimer: null,
              claims: [], // { id, prizeId, label, playerId, playerName, avatar, ticketId, points, numberCount, at }
              claimedPrizeIds: new Set(),
              startedAt: null,
              endedAt: null,
            }
          : null,
      trivia:
        validGame === 'trivia'
          ? {
              rules: sanitizeTriviaRules(rules),
              questions: [],
              currentIndex: -1,
              phase: 'lobby', // lobby | question | reveal | podium
              questionEndsAt: null,
              phaseTimer: null,
              answers: new Map(), // playerId -> { optionIndex, at, correct, pointsGained, speedBonus, streakMultiplier }
              lastReveal: null,
            }
          : null,
    };

    // Host sits in the room as well — can play or just host!
    // In Housie, host can call numbers AND optionally play with tickets (or observe).
    // Let's keep host as a room member with isHost=true.
    room.players.set(hostId, {
      id: hostId,
      socketId: hostSocketId,
      name: safeHostName,
      avatar: safeHostAvatar,
      isHost: true,
      connected: true,
      joinedAt: now,
      score: 0,
      streak: 0,
      bestStreak: 0,
      correctCount: 0,
      used5050: false,
      tickets: [],
      daubs: new Set(),
      badges: [],
      bogeyCount: 0,
    });

    rooms.set(code, room);
    return { room };
  }

  function joinRoom({ code, playerId, socketId, name, avatar, passcode }) {
    const safeCode = cleanText(code, 8, '').toUpperCase();
    const room = rooms.get(safeCode);
    if (!room) {
      return { error: 'Room not found. Please check the 6-letter room code.' };
    }

    room.updatedAt = Date.now();

    // Existing player reconnecting?
    if (playerId && room.players.has(playerId)) {
      const existing = room.players.get(playerId);
      existing.socketId = socketId;
      existing.connected = true;
      if (name) {
        const cleaned = cleanText(name, 20, existing.name);
        if (cleaned) existing.name = cleaned;
      }
      if (avatar) {
        existing.avatar = sanitizeAvatar(avatar);
      }
      return { room, player: existing, reconnected: true };
    }

    // New player joining — enforce all creation rules
    if (room.passcode && cleanText(passcode, 16, '') !== room.passcode) {
      return { error: 'Incorrect room passcode.', requiresPasscode: true };
    }

    if (room.locked) {
      return { error: 'The host has locked this room. No new players can join.' };
    }

    if (room.status === 'playing' && !room.allowLateJoin) {
      return { error: 'This game has already started and late join is disabled by the host.' };
    }

    if (room.players.size >= room.maxPlayers) {
      return { error: `This room is full (${room.maxPlayers}/${room.maxPlayers} players).` };
    }

    const baseName = cleanText(name, 20, 'Player');
    let finalName = baseName;
    const existingNames = new Set(Array.from(room.players.values()).map((p) => p.name.toLowerCase()));
    let suffix = 2;
    while (existingNames.has(finalName.toLowerCase())) {
      const suffixStr = ` ${suffix}`;
      finalName = baseName.slice(0, 20 - suffixStr.length) + suffixStr;
      suffix++;
    }

    const newPlayer = {
      id: playerId,
      socketId,
      name: finalName,
      avatar: sanitizeAvatar(avatar),
      isHost: false,
      connected: true,
      joinedAt: Date.now(),
      score: 0,
      streak: 0,
      bestStreak: 0,
      correctCount: 0,
      used5050: false,
      tickets: [],
      daubs: new Set(),
      badges: [],
      bogeyCount: 0,
    };

    // Late-joiner ticket generation for active Housie game
    if (room.gameType === 'housie' && room.status === 'playing' && room.allowLateJoin) {
      const count = room.housie.rules.ticketsPerPlayer;
      for (let i = 0; i < count; i++) {
        newPlayer.tickets.push(generateTicket(`${newPlayer.id.slice(-4)}-T${i + 1}`));
      }
    }

    room.players.set(playerId, newPlayer);
    return { room, player: newPlayer, reconnected: false };
  }

  function disconnectSocket(socketId) {
    const affected = [];
    for (const room of rooms.values()) {
      for (const player of room.players.values()) {
        if (player.socketId === socketId) {
          player.connected = false;
          room.updatedAt = Date.now();
          affected.push({ room, player });
        }
      }
    }
    return affected;
  }

  function kickPlayer(room, hostId, targetPlayerId) {
    if (room.hostId !== hostId) return { error: 'Only the host can remove players.' };
    if (targetPlayerId === hostId) return { error: 'Host cannot remove themselves.' };
    const target = room.players.get(targetPlayerId);
    if (!target) return { error: 'Player not found.' };
    room.players.delete(targetPlayerId);
    room.updatedAt = Date.now();
    return { removed: target };
  }

  function getRoom(code) {
    if (!code) return null;
    return rooms.get(String(code).toUpperCase().trim()) || null;
  }

  function getPublicRoomSummary(room) {
    return {
      code: room.code,
      name: room.name,
      gameType: room.gameType,
      status: room.status,
      playerCount: room.players.size,
      maxPlayers: room.maxPlayers,
      hasPasscode: Boolean(room.passcode),
      locked: room.locked,
      allowLateJoin: room.allowLateJoin,
    };
  }

  function getLeaderboard(room) {
    return Array.from(room.players.values())
      .map((p) => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        isHost: p.isHost,
        connected: p.connected,
        score: p.score,
        streak: p.streak,
        bestStreak: p.bestStreak,
        correctCount: p.correctCount,
        badges: p.badges.slice(),
        daubCount: p.daubs ? p.daubs.size : 0,
      }))
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        if (b.badges.length !== a.badges.length) return b.badges.length - a.badges.length;
        return a.name.localeCompare(b.name);
      });
  }

  function serializeRoomForPlayer(room, playerId) {
    const me = room.players.get(playerId) || null;
    const base = {
      code: room.code,
      name: room.name,
      gameType: room.gameType,
      status: room.status,
      hostId: room.hostId,
      maxPlayers: room.maxPlayers,
      hasPasscode: Boolean(room.passcode),
      locked: room.locked,
      allowLateJoin: room.allowLateJoin,
      playerCount: room.players.size,
      leaderboard: getLeaderboard(room),
      me: me
        ? {
            id: me.id,
            name: me.name,
            avatar: me.avatar,
            isHost: me.isHost,
            score: me.score,
            streak: me.streak,
            used5050: Boolean(me.used5050),
            tickets: me.tickets,
            daubs: Array.from(me.daubs || []),
            badges: me.badges,
            bogeyCount: me.bogeyCount,
          }
        : null,
    };

    if (room.gameType === 'housie' && room.housie) {
      base.housie = {
        rules: room.housie.rules,
        calledNumbers: room.housie.calledNumbers,
        remainingCount: Math.max(0, 90 - room.housie.calledNumbers.length),
        lastCalled: room.housie.lastCalled,
        autoCallActive: room.housie.autoCallActive,
        claims: room.housie.claims,
        claimedPrizeIds: Array.from(room.housie.claimedPrizeIds),
        prizeDefinitions: PRIZE_DEFINITIONS,
      };
    }

    if (room.gameType === 'trivia' && room.trivia) {
      const t = room.trivia;
      const currentQ = t.currentIndex >= 0 && t.currentIndex < t.questions.length ? t.questions[t.currentIndex] : null;
      const myAnswer = playerId ? t.answers.get(playerId) : null;
      base.trivia = {
        rules: t.rules,
        phase: t.phase,
        currentIndex: t.currentIndex,
        totalQuestions: t.questions.length || t.rules.questionCount,
        questionEndsAt: t.questionEndsAt,
        answeredCount: t.answers.size,
        myAnswer: myAnswer
          ? {
              optionIndex: myAnswer.optionIndex,
              correct: t.phase === 'reveal' ? myAnswer.correct : null,
              pointsGained: t.phase === 'reveal' ? myAnswer.pointsGained : null,
            }
          : null,
        currentQuestion: currentQ
          ? {
              id: currentQ.id,
              category: currentQ.category,
              q: currentQ.q,
              options: currentQ.options,
              // Only expose correct answer during reveal
              answer: t.phase === 'reveal' ? currentQ.answer : null,
            }
          : null,
        lastReveal: t.phase === 'reveal' ? t.lastReveal : null,
      };
    }

    return base;
  }

  function clearRoomTimers(room) {
    if (room.housie && room.housie.autoCallTimer) {
      clearInterval(room.housie.autoCallTimer);
      room.housie.autoCallTimer = null;
      room.housie.autoCallActive = false;
    }
    if (room.trivia && room.trivia.phaseTimer) {
      clearTimeout(room.trivia.phaseTimer);
      room.trivia.phaseTimer = null;
    }
  }

  function deleteRoom(code) {
    const room = rooms.get(code);
    if (!room) return;
    clearRoomTimers(room);
    rooms.delete(code);
  }

  function cleanupStaleRooms() {
    const cutoff = Date.now() - STALE_ROOM_MS;
    for (const [code, room] of rooms.entries()) {
      const anyConnected = Array.from(room.players.values()).some((p) => p.connected);
      if (room.updatedAt < cutoff && !anyConnected) {
        deleteRoom(code);
      }
    }
  }

  function getStats() {
    let totalPlayers = 0;
    for (const room of rooms.values()) {
      totalPlayers += room.players.size;
    }
    return {
      activeRooms: rooms.size,
      totalPlayers,
      maxRooms: MAX_ACTIVE_ROOMS,
    };
  }

  // Periodic garbage collection every 15 minutes
  const gcInterval = setInterval(cleanupStaleRooms, 15 * 60 * 1000);
  if (gcInterval.unref) gcInterval.unref();

  return {
    AVATAR_EMOJIS,
    createRoom,
    joinRoom,
    disconnectSocket,
    kickPlayer,
    getRoom,
    getPublicRoomSummary,
    getLeaderboard,
    serializeRoomForPlayer,
    clearRoomTimers,
    deleteRoom,
    cleanupStaleRooms,
    getStats,
    resetHousieDeck: createNumberDeck,
  };
}

module.exports = {
  createRoomManager,
  cleanText,
  AVATAR_EMOJIS,
};
