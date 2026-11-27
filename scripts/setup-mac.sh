#!/bin/bash
# Richtet die Software Factory auf deinem Mac ein, in einem Durchgang. Mehrfach ausführen ist ok:
# Erledigtes wird übersprungen. Läuft unter deinem Nutzer und fragt nach dem Passwort, wo sudo nötig ist.
#
#   ./scripts/setup-mac.sh              Grundausstattung (Web mit Playwright, iOS)
#   ./scripts/setup-mac.sh --mobile     zusätzlich Flutter und Android-SDK für den Agenten (~10 GB)
#
# Danach: Repo anbinden (./scripts/add-repo.sh besitzer/repo) und "factory start".
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
AGENT="${AGENT:-factory-agent}"
CONF_DIR="$HOME/.config/software-factory"
CONF="$CONF_DIR/config.json"
MOBILE=0; [ "${1:-}" = "--mobile" ] && MOBILE=1

say()  { printf "\n\033[1m▶ %s\033[0m\n" "$*"; }
ok()   { echo "  ✓ $*"; }
todo() { echo "  • $*"; TODO+=("$*"); }
TODO=()

[ "$(uname)" = Darwin ] || { echo "Dieses Skript ist für macOS."; exit 1; }
[ "$(id -u)" -ne 0 ] || { echo "Bitte als dein normaler Nutzer starten, nicht mit sudo."; exit 1; }

say "Xcode und Homebrew"
xcodebuild -version >/dev/null 2>&1 || { echo "  Xcode fehlt oder ist nicht eingerichtet: Xcode aus dem App Store installieren, einmal öffnen, dann: sudo xcodebuild -license accept"; exit 1; }
ok "$(xcodebuild -version | head -1)"
command -v brew >/dev/null || { echo "  Homebrew fehlt: https://brew.sh"; exit 1; }
ok "Homebrew"

say "Werkzeuge (Homebrew)"
need=()
for f in gh jq git node openjdk@17; do brew list --formula "$f" >/dev/null 2>&1 || need+=("$f"); done
command -v bun >/dev/null || [ -x "$HOME/.bun/bin/bun" ] || need+=("oven-sh/bun/bun")
if [ ${#need[@]} -gt 0 ]; then brew install "${need[@]}"; fi
ok "gh, jq, git, node, Java 17, bun"

say "Nutzer $AGENT (führt die Jobs aus, ohne Admin-Rechte)"
if id "$AGENT" >/dev/null 2>&1; then ok "vorhanden"
else
  # Zufälliges Passwort: Niemand meldet sich als Agent an, die Jobs starten über sudo
  sudo sysadminctl -addUser "$AGENT" -fullName "Factory Agent" -password "$(openssl rand -base64 24)" >/dev/null 2>&1 || true
  id "$AGENT" >/dev/null 2>&1 || { echo "  Nutzer ließ sich nicht anlegen. Von Hand: sudo sysadminctl -addUser $AGENT -fullName \"Factory Agent\" -password -"; exit 1; }
  sudo dscl . create "/Users/$AGENT" IsHidden 1   # nicht im Anmeldefenster anzeigen
  ok "angelegt (im Anmeldefenster ausgeblendet)"
fi
chmod 700 "$HOME"
ok "dein Home ist für andere Nutzer gesperrt"

say "Claude Code und Maestro für $AGENT"
as_agent() { (cd / && sudo -u "$AGENT" -H bash -c "cd ~ && $1"); }   # von / aus: dein Home ist für den Agenten gesperrt
if as_agent 'test -x ~/.local/bin/claude'; then ok "Claude Code vorhanden"
else as_agent 'curl -fsSL https://claude.ai/install.sh | bash' >/dev/null && ok "Claude Code installiert"; fi
if as_agent 'test -x ~/.maestro/bin/maestro'; then ok "Maestro vorhanden"
else as_agent 'curl -fsSL https://get.maestro.mobile.dev | bash' >/dev/null && ok "Maestro installiert"; fi
as_agent 'test -x ~/.local/bin/claude' || todo "Claude Code für $AGENT fehlt: sudo -u $AGENT -H bash -c 'cd ~ && curl -fsSL https://claude.ai/install.sh | bash'"
as_agent 'test -x ~/.maestro/bin/maestro' || todo "Maestro für $AGENT fehlt: sudo -u $AGENT -H bash -c 'cd ~ && curl -fsSL https://get.maestro.mobile.dev | bash'"

say "Factory-Dateien installieren"
sudo "$ROOT/scripts/install-mac.sh" | sed -n '/Prüfung:/,$p'

say "Playwright mit Chromium für $AGENT (Web-Apps)"
sudo "$ROOT/scripts/install-agent-playwright.sh" || todo "Playwright für $AGENT: sudo $ROOT/scripts/install-agent-playwright.sh"

if [ "$MOBILE" = 1 ]; then
  say "Flutter und Android-SDK für $AGENT"
  sudo "$ROOT/scripts/install-agent-mobile.sh"
fi

say "Konfiguration ($CONF)"
mkdir -p "$CONF_DIR"; chmod 700 "$CONF_DIR"
if [ -f "$CONF" ]; then ok "vorhanden"
else cp "$ROOT/factory.config.example.json" "$CONF"; ok "Vorlage angelegt"; fi
chmod 600 "$CONF"

say "Befehl factory"
BIN="$(brew --prefix)/bin"
ln -sf "$ROOT/scripts/factory" "$BIN/factory"
ok "$BIN/factory → $ROOT/scripts/factory"

say "GitHub-Login"
if ! gh auth status >/dev/null 2>&1; then gh auth login -s project
elif ! gh auth status 2>&1 | grep -q "'project'"; then gh auth refresh -s project
fi
gh auth status >/dev/null 2>&1 && ok "angemeldet als $(gh api user --jq .login)" || todo "GitHub-Login: gh auth login -s project"

say "Claude-Login (Schlüsselbund)"
if security find-generic-password -s software-factory -a claude-code-oauth >/dev/null 2>&1 \
  || security find-generic-password -s software-factory -a anthropic-api-key >/dev/null 2>&1; then ok "vorhanden"
else
  echo "  Token erzeugen: in einem anderen Terminal \"claude setup-token\" ausführen und den Token hier einfügen."
  "$ROOT/scripts/factory" token || todo "Claude-Login: factory token"
fi

say "Projekte"
if jq -e '.repos | map(select(. != "DEIN-GITHUB-NAME/dein-repo")) | length > 0' "$CONF" >/dev/null; then
  ok "$(jq -r '.repos | join(", ")' "$CONF")"
else todo "Repo anbinden: $ROOT/scripts/add-repo.sh besitzer/repo"; fi

echo
if [ ${#TODO[@]} -eq 0 ]; then
  "$ROOT/scripts/factory" start
  say "Fertig. Die Factory läuft und startet bei jeder Anmeldung automatisch."
  echo "  Status: factory status · Log: factory logs · Hilfe: factory"
else
  say "Eingerichtet. Bevor die Factory startet, fehlt noch:"
  for t in "${TODO[@]}"; do echo "  • $t"; done
  echo "  Danach: factory start"
fi
