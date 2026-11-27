#!/bin/bash
# Installiert die Factory-Dateien für den Betrieb auf dem Mac (ersetzt das frühere Docker-Image).
# Nach jeder Änderung an Playbooks, Workflows oder image/ erneut ausführen.
#
#   sudo ./scripts/install-mac.sh
#
# - /usr/local/share/software-factory      Playbooks, Workflows, Werkzeuge, Matt Pococks Skills (root, nur lesbar)
# - /usr/local/libexec/software-factory    sf-job (root)
# - /etc/sudoers.d/software-factory        du darfst genau sf-job als factory-agent starten, ohne Passwort
set -euo pipefail

AGENT="${AGENT:-factory-agent}"
PREFIX=/usr/local/share/software-factory
LIBEXEC=/usr/local/libexec/software-factory
SUDOERS=/etc/sudoers.d/software-factory
# Matt Pococks Skills (github.com/mattpocock/skills, MIT-Lizenz), fester Stand für reproduzierbare Läufe
MATT_SKILLS_REF=d65391149dbb5fe76478e76fa8d5122b2aa5a70e

SRC="$(cd "$(dirname "$0")/.." && pwd)"
# Aus einem Ordner starten, den factory-agent lesen darf: sonst meldet jeder Aufruf als Agent getcwd-Fehler
cd /
[ "$(id -u)" -eq 0 ] || { echo "Bitte mit sudo ausführen: sudo $0"; exit 1; }
RUNNER="${SUDO_USER:?Bitte mit sudo aus deinem eigenen Konto aufrufen, nicht als root anmelden}"
id "$AGENT" >/dev/null 2>&1 || { echo "Nutzer $AGENT fehlt. Anlegen: sudo sysadminctl -addUser $AGENT -fullName \"Factory Agent\" -password -"; exit 1; }
AGENT_HOME=$(eval echo "~$AGENT")
RUNNER_HOME=$(eval echo "~$RUNNER")

echo "Factory-Dateien nach $PREFIX"
STAGE=$(mktemp -d /usr/local/sf-install.XXXXXX)
trap 'rm -rf "$STAGE"' EXIT
mkdir -p "$STAGE/bin" "$STAGE/skills"
cp "$SRC"/image/bin/* "$STAGE/bin/"
cp "$SRC/image/entrypoint.sh" "$SRC/image/improve.sh" "$STAGE/"
cp "$SRC/playbooks/factory.md" "$STAGE/playbook.md"
cp "$SRC/playbooks/improve.md" "$STAGE/improve.md"
cp -R "$SRC/workflows" "$STAGE/workflows"

echo "Matt Pococks Skills (Stand ${MATT_SKILLS_REF:0:7})"
git clone -q https://github.com/mattpocock/skills "$STAGE/mps"
git -C "$STAGE/mps" checkout -q "$MATT_SKILLS_REF"
mkdir -p "$STAGE/skills/global"
for d in "$STAGE"/mps/skills/engineering/*/ "$STAGE"/mps/skills/productivity/*/ "$STAGE"/mps/skills/misc/*/; do cp -R "$d" "$STAGE/skills/global/"; done
cp "$STAGE/mps/LICENSE" "$STAGE/skills/global/LICENSE-mattpocock-skills"
rm -rf "$STAGE/mps"

