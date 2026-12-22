// PaceSpeed — options/options.js
'use strict';

const Engine = globalThis.PaceEngine;
const STORAGE_KEY = 'paceSettings';
const STATS_KEY = 'paceStats';

let settings = Engine.createDefaultSettings();
let stats = Engine.createEmptyStats();

function $(id) { return document.getElementById(id); }

function showToast(msg) {
  const el = $('opt-toast');
  el.textContent = msg;
  setTimeout(() => { if (el.textContent === msg) el.textContent = ''; }, 2200);
}

function applyTheme() {
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark = settings.theme === 'dark' || (settings.theme === 'system' && prefersDark);
  document.documentElement.classList.toggle('dark', isDark);
  const pal = Engine.ACCENT_PALETTES[settings.accent] || Engine.ACCENT_PALETTES.blue;
  document.documentElement.style.setProperty('--ps-accent', pal.primary);
  document.documentElement.style.setProperty('--ps-accent-hover', pal.hover);
  document.documentElement.style.setProperty('--ps-accent-soft', pal.soft);
}

function saveSettings(msg) {
  settings = Engine.mergeSettings(settings);
  chrome.storage.sync.set({
    [STORAGE_KEY]: settings,
    defaultSpeed: settings.defaultSpeed,
    enabled: settings.enabled,
    siteOverrides: settings.siteOverrides,
  }, () => {
    if (chrome.runtime.lastError) chrome.storage.local.set({ [STORAGE_KEY]: settings });
    applyTheme();
    renderAll();
    showToast(msg || 'Salvo!');
  });
}

function parseLines(text) {
  return String(text || '').split('\n').map((s) => s.trim()).filter(Boolean);
}

function parsePairLines(text, keyName) {
  return parseLines(text).map((line) => {
    const idx = line.lastIndexOf('=');
    if (idx < 0) return null;
    const left = line.slice(0, idx).trim();
    const right = Number(line.slice(idx + 1).trim().replace(',', '.'));
    if (!left || !Number.isFinite(right)) return null;
    return { [keyName]: left, speed: Engine.clampSpeed(right, settings) };
  }).filter(Boolean);
}

function renderOverrides() {
  const q = ($('opt-override-search').value || '').toLowerCase();
  const list = $('opt-overrides-list');
  list.innerHTML = '';
  const entries = Object.entries(settings.siteOverrides || {}).filter(([d]) => !q || d.toLowerCase().includes(q));
  if (!entries.length) {
    list.innerHTML = '<p class="muted-note">Nenhum override configurado.</p>';
    return;
  }
  entries.forEach(([domain, speed]) => {
    const row = document.createElement('div');
    row.className = 'list-item';
    const label = document.createElement('code');
    label.textContent = domain + ' → ' + Engine.formatSpeed(speed);
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'btn-ghost';
    del.textContent = 'Remover';
    del.addEventListener('click', () => {
      delete settings.siteOverrides[domain];
      saveSettings('Override removido');
    });
    row.appendChild(label);
    row.appendChild(del);
    list.appendChild(row);
  });
}

