// PaceSpeed — content/content.js (Full End-to-End Engine)
'use strict';

const Engine = typeof globalThis !== 'undefined' && globalThis.PaceEngine ? globalThis.PaceEngine : null;
if (!Engine) {
  // Fallback defensivo caso engine.js não esteja presente
  console.warn('[PaceSpeed] PaceEngine não encontrado.');
}

const STORAGE_KEY = 'paceSettings';
const RESUME_KEY = 'paceResumeMap';
const MANUAL_COOLDOWN_MS = 2000;

let settings = Engine ? Engine.createDefaultSettings() : { enabled: true, defaultSpeed: 1.0, siteOverrides: {} };
let tabTempSpeed = null;       // Reset/override temporário apenas nesta aba (#9)
let holdActive = false;        // Hold-to-Boost (#6)
let holdPrevSpeed = 1.0;
let lastKnownChannel = '';
let abLoop = { a: null, b: null }; // Loop A–B (#58)
let silenceActive = false;
let silenceSavedAcc = 0;
let savedTimeAcc = 0;
let lastStatsTick = Date.now();
let lastStatsFlush = Date.now();
let lastCaptionText = '';
let wpmSamples = [];
let lastWpmAdjustAt = 0;

const manualChangeTime = new WeakMap();
const boundMedia = new WeakSet();
const audioPipelines = new WeakMap();
const resumePausedByUs = new Set();

let hudEl = null;
let hudSpeedEl = null;
let hudSilenceEl = null;
let toastEl = null;
let toastTimer = null;
let observerRaf = null;
let resumeSaveTimer = null;

/* ---------- Context helpers ---------- */
function getDomain() {
  return Engine ? Engine.normalizeDomain(location.hostname) : location.hostname.replace(/^www\./, '');
}

function getAllMediaElements(root) {
  const results = [];
  const start = root || document;
  const walker = (node) => {
    if (!node || !node.querySelectorAll) return;
    try {
      node.querySelectorAll('video, audio').forEach((m) => results.push(m));
      // Suporte a Shadow DOM aberto (#71)
      node.querySelectorAll('*').forEach((el) => {
        if (el.shadowRoot) walker(el.shadowRoot);
      });
    } catch (e) {
      // ignora nós inacessíveis
    }
  };
  walker(start);
  return results;
}

function getPrimaryMedia() {
  const list = getAllMediaElements(document);
  if (!list.length) return null;
  // Prioriza mídia em reprodução e visível na viewport (#74)
  const playing = list.filter((m) => !m.paused && !m.ended);
  const candidates = playing.length ? playing : list;
  const sorted = candidates.slice().sort((a, b) => {
    const ra = a.getBoundingClientRect();
    const rb = b.getBoundingClientRect();
    return rb.width * rb.height - ra.width * ra.height;
  });
  return sorted[0] || list[0];
}

function detectYouTubeChannel() {
  if (!location.hostname.includes('youtube.com')) return '';
  const el =
    document.querySelector('ytd-video-owner-renderer ytd-channel-name a') ||
    document.querySelector('#channel-name a');
  return el && el.textContent ? el.textContent.trim() : '';
}

function detectIsAd() {
  if (location.hostname.includes('youtube.com')) {
    const player = document.querySelector('.html5-video-player');
    if (player && player.classList.contains('ad-showing')) return true;
  }
  return false;
}

function resolveSpeedFor(media) {
  if (!Engine) return { speed: settings.defaultSpeed || 1.0, source: 'default' };
  if (holdActive) return { speed: Engine.clampSpeed(settings.holdToBoostSpeed || 2.5, settings), source: 'hold' };
  if (tabTempSpeed !== null) return { speed: Engine.clampSpeed(tabTempSpeed, settings), source: 'tab' };

  const mediaType = media && media.tagName ? media.tagName.toLowerCase() : 'video';
  const isLive = Boolean(media && (media.duration === Infinity));
  const isFullscreen = Boolean(document.fullscreenElement);
  const channel = detectYouTubeChannel() || lastKnownChannel;
  if (channel) lastKnownChannel = channel;

  const res = Engine.resolveTargetSpeed(settings, {
    url: location.href,
    domain: getDomain(),
    rawHost: location.hostname,
    mediaType: mediaType,
    duration: media ? media.duration : NaN,
    isLive: isLive,
    isAd: detectIsAd(),
    isFullscreen: isFullscreen,
    channel: channel,
  });

  if (silenceActive && settings.silenceSkip && settings.silenceSkip.enabled && res.source !== 'disabled' && res.source !== 'blocked' && res.source !== 'restricted') {
    return { speed: Engine.clampSpeed(settings.silenceSkip.boostSpeed || 3.0, settings), source: 'silence' };
  }
  return res;
}

