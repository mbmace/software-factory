---
name: take-over
description: Take a GitHub issue away from the Software Factory (or start one locally) and continue it in an Orca worktree on branch factory/<nr>. Stops the factory job, records the hand-over in the issue and summarises where the work stands. For AI Engineering Kit projects on the ai-eng-kit workflow.
argument-hint: "<issue-nr>"
user-invocable: true
disable-model-invocation: true
---

# Take over an issue from the factory

Counterpart: `/hand-back <nr>`. Project rules: `AGENTS.md` → section **Software Factory** (which repos the factory cannot reach, branch rules). Talk to the user in the project's working language (`AGENTS.md` → Key Conventions, or `.ai-eng-kit` → `language`).

Why the order below matters: the factory runner polls every 60 s for open issues labelled `factory`. Removing the label kills a running job. While the label is on, **any comment from the user's account — including one you post with `gh` — counts as an answer** and can start a new factory run. So the label goes first, the comment second.

Conventions: the GitHub remote is `origin`. If `git remote` shows a different name, stop and tell the user to rename it (`git remote rename <name> origin`). `<repo>` below is `gh repo view --json nameWithOwner --jq .nameWithOwner`, `<base>` is `gh repo view --json defaultBranchRef --jq .defaultBranchRef.name`.

## Steps

1. **Read the issue:** `gh issue view <nr> --json number,title,state,labels,body,comments,url`. Note the `factory:*` stage label and the last comment that starts with `<!-- software-factory:` (it says what the factory did last: question, rework findings, failure).
   - Find the spec: the body has `Spec: features/<folder>/spec.md` (from `/to-factory`). No such line → it is a bug issue, or an older issue whose spec is the issue body itself (pocock format). Say which, and work from the issue body.

2. **Stop the factory** (only if the label `factory` is on the issue):
   - `factory status` — is a job for `<repo>#<nr>` running? If yes, tell the user which phase (check / build / accept) is running and that work the job has not pushed yet is lost. Ask before going on.
   - `gh issue edit <nr> --remove-label factory`. Leave the `factory:*` stage label alone; `/hand-back` sets it fresh.
   - Wait until `factory status` no longer lists the job (up to ~2 min, use Monitor with an until-loop, not a foreground sleep). If it is still listed after that, report it and stop.

3. **Record the take-over** — only now, with the label gone:
   `gh issue comment <nr> --body "🧑‍💻 Lokal übernommen (Orca). Die Factory pausiert für dieses Issue, bis es mit /hand-back zurückkommt."` (in the working language)
   Then the board: `factory board <issue-url> Lokal` (puts the issue on the factory board if it is missing; without the label the runner no longer updates its column). If it fails, report it and go on — the board is a display, not the state.

4. **Branch `factory/<nr>`:**
   - `git fetch origin`. Exists `origin/factory/<nr>` → use it. Otherwise create it from `origin/<base>` and push it: `git push -u origin factory/<nr>` (the user's settings ask before pushes — that is expected).
   - The main checkout must not be switched if it has uncommitted changes; work in a worktree instead.
   - **Orca available** (`orca status` succeeds): `orca worktree create --repo path:<repo root> --name issue-<nr> --branch factory/<nr> --base-branch origin/factory/<nr> --issue <nr> --activate`. If a worktree `issue-<nr>` already exists, reuse it and fast-forward it (`git pull --ff-only`). If Orca refuses the existing branch, fall back to `git worktree add ../<repo dir>-issue-<nr> factory/<nr>` and tell the user the path.
   - Touches a repo that `AGENTS.md` lists as out of the factory's reach (e.g. a server repo)? Use the same branch name there, per the project's branch rule; check that repo is clean first.

5. **Summarise where it stands** (read on the branch, not on `<base>`):
   - INDEX status of the feature, whether `design.md` and `tasks.md` exist, which tasks are ticked and which are open (`[user]` tasks stay unticked by design).
   - Open PR: `gh pr list --head factory/<nr> --json number,url,isDraft,statusCheckRollup`.
   - The factory's last finding (rework list, question, failure reason) in two or three sentences.
   - `git log --oneline origin/<base>..factory/<nr>`.

6. **Suggest the next step** — one line, user-initiated as always:
   - no `design.md` → `/architecture PROJ-X`; no `tasks.md` → `/tasks PROJ-X`; open tasks → `/build PROJ-X`
   - acceptance failed / change request → fix exactly those findings on the branch (bug rules of `/build`), then `/qa PROJ-X` in a fresh session
   - acceptance passed (stage `review`) → whatever the acceptance report left open (e.g. a device check it could not do), then the user merges the PR
   - factory question open → the user answers it here; if it changes behaviour, `/refine PROJ-X` on `<base>`

## Never

- comment on the issue while it still carries `factory`
- touch `factory:*` labels here, or delete the branch or the PR
- edit `spec.md` on `factory/<nr>` — spec changes go to `<base>` via `/refine`