function renderProfilesAndAutomation() {
  const profiles = Engine.getAllProfiles(settings);
  const pList = $('opt-profiles-list');
  const pSel = $('opt-sched-profile');
  pList.innerHTML = '';
  pSel.innerHTML = '';

  profiles.forEach((p) => {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = p.name;
    pSel.appendChild(opt);

    const row = document.createElement('div');
    row.className = 'list-item';
    row.innerHTML = '<span><strong>' + p.name + '</strong> · <code>' + Engine.formatCompactSpeed(p.defaultSpeed) + '</code></span>';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = settings.activeProfileId === p.id ? 'btn-primary' : 'btn-ghost';
    btn.textContent = settings.activeProfileId === p.id ? 'Ativo' : 'Aplicar';
    btn.addEventListener('click', () => {
      settings.activeProfileId = p.id;
      settings.defaultSpeed = p.defaultSpeed;
      settings.silenceSkip.enabled = Boolean(p.silenceSkip);
      saveSettings('Perfil ' + p.name + ' aplicado');
    });
    row.appendChild(btn);
    pList.appendChild(row);
  });

  const sList = $('opt-schedules-list');
  sList.innerHTML = '';
  (settings.schedules || []).forEach((s) => {
    const prof = profiles.find((p) => p.id === s.profileId);
    const row = document.createElement('div');
    row.className = 'list-item';
    row.innerHTML = '<span>' + (prof ? prof.name : s.profileId) + ' · <code>' + s.start + '–' + s.end + '</code></span>';
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'btn-ghost';
    rm.textContent = 'Remover';
    rm.addEventListener('click', () => {
      settings.schedules = settings.schedules.filter((x) => x.id !== s.id);
      saveSettings('Agendamento removido');
    });
    row.appendChild(rm);
    sList.appendChild(row);
  });

  const bList = $('opt-bookmarks-list');
  bList.innerHTML = '';
  const bms = settings.bookmarks || [];
  if (!bms.length) {
    bList.innerHTML = '<p class="muted-note">Nenhum marcador salvo ainda.</p>';
  } else {
    bms.forEach((bm) => {
      const row = document.createElement('div');
      row.className = 'list-item';
      row.innerHTML = '<span>' + (bm.title || bm.domain) + ' · <code>' + Engine.formatDuration(bm.time) + '</code></span>';
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'btn-ghost';
      rm.textContent = 'Remover';
      rm.addEventListener('click', () => {
        settings.bookmarks = settings.bookmarks.filter((x) => x.id !== bm.id);
        saveSettings('Marcador removido');
      });
      row.appendChild(rm);
      bList.appendChild(row);
    });
  }
}

function renderStats() {
  $('kpi-total').textContent = Engine.formatSavedTime(stats.totalSavedSec);
  $('kpi-today').textContent = Engine.formatSavedTime(stats.todaySavedSec);
  $('kpi-silence').textContent = Engine.formatSavedTime(stats.silenceSavedSec);
  $('kpi-streak').textContent = (stats.streakDays || 0) + ' dias';

  const chart = $('stats-chart');
  chart.innerHTML = '';
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    const key = Engine.todayKey(d);
    days.push({ label: key.slice(5), val: (stats.dailyHistory && stats.dailyHistory[key]) || 0 });
  }
  const maxVal = Math.max(10, ...days.map((d) => d.val));
  days.forEach((d) => {
    const wrap = document.createElement('div');
    wrap.className = 'chart-bar-wrap';
    const bar = document.createElement('div');
    bar.className = 'chart-bar';
    bar.style.height = Math.round((d.val / maxVal) * 110) + 'px';
    bar.title = Engine.formatSavedTime(d.val);
    const lbl = document.createElement('span');
    lbl.textContent = d.label;
    wrap.appendChild(bar);
    wrap.appendChild(lbl);
    chart.appendChild(wrap);
  });

  const topEl = $('stats-top-domains');
  topEl.innerHTML = '';
  const top = Engine.getTopDomains(stats, 5);
  if (!top.length) {
    topEl.innerHTML = '<p class="muted-note">Reproduza vídeos acelerados para gerar estatísticas locais.</p>';
  } else {
    top.forEach((t) => {
      const row = document.createElement('div');
      row.className = 'list-item';
      row.innerHTML = '<code>' + t.domain + '</code><span>' + Engine.formatSavedTime(t.savedSec) + ' · ' + Engine.formatSpeed(t.avgSpeed) + '</span>';
      topEl.appendChild(row);
    });
  }
}