/* ---------- Smooth Ramp (#5) ---------- */
function setPlaybackRateSmooth(media, targetSpeed) {
  if (!media) return;
  const current = Number(media.playbackRate) || 1.0;
  if (Math.abs(current - targetSpeed) < 0.005) return;

  if (!settings.smoothRamp) {
    media.playbackRate = targetSpeed;
    return;
  }

  const durationMs = 260;
  const startTime = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - startTime) / durationMs);
    const eased = 1 - Math.pow(1 - t, 3);
    media.playbackRate = Number((current + (targetSpeed - current) * eased).toFixed(3));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* ---------- Audio Intelligence (Web Audio API) (#41–#50) ---------- */
function applyAudioProperties(media, targetSpeed) {
  if (!media) return;
  // preservesPitch (#41)
  const preserve = settings.preservesPitch !== false;
  if ('preservesPitch' in media) media.preservesPitch = preserve;
  if ('webkitPreservesPitch' in media) media.webkitPreservesPitch = preserve;
  if ('mozPreservesPitch' in media) media.mozPreservesPitch = preserve;

  // Auto-mute em Turbo extremo (#44)
  if (Number(settings.autoMuteThreshold) > 0 && targetSpeed >= Number(settings.autoMuteThreshold)) {
    if (!media.muted) {
      media.dataset.psAutoMuted = '1';
      media.muted = true;
    }
  } else if (media.dataset && media.dataset.psAutoMuted === '1') {
    media.muted = false;
    delete media.dataset.psAutoMuted;
  }

  // Só cria AudioContext se algum filtro avançado estiver ligado
  const needsAudioGraph =
    (Number(settings.volumeBoost) > 100) ||
    Boolean(settings.audioNormalizer) ||
    Boolean(settings.vocalClarity) ||
    Boolean(settings.highPassFilter) ||
    Boolean(settings.silenceSkip && settings.silenceSkip.enabled);

  if (!needsAudioGraph) return;
  if (audioPipelines.has(media)) {
    updateAudioGraphParams(audioPipelines.get(media));
    return;
  }

  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const src = ctx.createMediaElementSource(media);

    const highPass = ctx.createBiquadFilter();
    highPass.type = 'highpass';
    highPass.frequency.value = 120;

    const vocalEq = ctx.createBiquadFilter();
    vocalEq.type = 'peaking';
    vocalEq.frequency.value = 2400;
    vocalEq.Q.value = 1.0;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -24;
    compressor.knee.value = 20;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.15;

    const gain = ctx.createGain();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;

    src.connect(highPass);
    highPass.connect(vocalEq);
    vocalEq.connect(compressor);
    compressor.connect(gain);
    gain.connect(analyser);
    analyser.connect(ctx.destination);

    const pipeline = { ctx, highPass, vocalEq, compressor, gain, analyser, silenceStart: null };
    audioPipelines.set(media, pipeline);
    updateAudioGraphParams(pipeline);
  } catch (e) {
    // Players cross-origin sem CORS não permitem MediaElementSource; segue silenciosamente
  }
}

function updateAudioGraphParams(p) {
  if (!p) return;
  try {
    p.highPass.frequency.value = settings.highPassFilter ? 140 : 10;
    p.vocalEq.gain.value = settings.vocalClarity ? 5.5 : 0;
    p.compressor.ratio.value = settings.audioNormalizer ? 8 : 1;
    p.gain.gain.value = Math.min(3.0, Math.max(1.0, (Number(settings.volumeBoost) || 100) / 100));
  } catch (e) {
    // ignora
  }
}

