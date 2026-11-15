---
name: ship
description: Finish the current feature branch - secret check, full verify, conventional commit, push, PR link to dev, then hand off for merge + /compact. Use at the end of EVERY feature.
---

# /ship

Run every step in order. Stop and report on the first failure — a red step is never skipped.

## 1. Right branch

```bash
git branch --show-current
```

Must be a `feature/*`, `bugfix/*`, `hotfix/*`, `refactor/*`, `docs/*` or `chore/*` branch (or an older `fix/*`). On
`dev` or `main`: stop — nothing is ever committed there directly. `/ship` is the user's explicit permission for the
last commit and the push of THIS branch, and for nothing else: never a merge, a rebase or a force push.

## 2. Nothing sensitive staged

```bash
git status --porcelain
git diff --stat
git log @{u}..HEAD --oneline   # local commits not pushed yet (if the branch has no upstream: git log dev..HEAD --oneline)
```

Changes that are not this task's stay out of the commit and are left untouched. Commits made while building (under the
approved plan) are never squashed, amended or rebased here.

Stop if any of these appear: `.env`, `.env.*` (except `.env.example`), `_reference/`,
`node_modules/`, `dist/`, or any file that looks like a key/credential dump. Also grep the diff
for accidental secrets (`grep -iE 'mongodb\+srv://[^<]|AKIA|BEGIN (RSA|EC|OPENSSH) PRIVATE|sk_live_|api[_-]?secret\s*[:=]\s*[\x27"][^\x27"<]{8,}'` on `git diff`).

## 3. Review

Run `/code-review` and `/security-review` against this branch's diff (`dev...HEAD` plus any
uncommitted changes) — every time, no exceptions for auth/money/UI work. Fix what they find, or
tell the user why a finding doesn't apply, before moving on.

## 3b. Iron rules

Open `docs/compliance.md` and go through the rows the plan named under "Iron rules touched", plus any row the diff
touched without the plan saying so (a new cookie or storage key, an external host in a script, link, font or image,
a new stored field, a new form, a new `<img>`, text shown to other visitors). For each: is it still true, and is the
row's status and "how it is met" still accurate? Update the row in this same PR when the answer changed, and tell the
user in the hand-off what moved. If the diff changes `package.json` or the lockfile, `pnpm licenses:check` (inside
`pnpm verify` below) must pass; a licence it refuses is decided by the user, never added to the allow-list silently.

## 4. Verify (what CI runs)

```bash
pnpm --filter @app/shared build
pnpm verify
```

Read the tail of the output. If anything is red: fix it, then rerun `pnpm verify` — do not
commit until it is fully green. Report the test count to the user.

## 4b. Refresh the graph

```bash
graphify update .
```

Code only, no LLM, no cost (`graphify-out/` is git-ignored, so nothing from it is committed). If the command is not
on the PATH use `~/.local/bin/graphify`. Tell the user in the hand-off whether the graph was refreshed; if it could
not be, say so.

## 5. Commit

- Stage only the files that belong to this task, by name. `git add -A` only when `git status` (step 2) showed nothing
  that is not this task's; a change that is not this task's is never swept into the commit (`docs/git.md`, 3.7).
- Conventional commit in English, one clear change (`docs/git.md`, section 4): `feat(scope): ...`, `fix(scope): ...`,
  `refactor(scope): ...`, `chore: ...`, `docs: ...`, `test: ...`, `perf`, `build`, `ci`, `style`. Subject ≤ 72 chars, body explains the _why_ when it is not obvious.
- End the message with the attribution line required by the session.

## 6. Push and hand off

First make sure the remote did not move: `git fetch`, then compare the branch with its remote branch. If the remote has
commits this branch lacks, stop and report; never `--force`. Only then:

```bash
git push -u origin $(git branch --show-current)
git log --oneline -1
```

Then reply in Hebrew with exactly (the order is the user's, 2026-11-15: the PR link is the LAST line before the buttons, so nobody scrolls up for it):

1. What shipped (1–3 lines) and the test count.
2. The Git state in one line: the branch, a clean `git status`, nothing unpushed.
3. A PR text in English for the user to paste: what changed, why, the main files, the tests that ran, changes in the database or the
   configuration (or "none"), and the possible security implications (or "none"). End it with the attribution line the session requires.
4. The hand-off checklist for the user:
   - Open the PR and merge it into `dev` (wait for CI to be green).
   - Press "מוזג" below, so the merge can be verified.
5. The PR link, as the last line of the text: `https://github.com/ShalomKumer/New-Bot---09.26/compare/dev...<branch>?expand=1`
   (base is **dev**, never main).

Only after the link is on screen, ask with buttons (`AskUserQuestion`, the user's preference): "המיזוג בוצע?" with the options "מוזג" and
"עוד לא". "עוד לא" ends the turn.

## After "מוזג" (a press or typed)

1. Verify against the remote (`CLAUDE.md`, lifecycle step 5): `git fetch`, the merge commit on `origin/dev`, the branch head an ancestor, no unmerged remote
   branch, `main` untouched. If anything is off, say so and stop.
2. Read the context with `mcp__ccd_session_mgmt__get_usage` (load it with ToolSearch; `context.percentUsed`). At 40% or less say that `/compact` is not needed.
   Above 40% say "כדאי /compact עכשיו" and wait for the user to run it - it is a built-in command that only the user can trigger.
3. Run "מה הלאה" yourself (after the `/compact`, in the first turn of the continued session): the stage report, "Where we stopped" of `docs/roadmap.md`, and the
   next step with buttons. Never start the next feature or stage without the user's yes.
