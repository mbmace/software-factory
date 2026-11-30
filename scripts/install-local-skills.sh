#!/usr/bin/env bash
# Installiert die lokalen Factory-Skills einmalig auf deinem Rechner.
# Sie gelten dann in allen Projekten. Updates: im Factory-Repo "git pull", fertig (es sind Verknüpfungen).
#   ./scripts/install-local-skills.sh         factory-init, factory-write-spec, to-factory, take-over, hand-back (Workflow starter-kit)
#   ./scripts/install-local-skills.sh --kit   to-factory, factory-setup, take-over, hand-back (Projekte mit dem AI Engineering Kit)
# Die Factory-Skills heißen factory-init und factory-write-spec, damit sie /init und /write-spec des Kits
# nicht verdecken (persönliche Skills haben Vorrang vor Projekt-Skills). Alte Verknüpfungen init und
# write-spec aus früheren Versionen werden in beiden Varianten entfernt.
set -euo pipefail
SRC="$(cd "$(dirname "$0")/.." && pwd)/local-skills"
DEST="$HOME/.claude/skills"

case "${1:-}" in
  "")    SKILLS=(factory-init factory-write-spec to-factory take-over hand-back) ;;
  --kit) SKILLS=(to-factory factory-setup take-over hand-back) ;;
  *)     echo "Aufruf: $0 [--kit]" >&2; exit 1 ;;
esac

mkdir -p "$DEST"
# Alte Namen (vor der Umbenennung): verdecken /init und /write-spec des Kits
for name in init write-spec; do
  if [ -L "$DEST/$name" ] && { [ "$(readlink "$DEST/$name")" = "$SRC/$name" ] || [ "$(readlink "$DEST/$name")" = "$SRC/factory-$name" ]; }; then
    rm "$DEST/$name"
    echo "  − alte Verknüpfung /$name entfernt (heißt jetzt /factory-$name)"
  elif [ -e "$DEST/$name" ] && [ "${1:-}" = "--kit" ]; then
    echo "  ! $DEST/$name ist ein eigener Skill und verdeckt /$name des Kits. Bitte selbst umbenennen oder entfernen."
  fi
done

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
