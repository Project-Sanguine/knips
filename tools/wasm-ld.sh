#!/usr/bin/env bash
# The linker for WebAssembly. The browser provides the functions that are missing (host/browser.blood).
exec wasm-ld --allow-undefined "$@"
