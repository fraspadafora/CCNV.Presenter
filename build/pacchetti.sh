#!/bin/bash
# Crea i pacchetti di Proietta per Windows (x64) e Mac (Apple Silicon).
# Uso: cd build && npm install && ./pacchetti.sh
set -e
cd "$(dirname "$0")"
VER=$(node -p "require('../boot/package.json').version")
rm -rf ../stage ../dist && mkdir -p ../stage ../dist
cp ../boot/main.js ../boot/package.json ../stage/
for t in "win32 x64" "darwin arm64"; do
  set -- $t
  npx electron-packager ../stage Proietta --platform=$1 --arch=$2 --electron-version=45.2.1 \
    --app-bundle-id=it.proietta.regia --app-version=$VER --no-asar --out=../dist --overwrite
done
# il codice sta nella cartella "programma" accanto all'applicazione, così si aggiorna senza reinstallare
cd ../dist
mkdir -p win/Proietta mac/Proietta
cp -r Proietta-win32-x64/. win/Proietta/ && cp -r ../programma win/Proietta/programma
cp -r Proietta-darwin-arm64/Proietta.app mac/Proietta/ && cp -r ../programma mac/Proietta/programma && rm -rf mac/Proietta/programma/ort   # il calcolo della strofa è solo per Windows
(cd win && zip -r -q -X ../Proietta-$VER-Windows.zip Proietta)
(cd mac && tar czf ../Proietta-$VER-Mac.tar.gz Proietta)
(cd .. && zip -r -q -X dist/Proietta-$VER-aggiornamento.zip programma)
ls -la *.zip *.tar.gz
