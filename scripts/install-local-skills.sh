#!/usr/bin/env bash
# Installiert die lokalen Factory-Skills einmalig auf deinem Rechner.
# Sie gelten dann in allen Projekten. Updates: im Factory-Repo "git pull", fertig (es sind Verknüpfungen).
#   ./scripts/install-local-skills.sh         init, write-spec, to-factory (Workflow starter-kit)
#   ./scripts/install-local-skills.sh --kit   nur to-factory und factory-setup (Projekte mit dem AI Engineering Kit)
# Mit --kit werden init und write-spec der Factory entfernt, falls sie von hier verknüpft waren:
# Persönliche Skills haben Vorrang vor Projekt-Skills und würden /init und /write-spec des Kits verdecken.
set -euo pipefail
SRC="$(cd "$(dirname "$0")/.." && pwd)/local-skills"
DEST="$HOME/.claude/skills"

case "${1:-}" in
  "")    SKILLS=(init write-spec to-factory) ;;
  --kit) SKILLS=(to-factory factory-setup) ;;
  *)     echo "Aufruf: $0 [--kit]" >&2; exit 1 ;;
esac

mkdir -p "$DEST"
if [ "${1:-}" = "--kit" ]; then
  for name in init write-spec; do
    if [ -L "$DEST/$name" ] && [ "$(readlink "$DEST/$name")" = "$SRC/$name" ]; then
      rm "$DEST/$name"
      echo "  − /$name der Factory entfernt (das Kit bringt ein eigenes mit)"
    elif [ -e "$DEST/$name" ]; then
      echo "  ! $DEST/$name ist ein eigener Skill und verdeckt /$name des Kits. Bitte selbst umbenennen oder entfernen."
    fi
  done
fi

for name in "${SKILLS[@]}"; do
  skill="$SRC/$name"
  if [ -e "$DEST/$name" ] && [ ! -L "$DEST/$name" ]; then
    mv "$DEST/$name" "$DEST/$name.backup-$(date +%Y%m%d%H%M%S)"
    echo "  vorhandenen Skill '$name' gesichert"
  fi
  ln -sfn "$skill" "$DEST/$name"
  echo "  ✓ /$name"
done
echo "Fertig. Die Skills stehen in jedem Projekt zur Verfügung (persönliche Skills haben Vorrang vor Projekt-Skills)."
