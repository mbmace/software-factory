#!/bin/bash
# Startet den Runner. Wird von launchd aufgerufen (LaunchAgent, siehe "factory start"), kann aber auch direkt laufen.
#
# Der Claude-Login liegt im Schlüsselbund, nie in einer Datei:
#   Dienst "software-factory", Konto "claude-code-oauth" (Abo, aus "claude setup-token") oder "anthropic-api-key".
#   Speichern mit: factory token
# Solange der Runner läuft, verhindert caffeinate den Ruhezustand bei Untätigkeit (nicht bei zugeklapptem Akku-Betrieb).
# Abschalten: FACTORY_KEEP_AWAKE=0 in ~/.config/software-factory/env
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
[ -f "$HOME/.config/software-factory/env" ] && . "$HOME/.config/software-factory/env"
# launchd startet mit einem minimalen PATH: Homebrew und bun ergänzen
export PATH="$HOME/.bun/bin:/opt/homebrew/bin:/usr/local/bin:${PATH:-/usr/bin:/bin:/usr/sbin:/sbin}"
SECURITY="${SF_SECURITY:-security}"   # in Tests ersetzbar
BUN="${SF_BUN:-$(command -v bun || true)}"

secret() { "$SECURITY" find-generic-password -s software-factory -a "$1" -w 2>/dev/null || true; }
if [ -z "${CLAUDE_CODE_OAUTH_TOKEN:-}" ] && [ -z "${ANTHROPIC_API_KEY:-}" ]; then
  T=$(secret claude-code-oauth)
  if [ -n "$T" ]; then export CLAUDE_CODE_OAUTH_TOKEN="$T"
  else
    K=$(secret anthropic-api-key)
    if [ -n "$K" ]; then export ANTHROPIC_API_KEY="$K"; fi
  fi
  unset T K
fi
# Ohne Login startet der Runner trotzdem und meldet config:error im Log. So sieht man den Grund in "factory logs".

[ -n "$BUN" ] || { echo "bun fehlt: brew install oven-sh/bun/bun" >&2; exit 1; }
cd "$ROOT"
if [ "${FACTORY_KEEP_AWAKE:-1}" = 1 ] && command -v caffeinate >/dev/null; then
  exec caffeinate -i "$BUN" run "$ROOT/runner/main.ts"
fi
exec "$BUN" run "$ROOT/runner/main.ts"