/* ---------- Core apply ---------- */
function applySpeedTo(media, force) {
  if (!media) return;
  const res = resolveSpeedFor(media);
  const lastManual = manualChangeTime.get(media) || 0;
  const locked = Engine && Engine.isForceLocked(settings, getDomain());

  if (force || locked || Date.now() - lastManual > MANUAL_COOLDOWN_MS) {
    if (Math.abs(media.playbackRate - res.speed) > 0.005) {
      setPlaybackRateSmooth(media, res.speed);
    }
  }
  applyAudioProperties(media, res.speed);
  updateHud(res.speed);

  if (boundMedia.has(media)) return;
  boundMedia.add(media);

  media.addEventListener('loadedmetadata', () => {
    applySpeedTo(media, false);
    maybeRestoreResumePosition(media);
  });

  media.addEventListener('ratechange', () => {
    const expected = resolveSpeedFor(media).speed;
    if (Math.abs(media.playbackRate - expected) > 0.01) {
      if (Engine && Engine.isForceLocked(settings, getDomain())) {
        media.playbackRate = expected;
      } else {
        manualChangeTime.set(media, Date.now());
      }
    }
  });

  media.addEventListener('timeupdate', () => {
    // Loop A–B (#58)
    if (abLoop.a !== null && abLoop.b !== null && abLoop.b > abLoop.a) {
      if (media.currentTime >= abLoop.b) {
        media.currentTime = abLoop.a;
      }
    }
  });

  media.addEventListener('play', () => {
    const p = audioPipelines.get(media);
    if (p && p.ctx && p.ctx.state === 'suspended') {
      p.ctx.resume().catch(() => {});
    }
  });
}

function applyToAllMedia(force) {
  getAllMediaElements(document).forEach((m) => applySpeedTo(m, force));
}

/* ---------- Resume playback memory (#56) ---------- */
function resumeKeyForPage() {
  return location.origin + location.pathname;
}

function maybeRestoreResumePosition(media) {
  if (!settings.resumePlayback || !media || media.duration < 120) return;
  chrome.storage.local.get([RESUME_KEY], (res) => {
    if (chrome.runtime.lastError) return;
    const map = (res && res[RESUME_KEY]) || {};
    const saved = map[resumeKeyForPage()];
    if (saved && saved > 5 && saved < media.duration - 10) {
      media.currentTime = saved;
    }
  });
}

function saveResumePosition() {
  if (!settings.resumePlayback) return;
  const media = getPrimaryMedia();
  if (!media || media.paused || !Number.isFinite(media.duration) || media.duration < 120) return;
  chrome.storage.local.get([RESUME_KEY], (res) => {
    if (chrome.runtime.lastError) return;
    const map = Object.assign({}, (res && res[RESUME_KEY]) || {});
    map[resumeKeyForPage()] = Math.floor(media.currentTime);
    // mantém no máximo 100 URLs
    const keys = Object.keys(map);
    if (keys.length > 100) delete map[keys[0]];
    chrome.storage.local.set({ [RESUME_KEY]: map });
  });
}

/* ---------- Auto-pause on hidden tab (#55) ---------- */
document.addEventListener('visibilitychange', () => {
  if (!settings.autoPauseHiddenTab) return;
  const list = getAllMediaElements(document);
  if (document.hidden) {
    list.forEach((m) => {
      if (!m.paused) {
        resumePausedByUs.add(m);
        m.pause();
      }
    });
  } else {
    resumePausedByUs.forEach((m) => {
      m.play().catch(() => {});
    });
    resumePausedByUs.clear();
  }
});

/* ---------- Toast (#28) ---------- */
function showToast(text) {
  if (!settings.shortcutToastEnabled) return;
  if (!toastEl) {
    toastEl = document.createElement('div');
    toastEl.className = 'ps-shortcut-toast';
    (document.body || document.documentElement).appendChild(toastEl);
  }
  toastEl.textContent = text;
  toastEl.classList.add('ps-toast-visible');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    if (toastEl) toastEl.classList.remove('ps-toast-visible');
  }, 850);
}

