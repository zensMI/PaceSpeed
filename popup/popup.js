// PaceSpeed — popup.js (Liquid Glass & Clean + Full Roadmap Engine)
'use strict';

const Engine = globalThis.PaceEngine;
const STORAGE_KEY = 'paceSettings';

const toggleBtn = document.getElementById('enabled');
const toggleLabel = document.getElementById('toggle-label');
const speedInput = document.getElementById('speed');
const speedValue = document.getElementById('speed-value');
const rangeTicks = document.getElementById('range-ticks');
const effectiveSpeedEl = document.getElementById('effective-speed');
const etaChipEl = document.getElementById('eta-chip');
const quickPresetsEl = document.getElementById('quick-presets');
const currentDomainEl = document.getElementById('current-domain');
const domainChipEl = document.getElementById('domain-chip');
const domainIconEl = document.getElementById('domain-icon');
const overrideInputsEl = document.getElementById('override-inputs');
const overrideRestrictedMsgEl = document.getElementById('override-restricted-msg');
const siteSpeedInput = document.getElementById('site-speed');
const setSiteOverrideBtn = document.getElementById('set-site-override');
const clearSiteOverrideBtn = document.getElementById('clear-site-override');
const statusEl = document.getElementById('status');
const overrideHintEl = document.getElementById('override-hint');
const hintDomainEl = document.getElementById('hint-domain');
const hintValueEl = document.getElementById('hint-value');
const resetBtn = document.getElementById('reset-shortcut');
const speedControl = document.querySelector('.speed-control');
const siteOverride = document.getElementById('site-override');

const btnTheme = document.getElementById('btn-theme');
const btnPalette = document.getElementById('btn-palette');
const btnOptions = document.getElementById('btn-options');
const btnAB = document.getElementById('btn-ab');
const btnPiP = document.getElementById('btn-pip');
const btnTabReset = document.getElementById('btn-tab-reset');
const btnBookmark = document.getElementById('btn-bookmark');

const paletteBackdrop = document.getElementById('palette-backdrop');
const paletteInput = document.getElementById('palette-input');
const paletteList = document.getElementById('palette-list');

const ICON_GLOBE =
  '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>';
const ICON_LOCK =
  '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>';
const ICON_SUCCESS =
  '<svg class="status-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>';
const ICON_ALERT =
  '<svg class="status-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></svg>';

let settings = Engine.createDefaultSettings();
let currentTab = null;
let currentDomain = '';
let isRestricted = false;
let statusTimer = null;

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function applyThemeAndAccent() {
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark = settings.theme === 'dark' || (settings.theme === 'system' && prefersDark);
  document.documentElement.classList.toggle('dark', isDark);
  document.body.classList.toggle('compact', Boolean(settings.compactMode));

  const pal = Engine.ACCENT_PALETTES[settings.accent] || Engine.ACCENT_PALETTES.blue;
  document.documentElement.style.setProperty('--ps-accent', pal.primary);
  document.documentElement.style.setProperty('--ps-accent-hover', pal.hover);
  document.documentElement.style.setProperty('--ps-accent-soft', pal.soft);
}

function getCurrentOverride() {
  if (isRestricted || !currentDomain || !settings.siteOverrides) return undefined;
  return Object.prototype.hasOwnProperty.call(settings.siteOverrides, currentDomain)
    ? settings.siteOverrides[currentDomain]
    : undefined;
}

function updateSliderFill() {
  const min = parseFloat(speedInput.min);
  const max = parseFloat(speedInput.max);
  const val = parseFloat(speedInput.value);
  const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
  speedInput.style.background =
    'linear-gradient(to right, var(--ps-accent) 0%, var(--ps-accent) ' + pct + '%, var(--ps-track-unfilled) ' + pct + '%, var(--ps-track-unfilled) 100%)';
}

function renderPresets() {
  const presets = settings.presets || Engine.DEFAULT_PRESETS;
  const currentOverride = getCurrentOverride();
  quickPresetsEl.innerHTML = '';
  for (const p of presets) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.speed = String(p);
    btn.textContent = Engine.formatCompactSpeed(p);
    const active = settings.enabled && currentOverride === undefined && Math.abs(settings.defaultSpeed - p) < 0.001;
    btn.classList.toggle('liquid-active', active);
    btn.setAttribute('aria-pressed', String(active));
    btn.disabled = !settings.enabled;
    btn.addEventListener('click', () => {
      speedInput.value = p;
      saveSpeedAndEnabled('Salvo!', p);
    });
    quickPresetsEl.appendChild(btn);
  }
}

