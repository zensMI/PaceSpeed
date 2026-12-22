'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Engine = require('../shared/engine.js');

test('default settings and bounds (standard vs turbo)', () => {
  const s = Engine.createDefaultSettings();
  assert.equal(s.defaultSpeed, 1.0);
  assert.equal(s.presets.length, 10);
  assert.equal(Engine.clampSpeed(10, s), 4.0);
  assert.equal(Engine.clampSpeed(0.05, s), 0.25);

  const turbo = Object.assign({}, s, { turboMode: true });
  assert.equal(Engine.clampSpeed(12.5, turbo), 12.5);
  assert.equal(Engine.clampSpeed(20, turbo), 16.0);
  assert.equal(Engine.clampSpeed(0.05, turbo), 0.1);
});

test('validateSpeedInput supports comma and rejects out-of-range', () => {
  const s = Engine.createDefaultSettings();
  assert.deepEqual(Engine.validateSpeedInput('1,75', s), { valid: true, value: 1.75 });
  assert.equal(Engine.validateSpeedInput('', s).valid, false);
  assert.equal(Engine.validateSpeedInput('abc', s).valid, false);
  assert.equal(Engine.validateSpeedInput('5.0', s).valid, false);
});

test('resolveTargetSpeed respects priority: disabled, restricted, blocklist, live, ad, fullscreen, channel, regex, path, override, wildcard, mediaType, default', () => {
  const s = Engine.createDefaultSettings();
  s.defaultSpeed = 1.25;
  s.videoDefaultSpeed = 1.5;
  s.audioDefaultSpeed = 1.3;
  s.fullscreenSpeed = 2.0;
  s.adSpeed = 3.0;
  s.blocklist = ['music.youtube.com'];
  s.allowlist = ['youtube.com'];
  s.wildcardRules = [{ pattern: '*.udemy.com', speed: 1.75 }];
  s.pathRules = [{ pattern: 'youtube.com/shorts/*', speed: 1.0 }];
  s.regexRules = [{ pattern: 'aula-\\d+', speed: 2.25, label: 'aulas' }];
  s.channelRules = [{ channel: 'Curso em Vídeo', speed: 2.5 }];
  s.siteOverrides = { 'youtube.com': 1.8 };

  assert.equal(Engine.resolveTargetSpeed(Object.assign({}, s, { enabled: false }), { url: 'https://youtube.com' }).source, 'disabled');
  assert.equal(Engine.resolveTargetSpeed(s, { url: 'chrome://extensions' }).source, 'restricted');
  assert.equal(Engine.resolveTargetSpeed(s, { url: 'https://music.youtube.com/watch?v=1' }).source, 'blocked');
  assert.equal(Engine.resolveTargetSpeed(s, { url: 'https://youtube.com/watch?v=1', isLive: true }).source, 'live');
  assert.equal(Engine.resolveTargetSpeed(s, { url: 'https://youtube.com/watch?v=1', isAd: true }).speed, 3.0);
  assert.equal(Engine.resolveTargetSpeed(s, { url: 'https://youtube.com/watch?v=1', isFullscreen: true }).speed, 2.0);
  assert.equal(Engine.resolveTargetSpeed(s, { url: 'https://youtube.com/watch?v=1', channel: 'Curso em Vídeo' }).speed, 2.5);
  assert.equal(Engine.resolveTargetSpeed(s, { url: 'https://escola.com/aula-12' }).speed, 2.25);
  assert.equal(Engine.resolveTargetSpeed(s, { url: 'https://www.youtube.com/shorts/abc' }).speed, 1.0);
  assert.equal(Engine.resolveTargetSpeed(s, { url: 'https://www.youtube.com/watch?v=xyz' }).speed, 1.8);
  assert.equal(Engine.resolveTargetSpeed(s, { url: 'https://app.udemy.com/course/1' }).speed, 1.75);
  assert.equal(Engine.resolveTargetSpeed(s, { url: 'https://example.com', mediaType: 'audio' }).speed, 1.3);
  assert.equal(Engine.resolveTargetSpeed(s, { url: 'https://example.com', mediaType: 'video' }).speed, 1.5);
});

test('allowlist mode blocks unlisted sites', () => {
  const s = Engine.createDefaultSettings();
  s.ruleMode = 'allowlist';
  s.allowlist = ['udemy.com'];
  assert.equal(Engine.isSiteBlocked(s, 'app.udemy.com'), false);
  assert.equal(Engine.isSiteBlocked(s, 'random.com'), true);
});

test('LMS compatibility force-locks known platforms', () => {
  const s = Engine.createDefaultSettings();
  s.lmsCompatEnabled = true;
  assert.equal(Engine.isForceLocked(s, 'player.hotmart.com'), true);
  assert.equal(Engine.isForceLocked(s, 'example.com'), false);
});

