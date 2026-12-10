# Roadmap

Living list of what's next. `/new-feature` reads "Committed next" before
starting a new branch and asks first if the branch name skips it. "Where we stopped" is the snapshot a new session
reads first.

## Stages

The map of the whole project, agreed with the user (2026-10-10). **One stage is open at a time, and a stage
closes only when the user says so**: at its end, describe everything it holds in full detail and ask whether to
move on. Nothing in the next stage starts before that answer.

After every feature, report the open stage to the user in Hebrew: what the stage is, what was done, what is
left, and the percent finished (a small feature counts 1, a medium one 2, a large one 3; finished work is
counted the same way, so the figure is an estimate and says so).

| #   | Stage                          | What it holds                                                                                                                                                               | Status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Identity and account           | Registration, sign-in, verification, recovery, two-factor, the account page, consent, export and deletion of one's data, the devices signed in.                             | **Closed** (2026-10-14, the user's decision)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 2   | Pages that can be built now    | A public home page, the operator's window (users, audit log, consents, inbox), help and contact.                                                                            | **Closed** (2026-10-15, the user's decision)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 3   | Professional design            | The look of the whole site (the DNA), then page by page: five layouts per page within it, the user decides, then the next page - including the pages that have no data yet. | **Closed** (2026-11-03, the user's decision); 34 of 34 points (100%): the DNA, the sign-in, legal, system, home, help, contact, account, trading, operator pages, the conversation with the client, the pages of data and the emails, each approved by the user (`docs/design/`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 4   | The design, built page by page | Each page: function, then design, then rebuilt. Begins after the code restructure that sits between stages 3 and 4 ("Committed next").                                      | **Closed** (2026-11-22, the user's decision); 35 of 35 points (100%), 15 branches, PRs #74 to #88: the DNA (`src/dna/`) as the look of the whole app, the sign-in, legal, system, home, help, contact, account, trading and operator pages, the conversation with the client (the API and the pages), the nineteen emails as one letter with Or, the five closing decisions and the clean-up that deleted the old look; each branch was planned and approved on its own, its walk and reviews are in `docs/design/`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 5   | The engine (testnet)           | Webhook intake, queue, fan-out, execution, the swap lock, the connectivity monitor, durable emails. **See the reminder below.**                                             | **Closed** (2026-12-04, the user's decision; opened 2026-11-22); 26 of 26 points finished (100%; the map grew from 18 to 23 on 2026-11-25 with the user's yes, when the outage work was measured in the plan of `feature/engine-connectivity`, to 24 on 2026-11-26, when the plan of `feature/web-connectivity` added a read of which exchange does not answer, to 25 on 2026-12-02, when the plan of `feature/engine-account-monitor` measured it as 3, and to 26 on 2026-12-03, when the plan of `feature/engine-durable-mail` measured it as 3, for two new mails; `feature/web-connectivity` is merged, PR #101, `7bedad0` on `dev`, 2026-11-28, `feature/engine-account-monitor` is merged, PR #103, `27e3adb` on `dev`, 2026-12-02, `feature/engine-durable-mail` is merged, PR #104, `a3f8c6d` on `dev`, 2026-12-03, and the whole testnet bot walk has run, 2026-11-29); by the user's decision of 2026-11-24 a staging server and the real Binance adapter (the owner's own account only) come before the last two branches (`docs/engine.md`, "The order to real money"); the decisions, the rules, ADR-3 and the map are `docs/engine.md` (`docs/stage-5-map`, docs only, not a point) |
| 6   | The pages that need data       | A bot's own numbers, its trades, a strategy's track record.                                                                                                                 | **Closed** (2026-12-06, the user's decision; opened 2026-12-04, after "what next"); 13 of about 13 points merged (100%, an estimate; the list of trades, 3 points, joined the map on 2026-12-06 with the plan of `feature/web-bot-trades`), in five branches: `feature/engine-bot-numbers` (3, merged, PR #108), `feature/engine-bot-balance` (2, merged, PR #109), `feature/web-bot-numbers` (3, merged, PR #110), `feature/web-strategy-history` (2, merged, PR #111) and `feature/web-bot-trades` (3, merged, PR #112); the plan and the rules are "Where we stopped" and "A bot's own numbers" below                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 7   | Ready for real money           | "Release conditions" below, plus a real mail provider, hosting and deploy, backups, monitoring.                                                                             | **Open** (2026-12-06, the user's yes; the map is under "Committed next", item 11): about 30 of about 36 points merged (an estimate; the map grew by 3 on 2026-12-09, when `feature/web-mainnet` took the owner's decision to open the real money to every person): the branches that were pulled forward before it opened, `feature/strategy-symbol-check` (PR #114), `feature/ops-monitoring` (3, PR #117) and `chore/server-first-run` (2, PR #118); `feature/mail-production` (2, PR #121) and `feature/forms-turnstile` (3, PR #122) and `feature/web-mainnet` (5, PR #123); `chore/backup-second-copy` (3) is the branch in hand                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 8   | Staged launch                  | A closed beta, then open. Free or paid is decided with the user.                                                                                                            | Not started                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

The operator's own track - a lawyer, licensing, database registration, a legal entity ("Before launch", at the end
of this file) - runs beside all of them.

**Reminder for stage 5, before the signal worker is designed (asked by the user, 2026-10-10):** talk with the user
about turning the automatic trading into **manual** trading - the bot only proposes, the user confirms each order -
and about the option to make it automatic again: per bot or per account, and how a person switches. It changes what
the worker does with a signal, so it is decided before the worker's design, not after. **Decided 2026-11-02 (`feature/design-data-pages`, `docs/design/data-pages.md`):**
both, per bot, chosen explicitly at step 2 of the start-trading path with nothing preselected; manual to automatic asks the password or the two-factor code; in manual
mode a signal is a proposal that expires, and the length of its window is set in stage 5. The lawyer may narrow it to one mode.
**Talked and decided 2026-11-22 (`docs/engine.md`, "Decided with the user"; three answers revised by the user the same day):** the decision of
2026-11-02 stands; a proposal has no warning for 30 minutes and can then still be approved, with a warning that the price changed, until the next
signal or a cap of 24 hours; two opposite signals on one bot cancel out; an approved proposal is a market order at the moment of approval;
today's test bots are deleted, not carried over.

**Also for stage 5, with the intake (the user, 2026-10-27):** the identifier's type (readable, like `ichimoku-stratagty-ada-usdt-4h`, or a
short random code), the secret and the TradingView alert message were postponed to when the site is nearly ready; the trading design
draws them as provisional (`docs/design/trading.md`). Decide them with the user together with the webhook URL, before the intake is built.
**Decided 2026-11-22 (`docs/engine.md`, "The alert contract"):** the identifier is readable; the secret is in the body, with one webhook URL
for every strategy; only TradingView's published addresses are accepted (a list in configuration); in stage 5 a local script sends the
alerts, and real TradingView connects in stage 7.

## Where we stopped