function renderAll() {
  applyTheme();
  $('opt-default-speed').value = settings.defaultSpeed;
  $('opt-step').value = String(settings.stepSize);
  $('opt-turbo').checked = Boolean(settings.turboMode);
  $('opt-smooth-ramp').checked = Boolean(settings.smoothRamp);
  $('opt-hold-boost').checked = Boolean(settings.holdToBoostEnabled);
  $('opt-hold-key').value = settings.holdToBoostKey || 'z';
  $('opt-hold-speed').value = settings.holdToBoostSpeed || 2.5;
  $('opt-wheel').checked = Boolean(settings.wheelAdjustEnabled);
  $('opt-video-speed').value = settings.videoDefaultSpeed ?? '';
  $('opt-audio-speed').value = settings.audioDefaultSpeed ?? '';
  $('opt-presets').value = (settings.presets || Engine.DEFAULT_PRESETS).join(', ');
  $('opt-theme').value = settings.theme;
  $('opt-accent').value = settings.accent;
  $('opt-compact').checked = Boolean(settings.compactMode);
  $('opt-badge').checked = Boolean(settings.badgeEnabled);
  $('opt-toast-enabled').checked = Boolean(settings.shortcutToastEnabled);
  $('opt-hud').checked = Boolean(settings.hudEnabled);
  $('opt-hud-autohide').checked = Boolean(settings.hudAutoHide);
  $('opt-hud-opacity').value = settings.hudOpacity;
  $('opt-hud-pos').value = settings.hudPosition;
  $('opt-locale').value = settings.locale || 'auto';

  $('opt-pitch').checked = settings.preservesPitch !== false;
  $('opt-vol-boost').value = settings.volumeBoost;
  $('opt-vol-label').textContent = settings.volumeBoost + '%';
  $('opt-normalizer').checked = Boolean(settings.audioNormalizer);
  $('opt-vocal').checked = Boolean(settings.vocalClarity);
  $('opt-highpass').checked = Boolean(settings.highPassFilter);
  $('opt-automute').value = settings.autoMuteThreshold || 0;
  $('opt-ss-enabled').checked = Boolean(settings.silenceSkip.enabled);
  $('opt-ss-speed').value = settings.silenceSkip.boostSpeed;
  $('opt-ss-db').value = settings.silenceSkip.thresholdDb;
  $('opt-ss-ms').value = settings.silenceSkip.minDurationMs;

  const ai = settings.localAi || {};
  $('opt-ai-enabled').checked = Boolean(ai.enabled);
  $('opt-ai-provider').value = ai.provider || 'ollama';
  $('opt-ai-endpoint').value = ai.endpoint || 'http://localhost:11434';
  $('opt-ai-model').value = ai.model || 'llama3.2:1b';
  $('opt-ai-apikey').value = ai.apiKey || '';
  $('opt-ai-wpm').value = ai.targetWpm || 165;
  $('opt-ai-min').value = ai.minSpeed != null ? ai.minSpeed : 1.0;
  $('opt-ai-max').value = ai.maxSpeed != null ? ai.maxSpeed : 2.5;

  $('opt-rule-mode').value = settings.ruleMode;
  $('opt-blocklist').value = (settings.blocklist || []).join('\n');
  $('opt-allowlist').value = (settings.allowlist || []).join('\n');
  $('opt-forcelock').value = (settings.forceLockSites || []).join('\n');
  $('opt-lms').checked = Boolean(settings.lmsCompatEnabled);
  $('opt-skip-live').checked = Boolean(settings.skipLiveStreams);
  $('opt-fs-speed').value = settings.fullscreenSpeed ?? '';
  $('opt-ad-speed').value = settings.adSpeed ?? '';
  $('opt-wildcards').value = (settings.wildcardRules || []).map((r) => r.pattern + '=' + r.speed).join('\n');
  $('opt-paths').value = (settings.pathRules || []).map((r) => r.pattern + '=' + r.speed).join('\n');
  $('opt-regex').value = (settings.regexRules || []).map((r) => r.pattern + '=' + r.speed).join('\n');
  $('opt-channels').value = (settings.channelRules || []).map((r) => r.channel + '=' + r.speed).join('\n');
  $('opt-duration-rules').value = Engine.formatDurationRulesText(settings.durationRules);

  $('opt-autopause').checked = Boolean(settings.autoPauseHiddenTab);
  $('opt-resume').checked = Boolean(settings.resumePlayback);
  $('opt-single-key').checked = Boolean(settings.singleKeyShortcuts);
  $('opt-skip-sec').value = settings.skipSeconds || 10;
  $('opt-incognito').checked = Boolean(settings.incognitoPersist);
  $('opt-companion').checked = Boolean(settings.companionApiEnabled);

  const bytes = Engine.estimateStorageBytes(settings);
  $('opt-quota-info').textContent = 'Armazenamento usado: ' + (bytes / 1024).toFixed(2) + ' KB / 100 KB (sync quota).';

  renderOverrides();
  renderProfilesAndAutomation();
  renderStats();
}

