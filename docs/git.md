# Git and version control standards

The user's binding rules for working with Git (2026-11-02), adapted to this project. Git protects the history of the
development and the work of the people on it: every change is documented, understandable and recoverable, and nothing
destructive happens, and no shared history is rewritten, without an explicit yes. The first priority is to keep the code
that exists, to lose nothing, to work in order and to keep a history that can be trusted.

`CLAUDE.md` ("Git flow") holds the short version and the lifecycle (`/new-feature`, `/ship`); this file is the full text.

## Where this project differs from the generic text

- **The integration branch is `dev`**, not `develop`. `main` is production only.
- **No `gh` CLI.** A pull request is opened by the user through the compare link
  `https://github.com/ShalomKumer/New-Bot---09.26/compare/dev...<branch>?expand=1`; the PR text is prepared by the
  assistant for the user to paste.
- **The user merges.** The assistant never merges, in the terminal or anywhere else.
- **`/ship` is the explicit permission** for the last commit and the push of the current branch (section 12).
- **Old branches keep their names** (`fix/...`, `chore/...`, and the design branches `feature/design-...`); the history is
  never renamed. The new naming (section 2) is for every branch from 2026-11-02 on.

## 1. Basic principles

1. Git manages the versions of all source code and of the configuration files of the project.
2. No change is made directly on `main` (or `master`), unless the user gives an explicit instruction. On `dev` neither.
3. Every feature, bug fix or significant task has its own branch.
4. Branch names are clear and uniform (section 2).
5. A branch holds nothing that is not related to its task.
6. The history of commits is orderly, clear and easy to follow.
7. Before every significant Git action, the state of the repository is checked.
8. The working directory is never assumed to be clean: it is checked.

## 2. Branch structure and names

| Branch            | Use                                                                                        |
| ----------------- | ------------------------------------------------------------------------------------------ |
| `main`            | The stable production version. Nothing is committed, merged or opened against it by hand.  |
| `dev`             | The central development branch. Every branch is cut from it and merged back by a PR to it. |
| `feature/<name>`  | Developing a new capability.                                                               |
| `bugfix/<name>`   | Fixing a bug that is not urgent.                                                           |
| `hotfix/<name>`   | An urgent fix in the production version.                                                   |
| `refactor/<name>` | Improving the structure of the code with no change in its behaviour.                       |
| `docs/<name>`     | A change in the documentation (and the docs-only design work).                             |
| `chore/<name>`    | Maintenance and configuration (tooling, skills, dependencies).                             |

Names are in English, lowercase, with words separated by a hyphen: `feature/user-authentication`, `bugfix/login-validation`,
`refactor/api-service`. No new branch is made when a fitting one already exists for the task, unless there is a justified
reason. A branch that was merged is never reused. **The code restructure before stage 4 is `refactor/restructure-*`.**

## 3. Before making changes

Before every development task:

1. `git branch --show-current` - which branch.
2. `git status` - the state of the changes.
3. `git diff` - the existing changes.
4. Are there local commits that were not pushed to the remote?
5. Pull the changes of the relevant branch before the work begins, when the flow calls for it.
6. Never overwrite or delete the user's local changes.
7. Changes that are not saved or not related to the task are kept and are never included in the current commit.
8. When the state of the repository is unclear, stop and ask before any action that could affect existing changes.

## 4. Commit rules

1. A commit is made when a **logical, meaningful unit of work** is complete - not for every small change.
2. Every commit is one clear change. Features, bug fixes and unrelated documentation are not mixed in one commit.
3. Messages are clear and in English, in the Conventional Commits form `<type>(<scope>): <description>`, descriptive,
   short and exact.
4. Types: `feat`, `fix`, `refactor`, `docs`, `style`, `test`, `chore`, `perf`, `build`, `ci`.
   Examples: `feat(auth): add user registration`, `fix(api): prevent unauthorized resource access`,
   `refactor(users): separate user service from controller`, `docs(readme): update installation instructions`,
   `test(auth): add login validation tests`.
5. **A commit never holds code that does not work or changes that were not checked**, unless it is an interim commit that
   the user defined explicitly as part of the process.
6. **Who may commit:** nobody commits without the user's permission, and the permission is explicit. In this project it
   comes in two forms: (a) **approving a plan** ("מאשר") allows local commits of logical units, only after the tests of
   the unit passed (`pnpm verify`), only on the feature's own branch; (b) **`/ship`** allows the final commit and the
   push. Anything else (a commit on a task with no approved plan, a fix to something the user did not ask for) is
   proposed first.

## 5. Push and synchronisation

1. **No automatic push** after a commit. A push happens only through `/ship` or on an explicit request.
2. Before a push: it is the right remote and the right branch, the local branch is in sync with its remote branch, and
   the remote changes that could conflict were looked at (`git fetch`, then compare).
3. **No force push by default.** `git push --force` to a shared branch or to a production branch is forbidden.
   `--force-with-lease` only after the impact was understood and the user approved it explicitly.