A snapshot, not a history: read it at the start of a session (`CLAUDE.md`, "Working style") and refresh it in the last
docs commit of every feature, together with the stage report. Last update: 2026-12-10 (stage 6 opened on 2026-12-04 and was CLOSED on 2026-12-06 by the user's decision; `feature/engine-bot-numbers` merged, PR #108; `feature/engine-bot-balance` merged, PR #109; `feature/web-bot-numbers` merged, PR #110; `feature/web-strategy-history` merged, PR #111; `feature/web-bot-trades`, the list of a bot's trades, merged, PR #112; `bugfix/send-due-mails-test-timestamp`, a flaky test, merged, PR #113; stage 7 opened on 2026-12-06; `feature/strategy-symbol-check`, the pair check, merged, PR #114; `feature/web-favicon`, the tab icon, merged, PR #115; `bugfix/guide-image-size`, the size of a guide's pictures, merged, PR #116; `feature/ops-monitoring`, the monitoring, merged, PR #117; `chore/server-first-run`, what the first real run of the server showed, merged, PR #118; `feature/guide-step-editing`, the guide editor one step at a time, merged, PR #119; `bugfix/sub-account-field-label`, the name of the sub-account field, merged, PR #120; `feature/mail-production`, the mail of the inbox, merged, PR #121; `feature/forms-turnstile`, the bot check at the three public forms, merged, PR #122; `feature/web-mainnet`, the real money for every person with its pages, merged, PR #123; `chore/backup-second-copy`, the second copy of the database, is in hand). The history of each branch is in `docs/engine.md`, "What `<branch>` built", and in git.

- **Stage 7, ready for real money, is OPEN (2026-12-06, the user's yes): about 30 of about 36 points merged (an estimate); `chore/backup-second-copy` (3) is in hand.** The map is under "Committed next", item 11.
- **Merged: `feature/web-mainnet`** (PR #123, `683d722` on `dev`, 2026-12-10; about 5 points, stage 7), cut from `dev` at `8be5263`, planned on Opus and approved by the user on 2026-12-09 ("מאשר"). **The owner's decision, which reverses decision 5 of 2026-11-25:**
  the real money is every person's, not the owner's alone, straight away ("כרגע אין משתמשים באתר חוץ ממני, לכן ישר לכולם"); `docs/engine.md`, "Decided with the user (2026-12-09 ...)". One switch of the server, `REAL_MONEY_OPEN=true` (off by default, the kill switch; it needs
  `BINANCE_MAINNET=true`), replaced `REAL_MONEY_OWNER_ID` (a leftover line stops the boot). A person needs two-factor ON to connect, replace a key, move or turn a real bot on, and the worker asks again before every send (`two_factor_off`, a new skip reason); `GET /api/real-money` says where the real market is
  open; the screen of the mode asks "which money" there (nothing preselected, not in the address), the key's screen says what the key must be and asks the password and a code, a real bot wears "כסף אמיתי". The notice above the public pages no longer says the site does not trade real money (H1).
  **Nothing here was run against the real exchange, and nothing is on until the owner writes `REAL_MONEY_OPEN=true` in `api.env`:** his first walk is on his own dedicated sub-account with about 50 dollars, after `live-check` (`docs/deploy.md`, 11b). **The legal condition of real money for the public** (a lawyer: L12; the operator's real details: L11) belongs to the day the gate in front of the site (Caddy's basic auth) is taken down, and is **not** done by this branch. Iron rules touched: H1, A1-A5, S3, S9, L11.
  **Verified (2026-12-10), on the branch after `dev` (PR #122, the bot check) was merged in:** every step of `pnpm verify` with one test worker: shared 171, api 3920, web 3382, the script tests (67 by the runner's count), licences (138 packages); format, lint and typecheck green. The first full api run, before that merge, found the router of `/api/real-money` missing from the legal gate's list of mounted routers; it is now mounted with `requireProductAuth` and listed as closed (open only to an account that accepted the documents). **One QA agent** (Sonnet, read only, on the finished diff): no blocker and no major; two small fixes were made (the worker now says at boot whether the real market is open, as the API does; the password and the code of a move are dropped when the person goes back to the key) and the rest is recorded as known limits in `docs/engine.md`. `/code-review` and `/security-review` were done as a read of the whole diff against `dev` in the session: nothing that blocks. **A walk in the browser pane** (the real pages with the test fakes, 800 px light and 375 px dark, the keyboard, the two-factor-off state) found one wording problem (the sentence of the mode read as if it were about the money), fixed. **Before the server is updated** the owner needs the two Cloudflare keys of the bot check in `api.env` (`docs/deploy.md`, 6b), or the API refuses to boot.
- **Merged: `feature/forms-turnstile`** (PR #122, `a0a5717` on `dev`; about 3 points, stage 7; iron rule S7, rule 24), cut from `dev` at `74a2e19`, planned on Opus and approved by the user on 2026-12-09 ("מאשר"), with three picks: the sign-in is **not** checked (a person with a bot on real money must always be able to sign in and stop it), no consent banner, and one QA agent on the finished diff. **What it does:** Cloudflare Turnstile on the registration, the password-reset request and the visitor's contact form, nowhere else. The page asks `GET /api/bot-check` for the public key and loads Cloudflare's script only when one of the three forms is on the screen; the proof travels in the `x-bot-check` header and is checked by `botCheck.gate(action)` after the limiter and the body's validation. No proof is `403 BOT_CHECK_FAILED`; Cloudflare down or our key refused is one `503 BOT_CHECK_UNAVAILABLE` (the visitor is never told "you failed"); in production both `TURNSTILE_*` keys are needed to boot and a proof must name the form's action and the site's hostname. The privacy policy names Cloudflare and moves to version `2026-12-10` (everyone asked again), the CSP lets in `challenges.cloudflare.com` for `script-src` and `frame-src` and no other host, and the proof header is kept out of the API's and Caddy's access logs. `docs/bot-check.md`, `docs/deploy.md` (6b). **For the owner, before the next server update:** a free Cloudflare account, one Turnstile widget (Managed) for the site's exact hostname, and its two keys in `api.env` (without them the API refuses to boot and the update rolls back). Iron rules touched: L1, L3, L4, L5, L6, L7, L8, H1, A1, A3, A5, S1, S3, S4, S7, S9; S7 is now _Partial_ (the real keys are the owner's).
  **Not checked:** real Cloudflare keys (the hostname and action checks run only in production), what Cloudflare's frame stores in the browser (so the policy does not claim "no cookies"; L4 stays open on it), the widget with a real key under `Referrer-Policy: no-referrer`, a real screen reader, and the guidance search of `modern-web-guidance` (its command failed on this machine's path). A walk in the browser pane with Cloudflare's real script and dummy keys found the proof reaching the API, the interactive widget, the dark theme, 375 px and 320 px (the widget goes compact below 270 px), no Cloudflare script on a fresh `/login`, and no CSP violation under the real Caddyfile header lines.
  **Verified (2026-12-10):** every step of `pnpm verify`, one test worker: shared 171, api 3910, web 3351, 71 script tests, licences (138 packages). The first full run found three tests the change had to touch (the legal gate's list of mounted routers wants the bot check's public key classified as open; two page tests name the privacy version's date) and they were fixed. `/code-review` and `/security-review` were done as a read of the whole diff against `dev` in the session: nothing that blocks; the proof and the secret key reach no response and no log (the API's request log and Caddy's access log both drop `x-bot-check`), the secret travels in the body of a fixed-address POST, no `remoteip` is sent, and the gate sits after the limiter and the body's validation on all three routes. **One QA agent** (Sonnet, read only, on the finished diff, as the user chose) found no blocker and no major, and eight smaller points: six fixed (a good proof made for another host name or form now says so in one warning of the API's log, with our own words `hostname-mismatch` and `action-mismatch`; the page no longer gives up on a visitor who is still ticking the box, draws the widget again after a wait with no answer, and says the check could not run when drawing it throws or the browser cannot run it; the flexible widget starts at 300 px, Cloudflare's own minimum; a 5xx body is cancelled; a comment about the rehearsal was wrong) and two left on purpose (a press while the widget is retrying redraws it, so one hiccup can show the "blocked" message twice; the public key may be asked twice when a form is drawn twice before the first answer, only in development's double render). The design critique and the accessibility review of the new pieces (WCAG 2.1 AA) were done in the browser walk: the status sentence and the notice use existing tokens, the widget is Cloudflare's own (its contrast and target size are theirs and were not measured), the Tab key reaches it, the box to tick is announced by a status line, and below 300 px the compact widget keeps it inside the card.
- **Merged: `feature/mail-production`** (PR #121, `74a2e19` on `dev`, verified 2026-12-09; about 2 points, stage 7), cut from `dev` at `8be5263`, planned on Opus and approved by the user on 2026-12-09 ("מאשר"), the smaller option of the plan. **What it does:** a mail (row 27 of `docs/design/emails.md`, the outbox kind `contact_waiting`) to every active, verified admin when something waits in the inbox - a new message, a person's answer after the support's, or a handled conversation opened again - one per admin per clock hour, saying THAT something waits and never what (no text, topic, name or address); the letter is built when it is sent and dropped when nothing waits any more. The notifier is built in `app.ts` and given to the contact and threads services; "waiting" is now one filter, shared with the operator's count. **Bounces and complaints, the user's decision of 2026-12-09:** no mail notice of them to an inbox (it carries the recipient's address, and the provider of the operator's inbox is still blank in the privacy policy, H1 and L1); the account's suppression list does the work and the operator reads it in the SES console (`docs/deploy.md`, 5). **Not built, on purpose:** the site does not learn of a suppressed address (the wider option, a worker that reads the list, about 2 points, is the way if AWS asks for more before it lifts the sandbox). **For the owner:** the request to leave the SES sandbox (a draft is in `docs/deploy.md`, 5, with his own estimate of the volume); until then only verified addresses receive mail, this notice included; `MAIL_FROM` must stay an address with no mailbox. No database, shared, web or configuration change, and no new field (the personal-data map is unchanged).
  **Verified (2026-12-09):** every step of `pnpm verify`, one test worker: shared 168, api 3856, web 3311, scripts, licences (138 packages). `/code-review` and `/security-review` were done as a read of the whole diff against `dev` in the session, without sub-agents: one nit, fixed (a sentence in `docs/deploy.md` about a second message was imprecise); security found nothing (no route and no input; the mail holds nothing a person wrote and goes to an active, verified admin only; its link is the site's own). The QA agent was not spent (no money logic, no unique index of the engine). **Not checked:** a real mail through SES (the account is in its sandbox), and the letter in a real mail client. Iron rules touched: L1, L6, L8, L9, S1, S3, S4, H1.
- **Merged: `bugfix/sub-account-field-label`** (PR #120, `8be5263` on `dev`, verified 2026-12-09; about half a point, not a stage point), cut from `dev` at `00e26bf`, planned on Opus and approved by the user on 2026-12-09
  ("מאשר"). The owner tried the key form on the live site and asked what "מזהה חשבון המשנה" is. It is a free note of the person's own (nothing is decided from it; the exchange's own id is read with the key), so the
  field is now "השם של התת-חשבון בבורסה" with a hint that says so, the name above it has a hint ("כך הוא יופיע ברשימת הבוטים שלכם."), and the note is written by the direction of what is typed (`dir="auto"`;
  it was left to right, which turned Hebrew around). Web only: no API, database, configuration or legal text changes (the privacy policy already says "שם התת-חשבון שנתתם לו"). Seen in the browser (desktop and 375 px, light and dark; the
  hint is 5.66:1 in light and 8.19:1 in dark, the error 4.69:1 and 7.11:1, no horizontal scroll, the focus goes to the first field that needs fixing). `docs/connection-guide.md`, "The fields of the key form". Iron rules touched: A3, A4, A5 (still _Met_).
  **Verified (2026-12-09):** every step of `pnpm verify`, one at a time with one test worker: shared 168, api 3827, web 3219, 67 script tests, licences. `/code-review` found three nits, all fixed (the hint no longer calls a required field optional or asks for an address, and the wording test reads the rendered text); `/security-review` found nothing (web text only); no QA agent (no money, no index).
  **The owner's request of the same day:** "let us start working on connecting the site to the real Binance" - which became `feature/web-mainnet` above (the user said afterwards that it is done with the session that planned stage 7, not from the session of the first branch).
- **Merged: `feature/guide-step-editing`** (PR #119, `0b65eae` on `dev`, verified 2026-12-09; web only; not a stage point; asked for by the user on 2026-12-09, ahead of the map's next branch, planned on Opus and approved the same day, "מאשר", the sketch too), cut from `dev` at `00e26bf`. The guide editor now edits **one step at a time**: every step is a closed card
  (title and counts), one opens with its own save and cancel, a move and a deletion of a step are written at once (a deletion is asked about); a step's save writes the saved guide with only that step replaced, against its version (a `409` offers the current guide). Every item has "add a picture" beside "up" and "down" (the picture lands right after it, several in a row), and a trash icon sits on the corner of every picture. An admin sees "עריכת השלב" beside "עריכת המדריך" in the guide: it opens the page of that one step (`?step=<id>`) and comes back to the guide. Also, at the user's request, a copy button beside an IP address in a guide paragraph. `docs/design/trading.md`, "The guide editor". No API, shared, database or configuration change; compliance rows A2-A5 and S1 stay _Met_.
  **Verified (2026-12-09):** every step of `pnpm verify`, one test worker: shared 168, api 3827, web 3306, scripts, licences. A walk in a local browser (the real app on the test fakes, a harness that was deleted after) found two things, fixed: the trash was at the far edge of a wide frame and not on the picture, and the save held after a conflict looked like any other save (the alert is now its description). `/code-review` found one, fixed (the cancel was not held while a picture uploads); `/security-review` found nothing (no new host, storage, raw HTML or redirect; `?step=` is only compared to the ids of the guide and is encoded). The QA agent was not spent (UI only). Iron rules touched: A1, A2, A3, A4, A5, S1.
  **Not checked:** a real screen reader, Firefox and Safari, and a long guide of thirty steps (the limits are tested, not seen).
- **Merged: `chore/server-first-run`** (PR #118, `00e26bf` on `dev`, verified 2026-12-09; about 2 points, stage 7), cut from `dev` at `133c71f`, planned on Opus and approved by the user on 2026-12-09 ("מאשר"). What the first real run of the server showed, fixed
  and recorded: `deploy/check-env.sh` (run by `update.sh` before the build) refuses an environment file with a hidden or non-ASCII character - the invisible direction mark that stopped the first certificate - and never prints a value; the
  firewall line of `check-server.sh` no longer prints an error on a ready machine; `pnpm admin:revoke -- <email>` turns an admin back into a person (refuses the last admin who can act, writes `admin.role_revoked` to the security log - a new audit
  action); the node and caddy base images of the Dockerfile are pinned by digest with a tripwire; the privacy policy names Amazon Web Services (Lightsail), MongoDB Atlas and Amazon SES, all in Frankfurt, and moves to version `2026-12-09` (**everyone, the owner too, must accept it again after the deploy**; the product routes stay closed until then, but seeing, pausing and deleting a bot). `docs/deploy.md` records the first real build, deploy and alert (2026-12-07 to 2026-12-09); compliance row S2 is _Met_, S8 stays _Partial_. No database or configuration change.
  **Still blank, on purpose:** the provider of the inbox the operator answers from, the transfer mechanism (the lawyer's), the operator's own details (L11). **Not done here:** the node digest is the registry's of 2026-12-09, not read on the server (CI's rehearsal is its first build); Atlas's snapshot location was not looked at (the policy says Frankfurt for the data and the mail).
  **Verified (2026-12-09):** every step of `pnpm verify`, run one at a time with one test worker: shared 168, api 3826, web 3214, 67 script tests (the new shell tests need bash; they are skipped where there is none, and CI runs them), licences. `/code-review` found six nits, five fixed and one left (the policy's storage claim, above);
  `/security-review` found nothing; the QA agent was not spent (no money logic, no unique index). Iron rules touched: S2, S8, L1, H1.
- **Merged: `feature/ops-monitoring`** (PR #117, `133c71f` on `dev`, verified 2026-12-09; about 3 points, stage 7), cut from `dev` at `2df72e0`, planned on Opus and approved by the user on 2026-12-08 ("מאשר"), the two mails' words too. A pulse for each loop of the
  worker and a health check for its container; a watch in the API once a minute; a mail to the admins when a problem starts and when it ends; an optional sign of life to a monitor outside (`docs/deploy.md`, "Monitoring", ADR-14).
  The user chose that **any** open problem stops that sign of life. Two new collections (the usual `update.sh`), one optional setting (`OPS_HEARTBEAT_URL`). **For the owner after the deploy:** step 13 of `docs/deploy.md`.
  The review found one real bug, fixed: the state of a market that was switched off is never asked about again, so the watch kept it `down` for ever; only the switched-on markets are watched now. Verified: shared 168, api 3808 in the full run (two files failed there because the machine slept and a file was changed mid-run; both pass alone), web 3203 (the web
  app is untouched), scripts, licences. **Not run:** the worker's health check in a real container (CI's `images, boot and smoke` is its first run) and a mail from a real server.
- **Merged: `bugfix/guide-image-size`** (PR #116, verified 2026-12-09; not a stage point; asked for by the user on 2026-12-08, ahead of the map's next branch, and approved the same day, "מאשר"), cut from `dev` at `dbc31a7`. A screenshot
  of an exchange's guide is shown no wider than a phone (`max-w-sm`), centred (`docs/design/trading.md`). The same day the user had the Binance guide entered on the live server, six steps; four of its pictures are
  still to be added by the user. **Seen once, not explained:** two pictures of the guide showed "cannot load" and loaded later.
- **Merged: `feature/web-favicon`** (PR #115, `dbc31a7` on `dev`, verified 2026-12-08; not a stage point; asked for by the user on 2026-12-08, ahead of the map's next branch), cut from `dev` and brought up to `2df72e0` before its first commit. The site
  had no icon of its own; now Or, the whole figure, is the icon of the tab (light and dark) and of a phone's home screen (`docs/design/tab-icon.md`, the user's choices). No database, configuration or policy change.
  Not checked: a real tab's strip, Firefox, Safari, a phone.
- **Merged: `feature/strategy-symbol-check`** (PR #114, `2df72e0` on `dev`, checked 2026-12-08; about 2 points, stage 7), cut from `dev` at `8751ed3`, planned on Opus and approved by the user on 2026-12-08 ("מאשר"). It joined the map after the first real
  TradingView alert was refused as `symbol_mismatch`: the strategy's pair had been mistyped and the site took it. The exchange is now asked on create, on a changed pair and on every publish
  (`docs/bots-connections.md`, "A strategy's pair is asked about at the exchange"), and both strategy forms say a refusal under the pair field. No database or configuration change; **a development machine now needs
  `BINANCE_NETWORK` to create a strategy.** Walked in a browser against the Binance testnet on a throwaway in-memory database: `DOGEUSD` and `DEGEUSDT` refused under the field, `DOGEUSDT` saved and published.
  **Seen on the way, not fixed:** React warns of two children with the same key on the strategy's page (`StrategyDetailPage.tsx`, three siblings keyed by the strategy's id).
  **Reviews and verify (2026-12-08):** `/code-review` found three things (the setting comments fixed; left: the duplicate key above, and a listed pair with filters we cannot trade reads as the exchange not answering - nothing is saved);
  `/security-review` found nothing; the QA agent was not spent (no money logic, no unique index). Every step of `pnpm verify` was green, run one at a time with one test worker (shared 168, api 3760, web 3203). `accessibility-review` found no fault of this branch
  (the line is text with an icon, tied to its field, which gets the focus). **One minor, older and not fixed here because it is the shared field of every form:** a field's error is not a live region, so pressing Enter inside the very field that
  is refused may not be read aloud (`dna/ui/fields/`, A5). `design-critique` was not run: no new component or style.
- **The owner's public server (testnet) is up, and the first real TradingView alert was recorded on 2026-12-08.** Open for the owner: the operator's half of `scripts/smoke.mjs`, one restore tried (S8), the AWS account
  plan before real money, the mail provider's sandbox and Google's consent screen before anybody else registers. An admin cannot be turned back into a person, and cannot delete the account (for `chore/server-first-run`).
- **Stage 6, the pages that need data, is CLOSED (2026-12-06, the user's decision; it was opened on 2026-12-04, the user's yes in the buttons of "what next"): 13 of about 13 points merged (100%, an estimate).** Its first topic was the
  statistics of every bot, from the decisions of 2026-11-25 ("A bot's own numbers", below). The map, five branches (the fifth was added on 2026-12-06), each planned on Opus and approved on its own:
  `feature/engine-bot-numbers` (3: the ledger and the read routes for the owner, the home totals and the operator), `feature/engine-bot-balance` (2: the worker reads the
  USDT of the sub-account after an order ends and once a day, stored with the time it was read), `feature/web-bot-numbers` (3: the pages) and
  `feature/web-strategy-history` (2: a strategy's track record, without a percent) and `feature/web-bot-trades` (3: the list of a bot's orders). The figure is an estimate and says so.
- **Merged: `bugfix/send-due-mails-test-timestamp`** (PR #113, `8751ed3` on `dev`, verified 2026-12-06; test only, no stage points), cut from `dev` at `3154b07` on 2026-12-06 and approved by the user the same day ("מאשר"): the test that the mail outbox's
  log carries nothing of the provider's text asserted `not.toContain('550')`, but every pino line carries a clock in milliseconds and a process id, and either can contain "550" (about 1 run in 100). It now
  asserts on the provider's words ("rejected") and on the address it named. Reproduced with the clock pinned to `1796550123456` (red before, green after), then 20 plain runs of the file, all green; a search of `apps` and `packages`
  found no other `not.toContain` of a quoted number. The test file is the only change. Iron rules touched: none.
- **Merged: `feature/web-bot-trades`** (PR #112, `3154b07` on `dev`, verified 2026-12-06; 3 points, stage 6, the last open piece), cut from `dev` at `bd5cd53` on 2026-12-06, planned on Opus and approved by the user the same day ("מאשר", all
  three recommendations taken). Below the numbers of a bot's page, the section "העסקאות של הבוט": a row for each ORDER of the bot, in every state (the side and the state as flags, the pair, when the alert came, when the order
  ended if that is a minute or more later, and for an order that traded the quantity, the total and the average price, each with its coin), newest first, 20 a page with "show more", for the owner only (`GET /api/bot-trades/:id`,
  closed to a person who has not accepted the documents), facts only - no percent and no word of gain or loss. **Decided while building:** the user said "דילוגים נשארים ב'ההחלטה האחרונה'", so a skipped proposal is not a row
  and the list is orders only (a departure from the approved sketch, recorded in `docs/design/data-pages.md`); the operator has no route to a person's orders.
  **Built (2026-12-06), eight local commits and this docs commit:** the cursor moved to `platform/pagination/`, the route with its allowlisted answer and the new index (`docs/bots-connections.md`, "A bot's trades"), the
  written price moved to `lib/money/`, the paging of a cursor list taken out of the strategy's history into `hooks/useCursorPages.ts` (both lists use it now), the web client, the section and the page (`docs/web.md`), two
  fixes from the browser walk and the code review (a date broken in the middle at 375 px; one list that could hold testnet and real-money orders with nothing to tell them apart - a row now says the market it was made on),
  and the docs (`docs/engine.md`, `docs/design/data-pages.md`, `docs/database.md`, `docs/deploy.md`, `docs/web.md` and the compliance rows L8, H1, S1, S3, S4, S9, A1, A3, A4 and A5, none changed status).
  **Open for the user:** `pnpm db:indexes` before the production server starts (`deploy/update.sh` runs it); the section was walked only through a temporary page with fake answers, never in a signed-in browser against a
  real API; the lawyer's wording (L1) and the decision on a percent stay open; the flaky `send-due-mails.test.ts:125` is fixed by `bugfix/send-due-mails-test-timestamp` (above).
  **Reviews and verify:** `/code-review` found one important thing (fixed in `ab6ac89`), one nit left on purpose and one pre-existing finding left on purpose; `/security-review` found nothing at confidence 8 or above; the QA agent was
  not spent (read only, no money, no unique index); `pnpm verify` was green on the shipped tree (shared 168, api 3735, web 3199, and 4 script tests).
- **Merged: `feature/web-strategy-history`** (PR #111, `bd5cd53` on `dev`, verified 2026-12-06; 2 points, stage 6, the last of the pages), cut from `dev` at `f0595b7` on 2026-12-06, planned on Opus and approved by the user the same day ("מאשר",
  both recommendations taken). Below the orange button of a strategy's page, the section "האיתותים של האסטרטגיה": four counters (signals since publishing, buys, sells, the last one) and a list of
  rows (side, time, the price that came with the alert), by a cursor, with "show more". **Facts only: no percent, no result**, and the sentence that a past result says nothing about a future
  one (H1, rule 26 of `docs/design/data-pages.md`). It needs a new read route (`GET /api/bots/:id/signals`, and the operator's twin) that answers from an allowlist - never `rawPayload`, `error`,
  `dedupeKey` or the worker's lock fields - and a new, non-unique index on `signals` (`botId`, `receivedAt`, `_id`), so **`pnpm db:indexes` must run before the server starts in production.**
  **Decided with the plan:** the time shown is when the site received the alert (`receivedAt`); every recorded signal counts, even one whose fan-out failed for somebody; the counters come with the first
  page only; a user sees a strategy that is `active` and nothing else (a draft or a switched-off one reads as a missing one, as the catalog does), so "switched off, the history stays" is the
  operator's view; the note "you already have a bot on this strategy" is added to the strategy's page, with a link to the bot's page and no orange button. Not here: the list of trades, a percent.
  **Built (2026-12-06), five local commits:** the read routes and the index (`docs/bots-connections.md`, "A strategy's history of signals"), the web client, the section and the page (`docs/web.md`), a polish
  commit from the two design reviews and the browser walk (the focus ring of a row, the last moment in the field size), and this docs commit (`docs/design/data-pages.md`, `docs/database.md`, `docs/deploy.md` and
  the compliance rows L8, H1, S1, S3, S4, S9, A1, A3, A4 and A5, none changed status). **Open for the user:** `pnpm db:indexes` before the production server starts (`deploy/update.sh` runs it); the section was
  walked only through a temporary page with fake answers, never in a signed-in browser against a real API; on a phone the four counters stand in one column (the shared `NumberCards`, left as it is);
  the lawyer's wording (L1) and the decision on a percent stay open; the flaky keyboard test of `ThreadPage` under load is still open.
  **Reviews and verify:** `/code-review` found six nits (four fixed in `12e97fa`, two skipped on purpose: nothing is drawn while the bots load, and the counters scan every signal of a strategy); `/security-review`
  found nothing at confidence 8 or above; `pnpm verify` was green on the shipped tree (shared 168, api 3704, web 3139); the QA agent was not spent (read only, no money, no unique index).
- **Merged: `feature/web-bot-numbers`** (PR #110, `f0595b7` on `dev`, verified 2026-12-06; 3 points, stage 6), cut from `dev` at `723898d` on 2026-12-06, planned on Opus and approved by the user the same day ("מאשר", both
  recommendations taken). The web side of the numbers, with no change in the API and no new stored field: the four cards of the bot's page (balance, closed result, trades, open
  position - the number card of `docs/design/data-pages.md`, rule 25), the money row of the home (one block per network, never mixed) and the operator's numbers on a person's page,
  **loaded only on a press** of "הצגת המספרים של הבוטים" (every look is recorded by `admin.bot_numbers`). **Decided with the plan:** the list of trades (a row per order) is NOT here -
  it needs a new route with a cursor and an allowlisted answer, so it is its own branch after this one. The page must show a notice beside the results and the open positions
  whenever `trades.unconfirmed` is above zero ("may be off", never "failed"), say "beyond what the bot recorded buying" (never "you deposited"), show the time of the balance's
  reading beside it, and print no percent anywhere.
  **Built in five chunks on Sonnet (a local commit each, `pnpm verify` green before it):** the clients and their fakes; the number card and the way money is written (a decimal
  string rounded with BigInt, never `Number`; "אין עדיין", never 0; a signed result with its arrow and word); the numbers section of the bot page; the money row of the home;
  the operator's card, which asks nothing until the button is pressed. The notice about `trades.unconfirmed` stands beside the result and the open position in all three places,
  with a test each. **Reviews:** the QA agent was not spent (a web-only branch, by the rule of the lifecycle); `/code-review` found three things, all fixed in `6f9ecfb` (a bot's page
  keyed by the bot so another bot's numbers never show under it, a coin with no closed sell named in a note, a dead export removed) and one skipped on purpose (a retry
  that ends with an empty list of networks loses focus - it cannot happen with real data); `/security-review` found nothing at confidence 8 or above (no change in the API,
  shared or packages, no raw HTML, ids encoded, the server's text never shown, nothing stored on the device). **`pnpm verify` green on the final tree (shared 168, api 3687, web 3097).**
  **Open for the user:** (1) the privacy policy's new sentences about the numbers and the balance await the lawyer's wording (L1, as before); (2) nothing was walked on the testnet
  or against a real signed-in API - the browser walk used a temporary harness with fake answers, at desktop, mobile and dark; (3) whether anyone accepted the policy version
  `2026-12-05` cannot be seen from here; (4) `pnpm db:indexes` on a real server is still ahead; (5) a web test (the keyboard test of the conversation page) fails now and then
  under load and passes alone - seen again, not touched.
- **Merged: `feature/engine-bot-balance`** (PR #109, `723898d` on `dev`, verified 2026-12-06; 2 points, stage 6), cut from `dev` at `18feffe` on 2026-12-05, planned on Opus and approved by the user the same day ("מאשר"),
  built on Sonnet. The worker reads the free balance of the coin the bot buys with (today USDT) from the bot's sub-account, in a loop of its own, after an order of the
  bot ends and once a day for a bot that is running, and stores it with the time it was read INSIDE the bot's `account` (so a switch of sub-account erases it); a bot
  that is paused is not read and keeps its last reading with its time. The numbers of a bot answer with it (`balance`, `null` when never read), and the home's totals sum it per
  network and per coin. Decided with the plan: a paused bot is not read, and the privacy policy's new sentence joins the version `2026-12-05` while that day lasts.
  The design is `docs/engine.md`, ADR-13. **The QA agent ran once on the finished diff (no blocker, no major; its four minors are fixed or written as known limits), `/code-review` (three nits) and `/security-review` (nothing at confidence 8 or above) are done, and `pnpm verify` was green on the shipped tree (shared 168, api 3687, web 2975).** No page shows the balance yet: that is `feature/web-bot-numbers`. Not walked on the testnet. **Open for the user:** the policy's new sentence (and the numbers' one before it) waits for the user's wording; on a real server `pnpm db:indexes` builds the two new indexes of the connection.
- **Merged: `feature/engine-bot-numbers`** (PR #108, `18feffe` on `dev`, verified 2026-12-05; 3 points, stage 6), cut from `dev` at `0267ed0` on 2026-12-04, planned on Opus and approved by the user the same
  day with three recommendations: (1) the privacy policy's version moves now, because the operator sees the numbers, and the open sentence about the refused key (L1) joined it;
  (2) no percent anywhere - a strategy's percent waits for the lawyer (the decision of 2026-11-02 stands) and a bot's result is an amount in its quote coin; (3) the map above.
  Built on Sonnet by the user's rule of 2026-12-05 (planning on Opus, execution on Sonnet), in four chunks, each a local commit with `pnpm verify` green before it. **What it holds:**
  an order keeps the two coins of its symbol and every commission of its fill; a pure ledger (`modules/bot-numbers/ledger.ts`) replays a bot's confirmed orders in the order of the
  signals and gives the closed result per quote coin, the open position of the bot's present sub-account, the coin sold beyond what it recorded buying and the commissions left out;
  `GET /api/bot-numbers` and `/api/bot-numbers/:id` (closed to a person who has not accepted the documents in force, pinned in `legal-gate.test.ts`); and the operator's
  `GET /api/admin/bot-numbers/:id` (the same service, `admin.bot_numbers` written before the answer). The privacy policy is at version `2026-12-05`. The design and the reasons are
  `docs/engine.md`, ADR-12. **Two wordings the user confirmed on 2026-12-05:** an `unconfirmed` order is a category of its own, not "failed" (ADR-9); coin sold beyond the record is "beyond what
  the bot recorded buying", never "you deposited" (H1); a position is kept for each (network, sub-account) and is not closed by a switch. **The QA agent ran once on the finished
  diff (no blocker; one major, the unconfirmed order, answered by the notice the web branch owes; the minors fixed in `be03769`) and checked the fixing commit once; `/code-review` (five
  findings, none a blocker) and `/security-review` (nothing at confidence 8 or above) are done; `pnpm verify` was green on the shipped tree.** No page shows the numbers yet: that is `feature/web-bot-numbers`. Not walked on the testnet. **Open for the user:** the new
  sentence of the privacy policy (counts of the orders not done, not confirmed or waiting) waits for the user's wording, and the policy says the numbers are "shown to you" while
  no page shows them; on a real server `pnpm db:indexes` builds the new `Order` index; an old testnet order that kept no coins counts in `ordersLeftOut`.
- **Merged: `feature/engine-proposal-no-expiry`** (PR #107, `0267ed0` on `dev`, verified 2026-12-04; about 2 points, counts toward stage 7). The user's decision of 2026-11-25: a
  manual bot's proposal never expires by time. The 24-hour cap, its stored `expiresAt` and index, the worker's expiry step, `PROPOSAL_EXPIRED` and every word that said
  "expires" are gone; the 30-minute price warning stays. A proposal closes by the owner's skip, a signal (same side replaces; the other side deletes both), or a change of the
  bot, and one exception, `botMayHoldCoin`, lets a sell that arrives while an unapproved buy waits close the buy as `replaced` for a bot that may still hold the coin. The
  design is `docs/engine.md`, ADR-11.
- **Stage 5, the engine (testnet), is CLOSED by the user on 2026-12-04: 26 of 26 points (100%).** Opened on 2026-11-22; nine branches, all merged:
  `feature/engine-intake` (PR #91), `feature/exchange-orders` (PR #92), `feature/engine-worker` (PR #95), `feature/engine-manual-api` (PR #96),
  `feature/web-manual-mode` (PR #97), `feature/engine-connectivity` (PR #100), `feature/web-connectivity` (PR #101),
  `feature/engine-account-monitor` (PR #103, `27e3adb`) and `feature/engine-durable-mail` (PR #104, `a3f8c6d` on `dev`, verified 2026-12-03) - with the
  two fixes of the walk (`bugfix/exchange-large-account-id`, PR #102) and the two small ones of 2026-11-23 (PRs #93, #94). The decisions, the rules and the ADRs
  (ADR-3 to ADR-8) are `docs/engine.md`. A signal reaches every automatic bot as one order, and a manual bot as a proposal; a sent order is asked about by
  our id before it is ever sent again; an exchange that does not answer is one series for its market, with held orders for their owners; a key is checked
  daily; every mail of the engine goes through a durable outbox.
- **The road to real money (counts toward stage 7, not stage 5):** `chore/staging-environment` (PR #98) and `feature/exchange-mainnet` (PR #99, the owner's own
  account only, no cap on an order) are merged. **Nothing has run against the real exchange**: the first run is the owner's, on the server, with
  `live-check` (`docs/deploy.md`, 11b). `feature/web-mainnet` (the pages for it, and the real money for every person) is merged (PR #123); the switch is the owner's, after that walk.
- **Merged: `feature/engine-unknown-outcome`** (PR #105, `1ffcce5` on `dev`, verified 2026-12-04; about 2 points, counts toward stage 7). Part (b) of the user's
  decision of 2026-12-02: an order whose outcome is unknown is never resent while the sub-account holds a trade that may be it. After "the exchange has no
  such order" (and the proof time), the account's recent trades are read (same symbol, same side, after the send); a match ends the order `unconfirmed`
  (`possible_trade`) and mails its owner to check on the exchange; no match sends it again, as before; a read that fails sends nothing. **The user chose
  `unconfirmed` with a mail over `held`** (a held buy would be cancelled by the opposite alert together with the sell that is the way out). `pnpm verify`
  green (api 3469 tests, web 2962, shared 166); the QA agent ran once (its one real finding is fixed and pinned); both reviews clean. The design is
  `docs/engine.md`, ADR-9. `pnpm db:indexes` ran on the dev database on 2026-12-04 (the new index on `Order`: `{ accountExchangeUid, exchangeOrderId }`).
- **Merged: `feature/engine-key-held-order`** (PR #106, `3155870` on `dev`, verified 2026-12-04; about 3 points, counts toward stage 7). Part (a) of the user's decision of
  2026-12-02: an order the exchange refuses because of the key - read before it is sent, or sent and refused, which proves no order exists - waits for its owner as a
  **held** order (send it or give it up) instead of ending `rejected`, **only when that refusal is what paused the bot**; it stays while the bot is paused for its key and is
  closed by every other blocker as before. A stored `heldReason` on the order, a fifth reason `key_rejected` in the `order_held` mail and on the held card. `pnpm verify`
  green (api 3516 tests, web 2971, shared 168), the QA agent ran once (its one major finding, neutral words, is fixed), both reviews found nothing that blocks. The design is
  `docs/engine.md`, ADR-10. **Decided by the user on 2026-12-04:** ship as it is - the privacy policy's line about an order that waits still names only the exchange not
  answering (L1, open on purpose, below). Not walked on the testnet (the dev stack has no worker).
- **Next, only on the user's yes, each with its own plan on Opus:** nothing of stage 6 is left (it is closed); stage 7, "Ready for real money", only on the user's explicit yes, with its own plan on Opus first; `feature/exchange-bybit` and
  `feature/exchange-interactive-brokers`; a direct mail from the operator to a user; a limit on NEW contact threads (15 in 24 hours, 30 in 48, 50 a week). The list with
  its details is "Committed next", below.
- **Closed by this branch (L1):** the privacy policy's line about an order that waits now names the refused key as well as an exchange that does not answer, in the same version
  (`2026-12-05`) that names the numbers of a bot; everyone is asked to accept it once, and the lawyer's pass over the texts is still ahead (`apps/web/src/legal/privacy.ts`,
  `docs/compliance.md` L1).
- **Left for the user:** before the production worker restarts, `pnpm db:indexes` (the index on `account.lastCheckedAt`, the outbox's and the unknown-outcome
  one; it has run on the dev database, a real server's `deploy/update.sh` runs it, and it also drops the old index `state_1_expiresAt_1` that PR #107 retired); `pnpm dev` restarts to pick up the loops; the server (the accounts, the address, the files, the first deploy, the restore, and what becomes of the old site at `api.skm-signal.com`,
  `docs/deploy.md`); the first real run with `live-check`; the walk of the signed-in pages in a browser. **Not walked on the testnet:** an exchange that
  does not answer and the held orders, an order id of more than 15 digits (the testnet's have 6; the tests cover it), too few dollars, and the real exchange.
  **From stage 4:** a real screen reader on the send and error flows, the empty state of "הפניות שלי" in a browser, the page's scrollbar and the area
  beyond it in a real window, the mails in real clients (stage 7), and the accessibility statement's blanks (L11, the operator's details).
- **Decided on 2026-11-23, the lawyer confirms:** the bot of an owner who has not accepted new terms keeps trading.
- **The words of the mails of rows 21 to 23 still wait for the user's yes** (`docs/design/emails.md`); row 24 (`order_unconfirmed`), added by the branch above, was drafted in its plan and approved with it.
- **Stage 4, the design built page by page (opened by the user on 2026-11-10, after the last branch of the restructure
  merged; closed on 2026-11-22).** Fifteen branches (branch 8 and the conversation with the client were each split in two on 2026-11-20), 35 points (31 when 8a merged; 8b was measured again as 3; the conversation, 3, is now 2 + 2; the closing decisions, 2, were added on 2026-11-22), each planned and approved on its own (the map: `docs/design/foundations.md` and "Committed next"). Branch 1,
  `feature/web-design-foundations` (3): the DNA as a layer of its own in `apps/web/src/dna/`, its colours inside an element with
  `data-look="dna"` so that the old pages are untouched (six token names collide with another value; the decision and its
  alternatives are ADR-1 in `docs/design/foundations.md`); the tokens, Rubik and Suez One self-hosted, Tabler's icons as our own
  components, the primitives, and a development gallery at `/dev/dna`. No existing page changes. It is **merged** (PR #74, `c0c5561` on `dev`, 2026-11-15; the browser walk and both reviews are in
  `docs/design/foundations.md`, with what could not be seen: the focus ring, forced colours, a screen reader, a phone): 3 of 29 points are finished (about 10%, an estimate).
  Branch 2, `feature/web-design-auth` (3), is **merged** (PR #75, `77fcf52` on `dev`, 2026-11-15; the browser walk, the QA agent and both reviews are in `docs/design/auth.md`, "What stage 4 built", with what could not be seen): the eight sign-in pages in the new look, the full header and the footer, and Or. **Decided by the user: Or's sway is finite** (two swings and two blinks when a page arrives, then it rests; WCAG 2.2.2), which closes that open item. 6 of 29 points are finished (about 21%, an estimate).
  **Branch 3, `feature/web-design-legal` (2), is merged** (PR #76, `3d390ab` on `dev`, 2026-11-17; plan approved by the user on 2026-11-15; the browser walk, the accessibility review and both reviews are done, and `docs/design/legal.md`, "What stage 4 built", has what they found and what could not be seen): the three documents with their index beside the text (a bar on a phone), the acceptance page, and the accessibility statement at `/accessibility`, built with its blanks in butter under the draft notice (A6 moves from _Gap_ to _Partial_; the coordinator and the rest wait for the operator, L11). **Decided by the user:** the contact form's "accessibility" topic is added in branch 6 (help and contact), not here; no QA agent (UI only). **Changed by me, for the user to know:** the statement no longer says that an automatic check named axe runs on every change (it is not installed and did not run in this walk); the rows A1 and A5 of `docs/compliance.md`, which said every walk runs axe, are corrected in branch 4 (the user said yes, 2026-11-17). 8 of 29 points are finished (about 28%, an estimate).
  **Branch 4, `feature/web-design-system-pages` (1), is merged** (PR #77, `d29d546` on `dev`, 2026-11-17; plan approved by the user on 2026-11-17; the browser walk, the accessibility review, the design critique and both reviews are done, and `docs/design/system-pages.md`, "What stage 4 built", has what they found and what could not be seen): the five system pages of `docs/design/system-pages.md` in the new look - the page that does not exist, two-factor needed, "something went wrong" with an error boundary around the routes, the loading screens (the full-window session check and the one inside a page, with the 400 ms and 8 s rules), and the load errors inside a page (a retry only where a retry can succeed). **Decided by the user:** the in-page pieces are built now, in this branch, not when the first page needs them; no QA agent (UI only). 9 of 29 points are finished (about 31%, an estimate).
  **Branch 5, `feature/web-design-home` (2), is merged** (PR #78, `bff5b25` on `dev`, 2026-11-18; plan approved by the user on 2026-11-17; the browser walk, the accessibility review, the design critique and both reviews are done, and `docs/design/home.md`, "What stage 4 built", has what they found and what could not be seen): the visitor's page of `docs/design/home.md` (the "שער" layout with the three taped step cards) and the signed-in control panel (the "רשימה" layout: notes, four small statistics, the bots as rows), on the DNA; the header and the footer are the ones branch 2 built. No QA agent (UI only). 11 of 29 points are finished (about 38%, an estimate).
  **Branch 6, `feature/web-design-help-contact` (2), is merged** (PR #79, `de00290` on `dev`, 2026-11-19; plan approved by the user on 2026-11-18; the browser walk, the accessibility review, the design critique and both reviews are done, and `docs/design/help-contact.md`, "What stage 4 built", has what they found and what could not be seen): the help page as the index with the stop box and the contact page on the card with Or (`docs/design/help-contact.md`), the topic "accessibility" added to the contact form, and Tabler's robot icon for the "בוטים" statistic of the control panel (the user said yes to the download, 2026-11-18). No QA agent (UI and one value in a closed list). 13 of 29 points are finished (about 45%, an estimate).
  **Branch 7, `feature/web-design-account` (3), is merged** (PR #80, `16515c4` on `dev`, 2026-11-20; plan approved by the user on 2026-11-19; the browser walk, the accessibility review, the design critique, a QA agent once and both reviews are done, and `docs/design/account.md`, "What stage 4 built", has what they found and what could not be seen): the account page in three tabs (details and password; security; my data and deletion) with an index inside each, the tab kept in the address (`?tab=`), the one confirming dialog on the native `<dialog>` (in the gallery; its first user is branch 8a), and the five pages the account area sends to, on the DNA. No API or hook logic changed. The user said yes to two more Tabler icons (a lock and a copy; 29 icons) and to one QA agent. 16 of 29 points were finished at the merge (about 55%, an estimate).
  **Branch 8 was split in two on 2026-11-20** (the user said yes to the proposal): `docs/design/trading.md` holds both the user's trading path and the operator's tools, which is about twice the size of branch 7. **Branch 8a, `feature/web-design-trading` (3), is merged** (PR #81, `1f718a7` on `dev`, 2026-11-20; plan approved by the user on 2026-11-20; the browser walk, the accessibility review, the design critique, a QA agent once and both reviews are done, and `docs/design/trading.md`, "What stage 4 built", has what they found and what could not be seen): the strategies list and the page of one strategy, the operator's management panel on it, the timeline of dots for starting a bot and for switching its account, "my bots" with the confirming dialog in two uses, and the two removals the user decided (`PATCH /api/connections/:id/account` and a strategy's `imageUrl`, from the API and the site together). The user said yes to five more Tabler icons (a candle, a clock, a bank, a plus and a pencil; 34 icons) and to one QA agent. **Branch 8b, `feature/web-design-trading-tools` (3), is merged** (PR #82, `925e179` on `dev`, 2026-11-20; plan approved by the user on 2026-11-20, planned on Opus, the four questions answered with my recommendations; the browser walk, the accessibility review, the design critique, a QA agent once and both reviews are done, and `docs/design/trading.md`, "What stage 4 built (branch 8b)", has what they found and what could not be seen): the create page, the time-frame select with its list kept on the server (`GET`/`PUT /api/admin/timeframes`, admin with two-factor), and the guide editor on the DNA with an error summary and a guard against leaving with unsaved changes, which needs a data router at the root of the app (the user chose it; ADR-2). The plan measured it as 3 points and not 2, so the stage is now **32 points; 22 are finished (about 69%, an estimate)** - at the merge of 8a it was 19 of 31, about 61%.
  **Branch 9, `feature/web-design-admin` (3), is merged** (PR #83, `b5c4ce4` on `dev`, 2026-11-20; plan approved by the user on 2026-11-20, planned on Opus; the browser walk,
  the accessibility review, the design critique, a QA agent once and both reviews are done, and `docs/design/admin.md`, "What stage 4 built (branch 9)", has
  what they found and what could not be seen): the operator's five screens of `docs/design/admin.md` on the DNA - the list of people with a panel beside
  it from 900 px (links on a phone), one person's page (the bots before the consents), the security log as rows in one card, the consents report as
  tiles of counts, and the inbox with a reader that scrolls inside; no API, route, field or text of today changes but a search longer than 254 characters,
  which is an error under the field. At its merge 25 of 32 points were finished (about 78%, an estimate). The user said yes to one QA
  agent. **Decided by the user on 2026-11-20:** the advisor's rule is written in `CLAUDE.md` ("Model protocol": one early call per branch), and the three
  design decisions branch 5 left open (the white stickers in dark, the width of a row at 1024 px, many notes of strategies turned off) are shown to the
  user before stage 4 closes.
  **The conversation with the client was split in two on 2026-11-20** (the user said yes to the proposal; `docs/design/support-thread.md` holds the data,
  the API, the pages of both sides and the privacy policy's new section): first `feature/support-thread-api` (2) - the replies in a collection of their own,
  the person's threads and the operator's reply in the API, the personal-data map and the privacy policy's new section with its version (so everyone is
  asked to accept it again) - then `feature/web-design-support-thread` (2) - "הפניות שלי", the inbox's reader with the thread and the box, and the sign
  of a new reply in the bar. The stage is now **33 points; 27 are finished (about 82%, an estimate)**.
  **`feature/support-thread-api` is merged** (PR #84, `6b97d6a` on `dev`, 2026-11-21; plan approved by the user on 2026-11-20, planned on Opus, one advisor call
  before the first chunk; a QA agent once - no blocker, no major, six of seven minor fixed and each mutation-checked, the seventh the approved
  daily count -, `/code-review` - five nits, three fixed, two written down - and `/security-review` - nothing): `docs/admin.md`, "The
  conversation", has the routes, the rules and the known limits. The second branch merged too (PR #85), so the policy's new text (2026-11-21),
  which names "הפניות שלי", and the page it names reach `main` together. **Decided by the user on 2026-11-20:** 50 replies a day per account (none for the operator,
  an admin with two-factor whose every reply is in the security log), the client's link is "הפניות שלי", the bell of the sign is one more Tabler icon
  (downloaded in the second branch, C2), and one QA agent on the first branch.
  **`feature/web-design-support-thread` (2) is merged** (PR #85, `2288ab9` on `dev`, 2026-11-21; plan approved by the user on 2026-11-21, planned on Opus, one
  advisor call before the first chunk; no QA agent, it is the pages only; 29 of 33 points are finished, about 88%, an estimate): "הפניות שלי" with its list and reader, the inbox's
  reader with the thread and the box (and a page of its own for a phone, in place of the cards), and the bell and the count in the bar. The browser walk found
  two things the tests could not (the person's bar overflowed at 720 px, an admin's at 1040 px with a long name; both fixed), `/code-review` two real ones
  (the operator's conversation cache outlived its list, and a reload asked for every message again - each ask is a recorded look; both fixed and
  mutation-checked), and the accessibility review, the design critique and `/security-review` nothing to change: `docs/design/support-thread.md`, "What stage 4
  built". **Decided by the user on 2026-11-21:** the link "הפניות שלי" and its sign are in the bar of an account that has not verified its address too (it often
  writes about the verification itself, and the answer stays on the site).
  **Left for the user:** the person's empty state was not walked in a browser (covered by tests), and a real screen reader on the send and error flows.
  **Branch 11, `feature/web-design-emails` (2), is merged** (PR #86, `8a268c0` on `dev`, 2026-11-21; plan approved by the user on 2026-11-21, planned on Opus, one
  advisor call before the first chunk; a QA agent once - the user's yes: it touches twelve modules and the mails that carry the reset and the undo
  links; 31 of 33 points were finished at its merge, about 94%): the nineteen mails of `docs/design/emails.md` are content only and go out in one letter with Or
  (`apps/api/src/platform/mail/letter/`), the time absolute in Israel time and taken from the same `expiresAt` as the token's row, Or's two stills
  embedded by `cid`, and a test of the nineteen against the design's table that also fails for a module that builds a raw mail. The browser walk
  (38 files, 360 and 660 px, light and dark) found two things the tests could not (Or in the middle of the letterhead, square buttons; both fixed),
  the accessibility review one small one (a dot read aloud; fixed), the QA agent no blocker and no major (two minors fixed: the stills are read at
  boot, and the build leaves `src/test` out), `/code-review` two nits (one fixed, one needing no change) and the design critique and
  `/security-review` nothing: `docs/design/emails.md`, "What stage 4 built". No page of the web app changes, and the privacy policy does not either.
  **Left for the user:** the real mail clients are tried in stage 7 (the happy still of the welcome mail became the site's own happy face in
  branch 12), where the provider must also send the stills as inline attachments and ship `apps/api/assets/`.
  **Branch 12, `feature/web-design-closing-decisions` (2), is merged** (PR #87, `5c084e1` on `dev`, 2026-11-22; cut on 2026-11-22 from `8a268c0`; planned on Opus, the plan and the
  wording of the grouped note approved by the user the same day; 33 of 35 points finished at its merge, about 94%): the user decided five things on
  2026-11-22 from screenshots, each on my recommendation, before stage 4 closes. (1) In dark the three step stickers of the visitor's page take a
  softer paper, `#D6DBCF`, from a token of their own (Or's arch stays white). (2) A bot's row stays across the whole 1024 px, as drawn. (3) From two
  bots whose strategy was switched off the control panel says it once, with the names and one link; one bot keeps its own note. (4) The
  verification mail's happy Or becomes the site's own happy face, not the sketch's. (5) Or, sad, stands over the card of every page that did not
  load - the trading pages, the operator's and the control panel included - and the card is centred on the page; the exception to "never near
  money, risk, law or the operator" is that the card replaces the content of the page, so none of it is beside her (`docs/design.md`,
  `docs/design/system-pages.md`, decision 4 changes). The control panel's alert, which hugged the start while its retry floated in the middle,
  is fixed by the same card. The three decisions branch 5 left open are answered, so stage 4 can close after the clean-up. The browser walk (1280 and 390 px, light and dark)
  found one thing the tests could not - the names in the note read left to right there and right to left in the rows of their bots, fixed with
  `dir="rtl"` (a lone "אחד." on a line is fixed with `text-pretty`) -, the design critique nothing to change and the accessibility review one small note left
  as it is: `docs/design/system-pages.md`, "What branch 12 built". No QA agent (the pages and one picture). `SectionLoadError` has no page left and goes
  in the clean-up.
  **Branch 13, `refactor/web-design-cleanup` (2), is merged** (PR #88, `0b6b79c` on `dev`, 2026-11-22; cut on 2026-11-22 from `5c084e1`; planned on Opus, the plan approved by the user the same day,
  one advisor call before the first chunk, no QA agent - the user's yes: most of it is deletion that the type check proves and it touches no money, identity or
  index): the old look is deleted - the 29 files of `components/` that no page reaches any more (found by following the imports from `main.tsx`), the
  Apple-style palette of `globals.css` and the two tests that kept the looks apart -, the scope `data-look="dna"` goes and the DNA's values become the
  theme of the whole app under the names they already have (no rename), `guards` and `RouteFocus` move to `src/routing/`, and the list components that the
  operator's pages and "הפניות שלי" share leave `dna/admin`. **Decided by the user on 2026-11-22:** `src/dna/` stays one folder under its name; the two files
  that draw nothing go to `src/routing/`; no QA agent. Iron rules touched: A1, A3, C1, C2 (C2 becomes _Met_ when the eight drawn icons are deleted).
  **Built (2026-11-22):** 29 files of `components/` and `SectionLoadError` deleted (found by following the imports from `main.tsx`), the old palette of `globals.css` and the
  three tests of the old look (`looks`, `imports`, `contrast`) with their helper; a new `dna/oldLook.test.ts`, checked by planting a name in a class and in a stylesheet; the
  scope attribute gone and the DNA's values the app's own (`docs/design/foundations.md`, ADR-1, "Done in branch 13"); the list components in `dna/lists/` and
  `dna/ui/PlainText.tsx`; `routing/` for the guards and `RouteFocus`. **Measured:** pictures of six pages and the gallery, light and dark, at 1280 and 500 px, taken before
  and after, are identical pixel for pixel (24 of 24; one picture of the first after-set differed because a font had not arrived inside the headless run's 10 virtual
  seconds - six repeats with 30 were identical to the before set), and the browser's computed styles show `color-scheme` following the theme, 15 px on the body and 16 px in a
  field. Web: 2759 tests in 188 files (148 fewer than the 2907 before: the tests of the code deleted, and two added by the code review - the skip link's size and the
  variable of the old look; the 14 of `admin.test.tsx` and the LegalLink test moved unchanged). `/ship`'s literal `pnpm verify` was green on the first try (about 3.1 GB
  free): shared 120, api 2104, web 2759, licences 114. One earlier web run, in the middle of the work, failed with its reason not kept; the rerun was green and the
  `/ship` run did not repeat it. No QA agent, as decided. **Not seen:** the page's scrollbar and
  the area beyond the page, the two visible changes, which headless Chrome does not draw (measured by computed style instead). `/code-review` found two things, fixed and pinned by
  tests (the skip link's 44 px target and the scan for a variable of the old look), and `/security-review` nothing; the design critique and the accessibility review were
  not run, because nothing visible changes and the pictures are identical. 35 of 35 points were finished at its merge, and the user closed the stage the same day.
- **The code restructure, between stages 3 and 4, is done** (the user, 2026-11-03: "סוגרים, ומתחילים בפירוק הקוד"). The audit
  is done (`refactor/restructure-audit`, docs only): `docs/restructure.md` holds what is too big or mixed and why, the rules
  every restructure branch keeps (a move or a split, never a changed line of logic; tests unchanged but for paths), the
  target folders and the four branches in order ("Committed next"). Branch 1 (`refactor/restructure-api-identity`, 2026-11-03: the
  sign-in, account and user code of the api in their new folders, six services cut into errors, types and use cases) is merged
  (PR #69); `docs/restructure.md` says what it did. `chore/test-load-stability` (2026-11-04, PR #70) then changed how the tests of the three
  packages run (one after the other), after a measurement (below, "Open items"). Branch 2 (`refactor/restructure-api-trading`,
  2026-11-04: `connections`, `bots`, `admin-users`, `guides` and `admin-consents` cut into constants, types, helpers and use
  cases, 34 comments added elsewhere; no test file changed) is merged (PR #71); `docs/restructure.md` says what it
  did. Branch 3 (`refactor/restructure-web-foundation`, 2026-11-09: `components/` by kind, the two API clients, the auth context and the field rules split, 55 comments added; no test file changed but in its paths) is merged (PR #72); `docs/restructure.md` says what it did. Branch 4 (`refactor/restructure-web-pages`, 2026-11-09: 19 pages and components over 200 lines, each with its logic in a hook beside it and its extra components in files of their own, 34 comments added; not one test file touched) is merged (PR #73); `docs/restructure.md` says what it did. That was the last branch of the restructure. The restructure was not a
  stage and has no percent.
- **Stage 3 was closed by the user on 2026-11-03**, after the full description of what it holds. It was REPLANNED on
  2026-10-18 (the user's method, next bullet). Done in it: `chore/iron-rules`, `fix/primary-button-contrast` (branch 0), `fix/logout-leaves-nothing` (the user's shared-device
  rule, S9), `fix/contact-privacy-notice` (L1, L5), `fix/session-idle-timeout` (S5), `feature/design-foundations` (the
  approved DNA, docs only) and `feature/design-auth` (the eight sign-in pages, the non-colour tokens, Tabler's icons;
  docs only, `docs/design/auth.md`) and `feature/design-legal` (the four documents in one layout, the acceptance page,
  the accessibility statement and its draft text; docs only, `docs/design/legal.md`) and `feature/design-system-pages` (the 404 page, "two-factor required", "something went wrong", the loading screens and the errors inside a page; docs only, `docs/design/system-pages.md`) and `feature/design-home` (the visitor's page, the signed-in home as a control panel, the signed-in header with its phone menu; docs only, `docs/design/home.md`) and `feature/design-help-contact` (the help page as an index with the stop box, the contact page in the sign-in card, and `role="list"` on every list of `apps/web` with a test that fails for one without it; `docs/design/help-contact.md`) and `feature/design-account` (the account page in tabs with an index inside each tab, the red `danger` button and its confirmation, and the five pages the account area sends to; docs only, `docs/design/account.md`) and `feature/design-trading` (the strategies list and page, starting to trade and switching the account as a timeline of dots, "my bots" with its dialogs, and the operator's tools: a new strategy, the time-frame select with its editable list, the guide editor and the management panel; docs only, `docs/design/trading.md`) and `feature/design-admin` (the list of people as a list with a panel, one person's page, the security log, the consents report and the inbox with its reading panel; docs only, `docs/design/admin.md`) and `feature/design-support-thread` (the conversation with the client: a list and a reader on both sides, the reply box, the sign of a new reply; docs only, `docs/design/support-thread.md`) and `feature/design-data-pages` (the bot's own page in every state, the history of a strategy's signals, the money row of the home, the dialog and the path step that choose manual or automatic trading; docs only, `docs/design/data-pages.md`) and `feature/design-emails` (every email the site sends, nineteen of them, as one letter with Or - HTML and plain text, light and dark, desktop and phone; docs only, `docs/design/emails.md`): 34 of 34 points, 100% (the home branch was raised from 1 to 2 points when the signed-in home became a control panel; the conversation with the client added 2; the pages of data 3; the emails 1). Every page branch of stage 3 is done, and the user closed it (2026-11-03). Before stage 4, the code that exists is restructured (above, and below).
- **How stage 3 works now (the user's method, 2026-10-17 and 18; it replaces the Figma plan of 2026-10-15).** One page at a
  time, each in full before the next. For each page: no questionnaire (a missing fact is an assumption written in two
  lines); five layouts that really differ (in at least three of structure, fonts, colour world, density, the one
  memorable element) - the first page set the language, so from the second page the five vary the layout inside the DNA,
  not five new worlds; the site's own real texts (`apps/web/src/**/content.ts`), never invented numbers, reviews or claims
  (H1, H2); all five in one artifact, a tab each, working on a phone, in both themes; then my pick with three short
  reasons and what to take from the runner-up; then the user decides (my pick, another, or a mix) and the decision is
  applied to the chosen page only; the approved page is recorded under `docs/design/` (the decision, the layout, the states).
  The exploration is live HTML in an artifact, so Figma no longer gates the stage (the View seat's limit does not matter);
  Figma stays optional, for a library, if the user wants one later. **Since the sign-in pages (2026-10-18), by the user's
  choice:** five layouts only for the first page of each kind; the other pages of that kind are drawn in the chosen layout,
  each shown with all its states and approved on its own. The rules those pages set (`docs/design/auth.md`) hold for the
  pages after them, and the character responds to the event everywhere (`docs/design.md`, "The character").
- **The home pages (the user, 2026-10-22):** the visitor's page is "שער" with the three taped step cards; the signed-in home is a control panel built from the data that exists (the layout "רשימה"): the notes, the mini statistics of the person's own bots, the bots as rows; no shortcut buttons (the header has them), no account card; money cards (balance, results, trades) are designed in `feature/design-data-pages` and join the row of statistics when there is real data. **Or is about 1.8 times larger on every page** (the header mark 44 px, the one peeking over a card 288 px; `docs/design.md`). Open for the user: Or's idle sway loops for ever (WCAG 2.2.2), a finite sway is recommended, decided with the pages of stage 4.
- **The help and contact pages (the user, 2026-10-25):** the help page is "אינדקס + תיבת העצירה": the answer to "how do I stop everything at once" stands first in the serious zone's note, then the index of the four groups beside every answer, open (a bar on a phone), and the sign-in card with Or at the end; the contact page is the sign-in card with its character's moods (sad on an error, smiling when sent). Rules these pages set (`docs/design.md`, 7 and 8): every `ul` and `ol` carries `role="list"` (done in code, with a test), and a link inside a sentence has an invisible 44 px target.
- **The account pages (the user, 2026-10-26):** the account page is **tabs** ("פרטים וסיסמה", "אבטחה", "מידע ומחיקה") with **an index inside each tab** (the user's reason: many cards will come to each tab), and no character on it; the red button is **א, filled with a shelf**, on tokens of its own (`danger`, `docs/design.md`); one dialog confirms every act the person cannot undo (read from the user's "מאשר", to be confirmed); the five pages are in the sign-in card, and Or is only on add-password (eyes shut at a password field) and confirm-email (a cheer). Rules: `docs/design.md`, 9 to 11. **Decided afterwards (2026-10-27):** the dialog's shape (the user approved it in use on the bots page) and the password card's heading (left to my judgment: "סיסמה" in both states). **Open for the user:** Or's idle sway (above).
- **The trading pages (the user, 2026-10-26 to 29):** the strategies page is the **list** (rows in one card, an outline button in each row; the orange only on the page of one strategy); starting to trade and switching the account are one path in a **timeline of dots** (switching adds a last step, "אישור ההחלפה"); "my bots" is a clean card per bot, and **turning a bot off and deleting it are one dialog** (the turn-off button an outline, only the deletion red); the rename of a sub-account is removed from the bot card. The operator's tools are clean cards: a new strategy, a management panel on the page of a strategy (three confirmations in the shared dialog), the guide editor (editable only by an operator with two-factor, one guide per exchange) and **the time frame as a select (יום, 4 שעות, שעה, 30 דקות) with an editable list**, one for the whole site. Rules: `docs/design.md`, 10 and 12 to 17. **Postponed by the user:** the identifier's type, the secret and the TradingView alert message - drawn as provisional; the webhook URL and the alert contract are stage 5. **Open for the user:** the strategy's `imageUrl` field (recommended: keep it in the API until the restructure, then remove it; the design draws no field). What stage 4 and the restructure build and remove (the rename route, the time-frame list on the server, the router blocker) is in `docs/design/trading.md`, "What this branch leaves for later".
- **The operator's pages (the user, 2026-10-31 to 11-01):** the list of people is **a list with a panel beside it** (the user chose it among five layouts; my pick was rows with an outline button); one person's page has the account card on the end side and the bots, the consents and the events as cards (the bots first: my proposal, approved); the security log is rows in one card with no panel; the consents report is tiles of counts with a decorative bar; the inbox is a reader (a list and the open message), and "סימון כטופלה" is not asked. Rules: `docs/design.md`, 18 to 21. **The user's idea (2026-11-01):** a conversation with the client in addition to email, with a UI for both sides - designed in `feature/design-support-thread` (next bullet). **For stage 4:** the announcement of a chosen row and the rest of the list in `docs/design/admin.md`, "What this branch leaves for later". **Open for the user:** as before (`imageUrl`, Or's sway, the site's name and logo).
- **The conversation with the client (the user, 2026-11-02):** a thread of messages between a signed-in account and "התמיכה", **a list and a reader on both sides** (the user chose it among five layouts, my pick: the same component as the operator's inbox, a list shows what waits, and no sign of a live chat). Asynchronous, text only, the support's fixed line (no investment advice, never a password, a code or a key), a reply reopens a closed thread, a reply is recorded in the security log before it is sent, a limit of replies a day, no email notice until stage 7, and **no word filter and no report button** (H6 stays "Not yet": one person's text reaches only the operator and the operator's reply only that person). Rules: `docs/design.md`, 22 to 24. **For stage 4:** the data, the API, the announcements and the privacy policy's new section (its version moves) are in `docs/design/support-thread.md`, "What stage 4 builds". **Open for the user:** the number of replies a day, the name of the link in the client's bar.
- **The pages of data (the user, 2026-11-02):** the bot's own page (`/bots/:id`) is **number cards and a list of rows** (the user chose it among five layouts, my pick): four numbers (the USDT balance with the time it was read, the closed result after commission with an open position left out, the trades, the open position) and a row for each trade, a failed order saying why in words by its failure code. **Manual or automatic is decided: both, per bot**, chosen explicitly at step 2 of the start-trading path (nothing preselected); in manual mode a signal is a proposal with a deadline, approved or skipped on the bot's page (the page's one orange button), and changing to automatic asks the password or the code. A strategy's history is **facts only** (no percentage until the lawyer says what may be shown), below the orange button. The home gets a money row of three cards (balance, closed result, trades) only when real data exists, the row link "פרטים" leads to the bot's page, and a waiting proposal is signalled on the "בוטים" link (rule 23). A gain or a loss is in `up` or `down` with a sign, an arrow and a word (the DNA's rule 4; the sketches first drew it with no colour, the review caught it). Rules: `docs/design.md`, 25 to 28. **For stage 4, 5 and 6:** what each builds is in `docs/design/data-pages.md`, "What stages 4 to 6 build". **Open for the user:** the length of a proposal's window (stage 5), the lawyer's view of the two modes and of what the history may show, the source of the price in the history (the alert message, stage 5).
- **The emails (the user, 2026-11-02):** one frame for all nineteen mails the site sends: **the letter** (the user chose it among five frames; my pick was the card) **with Or**, who accompanies the site (the user's decision, "הוא חלק מהזהות של האתר"): a white sheet, a green rule with Or peeking over it, a heading, a button, a fixed footer. **Or is happy in the verification mail, calm in the 13 mails about a request or a change that may not be the owner's, and absent from the five that follow pages without the character** (the data copy, the two deletion mails, the two bot mails). One orange button only in a mail that asks for a step; a remedy, an irreversible step and a decision about money are outline buttons; the time is absolute, in Israel time, never a countdown; nothing loads from outside; every mail has a plain-text twin. Rules: `docs/design.md`, 29 to 33. **For stages 4 and 7:** `docs/design/emails.md`, "The reviews that closed the branch" and "What stages 4 and 7 build" (the frame and its twin under `platform/mail/layout/`, Or's two PNGs embedded by CID, the times with `Intl`; a provider with its tracking off, SPF, DKIM and DMARC, a try in real clients). **Open for the user:** Or in one of the five mails that have none, the site's name and logo, the operator's details, whether to test in real clients with a paid service.
- **The DNA is approved (2026-10-18); the code still uses the old tokens.** `docs/design.md` holds both layers and says which
  is which; `apps/web` changes only in stage 4, a page at a time, and a page is all old or all new. Decided: the non-colour tokens, all on 2026-10-18 in `feature/design-auth` (type A, spacing B, corner radius A, shadow B, motion C). The icon set is Tabler Icons (MIT, C2), chosen the same day. The character is named Or (אור), the user's decision of 2026-10-19.
  **Open for the user:** the site's name and logo (postponed; it may be tied to the character).
- **Iron rules (the user's, 2026-10-15):** `docs/compliance.md` holds them with a status each, and every plan names the
  ones it touches. Row S9 (nothing of the person stays on the device) is Met. Row L5 is Met (the contact form's notice and the privacy text of 2026-10-15). Row S5 (sessions that end when unused: 7 days, 30 at most) is Met. Open rows and where each is scheduled: the accessibility statement page (designed in `feature/design-legal`, with a draft text for
  the lawyer; built in stage 4, and it needs the operator's details); Turnstile instead of reCAPTCHA, HTTPS enforcement and a tried backup restore (stage 7); the icons'
  origin (settled in stage 4, when Tabler's icons replace the drawn ones); real business details, the minimum-age question and the legal items (the operator and
  the lawyer, `docs/legal.md`).
- **Last merges:** `git log origin/dev` has them. `main` is untouched at `afa3d66`.
- **Open items that are not written anywhere else:**
  - "The danger button's timing" meant: when does `Button` get a red `danger` variant for destructive acts - now, or in
    the design stage? Answered by the plan: stage 3's account branch designs it with all the button states (a red fill needs its
    own hover and pressed colours, the same problem as the blue one); stage 4 builds it together with the delete-account
    page, the one destructive act whose submit is a blue `Button` today (its page already asks for a ticked box).
    **Designed and approved in `feature/design-account` (2026-10-26):** filled with a shelf, tokens `danger`, `danger-hover`,
    `danger-press` and `danger-text`, measured in both themes (`docs/design/account.md`).
  - A test that failed once and passed on re-run: `google.routes.test.ts` in a full `pnpm verify`, with an unhandled
    stream error, not diagnosed. On another run three API files failed with MongoMemoryServer's 10-second start
    timeout under load (passed on re-run). The second is related to an item under "Deferred, not scheduled"
    (`useMemoryMongo`'s `afterAll` can hide the real start error), which is about the hiding, not about why the start is
    slow. The two may or may not share a cause. If either comes back, diagnose it before anything else. A third instance (2026-10-19, `feature/design-legal`, a docs-only branch): `AccountDeletedPage.test.tsx` ("ends the session once...") failed in a full `pnpm verify` while the machine was also running a browser pane and the api suite (the web suite took 274 s), and passed alone and on the re-run; not diagnosed. A fourth (2026-11-03, `refactor/restructure-audit`, docs only): `two-factor.service.test.ts`, "verifyCode > leaves every other account alone" (expected 59790290, received 59790289), passed alone. **Diagnosed:** the test reads the clock twice - it signs a code for the step before now and later expects `totpStepAt(Date.now()) - 1`, so a 30-second step boundary between the two (the api suite ran 405 s under load) moves its expectation by one. The code is right, the test is not. **Fixed** (2026-11-03, `bugfix/two-factor-test-clock`, the test file only): the five tests that built their codes, the moment the service checks them at and the step they expect from separate readings of the clock now read it once (`atOneMoment`) and give that moment to `verifyCode` / `checkSetupCode` as `now`; shown by sleeping across a step edge between the two reads - the old test failed with the same off-by-one, the new one passed. The earlier instances above stay undiagnosed. **Measured** (2026-11-04, `chore/test-load-stability`, on the user's machine: 12 logical CPUs, 13.6 GB, the user's other work running): the test step of `pnpm verify` was run 9 times, three ways in turn, one run at a time, none of them slept. The baseline (`pnpm -r test:run`: shared, then api and web at once) was red 1 of 3 (run 1: five api files, `Instance failed to start within 10000ms`, free memory down to 0 GB; walls 539, 488, 507 s). Capping the web at 4 workers (`--maxWorkers=4`, as the api already is) was red 1 of 3 (run 8: 12 api tests and 4 web tests, workers that did not start, timeouts, 2.2 GB free at the lowest; walls 413, 442, 553 s). The three suites one after the other (`--workspace-concurrency=1`) were red 0 of 3 (walls 430, 609, 459 s). Every green run had the same counts: shared 84, api 1783, web 1532. Free memory did not tell the runs apart (the two red runs bottomed at 0 GB and 2.2 GB, the green ones anywhere from 0.02 to 2.4 GB), so "the machine runs out of memory" is not the explanation, and the cause is still undiagnosed. **Adopted** by the rule fixed before the runs (fewer red runs than the baseline, a tie goes to the shorter): the root `test:run` is `pnpm -r --workspace-concurrency=1 --no-bail test:run`. `--no-bail` was added after the code review and was not in the nine runs: a green run is the same, and when the api is red the web suite still runs, so one red `verify` shows every suite's result (the exit code stays 1; checked with a command that fails only in the api). It is a trial, not a proof: three runs per way cannot separate a lower red rate from luck (if both were red a third of the time, three green runs in a row would still come up 30% of the time). From here every red `pnpm verify` is counted against it (which file, which signature); if the red runs do not become rarer, the change goes back (one line in the root `package.json`). **Count so far** (2026-11-10): 65 full `pnpm verify` runs since the change, 59 green and 6 red. The 12 of `feature/web-design-foundations` (its `/ship` run and the run of the test fix are included; CI's own two runs are not part of this count) were all green: three with another project's tests on the machine for part of it (106 of 154, 83 of 122 and 65 of 124 samples), the other nine with the machine to themselves. The 18 of `refactor/restructure-web-pages` (its `/ship` run included, 0 of 68 samples with another project's tests on the machine) were all green: the first with another project's tests on the machine for part of it (63 of 107 samples), the other seventeen with the machine to themselves. The first 9 (2 on `chore/test-load-stability`, 6 on `refactor/restructure-api-trading`, 1 in its `/ship`) were green. The 26 of `refactor/restructure-web-foundation` (its `/ship` run included, green) had 6 reds, none with a failed assertion: timeouts of 15 s, MongoMemoryServer starts over 10 s, and workers that did not start (`Timeout waiting for worker to respond`, exit code -1073741205 of a Windows process that could not start). Two were on the first docs-only commit, so no code that runs was the cause. What was on the machine: for the second of them ANOTHER project's `npm run verify` (Astro, with e2e tests) was running at the same moment; from the 21st run on, a small sampler (a script outside the repo) counted, every 5 s, whether another project's tests were on the machine. Of those 45 runs, 12 had them there for part of the run (2 red, 10 green; the `/ship` run of the foundation branch had them in 85 of 149 samples and was green) and 33 had the machine to themselves (0 red, 33 green). So every red with known company had company, the serial setting did not protect against it, and runs alone were green: the explanation "the machine is busy with other work" fits all of it, but it is a fit and not a proof, and the cause of the old flaky tests is still not shown. The way around it that worked: do not run two projects' test suites at once (the runs here waited for the machine to be free and tried again after a red that had company). The trial of the serial setting goes on, and the next red run is written here. CI runs the same command, so its test step may take longer, and nothing here measured CI.
  - **A test with a race, found by CI (2026-11-14, the PR of `feature/web-design-foundations`).** `App.test.tsx`, "after a deletion, lands on
    the goodbye page...", failed on CI twice in a row (the run and its re-run) with `Received element is not visible (element is not in
the document)`: the test found the heading, and the app was rebuilt below `AuthProvider` (the page ends the session on arriving, iron
    rule S9) before it asserted on it. **Reproduced** here with every core busy (1 failure in 6 runs, the same message) and **fixed** in the
    test only: the heading is looked up again on every try (`waitFor`, 5 s); 50 of 50 runs passed under the same load. The code that runs
    did not change. The same CI run is the **first measurement of the serial test step on CI**: `pnpm verify` took 6 min 28 s (the web
    tests 179 s of it) and 8 min 59 s on the re-run, for 1827 web tests; the CI time asked about below is no longer unmeasured.
  - **Count since the CI race, `feature/web-design-auth` (2026-11-15):** 13 more full `pnpm verify` runs, the `/ship` run included: 78 in all since the change, 68 green and 10 red. Green: the runs of the logic moves, of Or, of the shell, of the form pieces, of the two-factor and forgot-password pages, of the
    new-password pages and of the verification page, all with the machine to itself but one (the form pieces, with another project's tests there for 70 of 108 samples). Red,
    three: one was **my own defect** (the test that keeps the looks apart called a rebuilt page a mix, alone on the machine, found and fixed); two were the run after it,
    with another project's tests on the machine for 121 of 139 and 186 of 201 samples - the first `AccountDeletedPage.test.tsx`, "ends the session once..." (the third instance
    above, now a fourth, still undiagnosed: a failed run of workers that timed out), the second two api files that did not start under load - and the third try of that run was green
    (2 of 112 samples). The `/ship` run was red once too: another project's tests were on the machine for 173 of 192 samples, eight tests of the sign-in pages timed out at 15 s and four more failed after them, all in `pages/auth`; the second try, with the machine to itself (0 of 114 samples), was green (shared 84, api 1783, web 2059). The runner waited up to 340 s for a free machine. A test run that a review's first fix put into an endless render (caught by the QA agent before it
    was committed) was stopped by hand and is not counted.
  - **Left behind by branch 2 for branch 13 (all of it deleted in branch 13, 2026-11-22, but the note on the forgot-password page):** `components/auth/GoogleSignInButton.tsx` (and its `OrDivider`) and `components/form/EmailOption.tsx` have no importer any more, and the old `google`
    tokens are unused; the DNA's copies of `LegalLink`, `EmailInput`, `EmailOption` and the code field sit beside their old twins until the old look is deleted. The forgot-password page's
    "הכתובת שגויה? חזרה לטופס" lets a person submit the same address again inside the minute (the API keeps its cooldown and sends nothing); the page restarts its own count, which is harmless
    but could say how long is left.
  - **Count since the CI race, `feature/web-design-legal` (2026-11-17):** 4 more full `pnpm verify` runs, all of the finished branch (the one before them was stopped by hand to fix a review's findings and is not
    counted): 82 in all since the change, 69 green and 13 red. Green: the last one, with the machine to itself (0 of 189 samples; shared 84, api 1783, web 2151 tests, licences 114 packages). Red, three, each
    with the other project's tests on the machine (8 of 87, 75 of 117 and 97 of 182 samples): the first had four api files that did not start, the second twelve api tests that timed out at 20 s and thirty web
    files whose worker did not answer ("Failed to start forks worker"), the third one web test (`ClaimAddressPage`, "puts a password the server refuses...", 15 s) - the same load failures as the three
    before them: every one a timeout or a worker that did not start, none a failed check of this branch's work. The runner waited 250 to 380 s for a free machine before each.
  - **Count since the CI race, `feature/web-design-system-pages` (2026-11-17):** 3 more full `pnpm verify` runs, all of the branch: 85 in all since the change, 71 green and 14 red. The red one had the
    machine to itself (0 of 166 samples) and was a real failure, not a load one: the home page test still asked for the old busy mark (`role="status"` named "טוען"), which the new loading screen
    does not have; the test was updated. Green: the last two, with the machine to itself (0 of 168 and 0 of 99 samples; shared 84, api 1783, web 2233 tests, licences 114 packages).
  - **Count since the CI race, `feature/web-design-home` (2026-11-17):** 1 more full `pnpm verify` run, of the branch: 86 in all since the change, 72 green and 14 red. Green on the first attempt, with the machine
    almost to itself (2 of 152 samples; shared 84, api 1783, web 2288 tests, licences 114 packages).
  - **Count since the CI race, `feature/web-design-help-contact` (2026-11-18):** 5 more full `pnpm verify` runs, all of the branch (the `/ship` ones
    included): 91 in all since the change, 74 green and 17 red. The first was red with the machine to itself (0 of 135 samples), so
    it was real: three web tests my own narrower runs had not covered (the statement's date, and two routing tests that waited for a
    title the contact page's waiting card replaces); fixed, and the next run was green (0 of 96; shared 85, api 1783, web 2326 tests,
    licences 114 packages). The `/ship` run was red with the sampler's machine to itself (0 of 131) but the symptoms were the machine's:
    two 15 s test timeouts and workers that did not start, with the user's own `pnpm dev` (the API and `tsc` in watch mode) running and
    3.5 of 13.9 GB free; the next attempt was red with the other project's tests present (24 of 129 samples) and the one after it
    green (16 of 141). Lesson kept: a change to a shared constant or a page's first render is verified with the whole web suite, not
    with the folders it was written in.
  - **Count since the CI race, `feature/web-design-account` (2026-11-20):** 4 more full `pnpm verify` runs, all of the finished branch (the `/ship`
    one included): 95 in all since the change, 76 green and 19 red. The first red had six failing tests: five were 15 s timeouts in pages
    of the branch and the router (the machine was busy, the other project's tests on it in 36 of 193 samples; each passed alone) and one was
    real - the strategies page's test still expected the old link of the two-factor notice (fixed). The second run's first attempt had one
    auth-page timeout that passed alone, and the runner tried again, green. The `/ship` run was green at the first attempt with the machine to
    itself (0 of 182 samples; shared 85, api 1783, web 2397 tests, licences 114 packages). The lesson of the last branch held: the whole web
    suite was run as soon as the page's first render changed, and it found the callers outside `pages/account` (a link, a heading).
  - **Count since the CI race, `feature/web-design-trading` (2026-11-20):** 2 more full `pnpm verify` runs of the finished branch (before the `/ship` one):
    97 in all since the change, 77 green and 20 red. The first was red with one real failure: the test that classifies every route of the connections router
    for the legal gate still listed the removed rename route (found only by the whole api suite, which this branch's own loop had not run); the second was
    green (shared 85, api 1781, web 2465 tests, licences 114 packages). The lesson: a branch that removes a route runs the whole api suite when it removes it.
  - **Count since the CI race, `feature/support-thread-api` (2026-11-21):** three full `pnpm verify` runs, the machine without another project's tests
    in each (0 samples). The first was red for three real reasons, all fixed (the new router not in the documents gate's map, two pages' tests on the
    policy's old date). The next two were red on the web only, on timeouts: 86 and then 11 tests of pages this branch does not touch, each 15 to 35 s,
    "Timeout waiting for worker to respond", with 2.5 GB of memory free (a browser and a video call open). The failed files pass alone (4 files, 25
    tests). Shared 120 and api 1862 were green in both. A load that is not another project's tests, which the runner does not see. The `/ship` run, with the browser and the call closed, was green on the first try (0 of 143 samples): shared 120, api
    1862, web 2666 tests, licences 114 packages.
  - **Count since the CI race, `feature/web-design-closing-decisions` (2026-11-22):** one full run of the finished branch, with the steps one at a
    time because only about 2.4 GB of 14 were free (a full `pnpm verify` needs about 3): format, lint and typecheck, shared 120, api 2104 (+3), web
    2907 (+35) and licences 114 packages, all green on the first try. `/ship`'s own run: the first was red on the web only - the machine slept in the middle (the tests "took" up to 6.6 hours and workers did not start), shared 120 and api 2104 were green; not counted. The second, the literal `pnpm verify`, was green on the first try (about 2.5 GB free, 19 minutes): shared 120, api 2104, web 2907, licences 114.
  - **Count since the CI race, `feature/web-design-emails` (2026-11-21):** one full `pnpm verify` run of the finished frame, the machine without
    another project's tests: format, lint, typecheck, shared 120 and api 2100 (+238 on the branch) green; the web step failed with no change in
    `apps/web` - workers that could not start ("Failed to start forks worker") and tests that timed out, in other files on a second run of the web
    alone - and the web alone with two workers (`vitest run --maxWorkers=2`) was green, 2872 of 2872, the count of the branch before. The machine was
    under load (about 3.5 GB of 14 free). It was the machine: `/ship`'s first run failed the same way (93 web tests, 76 of them timeouts, with
    about 2 GB free), and after the user closed other programs the second was green on the first attempt with the full parallelism - shared 120,
    api 2101, web 2872, licences 114 packages (2.7 GB free at its start). A full run needs about 3 GB free on this machine.
  - **Count since the CI race, `feature/web-design-support-thread` (2026-11-21):** one full `pnpm verify` run of the finished branch (before the `/ship` one),
    green on the first try with the machine to itself (0 of 151 samples had another project's tests): shared 120, api 1862, web 2872 tests (+206 on the API's
    branch), licences 114 packages. The `/ship` run: the first was cut by the machine going to sleep (the clock jumped by 12 hours, so tests "took" 11 hours and failed; stopped
    and not counted), the second was green on the first try (0 of 156 samples): the same numbers.
  - **Count since the CI race, `feature/web-design-admin` (2026-11-20):** one full `pnpm verify` run of the finished branch, green on the first try with the
    machine to itself (0 of 142 samples had another project's tests): shared 101, api 1811, web 2665 tests (+75 on 8b), licences ok.
  - **Count since the CI race, `feature/web-design-trading-tools` (2026-11-20):** one full `pnpm verify` run of the finished branch (before the `/ship` one),
    green on the first try with the machine to itself (0 of 131 samples had another project's tests): shared 101, api 1811, web 2590 tests, licences 114 packages.
    The whole web suite was also run three times on the way (the router change, the create page, the editor): the only red was one test that asked for the
    old heading level of the editor. The tally of runs before it is the line above.
  - `apps/web` runs vitest 5 and `apps/api` with `packages/shared` run vitest 2.1.9. No one command-line worker flag fits both (2 refuses a lone `--maxWorkers`, because `minWorkers` defaults to the CPU count minus one; 5 refuses `--minWorkers`), which is why a cap for one package needs its own config. Aligning the versions is a `chore/` of its own, not scheduled.
- **The code restructure before stage 4 (the user, 2026-10-19):** not a deletion - a pass over all the code written so far (`apps/api`, `apps/web`, `packages/shared`) that moves it to the folder and file order an experienced programmer would choose, so a newcomer sees what happens and where each thing lives, with no change in behaviour (the tests stay green throughout). It follows the architecture rule of `CLAUDE.md` ("Code conventions"): small files with one job, UI, logic and API calls apart, a short comment on each function, and the folder structure shown before any code. The read-only audit is done (2026-11-03, `docs/restructure.md`); its four branches are "Committed next", and each one's plan is approved by the user before anything moves. **Decided by the user (2026-11-03):** the removal of the route `PATCH /api/connections/:id/account` and of a strategy's `imageUrl`, which `docs/design/trading.md` had placed in the restructure, moved to stage 4 (a removal changes behaviour); the audit is written on Opus and the moves done on Sonnet.
- **Reminders:**
  - First deploy: run `pnpm db:indexes` and create ALL the indexes, the unique ones the money-safety rules rest on
    included (one sub-account per bot, one order per signal per connection), not only the newest: the TTL index of the
    contact messages is what makes a visitor's message expire after 180 days (without it none does - and the contact form's
    notice and the privacy policy now PROMISE that deletion, so a deploy without it breaks a public statement), the TTL index
    of the refresh sessions (on `signedInAt`, 30 days: without it no sign-in row is ever deleted; the checks still refuse
    the old ones), and the audit log's indexes keep its pages an index walk. Nothing has been deployed yet: `main` is still the first commit.
  - The reminders already in this file (manual versus automatic trading before the stage-5 worker, the "Before launch"
    list for the lawyer, free or paid) still stand; no public page names a price.
- **Dev tooling (2026-10-17, `chore/dev-tooling`):** the user chose three skills from `addyosmani/agent-skills`
  (debugging, TDD, performance; copied and pinned, `.claude/skills/THIRD_PARTY.md`, row C5) and the code graph
  `graphify` (`graphify-out/`, git-ignored): after every chunk that changes code `graphify update .` runs, and `/ship`
  runs it again. Not installed on purpose: OmniRoute (a gateway every prompt and key would pass through), ponytail
  (hooks on every message that push for less testing, against this project's rules), `graphify claude install` and
  `hook install`.
- **Process:** nothing is pushed before both `/code-review` and `/security-review` have run (lifecycle step 3), even
  when a user-level stop hook asks for a push earlier.

## Committed next

In this order (approved 2026-10-15, replanned page by page 2026-10-18; each one is its own session and branch, and nothing starts before the one above it
is merged). Sizes count 1 / 2 / 3 for the stage percent.

The code restructure before stage 4 (the user, 2026-10-19; not a stage point), `refactor/restructure-*` (the user's naming of
2026-11-02, `docs/git.md`). The audit is done (`refactor/restructure-audit`, `docs/restructure.md`); its branches, in this
order, each with the folder structure first, behaviour unchanged and tests green after every chunk (the rules are in
`docs/restructure.md`):

1. `refactor/restructure-api-identity` (3) - **merged (PR #69)**; the comments of `packages/shared`; `modules/auth` into `session/`, `password/`
   and `middleware/`, `modules/account`, `modules/users`; the identity services cut into errors, types and use cases; the
   `auth`-`account` loop cut. A QA agent once.
2. `refactor/restructure-api-trading` (3) - **merged (PR #71)**; `connections` (the 784-line service
   first), `bots`, `guides`, `legal`, `contact`, `audit`, the four `admin-*`, `platform`, `exchanges`, `scripts`. A QA agent once.
3. `refactor/restructure-web-foundation` (2) - **merged (PR #72)**; `components/` by kind, the shared pieces out of the feature folders, the two
   clients and the auth context split, `hooks/` and `lib/`. A QA agent once (the auth context is S9).
4. `refactor/restructure-web-pages` (3) - **merged (PR #73)**; every page over 200 lines: its logic to a hook, its
   extra components to their own files. No QA agent.

Stage 3 was closed by the user on 2026-11-03: every design branch ended with `design-critique` and `accessibility-review` on its
page and the user's approval of it. **Stage 4 was opened by the user on 2026-11-10.** Its branches, in this order (the map is
`docs/design/foundations.md`; each is planned and approved on its own, the page branches keep the method of `docs/design/*`, and
the sizes count 1 / 2 / 3 for the stage percent, 33 in all since 2026-11-20):

1. `feature/web-design-foundations` (3) - **merged (PR #74, 2026-11-15)**: the DNA as a scoped layer (`src/dna/`, `data-look="dna"`), tokens, fonts,
   icons, primitives and a development gallery; no existing page changes.
2. `feature/web-design-auth` (3) - **merged (PR #75, 2026-11-15)**: the sign-in pages with the shell (header, footer) and Or.
3. `feature/web-design-legal` (2) - **merged (PR #76, 2026-11-17)**: the legal pages and the accessibility statement (built with its blanks; the statement needs the operator's details, L11).
4. `feature/web-design-system-pages` (1) - **merged (PR #77, 2026-11-17)**: the system pages (404, two-factor needed, something went wrong, the loading screens and the load errors).
5. `feature/web-design-home` (2) - **merged (PR #78, 2026-11-18)**: the visitor's page and the signed-in control panel of `docs/design/home.md`.
6. `feature/web-design-help-contact` (2) - **merged (PR #79, 2026-11-19)**: help and contact, **with the topic "accessibility" added to the contact form** (the user, 2026-11-15: `CONTACT_TOPICS` in `@app/shared`, the form, the operator's inbox and its words; then the statement stops saying to choose "אחר" - `legal/accessibility.ts` and its fingerprint move together).
7. `feature/web-design-account` (3) - **merged (PR #80, 2026-11-20)**: the account, with the confirming dialog and the red button.
   8a. `feature/web-design-trading` (3) - **merged (PR #81, 2026-11-20)**: the user's trading path (the strategies, the timeline of dots, "my bots") and the operator's panel on the page of a strategy, with the two removals the user decided (`PATCH /api/connections/:id/account`, `imageUrl`).
   8b. `feature/web-design-trading-tools` (3) - **merged (PR #82, 2026-11-20)**: the create page, the time-frame select with its list kept on the server, the guide editor on the DNA with a leave guard (the root of the app becomes a data router, ADR-2).
8. `feature/web-design-admin` (3) - **merged (PR #83, 2026-11-20)**: the operator's five screens of `docs/design/admin.md` (the list of people with a panel, one person's page, the security log, the consents report, the inbox with a reader).
9. The conversation with the client, split in two on 2026-11-20 (2 + 2):
   - `feature/support-thread-api` (2) - **merged (PR #84, 2026-11-21)**: the conversation with the client in the API - the replies in a collection of their own, the person's threads (list, one thread, reply, read), the operator's reply recorded before it is stored, the personal-data map and the privacy policy's new section with its version.
   - `feature/web-design-support-thread` (2) - **merged (PR #85, 2026-11-21)**: "הפניות שלי" (a list and a reader), the inbox's reader with the thread and the box (no longer sticky, rule 22), the sign of a new reply in the bar with a bell (one more Tabler icon), and the announcements of `docs/design/support-thread.md`. The link and the sign are in the bar of an account that has not verified its address too (the user, 2026-11-21).
10. `feature/web-design-emails` (2) - **merged (PR #86, 2026-11-21)**: the frame of the emails - the letter with Or for the nineteen mails, each one content only (`docs/design/emails.md`).
11. `feature/web-design-closing-decisions` (2) - **merged (PR #87, 2026-11-22)**: the five decisions the user made before the stage closes - sad Or
    and a centred card on every page that did not load (the exception in `docs/design.md`), the softer paper of the dark step stickers, one note for
    many bots whose strategy was switched off, and the site's own happy Or in the verification mail.
12. `refactor/web-design-cleanup` (2) - **merged (PR #88, 2026-11-22)**: the clean-up - the old look deleted, the scope attribute gone, the duplicates the restructure left, `routing/` for the two files that draw nothing.

Stage 4 was closed by the user on 2026-11-22 (PR #89). **Stage 5 was opened by the user on 2026-11-22.** Its branches, in this order (the map, the
rules and the decisions are `docs/engine.md`; each is planned and approved on its own; 25 points since 2026-12-02), after `docs/stage-5-map` (docs only, merged as PR #90):

1. `feature/engine-intake` (3) - **merged (PR #91, 2026-11-22)**: the webhook and its contract, a mail to the active operators on a refused alert of a known strategy (at most one an hour per strategy), the shared schema and the final message, the IP allowlist, the per-strategy limit, the local sender.
2. `feature/exchange-orders` (2) - **merged (PR #92, `9768c15` on `dev`, 2026-11-23)**: the adapter trades on the testnet (balances, the symbol's rules, market buy and sell, an order read by our id), the testnet-only exception, and `pnpm testnet:try`. **The walk with a real testnet key ran to the end on 2026-11-28, after the fix of `bugfix/exchange-large-account-id` (its first run stopped at the key check); of the bot walk of 2026-09-20, connecting a bot ran on 2026-11-29 (with a buy and a sell through it), and pause, resume, skip, automatic mode and delete ran on 2026-11-29 as well.**
3. `feature/engine-worker` (3) - **merged (PR #95, `596de58` on `dev`, 2026-11-23)**: the worker process - claim, fan-out, the order kept per bot, the swap lock, execution, the reaper for signals; the bot's `mode` field (only `auto` trades) and `pnpm bot:auto` for the testnet; `pnpm dev` starts the worker.
4. `feature/engine-manual-api` (3) - **merged (PR #96, `e6bcb5d` on `dev`, 2026-11-24)**: the mode, the proposals, approval and skip, the mode change with the password or the code, the personal-data map and the policy's version.
5. `feature/web-manual-mode` (3, measured again in its plan) - **merged (PR #97, `f88ec7e` on `dev`, 2026-11-25)**: the mode step, `/bots/:id` (the bot's page, without numbers) with the proposal card and the mode dialog, the sign on "בוטים"; the mode becomes required.
6. `chore/staging-environment` (points measured in its own plan; counts toward stage 7) - **merged (PR #98, `9ce152c` on `dev`, 2026-11-25)**; the user's decision of 2026-11-24: a public server under the production rules with the testnet allowed (host, HTTPS and HSTS, Atlas, a real mail provider, Google's redirect, TradingView's addresses, the number of proxies, backups). The address of the site is chosen in its plan, before any alert exists.
7. `feature/exchange-mainnet` (about 3 points; counts toward stage 7) - **merged (PR #99, `011dc62` on `dev`, 2026-11-25)**: the real Binance adapter, for the owner's own account only, **with no cap on an order** (decided 2026-11-25: a bot buys with all the USDT of its sub-account and sells all of its coin, whatever the amount): the key's own restrictions and its IP lock, the network kept on every bot, order and proposal (testnet and mainnet uids apart), the owner gate with the password and the code, and the per-user limit and the keyed account tag from the release conditions. Planned on Opus, with the advisor and a QA agent.
   `feature/web-mainnet` (about 2 points when planned, 5 when built; counts toward stage 7) - **built on 2026-12-09, merged on 2026-12-10 (PR #123)**: the pages for it (the choice of money, the key step that says "the key of a dedicated sub-account only" - a main-account key pasted by mistake is the user's own responsibility, decided 2026-11-25 -, the sign "real money", the proof) **and, by the owner's decision of the same day, the real money for every person** behind one switch of the server (`docs/engine.md`, 2026-12-09).
8. `feature/engine-connectivity` (3, measured in its plan) - **merged (PR #100, `8219301` on `dev`, 2026-11-26)**: what happens when an exchange does not answer ("Added by the user on 2026-11-25", below) - the engine and the API only.
   `feature/web-connectivity` (3, measured again in its plan) - **merged (PR #101, `7bedad0` on `dev`, 2026-11-28)**: the pages for it - what waits for the exchange, what waits for its owner, renew and give up - and `GET /api/exchange-status`.
   `feature/engine-account-monitor` (3, measured again in its plan on 2026-12-02): the check of each connected key once a day and its pause reason (`docs/engine.md`, "The account monitor"), with the notice on the site and the mail.
   **Decided by the user on 2026-12-02 (said in a side chat, confirmed here), NOT in `feature/engine-account-monitor`; each needs its own plan on Opus and the user's yes:** (a) an order that was refused because of the key waits for its owner as a held order (send it or give it up), even for an automatic bot, instead of ending `rejected`; (b) an unknown outcome is never resent: the exchange is asked by our client order id first, and when it says "no such order" the sub-account's recent trades are read too (same symbol, same side, after the send time) - a match means do not resend and hand the order to the owner to check. **(b) is `feature/engine-unknown-outcome` (merged, PR #105, `1ffcce5`; (a) is `feature/engine-key-held-order` (merged, PR #106, `3155870`); for (b) the user approved its plan the same day and decided that a match ends the order `unconfirmed` with a mail to its owner, not `held`, because the opposite alert cancels a held order together with the sell that is the way out of the position).** The first needs the held-order state that `engine-connectivity` built; the second adds a trades read to the exchange adapter (the one read of the exchange that does not exist yet).
9. `feature/engine-durable-mail` (3, measured again in its plan on 2026-12-03: 2 for the outbox and 1 for the two mails the engine did not send before) - **merged (PR #104, `a3f8c6d` on `dev`, 2026-12-03); stage 5 closed by the user on 2026-12-04**: the outbox with retries for the engine's mails, with the notices of an exchange that was down.
10. **Stage 6, the pages that need data** (opened by the user on 2026-12-04; about 13 points since 2026-12-06; each branch needs its own plan on Opus and the user's yes):
    `feature/engine-bot-numbers` (3, **merged, PR #108, `18feffe` on `dev`, 2026-12-05**) - the ledger of a bot's confirmed orders, the read routes for the owner, the home totals and the operator, the assets and
    commissions kept on each order, the `admin.bot_numbers` audit action, ADR-12 and the privacy policy's new version;
    `feature/engine-bot-balance` (2, **merged, PR #109, `723898d` on `dev`, 2026-12-06**) - the worker reads the USDT of the sub-account after an order ends and once a day, stored with the time it was read;
    `feature/web-bot-numbers` (3, **merged, PR #110, `f0595b7` on `dev`, 2026-12-06**) - the pages of a bot's numbers, for the owner and for the operator. **It must show a notice beside the results and the open positions whenever
    `trades.unconfirmed` is above zero** (ADR-12, known limit 6: an unconfirmed order is in no number and may have changed them; the words say "may be off", never "failed"), with a
    test, and its page words say "beyond what the bot recorded buying", never "you deposited" (H1);
    `feature/web-strategy-history` (2, **merged, PR #111, `bd5cd53` on `dev`, 2026-12-06**) - a strategy's track record, **with no percent** until the lawyer says what may be shown (the decision of 2026-11-02);
    `feature/web-bot-trades` (3, **merged, PR #112, `3154b07` on `dev`, 2026-12-06**) - the list of a bot's orders: a read route with a cursor and an allowlisted answer, and the section of the bot's page; for the owner only, no percent; orders only (a skipped proposal stays in the last decision).

11. **Stage 7, ready for real money** (opened by the user on 2026-12-06; the sizes are estimates; each branch needs its own plan and the user's yes). Merged toward it before and after it opened, about 13 points:
    `chore/staging-environment` (PR #98), `feature/exchange-mainnet` (PR #99), `feature/engine-unknown-outcome` (PR #105), `feature/engine-key-held-order` (PR #106) and `feature/engine-proposal-no-expiry` (PR #107).
    Then, in this order: `feature/strategy-symbol-check` (2, added on 2026-12-08, merged, PR #114); `feature/ops-monitoring` (3, merged, PR #117); `chore/server-first-run` (2, merged, PR #118); `feature/web-mainnet` (5, merged, PR #123);
    `feature/mail-production` (2, merged, PR #121); `feature/forms-turnstile` (3, merged, PR #122); `feature/admin-look-limits` (2); `feature/scheduled-cleanup` (2); `chore/backup-second-copy` (3 when planned on 2026-12-10: the alert and the tried restore came inside it). Perhaps `chore/final-domain` (1).
    Not in stage 7: Bybit, Interactive Brokers, the operator's direct mail, the limit on new contact threads, suspending a user, an edge in front of the site, billing (stage 8).

**Added by the user on 2026-11-25.** Each needs its own plan on Opus and the user's yes; the order among them, and against 7 to 9, is not decided:

- **A proposal of a manual bot never expires by time** (`feature/engine-proposal-no-expiry`, **merged, PR #107, `0267ed0` on `dev`, 2026-12-04**, ADR-11 of `docs/engine.md`). It waits until the strategy's opposite alert comes, and then both are deleted. This replaced the cap of 24 hours
  (2026-11-22 and 2026-11-23). A newer alert of the same side still replaces the older proposal, and a skip, a pause, a strategy that is switched off, a
  change of the mode or of the account and a rejected key still close it. One exception: when the person skipped a sell and still holds the coin, an unapproved buy that waits does not take the next sell
  with it - the sell is shown.
- **When an exchange does not answer** (in 8 and 9). For an automatic bot, or an action its owner approved: 10 tries in about 8 minutes, then a notice to the user that the action did not happen, then one
  check for each exchange and network, not for each user (every minute for an hour, then every 5 minutes). Once it answers within 24 hours, an automatic bot's action runs by itself and a manual bot's
  owner gets a notice about renewing it; after 24 hours every user it touches gets that notice and nothing runs by itself. Only the users of the exchange that was down are told. An opposite alert in
  the meantime deletes both actions, and an order that was sent with a lost answer is asked about by our id first, as today. This replaces "skipped as stale after 10 minutes" (2026-11-23). **The engine and the API of it are built**
  (`feature/engine-connectivity`, `docs/engine.md`, ADR-7; the pages are `feature/web-connectivity`, the mails `feature/engine-durable-mail`). The user knows that an automatic buy may then run up to a day after its alert, at another price.
- **The statistics of every bot, for every user** (stage 6, opened 2026-12-04): the map is item 10 above, the decisions are "A bot's own numbers", below.
- **`feature/exchange-bybit`** (points in its own plan): the Bybit adapter and its guide. `bybit` is in `exchangeIdSchema` with no adapter. It has a testnet and, apart from it, a demo trading service: the plan
  chooses one and checks that spot market orders work on it.
- **`feature/exchange-interactive-brokers`** (points in its own plan, after a planning talk of its own): shares and dollars instead of coins and USDT, market hours, and a sign-in that does not go by a
  simple API key (the Web API goes through the Client Portal Gateway, and the paper account needs a live IBKR Pro account that is open and funded). Not in `exchangeIdSchema` yet.
- **Recommended, not decided:** Binance to the end first (the testnet, then real money on the owner's own account), then Bybit, then Interactive Brokers; and three checks for every platform, in this order: play
  money, real money on the owner's own account only (a small deposit, from the real server), and only then opening it to users, when the user decides.
- **Confirmed by the user, and already built:** a sell is 100% of the strategy's own coin and of no other, and every order is a market order with no price limit.

The user's direction (2026-10-07): everything that needs a **real** exchange connection - the signal worker, the
connectivity monitor, the bot's own numbers - waits until most of the front end is done. **The user changed this order on 2026-11-24:** a server, and then a real exchange connection for the owner's own account, come as soon as the pages of manual mode are built.

Shipped most recently: `refactor/web-design-cleanup` - the clean-up that ends stage 4: the old look deleted (29 files of `components/`, its palette and the tests that kept the two looks apart), the scope attribute gone so the DNA's values are the app's own under the names they had, `routing/` for the guards and `RouteFocus`, the shared list components in `dna/lists/`, and a test that fails when a colour name or a variable of the old look comes back; pictures of six pages and the gallery before and after identical pixel for pixel, and C2 became _Met_ (PR #88); before it `feature/web-design-closing-decisions` - the five decisions of 2026-11-22: softer paper for the dark step stickers, one note for many bots whose strategy was switched off, sad Or over a centred card on every page that did not load, and the site's own happy Or in the verification mail (PR #87); before it `feature/web-design-emails` - the nineteen mails of the site as one letter with Or: content only, one frame, the time in Israel time from the same `expiresAt` as the token's row, Or's two stills embedded by `cid`, and a test of the nineteen against the design's table (PR #86); before it `feature/web-design-support-thread` - the conversation with the client on the site: "הפניות שלי" (a list and a reader, and a page of its own for one conversation on a phone), the inbox's reader with the thread and the reply box, and the bell with the count of new replies in the bar (35 icons) (PR #85); before it `feature/support-thread-api` - the conversation with the client in the API: the replies in a collection of their own, the person's threads (`/api/contact/me/threads`: list, one thread, reply, read, count), the operator's reply recorded before it is stored (`503 REPLY_NOT_RECORDED` when it cannot be), 50 replies a day per account, the inbox sorted by the last message, the personal-data map and the privacy policy's new section with its version 2026-11-21 (PR #84); before it `feature/web-design-admin` - the operator's five screens in the new look: the list of people with a panel beside it from 900 px, one person's page (the bots before the consents), the security log as rows, the consents report as tiles of counts and the inbox with a reader (PR #83); before it `feature/web-design-trading-tools` - the operator's tools in the new look: the create page with the secret shown once, the time-frame select with its list kept on the server (`GET`/`PUT /api/admin/timeframes`, admin with two-factor), the guide editor with an error summary and a guard against leaving with unsaved changes, and the app on a data router (ADR-2) (PR #82); before it `feature/web-design-trading` - the user's trading path in the new look (the strategies list and the page of one strategy with the operator's management panel, the timeline of dots for starting a bot and for switching its account, "my bots" with the confirming dialog in two uses) and the two removals the user decided, `PATCH /api/connections/:id/account` and a strategy's `imageUrl`, from the API and the site together; 34 icons (PR #81); before it `feature/web-design-account` - the account page in three tabs with an index in each, the confirming dialog on the native `<dialog>`, the QR code, the backup codes and the copy button on the DNA, and the five pages of the account area (PR #80); before it `feature/web-design-help-contact` - the help page as an index with the stop box, the contact page on the card with Or, the topic "accessibility" in the contact form (the statement's text and fingerprint moved with it) and Tabler's robot icon (PR #79); before it `feature/web-design-home` - the visitor's page and the signed-in control panel in the new look (PR #78); before it `feature/web-design-system-pages` - the five system pages (PR #77); before it `feature/web-design-legal` - the legal pages in the new look: the page of a long document (`dna/document/`: the index beside the text, a bar on a phone, the operator's blanks in butter), the terms, the privacy policy and the risk disclosure on it, the accessibility statement at `/accessibility` (a draft with blanks; A6 is _Partial_), the acceptance page on the card without Or, and the link to the statement in both feet; not one word of the three approved texts changed; before it `feature/web-design-auth` - the eight sign-in pages in the new look with the full header, the footer and Or (PR #75); before it `feature/web-design-foundations` - the approved DNA as a layer of its own in `apps/web/src/dna/`: the tokens of both themes, Rubik and Suez One self-hosted, 26 Tabler icons, buttons, fields, feedback and surfaces, and a gallery at `/dev/dna` that exists in development only; no page uses it and no existing page or test changed; before it `refactor/restructure-web-pages` - the pages of the web app in the shape of `docs/restructure.md`: 19 pages and components over 200 lines cut into the markup, a hook with its state and acts, and files for the extra components and for the rules of a form (47 new files), 34 comments added; no behaviour changed and not one test file touched; before it `refactor/restructure-web-foundation` - the foundation of the web app in the shape of `docs/restructure.md`: `components/` by kind (`ui`, `form`, `layout` with the Navbar cut in six, `auth`, `exchange-account`, `guide`), the two API clients and the auth context (iron rule S9) cut into types, contract and implementation behind entries that only re-export, the field rules in `lib/validation/`, 55 comments added; no behaviour changed and no test changed but in its paths; before it `refactor/restructure-api-trading` (PR #71) - the trading and operator code of the api in the shape of `docs/restructure.md`: five services cut into constants, types, helpers and use cases (`connections` 784 lines to 70, `bots`, `admin-users`, `guides`, `admin-consents`), 34 comments added in 19 other files; no behaviour changed and no test file changed; before it `chore/test-load-stability` - the tests of shared, api and web run one after the other (the root `test:run`), after nine measured runs of three ways to run them (the numbers are under "Open items"); no code that runs changed; before it `refactor/restructure-api-identity` - the sign-in, account and user code of the api in the folders of `docs/restructure.md`: `auth/password`, `session` and `middleware`, six services cut into errors, types and use cases (`auth`, `password-reset`, `email-verification`, `google`, `email-change`, `delete-account`), two moved (`add-password`, `two-factor-settings`), 25 comments added; no behaviour changed and no test changed but in its paths; before it `bugfix/two-factor-test-clock` - the one flaky test whose cause was found: five two-factor tests read the clock once instead of twice (the test file only, no change in the code that runs); before it `refactor/restructure-audit` - the audit of the code restructure: what is too big or mixed and why, the
rules of every restructure branch, the target folders and the four branches in order (docs only, `docs/restructure.md`); before it
`docs/git-standards` - the user's Git standards: branch names, when a commit is allowed, the dangerous operations, "never delete a
branch" (docs only, `docs/git.md`); before it `feature/design-emails` - every email the site sends as one letter with Or: the nineteen mails in HTML and plain text, the rules for Or, the buttons, the time and the footer (docs only, `docs/design/emails.md`); before it `feature/design-data-pages` - the bot's own page, the history of a strategy's signals, the money row of the home and the choice of manual or automatic trading (docs only, `docs/design/data-pages.md`); before it `feature/design-support-thread` - the conversation with the client: a list and a reader on both sides, the client's page "הפניות שלי" and the operator's inbox with the thread and the reply box, the sign of a new reply in the bar (docs only, `docs/design/support-thread.md`); before it `feature/design-admin` - the operator's five screens: the list of people as a list with a panel, one person's page (the bots before the consents), the security log as rows, the consents report as tiles of counts, and the inbox as a reader (docs only, `docs/design/admin.md`); before it `feature/design-trading` - the trading pages and the operator's tools (docs only, `docs/design/trading.md`); before it `feature/design-account` - the account page in tabs with an index inside each tab, the red `danger` button and its confirmation, and the five pages the account area sends to (docs only, `docs/design/account.md`); before it `feature/design-help-contact` - the help page as an index with the stop box and the contact page in the sign-in card, and `role="list"` on every list of the web app with a test (`docs/design/help-contact.md`); before it `feature/design-home` - the visitor's page ("gate" with taped step cards), the signed-in home as a control panel from the data that exists (the mini statistics of the bots, no shortcut buttons) and the signed-in header with its phone menu; Or about 1.8 times larger everywhere (docs only, `docs/design/home.md`); before it `feature/design-system-pages` - the system pages in the sign-in card (the 404 page with two quiet links, "two-factor required" without the character, "something went wrong", the loading screens and the errors inside a page; docs only, `docs/design/system-pages.md`); before it `feature/design-legal` - the four legal documents in one index layout, the acceptance page and the accessibility statement with its draft text, the character named Or (docs only, `docs/design/legal.md`); before it `feature/design-auth` - the eight sign-in pages designed and approved one by one, the non-colour
tokens, Tabler's icons and the character that responds to the event (docs only, `docs/design/auth.md`); before it
`feature/design-foundations` - the design stage's DNA, docs only (the approved look in `docs/design.md`, the character's drawing in `docs/design/mascot.svg`), before it `feature/home-page` - the public home page (`/`): for a visitor a notice that the service is being
built, one sentence on what it does, register and sign in, the risk disclosure's own summary directly under them, three
steps, four facts (the money stays at the exchange, how to stop without the site, no advice, no promise) and where to ask;
for a signed-in person the greeting, or a prompt to accept new documents with only the bots open. The words are data
(`src/home/content.ts`) pinned by a test shared with the help page (no promise, no digit, no price or "free": undecided);
the visual design is stages 3-4 (`docs/web.md`, `docs/legal.md`), before it `feature/help-contact` - the help page (`/help`, questions and answers as data, true to the product as
built, a draft notice, no result promised) and writing to the operator (`/contact`, open to a visitor and to any signed-in
account, a text shaped like a key refused, five a day per account, a visitor held by the limit per IP), read in the operator's inbox (`/admin/messages`: who
wrote, whether that address is proven, mark handled; every look and every press recorded before it happens); the messages
are in the personal-data map (an account's in its copy and erased with it, a visitor's expire and go with an account that had
the address) (`docs/admin.md`, "The inbox") -, before it `feature/admin-consents` - the consents report for the operator (`/admin/consents`): counts only, of
who accepted the terms and the privacy policy in force, an older version or never, the bots by the risk disclosure on
record, and a check that no account is open without a consent row; the people list filters by "closed until they
accept" with the filter in the address (`docs/admin.md`, "The consents report") -, before it `feature/admin-audit-log` - the whole security log for the operator (`/admin/audit`): newest first,
50 a page, filtered by action, outcome, the account an entry was made under or was about (who looked at a person),
and a range of days, with the filters in the address; nothing free-form in the answer, every look recorded before it
is answered, one typed list of actions in `@app/shared`, and the log's indexes all end in `_id` (`docs/admin.md`,
"The security log") -, before it `feature/admin-users` - the operator's window on the people who have an account: a searchable
list and one person's page (the account, the consents, the bots without a key, the latest security events), read
only, admin with two-factor only, every look recorded and nothing secret in either answer
(`docs/admin.md`) -, before it `feature/session-devices` - the account page lists the devices signed in to the account (this
one marked; a browser, a system, an address and "last active" each) and ends any other one; the instant "sign out
all others" stays beside it, since an ended device keeps its access token for up to 15 minutes; the text buttons
are 44px (`docs/account.md`, "Devices") -, before it `feature/unverified-address` - an address held by an account that never verified it is no
longer taken for good: whoever proves the inbox (registering gets an emailed single-use link and no account, a reset
request gets the same link, Google signs in at once) erases the unverified holder the way a deletion does and opens
a verified account, choosing the name and password at that moment; "did you mean gmail.com?" under the address
field (`docs/email-verification.md`, "An address held by an account that never verified it") -, before it
`feature/delete-account` - an account deletes itself (an emailed single-use link, a confirm
page with a box saying it is final): the bots and their exchange keys go first, then everything the map of personal
data says to erase, then the account; the consents and the security log stay, with a fingerprint of the address to
connect a later claim to them; closed to an admin and while an address change can still be undone
(`docs/personal-data.md`, "Deleting an account") -, before it `feature/export-my-data` - an account downloads a copy of the personal data held about it
(an emailed single-use link, the file made only when its button is pressed, no secret in it), built from a
classified map of every collection and field of the database that account deletion reads
(`docs/personal-data.md`) -, before it `feature/legal-consent` - the terms of use, the privacy policy and the risk disclosure,
versioned; the acceptance is recorded as evidence at registration, on the accept screen (a Google account, or
a text that moved) and for every bot that starts, and the API closes the product to an account without it
(`docs/legal.md`) -, before it `feature/fix-signup-email` - an account that has not verified its address can correct a
mistyped one from `/verify-email` ("הכתובת שגויה?": the right address + the current password; the address moves,
a fresh link goes there, the old links die, the session stays; `docs/email-verification.md`, "Wrong address"),
and verifying a link now matches the address it was sent to in its own write -, before it
`feature/email-change-undo` - the mail to the old address carries a "this was not me"
link (7 days, single use, no session needed) that puts the address back, sets a new password, ends every
session and removes a Google sign-in added after the change (`docs/account.md`, "If the change was not yours")
-, before it `feature/change-email` - the account's address changes through a single-use link sent to
the NEW address, after the password (and the code, with two-factor on); the account keeps its old address
until the link is opened, then every session ends and the old address is told (`docs/account.md`, "Changing
the email") -, before it `feature/two-factor-backup-codes` - ten one-time backup codes for every account with
two-factor, which is now open to everyone (still mandatory for admins) (`docs/two-factor.md`) -, before it
`feature/google-account-password` - an account that signs in with Google only can
add a password, after showing Google again (a brand-new Google registration is offered one right away, and
may skip it); this is also what lets a Google-only admin turn two-factor on (`docs/account.md`, "Google-only
accounts") -, before it `feature/admin-2fa` - two-factor authentication (TOTP) for admins, mandatory for
them: a code after the password (and after Google), and for a password change, a reset, and turning it off;
admin routes closed to an admin without it; `pnpm admin:reset-2fa` for a lost phone (`docs/two-factor.md`) -,
before it `fix/login-lock-claim-first` - the login lock claims the attempt before the
password is checked, so guesses sent at the same moment cannot all be checked (`docs/account.md`,
"Lock") -, before it `feature/account-page` - rename, change password, sign out the other devices
(`docs/account.md`); Google sign-in is the main action of the login and registration pages -, before
it `feature/password-reset` - the reset link, and every session of the account ending with it
(`docs/password-reset.md`) -, before it `feature/web-polish` - keyboard and screen-reader behaviour of the web
app (`docs/web.md`) -, `feature/switch-trading-account` - move a bot to another sub-account or
exchange, from its card (`docs/bots-connections.md`) -, `feature/replace-exchange-key` - a
new key for the same sub-account - and before that `feature/bot-owns-account` - the sub-account
lives inside the bot, there is no accounts page (`docs/bots-connections.md`, "Decision") -,
`feature/binance-adapter` (`docs/binance-adapter.md`) and `feature/subaccount-connection-flow`
(`docs/connection-guide.md`). Binance is the first exchange; the user's direction is that more
exchanges follow one by one, so nothing in the flow may assume a single exchange.

## Release conditions for real money (not for the testnet)

- **The webhook's address check needs the real number of proxies (stage 7, deploy; the intake's QA agent, 2026-11-22).** `app.ts` sets `trust proxy` to 1, and the allowlist (`TRADINGVIEW_WEBHOOK_IPS`) and the refusal limit both read `req.ip`: with the API reachable directly, a caller can send `X-Forwarded-For` and be taken for one of TradingView's addresses. The number must equal the proxies in front of the API and the API must not be reachable around them; a boot check that reads the number from the environment in production is a stage-7 task. _Built 2026-11-25 (`docs/deploy.md`):_ production reads the number from `TRUST_PROXY_HOPS` and refuses to start without it; Caddy is the one proxy and trusts no forwarded header it is sent; and the server and the worker refuse to start when an index is missing. What stays the deploy's: that `NODE_ENV=production` is set, and that the API is not reachable around Caddy (only Caddy publishes a port; a test pins it).
- **Recent re-authentication for the sensitive actions (moved here from stage 1, 2026-10-14, the user's decision;
  `docs/two-factor.md`, "Not covered yet").** The sensitive actions that exist today already ask for the password
  or a code. The ones that matter most do not exist yet - replacing an exchange key, switching the trading account,
  changing a bot from manual to automatic - so it is designed against them, in stages 5-6, and built before real
  money. Medium. **Built 2026-11-25 (`feature/exchange-mainnet`) for what puts a real key on a bot:** starting it, replacing its key and moving it ask the password and a two-factor code (the change to automatic did already).
- ~~A request from an origin that is not in `CORS_ORIGINS` was answered with a `500`~~ **Fixed 2026-11-25** (found by running the site): it is a `403` with the code `ORIGIN_NOT_ALLOWED`, from the same place (`platform/security/cors.ts`), and the request stops before any route.
- **Amazon SES leaves its sandbox before anyone but the owner registers** (the request is to AWS; `docs/deploy.md`, 5), and the privacy policy's blanks for the hosting provider, the mail
  provider and the region are filled with a new policy version when the accounts exist (`docs/compliance.md`, L1).
- **The reverse proxy / load balancer in front of the API must not log query strings** (stage 7, deploy): the people
  search is a `GET` and its query holds an address (`docs/admin.md`, "Looking is recorded"). The API's own request log
  already writes the path only.
- **The contact form (`docs/admin.md`, "The inbox"):** with a real mail provider, a mail to the operator for each new
  message (today the operator only learns of one by looking), a captcha on the public form, and a confirm-by-mail step so
  that an address a visitor typed is proven before it is answered.
- **The operator's window (`docs/admin.md`):** a limit of its own and an alert on the volume of `admin.users_list` /
  `admin.user_view` / `admin.audit_list` / `admin.messages_list`, so an admin account that is taken over cannot page through every person or
  the whole log unnoticed.

- **Binance mainnet:** call `GET /sapi/v1/account/apiRestrictions` and refuse a key that can
  withdraw or transfer, and require `enableSpotAndMarginTrading` for "can trade" (the account flags
  the testnet adapter reads describe the account, not the key); decide how users allowlist our
  server IP; and keep testnet and mainnet uids apart (`Connection.account.exchangeUid` is not scoped
  to a network, which is fine only while the two never share a database). See
  `docs/binance-adapter.md`. **Built in `feature/exchange-mainnet` (2026-11-25):** the key must be locked to an IP
  (`ipRestrict`), every permission but spot trading and reading is refused, and the network is part of the unique index of the sub-account. Not yet run against a real key.

- **Retention after an account is deleted (`feature/delete-account`, 2026-10-10):** deleting an account keeps its
  `consents` and security log, and the fingerprint of its address, with **no end date** (the privacy policy says
  `[תקופה - למילוי]`). Once the lawyer sets the period, build the removal of those rows when it ends, and decide with
  the lawyer whether `orders` (erased with the account today, nothing writes them yet) must be kept instead
  (`docs/personal-data.md`, `docs/legal.md`, "Before launch").
- **The deletion that is cut off** is finished by hand (`pnpm admin:finish-deletions`); before real users, run it on a
  schedule or at boot, or alert on a `closing` account that is older than a few minutes.
- **Account tag, keyed (QA, 2026-10-07):** `account.token` (`accountTokenOf`,
  `connections/connection.helpers.ts`) is a plain truncated SHA-256 of the bot's id, the exchange and the
  exchange's own id, and an exchange id is short enough to be guessed back out of it. It goes only
  to the bot's owner, so nothing leaks today; before real money, key it (HMAC-SHA256 with a secret
  derived from `ENCRYPTION_KEY` under its own label) so a tag pasted into a ticket or a log cannot
  be reversed. **Built 2026-11-25 (`feature/exchange-mainnet`, `connection.tag.ts`):** every tag changed once at that deploy.
- **Rate limit on starting a bot (QA, 2026-10-06):** `POST /api/connections` - and, since
  `feature/replace-exchange-key`, `PUT /api/connections/:id/account/key`, and since
  `feature/switch-trading-account` `POST /api/connections/:id/account/check` and
  `PUT /api/connections/:id/account` (the latter asks the exchange twice per move) - makes a signed
  request to the exchange per call, and the only limit is the global per-IP one. Add a per-user
  limit before mainnet, so a verified account cannot burn the server's exchange request weight (a
  Binance 418/429 is treated as "unreachable", which would also hit order placement). **Built 2026-11-25 (`feature/exchange-mainnet`):** 20 in 15 minutes for each person, shared by the four routes (`userRateLimit`).
- **Master account vs sub-account (found 2026-10-06):** nothing checks that a key belongs to a
  _sub-account_. The adapter reads the uid, `canTrade`, `canWithdraw` and the SPOT permission only
  (`binance-adapter.ts`), and `subAccountRef` is a label the user typed - so a user can connect their
  main account, and the bot will trade 100% of everything in it. Find out whether Binance exposes
  this on a key (not known); if it does not, the guide must say it in so many words.
  **Decided by the user on 2026-11-25:** the server does not check it and keeps no allowlist of sub-account ids; making the key of a
  dedicated sub-account, as the guide says, is the user's responsibility, and a main-account key pasted by mistake is their mistake. The
  guide and the key step say so in so many words, in `feature/web-mainnet`.

## After that

- **Replacing an exchange key - BUILT in `feature/replace-exchange-key`** (rules in
  `docs/bots-connections.md`). One thing it deliberately leaves to the worker (the user agreed to
  defer it, 2026-10-07): nothing sets a bot to `disabled` yet, so replacing a key on one is allowed
  but does not bring it back. When the worker starts disabling bots for a bad key, decide how a
  disabled bot returns after a verified replacement. Recommended: back to `paused`, never straight
  to `active` - the same rule as a strategy that comes back - with the owner turning it on.
- **Switching a bot's trading account - BUILT in `feature/switch-trading-account`** (rules in
  `docs/bots-connections.md`; decided with the user 2026-10-06, details confirmed 2026-10-07). A user
  who bought a strategy for a period, and ran it on Binance, can move the **same bot** to another
  sub-account, or another exchange, without losing the strategy or its history (orders point at the
  bot, `connectionId`). The flow: "החלפת חשבון מסחר" on the bot's card, then the same step-by-step
  guide and key form as starting a bot. **Nothing is saved until the user confirms**: the key is
  checked with the exchange without storing it (it lives only in the page's memory), the confirm
  screen says what the move does not do, the server verifies the key again, and one atomic update
  re-points the bot while the old account - keys included - is gone. Allowed at any time, also when
  the strategy was switched off. What is left for the worker:
  - **The lock.** The move already refuses while `Connection.signalLockUntil` is in the future
    (`SIGNAL_IN_PROGRESS`, shown to the user as a calm "the bot is in the middle of an action, press
    again" notice). Nothing writes it yet: the worker must set it, with a short expiry, while it
    executes a signal (written with the database's own clock or a safety margin: the move compares
    it with the API server's), and must refuse to place an order if the bot's account changed since it
    read it. Without both, the old account could still receive an order after the user confirmed.
  - **What ran in the old account.** The user's wish was to be told what the signal in flight did, so
    they know whether to move a coin or dollars. Today the notice is generic (the worker does not
    exist); the detail comes with it.
  - **Long-only makes funding simple, and it is the user's job**: the account holds either the coin
    (the bot is in a position) or USDT/USD (it is not), so they move the coin or the dollars. If the
    bot holds a coin and the new account holds dollars, the next sell does nothing (there is nothing
    to sell) and the next buy spends 100% of the dollars on the right coin. The confirm screen says
    so.
  - Another exchange needs its own adapter and guide (Coinbase is not even in `exchangeIdSchema`);
    until `SUPPORTED_EXCHANGES` grows, the only move on offer is to another Binance sub-account.
  - Orders must keep the account's label and exchange as they were, so history still reads right
    after the account is gone (worker feature).
- **Connectivity monitor (release condition before real trading)** - the site can only
  act on a bot while it can reach the user's sub-account. Nothing re-checks an
  account after it is added: `Connection.account.isUsable` is set once and never
  flipped. Needs (with the Binance adapter / the worker): a periodic
  `verifyApiKey` per connected account; on failure mark the account unusable,
  **pause its bot with its own reason** (like `strategy_deactivated`, so it does
  not silently resume when the link returns), and **email the user** (and show it
  on "בוטים" - the page already shows "אין קישוריות" for an unusable account).
  Until this exists the user only learns of a broken link if the flag is set
  some other way. Decided with the user 2026-09-30: "if the user changed
  something in the sub-account and there is no connectivity, the user must
  know, because the site cannot act".
- **Signal worker - what is already decided (2026-09-30, `feature/strategies-pages`)** -
  switching a strategy off **stops the users' bots automatically** and emails
  them; switching it back on **never restarts anyone** - only the owner can turn
  their bot on, and is emailed that the strategy is back; the API refuses to turn
  a bot on while its strategy is off or its account unusable. The site does **not**
  close or manage open positions when a bot stops (strategy off, the user's own
  off, or delete): the user is warned (site and email) that from then on the
  sub-account, including any open position, is theirs to manage. The worker must
  honor this: a bot only trades while its strategy is `active`, the connection is
  `active`, and the account is usable. The deactivation / reactivation emails are
  fire-and-forget; give them a durable queue with the worker.

- **Signal worker - what the bot/sub-account design adds (2026-10-06)** - a sell signal for a coin
  the account does not hold is a no-op (not an error, not a buy); a buy with no quote balance is a
  recorded failure the user is told about, and the bot stays on; the swap lock above; orders keep a
  snapshot of the account's label and exchange. Order idempotency is keyed on the connection, and a
  deleted-and-restarted bot is a new connection: fan a signal out only to bots created before it, and
  load a bot's keys through one explicit function (a query that selects `account` as a whole
  would pull them in).
- **A bot's own numbers (after the worker)** - the user sees, per bot and with the permission the
  site has: what the sub-account holds (coins / USDT), what that is worth in dollars or shekels,
  how many trades (buys and sells) the bot made **while it was on**, and the profit in percent **since
  the bot started** (not the strategy's own track record - that is another page). Profit is
  computed from the bot's trades, not from the balance: the user deposits and withdraws, and a
  balance that doubled because of a deposit is not a 100% gain. Needs the adapter to read balances
  and a source for the rates.
  **Decided by the user on 2026-11-25:** the numbers are per bot and per user, because the results of two users, and of a user and the
  strategy, can differ (a manual bot may buy at a very different price). A bot's numbers are computed only from orders that were sent
  AND confirmed by the exchange, never from the alert's price; the profit or loss is known at the confirmed sell, after commissions, and
  an order that was refused, failed, skipped or is not confirmed counts for nothing. A sell of 100% sells coin the person deposited too, and only what the bot
  itself bought counts as a result. Beside them stands the strategy's own percent, computed by the site from the prices of its alerts.
  The user and the operator see them: every look of the operator is recorded, and the privacy policy's version moves. **Waits for the
  lawyer:** the strategy's percent, since on 2026-11-02 the user decided that no profit percentage of a strategy is shown until the lawyer
  says what may be (`docs/design/data-pages.md`). The site never says that an automatic bot earns more than a manual one (H1).
  **Planned and approved by the user on 2026-12-04 (stage 6, `feature/engine-bot-numbers`):** the rules of the ledger and the map of four branches are "Where we stopped"; the
  design and the reasons are ADR-12 of `docs/engine.md`, written while the branch is built. The user's "yes" to a 100% sell that may include coin the person deposited
  stands, and the plan repeats it in one line: only what the bot itself bought counts as a result, and the rest is shown apart.

- **Binance adapter (testnet) - BUILT in `feature/binance-adapter`; the real-browser walk
  below is only PARTLY done and the rest is deferred by the user.** (2026-10-05: walked against
  the real testnet in an isolated in-memory sandbox - a made-up key is refused, a real key
  reaches Binance and the signature is accepted, the uid and SPOT permission are read - but the
  real testnet reports `canWithdraw: true` for every account, so the withdrawal rule refuses every
  testnet key and the connect-an-account -> start-a-bot path could not be walked to the end. The
  user chose to keep developing and to settle this "when we are about to connect to exchanges for
  real"; the options are in `docs/binance-adapter.md`, "Known limits". This stays a release
  condition: do not call exchange connections done, and do not trade, before it is decided and
  walked.) Implements `ExchangeAdapter` from
  `apps/api/src/exchanges/adapter.ts`. Release condition, not optional: the
  bots-connections-ui golden path (start a bot →
  pause/resume → delete) could not be exercised end-to-end while this
  adapter didn't exist (every real key was refused with 503) - the user
  accepted shipping the UI on tests alone only on the condition that it gets
  walked in a real browser against testnet once this adapter lands
  (2026-09-20, "אסור לשכוח להעביר את זה לבדיקות אמיתיות" - see project
  memory). Do this before calling the Binance feature done. (2026-09-30: the
  flow was walked once in a real browser against a fake adapter in an isolated
  sandbox - mobile nav, contrast, targets and focus fixed in that PR - but that
  does not replace the testnet walk: a real exchange's latency and errors are
  what is still unseen.)
- **Web a11y/UX polish - BUILT in `feature/web-polish`** (`docs/web.md`, "Keyboard and screen
  readers" and "Forms"): the skip link, focus on the heading after a route change, one announcer for
  silent changes, `motion-reduce` for the spinner, a textarea for the full description, stale
  form-level messages cleared, focus kept on a pressed control (`aria-disabled` in the shared `Button`,
  `readOnly` fields), focus handed back by a closing confirmation, the confirmations' warning read with
  their buttons, and the note after a bot starts. Two items from the old list are gone: bot detail has
  no account select any more (the sub-account lives in the bot), and `contrast.test.ts` keeps its
  triple-slash `node` reference - a `?raw` import of the CSS comes back empty under the suite's
  `css: false`, so the file is read from disk; moving that one test to its own tsconfig would be the
  clean way out of the global Node types.
- **Web a11y, from `feature/replace-exchange-key`:** SETTLED. The text buttons in a card (`TextButton`) are 44px
  since `feature/session-devices`, and the field border (1.5:1) got a `line-strong` token, 3:1 on both surfaces, in
  `feature/web-polish` (`docs/design.md`).
- Signal worker - durable queue, per-signal fan-out, order execution.
- Account page extras (`docs/account.md`, "Not covered yet"): naming a device, or showing where its address is.
  (A copy of one's data is BUILT in `feature/export-my-data`, `docs/personal-data.md`; deleting the account in
  `feature/delete-account`; listing the devices one by one in `feature/session-devices`.) Changing the password while signed in is BUILT in `feature/account-page`; adding one to a
  Google-only account in `feature/google-account-password`; changing the email in `feature/change-email`.
- **Email change, what is left** (`feature/change-email` and `feature/email-change-undo`, 2026-10-09):
  - **Retracting the undo link, or asking for none - decided against (2026-10-09).** It was the answer
    to an owner who moves the address _because_ the old mailbox is not safe, but the request cannot tell
    that owner from a thief who holds the session and the password (and the code): both would tick the
    box, and the thief first. Two-factor is the protection - the link asks for the code - and the change
    form says to turn it on first (`docs/account.md`, "If the change was not yours").
  - **A typo at registration - BUILT in `feature/fix-signup-email`** (`docs/email-verification.md`,
    "Wrong address"). The address moves at once, still unverified, instead of waiting for a link to the new
    one: the page would otherwise keep showing - and resending to - the wrong address. Open, from that
    feature (2026-10-10): **unverified accounts are never cleaned up** - since `feature/unverified-address` the
    typo no longer blocks the real owner (they claim the address), and the suggestion while typing is built
    ("gmial.com - did you mean gmail.com?", `components/form/EmailInput.tsx`). What is still open: a retention rule for
    accounts nobody claims (delete after N days) needs a scheduled job - stage 7, with the scheduled
    `admin:finish-deletions` -, and a **verified** account that changes its address to one an unverified account
    holds still gets `EMAIL_TAKEN`. And a small one from the security review of that feature: the claim page does not
    show which address the account will be opened on (the link holds none), so a link forwarded to someone by
    a stranger who controls its inbox looks the same as the person's own - the reset page has the same property;
    showing it needs a call that turns the token into its address (no endpoint yet), best done with the stage-3
    design of these pages. **Deferred by the user (2026-10-18)**: it was drawn on the new-password page and the user
    said not now (`docs/design/auth.md`, page 4), so neither page shows the address yet; the item stays open here.

## Deferred, not scheduled

- **`feature/admin-suspend-user` (medium)** - suspend and restore a person. Left out of stage 2 by the user's decision
  (2026-10-15). It touches their bots, so the rule for them (paused with their own reason, like a strategy that was
  switched off, and never restarted by the site) is decided with the user before it is planned.
- **A weak spot in the tests (seen 2026-10-14 on a clean `dev`, passed on a re-run):** `useMemoryMongo`'s `afterAll`
  calls `server.stop()` even when the memory server never started, so the real error ("could not start") is hidden
  behind a `TypeError` and every test of the file is skipped. Small; fix with a `chore/`. (The other half - the focus
  assertions of `SwitchAccountPage.test.tsx`, which expected the focus at once and failed under CPU load - was fixed
  in `feature/admin-users`, where it blocked `pnpm verify`: they wait for it now.)
- **Several bots on one strategy.** Today a user runs a strategy once (unique `{ userId, botId }`);
  more exposure means more money in the one sub-account. Allowing N would mean changing that index,
  giving each bot a name to tell them apart, and a limit - which belongs with purchases, below. The
  one-sub-account-one-bot index already stops two bots sharing a balance.
- **Purchases.** What a user bought (a strategy, for a period) belongs to the **user and the
  strategy, with an expiry** - never to a sub-account or a bot, so switching the sub-account or
  deleting the bot never loses it. Billing is still hooks only.

- BullMQ + Redis migration for the signal queue, once real scale needs it.
- Billing (hooks only for now - plans/limits/entitlements, no implementation).
- Futures/leverage (spot, long-only for now).
- Production DB backups + Atlas IP allowlist for the dev machine.

## Before launch (not code - the operator's, with a lawyer)

Nothing below blocks merging a feature; all of it blocks the first real user. The detail is in `docs/legal.md`,
"Before launch".

- **Git settings in GitHub (the user's, 2026-11-02, `docs/git.md` sections 7 and 10; not verified - the assistant cannot see them):** branch protection on `main` and on `dev` (no direct push, a pull request and the CI checks required, no deletion or rewriting of the protected branches), secret scanning on, permissions by role.
- A lawyer reviews the three Hebrew drafts (`apps/web/src/legal/`) and the placeholders are filled: the
  operator's name, address and privacy contact, the hosting region, the retention periods, the limit of
  liability, the court. Then the draft notice goes and the versions move.
- **Licensing**: is a service that copies trading signals into other people's accounts regulated (Securities
  Authority, Capital Market Authority, MiCA for EU users)? The texts say "no advice" and "no custody"; they do
  not answer it.
- Registration of the database under the Israeli privacy law (after amendment 13).
- The operator is an individual today: whether to set up a company before real users.
- Retention of `consents` and the audit log after an account closes (account deletion and data export exist since
  stage 1).
- The operator's window (`docs/admin.md`): who may see a person's data and what the privacy policy says about it; how
  long the record of an admin's views is kept; whether a person must be told who looked at their account.
- Whether a bot that already runs is paused until its owner accepts a new risk text.
- Messages to the operator (`docs/admin.md`, "The inbox"): how long they are kept, what the privacy policy must say about
  them (it does not mention them yet), and whether the operator may reply to an address nobody verified.
- The site's character (`docs/design.md`): who holds the rights in artwork made with an AI tool, whether it can become a
  registered mark if it is the logo, and whether a trading service may show a character at all. Its name, and the site's name
  and logo, are the user's decisions.
