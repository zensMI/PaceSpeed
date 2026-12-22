# Changelog

Todas as mudanças notáveis deste projeto são documentadas neste arquivo.

O formato segue [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e [Versionamento Semântico](https://semver.org/lang/pt-BR/).

## [2.0.0] - 2026-12-22

### Adicionado
- **Motor compartilhado (`shared/engine.js`)** universal para popup, opções, content script, service worker e testes Node.
- **Faixa de velocidade expandida:** padrão `0.25×–4.0×` e **Modo Turbo** `0.1×–16.0×`, passo configurável e grade de 10 presets editáveis.
- **Regras avançadas por contexto:** `blocklist`/`allowlist`, wildcards, URL path, regex, canais do YouTube, regras por duração (`durationRules`), tela cheia, anúncios, proteção de lives, velocidade separada para `<video>`/`<audio>` e modo Force Lock (compatibilidade LMS).
- **Inteligência de áudio (Web Audio API):** `preservesPitch`, boost de volume até `300%`, normalizador, clareza vocal, filtro passa-alta, auto-mute e **Silence Skipper**.
- **IA Local opcional:** suporte a `Ollama`, `LM Studio`, OpenAI-compatible local e heurística local de legendas/WPM (desligada por padrão, restrita a endpoints locais).
- **Central de Controle (`options/`):** 7 abas (`Geral`, `Áudio`, `Regras`, `Perfis`, `Estatísticas`, `Atalhos`, `Backup & Privacidade`) e modal de onboarding.
- **Popup Liquid Glass v2:** tema Claro/Escuro/Sistema, paletas de acento, modo compacto, chip ETA ao vivo, barra utilitária (`A/B`, `PiP`, `Aba 1.0×`, `Marcar`), **Command Palette (`Ctrl+K`)** e suporte a `forced-colors`.
- **HUD flutuante on-page** arrastável com snap nos cantos, auto-hide e toast de atalhos.
- **Service Worker v2:** badge dinâmico semântico, menu de contexto no botão direito, 5 comandos globais, agregação de estatísticas, histórico **Undo/Redo** e suporte a política corporativa (`managed_schema.json`).
- **Internacionalização:** `_locales` em `pt_BR`, `en` e `es`.
- **Empacotamento e testes:** `manifest.firefox.json`, `scripts/build-stores.sh`, `docs/index.html` e suíte unitária em `tests/engine.test.js` (13 testes).

### Alterado
- Fidelidade 1:1 aplicada ao Design System **Liquid Glass & Clean** (logo óptico, ícones PNG 16/48/128 regerados, tipografia, espaçamentos e tokens `--ps-*`).
- Normalização de domínio (`www.`) compartilhada entre popup e content script.

### Corrigido
- Visibilidade de inputs em páginas restritas (`chrome://`) via regra explícita `[hidden] { display: none !important; }`.
- Validação completa de valores numéricos (suporte a vírgula e rejeição de valores inválidos/fora da faixa).

## [1.0.0] - 2026-12-19

### Adicionado
- Versão inicial da extensão Manifest V3 com controle de velocidade padrão, presets rápidos, override por site e atalhos básicos.
