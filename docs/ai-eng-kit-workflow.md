# AI Engineering Kit mit der Factory

Das [AI Engineering Kit](https://www.npmjs.com/package/create-ai-eng-app) (`npx create-ai-eng-app`) bringt einen Spec-getriebenen Workflow ins Projekt: `/init → /write-spec → /architecture → /tasks → /build → /qa → /deploy`. Mit dem Workflow `ai-eng-kit` teilt ihr euch die Arbeit so:

| Wer | Was |
|---|---|
| Du, lokal | `/init`, `/write-spec`, `/to-factory` |
| Factory, auf deinem Mac | Prüfung, `/architecture`, `/tasks`, `/build`, `/qa`, Pull Request, unabhängige Abnahme im Browser |
| Du, lokal | PR mergen, `/deploy`, bei Bedarf `/e2e-tests`, `/security-check`, `/cleanup` |

Die Factory nutzt die **Kit-Skills aus deinem Projekt** (`.claude/skills/`), keine eigene Kopie. Mit `npx create-ai-eng-app update` aktualisierst du also auch, womit die Factory baut. Was sie dabei anders macht als im Dialog mit dir (keine Freigabe-Schleifen, kein eigener Branch, nie live gehen), steht in [workflows/ai-eng-kit/playbook.md](../workflows/ai-eng-kit/playbook.md).

## 1. Factory

Neueste Version der Factory installieren:

```bash
factory update
```

Der Workflow wird **pro Repo** gewählt. Andere Repos behalten den allgemeinen `workflow` (z. B. `starter-kit` oder `pocock`):

```bash
C=~/.config/software-factory/config.json
cp $C $C.vorher
jq '.workflows["DEIN-GITHUB-NAME/dein-repo"] = "ai-eng-kit" | .jobTimeoutMinutes = ([.jobTimeoutMinutes, 120] | max)' $C > $C.neu && mv $C.neu $C && chmod 600 $C
factory restart
```

Das Repo muss wie gewohnt angebunden sein (`./scripts/add-repo.sh DEIN-GITHUB-NAME/dein-repo`). `/architecture` bis `/qa` in einem Lauf brauchen Zeit, deshalb mindestens 120 Minuten Zeitlimit.

## 2. Dein Rechner (einmal)

Im Factory-Repo:

```bash
./scripts/install-local-skills.sh --kit
```

Das installiert `/to-factory`, `/factory-setup`, `/take-over` und `/hand-back`. Die Factory-Versionen heißen `/factory-init` und `/factory-write-spec` und verdecken `/init` und `/write-spec` des Kits nicht. Beide Welten können also nebeneinander installiert sein (ohne `--kit` für Projekte mit dem Workflow `starter-kit`). Alte Verknüpfungen `~/.claude/skills/init` und `~/.claude/skills/write-spec` aus früheren Versionen räumt das Skript in beiden Varianten weg.

## 3. Projekt (einmal pro Projekt)

```bash
npx create-ai-eng-app mein-projekt --agents=claude --lang=de   # neues Projekt
# oder im bestehenden Projekt:  npx create-ai-eng-app add
cd mein-projekt && claude
```

In Claude Code:

1. `/verify-setup`, dann `/init` (Kit). Bei Supabase am besten die Strategie **Two projects** oder **Local** wählen. Die Factory selbst startet keine Datenbank: Tests mocken den Client, Migrationen entstehen als Datei.
2. `/factory-setup`: schreibt `.factory/setup.json` aus `.ai-eng-kit`, prüft alle Checks lokal und pusht nach Rückfrage.
3. GitHub-Repo anlegen bzw. pushen und anbinden (Abschnitt 1).

## 4. Pro Feature

1. `/write-spec PROJ-X` (Kit), Spec prüfen, committen und pushen
2. `/to-factory PROJ-X`: legt das Issue mit Label `factory` an
3. Die Factory prüft, fragt im Issue nach, baut, testet, öffnet den PR und nimmt ihn unabhängig ab
4. PR prüfen. Unter **Was du noch tun musst** stehen `[user]`-Aufgaben (z. B. Einstellungen im Supabase-Dashboard) und neue Umgebungsvariablen.
5. Mergen, dann lokal auf dem Standard-Branch `git pull` und `/deploy PROJ-X`: Datenbank-Migrationen live bringen, Tag, `INDEX.md` → `Deployed`, Prüfung nach dem Deploy.

**Achtung beim Merge:** Deployt dein Host automatisch bei jedem Push auf `main` (Vercel, Hostinger), ist der Merge schon der Go-live. Bringt das Feature eine Migration mit, spiel sie vorher ein (`/deploy` erklärt die Schritte) oder merge erst, wenn du `/deploy` direkt danach machst.

**Zwischen lokal und Factory wechseln:** Wer an einem Issue arbeitet, entscheidet allein das Label `factory`. `/to-factory PROJ-X --local` legt das Issue ohne Label an. `/take-over <nr>` holt ein Issue von der Factory (Label weg, laufender Job endet, Branch `factory/<nr>` im Orca-Worktree, Karte auf „Lokal“), `/hand-back <nr>` gibt es zurück (Stand pushen, Übergabe-Notiz, passende Stufe, Label wieder an). Nie von Hand an den Labels drehen und nie in ein Issue mit `factory` kommentieren, das zählt als Antwort an die Factory. Die Regeln des Projekts (welche Repos die Factory nicht erreicht) gehören in dessen `AGENTS.md`, Abschnitt **Software Factory**.

Änderungen an einer Spec immer lokal mit `/refine` und neu pushen. Ein Kommentar im Issue, der das Verhalten über die Spec hinaus ändert, führt zu einer Rückfrage der Factory.

## Grenzen

- Nur Web-Projekte werden voll abgenommen (Abnahme im Browser). `platform: mobile` oder `desktop` lassen sich bauen und mit Unit-Tests prüfen, aber nicht wie eine Web-App durchklicken.
- Kein Docker im Job: kein `supabase start`. RLS, Trigger und Races, die nur gegen eine echte Datenbank prüfbar sind, stehen im PR als „Bitte genau prüfen".
- `/dsgvo` bleibt bei dir. Die Prüfung fragt nach, wenn ein Feature personenbezogene Daten verarbeitet, die in `docs/privacy.md` noch fehlen.
