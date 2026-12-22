# PaceSpeed

Extensão de navegador **Manifest V3** com visual **Liquid Glass & Clean** para definir, personalizar e manter velocidades de reprodução para elementos `<video>` e `<audio>` na web — 100% local-first e sem telemetria.

## Principais recursos

- **Controle de velocidade preciso:** faixa padrão de `0.25×` a `4.0×` (ou **Modo Turbo** `0.1×–16.0×`), passo configurável (`0.05×`, `0.10×`, `0.25×`, `0.50×`), até 10 presets editáveis, *Smooth Ramp*, *Hold-to-Boost*, alternância rápida **A/B** e ajuste por scroll (`Alt`/`Shift`/`Ctrl` + Scroll).
- **Regras inteligentes por contexto:** overrides por domínio (normalização automática de `www.`), `blocklist` / `allowlist`, wildcards (`*.udemy.com`), regras de URL path (`youtube.com/shorts/*`), regex, canais do YouTube, regras por duração (`minSeg-maxSeg=velocidade`), velocidade separada para vídeo/áudio, tela cheia, anúncios, proteção de transmissões ao vivo e modo **Force Lock** para players LMS.
- **Inteligência de áudio (Web Audio API):** `preservesPitch`, boost de volume até `300%`, normalizador/compressor, clareza vocal (EQ), filtro passa-alta, auto-mute acima de limite e **Silence Skipper** (acelera trechos silenciosos).
- **IA Local opcional (desligada por padrão):** suporte a `Ollama`, `LM Studio`, servidor OpenAI-compatible local ou heurística local de legendas/WPM (`localhost` / `127.0.0.1` / `.local`). Nenhum dado é enviado para a nuvem.
- **Interface Liquid Glass:** popup compacto de `340px` com tema Claro/Escuro/Sistema, paletas de acento, modo compacto, chip de tempo restante/ETA, barra utilitária (`A/B`, `PiP`, `Aba 1.0×`, `Marcar`), **Command Palette (`Ctrl+K`)**, **HUD flutuante on-page** arrastável com snap nos cantos e **Central de Controle** completa em 7 abas.
- **Produtividade & Privacidade:** atalhos globais (`commands`) e locais, compatibilidade com **Stream Deck**, histórico **Undo/Redo**, estatísticas locais (tempo economizado, Silence Skipper, streak, top domínios, exportação Markdown/CSV), backup JSON, pacotes compartilháveis (`PS1:...`), política corporativa (`managed_schema.json`) e internacionalização (`pt_BR`, `en`, `es`).

## Atalhos de teclado

| Atalho | Ação |
|---|---|
| `Ctrl+Shift+.` | Aumentar velocidade |
| `Ctrl+Shift+,` | Diminuir velocidade |
| `Ctrl+Shift+0` | Resetar para `1.0×` |
| `Alt+Shift+P` | Ativar / Pausar extensão |
| `Ctrl+K` (no popup) | Abrir Command Palette |
| `D` / `S` / `R` / `V` / `[` / `]` | Atalhos simples por página (opcional nas Opções) |

Você também pode personalizar os comandos (`speed-up`, `speed-down`, `speed-reset`, `toggle-enabled`, `toggle-ab`) em `chrome://extensions/shortcuts` — inclusive para mapear em dispositivos como **Stream Deck**.

## Estrutura do projeto

```text
PaceSpeed/
├── _locales/              # Traduções (pt_BR, en, es)
├── background/            # Service worker Manifest V3 (badge, menus, commands, undo/redo)
├── content/               # Content script + HUD Liquid Glass
├── docs/                  # Página estática de documentação
├── icons/                 # Ícones PNG (16, 48, 128)
├── options/               # Central de Controle (7 abas + onboarding)
├── popup/                 # Popup Liquid Glass 340px + Command Palette
├── scripts/               # Empacotamento multi-navegador (.zip)
├── shared/                # Motor puro universal (browser + service worker + Node)
├── tests/                 # Testes unitários (node:test)
├── managed_schema.json    # Schema para políticas gerenciadas
├── manifest.firefox.json  # Manifest MV3 adaptado para Firefox
└── manifest.json          # Manifest MV3 (Chrome / Edge / Brave)
```

## Instalação local

### Chrome / Edge / Brave
1. Abra `chrome://extensions` (ou `edge://extensions`).
2. Ative o **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação** e selecione a pasta raiz do projeto.

### Firefox
1. Abra `about:debugging#/runtime/this-firefox`.
2. Gere o pacote com `bash scripts/build-stores.sh`.
3. Carregue `dist/pacespeed-firefox-v2.0.0.zip` como extensão temporária.

## Testes e build

```bash
# Validar sintaxe dos scripts
node --check shared/engine.js background/service-worker.js content/content.js popup/popup.js options/options.js

# Executar testes unitários
node --test tests/engine.test.js

# Gerar pacotes .zip para Chrome/Edge/Brave e Firefox
bash scripts/build-stores.sh
```

## IA Local opcional

Por padrão, o recurso de IA local vem **desligado**. Para ativar:
1. Abra as **Opções → Áudio → IA Local (Opcional)**.
2. Escolha `Ollama`, `LM Studio`, `OpenAI-compatible local` ou `Heurística local (legendas/WPM)`.
3. Configure apenas um endereço local (`localhost`, `127.0.0.1` ou `.local`), defina a meta de WPM e clique em **Testar conexão local**.

## Privacidade

O PaceSpeed é **100% local-first** e não coleta telemetria. Nenhuma URL, áudio, vídeo ou estatística sai do seu dispositivo. Os dados são armazenados localmente em `chrome.storage.sync` e `chrome.storage.local`.

## Licença

Distribuído sob a licença [MIT](LICENSE).
