# The code restructure

The user's architecture rule (2026-10-19, `CLAUDE.md`, "Code conventions") applied to the code written before it: every
file in the folder an experienced programmer would choose, one job per file, the screen, the logic and the API calls
apart, and a short comment on every function. It runs between stage 3 (closed by the user on 2026-11-03) and stage 4.

This file is the audit of 2026-11-03 (branch `refactor/restructure-audit`, read only: no code moved in it) and the plan
the branches after it follow. **All four branches are built (2026-11-03, 2026-11-04, 2026-11-09 and 2026-11-09, `refactor/restructure-api-identity`,
`refactor/restructure-api-trading`, `refactor/restructure-web-foundation` and `refactor/restructure-web-pages`; what each did
is under "The branches, in order")** and merged (PRs #69, #71, #72 and #73): the restructure is done. Each branch updated this file when it landed.

> The paths below are those of the time. Stage 4 (branch 13, 2026-11-22) deleted `components/` but for the route guards and `RouteFocus`, which are in `src/routing/` now,
> and moved the look's components to `src/dna/`; `docs/web.md` has the folders as they are.

## What it is, and what it is not

- **It is** moving files, splitting a file that holds more than one job, and adding the missing comments, so that a
  newcomer sees what happens and where each thing lives.
- **It is not** a change in behaviour, a deletion, a renamed route or field, a new feature, a new dependency or a new
  look (the look is stage 4). **Decided by the user, 2026-11-03:** removing the route `PATCH /api/connections/:id/account`
  and a strategy's `imageUrl` field, which `docs/design/trading.md` had placed "in the restructure", moved to stage 4: a
  removal changes what the API does, and a `refactor/` branch proves it changed nothing by tests that did not change.

## The rules of every restructure branch

1. **A move or a split, never a changed line of logic.** A split cuts a file along a seam that is already there (its
   error classes, its types, a helper, one use case) and pastes the piece whole. Exported names stay the same.
2. **Tests move with their code, and only paths change in them:** the import paths, and the file paths that a few tests
   name on purpose ("Tests that read the code by path", below). Never a count, a value, a message or an expectation.
   A test that needs one of those changed means the behaviour moved: stop, undo the chunk, and ask.
3. **`git mv` for every move**, so `git log --follow` keeps the history. In a split, the original file keeps its name
   and the part that stays.
4. **Relative imports with the `.js` extension stay.** No path aliases, no codemod package, no new tool: the strict
   typecheck finds every broken import. Where many files import one entry (`api/authClient.ts`, `contexts/AuthContext.tsx`),
   the old file stays as the entry of its new folder and only re-exports, so the callers keep their imports.
5. **A chunk is one folder or one file.** After each: `pnpm verify`, `graphify update .`, and a local commit under the
   approved plan (`docs/git.md`, 4.6).
6. **A doc that names a moved path changes in the same chunk.** Source paths appear on 26 lines of `docs/web.md`, 6 of
   `CLAUDE.md`, 4 of `docs/compliance.md` and one to three of a dozen other docs; `git grep` the old path before every
   commit.
7. **Every function the branch touches gets its short comment** if it has none.
8. **Never rewritten** - the rules of `CLAUDE.md`, "Security non-negotiables", rest on these. Each one is moved whole,
   except where this file names a split (the auth context, web point 4), and then it is cut only along the seams of rule 1
   under the QA agent:
   `platform/crypto/secret-box.ts`, `connections/exchange-key.ts` (the one door for keys, the withdrawal refusal), the
   unique indexes and `scripts/db-indexes.ts`, `auth/password/lockout.ts` (an attempt claimed before the password is looked at),
   the audit's `recordStrict` (a look recorded before it is answered), `account/data-export/personal-data-map.ts`,
   `auth/session/cookies.ts` with `clearAllCookies`, `platform/http/no-store.ts`, `auth/session/session-lifetime.ts`, and on the web
   `contexts/AuthContext.tsx` with `lib/sessionSync.ts` (a change of person rebuilds the app and reaches every tab).
9. **One QA agent** (read only, `CLAUDE.md`, "Feature lifecycle") on each api branch and on the web foundation branch,
   once, on the finished diff. None on the web pages branch.
10. **The model:** the short plan of each branch (it points at this file) on Opus, the moves on Sonnet (the user,
    2026-11-03).

## What the audit measured

A script over `git ls-files` (the source files, tests left out) counted the lines, the top-level declarations and those
with no comment right above them, and on the web the hooks and the components in one file; `git grep` followed the
imports between feature folders; the code graph (`graphify`) gave the most connected names. Methods inside a factory and
handlers inside a component are not counted, so the counts of functions with no comment are a floor; how many of the
uncounted ones lack a comment is not known, so the true share may be higher or lower than the percentages below.

| Area              | Source files |  Lines | Test files | Over 300 lines | Over 200 lines | Top-level functions with no comment |
| ----------------- | -----------: | -----: | ---------: | -------------: | -------------: | ----------------------------------- |
| `apps/api`        |          152 | 16,098 |         59 |             13 |             25 | 134 of 363 (37%)                    |
| `apps/web`        |          152 | 15,997 |         91 |             10 |             24 | 154 of 318 (48%)                    |
| `packages/shared` |           10 |    469 |          8 |              0 |              0 | 7 of 14                             |

The most connected names are `renderApp`, `Alert`, `Button`, `createApp`, `ApiError`, `describeError`, `useAuth` and
`createFakeAuthClient` (80 to 108 edges each). They keep their names; a move of their file touches dozens of imports, so
each moves in a chunk of its own.

What already holds: the api is feature-first (`modules/<feature>/` with routes, service, schemas, model and tests side by
side, `platform/` for what crosses), every JSON request body goes through `validateBody` (the one binary body, a guide's
picture, is read by `express.raw` and checked by `guides/guide-image-type.ts`), and on the web no file but `api/http.ts`
calls `fetch`.

## What was found, and the change for each

### `apps/api`

**1. Services that hold three jobs.** The large services each keep their error classes, their types and views, and one
factory with every use case inside it.

| File                                                       | Lines | Inside                                                                                                    |
| ---------------------------------------------------------- | ----: | --------------------------------------------------------------------------------------------------------- |
| `modules/connections/connection.service.ts`                |   784 | 6 error classes, the views, 8 use cases (create 130 lines, switch account 106, status 76, replace key 75) |
| `modules/auth/auth.service.ts`                             |   477 | 4 error classes, the public user, register, sign in, renew, sign out                                      |
| `modules/account/email-change/email-change.service.ts`     |   421 | 4 error classes, the request and the confirmation                                                         |
| `modules/account/delete-account/delete-account.service.ts` |   397 | 6 error classes, the request and the confirmation                                                         |
| `modules/account/two-factor-settings.service.ts`           |   355 | 3 error classes, setup, turning on and off, new backup codes                                              |

Over 300 lines as well, cut along their own seams in their branch: `admin-users.service.ts` (350), `bot.service.ts` (340),
`password-reset.service.ts` (325), `email-verification.service.ts` (319), `google-auth.service.ts` (306),
`account/account.routes.ts` (358). **A limit on the cut:** `auth/session-limits.routes.test.ts` counts, file by file, the
calls that set the auth cookies or end a sign-in (`account.routes.ts`: six), so a file on that list keeps every such call
inside it. `account.routes.ts` gives up only routes that set no cookie, or stays whole; the branch decides which, and the
test's counts never move.

The change: `<feature>.errors.ts` (the error classes), `<feature>.types.ts` (the interfaces and views),
`use-cases/<verb>.ts` (one use case per file, given the dependencies the factory builds today), and the factory left in
`<feature>.service.ts`, with the same name and the same interface, composing them. The routes and the tests see no
difference.

**2. The root of `modules/auth/` is a drawer** of 16 files: the routes, schemas and service of signing in, and 13 of
four other kinds - the sign-in core (`tokens`, `sessions`, `cookies`, `session-lifetime`, `refresh-session.model`),
passwords (`password`, `lockout`), what guards a request (`auth.middleware`, `rate-limit`, `request-meta`,
`admin-access`) and two mails. The change: `auth/session/`, `auth/password/` (with the two mails) and
`auth/middleware/` (not `http/`, which would be confused with `platform/http/`); the routes, schemas and service stay at
the root. A model that moves (`refresh-session.model.ts`) moves its import in `platform/db/models.ts` in the same chunk
(below).

**3. Two loops between modules.**

- `auth` and `account` import each other. That `account` uses the sign-in core is natural; but the sign-in flows use
  pieces that live in `account`: `proveCurrentPassword` (`account/current-password.ts`, which needs nothing but the
  lock and the password check), two error classes declared inside services (`AccountChangedError`, `EmailTakenError`),
  `whyAddressIsUnavailable` and `eraseAccountData`. The change: `current-password.ts` to `auth/password/`, and the two
  error classes, which both sides throw, to `users/user.errors.ts`. `address-availability.ts` (it reads the undo hold of
  `account`) and `eraseAccountData` stay in `account` on purpose - the address claim erases an unverified holder with the
  same code a deletion uses (`docs/email-verification.md`) - and are named as the one back edge in a header comment.
- `bots` and `connections` read each other's models, and `bots` pauses a bot's connections. The models are the shared
  layer (`platform/db/models.ts` registers them all), so this loop stays, named in both modules.

**4. Kept whole on purpose.**

- `app.ts` (320): one job, the composition root. The order of the gates (a verified address, the legal consent, an admin
  with two-factor) is easiest to check in one place, and `legal/legal-gate.test.ts` reads it.
- `account/data-export/personal-data-map.ts` (460): one map by design. The copy and the deletion read the same table
  (L8, L9), and its test ties every model to it.
- `platform/env.ts` (226): one schema, checked at boot.
- The eight mail files (`*-email.ts` and `email-change-emails.ts`; `pending-email.ts` is not one - it finds the address a
  live link waits on - and moves with `email-change/` like any other file): stage 4 builds their frame under `platform/mail/layout/` and makes each one content
  only (`docs/design/emails.md`); moving them now is work done twice.
- `test/helpers.ts` (252): one job.

### `apps/web`

**1. Pages that hold their logic.** The large pages keep the state and the handlers of every action inside the
component. `pages/my-bots/MyBotsPage.tsx` (573 lines) holds three components and 23 hooks; its row alone keeps ten
pieces of state and four effects. The same shape: `TwoFactorSection` (463), `StrategyAdminPanel` (452), `AdminAuditPage`
(450, three components), `GuideEditor` (398), `AdminUsersPage` (356), `AdminMessagesPage` (353), `SwitchAccountPage`
(335), `EmailRow` (292), `RegisterPage` (288), `AddPasswordPage` (284), `ContactPage` (270), `PasswordSection` (261),
`SessionsSection` (255) and `components/Navbar.tsx` (250, four components).

The change: the logic to a hook beside the page (for example `useBotRow.ts`: the state, the effects, the handlers), each
extra component to its own file, and the page left as layout. **This is also what makes stage 4 cheaper:** stage 4
rebuilds the look of every page; the hooks survive it, and only the markup is redone.

**2. Shared code inside one feature's folder.** `my-bots/` imports five files from `strategies/` (the key form, the
exchange picker, the guide wizard, their rules and the wizard step); `account/` and `contact/` import
`auth/validation.ts` (eight times); `strategies/` imports `my-bots/startedState.ts` and two files of `guides/`; `admin/`
imports `admin/users/display.ts`. The change: what three pages share moves to the folder of what it is - the key form, the
exchange picker and the guide wizard to `components/exchange-account/`, the field rules (address, password, name) to
`lib/validation/` - and a piece one page lends another stays where it is, named in its header.