function renderTicks() {
  const bounds = Engine.getSpeedBounds(settings);
  const mid = settings.turboMode ? 2.0 : 2.0;
  speedInput.min = String(bounds.min);
  speedInput.max = String(bounds.max);
  speedInput.step = String(settings.stepSize || 0.25);
  siteSpeedInput.min = String(bounds.min);
  siteSpeedInput.max = String(bounds.max);

  rangeTicks.innerHTML = '';
  [bounds.min, mid, bounds.max].forEach((val) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = Engine.formatCompactSpeed(val);
    b.addEventListener('click', () => {
      if (!settings.enabled) return;
      saveSpeedAndEnabled('Salvo!', val);
    });
    rangeTicks.appendChild(b);
  });
}

function refreshUI() {
  applyThemeAndAccent();
  renderTicks();

  toggleBtn.setAttribute('aria-checked', String(settings.enabled));
  toggleLabel.textContent = settings.enabled ? 'Extensão ativa' : 'Extensão pausada';

  speedInput.value = String(settings.defaultSpeed);
  speedValue.textContent = Engine.formatSpeed(settings.defaultSpeed);
  updateSliderFill();

  const resolved = Engine.resolveTargetSpeed(settings, {
    url: currentTab ? currentTab.url : '',
    domain: currentDomain,
  });
  effectiveSpeedEl.textContent = Engine.formatSpeed(resolved.speed);
  effectiveSpeedEl.classList.toggle('opacity-reduced', !settings.enabled);
  effectiveSpeedEl.title = resolved.reason;

  renderPresets();

  const disabled = !settings.enabled;
  speedControl.classList.toggle('opacity-reduced', disabled);
  quickPresetsEl.classList.toggle('opacity-reduced', disabled);
  siteOverride.classList.toggle('opacity-reduced', disabled);
  speedInput.disabled = disabled;
  siteSpeedInput.disabled = disabled || isRestricted;
  setSiteOverrideBtn.disabled = disabled || isRestricted;
  clearSiteOverrideBtn.disabled = disabled || isRestricted;

  domainIconEl.innerHTML = isRestricted ? ICON_LOCK : ICON_GLOBE;
  currentDomainEl.textContent = currentDomain || 'Aba atual';
  domainChipEl.title = currentDomain || 'Aba atual';

  if (isRestricted) {
    overrideInputsEl.hidden = true;
    overrideRestrictedMsgEl.hidden = false;
    overrideRestrictedMsgEl.textContent = 'Indisponível em páginas internas do navegador (' + currentDomain + ').';
  } else {
    overrideInputsEl.hidden = false;
    overrideRestrictedMsgEl.hidden = true;
  }

  const ov = getCurrentOverride();
  if (!isRestricted && currentDomain && ov !== undefined) {
    hintDomainEl.textContent = currentDomain;
    hintValueEl.textContent = Engine.formatSpeed(ov);
    overrideHintEl.hidden = false;
  } else {
    overrideHintEl.hidden = true;
  }
}

function showStatus(msg, type = 'success') {
  if (statusTimer) clearTimeout(statusTimer);
  statusEl.className = 'status';
  statusEl.innerHTML = '';
  if (!msg) return;
  statusEl.classList.add(type);
  statusEl.innerHTML = '<span class="status-badge">' + (type === 'success' ? ICON_SUCCESS : ICON_ALERT) + '<span>' + escapeHtml(msg) + '</span></span>';
  statusTimer = setTimeout(() => {
    statusEl.innerHTML = '';
    statusEl.className = 'status';
  }, Engine.LIMITS.STATUS_TIMEOUT_MS);
}

function saveSettings(next, message) {
  settings = Engine.mergeSettings(next);
  chrome.storage.sync.set({
    [STORAGE_KEY]: settings,
    defaultSpeed: settings.defaultSpeed,
    enabled: settings.enabled,
    siteOverrides: settings.siteOverrides,
  }, () => {
    if (chrome.runtime.lastError) {
      chrome.storage.local.set({ [STORAGE_KEY]: settings });
    }
    refreshUI();
    if (message) showStatus(message, 'success');
  });
}

function saveSpeedAndEnabled(msg, explicitSpeed) {
  const rawSpeed = explicitSpeed !== undefined ? explicitSpeed : parseFloat(speedInput.value);
  const safeSpeed = Engine.clampSpeed(rawSpeed, settings);
  const nextOverrides = Object.assign({}, settings.siteOverrides);
  if (!isRestricted && currentDomain && Object.prototype.hasOwnProperty.call(nextOverrides, currentDomain)) {
    delete nextOverrides[currentDomain];
    siteSpeedInput.value = '';
  }
  const next = Object.assign({}, settings, {
    defaultSpeed: safeSpeed,
    enabled: toggleBtn.getAttribute('aria-checked') === 'true',
    siteOverrides: nextOverrides,
  });
  if (Math.abs(safeSpeed - 1.0) > 0.01) next.lastCustomSpeed = safeSpeed;
  saveSettings(next, msg || 'Salvo!');
}

