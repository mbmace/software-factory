#!/usr/bin/env bash
# Startet einen Factory-Job: Repo holen, Branch auschecken, Claude Code mit Playbook laufen lassen.
# Läuft als Nutzer factory-agent, gestartet von sf-job.
# Erwartet: REPO, ISSUE, BRANCH, MODEL, WORKFLOW, GH_TOKEN, CLAUDE_CODE_OAUTH_TOKEN (oder ANTHROPIC_API_KEY),
# FACTORY_HOME (Factory-Dateien), FACTORY_WORK (Job-Ordner mit prompt.md), FACTORY_SCENARIOS.
set -euo pipefail

log() { echo "[factory] $*"; }

: "${REPO:?}" "${ISSUE:?}" "${BRANCH:?}" "${FACTORY_HOME:?}" "${FACTORY_WORK:?}"
export FACTORY_SCENARIOS="${FACTORY_SCENARIOS:-$FACTORY_WORK/scenarios}"
MODEL="${MODEL:-opus}"
export PHASE="${PHASE:-build}"   # check = prüfen, build = entwickeln, accept = unabhängige Abnahme
WORKFLOW="${WORKFLOW:-starter-kit}"
W="$FACTORY_WORK"
# Testszenarien schreibt nur die Prüfung. In anderen Phasen legt der Runner sie bei Bedarf selbst hinein.
[ "$PHASE" = "check" ] && mkdir -p "$FACTORY_SCENARIOS"
# Build-Daten von Xcode pro Job; Simulatoren des Jobs am Ende immer löschen
export FACTORY_DERIVED_DATA="$W/DerivedData"
trap 'factory-simulator delete-all >/dev/null 2>&1 || true; factory-emulator delete-all >/dev/null 2>&1 || true' EXIT

# Jeder Job bekommt eigene Konfiguration für Claude Code, git und gh (statt eines frischen Containers)
export CLAUDE_CONFIG_DIR="$W/claude-config" GIT_CONFIG_GLOBAL="$W/gitconfig" GH_CONFIG_DIR="$W/gh-config"
rm -rf "$CLAUDE_CONFIG_DIR" "$GH_CONFIG_DIR"; rm -f "$GIT_CONFIG_GLOBAL"
mkdir -p "$CLAUDE_CONFIG_DIR/skills" "$GH_CONFIG_DIR"
# Skills für alle Läufe (z. B. Matt Pococks) und die des Workflows (landen nicht im Ziel-Repo)
[ -d "$FACTORY_HOME/skills/global" ] && cp -R "$FACTORY_HOME/skills/global/." "$CLAUDE_CONFIG_DIR/skills/"
[ -d "$FACTORY_HOME/workflows/$WORKFLOW/skills" ] && cp -R "$FACTORY_HOME/workflows/$WORKFLOW/skills/." "$CLAUDE_CONFIG_DIR/skills/"

gh auth setup-git >/dev/null
GH_LOGIN=$(gh api user --jq .login)
GH_ID=$(gh api user --jq .id)
git config --global user.name "$GH_LOGIN (Software Factory)"
git config --global user.email "${GH_ID}+${GH_LOGIN}@users.noreply.github.com"
git config --global init.defaultBranch main

cd "$W"
if [ ! -d repo/.git ]; then
  log "Klone $REPO"
  gh repo clone "$REPO" repo -- --quiet
fi
cd repo
git fetch --quiet origin
DEFAULT_BRANCH=$(gh repo view "$REPO" --json defaultBranchRef --jq .defaultBranchRef.name)
if git ls-remote --exit-code --heads origin "$BRANCH" >/dev/null 2>&1; then
  git checkout --quiet -B "$BRANCH" "origin/$BRANCH"
  # Die Abnahme startet immer mit genau dem gepushten Stand, ohne Reste früherer Läufe.
  # Ignorierte Build-Zwischenstände (build/, .dart_tool/, ios/Pods/, .gradle/) bleiben (kein -x):
  # Sonst baut jede Abnahme Xcode und Gradle kalt neu. Die Werkzeuge bauen Geändertes ohnehin neu.
  if [ "$PHASE" = "accept" ]; then git reset --quiet --hard "origin/$BRANCH" && git clean -ffdq; fi
else
  git checkout --quiet -B "$BRANCH" "origin/$DEFAULT_BRANCH"
fi

# Abhängigkeiten installieren (zum Entwickeln und für die Abnahme nötig)
if [ "$PHASE" != "check" ] && [ -f .factory/setup.json ]; then
  INSTALL=$(jq -r '.install // empty' .factory/setup.json)
  if [ -n "$INSTALL" ]; then
    log "Setup: $INSTALL"
    bash -lc "$INSTALL" > "$W/setup.log" 2>&1 || log "Setup fehlgeschlagen (siehe $W/setup.log), der Agent kümmert sich"
  fi
