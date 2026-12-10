
# Daijiro Ink

**Daijiro Ink** é um editor de texto Markdown minimalista para Linux, inspirado na escrita sem distrações do **Apostrophe**, na organização por pastas e conexões do **Obsidian** e na identidade visual monocromática 8-bit do **Daijiro Desk**.

A proposta é oferecer um espaço calmo, leve e 100% offline para escrever, organizar notas em pastas e visualizar como suas ideias se conectam — com fonte pixelada, cursor suavizado, som 8-bit ao apertar `Enter` e o Daijiro acompanhando discretamente no rodapé.

---

## Como usar

### Instalação

Baixe o pacote compatível na aba **Releases** do GitHub:

- **Arch Linux / CachyOS (`.pkg.tar.zst`):**
  ```bash
  sudo pacman -U daijiro-ink-*.pkg.tar.zst
  ```
- **Debian / Ubuntu (`.deb`):**
  ```bash
  sudo apt install ./daijiro-ink_*.deb
  ```
- **Universal Linux (`.AppImage`):**
  ```bash
  chmod +x Daijiro-Ink-*.AppImage
  ./Daijiro-Ink-*.AppImage
  ```

Ou compile localmente a partir do código-fonte (não requer Node.js):

```bash
# Exemplo no Arch Linux / CachyOS
sudo pacman -S --needed webkit2gtk-4.1 gtk3 base-devel
cargo run --release --manifest-path src-tauri/Cargo.toml
```

### Fluxo de uso

- **Escrever e visualizar:** alterne entre `Escrever` (`Ctrl+1`), `Dividido` (`Ctrl+2`) e `Prévia` (`Ctrl+3`). Listas com `-`, `*`, `- [ ]`, `1.` e citações `>` continuam automaticamente ao apertar `Enter` (pressione `Enter` em um item vazio para encerrar a lista). Na prévia, caixas de tarefa `- [ ]` podem ser marcadas com um clique.
- **Estrutura de pastas (Cofre):** clique em `Pastas` (`Ctrl+B`) e escolha uma pasta do computador para navegar, filtrar e criar notas `.md` e subpastas.
- **Conexões e Grafo:** ligue uma nota à outra escrevendo `[[Nome da Nota]]`. Clique em `Grafo` (`Ctrl+G`) para explorar o mapa interativo de conexões (arraste nós, dê zoom com o scroll e clique em qualquer nó para abrir a nota).
- **Modos de concentração:**
  - **Modo Foco (`Ctrl+Shift+F`):** oculta barra superior, pastas, prévia e contadores, deixando na tela apenas o texto centralizado (com o parágrafo atual destacado) e o Daijiro no rodapé. Aperte `Esc` ou encoste o mouse na borda superior para sair.
  - **Modo Centro (`Ctrl+Shift+T`):** mantém a linha em que você está digitando alinhada no meio do monitor.
  - **Modo Hemingway (`Ctrl+Shift+H`):** bloqueia `Backspace`, `Delete` e recorte para escrever sem voltar atrás.
- **Personalização rápida:** escolha entre 6 fontes pixeladas (*Pixelify Sans*, *VT323*, *DotGothic16*, *Jersey 10*, *Silkscreen*, *Press Start 2P*) ou *JetBrains Mono* no menu do topo, ajuste o zoom com `Ctrl + Scroll` ou pinça no touchpad (`Ctrl+0` reseta), alterne o som 8-bit em `♪` e use `F11` para tela cheia.

### Atalhos principais

| Atalho | Ação |
| :--- | :--- |
| `Ctrl+N` / `Ctrl+O` | Novo documento / Abrir `.md` |
| `Ctrl+S` / `Ctrl+Shift+S` | Salvar / Salvar como |
| `Ctrl+E` | Exportar página `.html` estilizada |
| `Ctrl+B` | Abrir ou fechar painel de Pastas |
| `Ctrl+G` | Abrir ou fechar Grafo de Conexões |
| `Ctrl+1` / `Ctrl+2` / `Ctrl+3` | Escrever / Dividido / Prévia |
| `Ctrl+Shift+F` | Modo Foco (`Esc` sai) |
| `Ctrl+Shift+T` | Modo Centro (linha centralizada) |
| `Ctrl+Shift+H` | Modo Hemingway |
| `F11` | Alternar tela cheia |
| `Ctrl + Scroll` / `Ctrl++` / `Ctrl+-` / `Ctrl+0` | Zoom da fonte / Resetar zoom |

---

## Elementos técnicos

- **Stack principal:** **Rust** + **Tauri v2** com frontend estático em `dist/` (HTML, CSS e JavaScript puro, sem Node.js e sem frameworks externos), embarcado diretamente no binário final.
- **Backend nativo (`src-tauri/src/`):**
  - `main.rs`: define `WEBKIT_DISABLE_DMABUF_RENDERER=1` no Linux quando não configurado, garantindo estabilidade no WebKitGTK sob Wayland.
  - `lib.rs`: expõe comandos Tauri para leitura/escrita de arquivos e diálogos nativos via `rfd`, varredura recursiva de pastas do cofre, extração de links `[[wikilinks]]` e `[texto](nota.md)` em Rust puro para o grafo, controle de tela cheia e persistência de preferências via `serde_json` + `dirs`.
- **Frontend (`dist/`):**
  - `app.js`: controle do editor, cursor suavizado via medição por elemento espelho calibrado à altura da fonte (`0.94em`), preservação de `scrollTop` durante auto-expansão, listas automáticas e gerenciamento de estado.
  - `markdown.js`: parser Markdown 100% offline com suporte a títulos, tabelas, blocos de código, tarefas clicáveis, `[[wikilinks]]` e exportação HTML independente.
  - `graph.js`: visualização de grafo force-directed em `<canvas>` HTML5 com simulação de repulsão/mola, pan, zoom e seleção interativa.
  - `sound.js`: sintetizador 8-bit em tempo real usando a **Web Audio API** (ondas `square` e `triangle`, sem arquivos de áudio externos).
- **Persistência local:** as preferências do usuário (fonte, zoom, pasta do cofre, som e modos ativos) são salvas em `~/.local/share/daijiro-ink/preferences.json`.
- **Empacotamento e CI:** `.github/workflows/release.yml` compila e publica automaticamente `.pkg.tar.zst` (via `arch/PKGBUILD`), `.deb` e `.AppImage` a cada tag `v*`.

---

## Licença

Este projeto é distribuído sob a licença **GNU General Public License v3.0 (`GPL-3.0-only`)**.

Você tem liberdade para usar, estudar, modificar e redistribuir este software, desde que eventuais versões modificadas ou redistribuídas mantenham a mesma licença GPL-3.0 e os avisos de autoria. O texto completo da licença está disponível em [gnu.org/licenses/gpl-3.0.html](https://www.gnu.org/licenses/gpl-3.0.html).