test('stats accumulation, streak, top domains, and reports', () => {
  let st = Engine.createEmptyStats();
  st = Engine.recordTimeSaved(st, 'youtube.com', 'video', 60, 2.0, 15, '2026-12-21T12:00:00Z');
  st = Engine.recordTimeSaved(st, 'youtube.com', 'video', 45, 1.5, 0, '2026-12-22T12:00:00Z');
  st = Engine.recordTimeSaved(st, 'open.spotify.com', 'audio', 30, 1.5, 5, '2026-12-22T13:00:00Z');

  assert.equal(st.totalSavedSec, 155);
  assert.equal(st.silenceSavedSec, 20);
  assert.equal(st.streakDays, 2);
  const top = Engine.getTopDomains(st, 5);
  assert.equal(top[0].domain, 'youtube.com');
  assert.match(Engine.exportStatsReport(st, 'md'), /youtube\.com/);
  assert.match(Engine.exportStatsReport(st, 'csv'), /^domain,saved_seconds,avg_speed/m);
});

test('rule pack encode/decode roundtrip', () => {
  const s = Engine.createDefaultSettings();
  s.defaultSpeed = 1.75;
  s.siteOverrides = { 'youtube.com': 2.0 };
  const code = Engine.encodeRulePack(s);
  assert.ok(code.startsWith('PS1:'));
  const decoded = Engine.decodeRulePack(code);
  assert.equal(decoded.valid, true);
  assert.equal(decoded.data.defaultSpeed, 1.75);
  assert.equal(decoded.data.siteOverrides['youtube.com'], 2.0);
  assert.equal(Engine.decodeRulePack('INVALID').valid, false);
});

test('cleanOrphanOverrides removes invalid entries and normalizes www.', () => {
  const s = Engine.createDefaultSettings();
  s.siteOverrides = {
    'www.youtube.com': 2.0,
    'not a domain': 1.5,
    'valid.com': NaN,
  };
  const res = Engine.cleanOrphanOverrides(s);
  assert.equal(res.removed, 2);
  assert.deepEqual(res.siteOverrides, { 'youtube.com': 2.0 });
});

test('computeRemainingEta handles normal and live media', () => {
  const eta = Engine.computeRemainingEta(600, 1200, 2.0, 1700000000000);
  assert.equal(eta.isLive, false);
  assert.equal(eta.realRemainingSec, 300);
  assert.equal(eta.savedSec, 300);

  const live = Engine.computeRemainingEta(10, Infinity, 1.0);
  assert.equal(live.isLive, true);
  assert.equal(live.etaLabel, 'Ao vivo');
});

test('pushHistory caps at MAX_HISTORY', () => {
  let h = [];
  for (let i = 0; i < 30; i++) {
    h = Engine.pushHistory(h, { defaultSpeed: 1 + i * 0.1, enabled: true, siteOverrides: {} });
  }
  assert.equal(h.length, Engine.LIMITS.MAX_HISTORY);
});

test('local AI endpoint validator only allows local addresses', () => {
  assert.equal(Engine.isLocalEndpoint('http://localhost:11434'), true);
  assert.equal(Engine.isLocalEndpoint('http://127.0.0.1:1234/v1'), true);
  assert.equal(Engine.isLocalEndpoint('http://meu-pc.local:8080'), true);
  assert.equal(Engine.isLocalEndpoint('https://api.openai.com/v1'), false);
  assert.equal(Engine.isLocalEndpoint('javascript:alert(1)'), false);
});

test('computeAdaptiveWpmSpeed scales speed toward targetWpm within bounds', () => {
  const s = Engine.createDefaultSettings();
  assert.equal(s.localAi.enabled, false);
  assert.equal(Engine.computeAdaptiveWpmSpeed(110, { targetWpm: 165, minSpeed: 1.0, maxSpeed: 2.5 }, s), 1.5);
  assert.equal(Engine.computeAdaptiveWpmSpeed(50, { targetWpm: 200, minSpeed: 1.0, maxSpeed: 2.5 }, s), 2.5);
  assert.equal(Engine.computeAdaptiveWpmSpeed(250, { targetWpm: 165, minSpeed: 1.0, maxSpeed: 2.5 }, s), 1.0);
});

test('parseDurationRulesText and formatDurationRulesText roundtrip', () => {
  const s = Engine.createDefaultSettings();
  const parsed = Engine.parseDurationRulesText('0-180=1.0\n180-1200=1.5\n1200-=2.0', s);
  assert.equal(parsed.length, 3);
  assert.deepEqual(parsed[2], { minSec: 1200, maxSec: null, speed: 2.0 });
  assert.equal(Engine.formatDurationRulesText(parsed), '0-180=1\n180-1200=1.5\n1200-=2');
});