function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

/* ---------- Tabs ---------- */
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    $('tab-' + btn.dataset.tab).classList.add('active');
  });
});

/* ---------- Handlers ---------- */
$('btn-save-general').addEventListener('click', () => {
  settings.turboMode = $('opt-turbo').checked;
  settings.defaultSpeed = Engine.clampSpeed($('opt-default-speed').value, settings);
  settings.stepSize = Number($('opt-step').value) || 0.25;
  settings.smoothRamp = $('opt-smooth-ramp').checked;
  settings.holdToBoostEnabled = $('opt-hold-boost').checked;
  settings.holdToBoostKey = ($('opt-hold-key').value || 'z').toLowerCase();
  settings.holdToBoostSpeed = Engine.clampSpeed($('opt-hold-speed').value, settings);
  settings.wheelAdjustEnabled = $('opt-wheel').checked;
  settings.videoDefaultSpeed = $('opt-video-speed').value ? Engine.clampSpeed($('opt-video-speed').value, settings) : null;
  settings.audioDefaultSpeed = $('opt-audio-speed').value ? Engine.clampSpeed($('opt-audio-speed').value, settings) : null;
  settings.presets = Engine.normalizePresets($('opt-presets').value.split(',').map((s) => Number(s.trim())).filter(Number.isFinite), settings);
  settings.theme = $('opt-theme').value;
  settings.accent = $('opt-accent').value;
  settings.compactMode = $('opt-compact').checked;
  settings.badgeEnabled = $('opt-badge').checked;
  settings.shortcutToastEnabled = $('opt-toast-enabled').checked;
  settings.hudEnabled = $('opt-hud').checked;
  settings.hudAutoHide = $('opt-hud-autohide').checked;
  settings.hudOpacity = Number($('opt-hud-opacity').value);
  settings.hudPosition = $('opt-hud-pos').value;
  settings.locale = $('opt-locale').value;
  saveSettings('Geral salvo!');
});

$('opt-vol-boost').addEventListener('input', () => { $('opt-vol-label').textContent = $('opt-vol-boost').value + '%'; });
$('btn-save-audio').addEventListener('click', () => {
  settings.preservesPitch = $('opt-pitch').checked;
  settings.volumeBoost = Number($('opt-vol-boost').value);
  settings.audioNormalizer = $('opt-normalizer').checked;
  settings.vocalClarity = $('opt-vocal').checked;
  settings.highPassFilter = $('opt-highpass').checked;
  settings.autoMuteThreshold = Number($('opt-automute').value) || 0;
  settings.silenceSkip = {
    enabled: $('opt-ss-enabled').checked,
    boostSpeed: Number($('opt-ss-speed').value) || 3.0,
    thresholdDb: Number($('opt-ss-db').value) || -45,
    minDurationMs: Number($('opt-ss-ms').value) || 450,
  };
  settings.localAi = {
    enabled: $('opt-ai-enabled').checked,
    provider: $('opt-ai-provider').value,
    endpoint: ($('opt-ai-endpoint').value || 'http://localhost:11434').trim(),
    model: ($('opt-ai-model').value || 'llama3.2:1b').trim(),
    apiKey: ($('opt-ai-apikey').value || '').trim(),
    targetWpm: Number($('opt-ai-wpm').value) || 165,
    minSpeed: Engine.clampSpeed($('opt-ai-min').value, settings),
    maxSpeed: Engine.clampSpeed($('opt-ai-max').value, settings),
  };
  saveSettings('Áudio & IA local salvos!');
});