/* ---------- Floating Liquid Glass HUD (#26, #27) ---------- */
function ensureHud() {
  const isTopFrame = window === window.top;
  if (!isTopFrame) return;
  if (!settings.hudEnabled || !getPrimaryMedia()) {
    if (hudEl) { hudEl.remove(); hudEl = null; hudSpeedEl = null; hudSilenceEl = null; }
    return;
  }
  if (hudEl) {
    hudEl.style.opacity = String(settings.hudOpacity || 0.88);
    hudEl.classList.toggle('ps-hud-dark', settings.theme === 'dark');
    hudEl.classList.toggle('ps-hud-autohide', Boolean(settings.hudAutoHide));
    return;
  }

  hudEl = document.createElement('div');
  hudEl.className = 'ps-hud-root';
  if (settings.theme === 'dark') hudEl.classList.add('ps-hud-dark');
  if (settings.hudAutoHide) hudEl.classList.add('ps-hud-autohide');
  hudEl.style.opacity = String(settings.hudOpacity || 0.88);

  const pos = settings.hudPosition || 'top-left';
  hudEl.style.top = pos.includes('bottom') ? 'auto' : '16px';
  hudEl.style.bottom = pos.includes('bottom') ? '16px' : 'auto';
  hudEl.style.left = pos.includes('right') ? 'auto' : '16px';
  hudEl.style.right = pos.includes('right') ? '16px' : 'auto';

  hudEl.innerHTML =
    '<button type="button" class="ps-hud-btn" data-ps="down" title="Diminuir">−</button>' +
    '<span class="ps-hud-speed">1.00×</span>' +
    '<button type="button" class="ps-hud-btn" data-ps="up" title="Aumentar">+</button>' +
    '<button type="button" class="ps-hud-btn" data-ps="reset" title="Resetar 1.0×">↺</button>' +
    '<button type="button" class="ps-hud-btn" data-ps="pip" title="Picture-in-Picture">⧉</button>' +
    '<span class="ps-hud-badge" hidden>SS</span>';

  hudSpeedEl = hudEl.querySelector('.ps-hud-speed');
  hudSilenceEl = hudEl.querySelector('.ps-hud-badge');

  hudEl.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-ps]');
    if (!btn) return;
    const act = btn.getAttribute('data-ps');
    if (act === 'up' || act === 'down' || act === 'reset') {
      adjustSpeed(act);
    } else if (act === 'pip') {
      togglePiP();
    }
  });

  // Drag + snap nos cantos (#27)
  let dragging = false, startX = 0, startY = 0, origL = 0, origT = 0;
  hudEl.addEventListener('mousedown', (e) => {
    if (e.target.closest('button')) return;
    dragging = true;
    const rect = hudEl.getBoundingClientRect();
    startX = e.clientX;
    startY = e.clientY;
    origL = rect.left;
    origT = rect.top;
    hudEl.style.right = 'auto';
    hudEl.style.bottom = 'auto';
  });
  window.addEventListener('mousemove', (e) => {
    if (!dragging || !hudEl) return;
    hudEl.style.left = Math.max(8, origL + (e.clientX - startX)) + 'px';
    hudEl.style.top = Math.max(8, origT + (e.clientY - startY)) + 'px';
  });
  window.addEventListener('mouseup', () => {
    if (!dragging || !hudEl) return;
    dragging = false;
    const rect = hudEl.getBoundingClientRect();
    const isRight = rect.left + rect.width / 2 > window.innerWidth / 2;
    const isBottom = rect.top + rect.height / 2 > window.innerHeight / 2;
    hudEl.style.left = isRight ? 'auto' : '16px';
    hudEl.style.right = isRight ? '16px' : 'auto';
    hudEl.style.top = isBottom ? 'auto' : '16px';
    hudEl.style.bottom = isBottom ? '16px' : 'auto';
  });

  (document.body || document.documentElement).appendChild(hudEl);
}

function updateHud(speed) {
  ensureHud();
  if (!hudSpeedEl || !Engine) return;
  hudSpeedEl.textContent = Engine.formatSpeed(speed);
  if (hudSilenceEl) {
    hudSilenceEl.hidden = !silenceActive;
  }
}

/* ---------- Speed Adjust Actions ---------- */
function persistNewSpeed(nextSpeed) {
  const safe = Engine ? Engine.clampSpeed(nextSpeed, settings) : nextSpeed;
  const next = Object.assign({}, settings, { defaultSpeed: safe });
  if (Math.abs(safe - 1.0) > 0.01) next.lastCustomSpeed = safe;
  settings = next;
  applyToAllMedia(true);
  showToast(Engine ? Engine.formatSpeed(safe) : safe.toFixed(2) + '×');
  chrome.storage.sync.set({
    [STORAGE_KEY]: next,
    defaultSpeed: safe,
    enabled: next.enabled,
    siteOverrides: next.siteOverrides,
  });
}

