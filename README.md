# Daijiro Ink

Editor de texto Markdown minimalista em **Rust + Tauri v2**, unindo a escrita sem distrações do **Apostrophe**, estrutura de pastas e grafo de conexões estilo **Obsidian** e a identidade visual monocromática 8-bit do **Daijiro Desk**.

## Recursos
- **Modo Foco absoluto (`Ctrl+Shift+F`):** oculta barra superior, pastas, prévia e contadores, deixando na tela apenas o texto centralizado (com o parágrafo atual destacado) e o Daijiro no rodapé. Aperte `Esc` ou passe o mouse no topo para sair.
- **Estrutura de pastas + Grafo (`Ctrl+B` e `Ctrl+G`):** abra qualquer pasta como cofre de notas `.md`, conecte ideias com `[[Nome da Nota]]` e visualize o mapa interativo de conexões.
- **Escrita fluida:** cursor suavizado calibrado à altura da fonte, listas automáticas ao apertar `Enter` (bullets, `- [ ]`, numeradas e citações), Modo Centro (`Ctrl+Shift+T`), Modo Hemingway (`Ctrl+Shift+H`) e tela cheia (`F11`).
- **Identidade Daijiro Desk:** paleta escura + creme e-ink, 6 fontes pixeladas + `JetBrains Mono`, zoom por `Ctrl + Scroll` ou pinça no touchpad, som 8-bit offline ao apertar `Enter` e ícone oficial do Daijiro no rodapé.

## Instalação (Releases do GitHub)
Baixe o instalador da última release na aba **Releases**:
- **CachyOS / Arch Linux:** `sudo pacman -U daijiro-ink-*.pkg.tar.zst`
- **Ubuntu / Debian:** `sudo apt install ./daijiro-ink_*.deb`
- **Universal Linux:** dê permissão de execução ao `.AppImage` (`chmod +x *.AppImage`) e execute.

## Compilar localmente (sem Node.js)
```bash
# CachyOS / Arch Linux
sudo pacman -S --needed webkit2gtk-4.1 gtk3 base-devel
cargo run --release --manifest-path src-tauri/Cargo.toml
```

Para instalar no menu de aplicativos localmente:
```bash
cargo build --release --manifest-path src-tauri/Cargo.toml
./install-linux.sh
```

## Publicar no GitHub com releases automáticas
```bash
git init
git add .
git commit -m "feat: Daijiro Ink v0.4.0"
gh repo create daijiro-ink --public --source=. --remote=origin --push
git tag v0.4.0
git push origin v0.4.0
```
Ao enviar qualquer tag `v*`, o workflow `.github/workflows/release.yml` compila e publica automaticamente `.pkg.tar.zst`, `.deb` e `.AppImage` na aba **Releases**.

## Licença
Distribuído sob a licença **GPL-3.0-only**.
