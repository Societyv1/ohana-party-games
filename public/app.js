(() => {
  const socket = io();
  const sound = window.OhanaSound;
  const voice = window.OhanaVoice;

  const app = {
    role: null, // 'host' | 'player'
    roomCode: null,
    playerId: null,
    selfieDataUrl: null,
    webcamStream: null,
    wakeLock: null,
    roomState: null,
    meta: { rules: {} },
    lastDrawNonce: null,
    lastTurnPlayerId: null,
    lastAnnouncedTurnKey: null,
    lastAnnouncedSummary: false,
    spinTimer: null,
    foulAccusedId: null,
    foulReasonCode: 'point',
    solo: {
      deck: [],
      currentCard: null,
      kingsDrawn: 0,
      history: [],
      usedMini: new Set(),
      usedKing: new Set(),
      busy: false
    }
  };

  async function requestWakeLock() {
    if (!('wakeLock' in navigator)) return;
    try {
      if (!app.wakeLock) {
        app.wakeLock = await navigator.wakeLock.request('screen');
        app.wakeLock.addEventListener('release', () => {
          app.wakeLock = null;
        });
      }
    } catch (_) {}
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && app.role === 'host') {
      requestWakeLock();
    }
  });

  // Unlock iPad/iOS Safari Web Audio & Speech on first touch
  window.addEventListener('touchstart', () => {
    sound.ensureContext();
    voice.unlock();
  }, { once: true, passive: true });

  const STORAGE_KEY = 'ohana_card_session_v2';
  const $ = (id) => document.getElementById(id);

  function showView(viewId) {
    stopWebcam();
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    const target = $(viewId);
    if (target) target.classList.add('active');
  }

  function showToast(message) {
    const container = $('toast-container');
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(6px)';
      el.style.transition = 'all 0.25s ease';
      setTimeout(() => el.remove(), 260);
    }, 3200);
  }

  function vibrate(pattern) {
    if (navigator.vibrate) {
      try { navigator.vibrate(pattern); } catch (_) {}
    }
  }

  function saveSession(data) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); } catch (_) {}
  }

  function loadSession() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function clearSession() {
    try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getInitials(name) {
    const clean = String(name || '').trim();
    if (!clean) return '?';
    return clean.slice(0, 2).toUpperCase();
  }

  function buildAvatarHtml(player, sizeClass = 'avatar-sm') {
    const color = player?.accentColor || '#b45309';
    if (player?.photo) {
      return `<div class="avatar-circle ${sizeClass}"><img src="${player.photo}" alt="${escapeHtml(player.name)}" /></div>`;
    }
    return `<div class="avatar-circle ${sizeClass}" style="background:${color}">${escapeHtml(getInitials(player?.name))}</div>`;
  }

  function setAvatarElement(el, player) {
    if (!el) return;
    if (player?.photo) {
      el.style.background = '#141720';
      el.innerHTML = `<img src="${player.photo}" alt="${escapeHtml(player.name)}" />`;
    } else {
      el.style.background = player?.accentColor || '#b45309';
      el.textContent = getInitials(player?.name);
    }
  }

  // ==================== SELFIE CAMERA & IMAGE CROPPER ====================
  function cropImageToSquareDataUrl(source, size = 160) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    const sw = source.videoWidth || source.naturalWidth || source.width;
    const sh = source.videoHeight || source.naturalHeight || source.height;
    const minSide = Math.min(sw, sh);
    const sx = (sw - minSide) / 2;
    const sy = (sh - minSide) / 2;

    if (source.tagName === 'VIDEO') {
      ctx.translate(size, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(source, sx, sy, minSide, minSide, 0, 0, size, size);
    return canvas.toDataURL('image/jpeg', 0.78);
  }

  function setSelfiePreview(dataUrl) {
    app.selfieDataUrl = dataUrl;
    const preview = $('selfie-preview');
    if (dataUrl) {
      preview.innerHTML = `<img src="${dataUrl}" alt="โปรไฟล์ของคุณ" />`;
      $('btn-clear-selfie').classList.remove('hidden');
    } else {
      preview.innerHTML = `
        <svg viewBox="0 0 24 24" width="38" height="38" stroke="currentColor" stroke-width="1.5" fill="none">
          <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/>
          <circle cx="12" cy="13" r="4"/>
        </svg>`;
      $('btn-clear-selfie').classList.add('hidden');
    }
  }

  function stopWebcam() {
    if (app.webcamStream) {
      app.webcamStream.getTracks().forEach((t) => t.stop());
      app.webcamStream = null;
    }
    const video = $('webcam-video');
    if (video) {
      video.srcObject = null;
      video.classList.add('hidden');
    }
    $('selfie-preview')?.classList.remove('hidden');
    $('btn-snap-webcam')?.classList.add('hidden');
  }

  $('input-selfie-file').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopWebcam();
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const cropped = cropImageToSquareDataUrl(img, 160);
        setSelfiePreview(cropped);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });

  $('btn-open-webcam').addEventListener('click', async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showToast('เบราว์เซอร์นี้ไม่รองรับกล้องสดบน HTTP กรุณากดปุ่ม "ถ่ายรูป / เลือกรูป" แทน');
      return;
    }
    try {
      stopWebcam();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: 480, height: 480 },
        audio: false
      });
      app.webcamStream = stream;
      const video = $('webcam-video');
      video.srcObject = stream;
      video.classList.remove('hidden');
      $('selfie-preview').classList.add('hidden');
      $('btn-snap-webcam').classList.remove('hidden');
    } catch (_) {
      showToast('ไม่สามารถเปิดกล้องสดได้ กรุณากดปุ่ม "ถ่ายรูป / เลือกรูป" แทน');
    }
  });

  $('btn-snap-webcam').addEventListener('click', () => {
    const video = $('webcam-video');
    if (!video || !app.webcamStream) return;
    const dataUrl = cropImageToSquareDataUrl(video, 160);
    stopWebcam();
    setSelfiePreview(dataUrl);
  });

  $('btn-clear-selfie').addEventListener('click', () => {
    $('input-selfie-file').value = '';
    setSelfiePreview(null);
  });

  // ==================== METADATA & RULES MODAL ====================
  async function loadMeta() {
    try {
      const res = await fetch('/api/meta');
      app.meta = await res.json();
      renderRulesModal();
    } catch (err) {
      console.error('Failed to load meta:', err);
    }
  }

  function renderRulesModal() {
    const grid = $('rules-grid');
    if (!grid) return;
    const order = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
    grid.innerHTML = '';
    order.forEach((rank) => {
      const r = app.meta.rules[rank];
      if (!r) return;
      const item = document.createElement('div');
      item.className = 'rule-item';
      item.innerHTML = `
        <div class="rule-item-head">
          <span class="rule-item-rank" style="background:${r.badgeColor}">${r.rank}</span>
          <span class="rule-item-title">${escapeHtml(r.title)}</span>
        </div>
        <div class="rule-item-desc">${escapeHtml(r.description)}</div>
      `;
      grid.appendChild(item);
    });
  }

  function openRulesModal() { $('rules-modal').classList.remove('hidden'); }
  function closeRulesModal() { $('rules-modal').classList.add('hidden'); }

  // ==================== FOUL REPORT MODAL (PLAYER) ====================
  function openFoulModal() {
    if (!app.roomState || app.roomState.phase !== 'playing') return;
    app.foulAccusedId = null;
    app.foulReasonCode = 'point';
    $('foul-error').classList.add('hidden');

    // Reset reason selection
    document.querySelectorAll('.foul-reason-btn').forEach((btn) => {
      btn.classList.toggle('selected', btn.dataset.reason === 'point');
    });

    const container = $('foul-player-buttons');
    container.innerHTML = '';
    app.roomState.players.forEach((p) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'target-btn';
      btn.innerHTML = `${buildAvatarHtml(p, 'avatar-xs')}<span>${escapeHtml(p.name)}</span>`;
      btn.addEventListener('click', () => {
        app.foulAccusedId = p.id;
        container.querySelectorAll('.target-btn').forEach((b) => b.classList.remove('selected'));
        btn.classList.add('selected');
        $('foul-error').classList.add('hidden');
      });
      container.appendChild(btn);
    });

    $('foul-modal').classList.remove('hidden');
  }

  function closeFoulModal() {
    $('foul-modal').classList.add('hidden');
  }

  document.querySelectorAll('.foul-reason-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      app.foulReasonCode = btn.dataset.reason;
      document.querySelectorAll('.foul-reason-btn').forEach((b) => b.classList.remove('selected'));
      btn.classList.add('selected');
    });
  });

  $('btn-submit-foul').addEventListener('click', () => {
    const errEl = $('foul-error');
    if (!app.foulAccusedId) {
      errEl.textContent = 'กรุณาเลือกชื่อคนที่ทำผิดกฎก่อน';
      errEl.classList.remove('hidden');
      return;
    }
    socket.emit(
      'player:report_foul',
      {
        code: app.roomCode,
        accusedId: app.foulAccusedId,
        reasonCode: app.foulReasonCode
      },
      (res) => {
        if (!res?.ok) {
          errEl.textContent = res?.error || 'ส่งไม่สำเร็จ';
          errEl.classList.remove('hidden');
          return;
        }
        closeFoulModal();
        showToast('ส่งแจ้งจับผิดให้ MC ตรวจสอบแล้ว');
      }
    );
  });

  // ==================== BUDDY MODAL (HOST) ====================
  function openBuddyModal() {
    if (!app.roomState) return;
    renderBuddyModal(app.roomState);
    $('buddy-modal').classList.remove('hidden');
  }

  function closeBuddyModal() { $('buddy-modal').classList.add('hidden'); }

  function renderBuddyModal(state) {
    const selA = $('buddy-select-a');
    const selB = $('buddy-select-b');
    const prevA = selA.value;
    const prevB = selB.value;

    selA.innerHTML = '';
    selB.innerHTML = '';
    state.players.forEach((p) => {
      selA.add(new Option(`#${p.seatNumber} ${p.name}`, p.id));
      selB.add(new Option(`#${p.seatNumber} ${p.name}`, p.id));
    });
    if (prevA && state.players.some((p) => p.id === prevA)) selA.value = prevA;
    if (prevB && state.players.some((p) => p.id === prevB)) selB.value = prevB;
    else if (state.players.length > 1) selB.selectedIndex = 1;

    // Current buddy pairs list
    const list = $('buddy-current-list');
    list.innerHTML = '';
    const seen = new Set();
    let pairCount = 0;

    state.players.forEach((p) => {
      if (p.buddyId && !seen.has(p.id)) {
        const buddy = state.players.find((b) => b.id === p.buddyId);
        if (!buddy) return;
        seen.add(p.id);
        seen.add(buddy.id);
        pairCount++;
        const row = document.createElement('div');
        row.className = 'buddy-pair-row';
        row.innerHTML = `
          <span>${escapeHtml(p.name)} — บัดดี้กับ — ${escapeHtml(buddy.name)}</span>
          <button type="button" class="btn btn-ghost btn-xs">ยกเลิก</button>
        `;
        row.querySelector('button').addEventListener('click', () => {
          socket.emit('game:set_buddy', { code: state.code, playerAId: p.id, playerBId: null });
        });
        list.appendChild(row);
      }
    });

    if (pairCount === 0) {
      list.innerHTML = `<div class="hint-text" style="text-align:center;padding:8px;">ยังไม่มีคู่บัดดี้ในวงตอนนี้</div>`;
    }
  }

  $('btn-pair-buddy').addEventListener('click', () => {
    const a = $('buddy-select-a').value;
    const b = $('buddy-select-b').value;
    if (!a || !b || a === b) {
      showToast('กรุณาเลือกผู้เล่น 2 คนที่ไม่ซ้ำกัน');
      return;
    }
    socket.emit('game:set_buddy', { code: app.roomCode, playerAId: a, playerBId: b });
  });

  $('btn-unpair-buddy').addEventListener('click', () => {
    const a = $('buddy-select-a').value;
    if (!a) return;
    socket.emit('game:set_buddy', { code: app.roomCode, playerAId: a, playerBId: null });
  });

  // ==================== GOLD/CRIMSON SPARK PARTICLE BURST ====================
  const fxParticles = [];
  let fxRaf = null;

  function triggerCardBurst(cardEl, accentHex = '#f59e0b', count = 28) {
    const canvas = $('fx-canvas');
    if (!canvas || !cardEl) return;
    const rect = cardEl.getBoundingClientRect();
    if (!rect.width) return;

    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const colors = [accentHex, '#fde68a', '#f59e0b', '#ffffff'];

    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const speed = 2.4 + Math.random() * 5.2;
      fxParticles.push({
        x: cx + (Math.random() - 0.5) * 40,
        y: cy + (Math.random() - 0.5) * 60,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1.2,
        size: 2.2 + Math.random() * 3.6,
        alpha: 1,
        decay: 0.018 + Math.random() * 0.016,
        color: colors[i % colors.length]
      });
    }

    if (!fxRaf) runFxLoop();
  }

  function runFxLoop() {
    const canvas = $('fx-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    for (let i = fxParticles.length - 1; i >= 0; i--) {
      const p = fxParticles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.08;
      p.vx *= 0.985;
      p.alpha -= p.decay;
      if (p.alpha <= 0) {
        fxParticles.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.translate(p.x, p.y);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
      ctx.restore();
    }

    if (fxParticles.length > 0) {
      fxRaf = requestAnimationFrame(runFxLoop);
    } else {
      fxRaf = null;
    }
  }

  // ==================== CARD FACE RENDERER ====================
  function populateCardFront(frontEl, card) {
    if (!frontEl || !card) return;
    frontEl.className = 'card-face card-front';
    frontEl.classList.add(card.color === 'red' ? 'suit-red' : 'suit-black');

    const scene = frontEl.closest('.card-scene');
    if (scene && card.rule?.badgeColor) {
      scene.style.setProperty('--card-aura', card.rule.badgeColor + '88');
    }

    const imgEl = frontEl.querySelector('.card-front-art');
    if (imgEl && card.rule?.image) {
      imgEl.src = card.rule.image;
      imgEl.alt = `${card.rank} ${card.rule.title}`;
    }

    frontEl.querySelectorAll('.card-rank').forEach((el) => (el.textContent = card.rank));
    frontEl.querySelectorAll('.card-suit').forEach((el) => (el.textContent = card.symbol));

    const plateTitle = frontEl.querySelector('.ohana-plate-title');
    const plateSub = frontEl.querySelector('.ohana-plate-sub');
    if (plateTitle && card.rule) plateTitle.textContent = card.rule.title;
    if (plateSub && card.rule) plateSub.textContent = card.rule.shortCue || card.rule.description;
  }

  // ==================== ROULETTE ANIMATION (9 & K) ====================
  const SPIN_PLACEHOLDERS_9 = [
    'หมวดหมู่ห้ามซ้ำ...',
    'นับเลขระเบิด 7...',
    'ฉันไม่เคย...',
    'ห้ามพูด ใช่ / ไม่...',
    'จ้องตาวัดใจ...',
    'ร้องเพลงต่อท่อน...'
  ];

  const SPIN_PLACEHOLDERS_K = [
    'นักเดินป่ามืออาชีพ...',
    'ทีเร็กซ์หิวโซ...',
    'ผู้ประกาศข่าวด่วน...',
    'สเต็ปแดนซ์ไร้ดนตรี...',
    'ตั้งกฎพระราชา...',
    'สารคดีสัตว์โลก...'
  ];

  function runRouletteEffect(type, onTick, onFinish) {
    if (app.spinTimer) clearInterval(app.spinTimer);
    const pool = type === 'king' ? SPIN_PLACEHOLDERS_K : SPIN_PLACEHOLDERS_9;
    let ticks = 0;
    const maxTicks = 9;

    app.spinTimer = setInterval(() => {
      ticks++;
      sound.rouletteTick();
      onTick(pool[ticks % pool.length]);
      if (ticks >= maxTicks) {
        clearInterval(app.spinTimer);
        app.spinTimer = null;
        if (type === 'king') sound.kingFanfare();
        else sound.cardFlip();
        onFinish();
      }
    }, 85);
  }

  // ==================== HOST VOICE ANNOUNCER HELPERS ====================
  function buildCardAnnouncement(draw) {
    const name = draw.player.name;
    switch (draw.card.rank) {
      case 'A': return `${name} ได้เอซ โดนคนเดียวครับ`;
      case '2': return `${name} ได้ 2 เลือกเพื่อนมาโดนด้วย 1 คนครับ`;
      case '3': return `${name} ได้ 3 เลือกเพื่อนมาโดนด้วย 2 คนครับ`;
      case '4': return `${name} ได้ 4 เพื่อนฝั่งซ้ายโดนครับ`;
      case '5': return `${name} ได้ 5 โดนทุกคนทั้งวงครับ`;
      case '6': return `${name} ได้ 6 เพื่อนฝั่งขวาโดนครับ`;
      case '7': return `${name} ได้ 7 ดวลปอด ลากเสียงครับ`;
      case '8': return `${name} ได้ 8 รีแลกซ์ รอดตัวครับ`;
      case '9': return `${name} ได้ 9 สุ่มมินิเกมครับ`;
      case '10': return `${name} ได้ 10 เลอะ โปะแป้งครับ`;
      case 'J': return `${name} ได้แจ็ค ถือสิทธิ์จับหน้าครับ`;
      case 'Q': return `${name} ได้แหม่ม เพื่อนไม่คบ ห้ามคุยห้ามสบตาครับ`;
      case 'K': return `${name} ได้คิงครับ กำลังสุ่มภารกิจ`;
      default: return `${name} ได้ ${draw.card.rank}`;
    }
  }

  // ==================== SUMMARY RENDERING (HOST & PLAYER) ====================
  function renderSummaryState(state) {
    showView('view-summary');
    const summary = state.summary;
    if (!summary) return;

    if (app.role === 'host' && !app.lastAnnouncedSummary) {
      app.lastAnnouncedSummary = true;
      if (summary.topDrinkers.length > 0) {
        const names = summary.topDrinkers.map((p) => p.name).join(' และ ');
        voice.speak(`จบเกมแล้วครับ คนโดนเยอะสุดคือ ${names} ทั้งหมด ${summary.maxShots} แก้วครับ`);
      } else {
        voice.speak('จบเกมแล้วครับ');
      }
    }

    $('summary-total-rounds').textContent = summary.totalRounds;
    $('summary-total-shots').textContent = summary.totalShots;

    const topAvatarsEl = $('summary-top-avatars');
    if (summary.topDrinkers.length > 0) {
      topAvatarsEl.innerHTML = summary.topDrinkers
        .map((p) => buildAvatarHtml(p, 'avatar-xl'))
        .join('');
      $('summary-top-names').textContent = summary.topDrinkers.map((p) => p.name).join(' & ');
      $('summary-top-shots').textContent = `${summary.maxShots} แก้ว`;
    } else {
      topAvatarsEl.innerHTML = '';
      $('summary-top-names').textContent = 'ยังไม่มีใครโดนช็อต';
      $('summary-top-shots').textContent = '0 แก้ว';
    }

    const board = $('summary-leaderboard');
    board.innerHTML = '';
    const maxVal = Math.max(1, summary.maxShots);
    const topIds = new Set(summary.topDrinkers.map((p) => p.id));
    const safeIds = new Set(
      summary.maxShots > 0 ? summary.safestPlayers.map((p) => p.id) : []
    );

    summary.leaderboard.forEach((p, idx) => {
      const pct = Math.round((p.shots / maxVal) * 100);
      const isTop = topIds.has(p.id);
      const isSafe = !isTop && safeIds.has(p.id);
      const f = p.fouls || {};
      const foulParts = [];
      if (f.point) foulParts.push(`ชี้ ${f.point}`);
      if (f.pee) foulParts.push(`ฉี่ ${f.pee}`);
      if (f.q_talk) foulParts.push(`คุยกับ Q ${f.q_talk}`);
      if (f.j_last) foulParts.push(`จับหน้าช้า ${f.j_last}`);

      const row = document.createElement('div');
      row.className = 'leader-row' + (isTop ? ' is-top' : '');
      row.innerHTML = `
        <div class="leader-rank">#${idx + 1}</div>
        ${buildAvatarHtml(p, 'avatar-sm')}
        <div class="leader-info">
          <div class="leader-name-row">
            <span class="leader-name">${escapeHtml(p.name)}</span>
            ${isTop ? '<span class="leader-badge">โดนเยอะสุด</span>' : ''}
            ${isSafe ? '<span class="leader-badge safe">สายรอดตัว</span>' : ''}
            ${foulParts.length ? `<span class="leader-fouls">(${foulParts.join(' / ')})</span>` : ''}
          </div>
          <div class="leader-bar-track">
            <div class="leader-bar-fill" style="width:${pct}%"></div>
          </div>
        </div>
        <div class="leader-shots">${p.shots} แก้ว</div>
      `;
      board.appendChild(row);
    });

    const isHost = app.role === 'host';
    $('summary-host-actions').classList.toggle('hidden', !isHost);
    $('summary-player-wait').classList.toggle('hidden', isHost);
  }

  // ==================== HOST RENDERING ====================
  function renderHostState(state) {
    if (!$('buddy-modal').classList.contains('hidden')) {
      renderBuddyModal(state);
    }

    if (state.phase === 'summary') {
      renderSummaryState(state);
      return;
    }

    if (state.phase === 'lobby') {
      showView('view-host-lobby');
      $('host-lobby-code').textContent = state.code;
      $('host-player-count').textContent = state.players.length;
      $('btn-start-game').disabled = state.players.length < 2;

      const listEl = $('host-lobby-players');
      if (state.players.length === 0) {
        listEl.innerHTML = `<div class="empty-players">รอเพื่อนสแกน QR หรือกรอกรหัสเข้าวง (อย่างน้อย 2 คน)</div>`;
      } else {
        listEl.innerHTML = '';
        state.players.forEach((p, idx) => {
          const chip = document.createElement('div');
          chip.className = 'lobby-player-chip' + (!p.connected ? ' offline' : '');
          chip.innerHTML = `
            <span class="lobby-seat-num">#${idx + 1}</span>
            ${buildAvatarHtml(p, 'avatar-md')}
            <div class="lobby-player-name">${escapeHtml(p.name)}</div>
            <div class="lobby-player-controls">
              <button class="mini-ctrl-btn" data-move="left" title="ย้ายไปซ้าย" ${idx === 0 ? 'disabled' : ''}>◀</button>
              <button class="mini-ctrl-btn" data-move="right" title="ย้ายไปขวา" ${idx === state.players.length - 1 ? 'disabled' : ''}>▶</button>
              <button class="mini-ctrl-btn kick" data-kick="1" title="นำออก">✕</button>
            </div>
          `;
          chip.querySelector('[data-move="left"]').addEventListener('click', () => {
            socket.emit('host:move_player', { code: state.code, playerId: p.id, direction: 'left' });
          });
          chip.querySelector('[data-move="right"]').addEventListener('click', () => {
            socket.emit('host:move_player', { code: state.code, playerId: p.id, direction: 'right' });
          });
          chip.querySelector('[data-kick]').addEventListener('click', () => {
            socket.emit('host:kick_player', { code: state.code, playerId: p.id });
          });
          listEl.appendChild(chip);
        });
      }
      return;
    }

    // Playing Phase (MC Monitor)
    app.lastAnnouncedSummary = false;
    showView('view-host-game');
    $('host-game-code').textContent = state.code;
    $('host-round-count').textContent = state.round;
    $('host-waiting-round').textContent = state.round;
    $('host-deck-count').textContent = state.deckRemaining;
    $('host-king-count').textContent = state.kingsDrawn;

    const currentPlayer = state.players.find((p) => p.id === state.currentPlayerId);
    setAvatarElement($('host-current-avatar'), currentPlayer);
    $('host-current-player').textContent = currentPlayer ? currentPlayer.name : '-';
    $('host-waiting-name').textContent = currentPlayer ? currentPlayer.name : 'ผู้เล่น';

    // Seating / Turn Strip
    const strip = $('host-turn-strip');
    strip.innerHTML = '';
    const affectedSet = new Set(state.currentDraw?.affectedPlayerIds || []);
    state.players.forEach((p) => {
      const pill = document.createElement('div');
      pill.className = 'turn-player-pill';
      if (p.id === state.currentPlayerId) pill.classList.add('active-turn');
      if (affectedSet.has(p.id)) pill.classList.add('affected');
      if (!p.connected) pill.classList.add('offline');

      const buddy = p.buddyId ? state.players.find((b) => b.id === p.buddyId) : null;
      let tags = '';
      if (state.jHolderId === p.id) tags += `<span class="tp-tag tp-tag-j">J</span>`;
      if (state.qHolderId === p.id) tags += `<span class="tp-tag tp-tag-q">Q</span>`;
      if (state.kHolderId === p.id) tags += `<span class="tp-tag tp-tag-k">K</span>`;

      pill.innerHTML = `
        ${buildAvatarHtml(p, 'avatar-sm')}
        <div class="tp-info">
          <span class="tp-name">#${p.seatNumber} ${escapeHtml(p.name)}</span>
          ${buddy ? `<span class="tp-buddy">บัดดี้: ${escapeHtml(buddy.name)}</span>` : ''}
        </div>
        ${tags ? `<div class="tp-tags">${tags}</div>` : ''}
        <div class="tp-shot-ctrl">
          <button type="button" class="shot-step-btn" data-shot="-1" title="ลด 1 แก้ว">-</button>
          <span class="tp-shot-count">${p.shots} แก้ว</span>
          <button type="button" class="shot-step-btn plus" data-shot="1" title="เพิ่ม 1 แก้ว">+</button>
        </div>
      `;
      pill.querySelector('[data-shot="-1"]').addEventListener('click', () => {
        socket.emit('host:adjust_shot', { code: state.code, playerId: p.id, delta: -1 });
      });
      pill.querySelector('[data-shot="1"]').addEventListener('click', () => {
        socket.emit('host:adjust_shot', { code: state.code, playerId: p.id, delta: 1 });
      });
      strip.appendChild(pill);
    });

    // Pending Foul Queue (MC Approval)
    const foulQueue = $('host-foul-queue');
    const fouls = state.pendingFouls || [];
    if (fouls.length === 0) {
      foulQueue.classList.add('hidden');
      foulQueue.innerHTML = '';
    } else {
      foulQueue.classList.remove('hidden');
      foulQueue.innerHTML = '';
      fouls.forEach((f) => {
        const card = document.createElement('div');
        card.className = 'foul-alert-card';
        card.innerHTML = `
          <div class="foul-alert-left">
            ${buildAvatarHtml({ name: f.accusedName, photo: f.accusedPhoto, accentColor: f.accusedColor }, 'avatar-sm')}
            <div class="foul-alert-text">
              <div class="foul-alert-title">${escapeHtml(f.accusedName)} — ข้อหา: ${escapeHtml(f.reasonLabel)}</div>
              <div class="foul-alert-sub">แจ้งจับผิดโดย ${escapeHtml(f.reporterName)}</div>
            </div>
          </div>
          <div class="foul-alert-actions">
            <button type="button" class="btn btn-accent btn-xs" data-approve="1">ยืนยัน (+1 แก้ว)</button>
            <button type="button" class="btn btn-ghost btn-xs" data-dismiss="1">ยกฟ้อง</button>
          </div>
        `;
        card.querySelector('[data-approve]').addEventListener('click', () => {
          socket.emit('host:resolve_foul', { code: state.code, foulId: f.id, approve: true });
        });
        card.querySelector('[data-dismiss]').addEventListener('click', () => {
          socket.emit('host:resolve_foul', { code: state.code, foulId: f.id, approve: false });
        });
        foulQueue.appendChild(card);
      });
    }

    // Persistent J, Q, K Holders
    const jHolder = state.players.find((p) => p.id === state.jHolderId);
    const qHolder = state.players.find((p) => p.id === state.qHolderId);
    const kHolder = state.players.find((p) => p.id === state.kHolderId);

    $('host-j-holder').innerHTML = jHolder
      ? `${buildAvatarHtml(jHolder, 'avatar-xs')}<span>${escapeHtml(jHolder.name)}</span>`
      : '<span class="meta-muted">ยังไม่มี</span>';
    $('btn-host-trigger-j').classList.toggle('hidden', !jHolder);

    $('host-q-holder').innerHTML = qHolder
      ? `${buildAvatarHtml(qHolder, 'avatar-xs')}<span>${escapeHtml(qHolder.name)}</span>`
      : '<span class="meta-muted">ยังไม่มี</span>';

    $('host-k-holder').innerHTML = kHolder
      ? `${buildAvatarHtml(kHolder, 'avatar-xs')}<span>${escapeHtml(kHolder.name)}</span>`
      : '<span class="meta-muted">ยังไม่มี</span>';

    const kRuleEl = $('host-k-rule');
    if (kHolder && state.activeKingChallenge) {
      kRuleEl.textContent = `${state.activeKingChallenge.title}: ${state.activeKingChallenge.text}`;
      kRuleEl.classList.remove('hidden');
    } else {
      kRuleEl.classList.add('hidden');
    }

    // Card & Info Box
    const draw = state.currentDraw;
    const card3d = $('host-card-3d');
    const btnDraw = $('btn-draw-card');
    const btnNext = $('btn-next-turn');

    if (!draw) {
      card3d.classList.remove('is-flipped');
      $('host-waiting-box').classList.remove('hidden');
      $('host-result-box').classList.add('hidden');
      btnDraw.classList.remove('hidden');
      btnNext.classList.add('hidden');
      btnDraw.textContent =
        state.deckRemaining === 0
          ? 'ไพ่หมดสำรับ — กดสับใหม่'
          : `สุ่มไพ่ให้ ${currentPlayer ? currentPlayer.name : ''}`;

      // Host-only AI Voice: Call out whose turn it is
      if (currentPlayer) {
        const turnKey = `${state.round}-${state.turnIndex}-${currentPlayer.id}`;
        if (app.lastAnnouncedTurnKey !== turnKey) {
          app.lastAnnouncedTurnKey = turnKey;
          const prefix = state.turnIndex === 0 && state.round > 1 ? `เริ่มราวด์ที่ ${state.round} ครับ ` : '';
          voice.speak(`${prefix}ถึงตาของ ${currentPlayer.name} แล้วครับ`);
        }
      }
    } else {
      populateCardFront($('host-card-front'), draw.card);
      card3d.classList.add('is-flipped');
      $('host-waiting-box').classList.add('hidden');
      $('host-result-box').classList.remove('hidden');
      btnDraw.classList.add('hidden');
      btnNext.classList.remove('hidden');

      const rule = draw.card.rule;
      const rankPill = $('host-rule-rank-pill');
      rankPill.textContent = `${draw.card.rank} ${draw.card.symbol}`;
      rankPill.style.background = rule.badgeColor || '#b91c1c';
      $('host-rule-subtitle').textContent = rule.subtitle;
      $('host-rule-title').textContent = rule.title;
      $('host-rule-desc').textContent = rule.description;

      // Affected callout
      const affectedBox = $('host-affected-box');
      if (draw.card.rank === '4') {
        affectedBox.textContent = `เพื่อนฝั่งซ้ายที่โดน: ${draw.leftPlayer.name}`;
        affectedBox.classList.remove('hidden');
      } else if (draw.card.rank === '6') {
        affectedBox.textContent = `เพื่อนฝั่งขวาที่โดน: ${draw.rightPlayer.name}`;
        affectedBox.classList.remove('hidden');
      } else if (draw.card.rank === '5') {
        affectedBox.textContent = `โดนทุกคนในวง (${state.players.length} คน)`;
        affectedBox.classList.remove('hidden');
      } else if (draw.card.rank === 'A' || draw.card.rank === '10') {
        affectedBox.textContent = `ผู้รับบทลงโทษ: ${draw.player.name}`;
        affectedBox.classList.remove('hidden');
      } else {
        affectedBox.classList.add('hidden');
      }

      // Target Picker for Card 2 / 3
      const pickerWrap = $('host-target-picker');
      if (draw.card.rank === '2' || draw.card.rank === '3') {
        const maxPick = draw.card.rank === '2' ? 1 : 2;
        pickerWrap.classList.remove('hidden');
        $('host-target-picker-label').textContent = `เลือกเพื่อนที่โดนด้วย (${draw.selectedTargetIds.length}/${maxPick} คน):`;
        renderTargetButtons($('host-target-buttons'), state, draw, maxPick);
      } else {
        pickerWrap.classList.add('hidden');
      }

      // Buddy Quick Picker for Card 7
      const buddyPickerWrap = $('host-buddy-picker');
      if (draw.card.rank === '7') {
        buddyPickerWrap.classList.remove('hidden');
        renderBuddyPickerButtons($('host-buddy-buttons'), state, draw.player.id);
      } else {
        buddyPickerWrap.classList.add('hidden');
      }

      // Special Box for 9 & K
      const specialBox = $('host-special-box');
      const isNewDraw = app.lastDrawNonce !== draw.drawNonce;

      if (isNewDraw) {
        const burstCount = draw.card.rank === 'K' || draw.card.rank === '5' ? 44 : 26;
        triggerCardBurst($('host-card-3d'), draw.card.rule?.badgeColor || '#f59e0b', burstCount);
      }

      if (isNewDraw && draw.card.rank !== '9' && draw.card.rank !== 'K') {
        voice.speak(buildCardAnnouncement(draw));
      }

      if (draw.card.rank === '9' && draw.minigame) {
        specialBox.classList.remove('hidden', 'is-king');
        $('host-special-tag').textContent = 'MINI-GAME ROULETTE';
        if (isNewDraw) {
          specialBox.classList.add('spinning');
          $('host-special-text').textContent = 'กำลังสุ่มมินิเกม...';
          runRouletteEffect(
            'minigame',
            (label) => ($('host-special-title').textContent = label),
            () => {
              specialBox.classList.remove('spinning');
              $('host-special-title').textContent = draw.minigame.name;
              $('host-special-text').textContent = draw.minigame.rule;
              voice.speak(`${draw.player.name} ได้ 9 มินิเกม ${draw.minigame.name}`);
            }
          );
        } else {
          $('host-special-title').textContent = draw.minigame.name;
          $('host-special-text').textContent = draw.minigame.rule;
        }
      } else if (draw.card.rank === 'K' && draw.kingChallenge) {
        specialBox.classList.remove('hidden');
        specialBox.classList.add('is-king');
        const kNum = draw.kingChallenge.kingNumber;
        $('host-special-tag').textContent = draw.kingChallenge.isFinalKing
          ? 'FINAL KING (4/4)'
          : `KING DECREE (${kNum}/4)`;

        if (isNewDraw) {
          specialBox.classList.add('spinning');
          $('host-special-text').textContent = 'กำลังสุ่มภารกิจ King...';
          runRouletteEffect(
            'king',
            (label) => ($('host-special-title').textContent = label),
            () => {
              specialBox.classList.remove('spinning');
              $('host-special-title').textContent = draw.kingChallenge.title;
              $('host-special-text').textContent = draw.kingChallenge.text;
              voice.speak(draw.kingChallenge.text);
            }
          );
        } else {
          $('host-special-title').textContent = draw.kingChallenge.title;
          $('host-special-text').textContent = draw.kingChallenge.text;
        }
      } else {
        specialBox.classList.add('hidden');
      }

      app.lastDrawNonce = draw.drawNonce;
    }
  }

  // ==================== PLAYER RENDERING (MOBILE) ====================
  function renderPlayerState(state) {
    const me = state.players.find((p) => p.id === app.playerId);
    if (!me) return;

    if (state.phase === 'summary') {
      renderSummaryState(state);
      return;
    }

    if (state.phase === 'lobby') {
      showView('view-player-lobby');
      setAvatarElement($('player-lobby-avatar'), me);
      $('player-lobby-name').textContent = me.name;
      $('player-lobby-code').textContent = state.code;
      $('player-lobby-count').textContent = `ผู้เล่นในห้อง ${state.players.length} คน`;
      return;
    }

    showView('view-player-game');
    setAvatarElement($('player-game-avatar'), me);
    $('player-game-name').textContent = me.name;
    $('player-game-code').textContent = state.code;
    $('player-round-count').textContent = state.round;
    $('player-my-shots').textContent = me.shots || 0;

    // My Position & Persistent Court Roles (J / Q / K)
    const hasJ = state.jHolderId === me.id;
    const hasQ = state.qHolderId === me.id;
    const hasK = state.kHolderId === me.id;

    const rolePills = [`<span class="role-pill role-pill-seat">ที่นั่ง #${me.seatNumber}</span>`];
    if (hasJ) rolePills.push(`<span class="role-pill role-pill-j">J จับหน้า</span>`);
    if (hasQ) rolePills.push(`<span class="role-pill role-pill-q">Q เพื่อนไม่คบ</span>`);
    if (hasK) rolePills.push(`<span class="role-pill role-pill-k">K กษัตริย์</span>`);
    if (!hasJ && !hasQ && !hasK) {
      rolePills.push(`<span class="meta-muted">ผู้เล่นปกติ</span>`);
    }
    $('player-my-role').innerHTML = rolePills.join('');
    $('btn-player-trigger-j').classList.toggle('hidden', !hasJ);

    // My Buddy Display
    const myBuddy = me.buddyId ? state.players.find((b) => b.id === me.buddyId) : null;
    $('player-my-buddy').innerHTML = myBuddy
      ? `${buildAvatarHtml(myBuddy, 'avatar-xs')}<span>${escapeHtml(myBuddy.name)}</span>`
      : `<span class="meta-muted">ยังไม่มีบัดดี้</span>`;

    // Active King Rule Reminder Bar
    const kHolder = state.players.find((p) => p.id === state.kHolderId);
    const kingBar = $('player-active-king-bar');
    if (kHolder && state.activeKingChallenge) {
      $('player-active-king-text').textContent =
        `${kHolder.name}: ${state.activeKingChallenge.title}`;
      kingBar.classList.remove('hidden');
    } else {
      kingBar.classList.add('hidden');
    }

    // Turn calculation
    const n = state.players.length;
    const myIdx = state.players.findIndex((p) => p.id === me.id);
    const currentIdx = state.turnIndex % n;
    const currentPlayer = state.players[currentIdx];
    const isMyTurn = currentPlayer && currentPlayer.id === me.id;

    if (isMyTurn && app.lastTurnPlayerId !== me.id) {
      sound.myTurn();
      vibrate([120, 60, 120]);
    }
    app.lastTurnPlayerId = currentPlayer ? currentPlayer.id : null;

    const turnBanner = $('player-turn-banner');
    turnBanner.classList.toggle('is-my-turn', isMyTurn);

    if (isMyTurn) {
      $('player-turn-main').textContent = 'ถึงตาคุณแล้ว';
      $('player-turn-sub').textContent = state.currentDraw
        ? 'เปิดไพ่ของคุณเรียบร้อย'
        : 'รอหัวห้อง (MC) กดสุ่มไพ่ให้คุณ';
    } else {
      const turnsAway = (myIdx - currentIdx + n) % n;
      $('player-turn-main').textContent = `ตาของ ${currentPlayer.name}`;
      $('player-turn-sub').textContent =
        turnsAway === 1 ? 'ตาหน้าถึงตาคุณ' : `อีก ${turnsAway} ตาจะถึงตาคุณ`;
    }

    // Card Display in Phone
    const draw = state.currentDraw;
    const card3d = $('player-card-3d');
    const caption = $('player-card-caption');
    const hitBanner = $('player-hit-banner');

    if (!draw) {
      card3d.classList.remove('is-flipped');
      caption.classList.add('hidden');
      hitBanner.classList.add('hidden');
      $('player-card-back-hint').textContent = isMyTurn ? 'รอ MC สุ่มไพ่ให้คุณ' : 'รอ MC สุ่มไพ่';
      return;
    }

    populateCardFront($('player-card-front'), draw.card);
    card3d.classList.add('is-flipped');
    caption.classList.remove('hidden');

    const rule = draw.card.rule;
    $('player-rule-rank-tag').textContent = `${draw.card.rank} ${draw.card.symbol} — ${rule.subtitle}`;
    $('player-rule-title').textContent = rule.title;
    $('player-rule-desc').textContent = rule.description;

    // Hit & Buddy Hit Alerts
    const affectedIds = draw.affectedPlayerIds || [];
    const isAffected = affectedIds.includes(me.id);
    const isBuddyAffected = myBuddy && affectedIds.includes(myBuddy.id);
    const isNewDraw = app.lastDrawNonce !== draw.drawNonce;

    if (isNewDraw) {
      const burstCount = draw.card.rank === 'K' || draw.card.rank === '5' ? 32 : 18;
      triggerCardBurst($('player-card-3d'), draw.card.rule?.badgeColor || '#f59e0b', burstCount);
    }

    hitBanner.style.background = '';
    if (isAffected) {
      let hitMsg = 'คุณโดนในตานี้';
      if (draw.card.rank === '4') hitMsg = 'คุณคือเพื่อนฝั่งซ้าย — คุณโดน';
      else if (draw.card.rank === '6') hitMsg = 'คุณคือเพื่อนฝั่งขวา — คุณโดน';
      else if (draw.card.rank === '5') hitMsg = 'โดนทุกคนในวง';
      else if (draw.card.rank === '10') hitMsg = 'เลอะ — เตรียมโปะแป้ง';
      else if (draw.card.rank === 'K') hitMsg = 'คุณได้รับตำแหน่ง King ประจำรอบ';
      else if (draw.card.rank === '2' || draw.card.rank === '3') {
        hitMsg = isMyTurn ? 'เลือกเพื่อนมาร่วมโดนด้วยกัน' : `${draw.player.name} เลือกคุณมาโดนด้วย`;
      }
      hitBanner.textContent = hitMsg;
      hitBanner.classList.remove('hidden');
      if (isNewDraw) {
        sound.hitAlert();
        vibrate([200, 80, 200]);
      }
    } else if (isBuddyAffected) {
      hitBanner.textContent = `บัดดี้ของคุณ (${myBuddy.name}) โดนในตานี้`;
      hitBanner.style.background = 'linear-gradient(135deg, #b45309, #92400e)';
      hitBanner.classList.remove('hidden');
      if (isNewDraw) {
        sound.hitAlert();
        vibrate([140, 70, 140]);
      }
    } else if (draw.card.rank === '8' && isMyTurn) {
      hitBanner.textContent = 'รอดตัว — พักผ่อนสบายๆ ในตานี้';
      hitBanner.style.background = 'linear-gradient(135deg, #059669, #047857)';
      hitBanner.classList.remove('hidden');
    } else {
      hitBanner.classList.add('hidden');
    }

    // Special 9 or K prompt
    const pSpecial = $('player-special-box');
    if (draw.card.rank === '9' && draw.minigame) {
      pSpecial.classList.remove('hidden', 'is-king');
      $('player-special-title').textContent = draw.minigame.name;
      $('player-special-text').textContent = draw.minigame.rule;
    } else if (draw.card.rank === 'K' && draw.kingChallenge) {
      pSpecial.classList.remove('hidden');
      pSpecial.classList.add('is-king');
      $('player-special-title').textContent = draw.kingChallenge.title;
      $('player-special-text').textContent = draw.kingChallenge.text;
    } else {
      pSpecial.classList.add('hidden');
    }

    // Target Picker on phone ONLY if my turn and card is 2 or 3
    const pPicker = $('player-target-picker');
    if (isMyTurn && (draw.card.rank === '2' || draw.card.rank === '3')) {
      const maxPick = draw.card.rank === '2' ? 1 : 2;
      pPicker.classList.remove('hidden');
      $('player-target-picker-label').textContent = `แตะเลือกเพื่อนให้โดนด้วย (${draw.selectedTargetIds.length}/${maxPick} คน):`;
      renderTargetButtons($('player-target-buttons'), state, draw, maxPick);
    } else {
      pPicker.classList.add('hidden');
    }

    // Buddy Picker on phone ONLY if my turn and card is 7
    const pBuddyPicker = $('player-buddy-picker');
    if (isMyTurn && draw.card.rank === '7') {
      pBuddyPicker.classList.remove('hidden');
      renderBuddyPickerButtons($('player-buddy-buttons'), state, me.id);
    } else {
      pBuddyPicker.classList.add('hidden');
    }

    app.lastDrawNonce = draw.drawNonce;
  }

  function renderTargetButtons(container, state, draw, maxPick) {
    container.innerHTML = '';
    const selected = new Set(draw.selectedTargetIds || []);
    state.players
      .filter((p) => p.id !== draw.player.id)
      .forEach((p) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'target-btn' + (selected.has(p.id) ? ' selected' : '');
        btn.innerHTML = `${buildAvatarHtml(p, 'avatar-xs')}<span>${escapeHtml(p.name)}</span>`;
        btn.addEventListener('click', () => {
          const next = new Set(selected);
          if (next.has(p.id)) next.delete(p.id);
          else {
            if (next.size >= maxPick) next.delete(next.values().next().value);
            next.add(p.id);
          }
          socket.emit('game:select_targets', { code: state.code, targetIds: Array.from(next) });
        });
        container.appendChild(btn);
      });
  }

  function renderBuddyPickerButtons(container, state, ownerId) {
    container.innerHTML = '';
    const owner = state.players.find((p) => p.id === ownerId);
    const currentBuddyId = owner?.buddyId || null;

    state.players
      .filter((p) => p.id !== ownerId)
      .forEach((p) => {
        const isCurrent = p.id === currentBuddyId;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'target-btn' + (isCurrent ? ' selected' : '');
        btn.innerHTML = `${buildAvatarHtml(p, 'avatar-xs')}<span>${escapeHtml(p.name)}</span>`;
        btn.addEventListener('click', () => {
          socket.emit('game:set_buddy', {
            code: state.code,
            playerAId: ownerId,
            playerBId: isCurrent ? null : p.id
          });
        });
        container.appendChild(btn);
      });
  }

  // ==================== SOCKET LISTENERS ====================
  socket.on('room:state', (state) => {
    app.roomState = state;
    if (app.role === 'host') renderHostState(state);
    else if (app.role === 'player') renderPlayerState(state);
  });

  socket.on('game:card_drawn', () => sound.cardFlip());

  socket.on('host:foul_alert', () => {
    sound.hitAlert();
  });

  socket.on('room:toast', ({ message, type }) => {
    if (type === 'join') sound.joinPop();
    if (type === 'foul') sound.hitAlert();
    showToast(message);
  });

  socket.on('game:j_alert', ({ holderName, holderPhoto, holderColor }) => {
    sound.jAlarm();
    vibrate([250, 100, 250, 100, 250]);
    $('j-overlay-avatar').innerHTML = buildAvatarHtml(
      { name: holderName, photo: holderPhoto, accentColor: holderColor },
      'avatar-xl'
    );
    $('j-overlay-title').textContent = `${holderName} แตะหน้าแล้ว`;
    $('j-overlay').classList.remove('hidden');
  });

  socket.on('player:kicked', () => {
    clearSession();
    app.role = null;
    app.roomCode = null;
    app.playerId = null;
    showToast('หัวห้องนำคุณออกจากห้องแล้ว');
    showView('view-home');
  });

  // ==================== SINGLE-DEVICE QUICK PLAY MODE ====================
  function pickUnusedLocal(list, usedSet) {
    if (!list || !list.length) return null;
    let avail = list.filter((i) => !usedSet.has(i.id));
    if (!avail.length) {
      usedSet.clear();
      avail = list;
    }
    const chosen = avail[Math.floor(Math.random() * avail.length)];
    usedSet.add(chosen.id);
    return chosen;
  }

  async function initSoloDeck(announce = false) {
    try {
      const res = await fetch('/api/quick-deck', { cache: 'no-store' });
      const data = await res.json();
      app.solo.deck = data.deck || [];
      app.solo.currentCard = null;
      app.solo.kingsDrawn = 0;
      app.solo.history = [];
      app.solo.usedMini.clear();
      app.solo.usedKing.clear();
      $('solo-deck-count').textContent = app.solo.deck.length;
      $('solo-king-count').textContent = '0';
      $('solo-card-3d').classList.remove('is-flipped');
      $('solo-waiting-box').classList.remove('hidden');
      $('solo-result-box').classList.add('hidden');
      $('btn-solo-draw').textContent = 'สุ่มไพ่!';
      $('solo-history-strip').innerHTML = '<span class="hint-text">ยังไม่ได้เปิดไพ่</span>';
      if (announce) showToast('สับสำรับไพ่ 52 ใบใหม่เรียบร้อยแล้ว');
    } catch (_) {
      showToast('โหลดสำรับไพ่ไม่สำเร็จ กรุณาลองใหม่');
    }
  }

  function renderSoloHistory() {
    const el = $('solo-history-strip');
    if (!app.solo.history.length) {
      el.innerHTML = '<span class="hint-text">ยังไม่ได้เปิดไพ่</span>';
      return;
    }
    el.innerHTML = app.solo.history
      .slice(0, 10)
      .map((c) => `<span class="pill pill-sm" style="border-color:${c.color === 'red' ? 'rgba(225,29,72,0.5)' : 'var(--border)'};color:${c.color === 'red' ? '#fda4af' : '#f3d58d'}">${c.rank} ${c.symbol}</span>`)
      .join('');
  }

  function showSoloSpecial(card) {
    const box = $('solo-special-box');
    if (card.rank === '9') {
      const mg = pickUnusedLocal(app.meta.miniGames || [], app.solo.usedMini);
      if (!mg) return;
      box.classList.remove('hidden', 'is-king');
      $('solo-special-tag').textContent = 'MINI-GAME ROULETTE';
      box.classList.add('spinning');
      $('solo-special-text').textContent = 'กำลังสุ่มมินิเกม...';
      runRouletteEffect(
        'minigame',
        (lbl) => ($('solo-special-title').textContent = lbl),
        () => {
          box.classList.remove('spinning');
          $('solo-special-title').textContent = mg.name;
          $('solo-special-text').textContent = mg.rule;
          voice.speak(`ได้ 9 มินิเกม ${mg.name}`);
        }
      );
    } else if (card.rank === 'K') {
      const kc = pickUnusedLocal(app.meta.kingChallenges || [], app.solo.usedKing);
      if (!kc) return;
      const text = kc.text.replace(/\{player\}/g, 'เจ้าของตา');
      box.classList.remove('hidden');
      box.classList.add('is-king');
      $('solo-special-tag').textContent =
        app.solo.kingsDrawn === 4 ? 'FINAL KING (4/4)' : `KING DECREE (${app.solo.kingsDrawn}/4)`;
      box.classList.add('spinning');
      $('solo-special-text').textContent = 'กำลังสุ่มภารกิจ King...';
      runRouletteEffect(
        'king',
        (lbl) => ($('solo-special-title').textContent = lbl),
        () => {
          box.classList.remove('spinning');
          $('solo-special-title').textContent = kc.title;
          $('solo-special-text').textContent = text;
          voice.speak(text);
        }
      );
    } else {
      box.classList.add('hidden');
    }
  }

  function drawSoloCard() {
    if (app.solo.busy) return;
    if (app.solo.deck.length === 0) {
      initSoloDeck(true);
      return;
    }
    app.solo.busy = true;
    const card3d = $('solo-card-3d');
    const wasFlipped = card3d.classList.contains('is-flipped');

    const revealNext = () => {
      const card = app.solo.deck.pop();
      app.solo.currentCard = card;
      if (card.rank === 'K') app.solo.kingsDrawn++;
      app.solo.history.unshift(card);

      $('solo-deck-count').textContent = app.solo.deck.length;
      $('solo-king-count').textContent = app.solo.kingsDrawn;
      $('btn-solo-draw').textContent = app.solo.deck.length === 0 ? 'ไพ่หมดสำรับ — กดสับใหม่' : 'สุ่มไพ่ใบถัดไป';

      populateCardFront($('solo-card-front'), card);
      card3d.classList.add('is-flipped');
      sound.cardFlip();
      triggerCardBurst(card3d, card.rule?.badgeColor || '#f59e0b', card.rank === 'K' || card.rank === '5' ? 42 : 24);

      $('solo-waiting-box').classList.add('hidden');
      $('solo-result-box').classList.remove('hidden');
      const rankPill = $('solo-rule-rank-pill');
      rankPill.textContent = `${card.rank} ${card.symbol}`;
      rankPill.style.background = card.rule.badgeColor || '#b91c1c';
      $('solo-rule-subtitle').textContent = card.rule.subtitle;
      $('solo-rule-title').textContent = card.rule.title;
      $('solo-rule-desc').textContent = card.rule.description;

      renderSoloHistory();

      if (card.rank === '9' || card.rank === 'K') {
        showSoloSpecial(card);
      } else {
        $('solo-special-box').classList.add('hidden');
        voice.speak(buildCardAnnouncement({ card, player: { name: '' } }).trim());
      }

      app.solo.busy = false;
    };

    if (wasFlipped) {
      card3d.classList.remove('is-flipped');
      setTimeout(revealNext, 260);
    } else {
      revealNext();
    }
  }

  // ==================== UI EVENT BINDINGS ====================
  $('btn-go-solo').addEventListener('click', async () => {
    sound.ensureContext();
    voice.unlock();
    requestWakeLock();
    app.role = 'solo';
    showView('view-solo-game');
    await initSoloDeck(false);
  });

  $('btn-solo-home').addEventListener('click', () => {
    app.role = null;
    voice.stop();
    showView('view-home');
  });

  $('btn-solo-draw').addEventListener('click', drawSoloCard);
  $('solo-card-3d').addEventListener('click', drawSoloCard);
  $('btn-solo-reshuffle').addEventListener('click', () => initSoloDeck(true));
  $('btn-solo-reroll').addEventListener('click', () => {
    if (app.solo.currentCard) showSoloSpecial(app.solo.currentCard);
  });

  $('btn-go-host').addEventListener('click', () => {
    sound.ensureContext();
    voice.unlock();
    socket.emit(
      'host:create_room',
      { originHost: window.location.host, originProtocol: window.location.protocol },
      (res) => {
      if (!res?.ok) {
        showToast(res?.error || 'สร้างห้องไม่สำเร็จ');
        return;
      }
      app.role = 'host';
      app.roomCode = res.code;
      app.roomState = res.state;
      requestWakeLock();
      $('host-qr-img').src = res.qrDataUrl;
      $('host-join-url').textContent = res.joinUrl;
      saveSession({ role: 'host', roomCode: res.code });
      renderHostState(res.state);
    });
  });

  $('btn-go-join').addEventListener('click', () => {
    sound.ensureContext();
    showView('view-player-join');
    $('input-room-code').focus();
  });

  $('btn-join-back').addEventListener('click', () => showView('view-home'));

  $('btn-host-home').addEventListener('click', () => {
    clearSession();
    app.role = null;
    app.roomCode = null;
    showView('view-home');
  });

  $('btn-player-leave').addEventListener('click', () => {
    clearSession();
    app.role = null;
    app.roomCode = null;
    app.playerId = null;
    showView('view-home');
  });

  $('form-player-join').addEventListener('submit', (e) => {
    e.preventDefault();
    sound.ensureContext();
    stopWebcam();
    const code = $('input-room-code').value.trim();
    const name = $('input-player-name').value.trim();
    const errBox = $('join-error');
    errBox.classList.add('hidden');

    socket.emit(
      'player:join_room',
      { code, name, photo: app.selfieDataUrl },
      (res) => {
        if (!res?.ok) {
          errBox.textContent = res?.error || 'เข้าห้องไม่สำเร็จ';
          errBox.classList.remove('hidden');
          return;
        }
        app.role = 'player';
        app.roomCode = code;
        app.playerId = res.playerId;
        app.roomState = res.state;
        saveSession({
          role: 'player',
          roomCode: code,
          playerId: res.playerId,
          name
        });
        renderPlayerState(res.state);
      }
    );
  });

  $('btn-start-game').addEventListener('click', () => {
    voice.unlock();
    app.lastAnnouncedTurnKey = null;
    socket.emit('host:start_game', { code: app.roomCode }, (res) => {
      if (res && !res.ok) showToast(res.error);
    });
  });

  $('btn-draw-card').addEventListener('click', () => {
    if (!app.roomState) return;
    if (app.roomState.deckRemaining === 0) {
      socket.emit('host:reshuffle_deck', { code: app.roomCode });
      return;
    }
    socket.emit('host:draw_card', { code: app.roomCode }, (res) => {
      if (res && !res.ok) showToast(res.error);
    });
  });

  // Tap directly on the 3D card on iPad to Draw or go Next Turn
  $('host-card-3d').addEventListener('click', () => {
    if (app.role !== 'host' || app.roomState?.phase !== 'playing') return;
    if (!app.roomState.currentDraw) {
      $('btn-draw-card').click();
    }
  });

  $('btn-next-turn').addEventListener('click', () => {
    socket.emit('host:next_turn', { code: app.roomCode });
  });

  $('btn-reroll-special').addEventListener('click', () => {
    socket.emit('host:reroll_special', { code: app.roomCode });
  });

  $('btn-host-reshuffle').addEventListener('click', () => {
    socket.emit('host:reshuffle_deck', { code: app.roomCode });
  });

  $('btn-host-lobby-back').addEventListener('click', () => {
    socket.emit('host:back_to_lobby', { code: app.roomCode });
  });

  $('btn-host-end-game').addEventListener('click', () => {
    sound.kingFanfare();
    socket.emit('host:end_game', { code: app.roomCode });
  });

  $('btn-summary-play-again').addEventListener('click', () => {
    socket.emit('host:start_game', { code: app.roomCode }, (res) => {
      if (res && !res.ok) showToast(res.error);
    });
  });

  $('btn-summary-lobby').addEventListener('click', () => {
    socket.emit('host:back_to_lobby', { code: app.roomCode });
  });

  $('btn-open-buddy-modal').addEventListener('click', openBuddyModal);
  $('btn-close-buddy').addEventListener('click', closeBuddyModal);
  $('buddy-modal-backdrop').addEventListener('click', closeBuddyModal);

  $('btn-open-foul-modal').addEventListener('click', openFoulModal);
  $('btn-close-foul').addEventListener('click', closeFoulModal);
  $('foul-modal-backdrop').addEventListener('click', closeFoulModal);

  $('btn-host-trigger-j').addEventListener('click', () => {
    socket.emit('game:trigger_j', { code: app.roomCode });
  });

  $('btn-player-trigger-j').addEventListener('click', () => {
    socket.emit('game:trigger_j', { code: app.roomCode });
  });

  $('btn-close-j-overlay').addEventListener('click', () => {
    $('j-overlay').classList.add('hidden');
  });

  $('btn-open-rules-home').addEventListener('click', openRulesModal);
  document.querySelectorAll('.btn-open-rules').forEach((btn) =>
    btn.addEventListener('click', openRulesModal)
  );
  $('btn-close-rules').addEventListener('click', closeRulesModal);
  $('rules-modal-backdrop').addEventListener('click', closeRulesModal);

  document.querySelectorAll('.btn-toggle-voice').forEach((btn) => {
    btn.addEventListener('click', () => {
      voice.unlock();
      const enabled = voice.toggle();
      document.querySelectorAll('.btn-toggle-voice').forEach((b) => {
        b.textContent = enabled ? 'เสียงพากย์: เปิด' : 'เสียงพากย์: ปิด';
      });
      if (enabled) voice.speak('เปิดเสียงพากย์แล้วครับ');
    });
  });

  document.querySelectorAll('.btn-toggle-sound').forEach((btn) => {
    btn.addEventListener('click', () => {
      const muted = sound.toggleMute();
      document.querySelectorAll('.btn-toggle-sound').forEach((b) => {
        b.textContent = muted ? 'เสียง: ปิด' : 'เสียง: เปิด';
      });
    });
  });

  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Space') return;
    if (!$('rules-modal').classList.contains('hidden')) return;
    if (!$('buddy-modal').classList.contains('hidden')) return;
    if (app.role === 'solo') {
      e.preventDefault();
      drawSoloCard();
      return;
    }
    if (app.role !== 'host' || app.roomState?.phase !== 'playing') return;
    e.preventDefault();
    if (!app.roomState.currentDraw) $('btn-draw-card').click();
    else $('btn-next-turn').click();
  });

  // ==================== STARTUP ====================
  async function init() {
    await loadMeta();

    const params = new URLSearchParams(window.location.search);
    const urlCode = params.get('code');
    if (urlCode && /^\d{4}$/.test(urlCode.trim())) {
      $('input-room-code').value = urlCode.trim();
      showView('view-player-join');
      $('input-player-name').focus();
      return;
    }

    const saved = loadSession();
    if (saved?.role === 'host' && saved.roomCode) {
      socket.emit(
        'host:rejoin_room',
        {
          code: saved.roomCode,
          originHost: window.location.host,
          originProtocol: window.location.protocol
        },
        (res) => {
          if (res?.ok) {
            app.role = 'host';
            app.roomCode = res.code;
            app.roomState = res.state;
            $('host-qr-img').src = res.qrDataUrl;
            $('host-join-url').textContent = res.joinUrl;
            renderHostState(res.state);
          } else {
            clearSession();
          }
        }
      );
    } else if (saved?.role === 'player' && saved.roomCode && saved.playerId) {
      socket.emit(
        'player:join_room',
        { code: saved.roomCode, name: saved.name, playerId: saved.playerId },
        (res) => {
          if (res?.ok) {
            app.role = 'player';
            app.roomCode = saved.roomCode;
            app.playerId = res.playerId;
            app.roomState = res.state;
            renderPlayerState(res.state);
          } else {
            clearSession();
          }
        }
      );
    }
  }

  // Keep Render/cloud instance awake while Host/Player tab is open
  setInterval(() => {
    fetch('/api/meta', { cache: 'no-store' }).catch(() => {});
  }, 4 * 60 * 1000);

  init();
})();
