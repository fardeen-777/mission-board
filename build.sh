#!/bin/sh
# Builds the single-file app. GitHub Pages serves index.html, so commit the result.
# Run from the repository root:  sh build.sh
set -e
cd "$(dirname "$0")"
cat src/01_head.html src/02_core.js src/03_assessment_rubric.js src/04_api.js src/05_state_shell.js \
    src/06_assessment_view.js src/07_views.js src/08_events.js > index.html
for f in src/0[2-8]*.js; do
  sed -e '1{/^<script>$/d}' -e '/^<\/script>$/d' -e '/^<\/body>$/d' -e '/^<\/html>$/d' "$f" > /tmp/_chk.js
  node --check /tmp/_chk.js || { echo "Syntax error in $f"; exit 1; }
done
echo "index.html built ($(wc -c < index.html) bytes)"
