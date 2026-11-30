# Software Factory

Eine Software Factory mit Claude Code, die auf deinem Mac läuft und Web-, iOS-, Flutter- und Android-Apps baut.

> Optional: Matt Pococks Workflow, siehe [docs/pocock-workflow.md](docs/pocock-workflow.md) (Umbau aktiv in diesem Fork).
>
> Optional: AI Engineering Kit (`npx create-ai-eng-app`) als Workflow `ai-eng-kit`, pro Repo wählbar, siehe [docs/ai-eng-kit-workflow.md](docs/ai-eng-kit-workflow.md).

> 🖥️ **Mac:** Die Factory läuft auf einem Mac mit Apple Silicon neben deiner normalen Arbeit, unter einem eigenen Nutzer ohne Admin-Rechte. Einrichtung Schritt für Schritt: **[docs/mac-setup.md](docs/mac-setup.md)**

**Du entscheidest, was gebaut wird. Die Factory baut es.**

1. Du schreibst lokal mit Claude Code die Spec (`/factory-write-spec`), prüfst sie und pushst sie.
2. Du übergibst sie mit `/to-factory` an die Factory. Das legt ein GitHub Issue mit Label `factory` an, das auf die Spec zeigt.
3. Ein Agent auf deinem Mac prüft die Spec und schreibt Testszenarien. Ein zweiter Agent entwickelt: Architektur, Umsetzung, Tests, Pull Request mit Belegen (Checks, Screenshots, getroffene Annahmen). Ein dritter, unabhängiger Agent nimmt das Ergebnis mit den Testszenarien ab, die der Entwickler nie gesehen hat. Ist etwas unklar, fragt die Factory im Issue nach und macht weiter, sobald du antwortest.
4. Du prüfst den Pull Request und mergst. **Gemergt wird immer von dir.**

Bugs gehen auch ohne Spec: Issue mit Label `factory` anlegen und beschreiben, was falsch ist und was du erwartest.

**Status auf dem Board:** Neu → In Prüfung → Rückfrage / Abgelehnt → Freigegeben → In Arbeit (Architektur · Umsetzung · Tests) → Abnahme → Review → Fertig, bei technischen Fehlern Fehlgeschlagen. Prüfung, Entwicklung und Abnahme sind getrennte Läufe mit eigenem Arbeitsordner: Neue Issues werden sofort geprüft, entwickelt wird, sobald ein Platz frei ist.

> 🚧 Erste Version, in aktiver Entwicklung.