4. No keys, passwords, `.env` files or sensitive data are pushed (section 10).
5. Before a push of a significant change the relevant tests run and the code is valid (`pnpm verify`).
6. No push to the branch of another user without approval.

## 6. Pull requests and code review

1. Every significant feature or sensitive fix goes through a pull request (base `dev`).
2. Nothing is merged into `main` without a check and an approval under the policy of the project.
3. A pull request includes: a short description of the change; its purpose; the main files and components that changed;
   the tests that ran; changes in the database structure or in the configuration, if there are any; the possible
   security implications.
4. The PR holds no unrelated changes. All the automatic checks pass before the merge.
5. Conflicts are resolved consciously, not by overwriting changes (section 8).
6. A squash merge is preferred where it keeps the history clean; the user chooses the way at the merge in GitHub (so far:
   merge commits, with the branch's own commits kept).

## 7. Protecting the central branches

These are settings in GitHub, which the user controls. The assistant cannot see or change them, so **their state is not
verified** and it is listed in `docs/roadmap.md` ("Before launch"): branch protection on `main` and on `dev`, no direct
push, a pull request required before a merge, the CI checks required, a review where the project is a team's, no deletion
or rewriting of protected branches without the right permission, and permissions by role.

## 8. Merge conflicts

1. A conflict is never resolved automatically without understanding what the changes mean.
2. Both sides are compared and the purpose of each change is identified.
3. Code is never deleted only to make a conflict go away.
4. A conflict in business logic or in sensitive code (money, exchange, auth, the unique indexes): stop and show the
   problem before deciding.
5. After a resolution the relevant tests run.
6. No conflict markers are left in the code (`<<<<<<<`, `=======`, `>>>>>>>`).

## 9. Dangerous operations - forbidden without the impact shown and an explicit yes

1. `git reset --hard`
2. `git clean -fd`
3. `git push --force`
4. `git push --force-with-lease`
5. `git rebase` on a shared or remote branch that others already have.
6. **Deleting a branch - local or remote, merged or closed.** (The user's rule, 2026-11-02, on top of the rule that
   already stood: the assistant never deletes a branch, ever; if one must go, the user does it.)
7. Deleting commits or changing a history that was shared with others.
8. `git checkout -- .` or `git restore .` where they could delete existing changes.
9. A stash that could lose changes.
10. Any other action that could lose code, overwrite changes or change a shared history.

Before a dangerous action it is explained: **what it does, which files or commits could be hurt, whether the changes can
be recovered, and what the safer alternative is.**

## 10. Information security and files

1. `.gitignore` fits the project.
2. No `.env`, private keys, passwords or credentials in Git.
3. No dependency folders such as `node_modules`, and no build output that does not need version control.
4. No log files, temporary files or sensitive personal information.
5. Every file is checked before it enters a commit (`/ship` step 2 greps the diff for secrets).
6. Secret scanning and tools that find exposed keys are used where available (GitHub's secret scanning is a setting the
   user controls; see section 7).
7. **A key or a password that was exposed in the history is revoked and replaced, even if a later commit removed it.**
8. Deleting a file from the current version does not remove it from the history.
9. The history is never rewritten to remove a secret without a plan, coordination and approval, above all in a shared
   repository.

## 11. Tags, releases and versions

1. Git tags mark stable versions. 2. Semantic Versioning, `MAJOR.MINOR.PATCH`: MAJOR for a change that is not backward
   compatible, MINOR for a new backward-compatible capability, PATCH for a fix or an improvement that breaks nothing.
2. Significant changes are documented in every release. 4. No release before the right tests. 5. A tag of a published
   version is not changed without a justified reason and coordination. No tag exists yet: the first one comes with the first
   production release (stage 8).

## 12. Special rules for the assistant

1. Before every development task the state of Git is checked (section 3).
2. It is not assumed that the user wants a commit or a push at the end of a task.
3. No commit, push, merge or rebase without an explicit request or the permission of section 4.6; and no merge or rebase
   at all by the assistant in this project.
4. The assistant never deletes, restores or overwrites changes that the user made.
5. The changes of the current task are kept apart from earlier changes.
6. **Before a task ends, a summary is shown:** which files changed; what changed in each; whether new files were added;
   whether tests ran (and their result); and the current state of Git (branch, `git status`, unpushed commits).
7. Unsaved changes that do not belong to the task stay untouched.
8. When a conflict or a risk of losing information is found, the assistant stops and asks.

## The fixed work cycle of the assistant

1. **Check Git:** `git status` and the current branch.
2. **Understand the task:** the architecture and the relevant files.
3. **Plan:** the files and the structure are shown before the implementation (the plan of `/new-feature`).
4. **Develop:** focused changes only.
5. **Test:** the tests run and there are no regressions (`pnpm verify`).
6. **A final Git check:** `git status` and `git diff`, to see what really changed.
7. **Summary:** the changes are presented, and the assistant waits for the instruction before a commit or a push
   (where the plan was approved, section 4.6 allows the local commits of finished units; the push is `/ship`'s).
