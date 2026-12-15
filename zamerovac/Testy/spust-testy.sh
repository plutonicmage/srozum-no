#!/usr/bin/env bash
# Přeloží výpočetní jádro aplikace (Core) spolu s testy a spustí je.
# Potřebuje Swift (Mac s Xcode, nebo Swift pro Linux). Proměnná SWIFTC může ukázat na překladač.
set -euo pipefail
cd "$(dirname "$0")/.."
SWIFTC="${SWIFTC:-swiftc}"
OUT="$(mktemp -d)"
"$SWIFTC" -O Zamerovac.swiftpm/Core/*.swift Testy/main.swift -o "$OUT/testy"
"$OUT/testy"