**3. `components/` is 28 files in one folder.** The change, by kind:

```
components/
  ui/                 the primitives: Alert, Badge, Button, Checkbox, CopyButton, Fact, Input, LoadingState,
                      Moment, Section, Select, Switch, TextButton, Textarea, icons, links (the link classes)
  form/               the fields that know the site: EmailInput, EmailOption, TwoFactorCodeInput, LegalCheckboxes
  layout/             the frame of every page: Layout, Navbar (split), Footer, RouteFocus, LegalLink
  auth/               guards, GoogleSignInButton, TwoFactorNotice
  exchange-account/   AccountForm, ExchangePicker, GuideWizard (from pages/strategies, point 2)
```

A proposal: the branch checks each file's users in the graph before it moves. Stage 4 rebuilds the primitives in the
new look, and grouping them first gives it one folder to work in.

**4. Two clients and one context that hold three jobs.** `api/authClient.ts` (431): the types, the `AuthClient` contract
and its implementation; `api/botsClient.ts` (294) the same. `contexts/AuthContext.tsx` (419): the provider, its effects
(the other tabs, the look-again timer), an object of actions of 130 lines, and `useAuth`. The change:

```
api/
  auth/        types.ts, contract.ts, createAuthClient.ts
  authClient.ts            the entry: re-exports only (54 imports keep their path)
  bots/        types.ts, contract.ts, createBotsClient.ts
  botsClient.ts            the entry
contexts/
  auth/        AuthProvider.tsx, authActions.ts, useAuth.ts, FocusAfterRestart.tsx   (built as useAuthActions.ts, a hook: see branch 3)
  AuthContext.tsx          the entry
```

