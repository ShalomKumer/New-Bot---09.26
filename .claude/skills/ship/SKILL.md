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

Must be a `feature/*`, `fix/*`, or `chore/*` branch. On `dev` or `main`: stop — nothing is ever
committed there directly.

## 2. Nothing sensitive staged

```bash
git status --porcelain
git diff --stat
```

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

- Stage only the files that belong to this feature (`git add -A` is fine after step 2 passed).
- Conventional commit in English: `feat(scope): ...`, `fix(scope): ...`, `chore: ...`,
  `docs: ...`, `test: ...`. Subject ≤ 72 chars, body explains the _why_ when it is not obvious.
- End the message with the attribution line required by the session.

## 6. Push and hand off

```bash
git push -u origin $(git branch --show-current)
git log --oneline -1
```

Then reply in Hebrew with exactly:

1. What shipped (1–3 lines) and the test count.
2. The PR link: `https://github.com/ShalomKumer/New-Bot---09.26/compare/dev...<branch>?expand=1`
   (base is **dev**, never main).
3. The hand-off checklist for the user:
   - Open the PR and merge it into `dev` (wait for CI to be green).
   - Say "מוזג" so the merge can be verified.
   - Run `/compact` (or open a new session) — required before the next feature starts.

Do not start any new work until the user confirms the merge and the context was compacted.