$('btn-test-local-ai').addEventListener('click', async () => {
  const status = $('opt-ai-status');
  const provider = $('opt-ai-provider').value;
  if (provider === 'heuristic') {
    status.textContent = 'Heurística local ativa (sem servidor necessário).';
    return;
  }
  const ep = ($('opt-ai-endpoint').value || '').trim().replace(/\/+$/, '');
  if (!Engine.isLocalEndpoint(ep)) {
    status.textContent = 'Bloqueado: configure apenas endpoint local (localhost / 127.0.0.1 / .local).';
    return;
  }
  status.textContent = 'Testando ' + ep + '...';
  try {
    const checkUrl = provider === 'ollama' ? ep + '/api/tags' : ep + '/v1/models';
    const headers = {};
    const key = ($('opt-ai-apikey').value || '').trim();
    if (key) headers.Authorization = 'Bearer ' + key;
    const resp = await fetch(checkUrl, { method: 'GET', headers: headers });
    status.textContent = resp.ok ? 'Conexão local OK (' + resp.status + ')!' : 'Servidor respondeu HTTP ' + resp.status + '.';
  } catch (err) {
    status.textContent = 'Não foi possível conectar ao servidor local (' + ep + ').';
  }
});

$('opt-override-search').addEventListener('input', renderOverrides);
$('btn-add-override').addEventListener('click', () => {
  const d = Engine.normalizeDomain($('opt-new-ov-domain').value);
  const v = Engine.validateSpeedInput($('opt-new-ov-speed').value, settings);
  if (!d || !v.valid) { showToast(v.error || 'Domínio inválido'); return; }
  settings.siteOverrides[d] = v.value;
  $('opt-new-ov-domain').value = '';
  $('opt-new-ov-speed').value = '';
  saveSettings('Override adicionado');
});
$('btn-clear-all-overrides').addEventListener('click', () => {
  settings.siteOverrides = {};
  saveSettings('Overrides limpos');
});

$('btn-save-rules').addEventListener('click', () => {
  settings.ruleMode = $('opt-rule-mode').value;
  settings.blocklist = parseLines($('opt-blocklist').value);
  settings.allowlist = parseLines($('opt-allowlist').value);
  settings.forceLockSites = parseLines($('opt-forcelock').value);
  settings.lmsCompatEnabled = $('opt-lms').checked;
  settings.skipLiveStreams = $('opt-skip-live').checked;
  settings.fullscreenSpeed = $('opt-fs-speed').value ? Engine.clampSpeed($('opt-fs-speed').value, settings) : null;
  settings.adSpeed = $('opt-ad-speed').value ? Engine.clampSpeed($('opt-ad-speed').value, settings) : null;
  settings.wildcardRules = parsePairLines($('opt-wildcards').value, 'pattern');
  settings.pathRules = parsePairLines($('opt-paths').value, 'pattern');
  settings.regexRules = parsePairLines($('opt-regex').value, 'pattern');
  settings.channelRules = parsePairLines($('opt-channels').value, 'channel');
  settings.durationRules = Engine.parseDurationRulesText($('opt-duration-rules').value, settings);
  saveSettings('Regras salvas!');
});

$('btn-add-profile').addEventListener('click', () => {
  const name = ($('opt-prof-name').value || '').trim();
  const spd = Engine.clampSpeed($('opt-prof-speed').value, settings);
  if (!name) return;
  settings.customProfiles = (settings.customProfiles || []).concat([{ id: 'custom-' + Date.now(), name: name, defaultSpeed: spd, stepSize: settings.stepSize, silenceSkip: false, preservesPitch: true }]);
  $('opt-prof-name').value = '';
  saveSettings('Perfil criado');
});

$('btn-add-schedule').addEventListener('click', () => {
  settings.schedules = (settings.schedules || []).concat([{
    id: 'sch-' + Date.now(),
    profileId: $('opt-sched-profile').value,
    start: $('opt-sched-start').value,
    end: $('opt-sched-end').value,
    days: [1, 2, 3, 4, 5],
    enabled: true,
  }]);
  saveSettings('Agendamento criado');
});

$('btn-save-automation').addEventListener('click', () => {
  settings.autoPauseHiddenTab = $('opt-autopause').checked;
  settings.resumePlayback = $('opt-resume').checked;
  saveSettings('Automação salva!');
});

