# Gemeinsame Sperre für factory-verify und factory-flow innerhalb eines Jobs ($FACTORY_WORK).
# Wird mit "." eingebunden. Eine Sperre gilt nur, solange der Prozess lebt, der sie hält.

lock_file() { echo "$FACTORY_WORK/.$1.lock"; }

# Wartet, bis die Sperre <name> frei ist (kein lebender Halter mehr).
lock_wait_for() {
  local f pid said=""
  f=$(lock_file "$1")
  while [ -f "$f" ] && pid=$(cat "$f" 2>/dev/null) && [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; do
    [ -z "$said" ] && { echo "Warte, bis $2 in diesem Job fertig ist (PID $pid) …" >&2; said=1; }
    sleep 5
  done
  [ -n "$said" ] && echo "$2 ist fertig, weiter." >&2
  return 0
}

# Hält die Sperre <name> bis zum Ende dieses Skripts.
lock_take() {
  LOCK_HELD=$(lock_file "$1")
  echo $$ > "$LOCK_HELD"
  trap 'rm -f "$LOCK_HELD"' EXIT
}
