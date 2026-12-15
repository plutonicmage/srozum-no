#!/usr/bin/env bash
# Vytvoří ukázkový výkres a exportuje ho do DXF a DWG (ověření v CAD programech).
set -euo pipefail
cd "$(dirname "$0")/.."
SWIFTC="${SWIFTC:-swiftc}"
OUT_DIR="${1:-.}"
BIN="$(mktemp -d)"
"$SWIFTC" -O Zamerovac.swiftpm/Core/*.swift Testy/Vzor/main.swift -o "$BIN/vzor"
"$BIN/vzor" "$OUT_DIR"
