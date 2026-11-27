#!/usr/bin/env bash
# Verbesserungs-Lauf: wertet die bisherigen Läufe aus und schlägt Änderungen am Playbook vor.
# Läuft als factory-agent, gestartet von sf-job.
# Erwartet: REPO (Factory-Repo), GH_TOKEN, CLAUDE_CODE_OAUTH_TOKEN (oder ANTHROPIC_API_KEY), MODEL,
# FACTORY_HOME, FACTORY_WORK. Die Daten legt der Runner vorher unter $FACTORY_WORK/data ab.
set -euo pipefail
: "${REPO:?}" "${FACTORY_HOME:?}" "${FACTORY_WORK:?}"
MODEL="${MODEL:-opus}"
export PHASE=improve
W="$FACTORY_WORK"; DATA="$W/data"

export CLAUDE_CONFIG_DIR="$W/claude-config" GIT_CONFIG_GLOBAL="$W/gitconfig" GH_CONFIG_DIR="$W/gh-config"
rm -rf "$CLAUDE_CONFIG_DIR" "$GH_CONFIG_DIR"; rm -f "$GIT_CONFIG_GLOBAL"
mkdir -p "$CLAUDE_CONFIG_DIR" "$GH_CONFIG_DIR"

gh auth setup-git >/dev/null
GH_LOGIN=$(gh api user --jq .login); GH_ID=$(gh api user --jq .id)
git config --global user.name "$GH_LOGIN (Software Factory)"
git config --global user.email "${GH_ID}+${GH_LOGIN}@users.noreply.github.com"

rm -rf "$W/repo"
gh repo clone "$REPO" "$W/repo" -- --quiet
cd "$W/repo"
DEFAULT_BRANCH=$(gh repo view "$REPO" --json defaultBranchRef --jq .defaultBranchRef.name)
BRANCH="improve/$(date +%Y-%m-%d-%H%M)"
git checkout --quiet -b "$BRANCH"
export FACTORY_DEFAULT_BRANCH="$DEFAULT_BRANCH" FACTORY_METRICS="$DATA/metrics.jsonl"

PLAYBOOK="$W/repo/playbooks/improve.md"
[ -f "$PLAYBOOK" ] || PLAYBOOK="$FACTORY_HOME/improve.md"

RUNS=$(ls "$DATA/runs" 2>/dev/null | wc -l | tr -d ' ')
LINES=$(wc -l < "$DATA/metrics.jsonl" 2>/dev/null | tr -d ' ' || echo 0)
echo "[improve] $LINES Läufe in den Metriken, $RUNS Zusammenfassungen, Branch $BRANCH"

set +e
claude -p "Werte die bisherigen Läufe der Software Factory aus und schlage Verbesserungen vor, wie im Verbesserungs-Playbook beschrieben. Factory-Repo: $REPO (geklont unter $W/repo, Branch $BRANCH, Standard-Branch $DEFAULT_BRANCH). Daten: $DATA/metrics.jsonl ($LINES Läufe) und $DATA/runs ($RUNS Zusammenfassungen)." \
  --append-system-prompt-file "$PLAYBOOK" \
  --model "$MODEL" \
  --dangerously-skip-permissions \
  --output-format stream-json --verbose \
  > "$W/claude.jsonl" 2> "$W/claude.err"
CODE=$?
set -e
tail -n 1 "$W/claude.jsonl" | jq -r '"Ergebnis: " + ((.result // "-") | tostring | .[0:800])' 2>/dev/null || true
exit $CODE
