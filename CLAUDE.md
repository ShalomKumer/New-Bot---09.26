# Automatic Trading (working name: "מסחר אוטומטי")

Crypto copy-trading platform: one TradingView alert → webhook → fan-out → executed in every
subscriber's own exchange sub-account. Real money. Correctness and security over speed.

## Stack

pnpm monorepo, Node 22. `apps/api` (Express 5 + TS, Mongoose 9) · `apps/web` (React 19 + Vite +
Tailwind 4 + React Router 8) · `packages/shared` (Zod schemas + domain types). Tests: Vitest +
Supertest + mongodb-memory-server (api), Vitest + Testing Library + jsdom (web). UI: Hebrew RTL, light default + dark;
the look is the approved DNA of `docs/design.md` (a clean product with stickers and a mascot), built in `apps/web/src/dna/`
(`docs/design/foundations.md`) and the look of every page since stage 4, branches 2 to 12: the sign-in, legal, system, home, help, contact, account, trading and operator pages and the conversation with the client; every email is the letter with Or of `docs/design/emails.md` since branch 11, and every page that did not load shows the card with sad Or, centred, since branch 12. The old Apple-style look and the scope that kept the two apart were deleted in branch 13 (a test, `dna/oldLook.test.ts`, fails when a colour name of the old look comes back).

## Commands

- `pnpm verify` — format:check + lint + typecheck + tests + licences. What CI runs. Must be green before commit. Its test
  step runs shared, api and web one after the other (`pnpm -r --workspace-concurrency=1 --no-bail test:run`): a trial
  since 2026-11-04, with the measurement and the way back in `docs/roadmap.md`, "Open items".
- `pnpm licenses:check` — fails on a production dependency whose licence is not on the allow-list (iron rule C4).
- `pnpm --filter @app/shared build` — required before api typecheck/tests after touching `shared`, and on a
  fresh clone or worktree before the api OR web tests.
