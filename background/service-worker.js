// PaceSpeed — background/service-worker.js (Manifest V3)
'use strict';

importScripts('../shared/engine.js');

const Engine = self.PaceEngine;
const STORAGE_KEY = 'paceSettings';
const STATS_KEY = 'paceStats';
const HISTORY_KEY = 'paceHistory';
const REDO_KEY = 'paceRedo';

let cachedSettings = Engine.createDefaultSettings();

/* ---------- Storage helpers ---------- */
function loadSettings(cb) {
  chrome.storage.sync.get([STORAGE_KEY, 'defaultSpeed', 'enabled', 'siteOverrides'], (res) => {
    if (chrome.runtime.lastError) {
      chrome.storage.local.get([STORAGE_KEY], (localRes) => {
        cachedSettings = Engine.mergeSettings(localRes && localRes[STORAGE_KEY]);
        if (cb) cb(cachedSettings);
      });
      return;
    }
    const base = res && res[STORAGE_KEY] ? res[STORAGE_KEY] : {};
    // Migração suave de chaves legadas v1 (defaultSpeed, enabled, siteOverrides)
    const legacy = {};
    if (res && res.defaultSpeed !== undefined && base.defaultSpeed === undefined) legacy.defaultSpeed = res.defaultSpeed;
    if (res && res.enabled !== undefined && base.enabled === undefined) legacy.enabled = res.enabled;
    if (res && res.siteOverrides !== undefined && base.siteOverrides === undefined) legacy.siteOverrides = res.siteOverrides;
    cachedSettings = Engine.mergeSettings(Object.assign({}, base, legacy));
    if (cb) cb(cachedSettings);
  });
}

function saveSettings(next, recordUndo) {
  const merged = Engine.mergeSettings(next);
  if (recordUndo) {
    chrome.storage.local.get([HISTORY_KEY], (hRes) => {
      const nextHist = Engine.pushHistory(hRes && hRes[HISTORY_KEY], cachedSettings);
      chrome.storage.local.set({ [HISTORY_KEY]: nextHist, [REDO_KEY]: [] });
    });
  }
  cachedSettings = merged;

  const payload = {
    [STORAGE_KEY]: merged,
    // Espelha chaves legadas para compatibilidade com scripts v1
    defaultSpeed: merged.defaultSpeed,
    enabled: merged.enabled,
    siteOverrides: merged.siteOverrides,
  };

  chrome.storage.sync.set(payload, () => {
    if (chrome.runtime.lastError) {
      // Fallback para local caso quota sync seja atingida
      chrome.storage.local.set({ [STORAGE_KEY]: merged });
    }
    updateActiveTabBadge();
  });
}

/* ---------- Enterprise Managed Policy ---------- */
function applyManagedPolicy() {
  if (!chrome.storage || !chrome.storage.managed) return;
  chrome.storage.managed.get(null, (policy) => {
    if (chrome.runtime.lastError || !policy || !Object.keys(policy).length) return;
    loadSettings((cur) => {
      const next = Object.assign({}, cur);
      if (typeof policy.defaultSpeed === 'number') next.defaultSpeed = policy.defaultSpeed;
      if (typeof policy.enabled === 'boolean') next.enabled = policy.enabled;
      if (Array.isArray(policy.blocklist)) {
        next.blocklist = Array.from(new Set((next.blocklist || []).concat(policy.blocklist)));
      }
      saveSettings(next, false);
    });
  });
}

/* ---------- Dynamic Badge (#24, #25) ---------- */
function updateBadgeForTab(tab) {
  if (!cachedSettings.badgeEnabled) {
    chrome.action.setBadgeText({ text: '' });
    return;
  }
  const url = tab && tab.url ? tab.url : '';
  const tabId = tab && tab.id ? tab.id : undefined;
  const resolved = Engine.resolveTargetSpeed(cachedSettings, { url: url });
  const text = resolved.source === 'restricted'
    ? ''
    : Engine.formatBadgeText(resolved.speed, cachedSettings.enabled && resolved.source !== 'blocked');

  let color = '#2563eb'; // padrão global (azul)
  if (!cachedSettings.enabled || resolved.source === 'blocked') color = '#64748b'; // pausado/bloqueado (cinza)
  else if (resolved.source === 'override' || resolved.source === 'wildcard' || resolved.source === 'path' || resolved.source === 'regex' || resolved.source === 'channel') {
    color = '#7c3aed'; // override/regra (roxo)
  } else if (resolved.source === 'schedule') {
    color = '#d97706'; // agendamento (âmbar)
  }

  const target = tabId ? { tabId: tabId } : {};
  chrome.action.setBadgeText(Object.assign({ text: text }, target));
  chrome.action.setBadgeBackgroundColor(Object.assign({ color: color }, target));
}