> 🧩 **Optional: Matt Pococks Workflow.** Die Factory lässt sich mit einem Prompt auf den Entwicklungsworkflow und die Skills von [Matt Pocock](https://github.com/mattpocock/skills) umbauen (`/grill-with-docs` → `/to-spec` lokal, Tickets, Umsetzung und Review in der Factory). Anleitung: **[docs/pocock-workflow.md](docs/pocock-workflow.md)**

## So funktioniert es

```
GitHub Issue (Label "factory")
        │
        ▼
Runner auf deinem Mac ── prüft jede Minute die Issues
        │
        ▼
Eigener Job pro Issue (Nutzer factory-agent, eigener Ordner, eigene Simulatoren)
  └─ Claude Code + Playbook + Workflow-Skills
       Triage → Analyse → Umsetzung → Prüfung → Pull Request
        │
        ├─ unklar?  → Frage als Kommentar im Issue, wartet auf dich
        └─ fertig?  → Pull Request mit Checks + Screenshots
                          │
                          ▼
                    Du reviewst und mergst
```

- **Runner** (`runner/`): kleiner Dienst (LaunchAgent) unter deinem Nutzer. Holt Issues, startet Jobs, setzt Labels und Board-Status. Schreibt selbst keinen Code.
- **Job** (`image/`): `sf-job` startet einen Lauf als `factory-agent`. Dazu die Werkzeuge `factory-verify` (Pflicht-Checks), `factory-simulator` und `factory-emulator` (eigene Geräte pro Job), `factory-flow` (Abnahme mit Maestro) und `factory-screenshot`.
- **Playbook** (`playbooks/factory.md`): die festen Regeln für jeden Lauf. Stages melden, bei Unklarheit fragen statt raten, Pflicht-Checks, nie selbst mergen.
- **Workflow** (`workflows/starter-kit/`): wie entwickelt wird. Standard ist der Workflow aus dem [AI Coding Starter Kit](https://github.com/AlexPEClub/ai-coding-starter-kit): `architecture → build → qa` auf Basis deiner Spec, mit getrennten Dateien pro Feature (`spec.md`, `design.md`, `qa-report.md`). Austauschbar, siehe [workflow.md](workflows/starter-kit/workflow.md).
- **Stack-Packs** (`workflows/starter-kit/stacks/`): Regeln für einen bestimmten Stack (z. B. `nextjs`, `supabase`, `ios`, `flutter`, `android`). Welche gelten, steht in `docs/stack.md` des Projekts. Die Factory ist stack-unabhängig.
- **Lokale Skills** (`local-skills/`): `factory-init` (Projekt aufsetzen inkl. Stack), `factory-write-spec` (Spec im Interview erarbeiten), `to-factory` (an die Factory übergeben), `take-over` und `hand-back` (ein Issue zwischen lokal und Factory wechseln). Einmal pro Rechner installieren: `./scripts/install-local-skills.sh`. Für Projekte mit dem AI Engineering Kit stattdessen `./scripts/install-local-skills.sh --kit` (`to-factory`, `factory-setup`, `take-over`, `hand-back`).
- **Projekt-Vorlage**: [factory-template](https://github.com/AlexPEClub/factory-template), stack-unabhängig. Neues Projekt: `./scripts/new-project.sh mein-projekt`.

## Voraussetzungen

- Ein Mac mit Apple Silicon, Xcode und [Homebrew](https://brew.sh). Empfohlen: 32 GB RAM und 50 GB freier Speicher
- Ein Claude-Abo (Pro, Max, Team oder Enterprise) **oder** ein Anthropic-API-Key
- Ein GitHub-Account

## Schnellstart

```bash
gh repo clone DEIN-GITHUB-NAME/software-factory ~/Projekte/software-factory
cd ~/Projekte/software-factory
./scripts/setup-mac.sh            # mit --mobile zusätzlich Flutter und Android
./scripts/install-local-skills.sh
```

`setup-mac.sh` richtet alles in einem Durchgang ein: Werkzeuge, den Nutzer `factory-agent`, die Factory-Dateien, die Konfiguration, GitHub-Login und Claude-Login (Token aus `claude setup-token`, gespeichert im Schlüsselbund).

Danach:
1. **Projekt anlegen:** `./scripts/new-project.sh mein-projekt` legt das Repo aus der Vorlage an und bindet es samt Labels und Kanban-Board an. Ein bestehendes Repo bindest du mit `./scripts/add-repo.sh dein-name/dein-repo` an.
2. **Factory starten:** `factory start`. Sie startet danach bei jeder Anmeldung von selbst. `factory status` und `factory logs` zeigen, was sie tut.
3. Im Projekt: Briefing in `docs/briefing.md` → `/factory-init` → pro Feature `/factory-write-spec` → `/to-factory`

Die ausführliche Anleitung: [docs/mac-setup.md](docs/mac-setup.md).

## Messen und verbessern

Jeder Lauf wird mit Dauer, Schritten und Ergebnis in `~/Library/Application Support/software-factory/metrics.jsonl` festgehalten. Auswertung:

```bash
factory stats            # alles
factory stats --tage 7   # letzte Woche
```

Weil jede Aufgabe denselben Ablauf durchläuft, siehst du so, ob eine Änderung am Playbook, an den Skills oder am Modell etwas bringt: Laufzeit pro Aufgabe, Anteil Rückfragen, wie oft die Abnahme beim ersten Mal besteht.

## Das Ziel-Repo

Die Factory liest `.factory/setup.json` im Ziel-Repo:

```json
{
  "install": "npm ci",
  "dev": "npm run dev -- -p $PORT",
  "checks": {
    "lint": "npm run lint",
    "typecheck": "npx tsc --noEmit",
    "test": "npm test",
    "build": "npm run build"
  }
}
```

`/factory-init` legt sie passend zum Stack an. Für iOS, Flutter und Android bringen die Stack-Packs fertige Vorlagen mit, z. B. mit `$FACTORY_DESTINATION` für den Simulator des Jobs. Braucht dein Stack Werkzeuge, die auf dem Mac fehlen, nennt `/factory-init` den Befehl zum Installieren.

## Claude-Abo: was ist erlaubt?

Die Factory startet die **unveränderte, offizielle Claude Code CLI** auf deinem eigenen Mac. Angemeldet wird mit deinem eigenen Abo über `claude setup-token`, den Weg, den Anthropic für Skripte und CI dokumentiert ([Authentication](https://code.claude.com/docs/en/authentication)). Das Repo speichert oder teilt keine fremden Logins.

- Abo-Limits gelten für die Factory und deine normale Claude-Nutzung zusammen. Starte mit `maxParallel: 1–2`.
- Für Teams oder wenn du die Factory als Dienst für andere betreibst: `ANTHROPIC_API_KEY` verwenden ([Legal and Compliance](https://code.claude.com/docs/en/legal-and-compliance)).
- Stand: November 2026. Anthropic kann die Regeln ändern, prüf die verlinkte Doku.

## Sicherheit und Grenzen

- Jeder Lauf arbeitet als eigener macOS-Nutzer `factory-agent` ohne Admin-Rechte, in einem eigenen Ordner und mit eigenen Simulatoren und Emulatoren. Dein Home ist für ihn gesperrt. Standard: ein Agent-Lauf gleichzeitig (`maxParallel: 1`).
- Antworten und Änderungswünsche nimmt die Factory nur von dir an (plus `allowedUsers`). Fremde Kommentare sieht der Agent nicht.
- Ein Bau zählt nur, wenn `factory-verify` auf genau dem gepushten Commit grün ist und die Spec unverändert bleibt. Besteht die Abnahme nach zwei Runden nicht, landet der PR mit „Abnahme nicht bestanden“ bei dir, nie als bestanden.
- Der Claude-Login liegt im Schlüsselbund, nicht in einer Datei.
- Die Agents arbeiten mit deinem GitHub-Login. Für mehr Trennung: eigener GitHub-Account für die Factory oder ein Fine-grained Token, der nur deine Factory-Repos erreicht.
- Erprobt auf einem MacBook Pro (M5, 32 GB): iOS mit SwiftUI (Build, Simulator, Abnahme mit Maestro) und Flutter für Android (Emulator, Abnahme mit Maestro). Web-Projekte sind vorgesehen, auf dem Mac aber noch wenig erprobt.

Tests für den Runner: `node --test runner/main.test.ts` (Node 22.6+, ohne GitHub, Simulator und Emulator).

## Lizenz

MIT