- `pnpm --filter @app/api test:run` / `pnpm --filter @app/web test:run` — one app's tests (faster loop).
- `pnpm dev` — API on :3000, the worker (its own process, `apps/api/src/worker.ts`) and web on :5173; the web dev server proxies `/api` to the API.
- `pnpm bot:auto -- --email <address> --strategy <key>` — development only (testnet, never production): makes one person's bot automatic WITHOUT the password the real mode change (`PUT /api/connections/:id/mode`) asks for, so a walk on the testnet needs no sign-in.
- `pnpm bots:clear-test` — development only (testnet, never production): shows the bots made before a mode existed, with their orders, and `-- --confirm` deletes them.
- `pnpm db:ping` / `pnpm db:indexes` — verify the DB connection / create the money-safety indexes (production's server and worker refuse to start without them; on a server it runs as `node apps/api/dist/scripts/db-indexes.js`, `docs/deploy.md`).
- `node apps/api/dist/scripts/live-check.js` (on the server, `docs/deploy.md` 11b) — a look at the owner's real Binance key: what the site would make of it and what a bot would find in the account; asks and never sends.
- `pnpm backup:restore -- --copy <file> --identity <age key file>` — on the OWNER's machine, never the server (`docs/database.md`, "Restoring a copy"): opens a sealed daily copy with the private key's FILE (never its text), checks its counts, and loads it into an EMPTY database; leaves sign-ins and single-use links out (S9); builds no index (`db:indexes`, then `restore:check`, come after).
- `pnpm restore:check` — read only: counts the documents of a restored database and opens every stored exchange key with `ENCRYPTION_KEY` (numbers only); how a restore is tried (iron rule S8).
- `node scripts/smoke.mjs https://<the site>` — what a stranger and the operator see of a running site: the gate, the headers, the variants of the alert address (`docs/deploy.md`, 10); its tests and the tripwire tests over `deploy/` run in `pnpm verify`.
- `pnpm admin:grant -- <email>` — the only way an account becomes an admin (nothing in the product does it).
- `pnpm admin:revoke -- <email>` — the other half: turns an admin back into a person (never by hand in the database); refuses the last admin who can act (active, two-factor on), writes `admin.role_revoked` to the security log. On the server: `deploy/compose.sh run --rm --no-deps api node apps/api/dist/scripts/revoke-admin.js <email>`.
- `pnpm admin:finish-deletions` — finishes the erasure of an account whose deletion was cut off (`closing`); safe to run twice.

## Git flow (non-negotiable)

The user's full Git standards (2026-11-02) are `docs/git.md`; read it when a task touches Git beyond the lines below.

- `main` = production only. Never commit, merge, or open PRs against it during development.
- `dev` = integration. Cut branches from `dev`; merge back via PR with `base: dev`.
- One branch per task, named `<type>/<kebab-case-english>`: `feature/`, `bugfix/`, `hotfix/` (urgent, production),
  `refactor/` (structure, no change in behaviour - the restructure before stage 4 is `refactor/restructure-*`),
  `docs/`, `chore/` (tooling and configuration). Branches merged before 2026-11-02 keep their names (`fix/`, ...). Once
  merged, never reuse a branch; never make a new one when a fitting one exists.
- **Never delete a branch, local or remote, merged or not** — not even a closed one (the user's rule, restated
  2026-11-02). If it must go, the user does it themselves.
- **Before any task and before any significant Git action: `git branch --show-current`, `git status`, `git diff`, and
  the local commits not pushed.** The working directory is never assumed clean. Changes that are not mine, or not
  about the task, stay untouched and out of the commit.
- **Commit only with permission, a logical unit at a time:** approving a plan ("מאשר") allows local commits of finished,
  verified units on the feature's own branch; `/ship` allows the final commit and the push. Never a push, merge or
  rebase otherwise; never `--force`, `reset --hard`, `clean -fd`, a stash that could lose work, or a rewrite of a shared
  history without the impact shown and an explicit yes. A task that ends without an approved plan ends with a summary
  (files, what changed, new files, tests, the Git state) and waits.
- No `gh` CLI. PRs are opened by the user via
  `https://github.com/ShalomKumer/New-Bot---09.26/compare/dev...<branch>?expand=1`; the PR text (what, why, main
  files, tests run, database or configuration changes, security implications) is prepared for the user to paste.
  The user merges; I never do.
- Never commit `.env`. Review `git status` before every commit.

## Code conventions

- **Architecture (the user's rule, 2026-10-19, for every file written from now on):** act as a Senior Software Architect.
  A modular, component-based structure; no monolithic files - small reusable functions in distinct files, one job each
  (single responsibility); UI components, business logic and API calls kept apart; a concise comment on each function; and
  the folder structure shown BEFORE any code is generated (every plan opens with it). The code that exists is brought to the
  same standard by the restructure that comes before stage 4 (`docs/restructure.md`: the audit, its rules and its four
  branches; `docs/roadmap.md`, "Committed next"): a move to the order an experienced programmer would choose, never a
  deletion and never a change in behaviour.
- Feature-first: `apps/api/src/modules/<feature>/` holds routes, service, schemas, model, and
  `*.test.ts` side by side. Cross-cutting code lives in `apps/api/src/platform/`.
- ESM with `.js` import extensions. Strict TS (`exactOptionalPropertyTypes`,
  `noUncheckedIndexedAccess`). No `any`.
- Every request body: Zod `.strict()` via `validateBody`. Errors: throw `AppError` subclasses;
  the single error handler never leaks internals.
- Dependency injection: `createX({ env, logger })`. No module-level singletons reading `process.env`.
- Tests next to code, covering edge cases (empty, tampered, wrong case, boundaries, replay).
  Use `apps/api/src/test/helpers.ts` (`createTestEnv`, `useMemoryMongo`).
- Web: every `<ul>` and `<ol>` carries `role="list"` (a test fails for one without it, `docs/web.md`).
  `apps/web/src/pages/<feature>/` (the page as markup, its `use<Page>.ts` hook, its pieces, validation, tests), the components in `dna/` by kind (`ui`, `form`, `shell`, `lists`,
  `admin`, ...), the route guards and the focus after a route change in `routing/`, the field rules in `lib/validation/`, state in `contexts/` (the entries
  `AuthContext.tsx` and `api/authClient.ts` re-export their folders `auth/`), all `fetch` calls in `api/http.ts` (typed errors, Hebrew messages in
  `api/messages.ts`; server text is never shown). Test through the DOM with
  `src/test/render.tsx` + `fakeAuthClient.ts`. See `docs/web.md`.

## Security non-negotiables

- Secrets: never logged, never returned to clients, never defaulted. Env validated at boot; error
  messages name the variable, never the value.
- Exchange keys: AES-256-GCM via `platform/crypto/secret-box`, bound to their owner. Reject any
  key with withdrawal permission (the one exception: the testnet adapter ignores the flag the testnet reports for every
  account - the user's decision of 2026-11-22, `docs/binance-adapter.md`; mainnet checks the key's own restrictions). Dev talks to Binance **testnet only** (`BINANCE_NETWORK=testnet`;
  production refuses to boot with it - unless `ALLOW_TESTNET_IN_PRODUCTION=true` is set too, which a public server on play money does, `docs/deploy.md`). The real exchange has its own switch, `BINANCE_MAINNET=true`, production only, and a second one that opens it, `REAL_MONEY_OPEN=true` (off by default, the kill switch; it replaced the owner-only `REAL_MONEY_OWNER_ID` on 2026-12-09 by the owner's decision, and a leftover owner line stops the boot): open, it is every person's who has two-factor ON, with the password and a code with every key put on a real bot, and the worker re-asks two-factor before every send (a person who turns it off keeps the bot, which sends nothing: skip reason `two_factor_off`); the key's own permissions are read (spot trading, locked to an address, nothing else); a bot, an order and a proposal name their network; no cap on an order, by the user's decision (`docs/engine.md`, 2026-11-25 and 2026-12-09). The web start path asks "which money" only where `GET /api/real-money` says the real market is open for the exchange, nothing preselected, and a real bot wears the sign "כסף אמיתי".
- One exchange sub-account per bot; one order per signal per connection — enforced by unique
  indexes (run `db:indexes` on deploy). A key is verified through an `ExchangeAdapter` (empty
  registry unless `BINANCE_NETWORK` switches one on — 503 until then) and refused if it can
  withdraw, before anything is ever stored (see `docs/bots-connections.md`).
- The second copy of the database (iron rule S8, `docs/database.md`, ADR-15): once a day the worker seals every collection with age to the owner's PUBLIC key (`BACKUP_AGE_RECIPIENT`)
  and puts it into a versioned S3 bucket in Frankfurt (Object Lock, 30 days) through an **upload-only** key, so the server can write a copy and cannot read, list, delete or overwrite one; the private key is the owner's
  and is never on the server, in an env variable or on a command line (the restore takes a FILE path). Five `BACKUP_*` settings, all or none, required in production; 26 hours without
  a copy is a monitoring problem mailed to the admins; copies are deleted by the bucket's lifecycle rule after about 30 days, which the privacy policy says. A restore fills an
  EMPTY database only and leaves `NOT_RESTORED` (sign-ins, single-use links) out. Nothing about a copy - a document, a key, a line - is ever logged: codes and counts only.
- Auth: httpOnly SameSite=Lax cookies, rotating refresh tokens with reuse detection,
  `requireAuth` reloads the user from the DB (never trust the token's role) and compares the token's
  `sv` with the user's `sessionVersion`, so a password reset - or a password change from the account
  page, which asks for the current password and counts a wrong one against the login lock - kills
  access tokens at once. Anything that checks a password claims its attempt on the lock BEFORE
  looking at the password (`auth/password/lockout.ts`, `docs/account.md`), so guesses in flight cannot all
  be checked.
- Sign-out leaves nothing on the device (iron rule S9, `docs/compliance.md`): it ends the whole sign-in (every row of the
  refresh family) and drops all five cookies; the access token names its sign-in (`fid`) and `requireAuth` asks that it is still
  live, so a sign-out, an ended device, a reset or a replayed token cuts it off on the next request; every API answer is
  `no-store`; a change of the signed-in person rebuilds the web app below `AuthProvider` and reaches the other tabs
  (`BroadcastChannel`, the words `signed-in` / `signed-out` only). A new cookie must be added to `clearAllCookies` (a test
  fails until it is), and the web app keeps nothing on the device but the theme (a test fails for another store).
- Sessions end when unused (iron rule S5, `auth/session/session-lifetime.ts`, `docs/account.md`, "How long a sign-in lasts"): a
  sign-in lasts 7 days unused and 30 days at most from the moment of the sign-in (`signedInAt` on every refresh row,
  copied by each renewal and moved by none; a new proof starts a new count, "sign out others" keeps the old clock). Every
  check reads the limits itself - the database's TTL (on `signedInAt`) is cleanup only - and a route that starts a new
  sign-in first ends the one the browser presented (`endPresentedSignIn`, audited as `auth.session_replaced`). Over
  means signing in again; nothing is deleted.
- Two-factor (TOTP) is mandatory for admins and open to everyone: `requireRole('admin')` also needs
  `twoFactorEnabled`, so an admin without it is closed out of every admin route. Turning it on gives
  10 one-time backup codes (HMAC under a key derived from `ENCRYPTION_KEY` and the owner; spent
  atomically; same code lock as the app code). A right password - or Google - on an account with
  it issues only a single-use challenge, never a session. A code is claimed on its own lock BEFORE it is
  looked at and is good once (`twoFactorLastStep`); password change, an email change, reset and turning it off ask for one,
  and turning it on or off ends every session. The secret is AES-GCM-sealed and bound to its owner; the QR
  is drawn in the browser (see `docs/two-factor.md`).
- Google sign-in: identity is Google's `sub`, never the email. Auto-link to an existing account
  only when its email is already verified on our side (see `docs/google-oauth.md`). A Google-only
  account gets a password only with a single-use grant - proof that this browser has just shown Google
  again, for the account's own `sub` - never on a session alone (`docs/account.md`).
- Legal consent: terms, privacy policy and risk disclosure are versioned (`CURRENT_LEGAL_VERSIONS` in
  `@app/shared`). Registration and `/api/legal/accept` carry the versions the person SAW (anything but the
  version in force is `409 LEGAL_VERSION_OUTDATED`); starting a bot needs `riskAccepted`, checked before the key
  leaves for the exchange. The evidence (`consents`, append-only) is written BEFORE the account's flags, and
  `requireLegalConsent` closes every product route without them (`403 LEGAL_CONSENT_REQUIRED`) - except
  seeing, pausing and deleting a bot, which stay open (whoever declines new terms can still stop it). The texts are
  drafts for a lawyer, pinned to their version by a test (see `docs/legal.md`, "Before launch").
- Personal data: every collection and every field of the database is classified in one map
  (`modules/account/data-export/personal-data-map.ts`) - given back to the person in their copy, or kept out with
  the reason - and a test fails for a model or a field that is not in it, an exported field the schema hides, or
  one that looks like a credential. A person's copy is built from that map alone (an emailed single-use link to
  their own address, the file made only when the button is pressed, nothing stored), so a new secret cannot
  reach it by accident. Add a model or a field -> classify it in the same change (see `docs/personal-data.md`).
  Deleting an account reads the same map (`onDelete` on every collection: erased, or kept with the reason - only the
  consents and the security log are kept, pinned by a test): an emailed single-use link, a confirm page, then ONE atomic
  claim (`closing`, sessions ended) before anything is erased, the bots and exchange keys first, the account last, and a
  second sweep for a write in flight. Closed to admins and while an address change can still be undone. The site never
  closes positions or cancels exchange keys, and says so.
- The operator's window on people (`docs/admin.md`) is read only, for an admin with two-factor, and its answers are an
  allowlist in two layers (an inclusion `$project`, then a mapper): whether there is a password is computed in the
  database, never the hash; a test seeds every kind of secret and pins every key, and ties the projected account
  fields to the personal-data map. Every look is recorded under the admin (`admin.users_list`, `admin.user_view`
  with the person) BEFORE it is answered and awaited (`recordStrict`): a look that cannot be recorded does not
  happen. What was typed in the search is in no log: the request log writes the path only, never the query string
  (`platform/http/request-log.ts`), and `metaOf` cuts the browser string to what the log stores so a long header
  cannot make an entry fail. The operator's view of the security log (`/api/admin/audit`) follows the same rules: its answer is
  built from named fields (the free-form `metadata` is read for its short `reason` only), the actions are one typed list
  (`AUDIT_ACTIONS` in `@app/shared`), every look is recorded before it is answered (`admin.audit_list`), and every index of the log ends in `_id`. The consents
  report (`/api/admin/consents`) is counts only, built on the gate's own rule (`legalPendingOf`; the people list's
  `?legal=` filter is tied to it by a test), and recorded before it is answered (`admin.consents_report`). The operator's
  inbox (`/api/admin/messages`, what people write from `/contact`) follows the same rules - an allowlisted answer, every
  look and the two writes (the support's answer in a conversation, and mark handled) recorded BEFORE they happen (a reply that
  cannot be recorded is not sent: `503 REPLY_NOT_RECORDED`) - and treats an address a visitor typed as unproven:
  the page says so, and no account is changed because of such a message. A message from an account holds no address (read
  from the account), a visitor's expires and goes with an account that had the address (a `person` collection with an
  `addressField` in the map), a text shaped like an exchange key is refused before it is stored, and five a day is the
  limit per account (a visitor is held by the limit per IP; `docs/admin.md`, "The inbox"). A message of an account goes on as a
  conversation (`/api/contact/me/threads`, `docs/admin.md`, "The conversation"): the person's own conversations only (id AND
  owner in every query, another's is a `404` like a missing one), a session and nothing else (outside the documents gate), 50
  replies a day, signed "התמיכה" - no answer to either side names the operator (`operatorId`, `handledBy`) - and the replies are
  classified in the map and erased with the account. The days a visitor's message is
  kept are one constant, `CONTACT_VISITOR_MESSAGE_DAYS` in `@app/shared`: the database expiry, the notice under the
  contact form and the privacy policy all read it - moving the number changes the policy text, so its version moves too (the fingerprint test fails until it does). Every look at people shares ONE budget per admin account (100 requests in 15 minutes, `modules/admin-looks/look-limit.ts`, after the role gate; the bar's count and the inbox's two writes are outside it), and more than 60 looks in an hour by one account is a monitoring problem (`admin_looks_heavy`) that mails every admin and names nobody (`docs/admin.md`, "A stolen admin session").
- Manual mode (`docs/engine.md`, "Manual mode"): a manual bot gets a proposal per signal instead of an order. Approving is ONE atomic claim (id AND owner, still waiting, cap not passed by the database's clock) and then the order under the unique (signal, bot) index; pressed twice it trades once, and no request calls the exchange. Approve and skip are written to the security log BEFORE they happen. Turning a bot to automatic asks for the documents, the password on the login lock and the code when two-factor is on, claimed before they are looked at. The web side asks the mode on a step of its own, nothing preselected and never in the address (a link or a refresh at a later step lands on that step), and the proposal card prints its moments and never counts down.
- Email links are single-use and only their SHA-256 is stored. Verification: 24h, redeemed only by
  the signed-in account it was issued to, and only against the address it was sent to - an unverified
  account that mistyped it moves the address itself, with the current password, and gets a fresh link
  (see `docs/email-verification.md`). Password reset: 1h,
  redeemed WITHOUT a session (whoever forgot the password cannot sign in), so it is the one link that
  can take over an account - the request route answers every address identically and before it works,
  and redeeming ends every session of the account and signs nobody in (see `docs/password-reset.md`).
  The "this was not me" link in the mail to the OLD address of an email change is the other one
  redeemed without a session: 7 days, deliberately NOT tied to `sessionVersion` (whoever holds the
  account must not be able to cut the owner's way back), it puts the address back and chooses a new
  password in the same write, asks the two-factor code before the link is spent, and while it is live
  nobody can register with that address (see `docs/account.md`, "If the change was not yours").
  An address held by an account that NEVER verified it is not taken for good: whoever proves the inbox - an
  emailed single-use claim link (1h, one row per address, the 60 s cooldown one atomic upsert; mailed by a
  registration or by a reset request), or Google - erases that holder the way a deletion does (one atomic claim,
  then the map; never a verified account, an admin, a suspended or closing one, or an address held for an undo)
  and a VERIFIED account is made with the name and password chosen at that moment, never ones typed with the
  request (see `docs/email-verification.md`, "An address held by an account that never verified it").
  Every email is content (a `Letter`) put in one letter by `platform/mail/letter/` (`docs/design/emails.md`: the heading, Or by
  `cid`, one button with its link in full, the time in Israel time, the same footer, a plain-text twin; a button off the site is
  refused, and a test fails for a module that builds a raw mail or its HTML), then sent through `platform/mail/mailer.ts`; the
  console mailer refuses to run in production.
- Bots at the public forms (iron rule S7, `docs/bot-check.md`): Cloudflare Turnstile on the registration, the password-reset request and the
  visitor's contact form, and nowhere else - **never on the sign-in** (a person with a bot on real money must always be able to sign in and stop
  it). The proof is the `x-bot-check` header, checked by `botCheck.gate(action)` AFTER the limiter and the body's validation (a typo costs no
  proof and no call); a missing proof is `403 BOT_CHECK_FAILED`, Cloudflare unreachable or the key refused is `503 BOT_CHECK_UNAVAILABLE` (one
  body for both, never "you failed"); in production both `TURNSTILE_*` keys are required to boot, and a proof must name the form's action and
  the site's hostname. The site's CSP lets in `challenges.cloudflare.com` for `script-src` and `frame-src` and no other host (a test pins it), the
  script loads only when one of the three forms is on the screen, and the policy says what Cloudflare receives but never that the check uses no
  cookies (not verified). A new public form is checked the way `docs/bot-check.md` says.

## Iron rules (the user's, 2026-10-15 - for this project and every project after it)

Legal, accessibility, server security and licences. The full table - id, status, how each is met, how to check it, who
owns it - is `docs/compliance.md`; read the rows a task touches. The ones that are never negotiable:

- **Law and consent:** a privacy policy, terms and cookies text that match what the site really does; a notice (with
  its link) at every form that collects data; deletion of the account; only the data that is needed; no cookie, script,
  font, map, video or captcha from another host unless consent and the policy text come first, in the same PR.
- **Honesty:** no invented reviews, no claim the site cannot back, a refund policy before the first charge, affiliate
  links labelled as such, real business details (not `[placeholders]`) before launch.
- **Payments:** a hosted checkout of a licensed provider only; a card number never reaches our server or database.
- **Accessibility:** WCAG 2.1 AA at least - contrast, alt text, keyboard-only forms, clear button labels - and a
  published accessibility statement page.
- **Server:** injection and XSS closed, HTTPS only, every route rate-limited, no internal error text to a visitor,
  sessions that end when unused, a confirmed address before anything is open, bots blocked at forms (Turnstile, not
  reCAPTCHA), automatic backups that have been restored once.
- **Licences:** a font or an icon set only under an open licence, self-hosted, with its licence text kept; a
  dependency only under an allow-listed licence (`pnpm licenses:check`); no copied code or images.
- **Shared devices:** after a sign-out - and when another person signs in on the same device - nothing of the previous
  account stays in cookies, browser storage, the HTTP cache or the page's memory, and no open tab keeps showing it; a
  sign-out that failed is never shown as done (S9). What the person saved themselves, the browser's history and Google's
  own session are outside the site's reach, and the docs say so.
- **Age and abuse:** the minimum age is stated and accepted; text that one visitor shows to another is filtered and can
  be reported.

Every plan ends with one line, "Iron rules touched: <ids>" (or "none"), and `/ship` checks those rows before a push.
A row that is not _Met_ is scheduled in `docs/roadmap.md`, never just remembered. A new rule goes into
`docs/compliance.md` and into the user-level `~/.claude/CLAUDE.md`.

## Feature lifecycle (use the repo skills, every time)

1. `/new-feature <type/x>` — verifies the previous branch was merged, syncs `dev`, branches,
   then plans (the plan shows the folder structure first, and names the iron rules it touches). **Tell the user to switch to Opus for this planning step**, wait for confirmation.
2. User approves the plan ("מאשר") → **tell the user to switch to Sonnet for the execution**,
   wait for confirmation → build in small chunks with tests, a local commit per finished logical unit (`docs/git.md`, 4.6).
   While building, `pnpm verify` runs after every chunk. An independent **QA agent** (Agent
   tool, Sonnet, read-only) is spent only where it earns its tokens - the user wants it rare:
   - **When:** a change to money or exchange logic, auth/security, or the unique indexes the
     money-safety rules rest on; or a change that touches many modules at once. Not for UI-only
     work, docs, tests, or a small fix: `pnpm verify` and the two reviews in step 3 cover those.
   - **How often:** once per feature, on the finished diff against `dev`, before step 3. Never
     after every chunk, and not a second time just because the first run found minor things.
   - **Re-check:** only if it reported a BLOCKER or MAJOR, by `SendMessage` to the same agent
     (it keeps its context) about the fixing commit alone - never a cold restart.
   - If unsure whether a feature qualifies, ask the user in the plan instead of spawning it.
3. `/code-review` and `/security-review` on the branch's diff against `dev` — **mandatory
   before anything is pushed to git**, for every feature, not only auth/money/UI. Fix what they
   find (or tell the user why a finding does not apply). Never push, and never open a PR, on a
   branch that has not been through both.
4. `/ship` — secret check, `pnpm verify`, conventional commit, push, PR link (base `dev`). **Ask for it with buttons,
   not a sentence to type** (the user's preference, 2026-11-02): when the work is ready and both reviews are done, use
   `AskUserQuestion` - "להריץ /ship?" with the options "כן, /ship" and "רוצה לבדוק קודם". A press of "כן, /ship" is the
   user's explicit permission, as typing it is.
5. User merges the PR and presses "מוזג" (or types it) → verify the merge against the remote → say whether `/compact` is needed → run "מה הלאה" (the user's
   changes of 2026-11-15). The hand-off message of `/ship` ends with the PR link as its LAST line (so the user never scrolls up for it), then the buttons:
   `AskUserQuestion` - "המיזוג בוצע?" with "מוזג" and "עוד לא", asked only after the link is on screen. After "מוזג": verify (fetch, the merge commit on
   `origin/dev`, the head an ancestor, nothing unmerged, `main` untouched), then read the context with `mcp__ccd_session_mgmt__get_usage` (`context.percentUsed`):
   at 40% or less say "אין צורך ב-/compact"; above it say "כדאי /compact עכשיו" and wait for the user to run it (a built-in command only the user can trigger).
   Then run "מה הלאה" by yourself - the stage report, "Where we stopped" of `docs/roadmap.md`, and the next step with buttons - without waiting for the user to ask
   (after a `/compact`, in the first turn of the continued session). Never start the next feature or stage without the user's yes.

Never start the next feature before the previous one is pushed, merged, and the context was
compacted.

## Model protocol (remind every time — the user forgets to switch)

Before starting a task, classify it and tell the user which model to switch to, then **wait for
their confirmation** before proceeding. Both directions matter, not just switching up:

- Planning, architecture, security review, money/exchange logic, system design → **Opus**.
- Regular coding, CRUD, forms, bug fixes, tests, running skills, mechanical refactors → **Sonnet**.
- Trivial edits, phrasing, file organizing, simple factual questions → **Haiku**.
- **The advisor** (the user's rule, 2026-11-20, after a trial on branches 5, 8a and 8b): with `/advisor opus` on, ONE early call per
  branch - after the plan is approved and before the first chunk - and one more only when a failure survives one fix; none before
  `/ship` (the most expensive point, and the reviews run there). It replaces none of the QA agent, the two reviews or the "מאשר".
  A Fable advisor only for a money, auth or unique-index branch, and only on the user's say-so.

## Plugins (the user installed these on purpose — use them, every time they apply)

Check the session's skill list at the start of every session for their exact skill names.

- `context7` — look up the library's current docs before writing code against any API.
- `security-guidance` — hook-driven (warnings on edits, diff review, commit reviewer). Never
  suppress or work around a warning; fix the code.
- `modern-web-guidance` — load before writing components or CSS in `apps/web`.
- `engineering` — its architecture-decision skill when a design choice is made (adapter ports,
  queue layer, ...); its technical-documentation skill for `docs/*.md`.
- `design` — `design-critique` + `accessibility-review` on every UI feature, against
  `docs/design.md`.
- `browser-use` / the Browser pane — walk the golden path and the edge cases in a real browser
  before reporting UI work as done.
- `Product Management` (the user installed it on purpose, 2026-10-09) — use it for planning and
  specs (`write-spec`, `roadmap-update`, `product-brainstorming`) every time, unless you know it and
  recommend against it - say why. Not available in a session where it is not enabled: tell the user
  and do not carry on without it once it can be.
- `Figma` (MCP tools `mcp__Figma__*`, installed 2026-10-09) — whenever a feature plans or uses a
  design, unless you know it and recommend against it - say why. Said so for stage 3 (2026-10-18): its page design is
  live HTML in artifacts (the user's method, `docs/roadmap.md`), which also avoids the View seat's limits; Figma stays optional.
- `debugging-and-error-recovery`, `test-driven-development`, `performance-optimization` (copied from
  `addyosmani/agent-skills`, MIT, pinned and never edited - `.claude/skills/THIRD_PARTY.md`) — a failing test or
  an unexpected error: debugging first. New logic or a bug fix: test first. A speed or size claim: measure before
  and after. Load one only when the task matches: a docs or text-only change loads none. Where one disagrees with this
  file, this file wins (`pnpm verify`, not `npm test`), and a command in them that installs or runs a package
  (`npx`, `npm install`) or checks out another commit (`git bisect`) waits for the user's yes.
- `graphify` (the user's rule, 2026-10-17; the graph is `graphify-out/`, never committed) — ask the graph before reading
  many files (`graphify query`, `explain`, `path`, `affected`, `god-nodes`), and **after every chunk that changes code
  run `graphify update .`** (code only, no LLM, no cost; `/ship` runs it again). It does not refresh docs or markdown:
  read those files directly, and do not run `/graphify --update` (it calls an LLM). Never `extract` with an LLM, never the
  hosted platform (the code would leave the machine), never `graphify claude install` or `hook install` without the
  user's decision. Say so when the graph is stale; never claim it is current when it is not.
- `/code-review` + `/security-review` — before every `/ship` (lifecycle step 3).

## Working style

- **Start of an interactive session:** read the "Where we stopped" section of `docs/roadmap.md` (find it with `grep -n`
  and read only that section, not the whole file), and make the skill and plugin check of "Plugins" above. Unless the
  user's first message already names a task, tell them in Hebrew where things stand and wait for their decision; never
  start a feature or a stage on your own. Sub-agents and non-interactive runs skip this. Every feature's last docs
  commit refreshes the section.
- Plan → confirm with the user → build in small chunks → tests → review skills → PR. Ask when
  unclear.
- Reply to the user in Hebrew; code and commits in English.
- **Stages** (`docs/roadmap.md`, "Stages"): the project is a map of stages, one open at a time. After every
  feature, report the stage to the user: what it is, what was done, what is left, and the percent. When a stage is
  finished, describe in full detail everything it holds and ask whether to move on - **never start the next stage
  without the user's explicit approval.**
- Keep context lean: `tail`/`grep` tool output, don't re-read unchanged files. No subagents for
  ordinary exploration — but do use the Agent tool where a skill's own instructions call for it
  (e.g. `/security-review`'s sub-task methodology), since that keeps large diffs out of the main
  session instead of bloating it, and for the QA agent in the feature lifecycle.
- Old codebase at `C:\Users\שלום קומר\Desktop\BOT - 2` is reference only. Never bulk-read it.
- **Design (stage 3).** One page at a time: five layouts that really differ, in one artifact with a tab each, real texts
  of the site, my pick with three reasons, the user decides - the method is in `docs/roadmap.md`, "How stage 3 works
  now". `docs/design.md` is the approved DNA, which every page uses. Never hardcode a raw Tailwind color (`neutral-*`, `blue-*`,
  `red-*`, ...) or a raw hex in `apps/web` (the three exceptions are Google's logo colours, the two-factor QR code,
  black on white, and the files of the tab icon in `apps/web/public/`, held to the tokens by a test,
  `docs/design/tab-icon.md`); extend the token set instead. A non-colour token (type scale, spacing, radius,
  shadow, motion) is shown first and approved on its own. The character (a green candle) never appears next to risk,
  money, law or the operator, and never reacts to a gain or a loss; its name is Or (אור), the user's decision.

## Docs

- `docs/database.md` — Atlas setup, indexes, backups: Atlas's snapshots and the daily encrypted second copy outside Atlas (ADR-15), how a copy is restored (required before real users).
- `docs/google-oauth.md` — Google sign-in flow, error codes, console setup.
- `docs/email-verification.md` — verification flow, rules, error codes, mail setup, fixing a mistyped address, and taking over an address an unverified account holds.
- `docs/password-reset.md` — password reset: the link, the sessions it ends, the rules, the error codes.
- `docs/account.md` — the account page: rename, change email (a link to the new address, and the "this was not me" link back), change password (shares the login lock), the devices signed in (listed, ended one by one, or all the others at once).
- `docs/admin.md` — the operator's window on the people who have an account, on the security log, on the consents and the inbox of messages (read only but for marking a message handled, every look recorded, what never leaves and the tests that pin it).
- `docs/two-factor.md` — two-factor (TOTP) and backup codes: turning it on, the sign-in challenge, the code lock and replay, the admin gate, lost phone.
- `docs/compliance.md` — the iron rules: law and consent, honesty, accessibility, server security, licences. Status of each, how it is met and checked, where a gap is scheduled.
- `docs/legal.md` — terms, privacy policy and risk disclosure: versions, the recorded consent, what is gated, and what must happen before launch.
- `docs/personal-data.md` — the map of the personal data the site holds (the base of data export and account deletion), the copy a person can download, and how an account is deleted.
- `docs/web.md` — web app: dev proxy, routes and guards, API client, forms, test helpers.
- `docs/design.md` — the approved DNA (palette with measured contrast, type, shape, the character, the rules), the look of the whole site; `docs/design/mascot.svg` is the character, and `docs/design/<area>.md` records each approved area (`auth.md`: the sign-in pages and the rules they set for the pages after them; `foundations.md`: how the DNA enters the code, stage 4).
- `docs/bot-check.md` — the check that keeps bots out of the registration, the reset request and the visitor's contact form: Cloudflare Turnstile, the proof header, the outcomes (403, and one 503 for Cloudflare down or a key refused), why the sign-in is not checked, the CSP entry, the policy text, the dummy keys, and what was not verified.
- `docs/deploy.md` — putting the site on a server (stage 7, pulled forward): the files of `deploy/`, ADR-6 (one site, the testnet allowed by two variables, the gate, IPv4 only), what was run and what was not, the steps the owner does in order, the restore that is tried, the known limits.
- `docs/engine.md` — the engine (stage 5): the decisions of 2026-11-22, the alert contract, the path from a signal to an order, manual mode and its proposals, the rules every branch keeps, ADR-3 (the queue in MongoDB, the worker its own process) and the map of the stage's branches.
- `docs/bots-connections.md` — strategies and users' bots (each with its own sub-account): routes, rules, the decision, error codes.
- `docs/connection-guide.md` — start-trading flow, per-exchange guide and screenshots, adding an exchange.
- `docs/binance-adapter.md` — the Binance testnet adapter, `BINANCE_NETWORK`, one connection per sub-account, why testnet only.
- `docs/exchanges.md` — the exchanges beyond Binance (2026-12-10): each venue measured against the real-market key rules, the order decided (Bybit, then Kraken) and why the others wait.
- `docs/git.md` — the user's Git and version-control standards: branch names, when a commit is allowed, push and PR rules, the dangerous operations that need an explicit yes (and "never delete a branch"), secrets, and the assistant's own rules.
- `docs/restructure.md` — the code restructure between stages 3 and 4: the audit of 2026-11-03 (what is too big or mixed, and why), the rules every restructure branch keeps (a move or a split, tests unchanged but for paths), the target folders, and the four branches in order.
- `docs/roadmap.md` — the stages, what's committed next (`/new-feature` checks it before branching), and "Where we stopped", the snapshot a new session reads first.
- Architecture (living): https://claude.ai/code/artifact/403305d0-578a-48bc-a683-35fb92cfc434
