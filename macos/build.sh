#!/bin/bash
# Gera o Controle.app e instala em /Applications (sem deixar uma segunda cópia na pasta do projeto): exporta a tela do app para web, compila a janela nativa e junta tudo.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${1:-macos/build/Controle.app}"
npx expo export --platform web --output-dir macos/build/web >/dev/null
rm -rf "$OUT"
mkdir -p "$OUT/Contents/MacOS" "$OUT/Contents/Resources"
swiftc -O -swift-version 5 macos/main.swift -o "$OUT/Contents/MacOS/Controle" -framework AppKit -framework WebKit
cp macos/Info.plist "$OUT/Contents/Info.plist"
cp -R macos/build/web "$OUT/Contents/Resources/web"
cp -R macos/*.lproj "$OUT/Contents/Resources/"
ICONSET=macos/build/AppIcon.iconset
rm -rf "$ICONSET" && mkdir -p "$ICONSET"
for s in 16 32 128 256 512; do
  sips -z $s $s assets/icon-mac.png --out "$ICONSET/icon_${s}x${s}.png" >/dev/null
  sips -z $((s*2)) $((s*2)) assets/icon-mac.png --out "$ICONSET/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET" -o "$OUT/Contents/Resources/AppIcon.icns"
codesign --force --deep -s - "$OUT" 2>/dev/null
# A cópia de trabalho sai da pasta do projeto, senão o macOS lista dois "Controle".
if [ "$OUT" = "macos/build/Controle.app" ]; then
  # Aro.app é o nome antigo do mesmo app.
  rm -rf /Applications/Controle.app /Applications/Aro.app
  mv "$OUT" /Applications/Controle.app
  OUT=/Applications/Controle.app
fi
echo "pronto: $OUT"