function updateActiveTabBadge() {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (chrome.runtime.lastError || !tabs || !tabs.length) return;
    updateBadgeForTab(tabs[0]);
  });
}

/* ---------- Context Menu (#98) ---------- */
function rebuildContextMenus() {
  if (!chrome.contextMenus) return;
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'ps-root',
      title: 'PaceSpeed',
      contexts: ['page', 'video', 'audio'],
    });
    const presets = (cachedSettings.presets || Engine.DEFAULT_PRESETS).slice(0, 8);
    for (const p of presets) {
      chrome.contextMenus.create({
        id: 'ps-preset-' + p,
        parentId: 'ps-root',
        title: Engine.formatCompactSpeed(p),
        contexts: ['page', 'video', 'audio'],
      });
    }
    chrome.contextMenus.create({ id: 'ps-sep', parentId: 'ps-root', type: 'separator', contexts: ['page', 'video', 'audio'] });
    chrome.contextMenus.create({ id: 'ps-toggle', parentId: 'ps-root', title: 'Ativar / Pausar', contexts: ['page', 'video', 'audio'] });
    chrome.contextMenus.create({ id: 'ps-options', parentId: 'ps-root', title: 'Abrir Opções…', contexts: ['page', 'video', 'audio'] });
  });
}

if (chrome.contextMenus) {
  chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (!info || !info.menuItemId) return;
    const id = String(info.menuItemId);
    if (id === 'ps-options') {
      chrome.runtime.openOptionsPage();
      return;
    }
    if (id === 'ps-toggle') {
      loadSettings((cur) => saveSettings(Object.assign({}, cur, { enabled: !cur.enabled }), true));
      return;
    }
    if (id.startsWith('ps-preset-')) {
      const speed = parseFloat(id.replace('ps-preset-', ''));
      if (!Number.isFinite(speed)) return;
      if (tab && tab.id && tab.url && !Engine.isRestrictedUrl(tab.url)) {
        chrome.tabs.sendMessage(tab.id, { action: 'pace-speed-set', speed: speed }, () => {
          void chrome.runtime.lastError;
        });
      }
      loadSettings((cur) => {
        const next = Object.assign({}, cur, { defaultSpeed: speed });
        if (Math.abs(speed - 1.0) > 0.01) next.lastCustomSpeed = speed;
        saveSettings(next, true);
      });
    }
  });
}

/* ---------- Commands API (#31–#33) ---------- */
chrome.commands.onCommand.addListener((command) => {
  if (command === 'toggle-enabled') {
    loadSettings((cur) => {
      saveSettings(Object.assign({}, cur, { enabled: !cur.enabled }), true);
    });
    return;
  }

  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (chrome.runtime.lastError || !tabs || !tabs.length) return;
    const tab = tabs[0];
    if (!tab.id || !tab.url || Engine.isRestrictedUrl(tab.url)) return;

    if (command === 'toggle-ab') {
      chrome.tabs.sendMessage(tab.id, { action: 'pace-speed-toggle-ab' }, () => {
        void chrome.runtime.lastError;
      });
      return;
    }

    const deltaMap = {
      'speed-up': 'up',
      'speed-down': 'down',
      'speed-reset': 'reset',
    };
    const delta = deltaMap[command];
    if (!delta) return;

    chrome.tabs.sendMessage(tab.id, { action: 'pace-speed-adjust', delta: delta }, () => {
      void chrome.runtime.lastError;
    });
  });
});

