# Workflow: AI Engineering Kit

Baut auf dem [AI Engineering Kit](https://www.npmjs.com/package/create-ai-eng-app) von Alex Sprogis auf (`npx create-ai-eng-app`), dem Nachfolger des AI Coding Starter Kits. Anders als beim Workflow `starter-kit` bringt die Factory hier **keine eigenen Skills** mit: Sie nutzt die Kit-Skills, die im Projekt unter `.claude/skills/` liegen. So arbeitet die Factory immer mit genau der Kit-Version, die du im Projekt hast (`npx create-ai-eng-app update`).

## Aufgabenteilung

- **Du (lokal mit Claude Code):** Projekt mit `npx create-ai-eng-app` anlegen (oder mit `add` in ein bestehendes holen), `/verify-setup`, `/init`, einmal `/factory-setup`. Pro Feature `/write-spec` (Kit), Spec prüfen, pushen, `/to-factory PROJ-X`.
- **Factory (auf deinem Mac, ohne dich):** Prüfung der Spec, dann `/architecture` → `/tasks` → `/build` → `/qa` auf dem Branch `factory/<nummer>`, Pull Request mit Belegen, unabhängige Abnahme in der App bzw. im Browser.
- **Du:** Pull Request prüfen und mergen, danach lokal `/deploy` (Go-live, Datenbank, Tag, `INDEX.md` → `Deployed`), bei Bedarf `/e2e-tests`, `/security-check`, `/cleanup`.

Die Phasen mit Rückfragen an den Menschen (`/init`, `/write-spec`, `/refine`, `/dsgvo`) und alles, was live geht (`/deploy`, `/security-check`), bleiben bei dir. Die Factory übernimmt nur, was das Kit zwischen fertiger Spec und geprüftem Ergebnis macht.

## Ablage (vom Kit)

```
features/
  INDEX.md                    Status aller Features, nächste freie ID
  PROJ-3-genre-sortierung/
    spec.md                   WAS: Akzeptanzkriterien (AC-…) und Randfälle (EC-…). Von dir, Vertrag.
    design.md                 WIE: /architecture (Factory)
    tasks.md                  PLAN: /tasks, Levels und [P]-Aufgaben (Factory)
    qa-report.md              ERGEBNIS: /qa gegen AC/EC (Factory)
.ai-eng-kit                   Stack, Befehle, probe, quality, law (von /init)
CLAUDE.md                     Projektkarte mit Kit-Regeln (How This Project Runs)
docs/stacks/, docs/kit/       Stack-Packs und Guides des Kits
.factory/setup.json           Befehle für die Factory (von /factory-setup)
```

## Zuordnung zu den Factory-Phasen

- **Prüfung** (eigener Lauf, baut nichts): Spec vorhanden und Status `Planned`? Jedes AC/EC testbar, widerspruchsfrei, passend zu `.ai-eng-kit` und PRD? Kit-Skills und `.factory/setup.json` vorhanden? Bei Freigabe Testszenarien nach `$FACTORY_SCENARIOS/scenarios.md` (außerhalb des Repos).
- **Bau** (ein Lauf, Factory-Modus für die Kit-Skills, siehe Playbook):
  1. Schritt **Architektur** → `/architecture` (`design.md`) und `/tasks` (`tasks.md`), ohne Freigabe-Schleife
  2. Schritt **Umsetzung** → `/build` (Levels, `[P]`-Aufgaben parallel in Sub-Agents)
  3. Schritt **Tests** → `/qa` (`qa-report.md`), Bugs mit Critical/High über `/build` beheben, dann `factory-verify`, PR, `built`
- **Abnahme** (eigener Lauf, neuer Agent): Spec, Testszenarien, PR-Branch. Jedes Szenario in der App (Simulator mit Maestro) bzw. im Browser. Bestanden → **Review**, sonst zurück in den Bau (max. 2 Runden).

## Status in `features/INDEX.md`

`Planned` (deine Spec) → `Architected` → `Tasked` → `In Progress` → `In Review` → `Approved` (auf dem Factory-Branch) → `Deployed` (lokal mit `/deploy` nach dem Merge).

## Grenzen

- Kein Docker im Job: Ein lokales Supabase (`Environment strategy: local`) läuft dort nicht. Migrationen entstehen als Datei, Tests mocken den Supabase-Client. Was nur gegen eine echte Datenbank prüfbar ist, steht im PR unter „Bitte genau prüfen".
- Kein Zugriff auf `.env.local`, Live-Systeme oder Provider-Dashboards. `[user]`- und `[user go-live]`-Aufgaben aus `tasks.md` landen als Liste im PR.

Auswahl pro Repo in der Factory-Config: `"workflows": { "<besitzer>/<repo>": "ai-eng-kit" }`. Anleitung: `docs/ai-eng-kit-workflow.md`.
