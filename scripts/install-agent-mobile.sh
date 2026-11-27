#!/bin/bash
# Richtet Flutter und ein schlankes Android-SDK für factory-agent ein (in dessen Home, getrennt von deinen).
# Einmalig und bei Updates ausführen:
#
#   sudo ./scripts/install-agent-mobile.sh
#
# - Flutter: Kopie deiner Installation (~/flutter), damit der Agent dieselbe Version nutzt. Andere Quelle: FLUTTER_SOURCE=/pfad
# - Android-SDK: platform-tools, emulator, platforms;android-$API, build-tools, ein arm64-System-Image (ohne Play Store)
# - Gradle ohne Daemon und Kotlin-Compiler im Prozess: keine Hintergrundprozesse, die nach dem Job Speicher belegen
# Platzbedarf etwa 8–12 GB (Flutter ~4 GB, SDK ~4 GB, dazu Gradle- und Pub-Caches, die mit den Projekten wachsen).
set -euo pipefail

AGENT="${AGENT:-factory-agent}"
API="${API:-36}"
BUILD_TOOLS="${BUILD_TOOLS:-36.0.0}"
IMAGE="${IMAGE:-system-images;android-$API;google_apis;arm64-v8a}"
MIN_FREE_GB="${MIN_FREE_GB:-15}"

[ "$(id -u)" -eq 0 ] || { echo "Bitte mit sudo ausführen: sudo $0"; exit 1; }
# Aus einem Ordner starten, den factory-agent lesen darf: sonst meldet jeder Aufruf als Agent getcwd-Fehler
cd /
RUNNER="${SUDO_USER:?Bitte mit sudo aus deinem eigenen Konto aufrufen}"
id "$AGENT" >/dev/null 2>&1 || { echo "Nutzer $AGENT fehlt"; exit 1; }
AGENT_HOME=$(eval echo "~$AGENT")
RUNNER_HOME=$(eval echo "~$RUNNER")
FLUTTER_SOURCE="${FLUTTER_SOURCE:-$RUNNER_HOME/flutter}"
SDK="$AGENT_HOME/Library/Android/sdk"
cd "$AGENT_HOME"   # nie aus einem Ordner arbeiten, den der Agent nicht lesen darf

as_agent() { sudo -u "$AGENT" -H env HOME="$AGENT_HOME" JAVA_HOME="$JAVA_HOME" ANDROID_HOME="$SDK" ANDROID_SDK_ROOT="$SDK" \
  PATH="$AGENT_HOME/flutter/bin:$SDK/cmdline-tools/latest/bin:$SDK/platform-tools:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin" "$@"; }

FREE_GB=$(df -g / | awk 'NR == 2 { print $4 }')
echo "Freier Speicher: ${FREE_GB} GB"
[ "$FREE_GB" -ge "$MIN_FREE_GB" ] || { echo "Weniger als $MIN_FREE_GB GB frei, Abbruch (MIN_FREE_GB=… zum Übersteuern)."; exit 1; }

JAVA_HOME=""
for jdk in /opt/homebrew/opt/openjdk@17 /opt/homebrew/opt/openjdk@21 /opt/homebrew/opt/openjdk; do
  [ -x "$jdk/libexec/openjdk.jdk/Contents/Home/bin/java" ] && { JAVA_HOME="$jdk/libexec/openjdk.jdk/Contents/Home"; break; }
done
[ -n "$JAVA_HOME" ] || { echo "Kein JDK gefunden: brew install openjdk@17"; exit 1; }
echo "Java: $JAVA_HOME"

