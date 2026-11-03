---
name: new-feature
description: Start a new feature branch from a fresh dev. Verifies the previous branch was merged, syncs dev, creates the branch, then plans before coding. Use at the start of EVERY feature.
---

# /new-feature <branch-name>

Branch name: `$ARGUMENTS`. Must match `(feature|bugfix|hotfix|refactor|docs|chore)/<kebab-case>` (lowercase English words
separated by hyphens; `docs/git.md`, section 2). If missing or
invalid, ask the user for a name and stop.

Run every step in order. Stop and report on the first failure — never "work around" a red step.

## 1. Clean slate

```bash
git status --porcelain
```

If anything is listed, stop: tell the user what is uncommitted and ask whether to `/ship` it
first or discard it. Never stash silently.

## 2. Verify the previous feature landed

```bash
git fetch --prune
git branch -r --merged origin/dev
git branch -r --no-merged origin/dev
```

- If any `origin/feature/*`, `bugfix/*`, `hotfix/*`, `refactor/*`, `docs/*`, `fix/*` (the older name) or `chore/*` branch is NOT merged into
  `origin/dev`, stop and show the user the open PR link
  `https://github.com/ShalomKumer/New-Bot---09.26/compare/dev...<branch>?expand=1`.
  Rule: the next feature does not start until the previous one is merged.
- Confirm `origin/main` was not touched: `git log --oneline -1 origin/main` must still be the
  last production merge. If `main` moved unexpectedly, stop and tell the user.

## 3. Check the roadmap commitment

Read `docs/roadmap.md`'s "Committed next" section. If it names a branch and
`$ARGUMENTS` is a different one, stop and ask the user directly: they are
skipping a commitment they made explicitly conditional on it not being
forgotten - name what it was, and proceed only if they confirm. Once that
commitment ships (or the user explicitly drops it), remove it from the
roadmap in the same PR so it does not block the next check forever.

## 4. Sync dev and branch

```bash
git checkout dev
git pull --ff-only
git checkout -b $ARGUMENTS
git branch --show-current
```

Never delete a branch here or anywhere else — not even one already merged into `dev`. A closed
branch is simply never reused; if it should go, the user removes it themselves.

## 5. Plan before code

Tell the user to switch to **Opus** for this planning step (architecture/design work), and wait
for their confirmation before writing the plan.

Reply in Hebrew with a short plan (max ~15 lines):

- Goal in one sentence.
- **The folder structure first**, as a short tree of what is added or moved, before any code (the user's architecture rule,
  `CLAUDE.md`, "Code conventions"): one job per file, UI, logic and API calls apart.
- Files to add/change (paths).
- Tests to write (including edge cases).
- Security/money-safety points that apply.
- **Iron rules touched:** the ids from `docs/compliance.md` (for example `L4, A1, C2`), or "none". Read the
  rows of the area first. Adding a cookie, a stored field, a third-party script, a font, an icon, a form, or text
  that other visitors will see always touches at least one. A row that the feature would turn from _Met_ into
  something else is a reason to stop and ask.
- Open questions, if any.

Wait for the user's approval ("מאשר"). Once approved, tell the user to switch to **Sonnet** for
the execution (regular coding/mechanical work) and wait for their confirmation before writing any
code.
