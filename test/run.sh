#!/usr/bin/env bash
# Rules coach — everything, from a clean checkout.
#
#   pip install pikepdf        # once
#   bash test/run.sh
#
# Generates the test rulebooks (test/pdfs/, gitignored — never commit a real
# one), serves the repo, and runs both suites on an emulated iPhone SE.
# Screenshots land in test/shots/.
set -euo pipefail
cd "$(dirname "$0")/.."

PORT="${RC_PORT:-8755}"
export RC_URL="http://localhost:$PORT"

echo "== syntax"
node --check rules/pdftext.js
node --check rules/sw.js
node -e '
const fs=require("fs");
const m=/<script>\n([\s\S]*?)\n<\/script>/.exec(fs.readFileSync("rules/index.html","utf8"));
if(!m){console.error("no inline script found");process.exit(1)}
fs.writeFileSync("/tmp/rc-app.js",m[1]);
'
node --check /tmp/rc-app.js
# iOS 15 cannot parse a look-behind, and the whole script then fails to load
if grep -n '(?<[=!]' rules/*.js rules/index.html; then
  echo "look-behind found — an iPhone SE 1st gen will not load this"; exit 1
fi
echo "   ok"

echo "== test rulebooks"
node test/make-rulebooks.js
python3 test/make-rulebooks.py

echo "== serving on $PORT"
python3 -m http.server "$PORT" >/dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null || true' EXIT
sleep 1.5

node test/app.test.js
node test/edges.test.js
