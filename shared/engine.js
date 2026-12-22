/* PaceSpeed — Shared Core Engine (Universal: browser + service worker + Node)
 * Implementa a lógica pura dos 10 pilares do ROADMAP.md (velocidades, regras,
 * perfis, agendamentos, estatísticas, backup/exportação, undo/redo e diagnósticos).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PaceEngine = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const LIMITS = {
    STANDARD_MIN: 0.25,
    STANDARD_MAX: 4.0,
    TURBO_MIN: 0.1,
    TURBO_MAX: 16.0,
    DEFAULT_SPEED: 1.0,
    DEFAULT_STEP: 0.25,
    MAX_PRESETS: 10,
    MAX_HISTORY: 20,
    SYNC_QUOTA_WARN_BYTES: 80 * 1024,
    MANUAL_COOLDOWN_MS: 2000,
    STATUS_TIMEOUT_MS: 1800,
  };

  const DEFAULT_PRESETS = [0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0, 2.5, 3.0, 4.0];

  const BUILTIN_PROFILES = [
    {
      id: 'normal',
      name: 'Normal',
      icon: 'play',
      defaultSpeed: 1.0,
      videoSpeed: null,
      audioSpeed: null,
      stepSize: 0.25,
      silenceSkip: false,
      preservesPitch: true,
      builtin: true,
    },
    {
      id: 'study',
      name: 'Estudo',
      icon: 'book',
      defaultSpeed: 1.75,
      videoSpeed: 1.75,
      audioSpeed: 1.5,
      stepSize: 0.25,
      silenceSkip: true,
      preservesPitch: true,
      builtin: true,
    },
    {
      id: 'podcast',
      name: 'Podcast',
      icon: 'headphones',
      defaultSpeed: 1.5,
      videoSpeed: 1.25,
      audioSpeed: 1.5,
      stepSize: 0.1,
      silenceSkip: true,
      preservesPitch: true,
      builtin: true,
    },
    {
      id: 'review',
      name: 'Revisão Rápida',
      icon: 'zap',
      defaultSpeed: 2.5,
      videoSpeed: 2.5,
      audioSpeed: 2.0,
      stepSize: 0.25,
      silenceSkip: true,
      preservesPitch: true,
      builtin: true,
    },
  ];

  const LMS_PRESET_DOMAINS = [
    'hotmart.com',
    'kiwify.com.br',
    'udemy.com',
    'coursera.org',
    'alura.com.br',
    'notion.so',
    'drive.google.com',
  ];

  const ACCENT_PALETTES = {
    blue:    { primary: '#2563eb', hover: '#1d4ed8', soft: 'rgba(37, 99, 235, 0.12)' },
    indigo:  { primary: '#4f46e5', hover: '#4338ca', soft: 'rgba(79, 70, 229, 0.12)' },
    emerald: { primary: '#059669', hover: '#047857', soft: 'rgba(5, 150, 105, 0.12)' },
    purple:  { primary: '#7c3aed', hover: '#6d28d9', soft: 'rgba(124, 58, 237, 0.12)' },
    slate:   { primary: '#334155', hover: '#1e293b', soft: 'rgba(51, 65, 85, 0.12)' },
  };

  function createDefaultSettings() {
    return {
      schemaVersion: 2,
      enabled: true,
      defaultSpeed: LIMITS.DEFAULT_SPEED,
      lastCustomSpeed: 1.75,
      stepSize: LIMITS.DEFAULT_STEP,
      turboMode: false,
      smoothRamp: false,
      holdToBoostEnabled: false,
      holdToBoostKey: 'z',
      holdToBoostSpeed: 2.5,
      wheelAdjustEnabled: false,
      wheelModifier: 'alt',
      videoDefaultSpeed: null,
      audioDefaultSpeed: null,
      fullscreenSpeed: null,
      adSpeed: null,
      skipLiveStreams: true,
      preservesPitch: true,
      presets: DEFAULT_PRESETS.slice(),

      // Regras & overrides
      ruleMode: 'blocklist', // 'blocklist' | 'allowlist'
      siteOverrides: {},
      blocklist: [],
      allowlist: [],
      wildcardRules: [], // { pattern: '*.udemy.com', speed: 1.75 }
      pathRules: [],     // { pattern: 'youtube.com/shorts/*', speed: 1.0 }
      regexRules: [],    // { pattern: '...', speed: 1.5, label: '' }
      channelRules: [],  // { channel: '@...', speed: 2.0 }
      forceLockSites: [],
      durationRules: [], // { minSec: 0, maxSec: 180, speed: 1.0 }

      // Aparência & HUD
      theme: 'light',    // 'light' | 'dark' | 'system'
      accent: 'blue',    // 'blue' | 'indigo' | 'emerald' | 'purple' | 'slate'
      compactMode: false,
      badgeEnabled: true,
      hudEnabled: false,
      hudOpacity: 0.88,
      hudAutoHide: true,
      hudPosition: 'top-left',
      shortcutToastEnabled: true,
      locale: 'auto',

      // Atalhos locais
      singleKeyShortcuts: false,
      skipSeconds: 10,

      // Áudio & Inteligência
      volumeBoost: 100,        // 100 - 300
      audioNormalizer: false,
      vocalClarity: false,
      highPassFilter: false,
      autoMuteThreshold: 0,    // 0 = disabled, e.g. 3.0 or 4.0
      silenceSkip: {
        enabled: false,
        boostSpeed: 3.0,
        thresholdDb: -45,
        minDurationMs: 450,
      },

      // Perfis & Automação
      activeProfileId: 'normal',
      customProfiles: [],
      schedules: [],           // { id, name, profileId, days: [1..5], start: '08:00', end: '18:00', enabled: true }
      autoPauseHiddenTab: false,
      resumePlayback: false,
      bookmarks: [],           // { id, url, domain, title, time, note, createdAt }

      // Privacidade & Sistema
      incognitoPersist: false,
      onboardingDone: false,
      companionApiEnabled: false,
      lmsCompatEnabled: false,

      // IA Local opcional (#49 — desligada por padrão, 100% configurada localmente pelo usuário)
      localAi: {
        enabled: false,
        provider: 'ollama', // 'ollama' | 'lmstudio' | 'openai-compatible' | 'heuristic'
        endpoint: 'http://localhost:11434',
        model: 'llama3.2:1b',
        apiKey: '',
        targetWpm: 165,
        minSpeed: 1.0,
        maxSpeed: 2.5,
      },
    };
  }

  function createEmptyStats() {
    return {
      totalSavedSec: 0,
      todaySavedSec: 0,
      todayDate: todayKey(),
      silenceSavedSec: 0,
      streakDays: 0,
      lastActiveDate: '',
      byDomain: {},    // { 'youtube.com': { savedSec, samples, speedSum } }
      byMediaType: {
        video: { savedSec: 0, samples: 0, speedSum: 0 },
        audio: { savedSec: 0, samples: 0, speedSum: 0 },
      },
      dailyHistory: {}, // { 'YYYY-MM-DD': savedSec }
    };
  }

  function todayKey(date) {
    const d = date ? new Date(date) : new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function getSpeedBounds(settings) {
    const turbo = Boolean(settings && settings.turboMode);
    return {
      min: turbo ? LIMITS.TURBO_MIN : LIMITS.STANDARD_MIN,
      max: turbo ? LIMITS.TURBO_MAX : LIMITS.STANDARD_MAX,
    };
  }

  function clampSpeed(value, settings) {
    const num = Number(value);
    if (!Number.isFinite(num)) return LIMITS.DEFAULT_SPEED;
    const bounds = getSpeedBounds(settings);
    return Number(Math.min(bounds.max, Math.max(bounds.min, num)).toFixed(2));
  }

  function snapToStep(value, step, settings) {
    const safeStep = Number(step) > 0 ? Number(step) : LIMITS.DEFAULT_STEP;
    const clamped = clampSpeed(value, settings);
    const snapped = Math.round(clamped / safeStep) * safeStep;
    return clampSpeed(snapped, settings);
  }

  function formatSpeed(value) {
    const safe = Number.isFinite(Number(value)) ? Number(value) : LIMITS.DEFAULT_SPEED;
    return safe.toFixed(2) + '\u00D7';
  }

  function formatCompactSpeed(value) {
    const safe = Number(value);
    if (!Number.isFinite(safe)) return '1.0\u00D7';
    if (Number.isInteger(safe)) return safe.toFixed(1) + '\u00D7';
    return safe.toFixed(2).replace(/0$/, '') + '\u00D7';
  }

  function formatBadgeText(speed, enabled) {
    if (!enabled) return 'OFF';
    const num = Number(speed);
    if (!Number.isFinite(num)) return '1.0';
    if (num >= 10) return String(Math.round(num)) + 'x';
    const str = num.toFixed(2).replace(/\.?0+$/, '');
    return str.length > 4 ? num.toFixed(1) : str;
  }

  function formatDuration(seconds) {
    const safe = Math.max(0, Math.floor(Number(seconds) || 0));
    const hrs = Math.floor(safe / 3600);
    const mins = Math.floor((safe % 3600) / 60);
    const secs = safe % 60;
    if (hrs > 0) {
      return hrs + ':' + String(mins).padStart(2, '0') + ':' + String(secs).padStart(2, '0');
    }
    return String(mins).padStart(2, '0') + ':' + String(secs).padStart(2, '0');
  }

  function formatSavedTime(seconds) {
    const safe = Math.max(0, Math.floor(Number(seconds) || 0));
    const hrs = Math.floor(safe / 3600);
    const mins = Math.floor((safe % 3600) / 60);
    if (hrs > 0) return hrs + 'h ' + mins + 'm';
    if (mins > 0) return mins + 'm ' + (safe % 60) + 's';
    return safe + 's';
  }

  function computeRemainingEta(currentTime, duration, speed, nowMs) {
    const dur = Number(duration);
    const cur = Math.max(0, Number(currentTime) || 0);
    const spd = Math.max(0.05, Number(speed) || 1);
    if (!Number.isFinite(dur) || dur <= 0 || dur === Infinity) {
      return { isLive: true, rawRemainingSec: 0, realRemainingSec: 0, savedSec: 0, etaLabel: 'Ao vivo' };
    }
    const rawRemainingSec = Math.max(0, dur - cur);
    const realRemainingSec = rawRemainingSec / spd;
    const savedSec = rawRemainingSec - realRemainingSec;
    const base = typeof nowMs === 'number' ? nowMs : Date.now();
    const endDate = new Date(base + realRemainingSec * 1000);
    const hh = String(endDate.getHours()).padStart(2, '0');
    const mm = String(endDate.getMinutes()).padStart(2, '0');
    return {
      isLive: false,
      rawRemainingSec: rawRemainingSec,
      realRemainingSec: realRemainingSec,
      savedSec: savedSec,
      etaLabel: hh + ':' + mm,
    };
  }

  function isRestrictedUrl(url) {
    const normalized = String(url || '').trim().toLowerCase();
    return (
      normalized.startsWith('chrome://') ||
      normalized.startsWith('chrome-extension://') ||
      normalized.startsWith('edge://') ||
      normalized.startsWith('about:') ||
      normalized.startsWith('moz-extension://')
    );
  }

  function normalizeDomain(host) {
    return String(host || '').trim().toLowerCase().replace(/^www\./, '');
  }

  function extractDomain(url) {
    if (!url) return '';
    if (isRestrictedUrl(url)) {
      const match = String(url).match(/^([a-z-]+:\/\/[^/]+)/i);
      return match ? match[1].toLowerCase() : String(url);
    }
    try {
      const parsed = new URL(String(url).startsWith('http') ? url : 'https://' + url);
      return normalizeDomain(parsed.hostname);
    } catch (e) {
      return '';
    }
  }

  function validateSpeedInput(raw, settings) {
    const bounds = getSpeedBounds(settings);
    const trimmed = String(raw == null ? '' : raw).trim().replace(',', '.');
    if (!trimmed) {
      return {
        valid: false,
        error: 'Informe um valor entre ' + bounds.min.toFixed(2) + ' e ' + bounds.max.toFixed(2) + '.',
      };
    }
    const num = Number(trimmed);
    if (!Number.isFinite(num)) {
      return { valid: false, error: 'Número inválido. Use valores como 1.5 ou 2.0.' };
    }
    if (num < bounds.min || num > bounds.max) {
      return {
        valid: false,
        error: 'Velocidade fora do limite (' + bounds.min + '\u00D7\u2013' + bounds.max + '\u00D7).',
      };
    }
    return { valid: true, value: Number(num.toFixed(2)) };
  }

  function wildcardToRegex(pattern) {
    const escaped = String(pattern || '')
      .trim()
      .toLowerCase()
      .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '.*');
    return new RegExp('^' + escaped + '$', 'i');
  }

  function matchesDomainPattern(domain, pattern) {
    const d = normalizeDomain(domain);
    const p = normalizeDomain(pattern);
    if (!d || !p) return false;
    if (d === p) return true;
    if (p.includes('*')) {
      return wildcardToRegex(p).test(d);
    }
    return d.endsWith('.' + p);
  }

  function matchesUrlPattern(url, pattern) {
    const u = String(url || '').toLowerCase();
    const p = String(pattern || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '');
    if (!u || !p) return false;
    const stripped = u.replace(/^https?:\/\//, '').replace(/^www\./, '');
    if (p.includes('*')) {
      return wildcardToRegex(p).test(stripped);
    }
    return stripped.includes(p);
  }

  function isSiteBlocked(settings, domain) {
    const d = normalizeDomain(domain);
    if (!d) return false;
    const mode = settings.ruleMode === 'allowlist' ? 'allowlist' : 'blocklist';
    if (mode === 'allowlist') {
      const list = Array.isArray(settings.allowlist) ? settings.allowlist : [];
      return !list.some((p) => matchesDomainPattern(d, p));
    }
    const list = Array.isArray(settings.blocklist) ? settings.blocklist : [];
    return list.some((p) => matchesDomainPattern(d, p));
  }

  function isForceLocked(settings, domain) {
    const d = normalizeDomain(domain);
    if (!d) return false;
    if (Array.isArray(settings.forceLockSites) && settings.forceLockSites.some((p) => matchesDomainPattern(d, p))) {
      return true;
    }
    if (settings.lmsCompatEnabled && LMS_PRESET_DOMAINS.some((p) => matchesDomainPattern(d, p))) {
      return true;
    }
    return false;
  }

  function getActiveScheduledProfile(settings, nowDate) {
    const schedules = Array.isArray(settings.schedules) ? settings.schedules : [];
    if (!schedules.length) return null;
    const d = nowDate ? new Date(nowDate) : new Date();
    const day = d.getDay(); // 0=Dom .. 6=Sab
    const minutesNow = d.getHours() * 60 + d.getMinutes();

    for (const s of schedules) {
      if (!s || !s.enabled || !s.profileId) continue;
      if (Array.isArray(s.days) && s.days.length && !s.days.includes(day)) continue;
      const startParts = String(s.start || '00:00').split(':').map(Number);
      const endParts = String(s.end || '23:59').split(':').map(Number);
      const startMin = (startParts[0] || 0) * 60 + (startParts[1] || 0);
      const endMin = (endParts[0] || 0) * 60 + (endParts[1] || 0);
      const inRange = startMin <= endMin
        ? minutesNow >= startMin && minutesNow <= endMin
        : minutesNow >= startMin || minutesNow <= endMin;
      if (inRange) {
        return getAllProfiles(settings).find((p) => p.id === s.profileId) || null;
      }
    }
    return null;
  }

  function getAllProfiles(settings) {
    const custom = Array.isArray(settings && settings.customProfiles) ? settings.customProfiles : [];
    return BUILTIN_PROFILES.concat(custom);
  }

  function resolveTargetSpeed(settings, ctx) {
    const context = ctx || {};
    if (!settings || !settings.enabled) {
      return { speed: LIMITS.DEFAULT_SPEED, source: 'disabled', reason: 'Extensão pausada' };
    }
    const url = context.url || '';
    const domain = normalizeDomain(context.domain || extractDomain(url));
    if (url && isRestrictedUrl(url)) {
      return { speed: LIMITS.DEFAULT_SPEED, source: 'restricted', reason: 'Página interna' };
    }
    if (domain && isSiteBlocked(settings, domain)) {
      return {
        speed: LIMITS.DEFAULT_SPEED,
        source: 'blocked',
        reason: settings.ruleMode === 'allowlist' ? 'Fora da allowlist' : 'Na blocklist',
      };
    }
    if (context.isLive && settings.skipLiveStreams) {
      return { speed: LIMITS.DEFAULT_SPEED, source: 'live', reason: 'Transmissão ao vivo' };
    }
    if (context.isAd && Number.isFinite(Number(settings.adSpeed)) && Number(settings.adSpeed) > 0) {
      return { speed: clampSpeed(settings.adSpeed, settings), source: 'ad', reason: 'Velocidade de anúncio' };
    }
    if (context.isFullscreen && Number.isFinite(Number(settings.fullscreenSpeed)) && Number(settings.fullscreenSpeed) > 0) {
      return { speed: clampSpeed(settings.fullscreenSpeed, settings), source: 'fullscreen', reason: 'Tela cheia' };
    }

    // 1) Channel rule (ex: YouTube)
    if (context.channel && Array.isArray(settings.channelRules)) {
      const ch = String(context.channel).trim().toLowerCase();
      const foundCh = settings.channelRules.find((r) => r && r.channel && ch.includes(String(r.channel).trim().toLowerCase()));
      if (foundCh) {
        return { speed: clampSpeed(foundCh.speed, settings), source: 'channel', reason: 'Canal: ' + foundCh.channel };
      }
    }

    // 2) Regex rules
    if (url && Array.isArray(settings.regexRules)) {
      for (const r of settings.regexRules) {
        if (!r || !r.pattern) continue;
        try {
          if (new RegExp(r.pattern, 'i').test(url)) {
            return { speed: clampSpeed(r.speed, settings), source: 'regex', reason: 'Regex: ' + (r.label || r.pattern) };
          }
        } catch (e) {
          // ignore invalid regex
        }
      }
    }

    // 3) URL path rules
    if (url && Array.isArray(settings.pathRules)) {
      for (const r of settings.pathRules) {
        if (r && r.pattern && matchesUrlPattern(url, r.pattern)) {
          return { speed: clampSpeed(r.speed, settings), source: 'path', reason: 'URL: ' + r.pattern };
        }
      }
    }

    // 4) Exact site override (with raw fallback)
    if (domain && settings.siteOverrides) {
      if (Object.prototype.hasOwnProperty.call(settings.siteOverrides, domain)) {
        return { speed: clampSpeed(settings.siteOverrides[domain], settings), source: 'override', reason: 'Override: ' + domain };
      }
      if (context.rawHost && Object.prototype.hasOwnProperty.call(settings.siteOverrides, context.rawHost)) {
        return { speed: clampSpeed(settings.siteOverrides[context.rawHost], settings), source: 'override', reason: 'Override: ' + context.rawHost };
      }
    }

    // 5) Wildcard domain rules
    if (domain && Array.isArray(settings.wildcardRules)) {
      for (const r of settings.wildcardRules) {
        if (r && r.pattern && matchesDomainPattern(domain, r.pattern)) {
          return { speed: clampSpeed(r.speed, settings), source: 'wildcard', reason: 'Wildcard: ' + r.pattern };
        }
      }
    }

    // 6) Duration-adaptive rules
    const dur = Number(context.duration);
    if (Number.isFinite(dur) && dur > 0 && Array.isArray(settings.durationRules)) {
      for (const r of settings.durationRules) {
        if (!r) continue;
        const minOk = dur >= (Number(r.minSec) || 0);
        const maxOk = r.maxSec == null || r.maxSec === '' || dur <= Number(r.maxSec);
        if (minOk && maxOk) {
          return { speed: clampSpeed(r.speed, settings), source: 'duration', reason: 'Regra de duração' };
        }
      }
    }

    // 7) Scheduled profile
    const scheduled = context.ignoreSchedule ? null : getActiveScheduledProfile(settings, context.now);
    if (scheduled) {
      if (context.mediaType === 'audio' && Number.isFinite(Number(scheduled.audioSpeed))) {
        return { speed: clampSpeed(scheduled.audioSpeed, settings), source: 'schedule', reason: 'Agendamento: ' + scheduled.name };
      }
      if (context.mediaType === 'video' && Number.isFinite(Number(scheduled.videoSpeed))) {
        return { speed: clampSpeed(scheduled.videoSpeed, settings), source: 'schedule', reason: 'Agendamento: ' + scheduled.name };
      }
      return { speed: clampSpeed(scheduled.defaultSpeed, settings), source: 'schedule', reason: 'Agendamento: ' + scheduled.name };
    }

    // 8) Separate <video> / <audio> defaults
    if (context.mediaType === 'video' && settings.videoDefaultSpeed != null && Number.isFinite(Number(settings.videoDefaultSpeed))) {
      return { speed: clampSpeed(settings.videoDefaultSpeed, settings), source: 'media-video', reason: 'Padrão de vídeo' };
    }
    if (context.mediaType === 'audio' && settings.audioDefaultSpeed != null && Number.isFinite(Number(settings.audioDefaultSpeed))) {
      return { speed: clampSpeed(settings.audioDefaultSpeed, settings), source: 'media-audio', reason: 'Padrão de áudio' };
    }

    // 9) Global default
    return { speed: clampSpeed(settings.defaultSpeed, settings), source: 'default', reason: 'Velocidade padrão' };
  }

  function recordTimeSaved(stats, domain, mediaType, savedSec, speed, silenceSec, nowDate) {
    const next = Object.assign(createEmptyStats(), stats || {});
    next.byDomain = Object.assign({}, next.byDomain || {});
    next.byMediaType = {
      video: Object.assign({ savedSec: 0, samples: 0, speedSum: 0 }, next.byMediaType && next.byMediaType.video),
      audio: Object.assign({ savedSec: 0, samples: 0, speedSum: 0 }, next.byMediaType && next.byMediaType.audio),
    };
    next.dailyHistory = Object.assign({}, next.dailyHistory || {});

    const delta = Math.max(0, Number(savedSec) || 0);
    const silDelta = Math.max(0, Number(silenceSec) || 0);
    const spd = Math.max(0.1, Number(speed) || 1);
    const day = todayKey(nowDate);

    if (next.todayDate !== day) {
      // check streak
      if (next.lastActiveDate) {
        const prev = new Date(next.lastActiveDate + 'T00:00:00');
        const cur = new Date(day + 'T00:00:00');
        const diffDays = Math.round((cur - prev) / 86400000);
        next.streakDays = diffDays === 1 ? (next.streakDays || 0) + 1 : 1;
      } else {
        next.streakDays = delta > 0 || silDelta > 0 ? 1 : 0;
      }
      next.todayDate = day;
      next.todaySavedSec = 0;
    } else if (!next.lastActiveDate && (delta > 0 || silDelta > 0)) {
      next.streakDays = 1;
    }

    next.totalSavedSec = (next.totalSavedSec || 0) + delta + silDelta;
    next.todaySavedSec = (next.todaySavedSec || 0) + delta + silDelta;
    next.silenceSavedSec = (next.silenceSavedSec || 0) + silDelta;
    next.dailyHistory[day] = (next.dailyHistory[day] || 0) + delta + silDelta;
    if (delta > 0 || silDelta > 0) {
      next.lastActiveDate = day;
    }

    const d = normalizeDomain(domain);
    if (d) {
      const entry = Object.assign({ savedSec: 0, samples: 0, speedSum: 0 }, next.byDomain[d]);
      entry.savedSec += delta + silDelta;
      entry.samples += 1;
      entry.speedSum += spd;
      next.byDomain[d] = entry;
    }

    const mKey = mediaType === 'audio' ? 'audio' : 'video';
    next.byMediaType[mKey].savedSec += delta + silDelta;
    next.byMediaType[mKey].samples += 1;
    next.byMediaType[mKey].speedSum += spd;

    return next;
  }

  function getTopDomains(stats, limit) {
    const max = limit || 5;
    const byDomain = (stats && stats.byDomain) || {};
    return Object.entries(byDomain)
      .map(([domain, info]) => ({
        domain: domain,
        savedSec: Number(info.savedSec) || 0,
        avgSpeed: info.samples > 0 ? Number((info.speedSum / info.samples).toFixed(2)) : 1.0,
      }))
      .sort((a, b) => b.savedSec - a.savedSec)
      .slice(0, max);
  }

  function exportStatsReport(stats, format) {
    const top = getTopDomains(stats, 10);
    if (format === 'csv') {
      const lines = ['domain,saved_seconds,avg_speed'];
      for (const item of top) {
        lines.push(item.domain + ',' + item.savedSec.toFixed(1) + ',' + item.avgSpeed.toFixed(2));
      }
      return lines.join('\n');
    }
    const md = [
      '# PaceSpeed — Relatório de Tempo Economizado',
      '',
      '- **Total economizado:** ' + formatSavedTime(stats && stats.totalSavedSec),
      '- **Hoje:** ' + formatSavedTime(stats && stats.todaySavedSec),
      '- **Silence Skipper:** ' + formatSavedTime(stats && stats.silenceSavedSec),
      '- **Sequência ativa:** ' + ((stats && stats.streakDays) || 0) + ' dia(s)',
      '',
      '## Top Domínios',
      '',
      '| Domínio | Tempo economizado | Velocidade média |',
      '|---|---:|---:|',
    ];
    for (const item of top) {
      md.push('| ' + item.domain + ' | ' + formatSavedTime(item.savedSec) + ' | ' + formatSpeed(item.avgSpeed) + ' |');
    }
    return md.join('\n');
  }

  function cleanOrphanOverrides(settings) {
    const next = Object.assign({}, settings.siteOverrides || {});
    let removed = 0;
    for (const [domain, speed] of Object.entries(next)) {
      const d = normalizeDomain(domain);
      const validNum = Number.isFinite(Number(speed));
      if (!d || !validNum || d.includes(' ') || !d.includes('.')) {
        delete next[domain];
        removed += 1;
      } else {
        const clamped = clampSpeed(speed, settings);
        if (d !== domain) {
          delete next[domain];
          next[d] = clamped;
        } else {
          next[domain] = clamped;
        }
      }
    }
    return { siteOverrides: next, removed: removed };
  }

  function normalizePresets(presets, settings) {
    if (!Array.isArray(presets) || !presets.length) return DEFAULT_PRESETS.slice();
    const seen = new Set();
    const clean = [];
    for (const raw of presets) {
      const val = clampSpeed(raw, settings);
      if (!seen.has(val)) {
        seen.add(val);
        clean.push(val);
      }
      if (clean.length >= LIMITS.MAX_PRESETS) break;
    }
    return clean.sort((a, b) => a - b);
  }

  function encodeRulePack(settings) {
    const payload = {
      v: 1,
      defaultSpeed: settings.defaultSpeed,
      siteOverrides: settings.siteOverrides || {},
      wildcardRules: settings.wildcardRules || [],
      pathRules: settings.pathRules || [],
      channelRules: settings.channelRules || [],
      blocklist: settings.blocklist || [],
      presets: settings.presets || DEFAULT_PRESETS,
    };
    const json = JSON.stringify(payload);
    if (typeof btoa === 'function') {
      return 'PS1:' + btoa(unescape(encodeURIComponent(json)));
    }
    return 'PS1:' + Buffer.from(json, 'utf8').toString('base64');
  }

  function decodeRulePack(code) {
    const raw = String(code || '').trim();
    if (!raw.startsWith('PS1:')) {
      return { valid: false, error: 'Código de pacote inválido (deve começar com PS1:).' };
    }
    try {
      const b64 = raw.slice(4);
      const json = typeof atob === 'function'
        ? decodeURIComponent(escape(atob(b64)))
        : Buffer.from(b64, 'base64').toString('utf8');
      const data = JSON.parse(json);
      if (!data || typeof data !== 'object') {
        return { valid: false, error: 'Pacote corrompido.' };
      }
      return { valid: true, data: data };
    } catch (e) {
      return { valid: false, error: 'Não foi possível decodificar o pacote.' };
    }
  }

  function estimateStorageBytes(obj) {
    try {
      return new TextEncoder().encode(JSON.stringify(obj || {})).length;
    } catch (e) {
      return JSON.stringify(obj || {}).length;
    }
  }

  function mergeSettings(raw) {
    const base = createDefaultSettings();
    if (!raw || typeof raw !== 'object') return base;
    const merged = Object.assign({}, base, raw);
    merged.silenceSkip = Object.assign({}, base.silenceSkip, raw.silenceSkip || {});
    merged.localAi = Object.assign({}, base.localAi, raw.localAi || {});
    merged.localAi.targetWpm = Math.min(400, Math.max(80, Number(merged.localAi.targetWpm) || 165));
    merged.localAi.minSpeed = clampSpeed(merged.localAi.minSpeed, merged);
    merged.localAi.maxSpeed = Math.max(merged.localAi.minSpeed, clampSpeed(merged.localAi.maxSpeed, merged));
    merged.presets = normalizePresets(merged.presets, merged);
    merged.defaultSpeed = clampSpeed(merged.defaultSpeed, merged);
    merged.lastCustomSpeed = clampSpeed(merged.lastCustomSpeed, merged);
    merged.stepSize = Number(merged.stepSize) > 0 ? Number(merged.stepSize) : LIMITS.DEFAULT_STEP;
    merged.volumeBoost = Math.min(300, Math.max(100, Number(merged.volumeBoost) || 100));
    merged.hudOpacity = Math.min(1, Math.max(0.25, Number(merged.hudOpacity) || 0.88));
    return merged;
  }

  function isLocalEndpoint(url) {
    const raw = String(url || '').trim();
    if (!raw) return false;
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
      const host = parsed.hostname.toLowerCase();
      return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]' || host.endsWith('.local');
    } catch (e) {
      return false;
    }
  }

  function computeAdaptiveWpmSpeed(measuredWpm, localAi, settings) {
    const wpm = Number(measuredWpm);
    const cfg = localAi || {};
    const target = Math.min(400, Math.max(80, Number(cfg.targetWpm) || 165));
    const minSpd = clampSpeed(cfg.minSpeed != null ? cfg.minSpeed : 1.0, settings);
    const maxSpd = Math.max(minSpd, clampSpeed(cfg.maxSpeed != null ? cfg.maxSpeed : 2.5, settings));
    if (!Number.isFinite(wpm) || wpm < 30) {
      return clampSpeed((settings && settings.defaultSpeed) || 1.0, settings);
    }
    const raw = target / wpm;
    const clamped = Math.min(maxSpd, Math.max(minSpd, raw));
    return Number((Math.round(clamped / 0.05) * 0.05).toFixed(2));
  }

  function parseDurationRulesText(text, settings) {
    const lines = String(text || '').split('\n').map((s) => s.trim()).filter(Boolean);
    const rules = [];
    for (const line of lines) {
      const m = line.match(/^(\d+)\s*-\s*(\d*)\s*=\s*([0-9.,]+)$/);
      if (!m) continue;
      const minSec = Number(m[1]);
      const maxSec = m[2] === '' ? null : Number(m[2]);
      const speed = Number(m[3].replace(',', '.'));
      if (!Number.isFinite(minSec) || !Number.isFinite(speed)) continue;
      rules.push({ minSec: minSec, maxSec: maxSec, speed: clampSpeed(speed, settings) });
    }
    return rules;
  }

  function formatDurationRulesText(rules) {
    return (Array.isArray(rules) ? rules : []).map((r) => {
      return (Number(r.minSec) || 0) + '-' + (r.maxSec == null ? '' : Number(r.maxSec)) + '=' + Number(r.speed);
    }).join('\n');
  }

  function pushHistory(history, snapshot) {
    const list = Array.isArray(history) ? history.slice() : [];
    list.push({
      at: Date.now(),
      defaultSpeed: snapshot.defaultSpeed,
      enabled: snapshot.enabled,
      siteOverrides: Object.assign({}, snapshot.siteOverrides || {}),
    });
    if (list.length > LIMITS.MAX_HISTORY) {
      return list.slice(list.length - LIMITS.MAX_HISTORY);
    }
    return list;
  }

  return {
    LIMITS,
    DEFAULT_PRESETS,
    BUILTIN_PROFILES,
    LMS_PRESET_DOMAINS,
    ACCENT_PALETTES,
    createDefaultSettings,
    createEmptyStats,
    todayKey,
    getSpeedBounds,
    clampSpeed,
    snapToStep,
    formatSpeed,
    formatCompactSpeed,
    formatBadgeText,
    formatDuration,
    formatSavedTime,
    computeRemainingEta,
    isRestrictedUrl,
    normalizeDomain,
    extractDomain,
    validateSpeedInput,
    matchesDomainPattern,
    matchesUrlPattern,
    isSiteBlocked,
    isForceLocked,
    getAllProfiles,
    getActiveScheduledProfile,
    resolveTargetSpeed,
    recordTimeSaved,
    getTopDomains,
    exportStatsReport,
    cleanOrphanOverrides,
    normalizePresets,
    encodeRulePack,
    decodeRulePack,
    estimateStorageBytes,
    mergeSettings,
    isLocalEndpoint,
    computeAdaptiveWpmSpeed,
    parseDurationRulesText,
    formatDurationRulesText,
    pushHistory,
  };
});