The auth context is what rule S9 rests on (a change of person rebuilds the app below it, and the other tabs hear it):
never rewritten - cut along the seams of rule 1 (each piece pasted whole), one piece a chunk, under the QA agent.

**5. Kept whole on purpose.** `App.tsx` (161, the routes in one place), the words as data (`home/content.ts`,
`help/content.ts`, `legal/*`, pinned by tests), `api/http.ts` and `api/messages.ts` (one job each), `contexts/ThemeContext.tsx`
(named by `lib/browserStorage.test.ts`), and `test/`.

### `packages/shared`

Small and in order: `domain/<area>.ts` and one entry, `index.ts`. Only comments are missing (7 of 14 top-level
declarations have none). No move.

## Tests that read the code by path

A move near these changes a path inside the test, never what it expects.

| Test                                             | What it reads                                                                           | What a move changes                                                                                                                            |
| ------------------------------------------------ | --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `api/modules/auth/session-limits.routes.test.ts` | the whole source; lists by path every file that sets the auth cookies or ends a sign-in | the path of a listed file that moves, never its counts (a split keeps a listed file's calls inside it); its own `../..` root if the test moves |
| `api/modules/auth/cookies.test.ts`               | the whole source, for a cookie written by hand                                          | its own `../..` root if the test moves                                                                                                         |
| `api/modules/legal/legal-gate.test.ts`           | `app.ts`                                                                                | nothing (`app.ts` stays)                                                                                                                       |
| `api/modules/contact/contact.routes.test.ts`     | its sibling `contact.routes.ts`                                                         | nothing while the two stay together                                                                                                            |
| `api/platform/db/models.test.ts`                 | every `*.model.ts` under `modules/`, and `platform/db/models.ts`                        | a model stays under `modules/`, its import in `platform/db/models.ts` moves with it, and `users/user.model.ts` stays (named by the test)       |
| `web/lib/browserStorage.test.ts`                 | the whole source; names `contexts/ThemeContext.tsx`                                     | nothing (the theme context stays)                                                                                                              |
| `web/test/lists.test.ts` (`test/sourceFiles.ts`) | the whole source, for every `ul` and `ol`                                               | nothing                                                                                                                                        |
| `web/components/Button.test.tsx`                 | `styles/globals.css`                                                                    | its relative path, when it moves into `components/ui/`                                                                                         |
| `web/styles/contrast.test.ts`                    | its sibling `globals.css`                                                               | nothing                                                                                                                                        |

## The branches, in order

Each one is its own `/new-feature`, plan, reviews and `/ship`, and starts only after the one above it is merged. Sizes
are an estimate (1 small, 2 medium, 3 large); the restructure is not a stage and has no percent.

| #   | Branch                                | What it holds                                                                                                                                                                                                             | Size | QA agent  |
| --- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---: | --------- |
| 1   | `refactor/restructure-api-identity`   | the comments of `packages/shared`; `modules/auth` (`session/`, `password/`, `middleware/`), `modules/account`, `modules/users`; the identity services cut into errors, types and use cases; the `auth`-`account` loop cut |    3 | once      |
| 2   | `refactor/restructure-api-trading`    | `connections` (the 784-line service first), `bots`, `guides`, `legal`, `contact`, `audit`, the four `admin-*`, `platform`, `exchanges`, `scripts`                                                                         |    3 | once      |
| 3   | `refactor/restructure-web-foundation` | `components/` by kind, the shared pieces out of the feature folders, the two clients and the auth context split, `hooks/` and `lib/`                                                                                      |    2 | once (S9) |
| 4   | `refactor/restructure-web-pages`      | every page over 200 lines: its logic to a hook, its extra components to their own files                                                                                                                                   |    3 | none      |

**Why this order:** the api first, because its tests are the strictest and cover the money and the sign-in; identity
before trading, because every module reads the sign-in core; the web foundation before the pages, because the pages
import it. `packages/shared` has no move, only seven comments: a branch of its own would cost a full cycle of reviews for
seven lines, so it rides in branch 1.

### Branch 1 (`refactor/restructure-api-identity`): what it did, and where it left the plan

Sixteen commits, one per chunk, the last two a review fix and this note. The full checks (format, lint, typecheck, the three
test suites, licences) ran after each chunk but the comments-only one, where the static checks ran and the suites ran once
more at the end; the totals were shared 84, api 1783, web 1532 before and after. No test changed but in its import paths and the
one scan root of `cookies.test.ts`. A script compared every split block with the original, line by line and in order, and an
independent QA agent found no behaviour change.

- `packages/shared`: the 21 comment lines (no move). `modules/users/user.errors.ts` holds `AccountChangedError` and `EmailTakenError`.
- `auth/`: `password/` (with `current-password.ts` from `account/`), `session/`, `middleware/`; `auth.service.ts`, `password-reset`,
  `email-verification` and `google-auth` cut into `*.constants.ts`, `*.errors.ts`, `*.types.ts` and `use-cases/`, each old entry
  kept as the one door that re-exports. `account/`: `add-password/` (moved), `two-factor-settings/` (moved and cut),
  `email-change` and `delete-account` cut the same way. `account.routes.ts` stayed whole.
- **Beyond the plan, by choice:** `auth/public-user.ts` (`toPublicUser` out of the service, to avoid an import cycle); the shared
  `undoWindowOpen` and the two-factor-settings helpers in `*.helpers.ts`; the mail builders of `password-reset` and
  `email-verification` in files of their own; 25 comments on functions that had none (rule 7).
- **The auth-account loop is cut except one edge, kept on purpose** and named in `address-availability.ts` and `release-address.ts`.
  The plan named `whyAddressIsUnavailable` and `eraseAccountData`; the edge also holds `isHeldForUndo` (the undo hold), read by the
  Google sign-in and the claim.
- **Known and left:** the two error classes are no longer exported from the old entries (the audit moved them); about 37 files
  still import `PublicUser`, `RequestMeta`, `SessionIssuer` and `UserLike` through `auth.service.ts`, which stays the door (rule 4), and
  a follow-up may move them to `auth.types.ts` so the door can shrink; `two-factor-settings.service.ts` shows in Git as a new file
  (it was moved and cut in one commit), so its earlier history is under the old path.

### Branch 2 (`refactor/restructure-api-trading`): what it did, and where it left the plan

Nine commits: `connections` took two chunks, then `bots`, `admin-users`, `guides` and `admin-consents` one each, then the
comments, then this note, then the fix of two comments and a sentence that the reviews found. The full checks (format, lint, typecheck, the three test suites, licences) ran after each of the six
chunks that move code, and the totals were shared 84, api 1783, web 1532 before and after; the comments-only chunk ran the static
checks, and the suites run again on the final tree in `/ship`. **No test file changed at all, not even a path:** every old
service file stayed as the door that re-exports what it exported, so no importer had to change. A script compared every moved
line with the original on `dev` (nothing lost, no logic line added), and the comments-only chunk was proved by transpiling both
versions of each of its 19 files with comments removed: the output is identical. An independent QA agent (read only) compared
every method, declaration, export and import with the original by their syntax trees with comments removed, and found no
BLOCKER and no MAJOR: all five splits preserve behaviour, nothing outside the modules imports a name that became exported,
and the import graph has no cycle before or after. Its one MINOR - a comment in `bots/use-cases/rotate-secret.ts` that spoke
of a webhook receiver which is not built yet - is fixed.

- `connections`: `connection.service.ts` went from 784 lines to 70 - `connection.constants.ts`, `.errors.ts`, `.types.ts`,
  `.helpers.ts` and `use-cases/` (`create`, `read`, `rename-account`, `replace-key`, `verify-new-account`, `check-account`,
  `switch-account`, `change-status`, `remove`). Every method body is pasted unchanged, so the order of the steps that guard the
  money is the original (the cheap refusals before the key leaves, the withdrawal refusal, the risk proof before the bot, the
  conditional write, the look again after it). The failure recorder became `createFailureRecorder(audit)`; the check that both
  "can this key be the new account" and the move go through is a file of its own (`verify-new-account.ts`), so they cannot
  disagree. The largest piece is `use-cases/create.ts` (174 lines).
- `bots` (340 to 40 lines: constants, types, helpers, six use cases), `admin-users` (350 to 28: the allowlist
  `USER_PROJECTION` and the shape it returns in `admin-users.projection.ts`, the answer types, the mapper in the helpers, two
  use cases - the look is still recorded and awaited before the answer), `guides` (the error classes and the types out, the
  factory whole: 226 to 172) and `admin-consents` (275 to 64: the types, the helpers and the three queries out, which were
  closures that used nothing of the factory).
- **Comments:** the top-level functions with no comment in this branch's area went from 45 of 145 to 0 of 154 by a script that
  counts the way the audit did (declarations that open on one line; it does not count a factory whose parameters start on the
  next line, before or after, nor the methods inside factories); 34 comments were added in 19 files (the methods of the
  factories included) and the new files carry theirs.
- **Beyond the plan, by choice:** `connection.constants.ts` and `bot.constants.ts`; `admin-users.projection.ts` and
  `admin-consents.queries.ts` (the plan named `.types` and `.helpers`); the reads of `bots` (four) and `connections` (two) in
  one `read.ts` each.
- **Left as it was, on purpose:** `legal`, `contact`, `audit`, `admin-audit`, `admin-messages`, `platform`, `exchanges`,
  `scripts`, `app.ts` and `server.ts` - the audit found nothing in them to move, so they only got comments; and the long test
  files (`connection.routes.test.ts` is 2,940 lines), which this plan does not ask to split. The loop between `bots` and
  `connections` stays and is named in both (`connection.service.ts`, `bots/use-cases/change-status.ts`).
- **Known and left:** the new files import `RequestMeta` from `auth/auth.types.ts`, not through `auth.service.ts`; the other
  files that still do (branch 1's list) are not touched. Some thirty helpers and constants that were private to a service file
  are exported now, because the split puts them in a file of their own; nothing outside their module imports them. The paths that docs and comments named follow the moves
  (`docs/personal-data.md`, `docs/roadmap.md`, a comment of `account-erasure.ts`).

### Branch 3 (`refactor/restructure-web-foundation`): what it did, and where it left the plan

Nineteen commits: the docs of the roadmap, then one commit per chunk (each followed by a full `pnpm verify` and `graphify update .`), then the
comments, the docs of the new folders and this note. Shared 84, api 1783 and web 1532 tests before and after; **no test file
changed but in its paths** (the imports, the path of `components/ui/Button.test.tsx` to `styles/globals.css`, and the test of the
field rules, which imports from four files instead of one). Every cut was proved against the original on `dev` by a script that
looks for a code line lost or added (nothing, but the headers of the declarations that gained an `export` and the import lists), the
comments by transpiling both versions with the comments removed (28 files, the output is identical). An independent QA agent
(read only) compared the 56 renamed files and the five splits by their syntax trees, with a self-test that catches a changed
operator, an `await` removed, a swapped `leave()` and `announce`: no BLOCKER, no MAJOR; the order of the 21 hooks of
`AuthProvider`, the guards, the sign-out and the entries are as they were, there is no new import cycle (0 before, 0 after), and
the test files and their counts of `it`, `describe` and `expect` are the same. `/security-review` found nothing: the counts of every
storage, cookie, `postMessage`, console and `dangerouslySetInnerHTML` use are the same at `dev` and at the head.

- `components/` (28 files in one folder) by kind: `ui/` (16 primitives), `form/` (4), `layout/` (Layout, Footer, RouteFocus, LegalLink and
  `navbar/`), `auth/` (guards, the Google button, the two-factor notice), `exchange-account/` (the key form, the exchange picker, the
  guide wizard and their rules, from `pages/strategies`) and `guide/` (the editor, its blocks and its helpers). Each of the most
  connected names (Alert, Button) moved in a chunk of its own.
- `Navbar.tsx` (250 lines, five jobs) became `layout/navbar/`: `navbarStyles`, `ThemeToggle`, `useProductLinks`, `ProductLinks`,
  `SessionMenu` (the name and the sign-out, iron rule S9, moved unchanged) and the bar itself (113 lines).
- `api/authClient.ts` (431 lines) became `api/auth/` (`types` 104, `contract` 135, `createAuthClient` 217) and `api/botsClient.ts` (294)
  became `api/bots/` (154, 55, 104); the old files stayed as entries (25 and 23 lines) that only re-export, so their 49 and 19
  importers did not change.
- `contexts/AuthContext.tsx` (419 lines, iron rule S9) became `contexts/auth/` in three chunks, each verified: `types`, `authContext`,
  `useAuth` and `FocusAfterRestart`; then the memo that builds the value (`useAuthActions`); then `AuthProvider` (170 lines). The
  old file is the entry (8 lines), its 41 importers and its tests did not change.
- The field rules (`pages/auth/validation.ts`, imported by the account, contact and strategies pages too) are in
  `lib/validation/`: `email`, `displayName`, `password`, `secondFactor`; 16 importers name the file that owns what they use.
  `focusPageHeading` moved from `hooks/` to `lib/` (it is a function, not a hook). `pages/guides` has no page, so all of it went to
  `components/guide/`.
- **Comments:** the top-level functions with no comment in this branch's area went from 68 of 145 to 0 of 146 (55 comments in 28
  files, by the script that counts the way the audit did).
- **Beyond the plan, by choice:** `components/guide/` (the plan named only the three pieces of `exchange-account/`: `GuideEditor`
  and `GuideBlocks` are what `GuideWizard` imports); the split of the field rules in four files; the Navbar cut in six, with the
  names above; `ThemeToggle` and `useProductLinks` of their own.
- **Where it differs from the plan:** the actions are a hook, `contexts/auth/useAuthActions.ts`, and not `authActions.ts`. As a plain
  function that took the ref of the changes, the lint rule `react-hooks/refs` refused it ("passing a ref to a function may read
  its value during render"); as a hook that holds the same `useMemo`, called at the place the memo was, it passes, and the order of
  the hooks of the provider is the one it was. Its dependency list gained `changes`, `setSessionEpoch` and `setKeepPage` (a ref and
  two setters, which never change) because in the hook they are parameters. `<T,>` became `<T>` in the `.ts` file.
- **Left as it was, on purpose:** the three files that one page lends another (`pages/auth/googleErrors.ts`,
  `pages/my-bots/startedState.ts`, `pages/admin/users/display.ts`), which now say so in a header; `App.tsx`, `api/http.ts`,
  `api/messages.ts`, `ThemeContext`, the words as data and `test/`; and the pages, which are the next branch.
- **Known and left:** `components/auth/guards.tsx` imports two pages (`NotFoundPage`, `TwoFactorNeededPage`), as it did before - a
  component that imports a page, to fix with the new look of the pages in stage 4; `api/auth/types.ts` holds the two guards
  `isClaimSent` and `isTwoFactorRequired` beside the types; the four field-rule files repeat one header; about 25 constants and
  helpers that were private are exported now (`navbarStyles`, `AuthContext`, `FocusAfterRestart`, `AuthActionsDependencies`), and
  nothing outside their folders imports them; the test of the guide editor now sits under `components/guide/` and imports a page.
- **The test runs of this branch.** 25 full runs of `pnpm verify` (the numbers are in `docs/roadmap.md`, "Open items"); 6 were red,
  with timeouts and workers that did not start - never a failed assertion. From the run in which a sampler was added, every red
  had another project's tests on the machine at the same time, and none of the seven runs with the machine to itself was red.
  Nothing in the code of this branch was the cause of any of them (one was a docs-only commit), but the cause of the old flaky
  tests is still not proven.

### Branch 4 (`refactor/restructure-web-pages`): what it did, and where it left the plan

Sixteen commits: the roadmap, thirteen chunks of code (each followed by a full `pnpm verify` and `graphify update .`), the
comments and this note. Shared 84, api 1783 and web 1532 tests before and after, and **not one test file was touched, not even
a path**: every page and every component kept its name and its place, and the tests import only those. Each cut was proved
against the original at `dev` by a script outside the repo that reads both as syntax trees: every statement of the body of a
page is in its hook or kept in the page, unchanged and in the original order; the hook ends with `return { ... }` of plain
names, and the page takes exactly those names; the returned markup is the same text; every other declaration of the file
exists once in the new files with the same text (a leading `export`, a trailing comma and the parentheses Prettier puts
round wrapped markup are formatting and do not count). The script finds a changed line (tested by turning a `setBusy(true)`
into `setBusy(false)`); the comments were proved by transpiling both versions with the comments removed (17 files, the output is
identical). No QA agent, as the plan said.

- **The cut.** 19 files over 200 lines: the page keeps the markup, its logic is in `use<Page>.ts` beside it (the hook takes the
  page's props and returns every name the markup uses), each extra component is in its own file (`BotRow`, `StartedNote`,
  `SwitchKeyStep`, `DeviceRow`, `Entry`, `PersonFilter`, `FlagsOf`, `Person`, `Sender`, `Message`, `DocumentSection`, `BotCounts`,
  `Report`, `BlockEditor`), and what a form or a list owns apart from React - its types, its empty values, its rules, its
  words - is a file of its own (`botNotes.ts`, `switchFlow.ts`, `strategyAdminForm.ts`, `strategyCreateForm.ts`, `auditFilters.ts`,
  `userFilters.ts`, `messageSearch.ts`, `messageDisplay.ts`, `registerForm.ts`, `claimForm.ts`, `guideUpload.ts`). 47 new files.
  `MyBotsPage` 573 to 83 lines, `AdminUserPage` 272 to 28, `SessionsSection` 255 to 95, `AdminAuditPage` 450 to 159, `TwoFactorSection`
  463 to 288 (its hook is 244).
- **Where it differs from the plan.**
  - Eight files are still over 200 lines (`BotRow`, `StrategyAdminPanel`, `TwoFactorSection`, `SwitchAccountPage`, `GuideEditor`,
    `Person`, `ContactPage`, and the hook `useTwoFactorSection`): what is left in the seven components is markup, which stage 4
    redoes, and cutting a screen into pieces of markup is not a move of what is there.
  - The props interface lives with the hook (`BotRowProps` in `useBotRow.ts`), so the page imports a type from its hook and the
    hook imports nothing from the page: no cycle.
  - A page that returns `null` when nobody is signed in (`TwoFactorSection`, `EmailRow`, `PasswordSection`, `AddPasswordPage`): the
    early return is among the moved statements, in its place, and the page asks the hook and returns `null` when the hook does
    (`const state = useX(props); if (state === null) return null;`).
  - A page with an early return that holds markup (`SwitchAccountPage`, `ContactPage`, `StrategyCreatePage`, the block of
    `PasswordSection` for an account with no password, the helper of `AddPasswordPage`, the two helpers of the two-factor card)
    keeps it: the hook is the part of the body before it. `SwitchAccountPage` also keeps its handlers, because they read the
    loaded bot that its early returns narrow; its hook is the state and the load.
  - A ref the page writes to: `starting` of `PasswordSection` is made in the page, ahead of the null check, because the lint rule
    `react-hooks/immutability` refuses a write to a ref that came out of a hook.
  - `useRegisterPage.tsx` is a `.tsx` (one of its messages is a link), and `ADDRESS_CLAIM_COOLDOWN_SECONDS` is still exported from
    `RegisterPage.tsx`.
  - The first cut of `TwoFactorSection` moved its handlers ahead of the early return and passed; it was redone as the plain
    prefix above, so that no statement changes its place (one more full run).
- **Beyond the plan, by choice:** 34 comments on the top-level functions of 17 files of `pages/` that no chunk touched, so no function
  of `pages/` or `components/guide/` is without one (0 of 164; the audit found 154 of 318 bare in the whole web); the small
  files `auditStyles.ts`, `guideUpload.ts` and `ReportBits.tsx`, for what two files of one page share.
- **Known and left:** `components/auth/guards.tsx` still imports two pages; the checks `validate`, `hasErrors` and
  `SERVER_FIELD_MESSAGES` are written again in each form (the two strategy forms, registration, the address claim, the sign-in
  page and the key form), as they were, because making them one is a change of code, for stage 4 to decide with the new forms;
  about 80 constants, types and helpers that were private are exported now, and nothing outside their folders imports them.
- **The test runs of this branch.** 17 full runs of `pnpm verify` (the numbers are in `docs/roadmap.md`, "Open items"), all green:
  the first with another project's tests on the machine for part of it, the other sixteen with the machine to themselves.

## What stays for stage 4

The removal of the route `PATCH /api/connections/:id/account` and of a strategy's `imageUrl` (the user, 2026-11-03); the
mails' frame (`docs/design/emails.md`); the new look of every page and primitive (`docs/design.md`). Stage 4 starts when
the user says so, after the last branch above is merged.
