#!/bin/sh
# Znovu sestaví knihovny ve složce knihovny/ z npm (potřebuje node a přístup k registru).
set -e
cd "$(dirname "$0")"; KAM="$(pwd)/../knihovny"; T="$(mktemp -d)"; cp -r knihovny-src "$T/src"; cd "$T"
npm init -y >/dev/null; npm i --silent polygon-clipping@0.15.7 earcut@3.0.2 three@0.187.0 jspdf@4.2.1 esbuild
B="npx esbuild --bundle --format=esm --minify --target=safari15 --legal-comments=none"
$B src/three-vstup.js --outfile="$KAM/three.mjs"
$B src/pc.js --outfile="$KAM/polygon-clipping.mjs"
$B src/ec.js --outfile="$KAM/earcut.mjs"
$B src/pdf.js --external:html2canvas --external:dompurify --external:canvg --outfile="$KAM/jspdf.mjs"