chown -R root:wheel "$STAGE"
chmod -R u=rwX,go=rX "$STAGE"
chmod 755 "$STAGE"/bin/* "$STAGE/entrypoint.sh" "$STAGE/improve.sh"
mkdir -p "$(dirname "$PREFIX")"
rm -rf "$PREFIX.old"; [ -d "$PREFIX" ] && mv "$PREFIX" "$PREFIX.old"
mv "$STAGE" "$PREFIX"; rm -rf "$PREFIX.old"
trap - EXIT

echo "sf-job nach $LIBEXEC"
mkdir -p "$LIBEXEC"
install -o root -g wheel -m 755 "$SRC/image/sf-job" "$LIBEXEC/sf-job"

echo "sudoers-Regel für $RUNNER"
TMP=$(mktemp)
printf '# Software Factory: %s darf sf-job als %s starten, sonst nichts\n%s ALL=(%s) NOPASSWD: %s/sf-job\n' "$RUNNER" "$AGENT" "$RUNNER" "$AGENT" "$LIBEXEC" > "$TMP"
visudo -cf "$TMP" >/dev/null
install -o root -g wheel -m 440 "$TMP" "$SUDOERS"; rm -f "$TMP"

echo "Job-Ordner von $AGENT"
sudo -u "$AGENT" -H mkdir -p "$AGENT_HOME/jobs"
chmod 755 "$AGENT_HOME/jobs"

echo
echo "Prüfung:"
ok()   { echo "  ✓ $*"; }
warn() { echo "  ! $*"; }
[ "$(stat -f %Lp "$RUNNER_HOME")" = "700" ] && ok "dein Home ist für andere Nutzer gesperrt" || warn "dein Home ist für andere lesbar: chmod 700 $RUNNER_HOME"
sudo -u "$RUNNER" -n sudo -n -H -u "$AGENT" "$LIBEXEC/sf-job" rm sf-selftest && ok "du kannst sf-job als $AGENT starten" || warn "sf-job lässt sich nicht als $AGENT starten"
sudo -u "$RUNNER" test -r "$AGENT_HOME/jobs" && ok "Job-Ordner für dich lesbar" || warn "$AGENT_HOME/jobs ist für dich nicht lesbar (Rechte von $AGENT_HOME prüfen)"
AGENT_PATH="$AGENT_HOME/.local/bin:$AGENT_HOME/.maestro/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
for t in claude gh jq git node maestro; do
  if sudo -u "$AGENT" -H env PATH="$AGENT_PATH" sh -c "command -v $t" >/dev/null 2>&1; then ok "$AGENT findet $t"
  else
    case "$t" in
      claude) warn "$AGENT hat kein Claude Code: sudo -u $AGENT -H bash -c 'cd ~ && curl -fsSL https://claude.ai/install.sh | bash'" ;;
      maestro) warn "$AGENT hat kein Maestro (für die Abnahme von Apps): sudo -u $AGENT -H bash -c 'cd ~ && curl -fsSL https://get.maestro.mobile.dev | bash'" ;;
      *) warn "$AGENT findet $t nicht: brew install $t" ;;
    esac
  fi
done
ls /opt/homebrew/opt/openjdk*/libexec/openjdk.jdk/Contents/Home/bin/java >/dev/null 2>&1 || /usr/libexec/java_home >/dev/null 2>&1 \
  && ok "Java für Maestro vorhanden" || warn "Java fehlt (für Maestro): brew install openjdk@17"
[ -f "$AGENT_HOME/.factory-tools/playwright/node_modules/playwright/package.json" ] \
  && ok "$AGENT hat Playwright (Web-Apps)" || warn "Playwright für $AGENT fehlt (für Web-Apps): sudo ./scripts/install-agent-playwright.sh"
[ -x "$AGENT_HOME/flutter/bin/flutter" ] && [ -x "$AGENT_HOME/Library/Android/sdk/emulator/emulator" ] \
  && ok "$AGENT hat Flutter und Android-SDK" || warn "Flutter/Android für $AGENT fehlen (nur für solche Projekte nötig): sudo ./scripts/install-agent-mobile.sh"
sudo -u "$AGENT" -H xcodebuild -version >/dev/null 2>&1 && ok "$AGENT kann Xcode benutzen" || warn "$AGENT kann xcodebuild nicht ausführen (Xcode-Lizenz bestätigt? sudo xcodebuild -license accept)"
command -v bun >/dev/null 2>&1 || [ -x "$RUNNER_HOME/.bun/bin/bun" ] && ok "bun für den Runner vorhanden" || warn "bun fehlt (für den Runner): brew install oven-sh/bun/bun"
echo
echo "Fertig."