function saveSiteOverride() {
  if (isRestricted) { showStatus('Páginas internas não aceitam override.', 'error'); return; }
  if (!currentDomain) return;
  const validation = Engine.validateSpeedInput(siteSpeedInput.value, settings);
  if (!validation.valid || validation.value === undefined) {
    showStatus(validation.error || 'Valor inválido.', 'error');
    return;
  }
  const nextOverrides = Object.assign({}, settings.siteOverrides);
  nextOverrides[currentDomain] = validation.value;
  siteSpeedInput.value = String(validation.value);
  saveSettings(Object.assign({}, settings, { siteOverrides: nextOverrides }), 'Override salvo!');
}

function clearCurrentOverride() {
  if (getCurrentOverride() === undefined) {
    siteSpeedInput.value = '';
    showStatus('Nenhum override ativo para este site.', 'warning');
    return;
  }
  const nextOverrides = Object.assign({}, settings.siteOverrides);
  delete nextOverrides[currentDomain];
  siteSpeedInput.value = '';
  saveSettings(Object.assign({}, settings, { siteOverrides: nextOverrides }), 'Override removido.');
}

function fetchTabDiagnostics() {
  if (!currentTab || !currentTab.id || isRestricted) return;
  chrome.tabs.sendMessage(currentTab.id, { action: 'pace-get-diagnostics' }, (res) => {
    if (chrome.runtime.lastError || !res || !res.ok || !res.duration) {
      etaChipEl.hidden = true;
      return;
    }
    const eta = Engine.computeRemainingEta(res.currentTime, res.duration, res.playbackRate || settings.defaultSpeed);
    if (eta.isLive) {
      etaChipEl.textContent = 'LIVE';
      etaChipEl.hidden = false;
    } else if (eta.realRemainingSec > 0) {
      etaChipEl.textContent = Engine.formatDuration(eta.realRemainingSec) + ' → ' + eta.etaLabel;
      etaChipEl.hidden = false;
    }
  });
}

function loadAll() {
  chrome.storage.sync.get([STORAGE_KEY, 'defaultSpeed', 'enabled', 'siteOverrides'], (res) => {
    const base = res && res[STORAGE_KEY] ? res[STORAGE_KEY] : {};
    const merged = Object.assign({}, base);
    if (res && res.defaultSpeed !== undefined && base.defaultSpeed === undefined) merged.defaultSpeed = res.defaultSpeed;
    if (res && res.enabled !== undefined && base.enabled === undefined) merged.enabled = res.enabled;
    if (res && res.siteOverrides !== undefined && base.siteOverrides === undefined) merged.siteOverrides = res.siteOverrides;
    settings = Engine.mergeSettings(merged);
    refreshUI();

    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (chrome.runtime.lastError || !tabs || !tabs.length) return;
      currentTab = tabs[0];
      isRestricted = Engine.isRestrictedUrl(currentTab.url);
      currentDomain = Engine.extractDomain(currentTab.url);
      const ov = getCurrentOverride();
      siteSpeedInput.value = ov !== undefined ? String(ov) : '';
      refreshUI();
      fetchTabDiagnostics();
    });
  });
}

/* ---------- Command Palette (#38) ---------- */
function getPaletteActions() {
  const actions = [];
  for (const p of Engine.getAllProfiles(settings)) {
    actions.push({
      label: 'Perfil: ' + p.name,
      hint: Engine.formatCompactSpeed(p.defaultSpeed),
      run: () => saveSettings(Object.assign({}, settings, {
        activeProfileId: p.id,
        defaultSpeed: p.defaultSpeed,
        stepSize: p.stepSize || settings.stepSize,
        preservesPitch: p.preservesPitch !== false,
        silenceSkip: Object.assign({}, settings.silenceSkip, { enabled: Boolean(p.silenceSkip) }),
      }), 'Perfil ' + p.name),
    });
  }
  actions.push(
    { label: 'Alternar tema Claro / Escuro', hint: 'UI', run: () => saveSettings(Object.assign({}, settings, { theme: settings.theme === 'dark' ? 'light' : 'dark' })) },
    { label: 'Alternar modo compacto', hint: 'UI', run: () => saveSettings(Object.assign({}, settings, { compactMode: !settings.compactMode })) },
    { label: 'Desfazer última mudança', hint: 'Undo', run: () => chrome.runtime.sendMessage({ action: 'pace-undo' }, (r) => showStatus(r && r.ok ? 'Desfeito!' : 'Nada para desfazer.', r && r.ok ? 'success' : 'warning')) },
    { label: 'Refazer última mudança', hint: 'Redo', run: () => chrome.runtime.sendMessage({ action: 'pace-redo' }, (r) => showStatus(r && r.ok ? 'Refeito!' : 'Nada para refazer.', r && r.ok ? 'success' : 'warning')) },
    { label: 'Abrir Configurações & Estatísticas', hint: 'Opções', run: () => chrome.runtime.openOptionsPage() }
  );
  return actions;
}

