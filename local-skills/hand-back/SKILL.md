---
name: hand-back
description: Hand an issue that is being worked on locally (branch factory/<nr>) back to the Software Factory - push the state, write a hand-over note, set the right factory stage, then re-add the factory label. Use before leaving the computer. For AI Engineering Kit projects on the ai-eng-kit workflow.
argument-hint: "<issue-nr>"
user-invocable: true
disable-model-invocation: true
---

# Hand an issue back to the factory

Counterpart: `/take-over <nr>`. Project rules: `AGENTS.md` → section **Software Factory** (which repos the factory cannot reach). Talk to the user in the project's working language (`AGENTS.md` → Key Conventions, or `.ai-eng-kit` → `language`).

How the runner reacts (so the stage you set is the right one): it starts work for an issue labelled `factory` according to its stage label — `new` → check, `approved` → build, `review` + a user comment after the factory's last comment + an open PR → change request on that PR, `question`/`rejected`/`failed` + a user comment → continues. `working`, `checking` or `accepting` **without** a running job counts as a lost job (retry once, then `failed`) — never hand back with one of those.

Conventions: the GitHub remote is `origin`; `<repo>` is `gh repo view --json nameWithOwner --jq .nameWithOwner`, `<base>` is `gh repo view --json defaultBranchRef --jq .defaultBranchRef.name`.

## Steps

1. **Read the issue:** `gh issue view <nr> --json number,title,state,labels,body,comments,url`. Label `factory` already on → it is with the factory; stop and say so. Issue closed → stop.
   - The issue must link a kit spec (`Spec: features/<folder>/spec.md`) or be a bug description. An old pocock-format issue (spec in the issue body, tickets as sub-issues) cannot go to the `ai-eng-kit` workflow — stop and explain.
   - The repo must be on the `ai-eng-kit` workflow (`~/.config/software-factory/config.json` → `workflows`) and have `.factory/setup.json` on `<base>`. Otherwise stop and say what is missing (`/factory-setup`).

2. **Repos out of reach:** does the work need changes in a repo that `AGENTS.md` lists as out of the factory's reach (e.g. a server repo) that are not merged there? Tell the user; that part has to be finished locally (or the issue stays local).

3. **Make the branch complete** (in the worktree on `factory/<nr>`):
   - `git status` clean? Otherwise show the changes and ask whether to commit them (commit format `type(PROJ-X): …`).
   - `tasks.md` matches reality: done tasks ticked, nothing ticked that is not done. `[user]` tasks stay unticked.
   - `spec.md` equal to `<base>`: `git diff --quiet origin/<base> -- features/<folder>/spec.md`. If not: stop — spec changes go to `<base>` first (`/refine`), then merge `<base>` into the branch.
   - Quick checks from `.factory/setup.json` → `checks`: the fast ones (format, lint, analyze, typecheck — not the full test suite or builds). Red → fix first or tell the user. (Everything runs in the factory's `factory-verify` anyway.)
   - `git push origin factory/<nr>` (asks before pushing — expected). Note the pushed SHA.

4. **Choose the stage:**
   - open PR from `factory/<nr>` (`gh pr list --head factory/<nr>`) → `review` (the hand-over comment becomes the change request)
   - factory asked a question / rejected, and the user's answer is in the hand-over note → keep `question` / `rejected`
   - never checked by the factory (no stage, or `new`) → `new`
   - spec changed on `<base>` since the factory approved it → `new` (fresh check)
   - otherwise (approved, working, failed, accepting, no PR) → `approved` — the build continues from `tasks.md` on the existing branch

   Show the user the stage and the reason in one line before applying it.

5. **Write the hand-over note** — before the label goes back on, so it is there on the runner's first look. Working language, short, factual:
   ```
   🔁 Zurück an die Factory (Stand factory/<nr> @ <sha>)

   **Erledigt:** …
   **Offen:** … (Tasks aus tasks.md bzw. Befunde aus der Abnahme)
   **Hinweise:** … (Annahmen, Stolperstellen, was nicht angefasst werden soll)
   **Weiter ab:** …
   ```
   The factory agent reads this note (it gets the issue comments), but a build run on stage `approved` starts with `/architecture` by default. So **Weiter ab** must say it explicitly when parts exist, e.g. „`design.md` und `tasks.md` sind fertig und gelten — nicht neu erzeugen. Direkt mit `/build` bei Level 2 (T5–T8) weitermachen.“ On stage `review` name the concrete changes wanted on the open PR.
   `gh issue comment <nr> --body-file <file>`

6. **Apply stage and label:**
   `gh issue edit <nr> --add-label factory:<stage>` plus `--remove-label` for every other `factory:*` label on the issue; then the board column for that stage — `factory board <issue-url> <column>` with `new` → `Neu`, `approved` → `Freigegeben`, `review` → `Review`, `question` → `Rückfrage`, `rejected` → `Abgelehnt` (the runner remembers the column it set last and would not move the card off `Lokal` when the stage equals the one before the take-over); then, last, `gh issue edit <nr> --add-label factory`.

7. **Confirm:** within ~2 min `factory status` should list a job for `<repo>#<nr>` (unless every slot is busy — then it waits its turn). Report the issue link and whether the job started.
   - Offer to close the local worktree (`orca worktree rm` or `git worktree remove`): working on the branch locally while the factory has it leads to diverging pushes.

## Never

- re-add `factory` before the comment and the stage are in place
- hand back with stage `working`, `checking` or `accepting`
- push to `<base>`, merge, or force-push