function adjustSpeed(delta) {
  const media = getPrimaryMedia();
  const cur = media ? media.playbackRate : settings.defaultSpeed;
  const step = Number(settings.stepSize) || 0.25;
  let next = cur;
  if (delta === 'up') next = Engine ? Engine.snapToStep(cur + step, step, settings) : Math.min(4, cur + step);
  else if (delta === 'down') next = Engine ? Engine.snapToStep(cur - step, step, settings) : Math.max(0.25, cur - step);
  else if (delta === 'reset') next = 1.0;

  tabTempSpeed = null;
  persistNewSpeed(next);
}

function toggleAB() {
  const media = getPrimaryMedia();
  const cur = media ? Number(media.playbackRate) : Number(settings.defaultSpeed);
  const fav = Number(settings.lastCustomSpeed) || 1.75;
  const next = Math.abs(cur - 1.0) < 0.05 ? fav : 1.0;
  persistNewSpeed(next);
}

function togglePiP() {
  const media = getPrimaryMedia();
  if (!media || media.tagName.toLowerCase() !== 'video') return { ok: false };
  if (document.pictureInPictureElement) {
    document.exitPictureInPicture().catch(() => {});
    return { ok: true, active: false };
  }
  if (media.requestPictureInPicture) {
    media.requestPictureInPicture().catch(() => {});
    return { ok: true, active: true };
  }
  return { ok: false };
}

/* ---------- Keyboard shortcuts: Single-key & Hold-to-Boost (#6, #34, #35, #37) ---------- */
function isEditableTarget(el) {
  if (!el) return false;
  const tag = (el.tagName || '').toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(el.isContentEditable);
}