function renderPalette(query) {
  const q = String(query || '').toLowerCase();
  paletteList.innerHTML = '';
  const items = getPaletteActions().filter((a) => !q || a.label.toLowerCase().includes(q) || a.hint.toLowerCase().includes(q));
  items.forEach((item) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'palette-item';
    b.innerHTML = '<span>' + escapeHtml(item.label) + '</span><small>' + escapeHtml(item.hint) + '</small>';
    b.addEventListener('click', () => {
      closePalette();
      item.run();
    });
    paletteList.appendChild(b);
  });
}

function openPalette() {
  paletteBackdrop.hidden = false;
  paletteInput.value = '';
  renderPalette('');
  paletteInput.focus();
}

function closePalette() {
  paletteBackdrop.hidden = true;
}

/* ---------- Events ---------- */
speedInput.addEventListener('input', () => {
  speedValue.textContent = Engine.formatSpeed(speedInput.value);
  updateSliderFill();
});
speedInput.addEventListener('change', () => saveSpeedAndEnabled('Salvo!'));

toggleBtn.addEventListener('click', () => {
  toggleBtn.setAttribute('aria-checked', String(toggleBtn.getAttribute('aria-checked') !== 'true'));
  saveSpeedAndEnabled('Salvo!');
});

setSiteOverrideBtn.addEventListener('click', saveSiteOverride);
siteSpeedInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') saveSiteOverride(); });
clearSiteOverrideBtn.addEventListener('click', clearCurrentOverride);
resetBtn.addEventListener('click', () => saveSpeedAndEnabled('Resetado para 1.0×', 1.0));

btnTheme.addEventListener('click', () => saveSettings(Object.assign({}, settings, { theme: settings.theme === 'dark' ? 'light' : 'dark' })));
btnPalette.addEventListener('click', openPalette);
btnOptions.addEventListener('click', () => chrome.runtime.openOptionsPage());

btnAB.addEventListener('click', () => {
  const next = Math.abs(settings.defaultSpeed - 1.0) < 0.05 ? (settings.lastCustomSpeed || 1.75) : 1.0;
  saveSpeedAndEnabled('A/B: ' + Engine.formatCompactSpeed(next), next);
});
btnPiP.addEventListener('click', () => {
  if (!currentTab || !currentTab.id || isRestricted) return;
  chrome.tabs.sendMessage(currentTab.id, { action: 'pace-toggle-pip' }, (r) => {
    showStatus(r && r.ok ? 'PiP alternado' : 'Sem vídeo compatível', r && r.ok ? 'success' : 'warning');
  });
});
btnTabReset.addEventListener('click', () => {
  if (!currentTab || !currentTab.id || isRestricted) return;
  chrome.tabs.sendMessage(currentTab.id, { action: 'pace-speed-tab-reset' }, () => {
    showStatus('Aba resetada para 1.0×');
    effectiveSpeedEl.textContent = '1.00×';
  });
});
btnBookmark.addEventListener('click', () => {
  if (!currentTab || !currentTab.id || isRestricted) return;
  chrome.tabs.sendMessage(currentTab.id, { action: 'pace-get-diagnostics' }, (res) => {
    if (chrome.runtime.lastError || !res || !res.ok) { showStatus('Sem mídia ativa', 'warning'); return; }
    const bms = (settings.bookmarks || []).slice();
    bms.unshift({
      id: 'bm-' + Date.now(),
      url: res.url,
      domain: res.domain,
      title: currentTab.title || res.domain,
      time: Math.floor(res.currentTime || 0),
      createdAt: Date.now(),
    });
    saveSettings(Object.assign({}, settings, { bookmarks: bms.slice(0, 100) }), 'Marcado em ' + Engine.formatDuration(res.currentTime));
  });
});

paletteBackdrop.addEventListener('click', (e) => { if (e.target === paletteBackdrop) closePalette(); });
paletteInput.addEventListener('input', () => renderPalette(paletteInput.value));
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); }
  else if (e.key === 'Escape' && !paletteBackdrop.hidden) closePalette();
});

document.addEventListener('DOMContentLoaded', loadAll);
