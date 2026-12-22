# PaceSpeed

A **Manifest V3** browser extension with a **Liquid Glass & Clean** design system to set, customize, and maintain playback speeds for `<video>` and `<audio>` elements across the web — 100% local-first with zero telemetry.

## Key Features

- **Precision Speed Control:** standard range `0.25×` to `4.0×` (or **Turbo Mode** `0.1×–16.0×`), configurable step (`0.05×`, `0.10×`, `0.25×`, `0.50×`), up to 10 customizable presets, *Smooth Ramp*, *Hold-to-Boost*, quick **A/B** toggle, and scroll wheel adjustment (`Alt`/`Shift`/`Ctrl` + Scroll).
- **Context-Aware Rules:** per-domain overrides (automatic `www.` normalization), `blocklist` / `allowlist`, wildcards (`*.udemy.com`), URL path rules (`youtube.com/shorts/*`), regex, YouTube channels, duration rules (`minSec-maxSec=speed`), separate `<video>` / `<audio>` defaults, fullscreen, ads, live stream protection, and **Force Lock** mode for LMS players.
- **Audio Intelligence (Web Audio API):** `preservesPitch`, volume boost up to `300%`, normalizer/compressor, vocal clarity EQ, high-pass filter, auto-mute above threshold, and **Silence Skipper** (speeds up silent segments automatically).
- **Optional Local AI (off by default):** supports `Ollama`, `LM Studio`, local OpenAI-compatible servers, or local caption/WPM heuristics (`localhost` / `127.0.0.1` / `.local` only). No data is sent to the cloud.
- **Liquid Glass UI:** compact `340px` popup with Light/Dark/System theme, accent palettes, compact mode, live remaining time / ETA chip, utility strip (`A/B`, `PiP`, `Tab 1.0×`, `Bookmark`), **Command Palette (`Ctrl+K`)**, draggable on-page **HUD** with corner snap, and a full 7-tab **Control Center**.
- **Productivity & Privacy:** global (`commands`) and single-key shortcuts, **Stream Deck** ready, **Undo/Redo** history, local stats (time saved, Silence Skipper, streak, top domains, Markdown/CSV export), JSON backup, shareable rule packs (`PS1:...`), enterprise policy schema (`managed_schema.json`), and i18n (`en`, `pt_BR`, `es`).

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl+Shift+.` | Increase playback speed |
| `Ctrl+Shift+,` | Decrease playback speed |
| `Ctrl+Shift+0` | Reset speed to `1.0×` |
| `Alt+Shift+P` | Toggle PaceSpeed on/off |
| `Ctrl+K` (in popup) | Open Command Palette |
| `D` / `S` / `R` / `V` / `[` / `]` | Optional single-key shortcuts (enable in Options) |

All commands (`speed-up`, `speed-down`, `speed-reset`, `toggle-enabled`, `toggle-ab`) can be customized at `chrome://extensions/shortcuts` and mapped to hardware controllers like **Stream Deck**.

## Project Structure

```text
PaceSpeed/
├── _locales/              # Localizations (en, pt_BR, es)
├── background/            # Manifest V3 service worker (badge, menus, commands, undo/redo)
├── content/               # Content script + Liquid Glass HUD
├── docs/                  # Static documentation landing page
├── icons/                 # PNG icons (16, 48, 128)
├── options/               # Control Center (7 tabs + onboarding)
├── popup/                 # 340px Liquid Glass popup + Command Palette
├── scripts/               # Multi-browser packaging (.zip)
├── shared/                # Universal pure engine (browser + service worker + Node)
├── tests/                 # Unit tests (node:test)
├── managed_schema.json    # Enterprise policy schema
├── manifest.firefox.json  # Firefox MV3 manifest
└── manifest.json          # Chrome / Edge / Brave MV3 manifest
```

## Local Installation

### Chrome / Edge / Brave
1. Open `chrome://extensions` (or `edge://extensions`).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select the project root folder.

### Firefox
1. Open `about:debugging#/runtime/this-firefox`.
2. Build packages with `bash scripts/build-stores.sh`.
3. Load `dist/pacespeed-firefox-v2.0.0.zip` as a temporary add-on.

## Tests & Build

```bash
# Validate JS syntax
node --check shared/engine.js background/service-worker.js content/content.js popup/popup.js options/options.js

# Run unit tests
node --test tests/engine.test.js

# Build Chrome/Edge/Brave & Firefox .zip packages
bash scripts/build-stores.sh
```

## Optional Local AI

Local AI is **disabled by default**. To enable it:
1. Open **Options → Audio → Local AI (Optional)**.
2. Choose `Ollama`, `LM Studio`, `OpenAI-compatible local`, or `Local heuristic (captions/WPM)`.
3. Enter a local endpoint only (`localhost`, `127.0.0.1`, or `.local`), set your target WPM, and click **Test local connection**.

## Privacy

PaceSpeed is **100% local-first** with zero telemetry. No URLs, audio, video, or usage statistics ever leave your device. All settings are stored locally via `chrome.storage.sync` and `chrome.storage.local`.

## License

Licensed under the [MIT License](LICENSE).