document.addEventListener('keydown', (e) => {
  if (isEditableTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
  const key = (e.key || '').toLowerCase();

  // Hold-to-Boost (#6)
  if (settings.holdToBoostEnabled && key === String(settings.holdToBoostKey || 'z').toLowerCase() && !holdActive) {
    const media = getPrimaryMedia();
    if (media && !media.paused) {
      holdActive = true;
      holdPrevSpeed = media.playbackRate;
      applyToAllMedia(true);
      showToast('Boost ' + (Engine ? Engine.formatSpeed(settings.holdToBoostSpeed) : settings.holdToBoostSpeed + '×'));
    }
    return;
  }

  if (!settings.singleKeyShortcuts) return;
  if (key === 'd') adjustSpeed('up');
  else if (key === 's') adjustSpeed('down');
  else if (key === 'r') adjustSpeed('reset');
  else if (key === 'v') {
    settings.hudEnabled = !settings.hudEnabled;
    ensureHud();
  } else if (key === '[') {
    const m = getPrimaryMedia();
    if (m) m.currentTime = Math.max(0, m.currentTime - (Number(settings.skipSeconds) || 10));
  } else if (key === ']') {
    const m = getPrimaryMedia();
    if (m && Number.isFinite(m.duration)) m.currentTime = Math.min(m.duration, m.currentTime + (Number(settings.skipSeconds) || 10));
  }
});

document.addEventListener('keyup', (e) => {
  if (!holdActive) return;
  if ((e.key || '').toLowerCase() === String(settings.holdToBoostKey || 'z').toLowerCase()) {
    holdActive = false;
    applyToAllMedia(true);
    showToast(Engine ? Engine.formatSpeed(holdPrevSpeed) : holdPrevSpeed.toFixed(2) + '×');
  }
});

/* ---------- Mouse wheel adjust (#7) ---------- */
document.addEventListener('wheel', (e) => {
  if (!settings.wheelAdjustEnabled) return;
  const mod = settings.wheelModifier || 'alt';
  const modPressed = (mod === 'alt' && e.altKey) || (mod === 'shift' && e.shiftKey) || (mod === 'ctrl' && e.ctrlKey);
  if (!modPressed) return;
  if (!e.target || (!e.target.closest('video') && !e.target.closest('.ps-hud-root'))) return;
  e.preventDefault();
  adjustSpeed(e.deltaY < 0 ? 'up' : 'down');
}, { passive: false });

/* ---------- Companion API via postMessage (#99) ---------- */
window.addEventListener('message', (event) => {
  if (!settings.companionApiEnabled) return;
  if (event.source !== window || !event.data || event.data.source !== 'pacespeed-page') return;
  if (event.data.type === 'setSpeed' && Number.isFinite(Number(event.data.speed))) {
    tabTempSpeed = Engine ? Engine.clampSpeed(event.data.speed, settings) : Number(event.data.speed);
    applyToAllMedia(true);
  } else if (event.data.type === 'getStatus') {
    const media = getPrimaryMedia();
    window.postMessage({
      source: 'pacespeed-extension',
      type: 'status',
      speed: media ? media.playbackRate : settings.defaultSpeed,
      enabled: settings.enabled,
    }, location.origin);
  }
});

/* ---------- Periodic tick: Silence Skipper & Time-Saved Stats (#46, #63) ---------- */
setInterval(() => {
  const now = Date.now();
  const dtSec = Math.min(2, (now - lastStatsTick) / 1000);
  lastStatsTick = now;

  const media = getPrimaryMedia();
  if (!media || media.paused || media.ended || !settings.enabled) return;

  // Silence Skipper RMS check
  const pipe = audioPipelines.get(media);
  if (pipe && settings.silenceSkip && settings.silenceSkip.enabled) {
    try {
      const buf = new Float32Array(pipe.analyser.fftSize);
      pipe.analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
      const rms = Math.sqrt(sum / buf.length);
      const db = rms > 0 ? 20 * Math.log10(rms) : -100;
      const threshold = Number(settings.silenceSkip.thresholdDb) || -45;
      if (db < threshold) {
        if (!pipe.silenceStart) pipe.silenceStart = now;
        if (now - pipe.silenceStart >= (Number(settings.silenceSkip.minDurationMs) || 450)) {
          if (!silenceActive) {
            silenceActive = true;
            applySpeedTo(media, true);
          }
          silenceSavedAcc += dtSec * Math.max(0, (media.playbackRate || 1) - 1);
        }
      } else {
        pipe.silenceStart = null;
        if (silenceActive) {
          silenceActive = false;
          applySpeedTo(media, true);
        }
      }
    } catch (e) {
      // ignora
    }
  } else if (silenceActive) {
    silenceActive = false;
    applySpeedTo(media, true);
  }

  // Acumula tempo economizado
  const spd = Number(media.playbackRate) || 1;
  if (spd > 1.01) {
    savedTimeAcc += dtSec * (spd - 1);
  }

  // IA Local opcional (#49): mede WPM de legendas ao vivo e adapta velocidade dentro dos limites
  if (Engine && settings.localAi && settings.localAi.enabled) {
    let caption = '';
    const ytSeg = document.querySelectorAll('.ytp-caption-segment');
    if (ytSeg && ytSeg.length) {
      caption = Array.from(ytSeg).map((el) => el.textContent || '').join(' ').trim();
    } else if (media.textTracks && media.textTracks.length) {
      for (let i = 0; i < media.textTracks.length; i++) {
        const track = media.textTracks[i];
        if (track && track.activeCues && track.activeCues.length) {
          caption = Array.from(track.activeCues).map((c) => c.text || '').join(' ').trim();
          break;
        }
      }
    }
    if (caption && caption !== lastCaptionText) {
      const words = caption.split(/\s+/).filter(Boolean).length;
      lastCaptionText = caption;
      wpmSamples.push({ t: now, words: words });
      // janela móvel de 15s
      wpmSamples = wpmSamples.filter((x) => now - x.t <= 15000);
      if (wpmSamples.length >= 2 && now - lastWpmAdjustAt >= 4000) {
        const totalWords = wpmSamples.reduce((a, b) => a + b.words, 0);
        const spanMin = Math.max(0.08, (now - wpmSamples[0].t) / 60000);
        const measuredWpm = totalWords / spanMin;
        const adaptive = Engine.computeAdaptiveWpmSpeed(measuredWpm, settings.localAi, settings);
        if (Math.abs(media.playbackRate - adaptive) >= 0.1) {
          tabTempSpeed = adaptive;
          applySpeedTo(media, true);
          lastWpmAdjustAt = now;
        }
      }
    }
  }
  if (now - lastStatsFlush >= 5000 && (savedTimeAcc > 0.2 || silenceSavedAcc > 0.2)) {
    lastStatsFlush = now;
    const toSend = savedTimeAcc;
    const silSend = silenceSavedAcc;
    savedTimeAcc = 0;
    silenceSavedAcc = 0;
    chrome.runtime.sendMessage({
      action: 'pace-record-stats',
      domain: getDomain(),
      mediaType: media.tagName.toLowerCase(),
      savedSec: toSend,
      silenceSec: silSend,
      speed: spd,
    }, () => { void chrome.runtime.lastError; });
  }
}, 250);

/* ---------- Observer debounced via rAF (#76) ---------- */
function init() {
  applyToAllMedia(false);
  const root = document.body || document.documentElement;
  const observer = new MutationObserver(() => {
    if (observerRaf) return;
    observerRaf = requestAnimationFrame(() => {
      observerRaf = null;
      applyToAllMedia(false);
    });
  });
  observer.observe(root, { childList: true, subtree: true });

  document.addEventListener('fullscreenchange', () => applyToAllMedia(true));

  if (resumeSaveTimer) clearInterval(resumeSaveTimer);
  resumeSaveTimer = setInterval(saveResumePosition, 5000);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}

/* ---------- Storage sync & messages ---------- */
function loadSettingsFromStorage() {
  chrome.storage.sync.get([STORAGE_KEY, 'defaultSpeed', 'enabled', 'siteOverrides'], (res) => {
    if (chrome.runtime.lastError) return;
    const base = res && res[STORAGE_KEY] ? res[STORAGE_KEY] : {};
    const merged = Object.assign({}, base);
    if (res && res.defaultSpeed !== undefined && base.defaultSpeed === undefined) merged.defaultSpeed = res.defaultSpeed;
    if (res && res.enabled !== undefined && base.enabled === undefined) merged.enabled = res.enabled;
    if (res && res.siteOverrides !== undefined && base.siteOverrides === undefined) merged.siteOverrides = res.siteOverrides;
    settings = Engine ? Engine.mergeSettings(merged) : Object.assign(settings, merged);
    applyToAllMedia(true);
  });
}

loadSettingsFromStorage();

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'sync' && area !== 'local') return;
  if (changes[STORAGE_KEY] || changes.defaultSpeed || changes.enabled || changes.siteOverrides) {
    loadSettingsFromStorage();
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.action) return false;

  if (message.action === 'pace-speed-adjust') {
    adjustSpeed(message.delta);
    sendResponse({ ok: true });
    return false;
  }
  if (message.action === 'pace-speed-set') {
    tabTempSpeed = null;
    persistNewSpeed(message.speed);
    sendResponse({ ok: true });
    return false;
  }
  if (message.action === 'pace-speed-tab-reset') {
    tabTempSpeed = 1.0;
    applyToAllMedia(true);
    showToast('Aba: 1.00×');
    sendResponse({ ok: true });
    return false;
  }
  if (message.action === 'pace-speed-toggle-ab') {
    toggleAB();
    sendResponse({ ok: true });
    return false;
  }
  if (message.action === 'pace-toggle-pip') {
    sendResponse(togglePiP());
    return false;
  }
  if (message.action === 'pace-loop-set') {
    const media = getPrimaryMedia();
    if (!media) { sendResponse({ ok: false }); return false; }
    if (message.point === 'a') abLoop.a = media.currentTime;
    else if (message.point === 'b') abLoop.b = media.currentTime;
    else if (message.point === 'clear') abLoop = { a: null, b: null };
    sendResponse({ ok: true, loop: abLoop });
    return false;
  }
  if (message.action === 'pace-get-diagnostics') {
    const mediaList = getAllMediaElements(document);
    const primary = getPrimaryMedia();
    const resolved = resolveSpeedFor(primary);
    sendResponse({
      ok: true,
      url: location.href,
      domain: getDomain(),
      mediaCount: mediaList.length,
      primaryType: primary ? primary.tagName.toLowerCase() : null,
      playbackRate: primary ? primary.playbackRate : null,
      currentTime: primary ? primary.currentTime : 0,
      duration: primary ? primary.duration : 0,
      isLive: primary ? primary.duration === Infinity : false,
      channel: detectYouTubeChannel() || lastKnownChannel,
      resolved: resolved,
      loop: abLoop,
      silenceActive: silenceActive,
    });
    return false;
  }
  return false;
});