/* ---------- Runtime Messages (Stats, Badges, Undo, Onboarding) ---------- */
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.action) return false;

  if (message.action === 'pace-record-stats') {
    chrome.storage.local.get([STATS_KEY], (res) => {
      const next = Engine.recordTimeSaved(
        res && res[STATS_KEY],
        message.domain,
        message.mediaType,
        message.savedSec,
        message.speed,
        message.silenceSec
      );
      chrome.storage.local.set({ [STATS_KEY]: next });
    });
    return false;
  }

  if (message.action === 'pace-update-badge') {
    if (sender && sender.tab) updateBadgeForTab(sender.tab);
    else updateActiveTabBadge();
    return false;
  }

  if (message.action === 'pace-open-options') {
    const hash = message.section ? '#' + message.section : '';
    chrome.tabs.create({ url: chrome.runtime.getURL('options/options.html' + hash) });
    return false;
  }

  if (message.action === 'pace-undo') {
    chrome.storage.local.get([HISTORY_KEY, REDO_KEY], (res) => {
      const list = Array.isArray(res && res[HISTORY_KEY]) ? res[HISTORY_KEY].slice() : [];
      const redoList = Array.isArray(res && res[REDO_KEY]) ? res[REDO_KEY].slice() : [];
      if (!list.length) {
        sendResponse({ ok: false, error: 'Nada para desfazer.' });
        return;
      }
      const prev = list.pop();
      const nextRedo = Engine.pushHistory(redoList, cachedSettings);
      chrome.storage.local.set({ [HISTORY_KEY]: list, [REDO_KEY]: nextRedo }, () => {
        loadSettings((cur) => {
          const restored = Object.assign({}, cur, {
            defaultSpeed: prev.defaultSpeed,
            enabled: prev.enabled,
            siteOverrides: prev.siteOverrides || {},
          });
          saveSettings(restored, false);
          sendResponse({ ok: true, restored: prev });
        });
      });
    });
    return true;
  }

  if (message.action === 'pace-redo') {
    chrome.storage.local.get([HISTORY_KEY, REDO_KEY], (res) => {
      const list = Array.isArray(res && res[HISTORY_KEY]) ? res[HISTORY_KEY].slice() : [];
      const redoList = Array.isArray(res && res[REDO_KEY]) ? res[REDO_KEY].slice() : [];
      if (!redoList.length) {
        sendResponse({ ok: false, error: 'Nada para refazer.' });
        return;
      }
      const nextSnap = redoList.pop();
      const nextHist = Engine.pushHistory(list, cachedSettings);
      chrome.storage.local.set({ [HISTORY_KEY]: nextHist, [REDO_KEY]: redoList }, () => {
        loadSettings((cur) => {
          const restored = Object.assign({}, cur, {
            defaultSpeed: nextSnap.defaultSpeed,
            enabled: nextSnap.enabled,
            siteOverrides: nextSnap.siteOverrides || {},
          });
          saveSettings(restored, false);
          sendResponse({ ok: true, restored: nextSnap });
        });
      });
    });
    return true;
  }

  return false;
});

/* ---------- Lifecycle & Listeners ---------- */
chrome.runtime.onInstalled.addListener((details) => {
  loadSettings(() => {
    rebuildContextMenus();
    applyManagedPolicy();
    updateActiveTabBadge();
    if (details && details.reason === 'install') {
      chrome.tabs.create({ url: chrome.runtime.getURL('options/options.html#onboarding') });
    }
  });
});

chrome.runtime.onStartup.addListener(() => {
  loadSettings(() => {
    rebuildContextMenus();
    applyManagedPolicy();
    updateActiveTabBadge();
  });
});

chrome.tabs.onActivated.addListener(() => updateActiveTabBadge());
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' || changeInfo.url) {
    if (tab && tab.active) updateBadgeForTab(tab);
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' || area === 'local') {
    if (changes[STORAGE_KEY] || changes.defaultSpeed || changes.enabled || changes.siteOverrides) {
      loadSettings(() => {
        rebuildContextMenus();
        updateActiveTabBadge();
      });
    }
  }
});

loadSettings(() => {
  rebuildContextMenus();
  updateActiveTabBadge();
});
