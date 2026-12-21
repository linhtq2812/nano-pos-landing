#!/usr/bin/env bash
# Copies the public files of the landing into dist/ (what Cloudflare serves).
# An allowlist, not a denylist: tools/ holds the local demo account and tests/
# is not for visitors, so a new top-level file is private until listed here.
#
# SITE_URL (optional, e.g. https://nanopos.vn, no trailing slash): makes
# og:image absolute and adds og:url, which Zalo/Facebook need for a preview.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
out="$root/dist"
rm -rf "$out"
mkdir -p "$out"
cd "$root"
cp index.html privacy.html guide.html site-config.js favicon.svg apple-touch-icon.png _headers "$out/"
cp -R assets "$out/assets"

if [ -n "${SITE_URL:-}" ]; then
  case "$SITE_URL" in
    https://*) ;;
    *) echo "SITE_URL must start with https://" >&2; exit 1 ;;
  esac
  url="${SITE_URL%/}"
  python3 - "$out/index.html" "$url" <<'PY'
import sys
path, url = sys.argv[1], sys.argv[2]
s = open(path, encoding="utf-8").read()
old = '<meta property="og:image" content="assets/og.png">'
if s.count(old) != 1:
    sys.exit("og:image tag not found exactly once in index.html")
s = s.replace(old, f'<meta property="og:url" content="{url}/">\n<meta property="og:image" content="{url}/assets/og.png">')
open(path, "w", encoding="utf-8").write(s)
PY
fi

for f in index.html privacy.html guide.html site-config.js assets/og.png _headers; do
  test -f "$out/$f" || { echo "dist/$f missing" >&2; exit 1; }
done
echo "dist/ ready ($(find "$out" -type f | wc -l) files)"