fi

export FACTORY_DEFAULT_BRANCH="$DEFAULT_BRANCH"
MODE="${MODE:-new}"

# Playbook: eigenes pro Workflow, sonst das allgemeine
PLAYBOOK="$FACTORY_HOME/workflows/$WORKFLOW/playbook.md"
[ -f "$PLAYBOOK" ] || PLAYBOOK="$FACTORY_HOME/playbook.md"

# Ein Claude-Code-Aufruf. Alle Aufrufe eines Laufs landen hintereinander in "$W/claude.jsonl".
run_claude() {
  claude -p "$1" \
    --append-system-prompt-file "$PLAYBOOK" \
    --add-dir "$FACTORY_HOME/workflows" \
    --model "$MODEL" \
    --dangerously-skip-permissions \
    --output-format stream-json --verbose \
    >> "$W/claude.jsonl" 2>> "$W/claude.err" < /dev/null
}

# Hat der Agent schon einen Endstand gemeldet (Rückfrage, Fehlschlag …)? Dann keinen weiteren Schritt starten.
reported_end() {
  local st; st=$(jq -r '.status // empty' "$W/status.json" 2>/dev/null || true)
  case "$st" in question|failed|rejected|approved|accepting|review) return 0 ;; esac
  return 1
}

# Anweisungen eines Schritts mit den Werten dieses Laufs
step_text() { sed -e 's/\$FACTORY_DEFAULT_BRANCH/'"$DEFAULT_BRANCH"'/g' -e 's/\$ISSUE/'"$ISSUE"'/g' "$FACTORY_HOME/workflows/$WORKFLOW/steps/$1.md"; }

: > "$W/claude.jsonl"; : > "$W/claude.err"
set +e
if [ "$WORKFLOW" = "pocock" ] && [ "$PHASE" = "build" ]; then
  # Matt Pococks Skills dürfen nur per /befehl gestartet werden: die Factory ruft sie nacheinander auf, jeder Schritt mit frischem Kontext.
  ISSUE_URL="https://github.com/$REPO/issues/$ISSUE"
  CODE=0
  if [ "$MODE" = "new" ] || [ "$MODE" = "retry" ]; then
    SUBS=$(gh issue view "$ISSUE" -R "$REPO" --json subIssues --jq '.subIssues.totalCount' 2>/dev/null || echo 0)
    if [ "${SUBS:-0}" = "0" ]; then
      log "Schritt 1: /to-tickets"
      factory-report architecture "Spec wird in Tickets zerlegt (/to-tickets)" >/dev/null
      run_claude "/to-tickets $ISSUE_URL

$(step_text to-tickets)

$(cat "$W/prompt.md")"; CODE=$?
    fi
    if [ $CODE -eq 0 ] && ! reported_end; then
      log "Schritt 2: /implement-spec"
      factory-report implementing "Tickets werden umgesetzt (/implement-spec)" >/dev/null
      run_claude "/implement-spec $ISSUE_URL

$(step_text implement-spec)

$(cat "$W/prompt.md")"; CODE=$?
    fi
  else
    log "Schritt 2: /implement ($MODE)"
    factory-report implementing "Befunde bzw. Änderungswunsch werden umgesetzt (/implement)" >/dev/null
    run_claude "/implement $ISSUE_URL

$(step_text implement)

$(cat "$W/prompt.md")"; CODE=$?
  fi
  if [ $CODE -eq 0 ] && ! reported_end; then
    log "Schritt 3: Abschluss"
    run_claude "$(cat "$W/prompt.md")

$(step_text finish)"; CODE=$?
  fi
  # Eine Gesamtzeile für den Runner: Kosten, Schritte und Dauer aller Aufrufe zusammen
  jq -s -c '[.[] | select(.type == "result")] | {type: "result", subtype: "factory-total",
      is_error: (map(.is_error // false) | any), num_turns: (map(.num_turns // 0) | add // 0),
      duration_ms: (map(.duration_ms // 0) | add // 0), total_cost_usd: (map(.total_cost_usd // 0) | add // 0),
      result: (last.result // "")}' "$W/claude.jsonl" >> "$W/claude.jsonl" 2>/dev/null
else
  log "Starte Claude Code ($MODEL, Phase: $PHASE, Workflow: $WORKFLOW) für $REPO#$ISSUE auf $BRANCH"
  run_claude "$(cat "$W/prompt.md")"; CODE=$?
fi
set -e
log "Claude Code beendet mit Exit-Code $CODE"
tail -n 1 "$W/claude.jsonl" | jq -r '"Ergebnis: " + ((.result // "-") | tostring | .[0:500])' 2>/dev/null || true
exit $CODE
