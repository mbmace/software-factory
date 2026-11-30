---
name: to-factory
description: Hand an approved feature spec to the Software Factory by creating a GitHub issue with the factory label that points to the spec. With --local, create the same issue without the label, for work done locally first. Use after /write-spec, once the spec is committed and pushed.
argument-hint: "PROJ-X [--local]"
user-invocable: true
disable-model-invocation: true
---

# An die Software Factory übergeben

Übergibt eine fertige, vom Menschen abgenommene Spec an die Software Factory.

**Mit `--local`** (z. B. `/to-factory PROJ-39 --local`): Das Issue wird genauso angelegt, aber **ohne** das Label `factory`. Die Factory lässt es dann in Ruhe, du arbeitest lokal daran und kannst es später an die Factory abgeben (im Projekt mit `/hand-back <nr>`, sonst Label `factory` setzen). Alles andere ist gleich; die Unterschiede stehen bei den Schritten.

## Schritte

1. **Spec finden:** `ls -d features/<PROJ-X>-*/` → darin muss `spec.md` liegen. Gibt es keine, abbrechen: „Für <PROJ-X> gibt es noch keine Spec. Erst `/write-spec`."

2. **Prüfen, dass die Spec auf GitHub liegt.** Die Factory liest sie vom Standard-Branch, nicht von deinem Rechner.
   - Standard-Branch: `gh repo view --json defaultBranchRef --jq .defaultBranchRef.name`
   - `git fetch origin` und prüfen, dass `spec.md` auf `origin/<standard-branch>` identisch ist: `git diff --quiet origin/<standard-branch> -- features/<ordner>/spec.md`
   - Ist sie lokal geändert, nicht committet oder nicht gepusht: dem Nutzer sagen, was fehlt, und fragen, ob du committen und pushen sollst. Nicht ungefragt pushen.

3. **Doppelte Übergabe vermeiden:** `gh issue list --state open --search "<PROJ-X> in:title" --json number,title,labels,url` (ohne Label-Filter, damit auch lokale Issues auffallen). Gibt es schon ein offenes Issue, dessen Link zeigen und abbrechen:
   - mit Label `factory`: „Die Factory hat <PROJ-X> schon: <link>.“
   - ohne Label: „<PROJ-X> liegt schon als lokales Issue vor: <link>.“ Ohne `--local` dazu: Zur Factory gibt man es mit `/hand-back <nr>` ab (falls das Projekt den Skill hat), sonst mit dem Label `factory`. Kein zweites Issue anlegen.

4. **Issue anlegen:**
   - Titel: `<PROJ-X>: <Feature-Name aus der Spec>`
   - Label: `factory`. Mit `--local`: kein Label.
   - Text:
     ```
     Spec: features/<ordner>/spec.md

     <ein Satz, worum es geht, aus den User Stories>

     **Akzeptanzkriterien (Kurzfassung, IDs wie in der Spec, z. B. AK-1 oder AC-1):**
     - AK-1: …
     - AK-2: …

     _Die Spec ist der Vertrag. Die Factory baut danach und meldet sich hier bei Fragen._
     ```
     Mit `--local` lautet die letzte Zeile: `_Die Spec ist der Vertrag. Wird zunächst lokal bearbeitet; die Factory übernimmt erst, wenn das Label factory gesetzt ist._`
   - Befehl: `gh issue create --label factory --title "…" --body-file <datei>`. Mit `--local`: `gh issue create --title "…" --body-file <datei>` (ohne `--label`).
   - `features/INDEX.md` hier **nicht** ändern. Den Status pflegt ab jetzt die Factory in ihrem Branch.

5. **Rückmeldung an den Nutzer:** Issue-Link und der Hinweis, dass die Factory es innerhalb einer Minute übernimmt. Fortschritt über die Labels am Issue bzw. das Board.
   - Mit `--local`: erst aufs Board, damit lokale Arbeit dort sichtbar ist: `factory board <issue-url> Lokal` (schlägt es fehl, nur melden; das Board ist Anzeige, nicht Zustand). Dann Issue-Link und der nächste Schritt: im Projekt mit `/take-over <nr>` (legt Branch `factory/<nr>` und Worktree an), falls es den Skill gibt; sonst den Branch `factory/<nr>` von `<standard-branch>` anlegen, denn die Factory arbeitet später auf genau diesem Branch weiter.
