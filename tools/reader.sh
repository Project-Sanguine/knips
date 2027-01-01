#!/usr/bin/env bash
# Builds the host's page reader as WebAssembly: tools/reader.sh FILE.wasm
set -euo pipefail
file=$(realpath "$1")
cd "$(dirname "$(realpath "$0")")/../host"
blood build knips.read --target wasm32-unknown-unknown --emit cdylib --release --opt 3 --lto full --frozen -o "$file"
