# AI Engineering Kit mit der Factory

Das [AI Engineering Kit](https://www.npmjs.com/package/create-ai-eng-app) (`npx create-ai-eng-app`) bringt einen Spec-getriebenen Workflow ins Projekt: `/init → /write-spec → /architecture → /tasks → /build → /qa → /deploy`. Mit dem Workflow `ai-eng-kit` teilt ihr euch die Arbeit so:

| Wer | Was |
|---|---|
| Du, lokal | `/init`, `/write-spec`, `/to-factory` |
| Factory, auf dem Server | Prüfung, `/architecture`, `/tasks`, `/build`, `/qa`, Pull Request, unabhängige Abnahme im Browser |
| Du, lokal | PR mergen, `/deploy`, bei Bedarf `/e2e-tests`, `/security-check`, `/cleanup` |

Die Factory nutzt die **Kit-Skills aus deinem Projekt** (`.claude/skills/`), keine eigene Kopie. Mit `npx create-ai-eng-app update` aktualisierst du also auch, womit die Factory baut. Was sie dabei anders macht als im Dialog mit dir (keine Freigabe-Schleifen, kein eigener Branch, nie live gehen), steht in [workflows/ai-eng-kit/playbook.md](../workflows/ai-eng-kit/playbook.md).

## 1. Server

Factory-Stand mit dem Workflow `ai-eng-kit` auf den Server holen und das Image neu bauen:

```bash
factory-rollout
```

Der Workflow wird **pro Repo** gewählt. Andere Repos behalten den allgemeinen `workflow` (z. B. `starter-kit` oder `pocock`):

```bash
C=/etc/software-factory/config.json
cp $C $C.vorher
jq '.workflows["DEIN-GITHUB-NAME/dein-repo"] = "ai-eng-kit" | .jobTimeoutMinutes = ([.jobTimeoutMinutes, 120] | max)' $C > /tmp/c && mv /tmp/c $C && chmod 600 $C
systemctl restart software-factory
```

Das Repo muss wie gewohnt angebunden sein (`./scripts/add-repo.sh DEIN-GITHUB-NAME/dein-repo`). `/architecture` bis `/qa` in einem Lauf brauchen Zeit, deshalb mindestens 120 Minuten Zeitlimit.

## 2. Dein Rechner (einmal)

Im Factory-Repo:

```bash
./scripts/install-local-skills.sh --kit
```

Das installiert nur `/to-factory` und `/factory-setup`. `/init` und `/write-spec` der Factory werden dabei entfernt, falls vorhanden: Persönliche Skills haben Vorrang vor Projekt-Skills und würden sonst die gleichnamigen Skills des Kits verdecken. Für Projekte mit dem Workflow `starter-kit` brauchst du sie nicht mehr. Willst du beide Welten nebeneinander, kopiere `init` und `write-spec` stattdessen in `.claude/skills/` der Starter-Kit-Projekte.

## 3. Projekt (einmal pro Projekt)

```bash
npx create-ai-eng-app mein-projekt --agents=claude --lang=de   # neues Projekt
# oder im bestehenden Projekt:  npx create-ai-eng-app add
cd mein-projekt && claude
```

In Claude Code:

1. `/verify-setup`, dann `/init` (Kit). Bei Supabase am besten die Strategie **Two projects** oder **Local** wählen. Die Factory selbst startet keine Datenbank: Tests mocken den Client, Migrationen entstehen als Datei.
2. `/factory-setup`: schreibt `.factory/setup.json` aus `.ai-eng-kit`, prüft alle Checks lokal und pusht nach Rückfrage.
3. GitHub-Repo anlegen bzw. pushen, auf dem Server anbinden (Abschnitt 1).

## 4. Pro Feature

1. `/write-spec PROJ-X` (Kit), Spec prüfen, committen und pushen
2. `/to-factory PROJ-X`: legt das Issue mit Label `factory` an
3. Die Factory prüft, fragt im Issue nach, baut, testet, öffnet den PR und nimmt ihn unabhängig ab
4. PR prüfen. Unter **Was du noch tun musst** stehen `[user]`-Aufgaben (z. B. Einstellungen im Supabase-Dashboard) und neue Umgebungsvariablen.
5. Mergen, dann lokal auf dem Standard-Branch `git pull` und `/deploy PROJ-X`: Datenbank-Migrationen live bringen, Tag, `INDEX.md` → `Deployed`, Prüfung nach dem Deploy.

**Achtung beim Merge:** Deployt dein Host automatisch bei jedem Push auf `main` (Vercel, Hostinger), ist der Merge schon der Go-live. Bringt das Feature eine Migration mit, spiel sie vorher ein (`/deploy` erklärt die Schritte) oder merge erst, wenn du `/deploy` direkt danach machst.

Änderungen an einer Spec immer lokal mit `/refine` und neu pushen. Ein Kommentar im Issue, der das Verhalten über die Spec hinaus ändert, führt zu einer Rückfrage der Factory.

## Grenzen

- Nur Web-Projekte werden voll abgenommen (Abnahme im Browser). `platform: mobile` oder `desktop` lassen sich bauen und mit Unit-Tests prüfen, aber nicht wie eine Web-App durchklicken.
- Kein Docker im Job: kein `supabase start`. RLS, Trigger und Races, die nur gegen eine echte Datenbank prüfbar sind, stehen im PR als „Bitte genau prüfen".
- `/dsgvo` bleibt bei dir. Die Prüfung fragt nach, wenn ein Feature personenbezogene Daten verarbeitet, die in `docs/privacy.md` noch fehlen.
