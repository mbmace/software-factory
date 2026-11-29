# Software Factory auf dem Mac einrichten

Die Factory läuft auf deinem Mac, neben deiner normalen Arbeit. Ein kleiner Dienst (der Runner) schaut jede Minute nach Issues mit dem Label `factory`. Die eigentliche Arbeit machen Claude-Code-Agents unter einem eigenen macOS-Nutzer `factory-agent` ohne Admin-Rechte. Er kommt nicht an deine Dateien, deine Schlüssel oder deine Simulatoren.

**Was du brauchst:**

- Einen Mac mit Apple Silicon. Empfohlen sind 32 GB RAM und 50 GB freier Speicher; für Web und iOS reichen auch 16 GB.
- Xcode aus dem App Store, einmal geöffnet (Komponenten installiert, Lizenz bestätigt)
- [Homebrew](https://brew.sh)
- Ein Claude-Abo (Pro, Max, Team oder Enterprise) **oder** einen Anthropic-API-Key
- Einen GitHub-Account

## 1. Factory klonen

Leg die Factory an einen festen Ort. Der Dienst und die lokalen Skills zeigen auf diesen Ordner. **Verschieb ihn danach nicht.**

```bash
cd ~/Projekte
gh repo clone DEIN-GITHUB-NAME/software-factory
cd software-factory
```

Nimm am besten deinen eigenen Fork. Dann landen die Vorschläge des Verbesserungs-Laufs (Schritt 9) bei dir.

## 2. Einrichten

```bash
./scripts/setup-mac.sh
```

Baust du auch Flutter- oder Android-Apps, häng `--mobile` an. Das installiert zusätzlich Flutter und das Android-SDK für den Agenten (rund 10 GB).

Das Skript fragt an einigen Stellen nach deinem Mac-Passwort (sudo). Es erledigt:

1. Es prüft Xcode und Homebrew und installiert `gh`, `jq`, `git`, `node`, Java 17 und `bun`.
2. Es legt den Nutzer `factory-agent` an, im Anmeldefenster ausgeblendet, und sperrt dein Home für andere Nutzer.
3. Es installiert Claude Code, [Maestro](https://maestro.mobile.dev) (Abnahme von Apps im Simulator) und Playwright mit Chromium (Abnahme und Screenshots von Web-Apps) für `factory-agent`.
4. Es installiert die Factory-Dateien nach `/usr/local/share/software-factory` und das Startprogramm für Jobs (`scripts/install-mac.sh`).
5. Es legt die Konfiguration unter `~/.config/software-factory/config.json` an und den Befehl `factory`.
6. Es meldet dich bei GitHub an (`gh auth login -s project`). `project` gibt der Factory das Recht, dein Kanban-Board zu bearbeiten.
7. Es speichert deinen Claude-Login im Schlüsselbund, siehe Schritt 3.

Du kannst es jederzeit erneut ausführen. Erledigtes überspringt es. Am Ende listet es auf, was noch fehlt.

## 3. Claude anmelden

**Variante A: dein Claude-Abo.** Öffne ein zweites Terminal und führe aus:

```bash
claude setup-token
```

Du meldest dich im Browser an und bekommst einen langen Token, der mit `sk-ant-oat` beginnt. Diesen Weg dokumentiert Anthropic für Skripte und Automatisierung. Kopier ihn und füge ihn ein, wenn `setup-mac.sh` danach fragt. Später geht das jederzeit mit:

```bash
factory token
```

Der Token liegt danach nur im Schlüsselbund (Dienst `software-factory`). Er steht in keiner Datei und taucht nie als Aufrufparameter auf.

**Wichtig zu den Limits:** Die Factory verbraucht dieselben Nutzungslimits wie deine normale Arbeit mit Claude. Wenn sie nachts entwickelt, hast du morgens entsprechend weniger übrig.

**Variante B: API-Key.** Für Teams oder wenn du die Factory als Dienst für andere betreibst, nimm einen Anthropic-API-Key aus der [Console](https://console.anthropic.com) und wähle bei `factory token` die 2. Abgerechnet wird dann nach Verbrauch.

Mehr dazu: [Authentication](https://code.claude.com/docs/en/authentication) und [Legal and Compliance](https://code.claude.com/docs/en/legal-and-compliance) in der Claude-Code-Doku. Anthropic kann die Regeln ändern; prüf die Doku, bevor du startest.

## 4. Lokale Skills installieren

```bash
./scripts/install-local-skills.sh
```

Danach hast du in jedem Projekt diese Befehle in Claude Code (eine laufende Claude-Code-Sitzung vorher neu starten):

- `/factory-init`: richtet ein Projekt ein (Produktbeschreibung, Stack, Design, Feature-Liste)
- `/factory-write-spec`: erarbeitet mit dir im Interview die Spezifikation für ein Feature
- `/to-factory`: übergibt eine fertige Spec als GitHub Issue an die Factory

Die Skills sind Verknüpfungen auf den Factory-Ordner. Updates holst du dir mit `factory update`. Hast du den Ordner doch verschoben, führ `./scripts/install-local-skills.sh` am neuen Ort noch einmal aus.

## 5. Ein Projekt anbinden

Die Factory arbeitet nur in Repos, die du ihr ausdrücklich gibst. Beim Anbinden legt sie die Status-Labels im Repo an, trägt es in ihre Konfiguration ein und erstellt beim ersten Mal das Kanban-Board „Software Factory“ in deinem GitHub-Account.

### Neues Projekt (empfohlen)

Wechsle in den Ordner, in dem das Projekt liegen soll (z. B. `~/Projekte`). Den Projektordner legt das Skript selbst an:

```bash
~/Projekte/software-factory/scripts/new-project.sh mein-projekt
```

Das Skript legt auf GitHub ein privates Repo aus der Vorlage an (mit `--public` am Ende ein öffentliches), klont es und bindet es an die Factory an, inklusive Labels und Board. Den Link zum Board zeigt es am Ende an.

Dann im neuen Projektordner:

1. Leg eine kurze Projektbeschreibung als `docs/briefing.md` ab: Was soll entstehen, für wen, was ist wichtig?
2. Starte Claude Code und führe `/factory-init` aus. Claude stellt dir Fragen und legt daraus Produktbeschreibung, Stack, Design-Vorgaben und die Feature-Liste an, inklusive `.factory/setup.json` mit den Befehlen für Installation und Prüfungen.
3. Prüf das Ergebnis und push es.

### Bestehendes Repo

```bash
~/Projekte/software-factory/scripts/add-repo.sh dein-github-name/dein-repo
```

Führ danach im Projekt ebenfalls `/factory-init` aus, damit die Factory Stack und Prüfbefehle kennt. Für iOS-, Flutter- und Android-Projekte trägt `/factory-init` das passende Stack-Pack in `docs/stack.md` ein.

Alle Repos landen auf demselben Board.

## 6. Die Factory starten

```bash
factory start
factory status
```

`factory start` richtet den Runner als LaunchAgent ein. Er startet danach bei jeder Anmeldung von selbst und nach einem Absturz neu. Das Log siehst du mit `factory logs` (Strg+C beendet nur die Anzeige). Dort sollte `runner:started` stehen.

Alle Befehle zeigt `factory` ohne Argument:

| Befehl | Was er tut |
|---|---|
| `factory start` / `stop` / `restart` | Runner starten, beenden (laufende Jobs laufen zu Ende), neu starten |
| `factory status` | Läuft der Runner? Welche Jobs sind aktiv? |
| `factory logs` | Log live ansehen |
| `factory stats` | Auswertung der Läufe (Schritt 9) |
| `factory improve` | Verbesserungs-Lauf anstoßen |
| `factory update` | Neue Version holen und installieren |
| `factory token` | Claude-Login im Schlüsselbund speichern |

**Ruhezustand:** Solange der Runner läuft, hält er den Mac bei Untätigkeit wach. Zugeklappt im Akku-Betrieb schläft der Mac trotzdem; dann pausiert die Factory und macht nach dem Aufwachen weiter. Startest du den Mac neu, während ein Job läuft, meldet die Factory ihn danach als fehlgeschlagen. Ein Kommentar im Issue startet ihn erneut.

## 7. Die erste Aufgabe übergeben

1. In Claude Code: `/factory-write-spec`. Claude arbeitet die Spec im Interview mit dir aus und legt sie unter `features/PROJ-1-name/spec.md` ab.
2. Lies die Spec durch. **Die Spec ist der Vertrag:** Die Factory entwickelt genau das, was drinsteht, und ändert sie nie.
3. Commit und push.
4. `/to-factory`. Das legt ein GitHub Issue mit dem Label `factory` an, das auf die Spec zeigt.

Innerhalb einer Minute übernimmt die Factory. Den Fortschritt siehst du auf dem Board:

| Status | Was passiert | Was du tust |
|---|---|---|
| **Neu** | Issue wurde angelegt | – |
| **In Prüfung** | Ein Agent prüft, ob die Spec testbar und widerspruchsfrei ist, und schreibt Testszenarien | – |
| **Rückfrage** | Etwas ist unklar | Im Issue antworten |
| **Abgelehnt** | So nicht umsetzbar | Spec überarbeiten, pushen, im Issue kommentieren |
| **Freigegeben** | Wartet auf einen freien Platz | – |
| **In Arbeit** | Ein zweiter Agent entwickelt: Architektur, Umsetzung, Tests | – |
| **Abnahme** | Ein dritter, unabhängiger Agent testet die Szenarien: Web-Apps im Browser, iOS-Apps im Simulator, Android- und Flutter-Apps im Emulator. Der Entwickler-Agent hat die Szenarien nie gesehen. Findet die Abnahme Fehler, geht es zurück in die Arbeit (höchstens zweimal). Ist es danach immer noch nicht bestanden, landet der PR mit dem deutlichen Hinweis „Abnahme nicht bestanden“ bei dir | – |
| **Review** | Pull Request mit Belegen und Screenshots ist fertig | Prüfen und mergen |
| **Fertig** | Gemergt | – |
| **Fehlgeschlagen** | Technisch hängen geblieben | Im Issue kommentieren, dann versucht die Factory es erneut |

Bei jeder Rückfrage, Ablehnung oder Fehlermeldung genügt ein Kommentar im Issue. Die Factory sieht ihn beim nächsten Durchlauf und macht weiter.

**Bugs** brauchen keine Spec: Leg ein Issue mit dem Label `factory` an und beschreib, was falsch ist und was du stattdessen erwartest.

## 8. Ergebnis prüfen und mergen

Im Pull Request findest du, was umgesetzt wurde, jedes Akzeptanzkriterium mit Ergebnis, die Annahmen der Factory, die Ergebnisse der Prüfungen, Screenshots und den Bericht der Abnahme. Ganz unten steht eine Einschätzung: „Sicher“ oder „Bitte genau prüfen“.

Ausprobieren kannst du den Stand lokal: Branch auschecken und wie gewohnt starten, bei Apps in deinem eigenen Simulator. Die Simulatoren und Emulatoren der Factory sind nur für ihre Jobs da und werden danach gelöscht.

Gefällt dir etwas nicht, schreib es ins Issue. Die Factory arbeitet dann am selben Pull Request weiter. Passt alles, mergst du. **Gemergt wird immer von dir, nie von der Factory.**

## 9. Messen und verbessern

Jeder Lauf wird mit Dauer, Schritten und Ergebnis gespeichert (`~/Library/Application Support/software-factory/metrics.jsonl`). Auswertung:

```bash
factory stats                          # alles
factory stats --tage 7                 # letzte Woche
factory stats --seit 2026-11-20        # ab einem Datum, z. B. seit einer Änderung
```

Du siehst unter anderem die Laufzeit pro Aufgabe, wie oft die Prüfung zurückfragt und wie oft die Abnahme beim ersten Mal besteht.

**Verbesserungs-Lauf:** Die Factory kann ihre eigenen Läufe auswerten und konkrete Änderungen an Playbook und Skills vorschlagen:

```bash
factory improve
```

Ein Agent schaut sich Metriken, Rückfragen, Abnahme-Befunde und deine Änderungswünsche an. Findet er ein Muster mit mindestens zwei Belegen, öffnet er einen Pull Request in **deiner Kopie** des Factory-Repos (`factoryRepo` in der Konfiguration). Sonst legt er ein Issue mit der Auswertung an. Sinnvoll wird das ab etwa 20 Läufen.

Hast du einen Verbesserungs-PR gemergt, holst du die neue Version mit `factory update`.

> Damit Verbesserungs-PRs bei dir landen, brauchst du eine eigene Kopie: Ist der Factory-Ordner ein Klon deines Forks, trägt `add-repo.sh` ihn automatisch als `factoryRepo` ein. Sonst trägst du ihn später in `~/.config/software-factory/config.json` ein.

## 10. Einstellungen

Die Konfiguration liegt in `~/.config/software-factory/config.json`. Die wichtigsten Werte:

| Feld | Vorlage | Bedeutung |
|---|---|---|
| `maxParallel` | `1` | Wie viele Agent-Läufe gleichzeitig laufen (Prüfung, Entwicklung, Abnahme, Verbesserung), über alle Repos zusammen |
| `model` | `opus` | Modell für alle Agents |
| `jobTimeoutMinutes` | `120` | Danach wird ein Lauf abgebrochen |
| `workflow` | `starter-kit` | Entwicklungsworkflow für alle Repos. `workflows` legt ihn pro Repo fest |
| `allowedUsers` | `[]` | Weitere GitHub-Nutzer, deren Antworten und Änderungswünsche die Factory annimmt. Dein eigener Login zählt immer |
| `improve.everyDays` | `0` (aus) | Automatischer Verbesserungs-Lauf alle X Tage. Sonst nur mit `factory improve` |
| `agentUser` | `factory-agent` | macOS-Nutzer, unter dem die Jobs laufen |

Nach Änderungen: `factory restart`.

Grob gerechnet braucht ein Lauf mit iOS-Simulator 4–6 GB Arbeitsspeicher, einer mit Android-Emulator und Gradle 6–8 GB. Mit 32 GB RAM gehen meist zwei Läufe gleichzeitig neben deiner eigenen Arbeit. Mehr Parallelität verbraucht vor allem schneller deine Claude-Limits; mit einem Pro-Abo ist `1` die sicherere Wahl.

## 11. Sicherheit

- **Eigener Nutzer:** Die Agents laufen als `factory-agent` ohne Admin-Rechte. Dein Home ist für ihn gesperrt (`chmod 700`). Dein Nutzer darf über sudo genau ein Programm als `factory-agent` starten (`/usr/local/libexec/software-factory/sf-job`), sonst nichts.
- **Zugangsdaten:** Den Claude-Login bekommt ein Job nur über seine Umgebung, den GitHub-Login ebenso. Die Factory-Dateien unter `/usr/local/share/software-factory` gehören root und sind für den Agenten nur lesbar.
- **Eigene Geräte:** Jeder Job bekommt eigene Simulatoren und Emulatoren (Namen `sf-<job>-…`), einen eigenen adb-Server und eigene Ports. Er sieht deine Geräte nicht, du seine nicht.
- **Wer darf mitreden:** Die Factory nimmt Antworten und Änderungswünsche nur von dir an (und von Personen unter `allowedUsers`). Kommentare anderer ignoriert sie und zeigt sie dem Agent nicht. Aufgaben einstellen kann jeder, der im Repo Labels setzen darf. Bind trotzdem zuerst private Repos an.
- **Grenzen:** Der Agent arbeitet mit deinem GitHub-Login. Für mehr Trennung: eigener GitHub-Account für die Factory oder ein Fine-grained Token, der nur deine Factory-Repos erreicht.

## 12. Wenn etwas hakt

| Problem | Lösung |
|---|---|
| Nichts passiert nach `/to-factory` | `factory status` und `factory logs` ansehen. Hat das Issue das Label `factory`? Ist das Repo mit `add-repo.sh` angebunden? |
| `config:error … Weder CLAUDE_CODE_OAUTH_TOKEN noch ANTHROPIC_API_KEY` | `factory token`, dann `factory restart` |
| `board:error` im Log | `gh auth refresh -s project`, dann `factory restart` |
| Status **Fehlgeschlagen** | Der Fehler steht als Kommentar im Issue. Ursache beheben, dann im Issue kommentieren |
| Werkzeug fehlt dem Agenten (Maestro, Playwright, Flutter, Android-SDK) | `./scripts/setup-mac.sh` erneut ausführen, für Flutter und Android mit `--mobile`. Das Skript zeigt, was fehlt |
| Simulator oder Emulator startet nicht | Job-Log im Issue ansehen. Ein neues Xcode braucht oft einmal `xcodebuild -runFirstLaunch`; Android-Images installiert `install-agent-mobile.sh` |
| Claude-Limit erreicht | Die Läufe schlagen fehl, bis dein Limit zurückgesetzt ist. `maxParallel` senken oder auf API-Key umsteigen |
| Neue Version der Factory holen | `factory update` |

## Was die Factory nie tut

- Sie ändert nie deine Spec.
- Sie mergt nie selbst.
- Sie rät nicht bei Unklarheiten, sondern fragt im Issue nach.
- Sie meldet nie „bestanden“, wenn die Checks nicht grün sind oder ein Testszenario durchfällt.
- Sie arbeitet nur in Repos, die du mit `add-repo.sh` angebunden hast.
- Sie ändert nie die Signing-Einstellungen deiner Apps.
