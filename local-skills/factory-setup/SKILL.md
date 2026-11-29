---
name: factory-setup
description: Prepare an AI Engineering Kit project (create-ai-eng-app) for the Software Factory. Writes .factory/setup.json from .ai-eng-kit and package.json and checks that the factory can build and test the project on the factory Mac. Run once per project after the kit's /init, before the first /to-factory.
user-invocable: true
disable-model-invocation: true
---

# Kit-Projekt für die Software Factory einrichten

Die Factory baut auf deinem Mac unter einem eigenen Nutzer ohne Admin-Rechte, ohne Docker, ohne `.env.local` und ohne Zugriff auf Live-Systeme. Sie braucht `.factory/setup.json` mit Befehlen, die dort laufen. Dieser Skill leitet sie aus dem ab, was das Kit schon festgehalten hat. Schreibe alles in der Arbeitssprache des Projekts (steht in `CLAUDE.md` bzw. `AGENTS.md`).

## Schritte

1. **Kit vorhanden?** `.ai-eng-kit` und `.claude/skills/{architecture,tasks,build,qa}/SKILL.md` müssen existieren. Sonst abbrechen: „Erst das Kit einrichten: `npx create-ai-eng-app add` (bzw. ein neues Projekt mit `npx create-ai-eng-app`), dann `/verify-setup` und `/init`."
   Ist `.ai-eng-kit` → `platform` nicht `web`: deutlich sagen, dass die Abnahme der Factory im Browser testet und dieses Projekt dort nur eingeschränkt geprüft werden kann. Fragen, ob du trotzdem weitermachen sollst.

2. **Persönliche Skills prüfen.** Liegen `~/.claude/skills/init` oder `~/.claude/skills/write-spec` vor (alte Namen der Factory-Skills, heute `factory-init` und `factory-write-spec`), verdecken sie `/init` und `/write-spec` des Kits, denn persönliche Skills haben Vorrang vor Projekt-Skills. Dann den Hinweis geben: im Factory-Repo `./scripts/install-local-skills.sh` (mit oder ohne `--kit`) erneut ausführen. Nichts selbst löschen.

3. **Befehle lesen:** `.ai-eng-kit` → `commands` und `stack.packageManager`, dazu `package.json` → `scripts` und die Lockfile. Nur Befehle übernehmen, deren Script es wirklich gibt.

4. **`.factory/setup.json` schreiben** (Ordner `.factory/` anlegen, falls nötig):
   ```json
   {
     "install": "npm ci",
     "dev": "npm run dev -- -p $PORT -H 0.0.0.0",
     "checks": { "lint": "npm run lint", "typecheck": "npm run typecheck", "test": "npm test", "structure": "npm run check:structure", "build": "npm run build" }
   }
   ```
   - `install` passend zum Paketmanager und zur Lockfile (`npm ci`, `pnpm install --frozen-lockfile`, `yarn install --immutable`, `bun install --frozen-lockfile`).
   - `dev` muss auf `$PORT` lauschen. Bei Next.js wie oben. Bei anderen Frameworks die passenden Optionen.
   - `checks`: je ein Eintrag für `lint`, `typecheck`, `test`, `structure` und `build`, soweit das Script existiert. Fehlt `typecheck`, nimm `npx tsc --noEmit`. **Keine** E2E-Tests (`test:e2e`, `test:all`): Die übernimmt die Abnahme der Factory im Browser.
   - Bestehende `.factory/setup.json`: Unterschiede zeigen und fragen, bevor du etwas überschreibst.

5. **Ohne Docker und ohne Geheimnisse lauffähig?**
   - Lies in `docs/PRD.md` → Constraints die Zeile `Environment strategy`. Ist sie `local` (Supabase per Docker): Hinweis, dass die Factory kein lokales Supabase starten kann. Unit-Tests müssen den Supabase-Client mocken. Was nur gegen eine echte Datenbank prüfbar ist, markiert die Factory im PR als „Bitte genau prüfen".
   - Suche in Tests und Konfiguration nach Stellen, die `.env.local` oder echte Schlüssel voraussetzen. Gibt es welche: Liste zeigen und vorschlagen, Platzhalter aus `.env.local.example` zu nutzen. Nicht selbst `.env*` lesen.

6. **Einmal lokal prüfen:** `install` und jeden Check aus `checks` nacheinander ausführen. Was rot ist, mit dem Nutzer beheben, bis alles grün ist. Erst dann weiter.

7. **Werkzeuge, die auf dem Factory-Mac fehlen?** Alles außer Xcode, Node und den Homebrew-Werkzeugen muss der Nutzer einmal installieren (systemweit mit Homebrew oder im Home von `factory-agent`). Den genauen Befehl in `docs/stack.md` unter **Voraussetzungen** festhalten und dem Nutzer nennen.

8. **Committen und pushen** (nach Rückfrage): `chore: Projekt für die Software Factory einrichten`.

9. **Rückmeldung:** was eingerichtet ist und die nächsten Schritte:
   - Im Factory-Ordner: Repo anbinden (`./scripts/add-repo.sh <besitzer>/<repo>`), in `~/.config/software-factory/config.json` unter `"workflows"` den Eintrag `"<besitzer>/<repo>": "ai-eng-kit"` setzen, dann `factory restart`.
   - Pro Feature: `/write-spec PROJ-X` → prüfen, pushen → `/to-factory PROJ-X`.

## Checkliste
- [ ] `.factory/setup.json` mit `install`, `dev` und mindestens einem Check
- [ ] Alle Checks lokal grün
- [ ] Hinweise zu Docker/Supabase und Geheimnissen gegeben, falls zutreffend
- [ ] Committet und gepusht
