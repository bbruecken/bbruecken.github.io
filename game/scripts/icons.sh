#!/bin/sh
# Draws the app icons in host/ from host/icon.svg with headless Chrome. Run from game/.
set -e
SRC="$PWD/host/icon.svg"
OUT="$PWD/play/MotoX Host.app/Contents/Resources"
TMP=$(mktemp -d)
shot() { # size, picture width, name
  printf '<body style="margin:0;background:#16191d;display:grid;place-items:center;height:100vh"><img src="file://%s" width=%s>' "$SRC" "$2" > "$TMP/p.html"
  google-chrome --headless=new --no-sandbox --disable-gpu --hide-scrollbars --window-size="$1,$1" \
    --screenshot="$OUT/$3" "file://$TMP/p.html" > /dev/null 2>&1
}
shot 192 192 icon-192.png
shot 512 512 icon-512.png
# Maskable: the picture stays inside the middle 80% that any mask keeps.
shot 512 400 icon-maskable.png
shot 180 180 apple-touch-icon.png
rm -r "$TMP"
