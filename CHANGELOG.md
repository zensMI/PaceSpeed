# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.0.0] - 2026-12-22

### Added
- **Shared Core Engine (`shared/engine.js`)** usable across popup, options, content script, service worker, and Node unit tests.
- **Expanded speed range:** standard `0.25×–4.0×` and **Turbo Mode** `0.1×–16.0×`, configurable step size, and a customizable 10-preset grid.
- **Context-aware rules:** `blocklist`/`allowlist`, wildcards, URL path rules, regex, YouTube channels, duration rules (`durationRules`), fullscreen, ads, live stream protection, separate `<video>`/`<audio>` defaults, and Force Lock (LMS compatibility).
- **Audio Intelligence (Web Audio API):** `preservesPitch`, volume boost up to `300%`, normalizer/compressor, vocal clarity EQ, high-pass filter, auto-mute threshold, and **Silence Skipper**.
- **Optional Local AI:** support for `Ollama`, `LM Studio`, local OpenAI-compatible servers, and local caption/WPM heuristics (disabled by default, restricted to local endpoints).
- **Options Control Center (`options/`):** 7 tabs (`General`, `Audio`, `Rules`, `Profiles`, `Stats`, `Shortcuts`, `Backup & Privacy`) plus an onboarding modal.
- **Liquid Glass Popup v2:** Light/Dark/System themes, accent palettes, compact mode, live ETA chip, utility strip (`A/B`, `PiP`, `Tab 1.0×`, `Bookmark`), **Command Palette (`Ctrl+K`)**, and `forced-colors` support.
- **Draggable on-page HUD** with corner snap, auto-hide, and shortcut toast.
- **Service Worker v2:** semantic dynamic badge, right-click context menu, 5 global commands, stats aggregation, **Undo/Redo** stacks, and enterprise managed policy support (`managed_schema.json`).
- **Internationalization:** `_locales` in `en` (default), `pt_BR`, and `es`.
- **Packaging & Tests:** `manifest.firefox.json`, `scripts/build-stores.sh`, `docs/index.html`, and 13 unit tests in `tests/engine.test.js`.

### Changed
- Applied 1:1 fidelity to the **Liquid Glass & Clean** design system (optical chevron logo, regenerated 16/48/128 PNG icons, typography, spacing, and `--ps-*` tokens).
- Unified `www.` domain normalization across popup and content script.

### Fixed
- Hidden input row on restricted browser pages (`chrome://`) with explicit `[hidden] { display: none !important; }`.
- Full numeric validation (comma support and rejection of invalid or out-of-range values).

## [1.0.0] - 2026-12-19

### Added
- Initial Manifest V3 release with default playback speed, quick presets, per-site overrides, and basic keyboard shortcuts.
