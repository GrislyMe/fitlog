(() => {
  const STORAGE_KEY = 'fitlog_workouts_v1';
  const ROUTINES_KEY = 'fitlog_routines_v1';
  const SETTINGS_KEY = 'fitlog_settings_v1';
  const GIST_SYNC_KEY = 'fitlog_gist_sync_v1';
  const THEME_KEY = 'fitlog_theme_v1';

  const GIST_FILENAME = 'fitlog-data.json';
  const GIST_DESC = 'FitLog Cloud Sync Data';

  const PRESETS = {
    strength: ['臥推', '深蹲', '硬舉', '划船', '肩推', '引體向上', '下拉', '二頭彎舉', '三頭下壓', '核心'],
    cardio: ['跑步', '快走', '飛輪', '游泳', '跳繩', '爬樓梯'],
  };

  const WEEKDAYS = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];

  // State
  let workouts = loadJSON(STORAGE_KEY, {});
  let routines = loadJSON(ROUTINES_KEY, []);
  let settings = loadSettings();
  let gistSync = loadGistSync();
  let currentDate = formatDate(new Date());
  let currentType = 'strength';
  let currentView = 'log';
  let autoPushTimer = null;
  let isSyncing = false;

  // Rest timer state
  let timerDefaultSeconds = settings.defaultRestSeconds;
  let timerRemaining = settings.defaultRestSeconds;
  let timerEndAt = null;
  let timerContextLabel = '預設組間休息';
  let timerInterval = null;

  // Modal editing state
  let editingRestExId = null;
  let editingRoutineId = null;
  let draftRoutineExercises = [];
  let activeTrendTarget = null; // { name, type }
  let activeTrendMetric = 'maxWeight'; // 'maxWeight' | 'volume'

  // DOM refs
  const datePicker = document.getElementById('date-picker');
  const dateWeekday = document.getElementById('date-weekday');
  const quickRoutinesBar = document.getElementById('quick-routines-bar');
  const quickRoutineChips = document.getElementById('quick-routine-chips');
  const exerciseNameInput = document.getElementById('exercise-name-input');
  const quickChipsEl = document.getElementById('quick-chips');
  const todayExercisesEl = document.getElementById('today-exercises');
  const logEmptyEl = document.getElementById('log-empty');
  const dailyNoteCard = document.getElementById('daily-note-card');
  const dailyNoteInput = document.getElementById('daily-note-input');
  const routinesListEl = document.getElementById('routines-list');
  const routinesEmptyEl = document.getElementById('routines-empty');
  const historySearch = document.getElementById('history-search');
  const historyListEl = document.getElementById('history-list');
  const historyEmptyEl = document.getElementById('history-empty');
  const statsSearch = document.getElementById('stats-search');
  const prListEl = document.getElementById('pr-list');
  const statsEmptyEl = document.getElementById('stats-empty');
  const toastEl = document.getElementById('toast');

  // Trend Detail Modal DOM
  const trendModal = document.getElementById('trend-modal');
  const trendModalTitle = document.getElementById('trend-modal-title');
  const trendModalBadge = document.getElementById('trend-modal-badge');
  const trendStat1Label = document.getElementById('trend-stat1-label');
  const trendStat1Val = document.getElementById('trend-stat1-val');
  const trendStat2Label = document.getElementById('trend-stat2-label');
  const trendStat2Val = document.getElementById('trend-stat2-val');
  const trendStat3Val = document.getElementById('trend-stat3-val');
  const trendMetricBar = document.getElementById('trend-metric-bar');
  const trendPointInfo = document.getElementById('trend-point-info');
  const trendChartWrap = document.getElementById('trend-chart-wrap');
  const trendSessionList = document.getElementById('trend-session-list');

  // Timer DOM
  const timerBar = document.getElementById('timer-bar');
  const timerDisplay = document.getElementById('timer-display');
  const timerLabelEl = document.getElementById('timer-label');
  const timerProgressFill = document.getElementById('timer-progress-fill');
  const headerTimerText = document.getElementById('header-timer-text');
  const btnTimerStart = document.getElementById('btn-timer-start');

  // Settings Modal DOM
  const settingsModal = document.getElementById('settings-modal');
  const settingAutoRest = document.getElementById('setting-auto-rest');
  const settingRestNotify = document.getElementById('setting-rest-notify');
  const settingDefaultRest = document.getElementById('setting-default-rest');
  const gistTokenInput = document.getElementById('gist-token-input');
  const syncStatusBadge = document.getElementById('sync-status-badge');
  const syncMetaText = document.getElementById('sync-meta-text');
  const syncExtraActions = document.getElementById('sync-extra-actions');

  // Rest Override Modal DOM
  const restModal = document.getElementById('rest-modal');
  const restModalTitle = document.getElementById('rest-modal-title');
  const restModalDesc = document.getElementById('rest-modal-desc');
  const restOverrideInput = document.getElementById('rest-override-input');

  // Routine Editor Modal DOM
  const routineModal = document.getElementById('routine-modal');
  const routineModalTitle = document.getElementById('routine-modal-title');
  const routineNameInput = document.getElementById('routine-name-input');
  const routineExercisesEditor = document.getElementById('routine-exercises-editor');
  const routineAddType = document.getElementById('routine-add-type');
  const routineAddName = document.getElementById('routine-add-name');

  // ---------- Storage ----------
  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function loadSettings() {
    const saved = loadJSON(SETTINGS_KEY, {});
    return {
      defaultRestSeconds: Number(saved.defaultRestSeconds) > 0 ? Number(saved.defaultRestSeconds) : 90,
      autoStartRest: saved.autoStartRest !== false,
      restNotification: saved.restNotification !== false,
      exerciseRestOverrides:
        saved.exerciseRestOverrides && typeof saved.exerciseRestOverrides === 'object'
          ? saved.exerciseRestOverrides
          : {},
    };
  }

  function loadGistSync() {
    const saved = loadJSON(GIST_SYNC_KEY, {});
    return {
      token: typeof saved.token === 'string' ? saved.token : '',
      gistId: typeof saved.gistId === 'string' ? saved.gistId : '',
      lastSyncAt: Number(saved.lastSyncAt) || 0,
      localUpdatedAt: Number(saved.localUpdatedAt) || 0,
    };
  }

  function saveGistSync() {
    localStorage.setItem(GIST_SYNC_KEY, JSON.stringify(gistSync));
  }

  function markLocalChanged() {
    gistSync.localUpdatedAt = Date.now();
    saveGistSync();
    scheduleAutoPush();
  }

  function saveWorkouts(skipSync = false) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(workouts));
    if (!skipSync) markLocalChanged();
  }

  function saveRoutines(skipSync = false) {
    localStorage.setItem(ROUTINES_KEY, JSON.stringify(routines));
    if (!skipSync) markLocalChanged();
  }

  function saveSettings(skipSync = false) {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    if (!skipSync) markLocalChanged();
  }

  function getDayData(dateStr) {
    if (!workouts[dateStr]) {
      workouts[dateStr] = { note: '', exercises: [] };
    }
    return workouts[dateStr];
  }

  function cleanupEmptyDay(dateStr) {
    const day = workouts[dateStr];
    if (day && day.exercises.length === 0 && !day.note.trim()) {
      delete workouts[dateStr];
    }
  }

  // ---------- Utilities ----------
  function formatDate(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function shiftDate(dateStr, deltaDays) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d + deltaDays);
    return formatDate(dt);
  }

  function getWeekdayLabel(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    const todayStr = formatDate(new Date());
    const wd = WEEKDAYS[dt.getDay()];
    return dateStr === todayStr ? `${wd} · 今天` : wd;
  }

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  let toastTimer = null;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 2200);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatRestShort(sec) {
    if (sec % 60 === 0 && sec >= 60) return `${sec / 60}分`;
    return `${sec}秒`;
  }

  function getExerciseRestInfo(ex) {
    const nameKey = ex.name.trim();
    if (Number(ex.restSeconds) > 0) {
      return { seconds: Number(ex.restSeconds), isCustom: true };
    }
    if (Number(settings.exerciseRestOverrides[nameKey]) > 0) {
      return { seconds: Number(settings.exerciseRestOverrides[nameKey]), isCustom: true };
    }
    return { seconds: settings.defaultRestSeconds, isCustom: false };
  }

  function findLastExerciseRecord(name, type, beforeDate) {
    const targetName = name.trim().toLowerCase();
    const dates = Object.keys(workouts)
      .filter((d) => d < beforeDate)
      .sort()
      .reverse();

    for (const d of dates) {
      const ex = (workouts[d].exercises || []).find(
        (item) => item.name.trim().toLowerCase() === targetName && item.type === type
      );
      if (ex) {
        return { date: d, exercise: ex };
      }
    }
    return null;
  }

  function getRecentExerciseNames(type) {
    const seen = new Set();
    const result = [];
    const dates = Object.keys(workouts).sort().reverse();
    for (const d of dates) {
      for (const ex of workouts[d].exercises || []) {
        if (ex.type === type && !seen.has(ex.name)) {
          seen.add(ex.name);
          result.push(ex.name);
        }
      }
    }
    for (const p of PRESETS[type]) {
      if (!seen.has(p)) {
        seen.add(p);
        result.push(p);
      }
    }
    return result.slice(0, 12);
  }

  // ---------- Theme ----------
  function initTheme() {
    const saved = localStorage.getItem(THEME_KEY);
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    applyTheme(saved || (prefersDark ? 'dark' : 'light'));
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    document.getElementById('btn-theme').textContent = theme === 'dark' ? '☀️' : '🌙';
    localStorage.setItem(THEME_KEY, theme);
  }

  // ---------- Native Capacitor Bridge (Android Background Alarm) ----------
  const NATIVE_TIMER_NOTIF_ID = 1001;
  const NATIVE_TIMER_CHANNEL_ID = 'fitlog-rest-timer';

  function getNativeLocalNotifications() {
    return window.Capacitor &&
      typeof window.Capacitor.isNativePlatform === 'function' &&
      window.Capacitor.isNativePlatform() &&
      window.Capacitor.Plugins &&
      window.Capacitor.Plugins.LocalNotifications
      ? window.Capacitor.Plugins.LocalNotifications
      : null;
  }

  async function initNativeNotificationChannel() {
    const ln = getNativeLocalNotifications();
    if (!ln || typeof ln.createChannel !== 'function') return;
    try {
      await ln.createChannel({
        id: NATIVE_TIMER_CHANNEL_ID,
        name: '組間休息計時',
        description: '健身組間休息倒數結束提醒',
        importance: 5,
        visibility: 1,
        vibration: false,
      });
    } catch {
      // Ignore on unsupported platforms
    }
  }

  async function scheduleNativeRestAlarm(endTimestamp, label) {
    const ln = getNativeLocalNotifications();
    if (!ln || !settings.restNotification) return;
    try {
      const perm = await ln.checkPermissions();
      if (perm.display !== 'granted') {
        const req = await ln.requestPermissions();
        if (req.display !== 'granted') return;
      }
      await ln.cancel({ notifications: [{ id: NATIVE_TIMER_NOTIF_ID }] });
      await ln.schedule({
        notifications: [
          {
            id: NATIVE_TIMER_NOTIF_ID,
            title: '組間休息結束',
            body: `${label}時間到，準備下一組！`,
            channelId: NATIVE_TIMER_CHANNEL_ID,
            schedule: {
              at: new Date(endTimestamp),
              allowWhileIdle: true,
            },
          },
        ],
      });
    } catch {
      // Ignore scheduling errors
    }
  }

  async function cancelNativeRestAlarm() {
    const ln = getNativeLocalNotifications();
    if (!ln) return;
    try {
      await ln.cancel({ notifications: [{ id: NATIVE_TIMER_NOTIF_ID }] });
    } catch {
      // Ignore
    }
  }

  // ---------- Rest Timer ----------
  function formatTime(sec) {
    const safe = Math.max(0, Math.floor(sec));
    const m = String(Math.floor(safe / 60)).padStart(2, '0');
    const s = String(safe % 60).padStart(2, '0');
    return `${m}:${s}`;
  }

  function updateTimerUI() {
    const text = formatTime(timerRemaining);
    timerDisplay.textContent = text;
    timerLabelEl.textContent = timerContextLabel;
    const total = Math.max(1, timerDefaultSeconds);
    const pct = Math.max(0, Math.min(100, (timerRemaining / total) * 100));
    timerProgressFill.style.width = `${pct}%`;

    if (timerInterval) {
      headerTimerText.textContent = `⏱️ ${text}`;
      btnTimerStart.textContent = '暫停';
    } else {
      headerTimerText.textContent = '⏱️';
      btnTimerStart.textContent =
        timerRemaining < timerDefaultSeconds && timerRemaining > 0 ? '繼續' : '開始';
    }
  }

  function playBeep() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 880;
      gain.gain.value = 0.15;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.25);
    } catch {
      // Ignore audio errors if blocked
    }
  }

  function requestNotificationPermissionIfNeeded() {
    if (!settings.restNotification || !('Notification' in window)) return;
    if (Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }
  }

  function sendRestFinishedNotification() {
    if (!settings.restNotification || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;

    const title = '組間休息結束';
    const body = `${timerContextLabel}時間到，準備下一組！`;
    const options = {
      body,
      icon: 'icons/icon-192.png',
      badge: 'icons/icon-192.png',
      tag: 'fitlog-rest-timer',
      renotify: true,
    };

    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.ready
        .then((reg) => reg.showNotification(title, options))
        .catch(() => {
          try {
            new Notification(title, options);
          } catch {
            // Ignore if browser restricts direct Notification constructor
          }
        });
    } else {
      try {
        new Notification(title, options);
      } catch {
        // Ignore if browser restricts direct Notification constructor
      }
    }
  }

  function finishTimer() {
    clearInterval(timerInterval);
    timerInterval = null;
    timerEndAt = null;
    timerRemaining = 0;
    playBeep();
    if (!getNativeLocalNotifications()) {
      sendRestFinishedNotification();
    }
    showToast('休息時間結束，準備下一組！');
    updateTimerUI();
  }

  function syncTimerFromClock() {
    if (!timerEndAt) return;
    const left = Math.ceil((timerEndAt - Date.now()) / 1000);
    if (left <= 0) {
      finishTimer();
    } else if (left !== timerRemaining) {
      timerRemaining = left;
      updateTimerUI();
    }
  }

  function startCountdown() {
    clearInterval(timerInterval);
    if (timerRemaining <= 0) {
      timerRemaining = timerDefaultSeconds;
    }
    timerEndAt = Date.now() + timerRemaining * 1000;
    if (getNativeLocalNotifications()) {
      scheduleNativeRestAlarm(timerEndAt, timerContextLabel);
    } else {
      requestNotificationPermissionIfNeeded();
    }
    timerInterval = setInterval(syncTimerFromClock, 250);
    updateTimerUI();
  }

  function startOrPauseTimer() {
    if (timerInterval) {
      if (timerEndAt) {
        timerRemaining = Math.max(0, Math.ceil((timerEndAt - Date.now()) / 1000));
      }
      clearInterval(timerInterval);
      timerInterval = null;
      timerEndAt = null;
      cancelNativeRestAlarm();
      updateTimerUI();
      return;
    }
    startCountdown();
  }

  function resetTimer(seconds = timerDefaultSeconds, label = timerContextLabel) {
    clearInterval(timerInterval);
    timerInterval = null;
    timerEndAt = null;
    timerDefaultSeconds = seconds;
    timerRemaining = seconds;
    timerContextLabel = label;
    cancelNativeRestAlarm();
    updateTimerUI();
  }

  function triggerAutoRest(ex) {
    if (!settings.autoStartRest) return;
    const { seconds, isCustom } = getExerciseRestInfo(ex);
    const label = `組間休息 · ${ex.name}${isCustom ? ' (專屬)' : ''}`;
    resetTimer(seconds, label);
    timerBar.classList.remove('hidden');
    startCountdown();
    showToast(`開始休息 ${formatTime(seconds)}（${ex.name}）`);
  }

  // ---------- Rendering: Log View ----------
  function renderQuickRoutinesBar() {
    if (routines.length === 0) {
      quickRoutinesBar.classList.add('hidden');
      return;
    }
    quickRoutinesBar.classList.remove('hidden');
    quickRoutineChips.innerHTML = routines
      .map(
        (r) =>
          `<button type="button" class="chip" data-routine-id="${r.id}">📋 ${escapeHtml(r.name)}</button>`
      )
      .join('');
  }

  function renderQuickChips() {
    const names = getRecentExerciseNames(currentType);
    quickChipsEl.innerHTML = names
      .map((name) => `<button type="button" class="chip" data-name="${escapeHtml(name)}">${escapeHtml(name)}</button>`)
      .join('');
  }

  function renderLogView() {
    datePicker.value = currentDate;
    dateWeekday.textContent = getWeekdayLabel(currentDate);
    renderQuickRoutinesBar();
    renderQuickChips();

    const day = workouts[currentDate];
    const exercises = day ? day.exercises : [];

    if (exercises.length === 0) {
      todayExercisesEl.innerHTML = '';
      logEmptyEl.classList.remove('hidden');
      dailyNoteCard.classList.add('hidden');
      return;
    }

    logEmptyEl.classList.add('hidden');
    dailyNoteCard.classList.remove('hidden');
    dailyNoteInput.value = day.note || '';

    todayExercisesEl.innerHTML = exercises.map((ex) => renderExerciseCard(ex)).join('');
  }

  function renderExerciseCard(ex) {
    const last = findLastExerciseRecord(ex.name, ex.type, currentDate);
    let lastHintHtml = '';
    if (last) {
      if (ex.type === 'strength' && last.exercise.sets.length > 0) {
        const summary = last.exercise.sets
          .map((s) => `${s.weight || 0}kg×${s.reps || 0}`)
          .slice(0, 4)
          .join(', ');
        lastHintHtml = `<div class="last-hint">上次 (${last.date.slice(5)})：${escapeHtml(summary)}</div>`;
      } else if (ex.type === 'cardio') {
        const distPart = last.exercise.distance ? ` · ${last.exercise.distance} km` : '';
        lastHintHtml = `<div class="last-hint">上次 (${last.date.slice(5)})：${last.exercise.duration || 0} 分鐘${distPart}</div>`;
      }
    }

    if (ex.type === 'cardio') {
      return `
        <article class="card exercise-card" data-ex-id="${ex.id}">
          <div class="exercise-header">
            <div class="exercise-title-wrap">
              <div class="exercise-title-row">
                <h3 class="exercise-name">${escapeHtml(ex.name)}</h3>
                <span class="badge">有氧</span>
              </div>
              ${lastHintHtml}
            </div>
            <button type="button" class="del-set-btn" data-action="delete-ex" title="刪除動作" aria-label="刪除動作">✕</button>
          </div>
          <div class="cardio-grid">
            <div class="field-group">
              <label class="field-label">時間 (分鐘)</label>
              <input type="number" inputmode="decimal" min="0" step="1" class="num-input" data-cardio="duration" value="${ex.duration ?? ''}" placeholder="30" />
            </div>
            <div class="field-group">
              <label class="field-label">距離 (km，選填)</label>
              <input type="number" inputmode="decimal" min="0" step="0.1" class="num-input" data-cardio="distance" value="${ex.distance ?? ''}" placeholder="5.0" />
            </div>
          </div>
        </article>
      `;
    }

    const restInfo = getExerciseRestInfo(ex);
    const totalSets = ex.sets.length;
    const setsHtml = ex.sets
      .map(
        (s, idx) => `
        <div class="set-row ${s.done ? 'done' : ''}" data-set-idx="${idx}">
          ${
            totalSets > 1
              ? `<div class="drag-handle" title="按住拖曳調整順序" aria-label="拖曳調整第 ${idx + 1} 組順序"><span class="drag-grip" aria-hidden="true">⋮⋮</span><span class="set-num">${idx + 1}</span></div>`
              : `<span class="set-num">${idx + 1}</span>`
          }
          <input type="number" inputmode="decimal" min="0" step="0.5" class="num-input" data-field="weight" value="${s.weight}" placeholder="0" aria-label="重量" />
          <input type="number" inputmode="numeric" min="0" step="1" class="num-input" data-field="reps" value="${s.reps}" placeholder="0" aria-label="次數" />
          <button type="button" class="check-btn ${s.done ? 'checked' : ''}" data-action="toggle-set" aria-label="標記完成">✓</button>
          <button type="button" class="del-set-btn" data-action="delete-set" aria-label="刪除這組">✕</button>
        </div>
      `
      )
      .join('');

    return `
      <article class="card exercise-card" data-ex-id="${ex.id}">
        <div class="exercise-header">
          <div class="exercise-title-wrap">
            <div class="exercise-title-row">
              <h3 class="exercise-name">${escapeHtml(ex.name)}</h3>
              <span class="badge">重訓</span>
            </div>
            ${lastHintHtml}
          </div>
          <div class="exercise-header-actions">
            <button type="button" class="rest-pill ${restInfo.isCustom ? 'custom' : ''}" data-action="edit-rest" title="設定此動作組間休息時間">
              ⏱️ ${formatRestShort(restInfo.seconds)}
            </button>
            <button type="button" class="del-set-btn" data-action="delete-ex" title="刪除動作" aria-label="刪除動作">✕</button>
          </div>
        </div>
        <div class="sets-header">
          <span>組</span>
          <span>重量 (kg)</span>
          <span>次數</span>
          <span>完成</span>
          <span></span>
        </div>
        ${setsHtml}
        <button type="button" class="add-set-btn" data-action="add-set">+ 新增一組</button>
      </article>
    `;
  }

  // ---------- Actions: Log View ----------
  function addExercise(name, type, opts = {}) {
    const cleanName = name.trim();
    if (!cleanName) return;

    const day = getDayData(currentDate);
    const last = findLastExerciseRecord(cleanName, type, currentDate);

    if (type === 'cardio') {
      day.exercises.push({
        id: uid(),
        name: cleanName,
        type: 'cardio',
        duration: last ? last.exercise.duration : 15,
        distance: last ? last.exercise.distance : '',
      });
    } else {
      const targetSetsCount = Math.max(1, Number(opts.setsCount) || 1);
      const sets = [];
      for (let i = 0; i < targetSetsCount; i++) {
        let weight = '';
        let reps = '';
        if (last && last.exercise.sets && last.exercise.sets.length > 0) {
          const ref = last.exercise.sets[Math.min(i, last.exercise.sets.length - 1)];
          weight = ref.weight;
          reps = ref.reps;
        }
        sets.push({ weight, reps, done: false });
      }
      const exObj = {
        id: uid(),
        name: cleanName,
        type: 'strength',
        sets,
      };
      if (Number(opts.restSeconds) > 0) {
        exObj.restSeconds = Number(opts.restSeconds);
      }
      day.exercises.push(exObj);
    }

    saveWorkouts();
    renderLogView();
  }

  function applyRoutineToDate(routine, targetDate) {
    currentDate = targetDate;
    const day = getDayData(targetDate);
    routine.exercises.forEach((item) => {
      const last = findLastExerciseRecord(item.name, item.type, targetDate);
      if (item.type === 'cardio') {
        day.exercises.push({
          id: uid(),
          name: item.name,
          type: 'cardio',
          duration: last ? last.exercise.duration : 15,
          distance: last ? last.exercise.distance : '',
        });
      } else {
        const count = Math.max(1, Number(item.setsCount) || 3);
        const sets = [];
        for (let i = 0; i < count; i++) {
          let weight = '';
          let reps = '';
          if (last && last.exercise.sets && last.exercise.sets.length > 0) {
            const ref = last.exercise.sets[Math.min(i, last.exercise.sets.length - 1)];
            weight = ref.weight;
            reps = ref.reps;
          }
          sets.push({ weight, reps, done: false });
        }
        const exObj = {
          id: uid(),
          name: item.name,
          type: 'strength',
          sets,
        };
        if (Number(item.restSeconds) > 0) {
          exObj.restSeconds = Number(item.restSeconds);
        }
        day.exercises.push(exObj);
      }
    });
    saveWorkouts();
    switchView('log');
    showToast(`已套用課表「${routine.name}」`);
  }

  // ---------- Rendering: Routines View ----------
  function renderRoutinesView() {
    if (routines.length === 0) {
      routinesListEl.innerHTML = '';
      routinesEmptyEl.classList.remove('hidden');
      return;
    }

    routinesEmptyEl.classList.add('hidden');
    routinesListEl.innerHTML = routines
      .map((r) => {
        const itemsHtml = r.exercises
          .map((ex) => {
            if (ex.type === 'cardio') {
              return `
                <div class="history-item-row">
                  <span class="history-item-name">${escapeHtml(ex.name)}</span>
                  <span class="history-item-detail">有氧</span>
                </div>
              `;
            }
            const rest = Number(ex.restSeconds) > 0
              ? ` · 休 ${formatRestShort(Number(ex.restSeconds))}`
              : '';
            return `
              <div class="history-item-row">
                <span class="history-item-name">${escapeHtml(ex.name)}</span>
                <span class="history-item-detail">${ex.setsCount || 3} 組${rest}</span>
              </div>
            `;
          })
          .join('');

        return `
          <article class="card history-card" data-routine-id="${r.id}">
            <div class="history-top">
              <span class="history-date">${escapeHtml(r.name)}</span>
              <span class="history-meta">${r.exercises.length} 項動作</span>
            </div>
            <div class="history-items">${itemsHtml}</div>
            <div class="history-actions">
              <button type="button" class="btn btn-xs btn-primary" data-action="apply-routine">套用到今日</button>
              <button type="button" class="btn btn-xs btn-secondary" data-action="edit-routine">編輯</button>
              <button type="button" class="btn btn-xs btn-ghost" data-action="delete-routine">刪除</button>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function openRoutineModal(routine = null, presetExercises = null) {
    editingRoutineId = routine ? routine.id : null;
    routineModalTitle.textContent = routine ? '編輯常用課表' : '新增常用課表';
    routineNameInput.value = routine ? routine.name : '';
    draftRoutineExercises = routine
      ? routine.exercises.map((e) => ({ ...e }))
      : presetExercises
        ? presetExercises.map((e) => ({ ...e }))
        : [];
    routineAddName.value = '';
    renderRoutineEditorList();
    routineModal.classList.remove('hidden');
    routineNameInput.focus();
  }

  function renderRoutineEditorList() {
    if (draftRoutineExercises.length === 0) {
      routineExercisesEditor.innerHTML =
        '<div class="last-hint" style="padding:8px 0;">尚未加入動作，請從下方輸入新增。</div>';
      return;
    }

    routineExercisesEditor.innerHTML = draftRoutineExercises
      .map((ex, idx) => {
        if (ex.type === 'cardio') {
          return `
            <div class="routine-editor-item" data-idx="${idx}">
              <div>
                <div class="routine-editor-name">${escapeHtml(ex.name)}</div>
                <div class="routine-editor-sub">有氧</div>
              </div>
              <span></span>
              <span></span>
              <button type="button" class="del-set-btn" data-action="remove-draft-ex" aria-label="移除">✕</button>
            </div>
          `;
        }
        return `
          <div class="routine-editor-item" data-idx="${idx}">
            <div>
              <div class="routine-editor-name">${escapeHtml(ex.name)}</div>
              <div class="routine-editor-sub">重訓</div>
            </div>
            <input type="number" class="routine-mini-input" data-draft-field="setsCount" min="1" max="20" value="${ex.setsCount || 3}" title="預設組數" placeholder="組數" />
            <input type="number" class="routine-mini-input" data-draft-field="restSeconds" min="10" max="600" step="5" value="${ex.restSeconds || ''}" title="專屬休息秒數（留空用預設）" placeholder="預設${settings.defaultRestSeconds}s" />
            <button type="button" class="del-set-btn" data-action="remove-draft-ex" aria-label="移除">✕</button>
          </div>
        `;
      })
      .join('');
  }

  // ---------- Rendering: History & Trend Views ----------
  function getExerciseSessions(name, type) {
    const target = name.trim().toLowerCase();
    const dates = Object.keys(workouts).sort();
    const sessions = [];

    for (const d of dates) {
      const matched = (workouts[d].exercises || []).filter(
        (ex) => ex.type === type && ex.name.trim().toLowerCase() === target
      );
      if (matched.length === 0) continue;

      if (type === 'strength') {
        const allSets = matched.flatMap((ex) => ex.sets || []);
        const maxWeight = Math.max(0, ...allSets.map((s) => Number(s.weight) || 0));
        const volume = allSets.reduce(
          (sum, s) => sum + (Number(s.weight) || 0) * (Number(s.reps) || 0),
          0
        );
        sessions.push({ date: d, maxWeight, volume, sets: allSets });
      } else {
        const duration = matched.reduce((sum, ex) => sum + (Number(ex.duration) || 0), 0);
        const distance = matched.reduce((sum, ex) => sum + (Number(ex.distance) || 0), 0);
        sessions.push({ date: d, duration, distance });
      }
    }
    return sessions;
  }

  function renderSparklineSVG(values) {
    if (values.length < 2) return '';
    const w = 68;
    const h = 28;
    const pad = 3;
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    const pts = values
      .map((v, i) => {
        const x = pad + (i / (values.length - 1)) * (w - pad * 2);
        const y = h - pad - ((v - min) / span) * (h - pad * 2);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
    return `
      <svg class="sparkline-svg" viewBox="0 0 ${w} ${h}" aria-hidden="true">
        <polyline fill="none" stroke="var(--primary)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="${pts}" />
      </svg>
    `;
  }

  function renderTrendListView(query, containerEl, emptyEl) {
    const map = new Map();
    const dates = Object.keys(workouts).sort();
    for (const d of dates) {
      for (const ex of workouts[d].exercises || []) {
        const cleanName = ex.name.trim();
        if (query && !cleanName.toLowerCase().includes(query)) continue;
        const key = `${ex.type}::${cleanName.toLowerCase()}`;
        if (!map.has(key)) {
          map.set(key, { name: cleanName, type: ex.type });
        }
      }
    }

    const entries = Array.from(map.values())
      .map((item) => {
        const sessions = getExerciseSessions(item.name, item.type);
        const series =
          item.type === 'strength'
            ? sessions.map((s) => s.maxWeight)
            : sessions.map((s) => s.duration);
        const firstVal = series[0] || 0;
        const lastVal = series[series.length - 1] || 0;
        const bestVal = Math.max(0, ...series);
        const diff = lastVal - firstVal;
        return {
          ...item,
          sessionsCount: sessions.length,
          lastDate: sessions[sessions.length - 1]?.date || '',
          series,
          firstVal,
          lastVal,
          bestVal,
          diff,
        };
      })
      .sort((a, b) => b.sessionsCount - a.sessionsCount || b.lastDate.localeCompare(a.lastDate));

    if (entries.length === 0) {
      containerEl.innerHTML = '';
      emptyEl.classList.remove('hidden');
      return;
    }

    emptyEl.classList.add('hidden');
    containerEl.innerHTML = entries
      .map((item) => {
        const unit = item.type === 'strength' ? 'kg' : '分';
        const diffText =
          item.sessionsCount < 2
            ? '1 次紀錄'
            : item.diff > 0
              ? `+${Number(item.diff.toFixed(1))} ${unit}`
              : item.diff < 0
                ? `${Number(item.diff.toFixed(1))} ${unit}`
                : '持平';
        const diffClass = item.diff > 0 ? 'up' : 'flat';

        return `
          <div class="card trend-card" data-trend-name="${escapeHtml(item.name)}" data-trend-type="${item.type}">
            <div>
              <div class="exercise-title-row">
                <span class="pr-name">${escapeHtml(item.name)}</span>
                <span class="badge">${item.type === 'strength' ? '重訓' : '有氧'}</span>
              </div>
              <div class="pr-sub">${item.sessionsCount} 次 · 最高 ${item.bestVal} ${unit}</div>
            </div>
            <div class="trend-card-right">
              ${renderSparklineSVG(item.series)}
              <div style="text-align:right;">
                <div class="pr-best">${item.lastVal} ${unit}</div>
                <div class="trend-delta ${diffClass}">${escapeHtml(diffText)}</div>
              </div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function openTrendModal(name, type) {
    activeTrendTarget = { name, type };
    activeTrendMetric = 'maxWeight';
    document.querySelectorAll('[data-trend-metric]').forEach((b) => {
      b.classList.toggle('active', b.dataset.trendMetric === 'maxWeight');
    });
    renderTrendModal();
    trendModal.classList.remove('hidden');
  }

  function renderTrendModal() {
    if (!activeTrendTarget) return;
    const { name, type } = activeTrendTarget;
    const sessions = getExerciseSessions(name, type);

    trendModalTitle.textContent = name;
    trendModalBadge.textContent = type === 'strength' ? '重訓' : '有氧';
    trendMetricBar.classList.toggle('hidden', type !== 'strength');

    if (sessions.length === 0) {
      trendChartWrap.innerHTML = '<div class="last-hint" style="text-align:center;padding:24px 0;">尚無資料</div>';
      trendSessionList.innerHTML = '';
      return;
    }

    const isStrength = type === 'strength';
    const isVolume = isStrength && activeTrendMetric === 'volume';
    const unit = isStrength ? 'kg' : '分';
    const points = sessions.map((s) => ({
      date: s.date,
      value: isStrength ? (isVolume ? Math.round(s.volume) : s.maxWeight) : s.duration,
      session: s,
    }));

    const values = points.map((p) => p.value);
    const firstVal = values[0];
    const lastVal = values[values.length - 1];
    const bestVal = Math.max(...values);
    const diff = Number((lastVal - firstVal).toFixed(1));

    trendStat1Label.textContent = isStrength ? (isVolume ? '最高總容量' : '最高重量') : '最長時間';
    trendStat1Val.textContent = `${bestVal.toLocaleString()} ${unit}`;
    trendStat2Label.textContent = '最近一次';
    trendStat2Val.textContent = `${lastVal.toLocaleString()} ${unit}`;
    trendStat3Val.textContent =
      points.length < 2
        ? '首次'
        : diff > 0
          ? `+${diff.toLocaleString()} ${unit}`
          : diff < 0
            ? `${diff.toLocaleString()} ${unit}`
            : `0 ${unit}`;

    const latestPt = points[points.length - 1];
    trendPointInfo.textContent = `${latestPt.date} · ${latestPt.value.toLocaleString()} ${unit}`;

    // Build responsive SVG line chart
    const W = 380;
    const H = 170;
    const padL = 42;
    const padR = 14;
    const padT = 14;
    const padB = 26;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    let minY = Math.min(...values);
    let maxY = Math.max(...values);
    if (minY === maxY) {
      minY = Math.max(0, minY - (minY > 0 ? Math.ceil(minY * 0.15) : 5));
      maxY = maxY + (maxY > 0 ? Math.ceil(maxY * 0.15) : 5);
    } else {
      const margin = (maxY - minY) * 0.12;
      minY = Math.max(0, Math.floor(minY - margin));
      maxY = Math.ceil(maxY + margin);
    }
    const spanY = maxY - minY || 1;
    const midY = Math.round((minY + maxY) / 2);

    const coords = points.map((p, i) => {
      const x = points.length === 1 ? padL + plotW / 2 : padL + (i / (points.length - 1)) * plotW;
      const y = padT + plotH - ((p.value - minY) / spanY) * plotH;
      return { ...p, x, y };
    });

    const linePoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
    const areaPath =
      coords.length > 1
        ? `M ${coords[0].x.toFixed(1)},${(padT + plotH).toFixed(1)} ` +
          coords.map((c) => `L ${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ') +
          ` L ${coords[coords.length - 1].x.toFixed(1)},${(padT + plotH).toFixed(1)} Z`
        : '';

    const yTicks = [
      { val: maxY, y: padT },
      { val: midY, y: padT + plotH / 2 },
      { val: minY, y: padT + plotH },
    ];

    const xLabels = [];
    if (coords.length === 1) {
      xLabels.push({ text: coords[0].date.slice(5), x: coords[0].x, anchor: 'middle' });
    } else {
      xLabels.push({ text: coords[0].date.slice(5), x: padL, anchor: 'start' });
      if (coords.length >= 3) {
        const mid = coords[Math.floor(coords.length / 2)];
        xLabels.push({ text: mid.date.slice(5), x: mid.x, anchor: 'middle' });
      }
      xLabels.push({ text: coords[coords.length - 1].date.slice(5), x: padL + plotW, anchor: 'end' });
    }

    trendChartWrap.innerHTML = `
      <svg class="trend-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeHtml(name)}成長趨勢圖">
        ${yTicks
          .map(
            (t) => `
          <line class="trend-grid-line" x1="${padL}" y1="${t.y.toFixed(1)}" x2="${W - padR}" y2="${t.y.toFixed(1)}" />
          <text class="trend-axis-text" x="${padL - 6}" y="${(t.y + 3).toFixed(1)}" text-anchor="end">${t.val}</text>
        `
          )
          .join('')}
        ${areaPath ? `<path class="trend-area" d="${areaPath}" />` : ''}
        ${coords.length > 1 ? `<polyline class="trend-line" points="${linePoints}" />` : ''}
        ${coords
          .map(
            (c, i) => `
          <circle
            class="trend-dot ${i === coords.length - 1 ? 'active' : ''}"
            cx="${c.x.toFixed(1)}"
            cy="${c.y.toFixed(1)}"
            r="4"
            data-pt-date="${c.date}"
            data-pt-val="${c.value.toLocaleString()} ${unit}"
          />
        `
          )
          .join('')}
        ${xLabels
          .map(
            (l) =>
              `<text class="trend-axis-text" x="${l.x.toFixed(1)}" y="${H - 6}" text-anchor="${l.anchor}">${l.text}</text>`
          )
          .join('')}
      </svg>
    `;

    // Render chronological sessions (newest first)
    trendSessionList.innerHTML = [...sessions]
      .reverse()
      .map((s) => {
        if (isStrength) {
          const setsText = s.sets.map((st) => `${st.weight || 0}×${st.reps || 0}`).join(', ');
          return `
            <div class="trend-session-row">
              <div class="trend-session-top">
                <span>${s.date}</span>
                <span>最高 ${s.maxWeight} kg · 總量 ${Math.round(s.volume).toLocaleString()} kg</span>
              </div>
              <div class="trend-session-sets">${escapeHtml(setsText)}</div>
            </div>
          `;
        }
        const distPart = s.distance ? ` · ${s.distance} km` : '';
        return `
          <div class="trend-session-row">
            <div class="trend-session-top">
              <span>${s.date}</span>
              <span>${s.duration} 分鐘${distPart}</span>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function renderHistoryView() {
    const query = historySearch.value.trim().toLowerCase();

    const dates = Object.keys(workouts)
      .filter((d) => (workouts[d].exercises || []).length > 0)
      .sort()
      .reverse();

    const filtered = dates.filter((d) => {
      if (!query) return true;
      const day = workouts[d];
      if ((day.note || '').toLowerCase().includes(query)) return true;
      return day.exercises.some((ex) => ex.name.toLowerCase().includes(query));
    });

    if (filtered.length === 0) {
      historyListEl.innerHTML = '';
      historyEmptyEl.classList.remove('hidden');
      return;
    }

    historyEmptyEl.classList.add('hidden');
    historyListEl.innerHTML = filtered
      .map((d) => {
        const day = workouts[d];
        const totalSets = day.exercises.reduce(
          (sum, ex) => sum + (ex.type === 'strength' ? ex.sets.length : 0),
          0
        );
        const totalCardioMin = day.exercises.reduce(
          (sum, ex) => sum + (ex.type === 'cardio' ? Number(ex.duration) || 0 : 0),
          0
        );

        const metaParts = [`${day.exercises.length} 項動作`];
        if (totalSets > 0) metaParts.push(`${totalSets} 組`);
        if (totalCardioMin > 0) metaParts.push(`有氧 ${totalCardioMin} 分`);

        const itemsHtml = day.exercises
          .map((ex) => {
            let detail = '';
            if (ex.type === 'strength') {
              const maxW = Math.max(0, ...ex.sets.map((s) => Number(s.weight) || 0));
              detail = maxW > 0 ? `${ex.sets.length} 組 · 最高 ${maxW}kg` : `${ex.sets.length} 組`;
            } else {
              const dist = ex.distance ? ` · ${ex.distance}km` : '';
              detail = `${ex.duration || 0} 分${dist}`;
            }
            return `
              <div class="history-item-row history-item-clickable" data-trend-name="${escapeHtml(ex.name)}" data-trend-type="${ex.type}" title="查看成長趨勢">
                <span class="history-item-name">${escapeHtml(ex.name)}</span>
                <span class="history-item-detail">${escapeHtml(detail)} ›</span>
              </div>
            `;
          })
          .join('');

        const noteHtml = day.note ? `<div class="history-note">${escapeHtml(day.note)}</div>` : '';

        return `
          <article class="card history-card" data-date="${d}">
            <div class="history-top">
              <span class="history-date">${d} (${getWeekdayLabel(d).split(' ')[0]})</span>
              <span class="history-meta">${metaParts.join(' · ')}</span>
            </div>
            <div class="history-items">${itemsHtml}</div>
            ${noteHtml}
            <div class="history-actions">
              <button type="button" class="btn btn-xs btn-secondary" data-action="edit-day">查看 / 編輯</button>
              <button type="button" class="btn btn-xs btn-ghost" data-action="copy-to-today">複製到今天</button>
              <button type="button" class="btn btn-xs btn-ghost" data-action="save-history-routine">存成課表</button>
            </div>
          </article>
        `;
      })
      .join('');
  }

  // ---------- Rendering: Stats View ----------
  function renderStatsView() {
    const activeDates = Object.keys(workouts).filter((d) => (workouts[d].exercises || []).length > 0);
    const now = new Date();
    const todayStr = formatDate(now);

    const dayOfWeek = now.getDay() === 0 ? 7 : now.getDay();
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (dayOfWeek - 1));
    const mondayStr = formatDate(monday);
    const monthPrefix = todayStr.slice(0, 7);

    const weekCount = activeDates.filter((d) => d >= mondayStr && d <= todayStr).length;
    const monthCount = activeDates.filter((d) => d.startsWith(monthPrefix)).length;

    document.getElementById('stat-week').textContent = `${weekCount} 天`;
    document.getElementById('stat-month').textContent = `${monthCount} 天`;
    document.getElementById('stat-total').textContent = `${activeDates.length} 天`;

    const query = statsSearch.value.trim().toLowerCase();
    renderTrendListView(query, prListEl, statsEmptyEl);
  }

  // ---------- View Switching ----------
  function switchView(viewName) {
    currentView = viewName;
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    document.getElementById(`view-${viewName}`).classList.add('active');
    document.querySelectorAll('.nav-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.view === viewName);
    });

    if (viewName === 'log') renderLogView();
    if (viewName === 'routines') renderRoutinesView();
    if (viewName === 'history') renderHistoryView();
    if (viewName === 'stats') renderStatsView();
  }

  // ---------- GitHub Gist Cloud Sync ----------
  function formatClock(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    return d.toLocaleTimeString('zh-Hant', { hour12: false });
  }

  function updateSyncUI(state = 'idle', detail = '') {
    const connected = Boolean(gistSync.token);
    syncStatusBadge.className = 'sync-badge';
    if (state === 'syncing') {
      syncStatusBadge.classList.add('syncing');
      syncStatusBadge.textContent = '同步中...';
    } else if (state === 'error') {
      syncStatusBadge.classList.add('error');
      syncStatusBadge.textContent = '同步失敗';
    } else if (connected) {
      syncStatusBadge.classList.add('connected');
      syncStatusBadge.textContent = '已連線';
    } else {
      syncStatusBadge.textContent = '未連線';
    }

    syncExtraActions.classList.toggle('hidden', !connected);
    if (detail) {
      syncMetaText.textContent = detail;
    } else if (connected && gistSync.lastSyncAt) {
      syncMetaText.textContent = `上次同步：${formatClock(gistSync.lastSyncAt)}`;
    } else if (connected) {
      syncMetaText.textContent = '已儲存 Token，點擊「同步」即可開始';
    } else {
      syncMetaText.textContent = '';
    }
  }

  function gistHeaders(token) {
    return {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
    };
  }

  async function findExistingFitLogGist(token) {
    const res = await fetch('https://api.github.com/gists?per_page=50', {
      headers: gistHeaders(token),
    });
    if (!res.ok) {
      throw new Error(res.status === 401 ? 'Token 無效或權限不足（需勾選 gist）' : `GitHub API 錯誤 (${res.status})`);
    }
    const list = await res.json();
    return (
      list.find((g) => g.files && g.files[GIST_FILENAME] && g.description === GIST_DESC) ||
      list.find((g) => g.files && g.files[GIST_FILENAME]) ||
      null
    );
  }

  async function fetchRemoteGist(token, gistId) {
    const res = await fetch(`https://api.github.com/gists/${gistId}`, {
      headers: gistHeaders(token),
    });
    if (!res.ok) {
      if (res.status === 404) return null;
      throw new Error(res.status === 401 ? 'Token 無效或已過期' : `讀取 Gist 失敗 (${res.status})`);
    }
    const data = await res.json();
    const file = data.files && data.files[GIST_FILENAME];
    if (!file) return null;

    let rawText = file.content;
    if (file.truncated && file.raw_url) {
      const rawRes = await fetch(file.raw_url);
      rawText = await rawRes.text();
    }
    return JSON.parse(rawText);
  }

  async function pushToGist(token, gistId) {
    const updatedAt = gistSync.localUpdatedAt || Date.now();
    const payload = {
      version: 1,
      updatedAt,
      workouts,
      routines,
      settings,
    };
    const body = {
      description: GIST_DESC,
      files: {
        [GIST_FILENAME]: {
          content: JSON.stringify(payload, null, 2),
        },
      },
    };

    const url = gistId ? `https://api.github.com/gists/${gistId}` : 'https://api.github.com/gists';
    const method = gistId ? 'PATCH' : 'POST';
    if (!gistId) body.public = false;

    const res = await fetch(url, {
      method,
      headers: gistHeaders(token),
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      throw new Error(res.status === 401 ? 'Token 無效或缺少 gist 權限' : `上傳失敗 (${res.status})`);
    }
    const data = await res.json();
    gistSync.gistId = data.id;
    gistSync.localUpdatedAt = updatedAt;
    gistSync.lastSyncAt = Date.now();
    saveGistSync();
  }

  function applyRemotePayload(remote) {
    if (remote.workouts && typeof remote.workouts === 'object') {
      workouts = remote.workouts;
      saveWorkouts(true);
    }
    if (Array.isArray(remote.routines)) {
      routines = remote.routines;
      saveRoutines(true);
    }
    if (remote.settings && typeof remote.settings === 'object') {
      settings = {
        defaultRestSeconds: Number(remote.settings.defaultRestSeconds) > 0 ? Number(remote.settings.defaultRestSeconds) : 90,
        autoStartRest: remote.settings.autoStartRest !== false,
        restNotification: remote.settings.restNotification !== false,
        exerciseRestOverrides:
          remote.settings.exerciseRestOverrides && typeof remote.settings.exerciseRestOverrides === 'object'
            ? remote.settings.exerciseRestOverrides
            : {},
      };
      saveSettings(true);
    }
    gistSync.localUpdatedAt = Number(remote.updatedAt) || Date.now();
    gistSync.lastSyncAt = Date.now();
    saveGistSync();
    if (!timerInterval) {
      resetTimer(settings.defaultRestSeconds, '預設組間休息');
    }
    switchView(currentView);
  }

  async function syncWithGist(mode = 'auto', silent = false) {
    const token = gistSync.token.trim();
    if (!token || isSyncing) return;
    if (!navigator.onLine) {
      if (!silent) showToast('目前離線，連線後將自動同步');
      return;
    }

    isSyncing = true;
    updateSyncUI('syncing', '正在與 GitHub Gist 同步...');

    try {
      if (!gistSync.gistId) {
        const existing = await findExistingFitLogGist(token);
        if (existing) {
          gistSync.gistId = existing.id;
          saveGistSync();
        }
      }

      if (mode === 'push') {
        await pushToGist(token, gistSync.gistId);
        updateSyncUI('idle');
        if (!silent) showToast('已上傳同步到 GitHub Gist');
        return;
      }

      let remote = null;
      if (gistSync.gistId) {
        remote = await fetchRemoteGist(token, gistSync.gistId);
        if (!remote) {
          gistSync.gistId = '';
          saveGistSync();
        }
      }

      if (mode === 'pull') {
        if (!remote) {
          updateSyncUI('idle', '雲端尚無資料');
          if (!silent) showToast('雲端尚無可下載的資料');
          return;
        }
        applyRemotePayload(remote);
        updateSyncUI('idle');
        if (!silent) showToast('已從雲端下載最新資料');
        return;
      }

      // mode === 'auto'
      const hasLocalData = Object.keys(workouts).length > 0 || routines.length > 0;
      const remoteUpdatedAt = remote ? Number(remote.updatedAt) || 0 : 0;

      if (remote && (!hasLocalData || remoteUpdatedAt > gistSync.localUpdatedAt)) {
        applyRemotePayload(remote);
        updateSyncUI('idle');
        if (!silent) showToast('已從雲端同步最新紀錄');
      } else {
        await pushToGist(token, gistSync.gistId);
        updateSyncUI('idle');
        if (!silent) showToast('已同步到 GitHub Gist');
      }
    } catch (err) {
      updateSyncUI('error', err.message || '同步發生錯誤');
      if (!silent) showToast(err.message || '同步失敗');
    } finally {
      isSyncing = false;
    }
  }

  function scheduleAutoPush() {
    if (!gistSync.token) return;
    clearTimeout(autoPushTimer);
    autoPushTimer = setTimeout(() => {
      if (navigator.onLine) {
        syncWithGist('push', true);
      }
    }, 2500);
  }

  // ---------- Export / Import ----------
  function downloadFile(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportJSON() {
    const payload = { workouts, routines, settings };
    const data = JSON.stringify(payload, null, 2);
    downloadFile(data, `fitlog-backup-${formatDate(new Date())}.json`, 'application/json');
    showToast('已下載 JSON 備份檔');
  }

  function exportCSV() {
    const rows = [['日期', '類型', '動作', '組數', '重量(kg)', '次數', '時間(分)', '距離(km)', '備註']];
    const dates = Object.keys(workouts).sort();
    for (const d of dates) {
      const day = workouts[d];
      for (const ex of day.exercises || []) {
        if (ex.type === 'strength') {
          ex.sets.forEach((s, idx) => {
            rows.push([d, '重訓', ex.name, idx + 1, s.weight, s.reps, '', '', day.note || '']);
          });
        } else {
          rows.push([d, '有氧', ex.name, '', '', '', ex.duration || '', ex.distance || '', day.note || '']);
        }
      }
    }
    const csv =
      '\uFEFF' + rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    downloadFile(csv, `fitlog-${formatDate(new Date())}.csv`, 'text/csv;charset=utf-8');
    showToast('已匯出 CSV 試算表');
  }

  // ---------- Event Listeners ----------
  // Date navigation
  datePicker.addEventListener('change', () => {
    if (datePicker.value) {
      currentDate = datePicker.value;
      renderLogView();
    }
  });
  document.getElementById('btn-prev-day').addEventListener('click', () => {
    currentDate = shiftDate(currentDate, -1);
    renderLogView();
  });
  document.getElementById('btn-next-day').addEventListener('click', () => {
    currentDate = shiftDate(currentDate, 1);
    renderLogView();
  });
  document.getElementById('btn-today').addEventListener('click', () => {
    currentDate = formatDate(new Date());
    renderLogView();
  });

  // Quick routine bar on Log view
  quickRoutineChips.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-routine-id]');
    if (!chip) return;
    const routine = routines.find((r) => r.id === chip.dataset.routineId);
    if (routine) applyRoutineToDate(routine, currentDate);
  });

  // Save current day as routine
  document.getElementById('btn-save-day-routine').addEventListener('click', () => {
    const day = workouts[currentDate];
    if (!day || day.exercises.length === 0) return;
    const preset = day.exercises.map((ex) => {
      const restInfo = getExerciseRestInfo(ex);
      return {
        name: ex.name,
        type: ex.type,
        setsCount: ex.type === 'strength' ? ex.sets.length : 1,
        restSeconds: restInfo.isCustom ? restInfo.seconds : '',
      };
    });
    openRoutineModal(null, preset);
  });

  // Type segmented control
  document.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      currentType = btn.dataset.type;
      document.querySelectorAll('.seg-btn').forEach((b) => {
        const active = b.dataset.type === currentType;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', String(active));
      });
      exerciseNameInput.placeholder =
        currentType === 'strength'
          ? '輸入動作名稱（例如：臥推、深蹲）'
          : '輸入有氧項目（例如：跑步、飛輪）';
      renderQuickChips();
    });
  });

  // Quick chips click
  quickChipsEl.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    addExercise(chip.dataset.name, currentType);
    showToast(`已加入「${chip.dataset.name}」`);
  });

  // Add exercise form
  document.getElementById('add-exercise-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = exerciseNameInput.value.trim();
    if (!name) return;
    addExercise(name, currentType);
    exerciseNameInput.value = '';
    showToast(`已加入「${name}」`);
  });

  // Exercise list delegation
  todayExercisesEl.addEventListener('click', (e) => {
    const card = e.target.closest('.exercise-card');
    if (!card) return;
    const exId = card.dataset.exId;
    const day = workouts[currentDate];
    if (!day) return;
    const exIdx = day.exercises.findIndex((x) => x.id === exId);
    if (exIdx === -1) return;
    const ex = day.exercises[exIdx];

    const actionEl = e.target.closest('[data-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.action;

    if (action === 'edit-rest') {
      editingRestExId = ex.id;
      const info = getExerciseRestInfo(ex);
      restModalTitle.textContent = `${ex.name} · 組間休息`;
      restModalDesc.textContent = info.isCustom
        ? `目前使用專屬設定 ${info.seconds} 秒（全站預設為 ${settings.defaultRestSeconds} 秒）。`
        : `目前使用全站預設 ${settings.defaultRestSeconds} 秒，可在此為這個動作設定專屬休息秒數。`;
      restOverrideInput.value = info.isCustom ? info.seconds : '';
      restModal.classList.remove('hidden');
      return;
    }

    if (action === 'delete-ex') {
      day.exercises.splice(exIdx, 1);
      cleanupEmptyDay(currentDate);
      saveWorkouts();
      renderLogView();
      return;
    }

    if (action === 'add-set') {
      const prev = ex.sets[ex.sets.length - 1] || { weight: '', reps: '' };
      ex.sets.push({ weight: prev.weight, reps: prev.reps, done: false });
      saveWorkouts();
      renderLogView();
      return;
    }

    const row = e.target.closest('.set-row');
    if (!row) return;
    const setIdx = Number(row.dataset.setIdx);

    if (action === 'toggle-set') {
      const wasDone = ex.sets[setIdx].done;
      ex.sets[setIdx].done = !wasDone;
      saveWorkouts();
      renderLogView();
      if (!wasDone) {
        triggerAutoRest(ex);
      }
      return;
    }

    if (action === 'delete-set') {
      ex.sets.splice(setIdx, 1);
      if (ex.sets.length === 0) {
        day.exercises.splice(exIdx, 1);
        cleanupEmptyDay(currentDate);
      }
      saveWorkouts();
      renderLogView();
    }
  });

  todayExercisesEl.addEventListener('input', (e) => {
    const input = e.target;
    const card = input.closest('.exercise-card');
    if (!card) return;
    const day = workouts[currentDate];
    if (!day) return;
    const ex = day.exercises.find((x) => x.id === card.dataset.exId);
    if (!ex) return;

    if (input.dataset.cardio) {
      ex[input.dataset.cardio] = input.value;
      saveWorkouts();
      return;
    }

    if (input.dataset.field) {
      const row = input.closest('.set-row');
      const setIdx = Number(row.dataset.setIdx);
      ex.sets[setIdx][input.dataset.field] = input.value;
      saveWorkouts();
    }
  });

  // Pointer-based drag-and-drop reordering for sets (supports mobile touch & desktop mouse)
  let dragState = null;

  todayExercisesEl.addEventListener('pointerdown', (e) => {
    const handle = e.target.closest('.drag-handle');
    if (!handle) return;
    const row = handle.closest('.set-row');
    const card = handle.closest('.exercise-card');
    if (!row || !card) return;

    e.preventDefault();
    try {
      handle.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable
    }

    const rows = Array.from(card.querySelectorAll('.set-row'));
    const startIdx = rows.indexOf(row);
    dragState = {
      pointerId: e.pointerId,
      handle,
      card,
      row,
      exId: card.dataset.exId,
      startIdx,
      currentIdx: startIdx,
    };
    row.classList.add('dragging');
  });

  todayExercisesEl.addEventListener('pointermove', (e) => {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    e.preventDefault();

    const rows = Array.from(dragState.card.querySelectorAll('.set-row'));
    const draggedRow = dragState.row;

    for (const targetRow of rows) {
      if (targetRow === draggedRow) continue;
      const rect = targetRow.getBoundingClientRect();
      const midY = rect.top + rect.height / 2;
      const draggedIndex = rows.indexOf(draggedRow);
      const targetIndex = rows.indexOf(targetRow);

      if (draggedIndex < targetIndex && e.clientY > midY) {
        targetRow.after(draggedRow);
        break;
      }
      if (draggedIndex > targetIndex && e.clientY < midY) {
        targetRow.before(draggedRow);
        break;
      }
    }

    const updatedRows = Array.from(dragState.card.querySelectorAll('.set-row'));
    dragState.currentIdx = updatedRows.indexOf(draggedRow);
    updatedRows.forEach((r, idx) => {
      const numEl = r.querySelector('.set-num');
      if (numEl) numEl.textContent = String(idx + 1);
    });
  });

  function finishSetDrag(e) {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    const { handle, row, exId, startIdx, currentIdx } = dragState;
    dragState = null;

    row.classList.remove('dragging');
    try {
      handle.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }

    if (startIdx !== currentIdx && currentIdx >= 0) {
      const day = workouts[currentDate];
      const ex = day && day.exercises.find((x) => x.id === exId);
      if (ex && ex.sets && startIdx < ex.sets.length) {
        const [moved] = ex.sets.splice(startIdx, 1);
        ex.sets.splice(currentIdx, 0, moved);
        saveWorkouts();
      }
    }
    renderLogView();
  }

  todayExercisesEl.addEventListener('pointerup', finishSetDrag);
  todayExercisesEl.addEventListener('pointercancel', finishSetDrag);

  // Daily note
  dailyNoteInput.addEventListener('input', () => {
    const day = getDayData(currentDate);
    day.note = dailyNoteInput.value;
    cleanupEmptyDay(currentDate);
    saveWorkouts();
  });

  // Per-Exercise Rest Override Modal
  function applyRestOverride(seconds) {
    const day = workouts[currentDate];
    if (!day || !editingRestExId) return;
    const ex = day.exercises.find((x) => x.id === editingRestExId);
    if (!ex) return;

    const nameKey = ex.name.trim();
    if (seconds === null) {
      delete ex.restSeconds;
      delete settings.exerciseRestOverrides[nameKey];
      showToast(`「${ex.name}」已恢復預設 ${settings.defaultRestSeconds} 秒`);
    } else {
      const val = Math.max(10, Math.min(600, Math.round(seconds)));
      ex.restSeconds = val;
      settings.exerciseRestOverrides[nameKey] = val;
      showToast(`「${ex.name}」組間休息設為 ${val} 秒`);
    }
    saveWorkouts();
    saveSettings();
    restModal.classList.add('hidden');
    editingRestExId = null;
    renderLogView();
  }

  document.getElementById('btn-close-rest-modal').addEventListener('click', () => {
    restModal.classList.add('hidden');
  });
  restModal.addEventListener('click', (e) => {
    if (e.target === restModal) restModal.classList.add('hidden');
  });
  document.getElementById('rest-override-presets').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-sec]');
    if (!btn) return;
    applyRestOverride(Number(btn.dataset.sec));
  });
  document.getElementById('btn-save-rest-override').addEventListener('click', () => {
    const val = Number(restOverrideInput.value);
    if (!val || val < 10) {
      showToast('請輸入 10 秒以上的數字');
      return;
    }
    applyRestOverride(val);
  });
  document.getElementById('btn-reset-rest-override').addEventListener('click', () => {
    applyRestOverride(null);
  });

  // Routines View & Editor Modal
  document.getElementById('btn-new-routine').addEventListener('click', () => openRoutineModal());

  routinesListEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const card = btn.closest('.history-card');
    const routine = routines.find((r) => r.id === card.dataset.routineId);
    if (!routine) return;

    if (btn.dataset.action === 'apply-routine') {
      applyRoutineToDate(routine, formatDate(new Date()));
      return;
    }
    if (btn.dataset.action === 'edit-routine') {
      openRoutineModal(routine);
      return;
    }
    if (btn.dataset.action === 'delete-routine') {
      if (!confirm(`確定要刪除課表「${routine.name}」嗎？`)) return;
      routines = routines.filter((r) => r.id !== routine.id);
      saveRoutines();
      renderRoutinesView();
      showToast('已刪除課表');
    }
  });

  document.getElementById('btn-routine-add-ex').addEventListener('click', () => {
    const name = routineAddName.value.trim();
    if (!name) return;
    const type = routineAddType.value;
    const existingRest = settings.exerciseRestOverrides[name] || '';
    draftRoutineExercises.push({
      name,
      type,
      setsCount: type === 'strength' ? 4 : 1,
      restSeconds: type === 'strength' ? existingRest : '',
    });
    routineAddName.value = '';
    renderRoutineEditorList();
  });

  routineAddName.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      document.getElementById('btn-routine-add-ex').click();
    }
  });

  routineExercisesEditor.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action="remove-draft-ex"]');
    if (!btn) return;
    const idx = Number(btn.closest('.routine-editor-item').dataset.idx);
    draftRoutineExercises.splice(idx, 1);
    renderRoutineEditorList();
  });

  routineExercisesEditor.addEventListener('input', (e) => {
    const input = e.target;
    if (!input.dataset.draftField) return;
    const idx = Number(input.closest('.routine-editor-item').dataset.idx);
    draftRoutineExercises[idx][input.dataset.draftField] = input.value;
  });

  document.getElementById('btn-save-routine').addEventListener('click', () => {
    const name = routineNameInput.value.trim();
    if (!name) {
      showToast('請輸入課表名稱');
      return;
    }
    if (draftRoutineExercises.length === 0) {
      showToast('請至少加入一項動作');
      return;
    }
    const cleanExercises = draftRoutineExercises.map((ex) => {
      const restVal = Number(ex.restSeconds) > 0 ? Number(ex.restSeconds) : '';
      if (ex.type === 'strength' && restVal) {
        settings.exerciseRestOverrides[ex.name.trim()] = restVal;
      }
      return {
        name: ex.name.trim(),
        type: ex.type,
        setsCount: ex.type === 'strength' ? Math.max(1, Number(ex.setsCount) || 3) : 1,
        restSeconds: ex.type === 'strength' ? restVal : '',
      };
    });

    if (editingRoutineId) {
      const idx = routines.findIndex((r) => r.id === editingRoutineId);
      if (idx !== -1) {
        routines[idx] = { id: editingRoutineId, name, exercises: cleanExercises };
      }
    } else {
      routines.push({ id: uid(), name, exercises: cleanExercises });
    }

    saveSettings();
    saveRoutines();
    routineModal.classList.add('hidden');
    if (currentView === 'routines') renderRoutinesView();
    if (currentView === 'log') renderLogView();
    showToast(`已儲存課表「${name}」`);
  });

  document.getElementById('btn-close-routine-modal').addEventListener('click', () => {
    routineModal.classList.add('hidden');
  });
  document.getElementById('btn-cancel-routine').addEventListener('click', () => {
    routineModal.classList.add('hidden');
  });
  routineModal.addEventListener('click', (e) => {
    if (e.target === routineModal) routineModal.classList.add('hidden');
  });

  // History & Trend actions
  historySearch.addEventListener('input', renderHistoryView);
  statsSearch.addEventListener('input', renderStatsView);

  prListEl.addEventListener('click', (e) => {
    const card = e.target.closest('[data-trend-name]');
    if (!card) return;
    openTrendModal(card.dataset.trendName, card.dataset.trendType);
  });

  document.querySelectorAll('[data-trend-metric]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTrendMetric = btn.dataset.trendMetric;
      document.querySelectorAll('[data-trend-metric]').forEach((b) => {
        b.classList.toggle('active', b.dataset.trendMetric === activeTrendMetric);
      });
      renderTrendModal();
    });
  });

  trendChartWrap.addEventListener('click', (e) => {
    const dot = e.target.closest('.trend-dot');
    if (!dot) return;
    trendChartWrap.querySelectorAll('.trend-dot').forEach((d) => d.classList.remove('active'));
    dot.classList.add('active');
    trendPointInfo.textContent = `${dot.dataset.ptDate} · ${dot.dataset.ptVal}`;
  });

  document.getElementById('btn-close-trend-modal').addEventListener('click', () => {
    trendModal.classList.add('hidden');
  });
  trendModal.addEventListener('click', (e) => {
    if (e.target === trendModal) trendModal.classList.add('hidden');
  });

  historyListEl.addEventListener('click', (e) => {
    const trendRow = e.target.closest('[data-trend-name]');
    if (trendRow) {
      openTrendModal(trendRow.dataset.trendName, trendRow.dataset.trendType);
      return;
    }

    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const card = btn.closest('.history-card');
    const sourceDate = card.dataset.date;
    const sourceDay = workouts[sourceDate];
    if (!sourceDay) return;

    if (btn.dataset.action === 'edit-day') {
      currentDate = sourceDate;
      switchView('log');
      return;
    }

    if (btn.dataset.action === 'save-history-routine') {
      const preset = sourceDay.exercises.map((ex) => {
        const restInfo = getExerciseRestInfo(ex);
        return {
          name: ex.name,
          type: ex.type,
          setsCount: ex.type === 'strength' ? ex.sets.length : 1,
          restSeconds: restInfo.isCustom ? restInfo.seconds : '',
        };
      });
      openRoutineModal(null, preset);
      return;
    }

    if (btn.dataset.action === 'copy-to-today') {
      const todayStr = formatDate(new Date());
      const targetDay = getDayData(todayStr);
      sourceDay.exercises.forEach((ex) => {
        if (ex.type === 'strength') {
          targetDay.exercises.push({
            id: uid(),
            name: ex.name,
            type: 'strength',
            sets: ex.sets.map((s) => ({ weight: s.weight, reps: s.reps, done: false })),
            ...(ex.restSeconds ? { restSeconds: ex.restSeconds } : {}),
          });
        } else {
          targetDay.exercises.push({
            id: uid(),
            name: ex.name,
            type: 'cardio',
            duration: ex.duration,
            distance: ex.distance,
          });
        }
      });
      saveWorkouts();
      currentDate = todayStr;
      switchView('log');
      showToast('已複製訓練菜單到今天');
    }
  });

  // Bottom navigation
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  // Theme toggle
  document.getElementById('btn-theme').addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme');
    applyTheme(current === 'dark' ? 'light' : 'dark');
  });

  // Timer controls
  document.getElementById('btn-timer-toggle').addEventListener('click', () => {
    const willShow = timerBar.classList.contains('hidden');
    timerBar.classList.toggle('hidden');
    if (willShow && !timerInterval && timerRemaining <= 0) {
      resetTimer(settings.defaultRestSeconds, '手動組間休息');
    }
  });
  btnTimerStart.addEventListener('click', startOrPauseTimer);
  document.getElementById('btn-timer-skip').addEventListener('click', () => {
    resetTimer(settings.defaultRestSeconds, '預設組間休息');
    timerBar.classList.add('hidden');
  });
  document.getElementById('btn-timer-minus').addEventListener('click', () => {
    if (timerEndAt) {
      timerEndAt -= 15000;
      const left = Math.ceil((timerEndAt - Date.now()) / 1000);
      if (left <= 0) {
        cancelNativeRestAlarm();
        finishTimer();
        return;
      }
      timerRemaining = left;
      scheduleNativeRestAlarm(timerEndAt, timerContextLabel);
    } else {
      timerRemaining = Math.max(5, timerRemaining - 15);
    }
    updateTimerUI();
  });
  document.getElementById('btn-timer-plus').addEventListener('click', () => {
    if (timerEndAt) {
      timerEndAt += 30000;
      timerRemaining = Math.max(0, Math.ceil((timerEndAt - Date.now()) / 1000));
      if (timerRemaining > timerDefaultSeconds) timerDefaultSeconds = timerRemaining;
      scheduleNativeRestAlarm(timerEndAt, timerContextLabel);
    } else {
      timerRemaining += 30;
      if (timerRemaining > timerDefaultSeconds) timerDefaultSeconds = timerRemaining;
    }
    updateTimerUI();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      syncTimerFromClock();
    }
  });

  // Settings Modal
  document.getElementById('btn-settings').addEventListener('click', () => {
    settingAutoRest.checked = settings.autoStartRest;
    settingRestNotify.checked = settings.restNotification;
    settingDefaultRest.value = settings.defaultRestSeconds;
    gistTokenInput.value = gistSync.token;
    updateSyncUI('idle');
    settingsModal.classList.remove('hidden');
  });

  document.getElementById('btn-gist-sync').addEventListener('click', () => {
    const token = gistTokenInput.value.trim();
    if (!token) {
      showToast('請先貼上 GitHub Token');
      return;
    }
    if (token !== gistSync.token) {
      gistSync.token = token;
      gistSync.gistId = '';
      saveGistSync();
    }
    syncWithGist('auto', false);
  });

  document.getElementById('btn-gist-pull').addEventListener('click', () => {
    if (!confirm('確定要以雲端資料覆蓋目前裝置的紀錄嗎？')) return;
    syncWithGist('pull', false);
  });

  document.getElementById('btn-gist-push').addEventListener('click', () => {
    if (!confirm('確定要以目前裝置的紀錄覆蓋雲端 Gist 嗎？')) return;
    syncWithGist('push', false);
  });

  document.getElementById('btn-gist-disconnect').addEventListener('click', () => {
    clearTimeout(autoPushTimer);
    gistSync.token = '';
    gistSync.gistId = '';
    gistSync.lastSyncAt = 0;
    saveGistSync();
    gistTokenInput.value = '';
    updateSyncUI('idle');
    showToast('已中斷雲端同步連線');
  });
  document.getElementById('btn-close-modal').addEventListener('click', () => {
    settingsModal.classList.add('hidden');
  });
  settingsModal.addEventListener('click', (e) => {
    if (e.target === settingsModal) settingsModal.classList.add('hidden');
  });

  settingAutoRest.addEventListener('change', () => {
    settings.autoStartRest = settingAutoRest.checked;
    saveSettings();
  });

  settingRestNotify.addEventListener('change', () => {
    settings.restNotification = settingRestNotify.checked;
    saveSettings();
    if (settings.restNotification && 'Notification' in window) {
      if (Notification.permission === 'default') {
        Notification.requestPermission().then((perm) => {
          showToast(perm === 'granted' ? '已開啟休息結束系統通知' : '通知權限未允許');
        });
      } else if (Notification.permission === 'denied') {
        showToast('瀏覽器已封鎖通知，請至網站設定開啟');
      }
    }
  });

  settingDefaultRest.addEventListener('change', () => {
    const val = Math.max(10, Math.min(600, Math.round(Number(settingDefaultRest.value) || 90)));
    settingDefaultRest.value = val;
    settings.defaultRestSeconds = val;
    saveSettings();
    if (!timerInterval) {
      resetTimer(val, '預設組間休息');
    }
    if (currentView === 'log') renderLogView();
    showToast(`預設休息時間已更新為 ${val} 秒`);
  });

  document.getElementById('btn-export-json').addEventListener('click', exportJSON);
  document.getElementById('btn-export-csv').addEventListener('click', exportCSV);

  document.getElementById('input-import-json').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
          throw new Error('Invalid format');
        }
        // Support both full backup ({ workouts, routines, settings }) and workouts-only map
        if (parsed.workouts && typeof parsed.workouts === 'object') {
          workouts = { ...workouts, ...parsed.workouts };
          if (Array.isArray(parsed.routines)) {
            routines = parsed.routines;
            saveRoutines();
          }
          if (parsed.settings && typeof parsed.settings === 'object') {
            settings = { ...settings, ...parsed.settings };
            saveSettings();
          }
        } else {
          workouts = { ...workouts, ...parsed };
        }
        saveWorkouts();
        settingsModal.classList.add('hidden');
        switchView(currentView);
        showToast('備份匯入成功');
      } catch {
        showToast('檔案格式錯誤，無法匯入');
      }
      e.target.value = '';
    };
    reader.readAsText(file);
  });

  document.getElementById('btn-clear-all').addEventListener('click', () => {
    if (!confirm('確定要清除全部訓練紀錄嗎？此動作無法復原。')) return;
    workouts = {};
    saveWorkouts();
    settingsModal.classList.add('hidden');
    switchView(currentView);
    showToast('已清除全部資料');
  });

  // Init
  initTheme();
  initNativeNotificationChannel();
  updateTimerUI();
  updateSyncUI('idle');
  renderLogView();

  // Auto-sync on launch & when coming back online
  if (gistSync.token && navigator.onLine) {
    syncWithGist('auto', true);
  }
  window.addEventListener('online', () => {
    if (gistSync.token) syncWithGist('auto', true);
  });

  // Register PWA Service Worker with automatic update reload
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {});
    });
  }
})();
