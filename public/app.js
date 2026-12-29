'use strict';

(() => {
  const socket = io({ transports: ['websocket', 'polling'], reconnectionAttempts: 12 });

  // Persistent client identity for seamless reconnection
  const PLAYER_ID_KEY = 'utsav_player_id';
  const PROFILE_KEY = 'utsav_profile';
  const LAST_ROOM_KEY = 'utsav_last_room';

  let playerId = sessionStorage.getItem(PLAYER_ID_KEY);
  if (!playerId) {
    playerId = 'p_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    sessionStorage.setItem(PLAYER_ID_KEY, playerId);
  }

  let savedProfile = { name: '', avatar: '🦁' };
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) savedProfile = { ...savedProfile, ...JSON.parse(raw) };
  } catch (_) {}

  let meta = { avatars: ['🦁', '🐯', '🐼', '🦊', '👑', '🌟'], housiePrizes: {}, triviaCategories: [], joinBaseUrl: window.location.origin };
  let state = null;
  let createGameType = 'housie';
  let autoDaub = false;
  let showPatterns = false;
  let ticketTheme = localStorage.getItem('utsav_ticket_theme') || 'classic';
  let eliminatedOptions = new Set();
  let triviaTimerHandle = null;
  let triviaEndsAt = null;
  let triviaTotalMs = 15000;
  let lastTickSecond = null;
  let announceTimer = null;
  let pingTimer = null;

  // Helpers
  const $ = (id) => document.getElementById(id);
  const esc = (str) =>
    String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  function showToast(message, type = 'info', duration = 3200) {
    const container = $('toastContainer');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateX(20px)';
      el.style.transition = 'all 0.25s';
      setTimeout(() => el.remove(), 260);
    }, duration);
  }

  function showView(viewId) {
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    const target = $(viewId);
    if (target) target.classList.add('active');

    const inRoom = ['viewLobby', 'viewHousie', 'viewTrivia', 'viewResults'].includes(viewId);
    $('roomBadge').hidden = !inRoom || !state;
    $('leaveRoomBtn').hidden = !inRoom || !state;
    $('tvModeBtn').hidden = !inRoom || !state;
    $('reactionDock').hidden = !inRoom || !state;
  }

  function getJoinUrl(code) {
    const base = (meta && meta.joinBaseUrl) ? meta.joinBaseUrl : window.location.origin;
    return `${base}/?room=${code}`;
  }

  function getQrUrl(code) {
    return `/api/qr/${encodeURIComponent(code)}`;
  }

  function openQrModal() {
    if (!state) return;
    const url = getJoinUrl(state.code);
    $('qrModalRoomName').textContent = state.name;
    $('qrModalCode').textContent = state.code;
    $('qrModalUrl').textContent = url;
    $('qrModalImg').src = `${getQrUrl(state.code)}?t=${Date.now()}`;
    $('qrModal').hidden = false;
  }

  function showAnnouncement(message) {
    const banner = $('announceBanner');
    $('announceText').textContent = message;
    banner.hidden = false;
    UtsavSound.winFanfare();
    clearTimeout(announceTimer);
    announceTimer = setTimeout(() => {
      banner.hidden = true;
    }, 5200);
  }

  function startPingMonitor() {
    if (pingTimer) clearInterval(pingTimer);
    const measure = () => {
      if (!socket.connected) return;
      const start = performance.now();
      socket.emit('net:ping', () => {
        const ms = Math.max(1, Math.round(performance.now() - start));
        const el = $('headerPing');
        if (!el) return;
        const dot = ms < 80 ? '🟢' : ms < 180 ? '🟡' : '🔴';
        el.textContent = `${dot} ${ms}ms`;
        el.className = `pill-ping ${ms < 80 ? '' : ms < 180 ? 'warn' : 'bad'}`;
      });
    };
    measure();
    pingTimer = setInterval(measure, 5000);
  }

  function downloadScoreboardCard() {
    if (!state) return;
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 560;
    const ctx = canvas.getContext('2d');

    // Deep luxury gradient
    const bg = ctx.createLinearGradient(0, 0, 900, 560);
    bg.addColorStop(0, '#0f1330');
    bg.addColorStop(0.5, '#1b1f4a');
    bg.addColorStop(1, '#090b1a');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 900, 560);

    // Gold border frame
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 8;
    ctx.strokeRect(20, 20, 860, 520);
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(32, 32, 836, 496);

    // Title
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('UTSAV HUB • FAMILY GAMES ARENA', 450, 78);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 42px sans-serif';
    ctx.fillText(state.name, 450, 128);

    ctx.fillStyle = '#9aa5c4';
    ctx.font = '600 20px sans-serif';
    ctx.fillText(`${state.gameType === 'housie' ? 'Housie Royale' : 'Trivia Royale'} • ${state.playerCount} Players • Room ${state.code}`, 450, 162);

    // Top 5 rankings
    const top = (state.leaderboard || []).slice(0, 5);
    const medals = ['🥇', '🥈', '🥉', '#4', '#5'];
    top.forEach((p, idx) => {
      const y = 225 + idx * 54;
      ctx.fillStyle = idx === 0 ? 'rgba(245, 158, 11, 0.24)' : 'rgba(255, 255, 255, 0.06)';
      ctx.fillRect(90, y - 32, 720, 44);
      ctx.textAlign = 'left';
      ctx.fillStyle = idx === 0 ? '#fde047' : '#ffffff';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText(`${medals[idx]}  ${p.avatar} ${p.name}`, 114, y);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#fde68a';
      ctx.fillText(`${p.score} pts`, 786, y);
    });

    ctx.textAlign = 'center';
    ctx.fillStyle = '#6e7a9e';
    ctx.font = '500 16px sans-serif';
    ctx.fillText(new Date().toLocaleString(), 450, 505);

    const a = document.createElement('a');
    a.download = `utsav-${state.code}-scoreboard.png`;
    a.href = canvas.toDataURL('image/png');
    a.click();
    showToast('Scoreboard card saved!', 'success');
  }

  function saveProfile() {
    savedProfile.name = $('playerNameInput').value.trim().slice(0, 20);
    try {
      localStorage.setItem(PROFILE_KEY, JSON.stringify(savedProfile));
    } catch (_) {}
  }

  function getDisplayName() {
    saveProfile();
    return savedProfile.name || 'Player';
  }

  function isHost() {
    return Boolean(state && state.me && state.me.id === state.hostId);
  }

  function copyText(text, successMsg = 'Copied!') {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        () => showToast(successMsg, 'success', 2000),
        () => fallbackCopy(text, successMsg)
      );
    } else {
      fallbackCopy(text, successMsg);
    }
  }

  function fallbackCopy(text, successMsg) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast(successMsg, 'success', 2000);
    } catch (_) {
      showToast('Copy failed — code is ' + text, 'error');
    }
    ta.remove();
  }

  function spawnReaction(emoji, name) {
    const layer = $('reactionsLayer');
    const el = document.createElement('div');
    el.className = 'floating-reaction';
    const leftPct = 10 + Math.random() * 80;
    el.style.left = `${leftPct}%`;
    el.innerHTML = `<span class="em">${esc(emoji)}</span><span class="nm">${esc(name)}</span>`;
    layer.appendChild(el);
    setTimeout(() => el.remove(), 2700);
  }

  // ==================== LOAD METADATA ====================
  async function loadMeta() {
    try {
      const res = await fetch('/api/meta');
      if (res.ok) meta = await res.json();
    } catch (_) {}
    try {
      const hr = await fetch('/api/health');
      if (hr.ok) {
        const hdata = await hr.json();
        const chip = $('homeRoomsChip');
        if (chip && hdata.stats) {
          chip.textContent = `🏠 ${hdata.stats.activeRooms} Active Room${hdata.stats.activeRooms === 1 ? '' : 's'}`;
        }
      }
    } catch (_) {}

    // Populate avatar picker
    const pop = $('avatarPopover');
    pop.innerHTML = meta.avatars
      .map(
        (av) =>
          `<button type="button" class="avatar-option ${av === savedProfile.avatar ? 'selected' : ''}" data-av="${av}">${av}</button>`
      )
      .join('');
    pop.querySelectorAll('.avatar-option').forEach((btn) => {
      btn.addEventListener('click', () => {
        savedProfile.avatar = btn.dataset.av;
        $('avatarPickerBtn').textContent = savedProfile.avatar;
        pop.querySelectorAll('.avatar-option').forEach((b) => b.classList.remove('selected'));
        btn.classList.add('selected');
        pop.hidden = true;
        saveProfile();
      });
    });

    // Populate Housie prizes config
    const prizeGrid = $('prizeConfigGrid');
    const prizeIds = Object.keys(meta.housiePrizes);
    prizeGrid.innerHTML = prizeIds
      .map((id) => {
        const p = meta.housiePrizes[id];
        const checked = id !== 'fullHouse2' ? 'checked' : '';
        return `
          <div class="prize-cfg-item">
            <label>
              <input type="checkbox" name="prizeEnabled" value="${id}" ${checked} ${id === 'fullHouse' ? 'disabled checked' : ''} />
              <span>${p.icon} ${esc(p.shortLabel)}</span>
            </label>
            <input type="number" name="prizePts_${id}" min="50" max="5000" step="10" value="${p.defaultPoints}" />
          </div>
        `;
      })
      .join('');

    // Populate Trivia categories
    const catSel = $('triviaCategorySelect');
    catSel.innerHTML = meta.triviaCategories
      .map((c) => `<option value="${c.id}">${c.icon} ${esc(c.label)}</option>`)
      .join('');
  }

  // ==================== NAVIGATION & HOME EVENTS ====================
  function initHome() {
    $('playerNameInput').value = savedProfile.name;
    $('avatarPickerBtn').textContent = savedProfile.avatar;

    $('avatarPickerBtn').addEventListener('click', () => {
      $('avatarPopover').hidden = !$('avatarPopover').hidden;
    });

    $('openJoinQuickBtn').addEventListener('click', () => {
      $('joinCard').scrollIntoView({ behavior: 'smooth', block: 'center' });
      $('joinCodeInput').focus();
    });

    document.querySelectorAll('[data-host-game]').forEach((btn) => {
      btn.addEventListener('click', () => {
        createGameType = btn.dataset.hostGame === 'trivia' ? 'trivia' : 'housie';
        const isHousie = createGameType === 'housie';
        $('createGameEyebrow').textContent = isHousie ? 'HOST GAME 1 OF 2' : 'HOST GAME 2 OF 2';
        $('createGameTitle').textContent = isHousie ? 'Host Housie Royale' : 'Host Trivia Royale';
        $('housieRulesCard').hidden = !isHousie;
        $('triviaRulesCard').hidden = isHousie;
        if (!$('roomNameInput').value.trim()) {
          const n = getDisplayName();
          $('roomNameInput').value = isHousie ? `${n}'s Housie Night` : `${n}'s Trivia Show`;
        }
        showView('viewCreate');
      });
    });

    $('backFromCreateBtn').addEventListener('click', () => showView('viewHome'));

    $('maxPlayersInput').addEventListener('input', (e) => {
      $('maxPlayersVal').textContent = e.target.value;
    });

    // Create Room Submit
    $('createRoomForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const payload = {
        playerId,
        hostName: getDisplayName(),
        hostAvatar: savedProfile.avatar,
        roomName: $('roomNameInput').value.trim(),
        gameType: createGameType,
        maxPlayers: Number($('maxPlayersInput').value),
        passcode: $('roomPasscodeInput').value.trim(),
        allowLateJoin: $('allowLateJoinInput').checked,
        rules: {},
      };

      if (createGameType === 'housie') {
        const enabledPrizes = ['fullHouse'];
        document.querySelectorAll('input[name="prizeEnabled"]:checked').forEach((cb) => {
          if (!enabledPrizes.includes(cb.value)) enabledPrizes.push(cb.value);
        });
        const prizePoints = {};
        Object.keys(meta.housiePrizes).forEach((id) => {
          const inp = document.querySelector(`input[name="prizePts_${id}"]`);
          if (inp) prizePoints[id] = Number(inp.value);
        });
        payload.rules = {
          ticketsPerPlayer: Number($('ticketsPerPlayerSelect').value),
          autoCallSeconds: Number($('autoCallSelect').value),
          allowAutoDaub: $('allowAutoDaubInput').checked,
          bogeyPenalty: Number($('bogeyPenaltySelect').value),
          enabledPrizes,
          prizePoints,
        };
      } else {
        payload.rules = {
          category: $('triviaCategorySelect').value,
          questionCount: Number($('triviaCountSelect').value),
          timerSeconds: Number($('triviaTimerSelect').value),
          streakBonus: $('triviaStreakInput').checked,
        };
      }

      socket.emit('room:create', payload, (res) => {
        if (!res || res.error) {
          showToast(res?.error || 'Could not create room.', 'error');
          return;
        }
        state = res.state;
        sessionStorage.setItem(LAST_ROOM_KEY, state.code);
        window.history.replaceState({}, '', `?room=${state.code}`);
        UtsavSound.joinChime();
        renderCurrentState();
        showToast(`Room ${state.code} is ready! Share the code with family.`, 'success');
      });
    });

    // Join Room Submit
    $('joinForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const code = $('joinCodeInput').value.trim().toUpperCase();
      if (code.length < 4) {
        showToast('Please enter a valid 6-letter room code.', 'error');
        return;
      }
      joinRoomRequest(code, $('joinPasscodeInput').value.trim());
    });

    // Header Buttons
    $('soundToggleBtn').addEventListener('click', () => {
      const muted = UtsavSound.toggleMute();
      $('soundToggleBtn').textContent = muted ? '🔇' : '🔊';
      showToast(muted ? 'Sound muted' : 'Sound on', 'info', 1500);
    });

    $('copyInviteBtn').addEventListener('click', () => {
      if (!state) return;
      copyText(getJoinUrl(state.code), `Invite link copied! Code: ${state.code}`);
    });

    $('openQrBtn').addEventListener('click', openQrModal);
    $('closeQrModalBtn').addEventListener('click', () => { $('qrModal').hidden = true; });
    $('qrModal').addEventListener('click', (e) => {
      if (e.target === $('qrModal')) $('qrModal').hidden = true;
    });
    $('qrCopyLinkBtn').addEventListener('click', () => {
      if (state) copyText(getJoinUrl(state.code), 'Invite link copied!');
    });
    $('qrDownloadBtn').addEventListener('click', () => {
      if (!state) return;
      const a = document.createElement('a');
      a.href = getQrUrl(state.code);
      a.download = `utsav-room-${state.code}-qr.svg`;
      a.click();
      showToast('QR code saved!', 'success');
    });

    $('tvModeBtn').addEventListener('click', () => {
      const on = document.body.classList.toggle('tv-mode');
      $('tvModeBtn').textContent = on ? '📱' : '📺';
      showToast(on ? 'TV / Projector Mode ON' : 'Normal Mode', 'info', 1600);
    });

    $('leaveRoomBtn').addEventListener('click', () => {
      socket.emit('room:leave', () => {
        stopTriviaTimer();
        state = null;
        sessionStorage.removeItem(LAST_ROOM_KEY);
        window.history.replaceState({}, '', '/');
        showView('viewHome');
      });
    });

    $('brandBtn').addEventListener('click', () => {
      if (!state) showView('viewHome');
    });

    // Reaction Dock
    document.querySelectorAll('#reactionDock button').forEach((btn) => {
      btn.addEventListener('click', () => {
        socket.emit('room:reaction', { emoji: btn.dataset.emoji });
      });
    });
  }

  function joinRoomRequest(code, passcode = '') {
    socket.emit(
      'room:join',
      {
        code,
        passcode,
        playerId,
        name: getDisplayName(),
        avatar: savedProfile.avatar,
      },
      (res) => {
        if (!res || res.error) {
          showToast(res?.error || 'Could not join room.', 'error');
          if (res?.requiresPasscode) $('joinPasscodeInput').focus();
          return;
        }
        state = res.state;
        sessionStorage.setItem(LAST_ROOM_KEY, state.code);
        window.history.replaceState({}, '', `?room=${state.code}`);
        UtsavSound.joinChime();
        renderCurrentState();
        showToast(res.reconnected ? 'Welcome back! Reconnected cleanly.' : `Joined ${state.name}!`, 'success');
      }
    );
  }

  // ==================== HEADER & SHARED RENDERING ====================
  function updateHeader() {
    if (!state) return;
    $('headerRoomCode').textContent = state.code;
    $('headerPlayerCount').textContent = `${state.playerCount}/${state.maxPlayers}`;
  }

  function renderLeaderboardInto(el, list) {
    if (!el) return;
    if (!list || list.length === 0) {
      el.innerHTML = '<div class="empty-note">Waiting for players...</div>';
      return;
    }
    el.innerHTML = list
      .map((p, i) => {
        const rankIcon = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : i + 1;
        const isMe = state?.me && p.id === state.me.id;
        return `
          <div class="lb-row ${isMe ? 'me' : ''}">
            <span class="lb-rank">${rankIcon}</span>
            <span>${esc(p.avatar)}</span>
            <span class="lb-name">${esc(p.name)}${p.isHost ? ' 👑' : ''}${p.connected ? '' : ' <small style="opacity:.5">(away)</small>'}</span>
            <span class="lb-score">${p.score}</span>
          </div>
        `;
      })
      .join('');
  }

  function renderCurrentState() {
    if (!state) return showView('viewHome');
    updateHeader();

    if (state.status === 'lobby') {
      renderLobby();
      showView('viewLobby');
    } else if (state.status === 'finished') {
      renderResults();
      showView('viewResults');
    } else if (state.gameType === 'housie') {
      renderHousie();
      showView('viewHousie');
    } else {
      renderTrivia();
      showView('viewTrivia');
    }
  }

  // ==================== LOBBY VIEW ====================
  function renderLobby() {
    const isHousie = state.gameType === 'housie';
    $('lobbyGameTag').textContent = isHousie ? '🎱 HOUSIE ROYALE' : '🏆 TRIVIA ROYALE';
    $('lobbyRoomName').textContent = state.name;
    $('lobbyRoomCode').textContent = state.code;
    $('lobbyPlayerCount').textContent = `${state.playerCount} / ${state.maxPlayers}`;
    $('lobbyQrImg').src = getQrUrl(state.code);

    const chips = [
      `👥 Limit: ${state.maxPlayers}`,
      state.hasPasscode ? '🔑 Passcode Protected' : '🌐 Open Code Entry',
      state.allowLateJoin ? '✅ Late Join On' : '🚫 Late Join Off',
    ];
    if (isHousie && state.housie) {
      chips.push(`🎫 ${state.housie.rules.ticketsPerPlayer} Ticket${state.housie.rules.ticketsPerPlayer > 1 ? 's' : ''}`);
      chips.push(state.housie.rules.autoCallSeconds ? `⏱ Auto ${state.housie.rules.autoCallSeconds}s` : '🎯 Manual Caller');
      chips.push(`🏅 ${state.housie.rules.enabledPrizes.length} Prizes`);
    } else if (state.trivia) {
      chips.push(`❓ ${state.trivia.rules.questionCount} Questions`);
      chips.push(`⏱ ${state.trivia.rules.timerSeconds}s Timer`);
    }
    $('lobbyRulesSummary').innerHTML = chips.map((c) => `<span class="rule-chip">${esc(c)}</span>`).join('');

    const host = isHost();
    $('hostLobbyControls').hidden = !host;
    $('guestLobbyWait').hidden = host;
    $('lockRoomBtn').textContent = state.locked ? '🔒 Room Locked (Tap to Open)' : '🔓 Room Open (Tap to Lock)';
    $('lockRoomBtn').classList.toggle('active-on', state.locked);

    $('lobbyPlayersGrid').innerHTML = state.leaderboard
      .map(
        (p) => `
          <div class="player-tile ${p.connected ? '' : 'offline'}">
            <span class="p-av">${esc(p.avatar)}</span>
            <span class="p-nm">${esc(p.name)}</span>
            ${p.isHost ? '<span class="p-host" title="Host">👑</span>' : ''}
            ${host && !p.isHost ? `<button class="kick-btn" type="button" data-kick="${esc(p.id)}" title="Remove">✕</button>` : ''}
          </div>
        `
      )
      .join('');

    $('lobbyPlayersGrid').querySelectorAll('[data-kick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        socket.emit('room:kick', { targetPlayerId: btn.dataset.kick }, (res) => {
          if (res?.error) showToast(res.error, 'error');
        });
      });
    });
  }

  function initLobbyEvents() {
    $('lobbyCopyCodeBtn').addEventListener('click', () => {
      if (state) copyText(state.code, `Room code ${state.code} copied!`);
    });
    $('lobbyCopyLinkBtn').addEventListener('click', () => {
      if (state) copyText(getJoinUrl(state.code), 'Invite link copied!');
    });
    $('lobbyShowQrBtn').addEventListener('click', openQrModal);
    $('lobbyQrClick').addEventListener('click', openQrModal);
    $('lockRoomBtn').addEventListener('click', () => {
      if (!state) return;
      socket.emit('room:toggleLock', { locked: !state.locked }, (res) => {
        if (res?.error) showToast(res.error, 'error');
        else {
          state.locked = res.locked;
          renderLobby();
        }
      });
    });
    $('startGameBtn').addEventListener('click', () => {
      socket.emit('game:start', (res) => {
        if (res?.error) showToast(res.error, 'error');
      });
    });
  }

  // ==================== HOUSIE ROYALE ====================
  function getCalledSet() {
    return new Set(state?.housie?.calledNumbers || []);
  }

  function getDaubSet() {
    return new Set(state?.me?.daubs || []);
  }

  function checkLocalPatternReady(ticket, prizeId, calledSet) {
    const { grid } = ticket;
    const rowNums = (r) => grid[r].filter((n) => n !== null);
    const allIn = (arr) => arr.length > 0 && arr.every((n) => calledSet.has(n));
    switch (prizeId) {
      case 'early5':
        return ticket.numbers.filter((n) => calledSet.has(n)).length >= 5;
      case 'topLine':
        return allIn(rowNums(0));
      case 'middleLine':
        return allIn(rowNums(1));
      case 'bottomLine':
        return allIn(rowNums(2));
      case 'diagonal': {
        const d = ticket.diagonals;
        return Boolean(d && (allIn(d.main) || allIn(d.anti)));
      }
      case 'corners': {
        const r0 = rowNums(0);
        const r2 = rowNums(2);
        return allIn([r0[0], r0[r0.length - 1], r2[0], r2[r2.length - 1]]);
      }
      case 'fullHouse':
      case 'fullHouse2':
        return allIn(ticket.numbers);
      default:
        return false;
    }
  }

  function renderHousie() {
    const h = state.housie;
    if (!h) return;
    const calledSet = getCalledSet();
    const daubSet = getDaubSet();
    const host = isHost();

    // Caller Orb & Progress (skip overwriting number while tumble spin is active)
    if (!tumbleActive) {
      $('callerOrbNumber').textContent = h.lastCalled ?? '--';
    }
    $('calledCountText').textContent = `${h.calledNumbers.length} / 90 called`;
    $('remainingCountText').textContent = `${h.remainingCount} left`;
    $('boardCalledBadge').textContent = `${h.calledNumbers.length} called`;

    const recent = h.calledNumbers.slice(-6).reverse();
    $('recentBalls').innerHTML = recent.map((n) => `<span class="recent-ball">${n}</span>`).join('');

    // Host Controls
    $('housieHostBar').hidden = !host;
    $('autoCallToggleBtn').textContent = h.autoCallActive ? '⏸ Pause' : '▶ Auto';
    $('autoCallToggleBtn').classList.toggle('active-on', h.autoCallActive);
    if (h.rules.autoCallSeconds) {
      $('autoCallSpeedLive').value = String(h.rules.autoCallSeconds);
    }
    $('voiceToggleBtn').textContent = UtsavSound.isVoiceEnabled() ? '🗣️' : '🤐';

    // Auto-Pop & Utility buttons
    $('autoDaubToggleBtn').hidden = !h.rules.allowAutoDaub;
    $('autoDaubToggleBtn').textContent = autoDaub ? 'Auto-Pop: On ✨' : 'Auto-Pop: Off';
    $('autoDaubToggleBtn').classList.toggle('active-on', autoDaub);
    $('diagHintToggleBtn').classList.toggle('active-on', showPatterns);
    $('announcePromptBtn').hidden = !host;
    document.querySelectorAll('#ticketThemePills .theme-dot').forEach((d) => {
      d.classList.toggle('active', d.dataset.theme === ticketTheme);
    });

    // Prize Strip
    renderHousiePrizes(calledSet);

    // Tickets
    renderHousieTickets(calledSet, daubSet);

    // 1-90 Board
    let boardHtml = '';
    for (let n = 1; n <= 90; n++) {
      const cls = n === h.lastCalled ? 'latest' : calledSet.has(n) ? 'called' : '';
      boardHtml += `<div class="board-num ${cls}" data-bnum="${n}">${n}</div>`;
    }
    $('housieBoard').innerHTML = boardHtml;

    // Nickname History Ribbon (last 10 balls)
    const histEl = $('housieHistoryRibbon');
    if (histEl) {
      const hist = h.calledNumbers.slice(-10).reverse();
      const nickMap = meta.numberNicknames || {};
      histEl.innerHTML = hist.length
        ? hist.map((n) => `<span class="hist-chip"><strong>#${n}</strong>${nickMap[n] ? ` · ${esc(nickMap[n])}` : ''}</span>`).join('')
        : '<span class="hist-chip">Called numbers &amp; fun nicknames will appear here</span>';
    }

    // Sidebar
    $('housiePlayerCount').textContent = state.playerCount;
    renderLeaderboardInto($('housieLeaderboard'), state.leaderboard);
    renderClaimsFeed();
  }

  function getBestProgress(ticket, prizeId, calledSet) {
    const { grid } = ticket;
    const rowNums = (r) => grid[r].filter((n) => n !== null);
    const hitCount = (arr) => arr.filter((n) => calledSet.has(n)).length;
    switch (prizeId) {
      case 'early5':
        return { have: Math.min(5, hitCount(ticket.numbers)), need: 5 };
      case 'topLine':
        return { have: hitCount(rowNums(0)), need: 5 };
      case 'middleLine':
        return { have: hitCount(rowNums(1)), need: 5 };
      case 'bottomLine':
        return { have: hitCount(rowNums(2)), need: 5 };
      case 'diagonal': {
        const d = ticket.diagonals;
        if (!d) return { have: 0, need: 3 };
        return { have: Math.max(hitCount(d.main), hitCount(d.anti)), need: 3 };
      }
      case 'corners': {
        const r0 = rowNums(0);
        const r2 = rowNums(2);
        return { have: hitCount([r0[0], r0[r0.length - 1], r2[0], r2[r2.length - 1]]), need: 4 };
      }
      case 'fullHouse':
      case 'fullHouse2':
        return { have: hitCount(ticket.numbers), need: 15 };
      default:
        return { have: 0, need: 5 };
    }
  }

  function renderHousiePrizes(calledSet) {
    const h = state.housie;
    const claimedSet = new Set(h.claimedPrizeIds || []);
    const myTickets = state.me?.tickets || [];

    $('housiePrizesStrip').innerHTML = h.rules.enabledPrizes
      .map((prizeId) => {
        const def = h.prizeDefinitions[prizeId];
        const pts = h.rules.prizePoints[prizeId] || def.defaultPoints;
        const claimed = claimedSet.has(prizeId);
        const claimRec = h.claims.find((c) => c.prizeId === prizeId);
        const canClaim =
          !claimed &&
          (prizeId !== 'fullHouse2' || claimedSet.has('fullHouse')) &&
          myTickets.some((t) => checkLocalPatternReady(t, prizeId, calledSet));

        let leftCount = 99;
        let progText = '';
        if (!claimed && myTickets.length > 0 && !canClaim) {
          for (const t of myTickets) {
            const p = getBestProgress(t, prizeId, calledSet);
            const left = p.need - p.have;
            if (left < leftCount) {
              leftCount = left;
              progText = `${p.have}/${p.need}`;
            }
          }
        }
        const almost = !claimed && !canClaim && leftCount === 1;

        return `
          <button type="button" class="prize-btn ${claimed ? 'claimed' : canClaim ? 'ready' : almost ? 'almost' : ''}" data-claim="${prizeId}" ${claimed ? 'disabled' : ''} title="${esc(def.description)}">
            <span>${def.icon}</span>
            <span>${esc(def.shortLabel)}</span>
            ${
              claimed && claimRec
                ? `<span class="winner-tag">${esc(claimRec.playerName)}</span>`
                : almost
                  ? `<span class="near-badge">1 LEFT!</span>`
                  : `<span class="pts">${canClaim ? 'CLAIM!' : '+' + pts}${progText && !canClaim ? ` · ${progText}` : ''}</span>`
            }
          </button>
        `;
      })
      .join('');

    $('housiePrizesStrip').querySelectorAll('[data-claim]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const prizeId = btn.dataset.claim;
        socket.emit('housie:claimPrize', { prizeId }, (res) => {
          if (!res || !res.ok) {
            showToast(res?.error || 'Not ready yet!', 'error');
            UtsavSound.wrong();
          }
        });
      });
    });
  }

  function renderHousieTickets(calledSet, daubSet) {
    const tickets = state.me?.tickets || [];
    if (tickets.length === 0) {
      $('ticketsContainer').innerHTML = '<div class="glass-card" style="padding:20px;text-align:center;">Waiting for tickets...</div>';
      return;
    }

    $('ticketsContainer').innerHTML = tickets
      .map((ticket, idx) => {
        const diagNums = new Set([...(ticket.diagonals?.main || []), ...(ticket.diagonals?.anti || [])]);
        const r0 = ticket.grid[0].filter((n) => n !== null);
        const r2 = ticket.grid[2].filter((n) => n !== null);
        const cornerNums = new Set([r0[0], r0[r0.length - 1], r2[0], r2[r2.length - 1]]);
        const poppedCount = ticket.numbers.filter((n) => daubSet.has(n)).length;
        const cells = ticket.grid
          .flat()
          .map((n) => {
            if (n === null) return '<div class="t-cell empty"></div>';
            const isDaubed = daubSet.has(n);
            const isCalled = calledSet.has(n);
            const isDiag = diagNums.has(n);
            const isCorner = cornerNums.has(n);
            return `<button type="button" class="t-cell filled ${isDaubed ? 'daubed' : ''} ${!isDaubed && isCalled ? 'called-hint' : ''} ${isDiag ? 'diag-mark' : ''} ${isCorner ? 'corner-mark' : ''}" data-num="${n}">${n}</button>`;
          })
          .join('');

        return `
          <div class="ticket-card theme-${esc(ticketTheme)} ${showPatterns ? 'show-patterns' : ''}">
            <div class="ticket-head">
              <span>🎫 Ticket #${idx + 1} (${esc(ticket.id)})</span>
              <span class="t-prog">${poppedCount} / 15 popped</span>
            </div>
            <div class="ticket-grid">${cells}</div>
          </div>
        `;
      })
      .join('');

    $('ticketsContainer').querySelectorAll('[data-num]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const num = Number(btn.dataset.num);
        const daubSetNow = getDaubSet();
        if (daubSetNow.has(num)) return;
        const calledNow = getCalledSet();
        if (!calledNow.has(num)) {
          showToast(`Number ${num} hasn't been called yet!`, 'error', 1800);
          return;
        }
        // Optimistic pop + localized sparkle burst + mobile haptic!
        state.me.daubs.push(num);
        UtsavSound.pop();
        if (navigator.vibrate) navigator.vibrate(20);
        const rect = btn.getBoundingClientRect();
        UtsavFX.burstAt(rect.left + rect.width / 2, rect.top + rect.height / 2, ['#fde047', '#fb7185', '#ffffff', '#f59e0b'], 18);
        btn.classList.add('daubed');
        btn.classList.remove('called-hint');
        renderHousieTickets(calledNow, getDaubSet());
        socket.emit('housie:daub', { number: num }, (res) => {
          if (res?.error) {
            showToast(res.error, 'error');
          }
        });
      });
    });
  }

  function renderClaimsFeed() {
    const claims = state?.housie?.claims || [];
    if (claims.length === 0) {
      $('housieClaimsFeed').innerHTML = '<div class="empty-note">No prizes claimed yet. Pop fast!</div>';
      return;
    }
    $('housieClaimsFeed').innerHTML = claims
      .map(
        (c) => `
          <div class="claim-item">
            <span style="font-size:1.3rem">${c.icon || '🏆'}</span>
            <div class="c-info">
              <strong>${esc(c.label)}</strong>
              <span>${esc(c.avatar)} ${esc(c.playerName)} • ball #${c.atCallCount}</span>
            </div>
            <span class="c-pts">+${c.points}</span>
          </div>
        `
      )
      .join('');
  }

  function initHousieEvents() {
    $('drawNextBtn').addEventListener('click', () => {
      socket.emit('housie:drawNext', (res) => {
        if (res?.error) showToast(res.error, 'error');
      });
    });

    $('autoCallToggleBtn').addEventListener('click', () => {
      if (!state?.housie) return;
      const speed = Number($('autoCallSpeedLive').value) || 6;
      socket.emit('housie:toggleAutoCall', { active: !state.housie.autoCallActive, seconds: speed }, (res) => {
        if (res?.error) showToast(res.error, 'error');
      });
    });

    $('autoCallSpeedLive').addEventListener('change', () => {
      if (state?.housie?.autoCallActive) {
        socket.emit('housie:toggleAutoCall', { active: true, seconds: Number($('autoCallSpeedLive').value) });
      }
    });

    $('voiceToggleBtn').addEventListener('click', () => {
      const enabled = UtsavSound.toggleVoice();
      $('voiceToggleBtn').textContent = enabled ? '🗣️' : '🤐';
      showToast(enabled ? 'Voice caller ON' : 'Voice caller OFF', 'info', 1500);
    });

    $('autoDaubToggleBtn').addEventListener('click', () => {
      autoDaub = !autoDaub;
      if (autoDaub && state?.housie && state?.me?.tickets) {
        const called = getCalledSet();
        const daubSet = getDaubSet();
        for (const t of state.me.tickets) {
          for (const n of t.numbers) {
            if (called.has(n) && !daubSet.has(n)) {
              state.me.daubs.push(n);
              socket.emit('housie:daub', { number: n });
            }
          }
        }
      }
      renderHousie();
    });

    $('toggleBoardBtn').addEventListener('click', () => {
      $('callingBoardCard').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });

    $('diagHintToggleBtn').addEventListener('click', () => {
      showPatterns = !showPatterns;
      renderHousie();
      showToast(showPatterns ? 'Gold = Diagonal • Green = Corners' : 'Pattern highlights hidden', 'info', 2000);
    });

    $('printTicketsBtn').addEventListener('click', () => {
      window.print();
    });

    $('announcePromptBtn').addEventListener('click', () => {
      const msg = window.prompt('Send a golden shoutout banner to everyone in the room:');
      if (!msg || !msg.trim()) return;
      socket.emit('room:announce', { message: msg.trim() }, (res) => {
        if (res?.error) showToast(res.error, 'error');
      });
    });

    document.querySelectorAll('#ticketThemePills .theme-dot').forEach((dot) => {
      dot.addEventListener('click', () => {
        ticketTheme = dot.dataset.theme;
        try { localStorage.setItem('utsav_ticket_theme', ticketTheme); } catch (_) {}
        renderHousie();
      });
    });
  }

  // ==================== TRIVIA ROYALE ====================
  const OPTION_SHAPES = ['▲', '◆', '●', '■'];

  function stopTriviaTimer() {
    if (triviaTimerHandle) {
      clearInterval(triviaTimerHandle);
      triviaTimerHandle = null;
    }
  }

  function startTriviaTimer(endsAt, timerSeconds) {
    stopTriviaTimer();
    triviaEndsAt = endsAt;
    triviaTotalMs = (timerSeconds || 15) * 1000;
    lastTickSecond = null;

    const update = () => {
      const remMs = Math.max(0, triviaEndsAt - Date.now());
      const remSec = Math.ceil(remMs / 1000);
      const pct = Math.max(0, Math.min(100, (remMs / triviaTotalMs) * 100));
      $('triviaTimerText').textContent = remSec;
      $('triviaTimerBar').style.width = `${pct}%`;
      const circle = $('triviaTimerCircle');
      if (circle) {
        const circumference = 163.36;
        circle.style.strokeDashoffset = String(circumference * (1 - pct / 100));
      }
      $('triviaTimerWrap').classList.toggle('urgent', remSec <= 5 && remSec > 0);
      if (remSec <= 5 && remSec > 0 && remSec !== lastTickSecond) {
        lastTickSecond = remSec;
        UtsavSound.tick();
      }
      if (remMs <= 0) stopTriviaTimer();
    };

    update();
    triviaTimerHandle = setInterval(update, 120);
  }

  function renderTrivia() {
    const t = state.trivia;
    if (!t || !t.currentQuestion) return;
    const q = t.currentQuestion;
    const host = isHost();

    $('triviaQBadge').textContent = `Question ${t.currentIndex + 1} / ${t.totalQuestions}`;
    const cat = meta.triviaCategories.find((c) => c.id === q.category);
    $('triviaCatChip').textContent = cat ? `${cat.icon} ${cat.label}` : q.category;
    $('triviaQuestionText').textContent = q.q;
    $('triviaAnsweredPill').textContent = `${t.answeredCount} / ${state.playerCount} answered`;
    const racePct = Math.min(100, Math.round((t.answeredCount / Math.max(1, state.playerCount)) * 100));
    $('triviaAnsweredBar').style.width = `${racePct}%`;
    $('triviaScoreBadge').textContent = `${state.me?.score || 0} pts`;

    const myStreak = state.me?.streak || 0;
    const streakPill = $('triviaStreakPill');
    if (streakPill) {
      if (myStreak >= 2) {
        streakPill.hidden = false;
        streakPill.textContent = myStreak >= 5 ? `👑 ${myStreak} in a row! (2×)` : myStreak >= 3 ? `🔥 ${myStreak} Streak! (1.5×)` : `🔥 ${myStreak} Streak! (1.2×)`;
      } else {
        streakPill.hidden = true;
      }
    }

    $('triviaHostControls').hidden = !host;
    $('triviaRevealBtn').hidden = t.phase !== 'question';
    $('triviaNextBtn').hidden = t.phase !== 'reveal';
    $('triviaNextBtn').textContent =
      t.currentIndex + 1 >= t.totalQuestions ? 'View Podium 🏆' : 'Next Question →';

    const mySelected = t.myAnswer ? t.myAnswer.optionIndex : null;
    const lifelineBtn = $('lifeline5050Btn');
    if (lifelineBtn) {
      lifelineBtn.disabled = Boolean(state.me?.used5050) || t.phase !== 'question' || mySelected !== null;
      lifelineBtn.textContent = state.me?.used5050 ? '50/50 Used' : '⚡ 50/50';
    }

    $('triviaOptionsGrid').innerHTML = q.options
      .map((opt, idx) => {
        let cls = '';
        if (t.phase === 'reveal' && t.lastReveal) {
          if (idx === t.lastReveal.correctIndex) cls = 'correct';
          else if (idx === mySelected) cls = 'wrong';
          else cls = 'dimmed';
        } else if (mySelected !== null) {
          cls = idx === mySelected ? 'selected' : 'dimmed';
        } else if (eliminatedOptions.has(idx)) {
          cls = 'eliminated';
        }
        return `
          <button type="button" class="t-opt-btn ${cls}" data-idx="${idx}" ${mySelected !== null || t.phase !== 'question' || eliminatedOptions.has(idx) ? 'disabled' : ''}>
            <span class="opt-shape">${OPTION_SHAPES[idx]}</span>
            <span>${esc(opt)}</span>
          </button>
        `;
      })
      .join('');

    $('triviaOptionsGrid').querySelectorAll('.t-opt-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const optionIndex = Number(btn.dataset.idx);
        t.myAnswer = { optionIndex };
        UtsavSound.pop();
        renderTrivia();
        socket.emit('trivia:submitAnswer', { optionIndex }, (res) => {
          if (res?.error) showToast(res.error, 'error');
        });
      });
    });

    // Reveal Panel
    if (t.phase === 'reveal' && t.lastReveal) {
      $('triviaRevealPanel').hidden = false;
      const rev = t.lastReveal;
      const myRes = rev.myResult || t.myAnswer;
      if (myRes && myRes.correct) {
        $('triviaMyOutcome').className = 'my-outcome win';
        $('triviaMyOutcome').textContent = `🎉 Correct! +${myRes.pointsGained} pts${myRes.streakMultiplier > 1 ? ` (🔥 ${myRes.streakMultiplier}× streak!)` : ''}`;
      } else {
        $('triviaMyOutcome').className = 'my-outcome miss';
        $('triviaMyOutcome').textContent = `Answer: ${rev.correctOption}`;
      }

      const maxVotes = Math.max(1, ...rev.optionCounts);
      $('triviaVoteBars').innerHTML = q.options
        .map((opt, idx) => {
          const count = rev.optionCounts[idx] || 0;
          const pct = Math.round((count / maxVotes) * 100);
          return `
            <div class="vote-row">
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(opt)}</span>
              <div class="vote-track"><div class="vote-fill ${idx === rev.correctIndex ? 'correct' : ''}" style="width:${pct}%"></div></div>
              <strong>${count}</strong>
            </div>
          `;
        })
        .join('');
    } else {
      $('triviaRevealPanel').hidden = true;
    }

    if (t.phase === 'question' && t.questionEndsAt) {
      startTriviaTimer(t.questionEndsAt, t.rules.timerSeconds);
    } else {
      stopTriviaTimer();
    }

    renderLeaderboardInto($('triviaLeaderboard'), state.leaderboard);
  }

  function initTriviaEvents() {
    $('triviaRevealBtn').addEventListener('click', () => {
      socket.emit('trivia:revealNow');
    });
    $('triviaNextBtn').addEventListener('click', () => {
      socket.emit('trivia:nextQuestion');
    });
    $('lifeline5050Btn').addEventListener('click', () => {
      socket.emit('trivia:use5050', (res) => {
        if (!res || res.error) {
          showToast(res?.error || 'Could not use 50/50.', 'error');
          return;
        }
        if (state?.me) state.me.used5050 = true;
        eliminatedOptions = new Set(res.removed || []);
        UtsavSound.pop();
        showToast('⚡ Two wrong answers removed!', 'success', 2000);
        renderTrivia();
      });
    });
  }

  // ==================== RESULTS / PODIUM ====================
  function renderResults() {
    stopTriviaTimer();
    const list = state.leaderboard || [];
    const top3 = [list[1], list[0], list[2]]; // visual order: 2nd, 1st, 3rd
    const classes = ['p2', 'p1', 'p3'];
    const labels = ['2nd', '1st', '3rd'];

    $('resultsTitle').textContent =
      state.gameType === 'housie' ? '🎉 Housie Royale Complete!' : '🏆 Trivia Royale Champions!';
    $('resultsSubtitle').textContent = state.name;

    $('podiumStage').innerHTML = top3
      .map((p, i) => {
        if (!p) return '';
        return `
          <div class="podium-slot ${classes[i]}">
            <div class="podium-avatar">${esc(p.avatar)}</div>
            <div class="podium-name">${esc(p.name)}</div>
            <div class="podium-pts">${p.score} pts</div>
            <div class="podium-block">${labels[i]}</div>
          </div>
        `;
      })
      .join('');

    if (state.gameType === 'housie' && state.housie?.claims?.length) {
      $('resultsClaimsSummary').hidden = false;
      $('resultsClaimsSummary').innerHTML = state.housie.claims
        .map((c) => `<span class="rule-chip">${c.icon} ${esc(c.label)}: <strong>${esc(c.playerName)}</strong></span>`)
        .join('');
    } else {
      $('resultsClaimsSummary').hidden = true;
    }

    renderLeaderboardInto($('resultsLeaderboard'), list);

    const host = isHost();
    $('resultsHostActions').hidden = !host;
    $('resultsGuestNote').hidden = host;
  }

  function initResultsEvents() {
    $('downloadCertBtn').addEventListener('click', downloadScoreboardCard);
    $('copyWhatsAppBtn').addEventListener('click', () => {
      if (!state) return;
      const top = (state.leaderboard || []).slice(0, 5);
      const medals = ['🥇', '🥈', '🥉', '4️⃣', '5️⃣'];
      const lines = [
        `🎉 *${state.name}* (${state.gameType === 'housie' ? 'Housie Royale' : 'Trivia Royale'})`,
        `👥 ${state.playerCount} Players | Room: ${state.code}`,
        '',
        ...top.map((p, i) => `${medals[i]} ${p.avatar} ${p.name} — *${p.score} pts*`),
      ];
      copyText(lines.join('\n'), 'Results summary copied for WhatsApp!');
    });
    $('playAgainBtn').addEventListener('click', () => {
      socket.emit('game:start', (res) => {
        if (res?.error) showToast(res.error, 'error');
      });
    });
    $('returnLobbyBtn').addEventListener('click', () => {
      socket.emit('game:returnToLobby', (res) => {
        if (res?.error) showToast(res.error, 'error');
      });
    });
  }

  // ==================== SOCKET EVENT LISTENERS ====================
  socket.on('room:state', (newState) => {
    state = newState;
    renderCurrentState();
  });

  socket.on('room:leaderboard', ({ leaderboard, playerCount }) => {
    if (!state) return;
    state.leaderboard = leaderboard;
    state.playerCount = playerCount;
    updateHeader();
    if (state.status === 'lobby') renderLobby();
    else if (state.gameType === 'housie') {
      $('housiePlayerCount').textContent = playerCount;
      renderLeaderboardInto($('housieLeaderboard'), leaderboard);
    } else {
      renderLeaderboardInto($('triviaLeaderboard'), leaderboard);
    }
  });

  socket.on('room:toast', ({ message, type }) => {
    showToast(message, type === 'join' ? 'success' : 'info');
  });

  socket.on('room:settings', (settings) => {
    if (!state) return;
    Object.assign(state, settings);
    if (state.status === 'lobby') renderLobby();
  });

  socket.on('room:kicked', ({ message }) => {
    showToast(message, 'error', 5000);
    state = null;
    sessionStorage.removeItem(LAST_ROOM_KEY);
    showView('viewHome');
  });

  socket.on('room:reaction', ({ emoji, name }) => {
    spawnReaction(emoji, name);
  });

  socket.on('room:announce', ({ message }) => {
    showAnnouncement(message);
  });

  let spotlightTimer = null;
  function showWinnerSpotlight(claim) {
    const el = $('winnerSpotlight');
    if (!el) return;
    $('wsIcon').textContent = claim.icon || '🏆';
    $('wsLabel').textContent = `${claim.label.toUpperCase()}!`;
    $('wsPlayer').textContent = `${claim.avatar} ${claim.playerName}`;
    $('wsPts').textContent = `+${claim.points} pts`;
    el.hidden = false;
    clearTimeout(spotlightTimer);
    spotlightTimer = setTimeout(() => { el.hidden = true; }, 3000);
  }

  // Housie Live Events
  let tumbleInterval = null;
  let tumbleActive = false;
  socket.on('housie:numberCalled', ({ number, nickname, calledCount, remainingCount }) => {
    if (!state || !state.housie) return;
    state.housie.calledNumbers.push(number);
    state.housie.lastCalled = number;
    state.housie.remainingCount = remainingCount;

    const orb = $('callerOrb');
    const orbNum = $('callerOrbNumber');
    clearInterval(tumbleInterval);
    tumbleActive = true;
    orb.classList.add('spinning');
    let ticks = 0;
    tumbleInterval = setInterval(() => {
      ticks++;
      if (ticks >= 4) {
        clearInterval(tumbleInterval);
        tumbleActive = false;
        orb.classList.remove('spinning');
        orb.classList.remove('pop-anim');
        void orb.offsetWidth;
        orb.classList.add('pop-anim');
        orbNum.textContent = number;
        UtsavSound.ballDraw();
        if (isHost()) UtsavSound.speakNumber(number, nickname);
      } else {
        orbNum.textContent = 1 + Math.floor(Math.random() * 90);
        UtsavSound.tumbleTick();
      }
    }, 65);

    $('callerNickname').textContent = nickname ? `“${nickname}”` : `Number ${number}`;

    // Optional Auto-Pop helper
    if (autoDaub && state.housie.rules.allowAutoDaub && state.me?.tickets) {
      const hasIt = state.me.tickets.some((t) => t.numbers.includes(number));
      if (hasIt && !state.me.daubs.includes(number)) {
        state.me.daubs.push(number);
        UtsavSound.pop();
        socket.emit('housie:daub', { number });
      }
    }

    renderHousie();
  });

  socket.on('housie:autoCallState', ({ active, seconds }) => {
    if (!state?.housie) return;
    state.housie.autoCallActive = active;
    if (seconds) state.housie.rules.autoCallSeconds = seconds;
    $('autoCallToggleBtn').textContent = active ? '⏸ Pause' : '▶ Auto';
    $('autoCallToggleBtn').classList.toggle('active-on', active);
  });

  socket.on('housie:prizeClaimed', ({ claim, claimedPrizeIds, leaderboard }) => {
    if (!state?.housie) return;
    state.housie.claims.unshift(claim);
    state.housie.claimedPrizeIds = claimedPrizeIds;
    state.leaderboard = leaderboard;
    const meLb = leaderboard.find((p) => p.id === state.me?.id);
    if (meLb) state.me.score = meLb.score;

    if (claim.prizeId === 'fullHouse') UtsavSound.grandFanfare();
    else UtsavSound.winFanfare();
    UtsavFX.burst(claim.prizeId === 'fullHouse' ? 160 : 90);
    showWinnerSpotlight(claim);
    showToast(`${claim.icon} ${claim.playerName} won ${claim.label}! (+${claim.points} pts)`, 'success', 4500);
    renderHousie();
  });

  socket.on('housie:finished', ({ reason, leaderboard, claims }) => {
    if (!state) return;
    state.status = 'finished';
    state.leaderboard = leaderboard;
    if (state.housie) state.housie.claims = claims;
    UtsavSound.winFanfare();
    UtsavFX.burst(160);
    showToast(reason || 'Game Complete!', 'success', 4500);
    renderResults();
    showView('viewResults');
  });

  // Trivia Live Events
  socket.on('trivia:question', (payload) => {
    if (!state || !state.trivia) return;
    state.status = 'playing';
    state.playerCount = payload.playerCount;
    state.trivia.phase = 'question';
    state.trivia.currentIndex = payload.index;
    state.trivia.totalQuestions = payload.total;
    state.trivia.currentQuestion = payload.question;
    state.trivia.rules.timerSeconds = payload.timerSeconds;
    state.trivia.questionEndsAt = payload.endsAt;
    state.trivia.answeredCount = 0;
    state.trivia.myAnswer = null;
    state.trivia.lastReveal = null;
    eliminatedOptions = new Set();
    renderTrivia();
    showView('viewTrivia');
  });

  socket.on('trivia:answerCount', ({ answeredCount, playerCount }) => {
    if (!state) return;
    state.playerCount = playerCount;
    if (state.trivia) state.trivia.answeredCount = answeredCount;
    $('triviaAnsweredPill').textContent = `${answeredCount} / ${playerCount} answered`;
    const pct = Math.min(100, Math.round((answeredCount / Math.max(1, playerCount)) * 100));
    $('triviaAnsweredBar').style.width = `${pct}%`;
  });

  socket.on('trivia:reveal', (payload) => {
    if (!state || !state.trivia) return;
    state.trivia.phase = 'reveal';
    state.trivia.lastReveal = payload;
    state.trivia.answeredCount = payload.totalAnswered;
    state.leaderboard = payload.leaderboard;
    const meLb = payload.leaderboard.find((p) => p.id === state.me?.id);
    if (meLb) {
      state.me.score = meLb.score;
      state.me.streak = meLb.streak;
    }

    if (payload.myResult?.correct) {
      if ((payload.myResult.newStreak || 0) >= 3) UtsavSound.streakUp();
      else UtsavSound.correct();
      UtsavFX.burst(payload.myResult.newStreak >= 3 ? 95 : 55);
    } else {
      UtsavSound.wrong();
    }
    renderTrivia();
  });

  socket.on('trivia:podium', ({ leaderboard }) => {
    if (!state) return;
    state.status = 'finished';
    state.leaderboard = leaderboard;
    UtsavSound.winFanfare();
    UtsavFX.burst(180);
    renderResults();
    showView('viewResults');
  });

  // Seamless reconnect on network drop
  socket.on('connect', () => {
    startPingMonitor();
    const lastRoom = sessionStorage.getItem(LAST_ROOM_KEY);
    if (lastRoom && !state) {
      socket.emit(
        'room:join',
        {
          code: lastRoom,
          playerId,
          name: getDisplayName(),
          avatar: savedProfile.avatar,
        },
        (res) => {
          if (res?.ok && res.state) {
            state = res.state;
            renderCurrentState();
          }
        }
      );
    }
  });

  // ==================== BOOT ====================
  async function boot() {
    await loadMeta();
    initHome();
    initLobbyEvents();
    initHousieEvents();
    initTriviaEvents();
    initResultsEvents();

    // Host Spacebar shortcut to draw next Housie number on desktop/TV nights
    document.addEventListener('keydown', (e) => {
      if (e.code !== 'Space' || !state || state.gameType !== 'housie' || state.status !== 'playing' || !isHost()) return;
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (['input', 'textarea', 'select', 'button'].includes(tag)) return;
      e.preventDefault();
      socket.emit('housie:drawNext', (res) => {
        if (res?.error) showToast(res.error, 'error');
      });
    });

    // Check URL ?room=XXXXXX for instant invite link fill
    const params = new URLSearchParams(window.location.search);
    const urlRoom = params.get('room');
    if (urlRoom) {
      $('joinCodeInput').value = urlRoom.toUpperCase().slice(0, 6);
      setTimeout(() => {
        $('joinCard').scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 250);
    }
  }

  boot();
})();
