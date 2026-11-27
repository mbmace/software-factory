---
name: factory-setup
description: Prepare an AI Engineering Kit project (create-ai-eng-app) for the Software Factory. Writes .factory/setup.json from .ai-eng-kit and package.json and checks that the factory can build and test the project on Linux. Run once per project after the kit's /init, before the first /to-factory.
user-invocable: true
disable-model-invocation: true
---

# Kit-Projekt für die Software Factory einrichten

Die Factory baut auf einem Linux-Server in einem Container ohne Docker, ohne `.env.local` und ohne Zugriff auf Live-Systeme. Sie braucht `.factory/setup.json` mit Befehlen, die dort laufen. Dieser Skill leitet sie aus dem ab, was das Kit schon festgehalten hat. Schreibe alles in der Arbeitssprache des Projekts (steht in `CLAUDE.md` bzw. `AGENTS.md`).

## Schritte

1. **Kit vorhanden?** `.ai-eng-kit` und `.claude/skills/{architecture,tasks,build,qa}/SKILL.md` müssen existieren. Sonst abbrechen: „Erst das Kit einrichten: `npx create-ai-eng-app add` (bzw. ein neues Projekt mit `npx create-ai-eng-app`), dann `/verify-setup` und `/init`."
   Ist `.ai-eng-kit` → `platform` nicht `web`: deutlich sagen, dass die Abnahme der Factory im Browser testet und dieses Projekt dort nur eingeschränkt geprüft werden kann. Fragen, ob du trotzdem weitermachen sollst.

2. **Persönliche Skills prüfen.** Liegen `~/.claude/skills/init` oder `~/.claude/skills/write-spec` vor (z. B. aus `install-local-skills.sh` ohne `--kit`), verdecken sie `/init` und `/write-spec` des Kits, denn persönliche Skills haben Vorrang vor Projekt-Skills. Dann den Hinweis geben: im Factory-Repo `./scripts/install-local-skills.sh --kit` ausführen. Nichts selbst löschen.

3. **Befehle lesen:** `.ai-eng-kit` → `commands` und `stack.packageManager`, dazu `package.json` → `scripts` und die Lockfile. Nur Befehle übernehmen, deren Script es wirklich gibt.

4. **`.factory/setup.json` schreiben** (Ordner `.factory/` anlegen, falls nötig):
   ```json
   {
     "install": "npm ci",
     "dev": "npm run dev -- -p $PORT -H 0.0.0.0",
     "preview": "npm run build && npm run start -- -p $PORT -H 0.0.0.0",
     "checks": { "lint": "npm run lint", "typecheck": "npm run typecheck", "test": "npm test", "structure": "npm run check:structure", "build": "npm run build" }
   }
   ```
   - `install` passend zum Paketmanager und zur Lockfile (`npm ci`, `pnpm install --frozen-lockfile`, `yarn install --immutable`, `bun install --frozen-lockfile`).
   - `dev` und `preview` müssen auf `$PORT` und allen Schnittstellen (`0.0.0.0`) lauschen. Bei Next.js wie oben. Bei anderen Frameworks die passenden Optionen.
   - `checks`: je ein Eintrag für `lint`, `typecheck`, `test`, `structure` und `build`, soweit das Script existiert. Fehlt `typecheck`, nimm `npx tsc --noEmit`. **Keine** E2E-Tests (`test:e2e`, `test:all`): Die übernimmt die Abnahme der Factory im Browser.
   - Bestehende `.factory/setup.json`: Unterschiede zeigen und fragen, bevor du etwas überschreibst.

5. **Ohne Docker und ohne Geheimnisse lauffähig?**
   - Lies in `docs/PRD.md` → Constraints die Zeile `Environment strategy`. Ist sie `local` (Supabase per Docker): Hinweis, dass die Factory kein lokales Supabase starten kann. Unit-Tests müssen den Supabase-Client mocken. Was nur gegen eine echte Datenbank prüfbar ist, markiert die Factory im PR als „Bitte genau prüfen".
   - Suche in Tests und Konfiguration nach Stellen, die `.env.local` oder echte Schlüssel voraussetzen. Gibt es welche: Liste zeigen und vorschlagen, Platzhalter aus `.env.local.example` zu nutzen. Nicht selbst `.env*` lesen.

6. **Einmal lokal prüfen:** `install` und jeden Check aus `checks` nacheinander ausführen. Was rot ist, mit dem Nutzer beheben, bis alles grün ist. Erst dann weiter.

7. **Andere Laufzeit als Node oder Python?** Dann zusätzlich `.factory/Dockerfile` vorschlagen, das auf dem Factory-Image aufbaut:
   ```dockerfile
   FROM software-factory-job:latest
   USER root
   RUN apt-get update && apt-get install -y --no-install-recommends <pakete> && rm -rf /var/lib/apt/lists/*
   USER pwuser
   ```

8. **Committen und pushen** (nach Rückfrage): `chore: Projekt für die Software Factory einrichten`.

9. **Rückmeldung:** was eingerichtet ist und die nächsten Schritte:
   - Auf dem Server: Repo anbinden (`./scripts/add-repo.sh <besitzer>/<repo>`) und in `/etc/software-factory/config.json` unter `"workflows"` den Eintrag `"<besitzer>/<repo>": "ai-eng-kit"` setzen.
   - Pro Feature: `/write-spec PROJ-X` → prüfen, pushen → `/to-factory PROJ-X`.

## Checkliste
- [ ] `.factory/setup.json` mit `install`, `dev`, `preview` und mindestens einem Check
- [ ] Alle Checks lokal grün
- [ ] Hinweise zu Docker/Supabase und Geheimnissen gegeben, falls zutreffend
- [ ] Committet und gepusht
