const crypto = require('crypto');
const QRCode = require('qrcode');
const { WW_ROLES, PLAYER_COLORS, getRecommendedSetup, buildRoleDeck } = require('./werewolfData');

function sanitizePhoto(photo) {
  if (typeof photo !== 'string') return null;
  if (!photo.startsWith('data:image/')) return null;
  if (photo.length > 220000) return null;
  return photo;
}

function isHuntingWolf(role) {
  return role === 'werewolf' || role === 'wolfcub';
}

function isEvilTeam(role) {
  return role === 'werewolf' || role === 'wolfcub' || role === 'minion';
}

function attachWerewolfServer(io, { getLocalIpAddress, port }) {
  const nsp = io.of('/werewolf');
  const rooms = new Map();

  function generateCode() {
    let code;
    let tries = 0;
    do {
      code = String(Math.floor(1000 + Math.random() * 9000));
      tries++;
    } while (rooms.has(code) && tries < 100);
    return code;
  }

  function buildJoinUrl(reqHost, code, protocol = 'http:') {
    const cleanProto = protocol === 'https:' ? 'https:' : 'http:';
    const ip = getLocalIpAddress();
    if (reqHost && !reqHost.includes('localhost') && !reqHost.includes('127.0.0.1')) {
      return `${cleanProto}//${reqHost}/werewolf.html?code=${code}`;
    }
    return `http://${ip}:${port}/werewolf.html?code=${code}`;
  }

  function addLog(room, tag, message) {
    room.logs.unshift({
      id: crypto.randomUUID(),
      tag,
      message,
      time: new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    });
    if (room.logs.length > 80) room.logs.pop();
  }

  function getAlivePlayers(room) {
    return room.players.filter((p) => p.alive);
  }

  function checkWinner(room) {
    const alive = getAlivePlayers(room);
    const huntingWolves = alive.filter((p) => isHuntingWolf(p.role)).length;
    const goodPlayers = alive.filter((p) => !isEvilTeam(p.role)).length;
    if (huntingWolves === 0) return 'village';
    if (huntingWolves >= goodPlayers) return 'wolf';
    return null;
  }

  function getNightStepsOrder(room) {
    const steps = ['werewolf'];
    if (room.config.guard) steps.push('guard');
    if (room.config.seer) steps.push('seer');
    if (room.config.spellcaster) steps.push('spellcaster');
    return steps;
  }

  function getPublicState(room) {
    const revealAll = room.phase === 'game_over';
    const silencedPlayer = room.silencedPlayerId
      ? room.players.find((p) => p.id === room.silencedPlayerId)
      : null;

    return {
      code: room.code,
      phase: room.phase,
      nightNumber: room.nightNumber,
      nightStep: room.nightStep,
      wolfDoubleKillTonight: room.wolfDoubleKillTonight,
      wolfDoubleKillNextNight: room.wolfDoubleKillNextNight,
      silencedPlayer: silencedPlayer
        ? { id: silencedPlayer.id, name: silencedPlayer.name, photo: silencedPlayer.photo, accentColor: silencedPlayer.accentColor }
        : null,
      config: room.config,
      players: room.players.map((p, idx) => ({
        id: p.id,
        seatNumber: idx + 1,
        name: p.name,
        photo: p.photo,
        accentColor: p.accentColor,
        connected: p.connected,
        alive: p.alive,
        silenced: p.id === room.silencedPlayerId,
        role: revealAll ? p.role : null,
        roleInfo: revealAll && p.role ? WW_ROLES[p.role] : null
      })),
      lastNightReport: room.lastNightReport,
      lastVoteReport: room.lastVoteReport,
      pendingHunterId: room.pendingHunterId,
      pendingHunterName: room.pendingHunterId
        ? room.players.find((p) => p.id === room.pendingHunterId)?.name || ''
        : null,
      winner: room.winner,
      winnerName: room.winnerName || null
    };
  }

  function sendHostMonitorData(room) {
    if (!room.hostSocketId) return;
    nsp.to(room.hostSocketId).emit('ww:host_monitor', {
      roles: room.players.map((p) => ({
        id: p.id,
        name: p.name,
        role: p.role,
        roleInfo: p.role ? WW_ROLES[p.role] : null,
        alive: p.alive
      })),
      nightActions: room.nightActions,
      lastProtectedId: room.lastProtectedId,
      wolfKillLimit: room.wolfDoubleKillTonight ? 2 : 1,
      logs: room.logs
    });
  }

  function sendPrivateCardToPlayer(room, player) {
    if (!player.socketId || !player.role) return;
    // Pure role card info (plus packmates list for wolves/minion only)
    let knownWolves = [];
    if (isHuntingWolf(player.role) || player.role === 'minion') {
      knownWolves = room.players
        .filter((p) => isHuntingWolf(p.role) && p.id !== player.id)
        .map((p) => ({ name: p.name, roleName: WW_ROLES[p.role]?.name || 'หมาป่า' }));
    }
    nsp.to(player.socketId).emit('ww:private', {
      role: player.role,
      roleInfo: WW_ROLES[player.role],
      knownWolves
    });
  }

  function broadcastState(room) {
    nsp.to(room.code).emit('ww:state', getPublicState(room));
    sendHostMonitorData(room);
    room.players.forEach((p) => sendPrivateCardToPlayer(room, p));
  }

  function startNight(room) {
    room.phase = 'night';
    room.nightNumber += 1;
    room.lastVoteReport = null;
    room.silencedPlayerId = null;

    room.wolfDoubleKillTonight = Boolean(room.wolfDoubleKillNextNight);
    room.wolfDoubleKillNextNight = false;

    room.nightActions = {
      wolfTargetIds: [],
      guardTargetId: null,
      seerTargetId: null,
      seerResult: null,
      spellcasterTargetId: null
    };
    const steps = getNightStepsOrder(room);
    room.nightStep = steps[0];

    addLog(
      room,
      `คืนที่ ${room.nightNumber}`,
      room.wolfDoubleKillTonight
        ? 'เริ่มกลางคืน (หมาป่าโกรธแค้นจากลูกหมาป่า — กัดได้ 2 คน)'
        : 'เริ่มกลางคืน'
    );
    broadcastState(room);
  }

  function resolveNight(room) {
    const { wolfTargetIds, guardTargetId, spellcasterTargetId } = room.nightActions;

    // Guard protection rule: cannot protect the same person as the immediately previous night,
    // so we record tonight's guardTargetId as lastProtectedId for the next night only.
    room.lastProtectedId = guardTargetId || null;

    const deaths = [];
    const savedNames = [];
    let deadHunterId = null;

    for (const id of wolfTargetIds) {
      const p = room.players.find((pl) => pl.id === id);
      if (!p || !p.alive) continue;
      if (id === guardTargetId) {
        savedNames.push(p.name);
        continue;
      }
      p.alive = false;
      deaths.push({ id: p.id, name: p.name, photo: p.photo, accentColor: p.accentColor });
      if (p.role === 'hunter') deadHunterId = p.id;
    }

    if (savedNames.length > 0) {
      addLog(room, `คืนที่ ${room.nightNumber}`, `การ์ดช่วยชีวิต ${savedNames.join(', ')} ไว้ได้สำเร็จ!`);
    }

    const silenced = spellcasterTargetId
      ? room.players.find((p) => p.id === spellcasterTargetId && p.alive)
      : null;
    room.silencedPlayerId = silenced ? silenced.id : null;

    if (deaths.length === 0) {
      addLog(room, `เช้าวันที่ ${room.nightNumber}`, 'ไม่มีใครเสียชีวิตเมื่อคืน');
    } else {
      addLog(room, `เช้าวันที่ ${room.nightNumber}`, `ผู้เสียชีวิต: ${deaths.map((d) => d.name).join(', ')}`);
    }
    if (silenced) {
      addLog(room, `เช้าวันที่ ${room.nightNumber}`, `${silenced.name} ติดคำสาปใบ้ (ห้ามพูด)`);
    }

    room.lastNightReport = {
      nightNumber: room.nightNumber,
      deaths,
      peaceful: deaths.length === 0,
      wasDoubleKillNight: room.wolfDoubleKillTonight,
      silencedName: silenced ? silenced.name : null
    };
    room.nightStep = null;

    if (deadHunterId) {
      room.phase = 'hunter_shot';
      room.pendingHunterId = deadHunterId;
      room.nextPhaseAfterHunter = 'day';
      addLog(room, 'นายพราน', `${room.players.find((p) => p.id === deadHunterId)?.name} ตาย — รอเลือกยิงลาก 1 คน`);
      broadcastState(room);
      return;
    }

    const winner = checkWinner(room);
    if (winner) {
      room.winner = winner;
      room.phase = 'game_over';
      addLog(room, 'จบเกม', winner === 'village' ? 'ฝั่งชาวบ้านชนะ!' : 'ฝั่งหมาป่าชนะ!');
    } else {
      room.phase = 'day';
    }
    broadcastState(room);
  }

  function advanceNightStep(room) {
    if (room.phase !== 'night') return;
    const steps = getNightStepsOrder(room);
    const idx = steps.indexOf(room.nightStep);
    if (idx === -1 || idx + 1 >= steps.length) {
      resolveNight(room);
    } else {
      room.nightStep = steps[idx + 1];
      broadcastState(room);
    }
  }

  // ==================== SOCKET EVENTS ====================
  nsp.on('connection', (socket) => {
    socket.on('ww:host_create', async (payload, cb) => {
      try {
        const code = generateCode();
        const room = {
          code,
          hostSocketId: socket.id,
          phase: 'lobby',
          nightNumber: 0,
          nightStep: null,
          config: getRecommendedSetup(6),
          players: [],
          nightActions: {
            wolfTargetIds: [],
            guardTargetId: null,
            seerTargetId: null,
            seerResult: null,
            spellcasterTargetId: null
          },
          lastProtectedId: null,
          silencedPlayerId: null,
          wolfDoubleKillTonight: false,
          wolfDoubleKillNextNight: false,
          lastNightReport: null,
          lastVoteReport: null,
          pendingHunterId: null,
          nextPhaseAfterHunter: 'day',
          winner: null,
          winnerName: null,
          logs: [],
          createdAt: Date.now()
        };

        rooms.set(code, room);
        socket.join(code);
        socket.data.role = 'host';
        socket.data.roomCode = code;

        const joinUrl = buildJoinUrl(
          payload?.originHost || socket.handshake.headers.host,
          code,
          payload?.originProtocol
        );
        const qrDataUrl = await QRCode.toDataURL(joinUrl, {
          width: 260,
          margin: 2,
          color: { dark: '#0f172a', light: '#ffffff' }
        });

        cb?.({ ok: true, code, joinUrl, qrDataUrl, state: getPublicState(room) });
      } catch (err) {
        cb?.({ ok: false, error: 'ไม่สามารถสร้างห้อง Werewolf ได้' });
      }
    });

    socket.on('ww:host_rejoin', async ({ code, originHost, originProtocol }, cb) => {
      const room = rooms.get(String(code || '').trim());
      if (!room) return cb?.({ ok: false, error: 'ไม่พบห้องนี้แล้ว' });
      room.hostSocketId = socket.id;
      socket.join(room.code);
      socket.data.role = 'host';
      socket.data.roomCode = room.code;

      const joinUrl = buildJoinUrl(originHost || socket.handshake.headers.host, room.code, originProtocol);
      const qrDataUrl = await QRCode.toDataURL(joinUrl, {
        width: 260,
        margin: 2,
        color: { dark: '#0f172a', light: '#ffffff' }
      });

      cb?.({ ok: true, code: room.code, joinUrl, qrDataUrl, state: getPublicState(room) });
      broadcastState(room);
    });

    socket.on('ww:player_join', ({ code, name, photo, playerId }, cb) => {
      const cleanCode = String(code || '').trim();
      const room = rooms.get(cleanCode);
      if (!room) return cb?.({ ok: false, error: 'ไม่พบรหัสห้อง Werewolf นี้' });

      const safePhoto = sanitizePhoto(photo);

      if (playerId) {
        const existing = room.players.find((p) => p.id === playerId);
        if (existing) {
          existing.socketId = socket.id;
          existing.connected = true;
          if (safePhoto) existing.photo = safePhoto;
          socket.join(room.code);
          socket.data.role = 'player';
          socket.data.roomCode = room.code;
          socket.data.playerId = existing.id;
          broadcastState(room);
          return cb?.({ ok: true, playerId: existing.id, state: getPublicState(room) });
        }
      }

      if (room.phase !== 'lobby') {
        return cb?.({ ok: false, error: 'เกมกำลังเล่นอยู่ รอจบรอบนี้ก่อนนะ' });
      }

      const cleanName = String(name || '').trim().slice(0, 18);
      if (!cleanName) return cb?.({ ok: false, error: 'กรุณาใส่ชื่อเล่นก่อนเข้าห้อง' });
      if (room.players.some((p) => p.name.toLowerCase() === cleanName.toLowerCase())) {
        return cb?.({ ok: false, error: 'ชื่อนี้มีคนใช้แล้ว กรุณาใช้ชื่ออื่น' });
      }

      const player = {
        id: crypto.randomUUID(),
        socketId: socket.id,
        name: cleanName,
        photo: safePhoto,
        accentColor: PLAYER_COLORS[room.players.length % PLAYER_COLORS.length],
        connected: true,
        alive: true,
        role: null
      };

      room.players.push(player);
      socket.join(room.code);
      socket.data.role = 'player';
      socket.data.roomCode = room.code;
      socket.data.playerId = player.id;

      nsp.to(room.code).emit('ww:toast', { message: `${player.name} เข้าหมู่บ้านแล้ว` });
      broadcastState(room);
      cb?.({ ok: true, playerId: player.id, state: getPublicState(room) });
    });

    socket.on('ww:host_config', ({ code, config }) => {
      const room = rooms.get(code);
      if (!room || room.hostSocketId !== socket.id || room.phase !== 'lobby') return;
      room.config = {
        werewolf: Math.max(1, Math.min(4, Number(config?.werewolf) || 1)),
        villager: Math.max(0, Math.min(12, Number(config?.villager) || 0)),
        wolfcub: Boolean(config?.wolfcub),
        minion: Boolean(config?.minion),
        seer: Boolean(config?.seer),
        guard: Boolean(config?.guard),
        spellcaster: Boolean(config?.spellcaster),
        hunter: Boolean(config?.hunter),
        fool: Boolean(config?.fool)
      };
      broadcastState(room);
    });

    socket.on('ww:host_kick', ({ code, playerId }) => {
      const room = rooms.get(code);
      if (!room || room.hostSocketId !== socket.id) return;
      const idx = room.players.findIndex((p) => p.id === playerId);
      if (idx === -1) return;
      const [removed] = room.players.splice(idx, 1);
      if (removed.socketId) nsp.to(removed.socketId).emit('ww:kicked');
      broadcastState(room);
    });

    socket.on('ww:host_start', ({ code }, cb) => {
      const room = rooms.get(code);
      if (!room || room.hostSocketId !== socket.id) return;
      if (room.players.length < 4) {
        return cb?.({ ok: false, error: 'ต้องมีผู้เล่นอย่างน้อย 4 คนก่อนเริ่มเกม Werewolf' });
      }

      const roles = buildRoleDeck(room.players.length, room.config);
      room.players.forEach((p, i) => {
        p.role = roles[i];
        p.alive = true;
      });
      room.phase = 'role_reveal';
      room.nightNumber = 0;
      room.nightStep = null;
      room.lastProtectedId = null;
      room.silencedPlayerId = null;
      room.wolfDoubleKillTonight = false;
      room.wolfDoubleKillNextNight = false;
      room.lastNightReport = null;
      room.lastVoteReport = null;
      room.pendingHunterId = null;
      room.winner = null;
      room.winnerName = null;
      room.logs = [];

      addLog(room, 'เริ่มเกม', `แจกบทบาทให้ผู้เล่น ${room.players.length} คนเรียบร้อยแล้ว`);
      broadcastState(room);
      cb?.({ ok: true });
    });

    socket.on('ww:host_start_night', ({ code }) => {
      const room = rooms.get(code);
      if (!room || room.hostSocketId !== socket.id) return;
      startNight(room);
    });

    // === HOST-ONLY NIGHT ACTION PICKER ===
    socket.on('ww:host_night_pick', ({ code, targetId }) => {
      const room = rooms.get(code);
      if (!room || room.hostSocketId !== socket.id || room.phase !== 'night') return;

      const step = room.nightStep;
      const target = targetId ? room.players.find((p) => p.id === targetId && p.alive) : null;

      if (step === 'werewolf') {
        if (!target || isHuntingWolf(target.role)) return;
        const limit = room.wolfDoubleKillTonight ? 2 : 1;
        const set = new Set(room.nightActions.wolfTargetIds || []);
        if (set.has(target.id)) {
          set.delete(target.id);
        } else {
          if (set.size >= limit) set.delete(set.values().next().value);
          set.add(target.id);
        }
        room.nightActions.wolfTargetIds = Array.from(set);
        const names = room.nightActions.wolfTargetIds
          .map((id) => room.players.find((p) => p.id === id)?.name)
          .filter(Boolean);
        if (names.length > 0) {
          addLog(room, `คืนที่ ${room.nightNumber}`, `หมาป่าเลือกกัด: ${names.join(' และ ')}`);
        }
        broadcastState(room);
      } else if (step === 'guard') {
        if (!target) {
          room.nightActions.guardTargetId = null;
          broadcastState(room);
          return;
        }
        // Guard rule: cannot protect same player as last night (can protect again the night after!)
        if (target.id === room.lastProtectedId) return;
        room.nightActions.guardTargetId = room.nightActions.guardTargetId === target.id ? null : target.id;
        if (room.nightActions.guardTargetId) {
          addLog(room, `คืนที่ ${room.nightNumber}`, `การ์ดเลือกปกป้อง: ${target.name}`);
        }
        broadcastState(room);
      } else if (step === 'seer') {
        if (!target || target.role === 'seer') return;
        const isEvil = isEvilTeam(target.role);
        room.nightActions.seerTargetId = target.id;
        room.nightActions.seerResult = {
          targetId: target.id,
          targetName: target.name,
          isWolf: isEvil,
          label: isEvil ? 'ฝั่งร้าย (ฝ่ายหมาป่า)' : 'ฝั่งดี (ฝ่ายชาวบ้าน)'
        };
        addLog(room, `คืนที่ ${room.nightNumber}`, `ผู้หยั่งรู้ตรวจ ${target.name} -> ${room.nightActions.seerResult.label}`);
        broadcastState(room);
      } else if (step === 'spellcaster') {
        if (!target) {
          room.nightActions.spellcasterTargetId = null;
          broadcastState(room);
          return;
        }
        room.nightActions.spellcasterTargetId =
          room.nightActions.spellcasterTargetId === target.id ? null : target.id;
        if (room.nightActions.spellcasterTargetId) {
          addLog(room, `คืนที่ ${room.nightNumber}`, `ผู้ร่ายคำสาปใบ้เลือกสาป: ${target.name}`);
        }
        broadcastState(room);
      }
    });

    socket.on('ww:host_next_night_step', ({ code }) => {
      const room = rooms.get(code);
      if (!room || room.hostSocketId !== socket.id || room.phase !== 'night') return;
      advanceNightStep(room);
    });

    // === HOST-ONLY DAY ELIMINATION (After players vote in person) ===
    socket.on('ww:host_eliminate', ({ code, targetId }) => {
      const room = rooms.get(code);
      if (!room || room.hostSocketId !== socket.id || room.phase !== 'day') return;

      if (!targetId) {
        // Tie / No elimination
        room.lastVoteReport = { eliminated: null, wasTie: true, wolfCubTriggered: false };
        addLog(room, `กลางวันที่ ${room.nightNumber}`, 'โหวตเสมอ — ไม่มีใครถูกโหวตออก');
        room.phase = 'vote_result';
        broadcastState(room);
        return;
      }

      const target = room.players.find((p) => p.id === targetId && p.alive);
      if (!target) return;

      target.alive = false;
      let wolfCubTriggered = false;
      if (target.role === 'wolfcub') {
        room.wolfDoubleKillNextNight = true;
        wolfCubTriggered = true;
      }

      room.lastVoteReport = {
        eliminated: { id: target.id, name: target.name, photo: target.photo, accentColor: target.accentColor },
        wasTie: false,
        wolfCubTriggered
      };

      addLog(
        room,
        `กลางวันที่ ${room.nightNumber}`,
        `ถูกโหวตประหาร: ${target.name} (${WW_ROLES[target.role]?.name || target.role})` +
          (wolfCubTriggered ? ' — คืนหน้าหมาป่ากัดได้ 2 คน!' : '')
      );

      // Fool wins immediately if voted out during the day!
      if (target.role === 'fool') {
        room.winner = 'fool';
        room.winnerName = target.name;
        room.phase = 'game_over';
        addLog(room, 'จบเกม', `${target.name} (คนบ้า) ถูกโหวตประหาร — คนบ้าชนะเกมทันที!`);
        broadcastState(room);
        return;
      }

      // Hunter shoots 1 player when eliminated!
      if (target.role === 'hunter') {
        room.phase = 'hunter_shot';
        room.pendingHunterId = target.id;
        room.nextPhaseAfterHunter = 'night';
        addLog(room, 'นายพราน', `${target.name} ถูกโหวตออก — รอเลือกยิงลาก 1 คน`);
        broadcastState(room);
        return;
      }

      const winner = checkWinner(room);
      if (winner) {
        room.winner = winner;
        room.phase = 'game_over';
        addLog(room, 'จบเกม', winner === 'village' ? 'ฝั่งชาวบ้านชนะ!' : 'ฝั่งหมาป่าชนะ!');
      } else {
        room.phase = 'vote_result';
      }
      broadcastState(room);
    });

    // === HOST-ONLY HUNTER SHOOT ===
    socket.on('ww:hunter_shoot', ({ code, targetId }) => {
      const room = rooms.get(code);
      if (!room || room.hostSocketId !== socket.id || room.phase !== 'hunter_shot') return;

      const target = room.players.find((p) => p.id === targetId && p.alive);
      if (target) {
        target.alive = false;
        if (target.role === 'wolfcub') {
          room.wolfDoubleKillNextNight = true;
        }
        addLog(room, 'นายพรานยิงลาก', `${target.name} (${WW_ROLES[target.role]?.name || ''}) ถูกยิงตายตามไปด้วย`);
        nsp.to(room.code).emit('ww:toast', { message: `นายพรานยิงลาก ${target.name} ตายตามไปด้วย` });
      }

      room.pendingHunterId = null;
      const winner = checkWinner(room);
      if (winner) {
        room.winner = winner;
        room.phase = 'game_over';
        addLog(room, 'จบเกม', winner === 'village' ? 'ฝั่งชาวบ้านชนะ!' : 'ฝั่งหมาป่าชนะ!');
        broadcastState(room);
      } else if (room.nextPhaseAfterHunter === 'night') {
        startNight(room);
      } else {
        room.phase = 'day';
        broadcastState(room);
      }
    });

    socket.on('ww:host_back_lobby', ({ code }) => {
      const room = rooms.get(code);
      if (!room || room.hostSocketId !== socket.id) return;
      room.phase = 'lobby';
      room.silencedPlayerId = null;
      room.players.forEach((p) => {
        p.alive = true;
        p.role = null;
      });
      broadcastState(room);
    });

    socket.on('disconnect', () => {
      const { role, roomCode, playerId } = socket.data || {};
      if (!roomCode) return;
      const room = rooms.get(roomCode);
      if (!room) return;
      if (role === 'player' && playerId) {
        const p = room.players.find((pl) => pl.id === playerId);
        if (p) {
          p.connected = false;
          broadcastState(room);
        }
      }
    });
  });

  setInterval(() => {
    const cutoff = Date.now() - 12 * 60 * 60 * 1000;
    for (const [code, room] of rooms.entries()) {
      if (room.createdAt < cutoff) rooms.delete(code);
    }
  }, 60 * 60 * 1000);
}

module.exports = { attachWerewolfServer };
