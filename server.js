const express = require('express');
const http = require('http');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { Server } = require('socket.io');
const QRCode = require('qrcode');

const {
  CARD_RULES,
  PLAYER_COLORS,
  MINI_GAMES,
  KING_CHALLENGES,
  createShuffledDeck
} = require('./gameData');
const { WW_ROLES } = require('./werewolfData');
const { attachWerewolfServer } = require('./werewolfServer');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
  maxHttpBufferSize: 2e6
});

const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/meta', (req, res) => {
  res.json({
    rules: CARD_RULES,
    miniGames: MINI_GAMES,
    kingChallenges: KING_CHALLENGES,
    miniGameCount: MINI_GAMES.length,
    kingChallengeCount: KING_CHALLENGES.length
  });
});

app.get('/api/quick-deck', (req, res) => {
  res.json({ deck: createShuffledDeck() });
});

app.get('/api/werewolf/meta', (req, res) => {
  res.json({ roles: WW_ROLES });
});

// Thai TTS Proxy with in-memory cache (works identically on Windows PC & iPad)
const ttsCache = new Map();

function splitTtsChunks(text, maxLen = 170) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 360);
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const chunks = [];
  let rest = clean;
  while (rest.length > maxLen) {
    let cut = rest.lastIndexOf(' ', maxLen);
    if (cut < 40) cut = maxLen;
    chunks.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

app.get('/api/tts', async (req, res) => {
  const text = String(req.query.text || '').replace(/\s+/g, ' ').trim().slice(0, 360);
  if (!text) return res.status(400).end();

  if (ttsCache.has(text)) {
    res.set('Content-Type', 'audio/mpeg');
    res.set('Cache-Control', 'public, max-age=3600');
    return res.send(ttsCache.get(text));
  }

  try {
    const chunks = splitTtsChunks(text, 170);
    const buffers = [];
    for (const chunk of chunks) {
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&tl=th&client=tw-ob&q=${encodeURIComponent(chunk)}`;
      const upstream = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0' }
      });
      if (!upstream.ok) throw new Error('TTS upstream error ' + upstream.status);
      buffers.push(Buffer.from(await upstream.arrayBuffer()));
    }
    const audioBuf = Buffer.concat(buffers);
    if (ttsCache.size > 200) {
      const oldestKey = ttsCache.keys().next().value;
      ttsCache.delete(oldestKey);
    }
    ttsCache.set(text, audioBuf);

    res.set('Content-Type', 'audio/mpeg');
    res.set('Cache-Control', 'public, max-age=3600');
    res.send(audioBuf);
  } catch (err) {
    res.status(502).end();
  }
});

function getLocalIpAddress() {
  const interfaces = os.networkInterfaces();
  const candidates = [];

  for (const [name, addrs] of Object.entries(interfaces)) {
    if (!addrs) continue;
    for (const addr of addrs) {
      if (addr.family === 'IPv4' && !addr.internal) {
        const lower = name.toLowerCase();
        const isVirtual =
          lower.includes('virtual') ||
          lower.includes('vmware') ||
          lower.includes('vbox') ||
          lower.includes('vethernet') ||
          lower.includes('docker') ||
          lower.includes('wsl');
        candidates.push({ address: addr.address, isVirtual, name });
      }
    }
  }

  const preferred =
    candidates.find((c) => !c.isVirtual && c.address.startsWith('192.168.')) ||
    candidates.find((c) => !c.isVirtual && c.address.startsWith('10.')) ||
    candidates.find((c) => !c.isVirtual) ||
    candidates[0];

  return preferred ? preferred.address : 'localhost';
}

function sanitizePhoto(photo) {
  if (typeof photo !== 'string') return null;
  if (!photo.startsWith('data:image/')) return null;
  if (photo.length > 220000) return null; // safety cap (~160KB image)
  return photo;
}

const rooms = new Map();

function generateRoomCode() {
  let code;
  let attempts = 0;
  do {
    code = String(Math.floor(1000 + Math.random() * 9000));
    attempts++;
  } while (rooms.has(code) && attempts < 100);
  return code;
}

function pickRandomUnused(list, usedSet, excludeId = null) {
  let available = list.filter((item) => !usedSet.has(item.id) && item.id !== excludeId);
  if (available.length === 0) {
    usedSet.clear();
    available = list.filter((item) => item.id !== excludeId);
    if (available.length === 0) available = list;
  }
  const chosen = available[Math.floor(Math.random() * available.length)];
  usedSet.add(chosen.id);
  return chosen;
}

function unpairBuddy(room, playerId) {
  const oldBuddy = room.buddies[playerId];
  if (oldBuddy) {
    delete room.buddies[oldBuddy];
  }
  delete room.buddies[playerId];
}

const FOUL_REASONS = {
  point: 'แอบชี้ (ห้ามชี้)',
  pee: 'ไปฉี่ (ห้ามฉี่)',
  q_talk: 'เผลอคุย / สบตากับ Q',
  j_last: 'จับหน้าช้าสุด (J)'
};

function getPublicRoomState(room) {
  const currentPlayer =
    room.players.length > 0 ? room.players[room.turnIndex % room.players.length] : null;

  const playersPublic = room.players.map((p, idx) => ({
    id: p.id,
    seatNumber: idx + 1,
    name: p.name,
    photo: p.photo,
    accentColor: p.accentColor,
    connected: p.connected,
    buddyId: room.buddies[p.id] || null,
    shots: p.shots || 0,
    fouls: p.fouls || { point: 0, pee: 0, q_talk: 0, j_last: 0 }
  }));

  let summary = null;
  if (room.phase === 'summary') {
    const sorted = [...playersPublic].sort((a, b) => b.shots - a.shots || a.seatNumber - b.seatNumber);
    const maxShots = sorted.length > 0 ? sorted[0].shots : 0;
    const minShots = sorted.length > 0 ? sorted[sorted.length - 1].shots : 0;
    const totalShots = sorted.reduce((sum, p) => sum + p.shots, 0);

    summary = {
      totalRounds: room.round,
      totalShots,
      maxShots,
      topDrinkers: maxShots > 0 ? sorted.filter((p) => p.shots === maxShots) : [],
      safestPlayers: sorted.filter((p) => p.shots === minShots),
      leaderboard: sorted
    };
  }

  return {
    code: room.code,
    phase: room.phase,
    round: room.round,
    players: playersPublic,
    turnIndex: room.turnIndex,
    currentPlayerId: currentPlayer ? currentPlayer.id : null,
    deckRemaining: room.deck.length,
    deckTotal: 52,
    kingsDrawn: room.kingsDrawn,
    jHolderId: room.jHolderId,
    qHolderId: room.qHolderId,
    kHolderId: room.kHolderId,
    activeKingChallenge: room.activeKingChallenge,
    buddies: { ...room.buddies },
    pendingFouls: room.pendingFouls || [],
    currentDraw: room.currentDraw,
    summary
  };
}

function broadcastRoomState(room) {
  io.to(room.code).emit('room:state', getPublicRoomState(room));
}

function buildJoinUrl(reqHost, code, protocol = 'http:') {
  const cleanProto = protocol === 'https:' ? 'https:' : 'http:';
  const ip = getLocalIpAddress();
  if (reqHost && !reqHost.includes('localhost') && !reqHost.includes('127.0.0.1')) {
    return `${cleanProto}//${reqHost}/?code=${code}`;
  }
  return `http://${ip}:${PORT}/?code=${code}`;
}

io.on('connection', (socket) => {
  // --- HOST: Create Room ---
  socket.on('host:create_room', async (payload, callback) => {
    try {
      const code = generateRoomCode();
      const room = {
        code,
        hostSocketId: socket.id,
        phase: 'lobby',
        round: 1,
        players: [],
        turnIndex: 0,
        deck: createShuffledDeck(),
        currentDraw: null,
        jHolderId: null,
        qHolderId: null,
        kHolderId: null,
        activeKingChallenge: null,
        buddies: {},
        pendingFouls: [],
        kingsDrawn: 0,
        usedMiniGameIds: new Set(),
        usedKingIds: new Set(),
        createdAt: Date.now()
      };

      rooms.set(code, room);
      socket.join(code);
      socket.data.role = 'host';
      socket.data.roomCode = code;

      const hostHeader = payload?.originHost || socket.handshake.headers.host;
      const joinUrl = buildJoinUrl(hostHeader, code, payload?.originProtocol);
      const qrDataUrl = await QRCode.toDataURL(joinUrl, {
        width: 260,
        margin: 2,
        color: { dark: '#0f172a', light: '#ffffff' }
      });

      callback?.({
        ok: true,
        code,
        joinUrl,
        qrDataUrl,
        state: getPublicRoomState(room)
      });
    } catch (err) {
      callback?.({ ok: false, error: 'ไม่สามารถสร้างห้องได้' });
    }
  });

  // --- HOST: Rejoin Room ---
  socket.on('host:rejoin_room', async ({ code, originHost, originProtocol }, callback) => {
    const room = rooms.get(String(code || '').trim());
    if (!room) {
      return callback?.({ ok: false, error: 'ไม่พบห้องนี้แล้ว' });
    }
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

    callback?.({
      ok: true,
      code: room.code,
      joinUrl,
      qrDataUrl,
      state: getPublicRoomState(room)
    });
  });

  // --- PLAYER: Join Room ---
  socket.on('player:join_room', ({ code, name, photo, playerId }, callback) => {
    const cleanCode = String(code || '').trim();
    const room = rooms.get(cleanCode);
    if (!room) {
      return callback?.({ ok: false, error: 'ไม่พบรหัสห้องนี้ กรุณาตรวจสอบอีกครั้ง' });
    }

    const safePhoto = sanitizePhoto(photo);

    if (playerId) {
      const existing = room.players.find((p) => p.id === playerId);
      if (existing) {
        existing.socketId = socket.id;
        existing.connected = true;
        if (name && name.trim()) existing.name = name.trim().slice(0, 18);
        if (safePhoto) existing.photo = safePhoto;
        socket.join(room.code);
        socket.data.role = 'player';
        socket.data.roomCode = room.code;
        socket.data.playerId = existing.id;

        broadcastRoomState(room);
        return callback?.({
          ok: true,
          playerId: existing.id,
          state: getPublicRoomState(room)
        });
      }
    }

    const cleanName = String(name || '').trim().slice(0, 18);
    if (!cleanName) {
      return callback?.({ ok: false, error: 'กรุณาใส่ชื่อเล่นก่อนเข้าห้อง' });
    }

    const nameTaken = room.players.some(
      (p) => p.name.toLowerCase() === cleanName.toLowerCase()
    );
    if (nameTaken) {
      return callback?.({ ok: false, error: 'ชื่อนี้มีคนใช้ในห้องแล้ว กรุณาใช้ชื่ออื่น' });
    }

    const newPlayer = {
      id: crypto.randomUUID(),
      socketId: socket.id,
      name: cleanName,
      photo: safePhoto,
      accentColor: PLAYER_COLORS[room.players.length % PLAYER_COLORS.length],
      connected: true,
      shots: 0,
      fouls: { point: 0, pee: 0, q_talk: 0, j_last: 0 }
    };

    room.players.push(newPlayer);
    socket.join(room.code);
    socket.data.role = 'player';
    socket.data.roomCode = room.code;
    socket.data.playerId = newPlayer.id;

    io.to(room.code).emit('room:toast', {
      type: 'join',
      message: `${newPlayer.name} เข้าวงแล้ว`
    });
    broadcastRoomState(room);

    callback?.({
      ok: true,
      playerId: newPlayer.id,
      state: getPublicRoomState(room)
    });
  });

  // --- HOST: Reorder Players ---
  socket.on('host:move_player', ({ code, playerId, direction }) => {
    const room = rooms.get(code);
    if (!room || room.hostSocketId !== socket.id) return;
    const idx = room.players.findIndex((p) => p.id === playerId);
    if (idx === -1) return;
    const targetIdx = idx + (direction === 'left' ? -1 : 1);
    if (targetIdx < 0 || targetIdx >= room.players.length) return;
    [room.players[idx], room.players[targetIdx]] = [room.players[targetIdx], room.players[idx]];
    broadcastRoomState(room);
  });

  // --- HOST: Kick Player ---
  socket.on('host:kick_player', ({ code, playerId }) => {
    const room = rooms.get(code);
    if (!room || room.hostSocketId !== socket.id) return;
    const idx = room.players.findIndex((p) => p.id === playerId);
    if (idx === -1) return;
    const [removed] = room.players.splice(idx, 1);

    if (room.jHolderId === playerId) room.jHolderId = null;
    if (room.qHolderId === playerId) room.qHolderId = null;
    if (room.kHolderId === playerId) {
      room.kHolderId = null;
      room.activeKingChallenge = null;
    }
    unpairBuddy(room, playerId);

    if (room.players.length > 0 && room.turnIndex >= room.players.length) {
      room.turnIndex = 0;
    }

    if (removed.socketId) {
      io.to(removed.socketId).emit('player:kicked');
    }
    broadcastRoomState(room);
  });

  // --- HOST: Start Game ---
  socket.on('host:start_game', ({ code }, callback) => {
    const room = rooms.get(code);
    if (!room || room.hostSocketId !== socket.id) return;
    if (room.players.length < 2) {
      return callback?.({ ok: false, error: 'ต้องมีผู้เล่นในวงอย่างน้อย 2 คนก่อนเริ่มเกม' });
    }
    room.phase = 'playing';
    room.round = 1;
    room.turnIndex = 0;
    room.deck = createShuffledDeck();
    room.currentDraw = null;
    room.jHolderId = null;
    room.qHolderId = null;
    room.kHolderId = null;
    room.activeKingChallenge = null;
    room.buddies = {};
    room.pendingFouls = [];
    room.kingsDrawn = 0;
    room.usedMiniGameIds.clear();
    room.usedKingIds.clear();
    room.players.forEach((p) => {
      p.shots = 0;
      p.fouls = { point: 0, pee: 0, q_talk: 0, j_last: 0 };
    });

    broadcastRoomState(room);
    io.to(room.code).emit('room:toast', {
      type: 'info',
      message: 'เริ่มเกม OHANA CARD — Round 1'
    });
    callback?.({ ok: true });
  });

  // --- HOST: Back to Lobby ---
  socket.on('host:back_to_lobby', ({ code }) => {
    const room = rooms.get(code);
    if (!room || room.hostSocketId !== socket.id) return;
    room.phase = 'lobby';
    room.currentDraw = null;
    broadcastRoomState(room);
  });

  // --- HOST: Draw Card ---
  socket.on('host:draw_card', ({ code }, callback) => {
    const room = rooms.get(code);
    if (!room || room.hostSocketId !== socket.id) return;
    if (room.phase !== 'playing' || room.players.length === 0) return;

    if (room.deck.length === 0) {
      return callback?.({ ok: false, emptyDeck: true, error: 'ไพ่หมดสำรับแล้ว กดสับสำรับใหม่ได้เลย' });
    }

    const card = room.deck.pop();
    const n = room.players.length;
    const currentIdx = room.turnIndex % n;
    const currentPlayer = room.players[currentIdx];
    const leftPlayer = room.players[(currentIdx - 1 + n) % n];
    const rightPlayer = room.players[(currentIdx + 1) % n];

    let affectedPlayerIds = [];
    let autoShotIds = [];
    let minigame = null;
    let kingChallenge = null;

    switch (card.rank) {
      case 'A':
        affectedPlayerIds = [currentPlayer.id];
        autoShotIds = [currentPlayer.id];
        break;
      case '2':
      case '3':
        autoShotIds = [currentPlayer.id];
        break;
      case '10':
        affectedPlayerIds = [currentPlayer.id];
        break;
      case '4':
        affectedPlayerIds = [leftPlayer.id];
        autoShotIds = [leftPlayer.id];
        break;
      case '6':
        affectedPlayerIds = [rightPlayer.id];
        autoShotIds = [rightPlayer.id];
        break;
      case '5':
        affectedPlayerIds = room.players.map((p) => p.id);
        autoShotIds = room.players.map((p) => p.id);
        break;
      case 'J':
        room.jHolderId = currentPlayer.id;
        break;
      case 'Q':
        room.qHolderId = currentPlayer.id;
        break;
      case '9': {
        minigame = pickRandomUnused(MINI_GAMES, room.usedMiniGameIds);
        break;
      }
      case 'K': {
        room.kingsDrawn += 1;
        room.kHolderId = currentPlayer.id;
        const picked = pickRandomUnused(KING_CHALLENGES, room.usedKingIds);
        kingChallenge = {
          id: picked.id,
          title: picked.title,
          text: picked.text.replace(/\{player\}/g, currentPlayer.name),
          kingNumber: room.kingsDrawn,
          isFinalKing: room.kingsDrawn === 4,
          holderName: currentPlayer.name
        };
        room.activeKingChallenge = kingChallenge;
        affectedPlayerIds = [currentPlayer.id];
        break;
      }
      default:
        break;
    }

    // Credit automatic shots for this draw
    autoShotIds.forEach((id) => {
      const target = room.players.find((p) => p.id === id);
      if (target) target.shots = (target.shots || 0) + 1;
    });

    const drawRecord = {
      drawNonce: Date.now() + Math.random(),
      card,
      player: {
        id: currentPlayer.id,
        name: currentPlayer.name,
        photo: currentPlayer.photo,
        accentColor: currentPlayer.accentColor
      },
      leftPlayer: {
        id: leftPlayer.id,
        name: leftPlayer.name
      },
      rightPlayer: {
        id: rightPlayer.id,
        name: rightPlayer.name
      },
      affectedPlayerIds,
      selectedTargetIds: [],
      creditedTargetIds: [],
      minigame,
      kingChallenge
    };

    room.currentDraw = drawRecord;
    io.to(room.code).emit('game:card_drawn', drawRecord);
    broadcastRoomState(room);
    callback?.({ ok: true });
  });

  // --- HOST: Reroll 9 Mini-Game or K Challenge ---
  socket.on('host:reroll_special', ({ code }) => {
    const room = rooms.get(code);
    if (!room || room.hostSocketId !== socket.id || !room.currentDraw) return;

    const { card, player } = room.currentDraw;
    if (card.rank === '9') {
      const prevId = room.currentDraw.minigame?.id;
      room.currentDraw.minigame = pickRandomUnused(MINI_GAMES, room.usedMiniGameIds, prevId);
      room.currentDraw.drawNonce = Date.now() + Math.random();
      broadcastRoomState(room);
    } else if (card.rank === 'K') {
      const prevId = room.currentDraw.kingChallenge?.id;
      const picked = pickRandomUnused(KING_CHALLENGES, room.usedKingIds, prevId);
      room.currentDraw.kingChallenge = {
        id: picked.id,
        title: picked.title,
        text: picked.text.replace(/\{player\}/g, player.name),
        kingNumber: room.kingsDrawn,
        isFinalKing: room.kingsDrawn === 4,
        holderName: player.name
      };
      room.activeKingChallenge = room.currentDraw.kingChallenge;
      room.currentDraw.drawNonce = Date.now() + Math.random();
      broadcastRoomState(room);
    }
  });

  // --- HOST or CURRENT PLAYER: Pick targets for Card 2 / 3 ---
  socket.on('game:select_targets', ({ code, targetIds }) => {
    const room = rooms.get(code);
    if (!room || !room.currentDraw) return;

    const rank = room.currentDraw.card.rank;
    if (rank !== '2' && rank !== '3') return;

    const isHost = room.hostSocketId === socket.id;
    const isCurrentPlayer = socket.data.playerId === room.currentDraw.player.id;
    if (!isHost && !isCurrentPlayer) return;

    const maxTargets = rank === '2' ? 1 : 2;
    const validIds = (Array.isArray(targetIds) ? targetIds : [])
      .filter((id) => id !== room.currentDraw.player.id && room.players.some((p) => p.id === id))
      .slice(0, maxTargets);

    // Adjust shot counts cleanly when targets are added or removed
    const prevCredited = new Set(room.currentDraw.creditedTargetIds || []);
    const nextCredited = new Set(validIds);
    for (const id of prevCredited) {
      if (!nextCredited.has(id)) {
        const p = room.players.find((pl) => pl.id === id);
        if (p) p.shots = Math.max(0, (p.shots || 0) - 1);
      }
    }
    for (const id of nextCredited) {
      if (!prevCredited.has(id)) {
        const p = room.players.find((pl) => pl.id === id);
        if (p) p.shots = (p.shots || 0) + 1;
      }
    }

    room.currentDraw.creditedTargetIds = validIds;
    room.currentDraw.selectedTargetIds = validIds;
    room.currentDraw.affectedPlayerIds = Array.from(
      new Set([room.currentDraw.player.id, ...validIds])
    );

    const pickedNames = validIds
      .map((id) => room.players.find((p) => p.id === id)?.name)
      .filter(Boolean);

    if (pickedNames.length > 0) {
      io.to(room.code).emit('room:toast', {
        type: 'target',
        message: `${room.currentDraw.player.name} เลือก ${pickedNames.join(' และ ')} มาร่วมโดนด้วย`
      });
    }
    broadcastRoomState(room);
  });

  // --- HOST or CURRENT PLAYER (on Card 7): Set or Clear Buddy Pair ---
  socket.on('game:set_buddy', ({ code, playerAId, playerBId }) => {
    const room = rooms.get(code);
    if (!room) return;

    const isHost = room.hostSocketId === socket.id;
    const isCard7Player =
      room.currentDraw?.card?.rank === '7' &&
      socket.data.playerId === room.currentDraw.player.id &&
      playerAId === socket.data.playerId;

    if (!isHost && !isCard7Player) return;

    const playerA = room.players.find((p) => p.id === playerAId);
    if (!playerA) return;

    if (!playerBId || playerBId === playerAId) {
      unpairBuddy(room, playerAId);
      io.to(room.code).emit('room:toast', {
        type: 'info',
        message: `ยกเลิกบัดดี้ของ ${playerA.name} แล้ว`
      });
      broadcastRoomState(room);
      return;
    }

    const playerB = room.players.find((p) => p.id === playerBId);
    if (!playerB) return;

    unpairBuddy(room, playerAId);
    unpairBuddy(room, playerBId);
    room.buddies[playerAId] = playerBId;
    room.buddies[playerBId] = playerAId;

    io.to(room.code).emit('room:toast', {
      type: 'info',
      message: `จับคู่บัดดี้: ${playerA.name} คู่กับ ${playerB.name}`
    });
    broadcastRoomState(room);
  });

  // --- HOST: Next Turn (and increment Round on full circle) ---
  socket.on('host:next_turn', ({ code }) => {
    const room = rooms.get(code);
    if (!room || room.hostSocketId !== socket.id) return;
    if (room.players.length === 0) return;

    const nextIdx = room.turnIndex + 1;
    if (nextIdx >= room.players.length) {
      room.turnIndex = 0;
      room.round += 1;
      io.to(room.code).emit('room:toast', {
        type: 'info',
        message: `เข้าสู่ Round ${room.round}`
      });
    } else {
      room.turnIndex = nextIdx;
    }
    room.currentDraw = null;
    broadcastRoomState(room);
  });

  // --- PLAYER: Report Foul (ห้ามชี้ / ห้ามฉี่ / คุยกับ Q / จับหน้าช้าสุด) ---
  socket.on('player:report_foul', ({ code, accusedId, reasonCode }, callback) => {
    const room = rooms.get(code);
    if (!room || room.phase !== 'playing') {
      return callback?.({ ok: false, error: 'ไม่สามารถแจ้งจับผิดในขณะนี้ได้' });
    }

    const reporter = room.players.find((p) => p.id === socket.data.playerId);
    const accused = room.players.find((p) => p.id === accusedId);
    const reasonLabel = FOUL_REASONS[reasonCode];
    if (!reporter || !accused || !reasonLabel) {
      return callback?.({ ok: false, error: 'ข้อมูลไม่ครบถ้วน กรุณาเลือกชื่อเพื่อนและข้อหา' });
    }

    // Prevent duplicate pending report for same person & reason
    const duplicate = room.pendingFouls.some(
      (f) => f.accusedId === accused.id && f.reasonCode === reasonCode
    );
    if (duplicate) {
      return callback?.({ ok: false, error: 'ข้อหานี้กำลังรอ MC ตรวจสอบอยู่แล้ว' });
    }

    const report = {
      id: crypto.randomUUID(),
      reporterId: reporter.id,
      reporterName: reporter.name,
      accusedId: accused.id,
      accusedName: accused.name,
      accusedPhoto: accused.photo,
      accusedColor: accused.accentColor,
      reasonCode,
      reasonLabel,
      createdAt: Date.now()
    };

    room.pendingFouls.push(report);
    if (room.hostSocketId) {
      io.to(room.hostSocketId).emit('host:foul_alert', report);
    }
    broadcastRoomState(room);
    callback?.({ ok: true });
  });

  // --- HOST: Approve or Dismiss Foul Report ---
  socket.on('host:resolve_foul', ({ code, foulId, approve }) => {
    const room = rooms.get(code);
    if (!room || room.hostSocketId !== socket.id) return;

    const idx = room.pendingFouls.findIndex((f) => f.id === foulId);
    if (idx === -1) return;
    const [foul] = room.pendingFouls.splice(idx, 1);

    const accused = room.players.find((p) => p.id === foul.accusedId);
    if (approve && accused) {
      accused.shots = (accused.shots || 0) + 1;
      if (!accused.fouls) accused.fouls = { point: 0, pee: 0, q_talk: 0, j_last: 0 };
      accused.fouls[foul.reasonCode] = (accused.fouls[foul.reasonCode] || 0) + 1;

      io.to(room.code).emit('room:toast', {
        type: 'foul',
        message: `MC ยืนยัน: ${accused.name} ผิดกฎ "${foul.reasonLabel}" — โดน +1 แก้ว (รวม ${accused.shots} แก้ว)`
      });
    } else if (accused) {
      io.to(room.code).emit('room:toast', {
        type: 'info',
        message: `MC ยกฟ้องข้อหา "${foul.reasonLabel}" ของ ${accused.name}`
      });
    }

    broadcastRoomState(room);
  });

  // --- HOST: Adjust Player Shots (+1 / -1) ---
  socket.on('host:adjust_shot', ({ code, playerId, delta }) => {
    const room = rooms.get(code);
    if (!room || room.hostSocketId !== socket.id) return;
    const player = room.players.find((p) => p.id === playerId);
    if (!player) return;
    const step = delta > 0 ? 1 : -1;
    player.shots = Math.max(0, (player.shots || 0) + step);
    if (step > 0) {
      io.to(room.code).emit('room:toast', {
        type: 'info',
        message: `${player.name} โดนเพิ่ม +1 แก้ว (รวม ${player.shots} แก้ว)`
      });
    }
    broadcastRoomState(room);
  });

  // --- HOST: End Game & Show Shot Summary ---
  socket.on('host:end_game', ({ code }) => {
    const room = rooms.get(code);
    if (!room || room.hostSocketId !== socket.id) return;
    room.phase = 'summary';
    room.currentDraw = null;
    io.to(room.code).emit('room:toast', {
      type: 'info',
      message: 'จบเกมแล้ว — สรุปยอดช็อตทั้งหมด'
    });
    broadcastRoomState(room);
  });

  // --- HOST: Reshuffle Deck ---
  socket.on('host:reshuffle_deck', ({ code }) => {
    const room = rooms.get(code);
    if (!room || room.hostSocketId !== socket.id) return;

    room.deck = createShuffledDeck();
    room.kingsDrawn = 0;
    room.currentDraw = null;
    room.usedMiniGameIds.clear();
    room.usedKingIds.clear();

    io.to(room.code).emit('room:toast', {
      type: 'info',
      message: 'สับสำรับไพ่ 52 ใบใหม่เรียบร้อยแล้ว'
    });
    broadcastRoomState(room);
  });

  // --- Trigger J Face-Touch Alert ---
  socket.on('game:trigger_j', ({ code }) => {
    const room = rooms.get(code);
    if (!room || !room.jHolderId) return;

    const isHost = room.hostSocketId === socket.id;
    const isJHolder = socket.data.playerId === room.jHolderId;
    if (!isHost && !isJHolder) return;

    const holder = room.players.find((p) => p.id === room.jHolderId);
    io.to(room.code).emit('game:j_alert', {
      holderName: holder ? holder.name : 'เจ้าของสิทธิ์ J',
      holderPhoto: holder ? holder.photo : null,
      holderColor: holder ? holder.accentColor : '#2563eb'
    });
  });

  // --- Disconnect Handling ---
  socket.on('disconnect', () => {
    const { role, roomCode, playerId } = socket.data || {};
    if (!roomCode) return;
    const room = rooms.get(roomCode);
    if (!room) return;

    if (role === 'player' && playerId) {
      const player = room.players.find((p) => p.id === playerId);
      if (player) {
        player.connected = false;
        broadcastRoomState(room);
      }
    }
  });
});

setInterval(() => {
  const cutoff = Date.now() - 12 * 60 * 60 * 1000;
  for (const [code, room] of rooms.entries()) {
    if (room.createdAt < cutoff) {
      rooms.delete(code);
    }
  }
}, 60 * 60 * 1000);

attachWerewolfServer(io, { getLocalIpAddress, port: PORT });

server.listen(PORT, '0.0.0.0', () => {
  const ip = getLocalIpAddress();
  console.log('');
  console.log('===============================================');
  console.log('  OHANA CARD - Party Game Server Running');
  console.log('===============================================');
  console.log(`  MC Monitor (Host): http://localhost:${PORT}`);
  console.log(`  Mobile (Wi-Fi):    http://${ip}:${PORT}`);
  console.log('===============================================');
  console.log('');
});
