#!/usr/bin/env bash
# Serve the landing as static files for Playwright: the repo root, or SERVE_ROOT
# (CI sets it to dist/ so the tests check exactly what gets deployed).
cd "${SERVE_ROOT:-$(dirname "$0")/..}" && exec python3 -m http.server "${PORT:-4173}" --bind 127.0.0.1