echo
echo "== Flutter aus $FLUTTER_SOURCE"
[ -x "$FLUTTER_SOURCE/bin/flutter" ] || { echo "Keine Flutter-Installation unter $FLUTTER_SOURCE (FLUTTER_SOURCE=… setzen)"; exit 1; }
rsync -a --delete "$FLUTTER_SOURCE/" "$AGENT_HOME/flutter/"
chown -R "$AGENT":staff "$AGENT_HOME/flutter"
as_agent git config --global --add safe.directory "$AGENT_HOME/flutter" 2>/dev/null || true
as_agent flutter --disable-analytics >/dev/null 2>&1 || true
as_agent flutter config --no-analytics --android-sdk "$SDK" --jdk-dir "$JAVA_HOME" >/dev/null

echo
echo "== Android-SDK nach $SDK"
# Reste früherer Läufe, die root gehören könnten: nur der eigene Android-Ordner
[ -d "$AGENT_HOME/Library/Android" ] && chown -R "$AGENT":staff "$AGENT_HOME/Library/Android"
if [ ! -x "$SDK/cmdline-tools/latest/bin/sdkmanager" ]; then
  SRC=""
  for c in "$RUNNER_HOME/Library/Android/sdk/cmdline-tools/latest" /opt/homebrew/share/android-commandlinetools/cmdline-tools/latest; do
    [ -x "$c/bin/sdkmanager" ] && { SRC="$c"; break; }
  done
  [ -n "$SRC" ] || { echo "Keine Android-Kommandozeilenwerkzeuge gefunden: brew install --cask android-commandlinetools"; exit 1; }
  # Ordner als Agent anlegen, dann nur den Inhalt von cmdline-tools übernehmen (nie den ganzen Library-Ordner anfassen:
  # dort liegen von macOS geschützte Ordner)
  as_agent mkdir -p "$SDK/cmdline-tools/latest"
  rsync -a "$SRC/" "$SDK/cmdline-tools/latest/"
  chown -R "$AGENT":staff "$SDK/cmdline-tools"
fi
yes | as_agent sdkmanager --sdk_root="$SDK" --licenses >/dev/null 2>&1 || true
as_agent sdkmanager --sdk_root="$SDK" --install "cmdline-tools;latest" "platform-tools" "emulator" \
  "platforms;android-$API" "build-tools;$BUILD_TOOLS" "$IMAGE" | grep -vE '^\[=*' || true
yes | as_agent sdkmanager --sdk_root="$SDK" --licenses >/dev/null 2>&1 || true

echo
echo "== Gradle-Einstellungen des Agenten"
as_agent mkdir -p "$AGENT_HOME/.gradle"
as_agent tee "$AGENT_HOME/.gradle/gradle.properties" >/dev/null <<'EOF'
# Software Factory: keine Daemons, die nach einem Job weiterlaufen und Speicher belegen
org.gradle.daemon=false
kotlin.compiler.execution.strategy=in-process
org.gradle.jvmargs=-Xmx3g -XX:+UseParallelGC
EOF

echo
echo "Prüfung:"
ok()   { echo "  ✓ $*"; }
warn() { echo "  ! $*"; }
V=$(as_agent flutter --version --machine 2>/dev/null | jq -r '.frameworkVersion // empty' || true)
[ -n "$V" ] && ok "Flutter $V" || warn "flutter startet nicht für $AGENT"
as_agent "$SDK/platform-tools/adb" version >/dev/null 2>&1 && ok "adb" || warn "adb fehlt"
as_agent "$SDK/emulator/emulator" -version >/dev/null 2>&1 && ok "Emulator" || warn "Emulator fehlt"
ls -d "$SDK/system-images/android-$API/"*/arm64-v8a >/dev/null 2>&1 && ok "System-Image android-$API" || warn "System-Image $IMAGE fehlt (sdkmanager --list zeigt verfügbare)"
as_agent flutter doctor 2>&1 | grep -E '^\[' | sed 's/^/    /' || true
echo
echo "Belegt: Flutter $(du -sh "$AGENT_HOME/flutter" | cut -f1), Android-SDK $(du -sh "$SDK" | cut -f1). Frei: $(df -h / | awk 'NR == 2 { print $4 }')"
