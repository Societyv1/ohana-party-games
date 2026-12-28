(() => {
  const socket = io('/werewolf');
  const sound = window.OhanaSound;
  const voice = window.OhanaVoice;

  const ww = {
    role: null, // 'host' | 'player'
    roomCode: null,
    playerId: null,
    selfieDataUrl: null,
    webcamStream: null,
    wakeLock: null,
    state: null,
    privateData: null,
    hostMonitor: null, // { roles, nightActions, lastProtectedId, wolfKillLimit, logs }
    showRolesOnHost: true,
    metaRoles: {},
    lastVoiceKey: null,
    timerSeconds: 180,
    timerInterval: null
  };

  const STORAGE_KEY = 'ohana_werewolf_session_v3';
  const $ = (id) => document.getElementById(id);

  function showView(id) {
    stopWebcam();
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    $(id)?.classList.add('active');
  }

  function showToast(message) {
    const c = $('toast-container');
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    c.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s ease';
      setTimeout(() => el.remove(), 260);
    }, 3200);
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getInitials(name) {
    return String(name || '?').trim().slice(0, 2).toUpperCase();
  }

  function buildAvatarHtml(p, sizeClass = 'avatar-sm') {
    const color = p?.accentColor || '#b45309';
    if (p?.photo) {
      return `<div class="avatar-circle ${sizeClass}"><img src="${p.photo}" alt="${escapeHtml(p.name)}" /></div>`;
    }
    return `<div class="avatar-circle ${sizeClass}" style="background:${color}">${escapeHtml(getInitials(p?.name))}</div>`;
  }

  function setAvatarEl(el, p) {
    if (!el) return;
    if (p?.photo) {
      el.style.background = '#141720';
      el.innerHTML = `<img src="${p.photo}" alt="${escapeHtml(p.name)}" />`;
    } else {
      el.style.background = p?.accentColor || '#b45309';
      el.textContent = getInitials(p?.name);
    }
  }

  async function requestWakeLock() {
    if (!('wakeLock' in navigator)) return;
    try {
      if (!ww.wakeLock) {
        ww.wakeLock = await navigator.wakeLock.request('screen');
        ww.wakeLock.addEventListener('release', () => (ww.wakeLock = null));
      }
    } catch (_) {}
  }

  function saveSession(d) { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(d)); } catch (_) {} }
  function loadSession() { try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch (_) { return null; } }
  function clearSession() { try { localStorage.removeItem(STORAGE_KEY); } catch (_) {} }

  // ==================== SELFIE CAPTURE ====================
  function cropSquare(source, size = 160) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const sw = source.videoWidth || source.naturalWidth || source.width;
    const sh = source.videoHeight || source.naturalHeight || source.height;
    const m = Math.min(sw, sh);
    if (source.tagName === 'VIDEO') {
      ctx.translate(size, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(source, (sw - m) / 2, (sh - m) / 2, m, m, 0, 0, size, size);
    return canvas.toDataURL('image/jpeg', 0.78);
  }

  function setSelfie(url) {
    ww.selfieDataUrl = url;
    const prev = $('ww-selfie-preview');
    if (url) {
      prev.innerHTML = `<img src="${url}" alt="โปรไฟล์" />`;
      $('btn-ww-clear-selfie').classList.remove('hidden');
    } else {
      prev.innerHTML = `<svg viewBox="0 0 24 24" width="38" height="38" stroke="currentColor" stroke-width="1.5" fill="none"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>`;
      $('btn-ww-clear-selfie').classList.add('hidden');
    }
  }

  function stopWebcam() {
    if (ww.webcamStream) {
      ww.webcamStream.getTracks().forEach((t) => t.stop());
      ww.webcamStream = null;
    }
    const v = $('ww-webcam-video');
    if (v) { v.srcObject = null; v.classList.add('hidden'); }
    $('ww-selfie-preview')?.classList.remove('hidden');
    $('btn-ww-snap')?.classList.add('hidden');
  }

  $('input-ww-selfie').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopWebcam();
    const r = new FileReader();
    r.onload = () => {
      const img = new Image();
      img.onload = () => setSelfie(cropSquare(img, 160));
      img.src = r.result;
    };
    r.readAsDataURL(file);
  });

  $('btn-ww-webcam').addEventListener('click', async () => {
    if (!navigator.mediaDevices?.getUserMedia) return showToast('กรุณากดปุ่ม "ถ่ายรูป / เลือกรูป" แทน');
    try {
      stopWebcam();
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      ww.webcamStream = s;
      const v = $('ww-webcam-video');
      v.srcObject = s;
      v.classList.remove('hidden');
      $('ww-selfie-preview').classList.add('hidden');
      $('btn-ww-snap').classList.remove('hidden');
    } catch (_) {
      showToast('ไม่สามารถเปิดกล้องสดได้ กรุณากด "ถ่ายรูป / เลือกรูป" แทน');
    }
  });

  $('btn-ww-snap').addEventListener('click', () => {
    const v = $('ww-webcam-video');
    if (!v || !ww.webcamStream) return;
    setSelfie(cropSquare(v, 160));
    stopWebcam();
  });

  $('btn-ww-clear-selfie').addEventListener('click', () => {
    $('input-ww-selfie').value = '';
    setSelfie(null);
  });

  // ==================== HOLD TO PEEK SECRET CARD ====================
  const peekScene = $('ww-peek-scene');
  const roleCard3d = $('ww-role-card-3d');

  peekScene.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    roleCard3d.classList.add('is-flipped');
  });
  window.addEventListener('pointerup', () => roleCard3d.classList.remove('is-flipped'));
  window.addEventListener('pointercancel', () => roleCard3d.classList.remove('is-flipped'));
  peekScene.addEventListener('contextmenu', (e) => e.preventDefault());

  // ==================== DISCUSSION TIMER (HOST) ====================
  function updateTimerDisplay() {
    const m = String(Math.floor(ww.timerSeconds / 60)).padStart(2, '0');
    const s = String(ww.timerSeconds % 60).padStart(2, '0');
    $('ww-timer-display').textContent = `${m}:${s}`;
  }

  function stopTimer() {
    if (ww.timerInterval) { clearInterval(ww.timerInterval); ww.timerInterval = null; }
    $('btn-timer-toggle').textContent = 'เริ่มจับเวลา';
  }

  $('btn-timer-toggle').addEventListener('click', () => {
    if (ww.timerInterval) {
      stopTimer();
    } else {
      $('btn-timer-toggle').textContent = 'หยุดชั่วคราว';
      ww.timerInterval = setInterval(() => {
        if (ww.timerSeconds > 0) {
          ww.timerSeconds--;
          updateTimerDisplay();
          if (ww.timerSeconds === 0) {
            stopTimer();
            sound.jAlarm();
            voice.speak('หมดเวลาพูดคุยแล้วครับ เข้าสู่ช่วงโหวตได้เลยครับ');
          }
        }
      }, 1000);
    }
  });

  $('btn-timer-add30').addEventListener('click', () => { ww.timerSeconds += 30; updateTimerDisplay(); });
  $('btn-timer-reset').addEventListener('click', () => { stopTimer(); ww.timerSeconds = 180; updateTimerDisplay(); });

  // ==================== HOST VOICE NARRATION ====================
  function announceHostPhase(state) {
    const key = `${state.phase}-${state.nightNumber}-${state.nightStep || ''}-${state.winner || ''}`;
    if (ww.lastVoiceKey === key) return;
    ww.lastVoiceKey = key;

    if (state.phase === 'role_reveal') {
      voice.speak('แจกบทบาทเรียบร้อยแล้วครับ ให้ทุกคนแตะค้างแอบดูการ์ดบทบาทบนมือถือของตัวเองครับ');
    } else if (state.phase === 'night') {
      if (state.nightStep === 'werewolf') {
        if (state.wolfDoubleKillTonight) {
          voice.speak(`เข้าสู่คืนที่ ${state.nightNumber} ครับ ทุกคนหลับตา คืนนี้หมาป่าโกรธแค้นจากลูกหมาป่า ตื่นขึ้นมาชี้เลือกเหยื่อ 2 คนครับ`);
        } else {
          voice.speak(`เข้าสู่คืนที่ ${state.nightNumber} ครับ ทุกคนหลับตา ฝูงหมาป่าตื่นขึ้นมาชี้เลือกเหยื่อ 1 คนครับ`);
        }
      } else if (state.nightStep === 'guard') {
        voice.speak('ฝูงหมาป่าหลับตาครับ การ์ดตื่นขึ้นมาชี้เลือกคนที่จะปกป้องคืนนี้ครับ');
      } else if (state.nightStep === 'seer') {
        voice.speak('การ์ดหลับตาครับ ผู้หยั่งรู้ตื่นขึ้นมาชี้เลือกคนที่จะตรวจ 1 คนครับ');
      } else if (state.nightStep === 'spellcaster') {
        voice.speak('ผู้หยั่งรู้หลับตาครับ ผู้ร่ายคำสาปใบ้ตื่นขึ้นมาชี้เลือกคนที่จะสาปให้พูดไม่ได้ในเช้านี้ครับ');
      }
    } else if (state.phase === 'hunter_shot') {
      voice.speak(`นายพราน ${state.pendingHunterName} เสียชีวิต ชี้เลือกยิงลากผู้เล่น 1 คนตายตามไปด้วยได้เลยครับ`);
    } else if (state.phase === 'day') {
      const rep = state.lastNightReport;
      let msg = rep?.peaceful
        ? 'เช้าแล้วครับ ทุกคนลืมตา เมื่อคืนเป็นคืนที่สงบสุข ไม่มีใครเสียชีวิตครับ'
        : `เช้าแล้วครับ ทุกคนลืมตา เมื่อคืน ${(rep?.deaths || []).map((d) => d.name).join(' และ ')} เสียชีวิตครับ`;
      if (rep?.silencedName) {
        msg += ` และเช้านี้ ${rep.silencedName} ถูกคำสาปใบ้ ห้ามพูดหรือสื่อสารใดๆ ตลอดช่วงพูดคุยครับ`;
      }
      voice.speak(msg);
    } else if (state.phase === 'vote_result') {
      const vr = state.lastVoteReport;
      if (vr?.eliminated) {
        let msg = `${vr.eliminated.name} ถูกโหวตออกจากหมู่บ้านครับ`;
        if (vr.wolfCubTriggered) {
          msg += ' และเขาคือลูกหมาป่า คืนถัดไปฝูงหมาป่าจะได้กำจัดเหยื่อเพิ่มเป็น 2 คนครับ';
        }
        voice.speak(msg);
      } else {
        voice.speak('ผลโหวตเสมอกันครับ วันนี้ไม่มีใครถูกโหวตออก');
      }
    } else if (state.phase === 'game_over') {
      if (state.winner === 'fool') {
        voice.speak(`จบเกมแล้วครับ ${state.winnerName || ''} คือคนบ้า ถูกโหวตประหารสำเร็จ คนบ้าชนะเกมทันทีครับ`);
      } else if (state.winner === 'village') {
        voice.speak('จบเกมแล้วครับ ฝั่งชาวบ้านเป็นฝ่ายชนะ กำจัดหมาป่าได้หมดแล้วครับ');
      } else {
        voice.speak('จบเกมแล้วครับ ฝั่งหมาป่าเป็นฝ่ายชนะ ยึดหมู่บ้านได้สำเร็จครับ');
      }
    }
  }

  // ==================== HOST RENDERING (FULL MONITOR CONTROL + LOG) ====================
  function emitConfig() {
    if (!ww.roomCode) return;
    socket.emit('ww:host_config', {
      code: ww.roomCode,
      config: {
        werewolf: Number($('ww-cfg-wolves').textContent) || 1,
        villager: Math.max(0, Number($('ww-cfg-villagers').textContent) || 0),
        wolfcub: $('cfg-wolfcub').checked,
        minion: $('cfg-minion').checked,
        seer: $('cfg-seer').checked,
        guard: $('cfg-guard').checked,
        spellcaster: $('cfg-spellcaster').checked,
        hunter: $('cfg-hunter').checked,
        fool: $('cfg-fool').checked
      }
    });
  }

  function renderHostLog() {
    const list = $('ww-host-log-list');
    const logs = ww.hostMonitor?.logs || [];
    if (logs.length === 0) {
      list.innerHTML = `<div class="hint-text">ยังไม่มีบันทึกเหตุการณ์</div>`;
      return;
    }
    list.innerHTML = logs
      .map((item) => `
        <div class="ww-log-item">
          <div class="ww-log-meta">
            <span>${escapeHtml(item.tag)}</span>
            <span class="ww-log-time">${escapeHtml(item.time)}</span>
          </div>
          <div>${escapeHtml(item.message)}</div>
        </div>
      `)
      .join('');
  }

  function renderHost(state) {
    if (state.phase === 'lobby') {
      stopTimer();
      ww.lastVoiceKey = null;
      showView('view-ww-host-lobby');
      $('ww-lobby-code').textContent = state.code;
      $('ww-player-count').textContent = state.players.length;
      $('btn-ww-start').disabled = state.players.length < 4;

      $('ww-cfg-wolves').textContent = state.config.werewolf;
      $('ww-cfg-villagers').textContent = state.config.villager ?? 0;
      $('cfg-wolfcub').checked = Boolean(state.config.wolfcub);
      $('cfg-minion').checked = Boolean(state.config.minion);
      $('cfg-seer').checked = Boolean(state.config.seer);
      $('cfg-guard').checked = Boolean(state.config.guard);
      $('cfg-spellcaster').checked = Boolean(state.config.spellcaster);
      $('cfg-hunter').checked = Boolean(state.config.hunter);
      $('cfg-fool').checked = Boolean(state.config.fool);

      const totalRoles =
        (Number(state.config.werewolf) || 1) +
        (Number(state.config.villager) || 0) +
        (state.config.wolfcub ? 1 : 0) +
        (state.config.minion ? 1 : 0) +
        (state.config.seer ? 1 : 0) +
        (state.config.guard ? 1 : 0) +
        (state.config.spellcaster ? 1 : 0) +
        (state.config.hunter ? 1 : 0) +
        (state.config.fool ? 1 : 0);
      const badge = $('ww-cfg-total-badge');
      if (badge) {
        badge.textContent = `บทบาทรวม ${totalRoles} / ${state.players.length} คน`;
        const match = totalRoles === state.players.length && state.players.length >= 4;
        badge.style.borderColor = match ? 'rgba(52,211,153,0.6)' : 'rgba(245,158,11,0.6)';
        badge.style.color = match ? '#6ee7b7' : '#fde68a';
      }

      const grid = $('ww-lobby-players');
      if (state.players.length === 0) {
        grid.innerHTML = `<div class="empty-players">รอเพื่อนสแกน QR หรือกรอกรหัสเข้าหมู่บ้าน (อย่างน้อย 4 คน)</div>`;
      } else {
        grid.innerHTML = '';
        state.players.forEach((p, idx) => {
          const chip = document.createElement('div');
          chip.className = 'lobby-player-chip' + (!p.connected ? ' offline' : '');
          chip.innerHTML = `
            <span class="lobby-seat-num">#${idx + 1}</span>
            ${buildAvatarHtml(p, 'avatar-md')}
            <div class="lobby-player-name">${escapeHtml(p.name)}</div>
            <div class="lobby-player-controls">
              <button class="mini-ctrl-btn kick" data-kick="1" title="นำออก">✕</button>
            </div>
          `;
          chip.querySelector('[data-kick]').addEventListener('click', () => {
            socket.emit('ww:host_kick', { code: state.code, playerId: p.id });
          });
          grid.appendChild(chip);
        });
      }
      return;
    }

    showView('view-ww-host-game');
    $('ww-game-code').textContent = state.code;
    announceHostPhase(state);
    renderHostLog();

    const monitor = ww.hostMonitor || {};
    const nightActions = monitor.nightActions || {};
    const secretMap = new Map((monitor.roles || []).map((r) => [r.id, r]));

    const stage = $('ww-host-stage');
    stage.className = 'panel ww-stage-card';
    const reportEl = $('ww-stage-report');
    const silenceEl = $('ww-stage-silence');
    const seerResultEl = $('ww-stage-seer-result');
    const pickerWrap = $('ww-mc-picker-wrap');
    const pickerLabel = $('ww-mc-picker-label');
    const pickerBtns = $('ww-mc-picker-buttons');
    const timerBox = $('ww-timer-box');
    const actionsEl = $('ww-stage-actions');

    reportEl.classList.add('hidden');
    silenceEl.classList.add('hidden');
    seerResultEl.classList.add('hidden');
    pickerWrap.classList.add('hidden');
    timerBox.classList.add('hidden');
    pickerBtns.innerHTML = '';
    actionsEl.innerHTML = '';

    const alivePlayers = state.players.filter((p) => p.alive);

    if (state.phase === 'role_reveal') {
      $('ww-game-phase-pill').textContent = 'แจกบทบาท';
      $('ww-stage-kicker').textContent = 'ROLE ASSIGNMENT';
      $('ww-stage-title').textContent = 'แจกการ์ดบทบาทครบทุกคนแล้ว';
      $('ww-stage-desc').textContent = 'ให้ทุกคนกดค้างแอบดูการ์ดบนมือถือของตัวเอง เมื่อพร้อมแล้ว MC กดเริ่มคืนที่ 1 ได้เลย';
      actionsEl.innerHTML = `<button id="act-start-night" class="btn btn-accent btn-lg">เข้าสู่คืนที่ 1</button>`;
      $('act-start-night').addEventListener('click', () => socket.emit('ww:host_start_night', { code: state.code }));
    } else if (state.phase === 'night') {
      stopTimer();
      stage.classList.add('is-night');
      $('ww-game-phase-pill').textContent = `คืนที่ ${state.nightNumber}`;
      $('ww-stage-kicker').textContent = `NIGHT ${state.nightNumber} — MC บันทึกแอคชัน`;
      pickerWrap.classList.remove('hidden');

      const step = state.nightStep;
      if (step === 'werewolf') {
        const limit = monitor.wolfKillLimit || 1;
        const selected = new Set(nightActions.wolfTargetIds || []);
        $('ww-stage-title').textContent = limit === 2 ? 'ฝูงหมาป่าตื่น (โกรธแค้น — กัด 2 คน)' : 'ฝูงหมาป่าตื่น';
        $('ww-stage-desc').textContent = `ให้หมาป่าชี้เหยื่อให้ MC เห็น แล้ว MC แตะชื่อเหยื่อด้านล่าง (${selected.size}/${limit} คน)`;
        pickerLabel.textContent = `เลือกเหยื่อที่หมาป่าชี้ (${selected.size}/${limit} คน):`;
        alivePlayers.forEach((p) => {
          const pRole = secretMap.get(p.id)?.role;
          const isWolf = pRole === 'werewolf' || pRole === 'wolfcub';
          const btn = document.createElement('button');
          btn.className = 'target-btn' + (selected.has(p.id) ? ' selected' : '');
          btn.disabled = isWolf;
          btn.innerHTML = `${buildAvatarHtml(p, 'avatar-xs')}<span>${escapeHtml(p.name)}${isWolf ? ' (หมาป่า)' : ''}</span>`;
          btn.addEventListener('click', () => socket.emit('ww:host_night_pick', { code: state.code, targetId: p.id }));
          pickerBtns.appendChild(btn);
        });
      } else if (step === 'guard') {
        const picked = nightActions.guardTargetId;
        const lastProtectedId = monitor.lastProtectedId;
        $('ww-stage-title').textContent = 'การ์ดตื่น (ปกป้อง 1 คน)';
        $('ww-stage-desc').textContent = 'ให้การ์ดชี้คนที่จะปกป้องคืนนี้ (ห้ามซ้ำกับคืนก่อน แต่คืนถัดไปอีกคืนกันซ้ำได้)';
        pickerLabel.textContent = 'แตะชื่อคนที่การ์ดเลือกปกป้อง:';
        alivePlayers.forEach((p) => {
          const blocked = p.id === lastProtectedId;
          const btn = document.createElement('button');
          btn.className = 'target-btn' + (picked === p.id ? ' selected' : '');
          btn.disabled = blocked;
          btn.innerHTML = `${buildAvatarHtml(p, 'avatar-xs')}<span>${escapeHtml(p.name)}${blocked ? ' (กันเมื่อคืนแล้ว)' : ''}</span>`;
          btn.addEventListener('click', () => socket.emit('ww:host_night_pick', { code: state.code, targetId: p.id }));
          pickerBtns.appendChild(btn);
        });
      } else if (step === 'seer') {
        const res = nightActions.seerResult;
        $('ww-stage-title').textContent = 'ผู้หยั่งรู้ตื่น (ตรวจ 1 คน)';
        $('ww-stage-desc').textContent = 'ให้ผู้หยั่งรู้ชี้คนที่จะตรวจ แล้ว MC แตะชื่อด้านล่างเพื่อดูผลแล้วส่งสัญญาณบอก';
        pickerLabel.textContent = 'แตะชื่อคนที่ผู้หยั่งรู้ขอตรวจ:';
        alivePlayers.forEach((p) => {
          const isSeer = secretMap.get(p.id)?.role === 'seer';
          const btn = document.createElement('button');
          btn.className = 'target-btn' + (nightActions.seerTargetId === p.id ? ' selected' : '');
          btn.disabled = isSeer;
          btn.innerHTML = `${buildAvatarHtml(p, 'avatar-xs')}<span>${escapeHtml(p.name)}${isSeer ? ' (ผู้หยั่งรู้)' : ''}</span>`;
          btn.addEventListener('click', () => socket.emit('ww:host_night_pick', { code: state.code, targetId: p.id }));
          pickerBtns.appendChild(btn);
        });
        if (res) {
          seerResultEl.className = 'ww-seer-result-box ' + (res.isWolf ? 'is-wolf' : 'is-village');
          seerResultEl.textContent = `ผลตรวจ ${res.targetName}: ${res.label}`;
          seerResultEl.classList.remove('hidden');
        }
      } else if (step === 'spellcaster') {
        const picked = nightActions.spellcasterTargetId;
        $('ww-stage-title').textContent = 'ผู้ร่ายคำสาปใบ้ตื่น (สาป 1 คน)';
        $('ww-stage-desc').textContent = 'ให้ผู้ร่ายคำสาปชี้คนที่จะสาปให้พูดไม่ได้ในเช้านี้ แล้ว MC แตะชื่อด้านล่าง';
        pickerLabel.textContent = 'แตะชื่อคนที่ถูกสาปใบ้ (หรือไม่เลือกเพื่อข้าม):';
        alivePlayers.forEach((p) => {
          const btn = document.createElement('button');
          btn.className = 'target-btn' + (picked === p.id ? ' selected' : '');
          btn.innerHTML = `${buildAvatarHtml(p, 'avatar-xs')}<span>${escapeHtml(p.name)}</span>`;
          btn.addEventListener('click', () => socket.emit('ww:host_night_pick', { code: state.code, targetId: p.id }));
          pickerBtns.appendChild(btn);
        });
      }

      actionsEl.innerHTML = `<button id="act-next-night" class="btn btn-primary btn-lg">ยืนยัน / ขั้นตอนถัดไป</button>`;
      $('act-next-night').addEventListener('click', () => socket.emit('ww:host_next_night_step', { code: state.code }));
    } else if (state.phase === 'hunter_shot') {
      stopTimer();
      stage.classList.add('is-danger');
      $('ww-game-phase-pill').textContent = 'นายพรานยิงลาก';
      $('ww-stage-kicker').textContent = 'HUNTER LAST SHOT';
      $('ww-stage-title').textContent = `นายพราน ${state.pendingHunterName} เสียชีวิต`;
      $('ww-stage-desc').textContent = 'ให้นายพรานชี้เลือกยิงลากผู้เล่นที่ยังมีชีวิตอยู่ 1 คน แล้ว MC กดชื่อคนนั้นด้านล่าง';
      pickerWrap.classList.remove('hidden');
      pickerLabel.textContent = 'แตะชื่อคนที่นายพรานยิงลากไปด้วย:';
      alivePlayers.forEach((p) => {
        const btn = document.createElement('button');
        btn.className = 'target-btn';
        btn.innerHTML = `${buildAvatarHtml(p, 'avatar-xs')}<span>ยิงลาก ${escapeHtml(p.name)}</span>`;
        btn.addEventListener('click', () => socket.emit('ww:hunter_shoot', { code: state.code, targetId: p.id }));
        pickerBtns.appendChild(btn);
      });
    } else if (state.phase === 'day') {
      stage.classList.add('is-day');
      $('ww-game-phase-pill').textContent = `กลางวันที่ ${state.nightNumber}`;
      $('ww-stage-kicker').textContent = `DAY ${state.nightNumber} — พูดคุยและโหวตในวง`;
      const rep = state.lastNightReport;
      if (rep?.peaceful) {
        $('ww-stage-title').textContent = 'เมื่อคืนไม่มีใครเสียชีวิต';
        $('ww-stage-desc').textContent = 'ให้ทุกคนพูดคุยและโหวตในวงจริง เมื่อได้ผลโหวตแล้ว MC กดเลือกชื่อคนถูกโหวตออกด้านล่าง';
      } else {
        $('ww-stage-title').textContent = 'ผู้เสียชีวิตเมื่อคืนนี้';
        $('ww-stage-desc').textContent = 'ให้ทุกคนพูดคุยและโหวตในวงจริง เมื่อได้ผลโหวตแล้ว MC กดเลือกชื่อคนถูกโหวตออกด้านล่าง';
        reportEl.classList.remove('hidden');
        reportEl.innerHTML = (rep?.deaths || [])
          .map((d) => `<div class="ww-victim-pill">${buildAvatarHtml(d, 'avatar-sm')}<span>${escapeHtml(d.name)}</span></div>`)
          .join('');
      }
      if (state.silencedPlayer) {
        silenceEl.textContent = `คำสาปใบ้เช้านี้: ${state.silencedPlayer.name} — ห้ามพูดหรือสื่อสารใดๆ ตลอดช่วงพูดคุย`;
        silenceEl.classList.remove('hidden');
      }
      timerBox.classList.remove('hidden');
      updateTimerDisplay();

      // MC records Day Vote Elimination directly
      pickerWrap.classList.remove('hidden');
      pickerLabel.textContent = 'บันทึกผลโหวตประหาร (แตะชื่อคนที่ถูกโหวตออก):';
      alivePlayers.forEach((p) => {
        const btn = document.createElement('button');
        btn.className = 'target-btn';
        btn.innerHTML = `${buildAvatarHtml(p, 'avatar-xs')}<span>โหวตออก: ${escapeHtml(p.name)}</span>`;
        btn.addEventListener('click', () => {
          stopTimer();
          socket.emit('ww:host_eliminate', { code: state.code, targetId: p.id });
        });
        pickerBtns.appendChild(btn);
      });

      actionsEl.innerHTML = `<button id="act-vote-tie" class="btn btn-ghost btn-lg">โหวตเสมอ / ไม่มีใครออก</button>`;
      $('act-vote-tie').addEventListener('click', () => {
        stopTimer();
        socket.emit('ww:host_eliminate', { code: state.code, targetId: null });
      });
    } else if (state.phase === 'vote_result') {
      stage.classList.add(state.lastVoteReport?.wolfCubTriggered ? 'is-danger' : 'is-day');
      $('ww-game-phase-pill').textContent = 'ผลโหวต';
      $('ww-stage-kicker').textContent = 'VOTE RESULT';
      const vr = state.lastVoteReport;
      if (vr?.eliminated) {
        $('ww-stage-title').textContent = `${vr.eliminated.name} ถูกโหวตออกจากหมู่บ้าน`;
        $('ww-stage-desc').textContent = vr.wolfCubTriggered
          ? 'เขาคือ "ลูกหมาป่า" — คืนถัดไปฝูงหมาป่าจะได้กำจัดเหยื่อเพิ่มเป็น 2 คน!'
          : 'บันทึกผลเรียบร้อย เตรียมเข้าสู่คืนถัดไป';
        reportEl.classList.remove('hidden');
        reportEl.innerHTML = `<div class="ww-victim-pill">${buildAvatarHtml(vr.eliminated, 'avatar-sm')}<span>${escapeHtml(vr.eliminated.name)}</span></div>`;
      } else {
        $('ww-stage-title').textContent = 'ผลโหวตเสมอ — ไม่มีใครถูกโหวตออก';
        $('ww-stage-desc').textContent = 'เตรียมเข้าสู่คืนถัดไป';
      }
      actionsEl.innerHTML = `<button id="act-next-night-from-vote" class="btn btn-accent btn-lg">เข้าสู่คืนที่ ${state.nightNumber + 1}</button>`;
      $('act-next-night-from-vote').addEventListener('click', () => {
        ww.timerSeconds = 180;
        socket.emit('ww:host_start_night', { code: state.code });
      });
    } else if (state.phase === 'game_over') {
      stopTimer();
      stage.classList.add(state.winner === 'wolf' ? 'is-danger' : 'is-day');
      $('ww-game-phase-pill').textContent = 'จบเกม';
      $('ww-stage-kicker').textContent = 'GAME OVER';
      $('ww-stage-title').textContent =
        state.winner === 'fool'
          ? `คนบ้า (${state.winnerName || ''}) ชนะเกมทันที!`
          : state.winner === 'wolf'
          ? 'ฝั่งหมาป่าชนะ!'
          : 'ฝั่งชาวบ้านชนะ!';
      $('ww-stage-desc').textContent = 'เปิดเผยบทบาทที่แท้จริงของทุกคนในหมู่บ้านด้านล่าง';
      actionsEl.innerHTML = `
        <button id="act-play-again" class="btn btn-primary btn-lg">เล่นรอบใหม่ (สุ่มบทบาทใหม่)</button>
        <button id="act-back-lobby" class="btn btn-ghost btn-lg">กลับไปล็อบบี้</button>
      `;
      $('act-play-again').addEventListener('click', () => {
        ww.lastVoiceKey = null;
        ww.timerSeconds = 180;
        socket.emit('ww:host_start', { code: state.code });
      });
      $('act-back-lobby').addEventListener('click', () => socket.emit('ww:host_back_lobby', { code: state.code }));
    }

    // Render Village Roster on Host
    const roster = $('ww-host-roster');
    roster.innerHTML = '';
    state.players.forEach((p) => {
      const secretRole = p.roleInfo || (ww.showRolesOnHost ? secretMap.get(p.id)?.roleInfo : null);
      const tile = document.createElement('div');
      tile.className = 'ww-player-tile' + (!p.alive ? ' is-dead' : '');
      tile.innerHTML = `
        ${buildAvatarHtml(p, 'avatar-md')}
        <div class="lobby-player-name">${escapeHtml(p.name)}</div>
        ${p.alive ? '<span class="ww-alive-stamp">ยังมีชีวิต</span>' : '<span class="ww-dead-stamp">เสียชีวิต</span>'}
        ${p.silenced && state.phase === 'day' ? '<span class="ww-silence-stamp">ติดคำสาปใบ้</span>' : ''}
        ${secretRole ? `<span class="ww-secret-role-pill" style="background:${secretRole.badgeColor}">${escapeHtml(secretRole.name)}</span>` : ''}
      `;
      roster.appendChild(tile);
    });
  }

  // ==================== PLAYER RENDERING (PURE SECRET ROLE CARD ONLY) ====================
  function renderPlayer(state) {
    const me = state.players.find((p) => p.id === ww.playerId);
    if (!me) return;

    if (state.phase === 'lobby') {
      showView('view-ww-player-lobby');
      setAvatarEl($('ww-plobby-avatar'), me);
      $('ww-plobby-name').textContent = me.name;
      $('ww-plobby-code').textContent = state.code;
      $('ww-plobby-count').textContent = `ผู้เล่นในห้อง ${state.players.length} คน`;
      return;
    }

    showView('view-ww-player-game');
    setAvatarEl($('ww-pgame-avatar'), me);
    $('ww-pgame-name').textContent = me.name;
    $('ww-pgame-code').textContent = state.code;

    const lifePill = $('ww-pgame-life');
    lifePill.textContent = me.alive ? 'ยังมีชีวิต' : 'เสียชีวิตแล้ว';
    lifePill.style.borderColor = me.alive ? 'rgba(52,211,153,0.5)' : 'rgba(244,63,94,0.6)';
    lifePill.style.color = me.alive ? '#6ee7b7' : '#fda4af';

    const priv = ww.privateData;
    if (priv?.roleInfo) {
      $('ww-role-art').src = `/assets/werewolf/role_${priv.role}.jpg?v=2`;
      $('ww-role-team-badge').textContent = priv.roleInfo.teamLabel;
      $('ww-role-title').textContent = priv.roleInfo.name;
      $('ww-role-sub').textContent = priv.roleInfo.shortDesc;
      const plate = $('ww-role-plate');
      if (plate) {
        const cls = priv.roleInfo.team === 'wolf' ? 'team-wolf' : priv.roleInfo.team === 'solo' ? 'team-solo' : 'team-village';
        plate.className = 'ww-role-plate ' + cls;
      }
      $('ww-peek-scene').style.setProperty('--card-aura', priv.roleInfo.badgeColor + '88');
    }

    // Pure Role Card Status Footer (NO voting or action controls on player phone!)
    const panel = $('ww-player-action-panel');
    const overRoster = $('ww-player-gameover-roster');
    overRoster.classList.add('hidden');
    panel.innerHTML = '';

    if (state.phase === 'game_over') {
      const winTitle =
        state.winner === 'fool'
          ? `คนบ้า (${state.winnerName || ''}) ชนะเกมทันที!`
          : state.winner === 'wolf'
          ? 'ฝั่งหมาป่าชนะ!'
          : 'ฝั่งชาวบ้านชนะ!';
      panel.innerHTML = `<div class="ww-action-title">${escapeHtml(winTitle)}</div><p class="hint-text">เปิดเผยบทบาทของทุกคนในหมู่บ้าน</p>`;
      overRoster.classList.remove('hidden');
      overRoster.innerHTML = state.players
        .map((p) => `
          <div class="ww-player-tile ${!p.alive ? 'is-dead' : ''}">
            ${buildAvatarHtml(p, 'avatar-sm')}
            <div class="lobby-player-name">${escapeHtml(p.name)}</div>
            ${p.roleInfo ? `<span class="ww-secret-role-pill" style="background:${p.roleInfo.badgeColor}">${escapeHtml(p.roleInfo.name)}</span>` : ''}
          </div>
        `)
        .join('');
      return;
    }

    const silencedMe = state.phase === 'day' && state.silencedPlayer?.id === me.id;
    const statusLine = !me.alive
      ? 'คุณเสียชีวิตแล้ว — โปรดเงียบและรอชมเกมจนจบ'
      : silencedMe
      ? 'คุณถูกคำสาปใบ้ — ห้ามพูดหรือสื่อสารใดๆ ตลอดเช้านี้'
      : 'ใช้การ์ดด้านบนเพื่อแอบดูบทบาทของตัวเองเท่านั้น และฟังคำสั่งจากจอกลาง (MC)';

    panel.innerHTML = `
      <div class="ww-action-title">${!me.alive ? 'เสียชีวิตแล้ว' : silencedMe ? 'ติดคำสาปใบ้' : 'การ์ดบทบาทส่วนตัว'}</div>
      <p class="hint-text">${escapeHtml(statusLine)}</p>
    `;
  }

  // ==================== SOCKET LISTENERS ====================
  socket.on('ww:state', (state) => {
    ww.state = state;
    if (ww.role === 'host') renderHost(state);
    else if (ww.role === 'player') renderPlayer(state);
  });

  socket.on('ww:private', (priv) => {
    ww.privateData = priv;
    if (ww.role === 'player' && ww.state) renderPlayer(ww.state);
  });

  socket.on('ww:host_monitor', (data) => {
    ww.hostMonitor = data;
    if (ww.role === 'host' && ww.state) renderHost(ww.state);
  });

  socket.on('ww:toast', ({ message }) => showToast(message));

  socket.on('ww:kicked', () => {
    clearSession();
    ww.role = null;
    ww.roomCode = null;
    ww.playerId = null;
    showToast('หัวห้องนำคุณออกจากห้องแล้ว');
    showView('view-ww-home');
  });

  // ==================== UI EVENTS ====================
  $('btn-ww-host').addEventListener('click', () => {
    sound.ensureContext();
    voice.unlock();
    socket.emit(
      'ww:host_create',
      { originHost: window.location.host, originProtocol: window.location.protocol },
      (res) => {
        if (!res?.ok) return showToast(res?.error || 'สร้างห้องไม่สำเร็จ');
        ww.role = 'host';
        ww.roomCode = res.code;
        ww.state = res.state;
        requestWakeLock();
        $('ww-qr-img').src = res.qrDataUrl;
        $('ww-join-url').textContent = res.joinUrl;
        saveSession({ role: 'host', roomCode: res.code });
        renderHost(res.state);
      }
    );
  });

  $('btn-ww-join').addEventListener('click', () => {
    sound.ensureContext();
    showView('view-ww-player-join');
    $('input-ww-code').focus();
  });

  $('btn-ww-join-back').addEventListener('click', () => showView('view-ww-home'));
  $('btn-ww-host-home').addEventListener('click', () => { clearSession(); ww.role = null; showView('view-ww-home'); });
  $('btn-ww-leave').addEventListener('click', () => { clearSession(); ww.role = null; ww.playerId = null; showView('view-ww-home'); });

  $('btn-wolf-minus').addEventListener('click', () => {
    $('ww-cfg-wolves').textContent = Math.max(1, (Number($('ww-cfg-wolves').textContent) || 1) - 1);
    emitConfig();
  });
  $('btn-wolf-plus').addEventListener('click', () => {
    $('ww-cfg-wolves').textContent = Math.min(4, (Number($('ww-cfg-wolves').textContent) || 1) + 1);
    emitConfig();
  });
  $('btn-villager-minus').addEventListener('click', () => {
    $('ww-cfg-villagers').textContent = Math.max(0, (Number($('ww-cfg-villagers').textContent) || 0) - 1);
    emitConfig();
  });
  $('btn-villager-plus').addEventListener('click', () => {
    $('ww-cfg-villagers').textContent = Math.min(12, (Number($('ww-cfg-villagers').textContent) || 0) + 1);
    emitConfig();
  });
  ['cfg-wolfcub', 'cfg-minion', 'cfg-seer', 'cfg-guard', 'cfg-spellcaster', 'cfg-hunter', 'cfg-fool'].forEach((id) => {
    $(id).addEventListener('change', emitConfig);
  });

  $('btn-ww-start').addEventListener('click', () => {
    voice.unlock();
    ww.lastVoiceKey = null;
    socket.emit('ww:host_start', { code: ww.roomCode }, (res) => {
      if (res && !res.ok) showToast(res.error);
    });
  });

  $('btn-ww-back-lobby').addEventListener('click', () => {
    socket.emit('ww:host_back_lobby', { code: ww.roomCode });
  });

  $('btn-ww-peek-roles').addEventListener('click', () => {
    ww.showRolesOnHost = !ww.showRolesOnHost;
    $('btn-ww-peek-roles').textContent = ww.showRolesOnHost ? 'แสดงบทบาทบนจอ MC: เปิด' : 'แสดงบทบาทบนจอ MC: ปิด';
    if (ww.state) renderHost(ww.state);
  });

  $('form-ww-join').addEventListener('submit', (e) => {
    e.preventDefault();
    sound.ensureContext();
    stopWebcam();
    const code = $('input-ww-code').value.trim();
    const name = $('input-ww-name').value.trim();
    const err = $('ww-join-error');
    err.classList.add('hidden');

    socket.emit('ww:player_join', { code, name, photo: ww.selfieDataUrl }, (res) => {
      if (!res?.ok) {
        err.textContent = res?.error || 'เข้าห้องไม่สำเร็จ';
        err.classList.remove('hidden');
        return;
      }
      ww.role = 'player';
      ww.roomCode = code;
      ww.playerId = res.playerId;
      ww.state = res.state;
      saveSession({ role: 'player', roomCode: code, playerId: res.playerId, name });
      renderPlayer(res.state);
    });
  });

  document.querySelectorAll('.btn-toggle-voice').forEach((btn) => {
    btn.addEventListener('click', () => {
      voice.unlock();
      const on = voice.toggle();
      document.querySelectorAll('.btn-toggle-voice').forEach((b) => {
        b.textContent = on ? 'เสียงพากย์: เปิด' : 'เสียงพากย์: ปิด';
      });
      if (on) voice.speak('เปิดเสียงพากย์เกมหมาป่าแล้วครับ');
    });
  });

  function openRules() { $('ww-rules-modal').classList.remove('hidden'); }
  function closeRules() { $('ww-rules-modal').classList.add('hidden'); }
  $('btn-open-ww-rules-home').addEventListener('click', openRules);
  document.querySelectorAll('.btn-open-ww-rules').forEach((b) => b.addEventListener('click', openRules));
  $('btn-close-ww-rules').addEventListener('click', closeRules);
  $('ww-rules-backdrop').addEventListener('click', closeRules);

  window.addEventListener('touchstart', () => { sound.ensureContext(); voice.unlock(); }, { once: true, passive: true });

  async function init() {
    try {
      const res = await fetch('/api/werewolf/meta');
      const data = await res.json();
      ww.metaRoles = data.roles || {};
      const grid = $('ww-rules-grid');
      grid.innerHTML = Object.values(ww.metaRoles)
        .map((r) => `
          <div class="rule-item" style="display:flex;gap:12px;align-items:flex-start;">
            <img class="ww-rule-thumb" src="/assets/werewolf/role_${r.id}.jpg?v=2" alt="${escapeHtml(r.name)}" />
            <div>
              <div class="rule-item-head">
                <span class="rule-item-rank" style="background:${r.badgeColor};padding:0 8px;width:auto;">${escapeHtml(r.teamLabel)}</span>
              </div>
              <div class="rule-item-title" style="margin-bottom:4px;">${escapeHtml(r.name)}</div>
              <div class="rule-item-desc">${escapeHtml(r.description)}</div>
            </div>
          </div>
        `)
        .join('');
    } catch (_) {}

    const params = new URLSearchParams(window.location.search);
    const urlCode = params.get('code');
    if (urlCode && /^\d{4}$/.test(urlCode.trim())) {
      $('input-ww-code').value = urlCode.trim();
      showView('view-ww-player-join');
      $('input-ww-name').focus();
      return;
    }

    const saved = loadSession();
    if (saved?.role === 'host' && saved.roomCode) {
      socket.emit(
        'ww:host_rejoin',
        { code: saved.roomCode, originHost: window.location.host, originProtocol: window.location.protocol },
        (res) => {
          if (res?.ok) {
            ww.role = 'host';
            ww.roomCode = res.code;
            ww.state = res.state;
            $('ww-qr-img').src = res.qrDataUrl;
            $('ww-join-url').textContent = res.joinUrl;
            renderHost(res.state);
          } else clearSession();
        }
      );
    } else if (saved?.role === 'player' && saved.roomCode && saved.playerId) {
      socket.emit(
        'ww:player_join',
        { code: saved.roomCode, name: saved.name, playerId: saved.playerId },
        (res) => {
          if (res?.ok) {
            ww.role = 'player';
            ww.roomCode = saved.roomCode;
            ww.playerId = res.playerId;
            ww.state = res.state;
            renderPlayer(res.state);
          } else clearSession();
        }
      );
    }
  }

  // Keep Render/cloud instance awake while Host/Player tab is open
  setInterval(() => {
    fetch('/api/werewolf/meta', { cache: 'no-store' }).catch(() => {});
  }, 4 * 60 * 1000);

  init();
})();
