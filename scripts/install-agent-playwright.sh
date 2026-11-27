#!/bin/bash
# Installiert Playwright mit Chromium für factory-agent: für Screenshots von Web-Apps (factory-screenshot)
# und für die Abnahme im Browser. Rund 300 MB. Mehrfach ausführen ist ok.
#
#   sudo ./scripts/install-agent-playwright.sh
#
# Ziel: ~factory-agent/.factory-tools/playwright (Paket) und ~factory-agent/Library/Caches/ms-playwright (Browser).
# sf-job setzt NODE_PATH auf das Paket. Bringt ein Repo eigenes Playwright mit, gilt dessen Version.
set -euo pipefail

AGENT="${AGENT:-factory-agent}"
VERSION="${PLAYWRIGHT_VERSION:-1.65.1}"   # fester Stand für reproduzierbare Läufe
[ "$(id -u)" -eq 0 ] || { echo "Bitte mit sudo ausführen: sudo $0"; exit 1; }
id "$AGENT" >/dev/null 2>&1 || { echo "Nutzer $AGENT fehlt (./scripts/setup-mac.sh legt ihn an)"; exit 1; }
# Aus einem Ordner starten, den factory-agent lesen darf: sonst meldet jeder Aufruf als Agent getcwd-Fehler
cd /

as_agent() { sudo -u "$AGENT" -H env PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin" bash -c "cd ~ && $1"; }
as_agent 'command -v node >/dev/null' || { echo "node fehlt: brew install node"; exit 1; }

AGENT_HOME=$(eval echo "~$AGENT")
DIR="$AGENT_HOME/.factory-tools/playwright"
if as_agent "[ \"\$(node -p 'require(\"$DIR/node_modules/playwright/package.json\").version' 2>/dev/null)\" = $VERSION ]"; then
  echo "  ✓ Playwright $VERSION vorhanden"
else
  echo "Playwright $VERSION installieren"
  as_agent "mkdir -p $DIR && cd $DIR && { [ -f package.json ] || echo '{\"private\":true}' > package.json; } && npm install --no-audit --no-fund --silent playwright@$VERSION"
fi
echo "Chromium für Playwright"
as_agent "cd $DIR && ./node_modules/.bin/playwright install chromium >/dev/null"

# Prüfen: eine Seite rendern, ohne Netzwerk
as_agent "cd /tmp && NODE_PATH=$DIR/node_modules node -e '
const { chromium } = require(\"playwright\");
(async () => { const b = await chromium.launch(); const p = await b.newPage(); await p.setContent(\"<h1>ok</h1>\");
  const t = await p.textContent(\"h1\"); await b.close(); if (t !== \"ok\") process.exit(1); })().catch(e => { console.error(e.message); process.exit(1); });
'" && echo "  ✓ Chromium startet als $AGENT" || { echo "  ! Chromium startet nicht als $AGENT"; exit 1; }
