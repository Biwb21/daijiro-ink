#!/usr/bin/env bash
set -euo pipefail

BIN_PATH="src-tauri/target/release/daijiro-ink"
if [ ! -f "$BIN_PATH" ]; then
  echo "Compilando Daijiro Ink em modo release..."
  cargo build --release --manifest-path src-tauri/Cargo.toml
fi

mkdir -p "$HOME/.local/bin" "$HOME/.local/share/applications" "$HOME/.local/share/icons/hicolor/256x256/apps"
cp "$BIN_PATH" "$HOME/.local/bin/daijiro-ink"
cp "src-tauri/icons/icon.png" "$HOME/.local/share/icons/hicolor/256x256/apps/daijiro-ink.png"

cat <<DESKTOP > "$HOME/.local/share/applications/daijiro-ink.desktop"
[Desktop Entry]
Name=Daijiro Ink
Comment=Editor Markdown minimalista com a identidade visual do Daijiro Desk
Exec=$HOME/.local/bin/daijiro-ink %F
Icon=daijiro-ink
Terminal=false
Type=Application
Categories=Office;TextEditor;Utility;
MimeType=text/markdown;text/plain;
DESKTOP

echo "Daijiro Ink instalado em ~/.local/bin/daijiro-ink"