$('btn-export-md').addEventListener('click', () => downloadFile('pacespeed-relatorio.md', Engine.exportStatsReport(stats, 'md'), 'text/markdown'));
$('btn-export-csv').addEventListener('click', () => downloadFile('pacespeed-relatorio.csv', Engine.exportStatsReport(stats, 'csv'), 'text/csv'));
$('btn-reset-stats').addEventListener('click', () => {
  stats = Engine.createEmptyStats();
  chrome.storage.local.set({ [STATS_KEY]: stats }, () => { renderStats(); showToast('Estatísticas zeradas'); });
});

$('btn-save-shortcuts').addEventListener('click', () => {
  settings.singleKeyShortcuts = $('opt-single-key').checked;
  settings.skipSeconds = Number($('opt-skip-sec').value) || 10;
  saveSettings('Atalhos salvos!');
});
$('btn-undo').addEventListener('click', () => {
  chrome.runtime.sendMessage({ action: 'pace-undo' }, (r) => {
    showToast(r && r.ok ? 'Desfeito!' : 'Nada para desfazer');
    loadAll();
  });
});
$('btn-redo').addEventListener('click', () => {
  chrome.runtime.sendMessage({ action: 'pace-redo' }, (r) => {
    showToast(r && r.ok ? 'Refeito!' : 'Nada para refazer');
    loadAll();
  });
});
$('btn-copy-shortcuts-url').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText('chrome://extensions/shortcuts');
    showToast('URL copiada!');
  } catch (e) {
    showToast('chrome://extensions/shortcuts');
  }
});
$('btn-clean-orphans').addEventListener('click', () => {
  const res = Engine.cleanOrphanOverrides(settings);
  settings.siteOverrides = res.siteOverrides;
  saveSettings(res.removed + ' órfão(s) removido(s)');
});

$('btn-export-json').addEventListener('click', () => downloadFile('pacespeed-backup.json', JSON.stringify(settings, null, 2), 'application/json'));
$('btn-import-json-trigger').addEventListener('click', () => $('opt-import-file').click());
$('opt-import-file').addEventListener('change', (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  file.text().then((txt) => {
    try {
      settings = Engine.mergeSettings(JSON.parse(txt));
      saveSettings('Backup importado!');
    } catch (err) {
      showToast('JSON inválido');
    }
  });
});
$('btn-gen-pack').addEventListener('click', () => { $('opt-rulepack').value = Engine.encodeRulePack(settings); showToast('Código gerado!'); });
$('btn-apply-pack').addEventListener('click', () => {
  const res = Engine.decodeRulePack($('opt-rulepack').value);
  if (!res.valid) { showToast(res.error); return; }
  settings = Engine.mergeSettings(Object.assign({}, settings, res.data));
  saveSettings('Pacote aplicado!');
});
$('opt-incognito').addEventListener('change', () => { settings.incognitoPersist = $('opt-incognito').checked; saveSettings('Salvo!'); });
$('opt-companion').addEventListener('change', () => { settings.companionApiEnabled = $('opt-companion').checked; saveSettings('Salvo!'); });
$('btn-show-onboarding').addEventListener('click', () => { $('onboarding-modal').hidden = false; });
$('btn-close-onboarding').addEventListener('click', () => {
  $('onboarding-modal').hidden = true;
  settings.onboardingDone = true;
  saveSettings('Bem-vindo!');
});
$('btn-factory-reset').addEventListener('click', () => {
  if (!confirm('Restaurar todas as configurações do PaceSpeed para o padrão de fábrica?')) return;
  settings = Engine.createDefaultSettings();
  saveSettings('Padrões restaurados');
});

function loadAll() {
  chrome.storage.sync.get([STORAGE_KEY], (res) => {
    settings = Engine.mergeSettings(res && res[STORAGE_KEY]);
    chrome.storage.local.get([STATS_KEY], (sRes) => {
      stats = Object.assign(Engine.createEmptyStats(), sRes && sRes[STATS_KEY]);
      renderAll();
      if (location.hash === '#onboarding' || !settings.onboardingDone) {
        if (location.hash === '#onboarding') $('onboarding-modal').hidden = false;
      }
    });
  });
}

document.addEventListener('DOMContentLoaded', loadAll);
