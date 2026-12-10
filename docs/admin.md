# The operator's window: people, the security log, the consents and the inbox

Where the operator looks at the people who have an account, to answer "I got no email" or "my bot does not
work" without opening the database - the whole security log, to answer "who did what, and when" - and the consents
report, to answer "how many accepted the new text, and who has not" - and the inbox, where the messages people
wrote from the contact page are read and, for a message of an account, answered. **Read only, with two exceptions**:
nothing here changes anyone, and the two writes are in the inbox - the support's answer in a conversation
([the conversation](#the-conversation)) and marking a message handled ([the inbox](#the-inbox)). The people come first; the log is [below](#the-security-log),
the report [after it](#the-consents-report) and the inbox [after that](#the-inbox). (Suspending a person is a
separate feature, see [roadmap](roadmap.md), "Deferred, not scheduled".)

**The look (stage 4, branch 9).** The five screens are in the new look (`apps/web/src/pages/admin/`, the pieces in `apps/web/src/dna/admin/` and `dna/lists/`):
the design is `docs/design/admin.md`, and "What stage 4 built (branch 9)" there says what the walk and the reviews found. Nothing
in this file about the answers, the recording or the limits changed: the page of one person now draws **the bots before the consents** (what
the operator is asked most comes first), and the people's panel beside the list shows only what the list already holds, so choosing a row asks the
server for nothing and is not a recorded look.

## Who may use it

An admin **with two-factor on** who has accepted the documents in force. Nothing in the product makes an admin
(`pnpm admin:grant -- <email>`; the way back is `pnpm admin:revoke -- <email>`, which refuses the last admin who can act and writes `admin.role_revoked` to the security log), and `requireRole('admin')` also needs `twoFactorEnabled`, so an admin without it
is refused with `403 TWO_FACTOR_REQUIRED` - the web app shows `TwoFactorNeededPage` and does not even ask.
The router is mounted behind `requireProductAuth` (verified email, documents accepted), like the other admin
routes.

## Routes

| Route                                  | What                                                                                                                                                                                                                                   |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/admin/users`                 | A page of 50 people, newest first. `?q=` (start of an address, or a whole id), `?status=`, `?legal=` (`pending`: the product is closed to them until they accept; `current`: nothing to accept), `?cursor=`.                           |
| `GET /api/admin/users/:id`             | One person: the account, the consents, the bots and the 50 latest security events (the page draws the bots before the consents). `404 NOT_FOUND` otherwise.                                                                            |
| `/admin/users` (web)                   | The list: a search (submit, not as you type), a status filter, a documents filter, "load more". The two filters are in the address; the search is not.                                                                                 |
| `/admin/users/:id` (web)               | The person's page.                                                                                                                                                                                                                     |
| `GET /api/admin/bot-numbers/:id`       | The numbers of every bot of one PERSON (`:id` is the person's id), exactly as the person sees them, with the totals of each network (see [the numbers of a person's bots](#the-numbers-of-a-persons-bots)). `404 NOT_FOUND` otherwise. |
| `GET /api/admin/audit`                 | The whole security log: 50 entries a page, newest first, filters (see [below](#the-security-log)).                                                                                                                                     |
| `/admin/audit` (web)                   | The log, with its filters.                                                                                                                                                                                                             |
| `GET /api/admin/consents`              | The consents report: counts of who accepted the documents in force (see [below](#the-consents-report)).                                                                                                                                |
| `/admin/consents` (web)                | The report (nav "הסכמות"), with a link to the people who have not accepted.                                                                                                                                                            |
| `GET /api/admin/messages`              | The inbox: the open messages (or `?state=handled`), 50 a page, the latest message of each conversation first (see [below](#the-inbox)).                                                                                                |
| `GET /api/admin/messages/waiting`      | `{ count }`: the open messages whose last word is not the support's, for the sign on the "פניות" link. Not recorded (it names nobody).                                                                                                 |
| `GET /api/admin/messages/:id`          | One message with its whole conversation (see [below](#the-conversation)); recorded as `admin.message_view` before it is answered.                                                                                                      |
| `POST /api/admin/messages/:id/replies` | The support's answer in the conversation of an account's message; recorded as `admin.message_replied` BEFORE it is stored.                                                                                                             |
| `POST /api/admin/messages/:id/handled` | Marks one message handled. One of the two writes in the operator's window, and it changes the message alone.                                                                                                                           |
| `/admin/messages` (web)                | The inbox (nav "פניות"): open and handled, who wrote each and whether that address is proven, "mark handled", "reply by mail".                                                                                                         |

Every `GET` above except `/api/admin/messages/waiting` spends one budget of the admin account that asks (100 in 15 minutes; [below](#a-stolen-admin-session-the-budget-and-the-alarm)).

The list answers `{ users, nextCursor }`; the cursor is the id of the last person, and the next page is what is
older than it. A person has `{ id, email, displayName, role, status, emailVerified, twoFactorEnabled, signIn:
{ password, google }, termsVersion, privacyVersion, legalCurrent, botCount, createdAt, lastLoginAt }`;
`legalCurrent` is "nothing pending for the gate" (`legalPendingOf`, the rule `requireLegalConsent` itself uses - not a copy of it) - when it is false the product is closed to
that person, which is the first thing support asks.

One person's page adds:

- **consents** - the document, the version, how it was given (`register`, `accept`, `bot_start`), the exchange
  (the risk disclosure only) and when; the 100 newest. No address and no browser of the click: they are kept as
  evidence, not shown.
- **bots** - the strategy's name, the exchange, the account's label, the state (`active`, `paused`, `disabled`),
  why it stopped (`strategy_deactivated`), whether the account is usable, the last trade and when it started;
  the 100 newest.
- **events** - the 50 latest entries of the security log under the account: the action, the outcome, the address,
  a browser and a system (two short fixed names read from the User-Agent, as in the devices list), and a short
  `reason` (`wrong_password`).

Each of these three sections reads **one row more than it shows** and the answer says, per section
(`truncated: { consents, bots, events }`), whether it was cut - the page then says "showing the latest N" and says
nothing when a section is whole (a person with exactly 50 events has all of them). `botCount` is the real number:
the rows when they all fit, a count when the list is cut. The events are sorted by time alone, which the index
`{ actorUserId, createdAt, _id }` serves as a prefix: the database walks the account's entries newest first and stops
at 51 - an account anyone can add entries to, since a failed sign-in is logged under the account it tried.

## What never leaves

The password hash, the two-factor secret, the pending secret, the backup codes, the counters and locks, the
session version, the exchange keys, the exchange's own id for a sub-account, the `subAccountRef` the person
typed, the worker's lock, the raw User-Agent, and the free-form `metadata` of a log entry (it can hold another
person's address). This is held in three layers, because one mistake must not be enough:

1. **The database answers only what is listed.** The account comes from an aggregation with an inclusion
   `$project` (`USER_PROJECTION`); "has a password" and "has a Google sign-in" are computed there with `$type`,
   so the hash is never read into the server's memory. The other collections are read with named fields and
   `.lean()`, and the keys of a bot stay `select: false`.
2. **The mapper builds the answer field by field** (`summaryOf` and the row mappers) - a field the projection
   lets through by mistake still does not reach the response. `reason` is shown only if it is a short
   `[a-z0-9_]` word, the shape the product writes.
3. **Tests** (`admin-users.routes.test.ts`, "what never reaches the operator"): a person is seeded with every
   kind of secret and neither answer may contain one of the values or a key that names it; the keys of every
   part of the answer are listed exactly; and every account field in `USER_PROJECTION` must be one that the
   [personal-data map](personal-data.md) allows to be given back (`export: true`) - so a field kept out of a
   person's own copy as a credential cannot be projected here either.

Adding a field to the window means classifying it in the map (same change), putting it in the projection and the
mapper, and in the lists of that test.

## Looking is recorded

Every look is written to the security log under the **admin's** account, **before it is answered**:

| Action                  | When                            | Notes                                                                                                                                                                                                      |
| ----------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `admin.users_list`      | each list request               | `metadata: { searched, status, legal, returned }`. **What was typed is not recorded**: it is somebody's address, and the log is kept.                                                                      |
| `admin.user_view`       | each person's page              | `targetType: 'user'`, `targetId: <the person>`. A miss is a `failure` with `reason: not_found`. A miss on text that is not an id keeps no `targetId` (it would be whatever was typed in the URL).          |
| `admin.consents_report` | each report                     | `metadata: { accounts, closed }` (the counts at that moment), no target - the report names nobody.                                                                                                         |
| `admin.bot_numbers`     | each look at a person's numbers | `targetType: 'user'`, `targetId: <the person>`, no metadata: never a number. A miss is a `failure` with `reason: not_found`; an id of the wrong shape writes no `targetId`. Written **before** the answer. |
| `admin.messages_list`   | each look at the inbox          | `metadata: { state, paged, returned }` - never a text or an address, which are what the inbox holds.                                                                                                       |
| `admin.message_handled` | each press of "mark handled"    | `targetType: 'contact_message'`, `targetId: <the message>`. Written **before** the change (see [the inbox](#the-inbox)); a press on a message that is not there is a `404` and writes nothing.             |

- **It fails closed.** The entry is written with `audit.recordStrict` and awaited; if the write fails, the data is
  dropped and the request is a `500`. The record is what makes a stolen admin session visible afterwards, so a
  look that cannot be recorded does not happen. (The rest of the product records fire-and-forget: there the log
  must never be the reason a request fails.) A request that is refused (`401`/`403`) or fails validation (`400`)
  is not a look and is not recorded here.
- **The browser string is cut to 400 characters (and the address to 64) in `metaOf`**, the one place the audit log
  and the sessions get them. A header is whatever the client sends; a value longer than the schema's `maxlength`
  made the write fail, and an entry that fails is an entry that does not exist - for a long `User-Agent` this was
  a way to read without a trace (found by the QA review of this feature; the same cut protects every sign-in).
- **What was typed is in no log of ours.** Not in the security log (above), and not in the request log either:
  `platform/http/request-log.ts` writes the path only (never the query string, never the params), and masks the
  last segment of `/api/admin/users/:id` (whatever the case: the router does not tell them apart), which is
  whatever was typed in the URL. The error handler logs the same
  masked path. The same serializer keeps a one-time code on a redirect (`?code=` back from Google) out of the log, and the logger
  redacts the `Location` header of a response (the start of a Google sign-in redirects to a URL that carries the
  state, the nonce and the PKCE challenge).
  What it cannot reach: the browser's history and any reverse proxy or load balancer in front of the API log a
  `GET` URL - the proxy must not log query strings (a deploy item, see the roadmap).

The pages say so. Because `targetId` now names another person, the personal-data map keeps it out of an admin's
own copy and says why (`AuditLog.targetId`); whether the person should be told who looked at their account is a
question for the lawyer (below).

## A stolen admin session: the budget and the alarm

(Stage 7, `feature/admin-look-limits`, decided 2026-12-10; iron rules S3, S4, L8.) An admin account whose session was taken could page through every
person and through the whole log. Two things answer that, apart from each other: one slows it, the other tells.

- **The budget: 100 requests in 15 minutes for each admin account, ONE count for every window on people** - the list, a person, the numbers of a
  person's bots, the log, the consents report, the inbox's list and one conversation. It is made once (`modules/admin-looks/look-limit.ts`, `adminLookLimit` in
  `app.ts`) and handed to the five routers, so switching from one window to another gains nothing. It is kept for the ACCOUNT, never the address, and it
  comes AFTER the role and two-factor gate, so a request the gate refuses is never counted and nobody can spend an admin's budget but the admin. Outside it:
  the bar's count of what waits (`/messages/waiting`, asked on every navigation, names nobody), the support's two writes (each follows a look that was
  counted) and the strategy, guide and time-frame routes (they read no person). The numbers of a person's bots keep their own 60 in 15 minutes on top.
  A refusal is `429 TOO_MANY_REQUESTS`: a code, nothing recorded, and the page words it by the code ("too many requests, try again in a few minutes").
- **The alarm: more than 60 looks in the last hour by one admin account** is a problem of the monitoring (`admin_looks_heavy`, `docs/deploy.md`,
  "Monitoring"): once a minute the API counts the busiest account's entries `admin.users_list`, `admin.user_view`, `admin.bot_numbers`,
  `admin.audit_list`, `admin.messages_list` and `admin.message_view` in the security log (failures too - a run of misses on ids is what a walk through the
  accounts looks like; the consents report is not counted, it names nobody) and mails every active, verified admin (rows 25 and 26 of
  `docs/design/emails.md`). The problem holds a count and names nobody; the log says which account looked, and in what (`/admin/audit`, by account). It ends by
  itself when the last hour holds 60 looks or fewer. A look at the log with both an account and a person filter is written twice (one entry for each person it names), so it
  counts twice. It is no fault of the site, so unlike a fault it does not stop the sign of life to the outside service (`docs/deploy.md`, ADR-14): the admins are mailed, and a real outage during the alarm is still reported.

**Said plainly.** A page is 50 people, so 100 requests in 15 minutes still let a thief read thousands of people: the budget slows a stolen session, the alarm
tells within a minute of the sixty-first look, and two-factor on every admin is what keeps it from being stolen at all. With one admin the thief and the owner
share the budget, so a thief who spends it closes the owner's windows for up to 15 minutes; the way back - change the password and end every sign-in - is on the
account page and outside the budget. Reading the log to investigate adds to the alarm's own count. The count is in this process's memory (one API instance,
`docs/deploy.md`): a restart gives a fresh budget, while the alarm reads the log and does not forget. The owner's own very busy hour will mail every admin, the owner
included: the mail is a question, and "it was me" is an answer. There is one alarm at a time: while it is open, a second account's looks, or a climb from 61 to 400
looks, mail nobody again until the count falls to 60 or less - read the log. The budget is a fixed window, so across the edge of two windows up to about 200 requests
can come close together, and a request it refused leaves no trace in the log. The support's two writes (a reply, marking handled) have no budget and no alarm of their
own, only the server's global limit: a stolen session could write many replies signed "התמיכה" into conversations it has looked at, and that is the next thing to limit if it matters.

## The security log

`GET /api/admin/audit` and the page `/admin/audit` (the nav link "יומן אבטחה"): the whole log of the site, newest
first, 50 entries a page, **read only** - nothing here changes an entry, and nothing can: the log is append-only.
The gate is the people window's: an admin with two-factor, behind `requireProductAuth`, `Cache-Control: no-store`.

| Filter    | Meaning                                                                                                                                                                       |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `action`  | One of `AUDIT_ACTIONS` (`@app/shared`); anything else is `400`.                                                                                                               |
| `outcome` | `success` or `failure`.                                                                                                                                                       |
| `actor`   | An account id: the entries made **under** that account (the person's own log, which their page shows 50 of).                                                                  |
| `target`  | An account id: the entries **about** it - who looked at it (`admin.user_view`, and `admin.audit_list` when the log was filtered by that person). Only `targetType: user`.     |
| `from/to` | Moments in UTC (`...Z`), `from` included, `to` left out, `from` before `to`. The page sends the viewer's days: the last day is included whole (`to` is the next day's start). |
| `cursor`  | `<milliseconds>_<id>` of the last entry of the page before.                                                                                                                   |

The filters may be given together. The answer is `{ entries, nextCursor }` and an entry is
`{ id, at, action, outcome, actor: { id, email | null } | null, target: { type, id } | null, ip, browser, os, reason }`:
`actor` is `null` for an event nobody made (a reset request for an unknown address), and its `email` is `null` when
the account is gone. **The order is the log's own: time, and the id inside one millisecond.** A page ends where its
last entry was and the next begins after exactly that (time, id), so entries that share a millisecond are neither
skipped nor shown twice (a test walks 130 entries in three milliseconds).

**What never leaves** - the same layers as the people window. The database is asked for named fields only
(`AUDIT_PROJECTION`): the free-form `metadata` is read as `metadata.reason` and nothing else (it can hold another
person's address, an exchange's own ids, a session's family, nested values), and is shown only if it is a short
`[a-z0-9_]` word; the raw User-Agent is read only to become two short fixed names; `targetType` and `targetId` are
shown only as a kind (`[a-z_]`) and a name or id the product writes (`[a-z0-9_-]`), so a stray address in the column
would not appear; the address of the account comes from one query for the page that selects the address and
nothing else. The tests seed an entry with addresses, exchange ids, a session family and a nested value in its
`metadata`, plus a raw browser string, and fail if one is in the answer or a key named for it is; they pin every key
of the answer and the list of projected fields (a new field is a decision, not an accident).

**Looking is recorded**, like every look at other people's data: `admin.audit_list` is written with `recordStrict`
**before** the answer and awaited (the data is dropped and the request is a `500` if it cannot be written). Its
metadata is `{ action, outcome, from, to, byPerson, aboutPerson, paged, returned }`; when the log was filtered by a
person, the entry's target is that person (`targetType: 'user'`) - with two different persons (`actor` and `target`
together: "did this account look at that one"), one entry for each, so "who looked at this person" finds the look
whichever way it named them. Each page - "load more" included - is a look. A
refused request (`401`/`403`) or one that fails validation (`400`) is not a look and is not recorded. The log
therefore holds its own readers: filter by `admin.audit_list` to see who has been reading it.

**One list of actions.** `AUDIT_ACTIONS` in `@app/shared` is the only place an action is named. `AuditEntry.action` is
typed by it, so an action that is not on the list does not compile; the filter accepts nothing else; and the Hebrew
words on the page are a `Record` over it (`pages/admin/audit/display.ts`), so a new action without words does not
compile either. Add an action there in the same change that starts writing it. An entry whose action is no longer on
the list (a removed one) is still shown, as it was written.

**Indexes (`pnpm db:indexes` on deploy).** The log only grows and the page is a window of 50 over it, so every way to
ask must be an index walk in the order of the log. All of them end in `_id` (the field's own single index is gone: `{ actorUserId, createdAt, _id }` serves it as a
prefix): `{ createdAt, _id }`,
`{ actorUserId, createdAt, _id }`, `{ action, createdAt, _id }`, `{ targetId, createdAt, _id }` (partial: only entries
that name a target) and `{ outcome, createdAt, _id }` (partial: only failures - "failures only" is the question asked
most, and a flood of successes cannot push them far from the front). `db:indexes` drops the three old ones. A test asks
the database how it would answer every combination the page offers, with and without a cursor, and fails on a sort in
memory or a scan of the collection. On a database where `db:indexes` has not run, the log still answers - sorting in
memory.

**The page.** The filters are in the address (an action, an outcome, two days, and the id of a person when coming from
a person's page - never an address someone typed), so a view can be reloaded, sent on and walked back to; what the
address says wrongly is dropped, not an error. The fields hold a draft until "סינון" is pressed. The days are the
viewer's own (the page says so). A person's page links to "כל היומן של החשבון" and "מי צפה בחשבון הזה". Asking again
with the same filters looks again. A search or a "load more" answered after the filters changed (a new search, Back, Forward) is never shown, and says nothing.

## The consents report

`GET /api/admin/consents` and the page `/admin/consents` (nav "הסכמות"): on the day a text moves (`CURRENT_LEGAL_VERSIONS`
in `@app/shared`, [legal.md](legal.md)) every account is closed to the product until it accepts again. This is how the
operator sees how many already did, and who has not. **Counts only** - nobody is named in the answer. The gate is the
people window's (admin with two-factor, `requireProductAuth`, `Cache-Control: no-store`, read only); it takes no
parameter, and any is `400`.

The answer is `{ current, accounts, documents, bots, evidence }`:

| Part                                   | Meaning                                                                                                                                                                                                                                                                                          |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `current`                              | The versions in force: what "accepted" is measured against.                                                                                                                                                                                                                                      |
| `accounts`                             | `total`, `open` (nothing to accept) and `closed` (a document to accept: the product is closed to them). **The gate's own rule**: it is `legalPendingOf` applied to what each account remembers, not a copy.                                                                                      |
| `documents.terms`, `documents.privacy` | `accepted` (the version in force), `older` (any other version - the page says "another": after a text is moved BACK, the newer version is "another" too), `never` (nothing), and `versions`: who accepted which version last, newest first. `accepted + older + never` is every account counted. |
| `bots`                                 | `all` and `running` (status `active`): `total`, and by the risk disclosure on record for each bot - `current`, `older`, `none`. A bot with the old text and the current one is `current`.                                                                                                        |
| `evidence`                             | `accountsWithoutProof`: accounts that remember an accepted version and have no row of the `consents` for that document and version. **It must be 0** - the account is never open without proof ([legal.md](legal.md), "What is recorded").                                                       |

- **Who is counted.** Every account except one being deleted (`closing`: it is going away). Unverified and suspended
  accounts are counted - the gate closes them too. A version is **named** only when it has the shape the product
  writes (a date); any other value is counted as `older` and never shown.
- **The people behind the numbers.** `/admin/users?legal=pending` lists the accounts that are closed, `legal=current`
  the others - and, like the report, **never an account that is being deleted** (`status: closing`; without the
  filter the list still shows it). The filter is built from the same list and the same versions as the gate
  (`legalPendingFilter`, `legalCurrentFilter` next to `legalPendingOf`), and a test seeds every way an account can
  stand (old, missing, from the future, one of the two, being deleted) and checks that the filter, the report and
  `legalPendingOf` say the same.
- **Bots.** The proof of a risk disclosure is the `consents` row for the bot (`connectionId`); the report counts bots
  that exist, so the proof of a deleted bot is not counted. "Running" is the product's own `connectionIsLive`. The bots
  of an account being deleted are counted until the erasure removes them (it removes the bots first, so briefly). The
  report **only counts**: a bot that already runs is not
  stopped or asked again when the text moves, and what to do with it is a question for the lawyer (below).
- **The evidence check** is `docs/legal.md`, "Looking at the evidence", as a count: one lookup per account and
  document, by the unique index of the consents (user, document, version), so it reads one row and not the collection.
- **Looking is recorded** like every look: `admin.consents_report` is written with `recordStrict` before the answer
  and awaited (a look that cannot be recorded does not happen).
- **The page.** A share is rounded **down**, so "100%" means everyone and never "99.6%" (and "<1%" for somebody, never "0%"). With no accounts it shows a
  dash, not `NaN`. A non-zero evidence number is an alert. "רענון" looks again - and is recorded again.
- **Cost.** Each look makes two passes over the accounts (the counts, grouped by the two versions they remember so a
  few rows come back; and the evidence check, two lookups by the unique index of the consents for each account that
  remembers a version), a pass over the bots and a pass over the risk rows of the consents (no index serves
  `document: risk`, since the unique index starts with the user); no new index. Every aggregation has a time limit
  (15 s), so a look that hangs is an error and not a request that never ends. Fine for the beta; when accounts reach
  tens of thousands, keep the counts instead of counting at each look (roadmap).

## The numbers of a person's bots

`GET /api/admin/bot-numbers/:id` answers what `GET /api/bot-numbers` answers for that person: every bot, newest first, with its trades counted by
what the site can say of each (an `unconfirmed` order is a count of its own, never "did not trade"), its closed result per quote coin (`null` before
the first closed sell), its open position on its present sub-account, the coin sold beyond what the bot recorded buying, the commissions left out, and
the totals of each network (`docs/engine.md`, ADR-12), and the balance the reader last read from the bot's sub-account with the time it was read (and
whether the last try after it failed), summed per network and coin in the totals (ADR-13). It reads through the SAME service as the person's own page, so the
operator never sees a number the person does not.

- **Never in the answer:** an order, its id or its client id, the exchange's reply or error text, the exchange's own id for the sub-account, the label,
  a key, the person's address or name. The answer is two layers - an inclusion `select` of named fields, then a mapper into named fields - and
  `admin-bot-numbers.routes.test.ts` seeds an order with every kind of secret and pins every key.
- **Looking is recorded first:** `admin.bot_numbers` is written with `recordStrict` before the answer; a look that cannot be recorded answers
  nothing (a `500`), and a miss is recorded as a failure like every other.
- **Closed like the rest of the operator's routes:** an admin with two-factor, and who accepted the documents in force.
- **The screen (`feature/web-bot-numbers`, 2026-12-06):** a card "מספרי הבוטים" on the person's page, after the bots. **Nothing is asked until the operator presses
  "הצגת המספרים של הבוטים"**: every look is recorded before it is answered, so the page never looks on its own - not when it opens and not when the person changes - and the note
  above the button says so (a test pins that no request is made before the press). The button stays in place while the answer comes (`aria-disabled`, so the focus is kept and a
  second press is swallowed: one press, one record) and says "טעינה מחדש של המספרים" after an answer. The answer is the person's own cards, bot by bot (named by strategy and
  sub-account; a bot that the person's list does not show - it holds the newest - is named by the end of its id), with the totals by network when there is more than one bot.
  A failure is words chosen by its code (a missing person in its own words), never the server's text. What was loaded for one person is never shown for another. The
  operator sees exactly the cards the person sees, with the same words.

## The inbox

What people wrote from the contact page (`/contact`, open to everyone - the people who most need to write are the
ones who cannot sign in). The operator reads it here. **A mail tells every active, verified admin that something waits** (stage 7, `feature/mail-production`,
row 27 of `docs/design/emails.md`, through the outbox of ADR-8): a new message, an account's answer after the support's, or a handled conversation opened
again; the support's own answer and a second answer in a row send nothing. It says THAT something waits and never WHAT - no text, topic, name or address of the
sender - so nothing a person wrote reaches the operator's mail provider (the privacy policy still leaves that provider blank). It is limited to one per admin in
each clock hour, it is built when it is sent from the inbox as it is then (nothing waits any more: nothing is sent), and its button leads here. A **visitor** is answered from the operator's own mail program (`mailto:`), to the address shown; an
**account** is answered inside the site, in the conversation of its message ([below](#the-conversation)), and the site sends
no mail about it either (the notice by mail of a new answer waits for stage 7).

**Who wrote it, and what that proves.** A message is from exactly one of two senders, told apart in the database by which
field is set (a test pins it):

- **An account** (`userId`, written through `POST /api/contact/me`, which needs a session and nothing else - an
  unverified account and one that has not accepted the documents can write; a suspended one cannot). The address is
  **never copied** into the message: it is read from the account when the operator looks, with whether anybody verified
  it, so a changed address is followed. A message of a deleted account is deleted with it.
- **A visitor** (`email`, written through `POST /api/contact`, no session). The address is **only what was typed**:
  nobody proved the inbox is theirs, and the inbox says so ("כתובת לא מאומתת"). The operator's rule, also written on
  the page: **never change anything in an account because of a message from a visitor** - reply to the address
  registered on the account and check that the writer is its owner first (for a lost two-factor phone,
  `pnpm admin:reset-2fa <email>` is run only after that). A visitor's message expires after 180 days
  (`VISITOR_MESSAGE_TTL_SECONDS`, a partial TTL index) and goes at once with a deleted account that had the address.

**What is stored.** `topic` (one typed list in `@app/shared`: account, bots, exchange, privacy, accessibility, other), the text (10 to
2,000 characters, plain text: line breaks and tabs, no other control character, and none of the characters that change the
direction of the text around them - overrides, embeddings, isolates - or split a line (U+2028/2029); the page shows it as text with its
line breaks, never as markup and never as a link), `state` (`open` or `handled`), when it was handled and by whom
(`handledBy`, never shown). A text that holds a run of 32 or more letters, digits, `-` and `_` - with at least one letter and one digit, the shape of an exchange
key - is refused with `400 CONTACT_LOOKS_LIKE_SECRET` and **not stored and not logged**; the page checks the same rule
before sending (`looksLikeSecret` in `@app/shared`) and says why. A password or a code cannot be recognised, and the
page asks people not to write one.

**Limits against a flood.** What holds a visitor is **the limit per IP on the route** (5 an hour; 10 for an account), and it
counts every request, a refused one too - so five badly typed forms from one address use up the hour, and everyone behind one
shared address shares the five. On top of it an **account** is held to **five messages a day**, counted in the database. The
count is not atomic: a burst of requests at the same moment can leave a few above five. A visitor has **no cap on the address
they type**, on purpose: the address proves nothing, so a cap on it would let a stranger use up somebody else's way to write -
the person who cannot sign in, most of all - and `+tag` walks around it anyway. There is no captcha (it needs a provider key:
stage 7). The answer is the same for any address - it is never looked up, so the form tells nobody whether an account exists.
The page says "too many in a short time" for a `429` and does not say for how long: two limits answer the same way.

**What the text refuses, and what it does not.** A run of 32 or more of `A-Z a-z 0-9 - _` that holds a letter and a digit is
refused, which catches an exchange key (a line of dashes, or a long word, is not one). It does not catch a key split by spaces or lookalike characters, standard base64 (`+`, `/`, `=` end a run), or a
key in the address field (a visitor's address is only checked for being an address). It also refuses what is not a key but
looks like one: a UUID, a transaction id, a long link. The page says why and the person removes it. The rule is a net, not a
guarantee: the page asks people not to write a password, a code or a key, and the operator should not assume none arrived.

**The inbox answer** is an allowlist, like the other operator pages: the fields read from the database are named
(`MESSAGE_PROJECTION`; not `handledBy`, and not `readAt` - when the person read an answer is theirs, the inbox needs whose turn
it is), the fields read from the sender's account are `email emailVerified` (tied to the personal-data map by a test), and a
test pins every key of the answer. Each row also says when its last message was written (`lastAt`), who wrote the last reply
(`lastReplyBy`, `null` while the first message is the only one) and when the person opened it again (`reopenedAt`) - the facts
of the flags, read in words by `supportThreadFlag` in `@app/shared`. The page of 50 is an index walk in the order of the
inbox - `{ state, activityAt, _id }`, the conversation with the latest message first (so a handled one the person wrote into
comes back to the top), the cursor being (time, id) so messages that share a millisecond are neither skipped nor repeated -
pinned by an `explain` test. It took the place of the index on `createdAt` (`db:indexes` drops the old one). **A known
limit:** the time is the last message's, so a conversation that gets a new message while the operator reads further down
moves above the cursor, and "load more" does not show it again until the inbox is opened anew.

**Marking handled** is the first write in the operator's window and changes only the message. It is **recorded before it
happens and awaited** (`recordStrict`): if the log cannot be written the request fails and the message stays open; the
reverse (a change that was not recorded) cannot happen. The entry says that the operator **pressed** it, as `success`: if the
change itself then fails (a database error) the log holds an attempt and the message stays open, and every further press on a
message that is handled already writes another entry. The change is one atomic write that only an open message passes,
so pressing twice, or two operators pressing together, changes it once and the second sees the same answer. The operator
has no "reopen": a message marked by mistake is still readable under "handled". The person's next message in the conversation
of an account's message opens it again ([below](#the-conversation)). Marking handled does not move the time of the last
message.

The web page keeps the state (`?state=handled`) in the address, says on the page that a typed address proves nothing, and
gives each "mark handled" button a name of its own (the topic and who wrote), so a screen reader can tell them apart.

## The conversation

A message of an **account** goes on as a conversation (`docs/design/support-thread.md`, the plan the user approved on 2026-11-02;
the API in `feature/support-thread-api`, the pages in `feature/web-design-support-thread`). Asynchronous, text only both ways, never
edited or deleted once sent, and signed "התמיכה" - never the name of an operator. A **visitor's** message has no conversation (the
answer goes by mail), and neither has one whose account is closing.

| Route                                          | Who, and what                                                                                                                                                          |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/contact/me/threads`                  | The person: their own conversations, 50 a page, the latest message first, each with its last message in full and who wrote it (`?cursor=` as in the inbox).            |
| `GET /api/contact/me/threads/new-count`        | The person: `{ count }` of conversations whose last message is the support's and came after they last opened it - the sign on "הפניות שלי".                            |
| `GET /api/contact/me/threads/:id`              | The person: one conversation in the order it was written, each message `{ by: 'person' \| 'support', text, at }`.                                                      |
| `POST /api/contact/me/threads/:id/replies`     | The person's next line: `{ text }` (1 to 2,000 characters, plain text). A handled conversation is opened again.                                                        |
| `POST /api/contact/me/threads/:id/read`        | `{ lastAt }`, the time of the last message the page showed: the support's answers up to it are no longer new (an answer that came after the page was drawn stays new). |
| `GET`/`POST /api/admin/messages/:id[/replies]` | The operator: the conversation, and the support's answer (the table [above](#routes)).                                                                                 |

**Who may use the person's side.** Like writing the first message: a session and nothing else. An address not verified, or the
documents not accepted in their current version, is no reason to be unable to read the support's answer - the privacy policy's
version moved with this feature, so everyone is asked to accept it again, and the answer is still there meanwhile. A suspended or
closing account is refused (`requireAuth`). The router is mounted **outside** the documents gate, as `/api/contact` is, and a test
pins it (an account on an older privacy version lists, reads and replies).

**Another person's conversation is not there.** Every query of the person's side names the id **and** the owner, so another
account's conversation answers `404` exactly like one that does not exist or an id that is not one, and nothing is written into it
(view, reply and read are each tested).

**What is stored** (`docs/personal-data.md`): the replies in a collection of their own (`ContactReply`: the conversation's message,
the account that owns it - on the support's answers too -, who wrote it in words, the text, when; and for a support answer the
operator, for the log only), and on the message the time of its last message (`activityAt`: set when the message is written,
moved by each reply and by nothing else), who wrote the last reply, when the person last opened it (`readAt`), and when a message of
the person opened it again (`reopenedAt`). Rows written before the conversation existed get their `activityAt` from `createdAt`
(`backfillMessageActivity`, run by `db:indexes` on every deploy; a second run changes nothing).

**What never leaves.** No answer, to either side, names the operator who wrote or who marked (`operatorId`, `handledBy`); the person's
answers hold no address; the operator's hold no `readAt`. Both sides' answers are named field lists in two layers (a `.select` and a
mapper), every key pinned by a test that seeds what must not appear, and `Cache-Control: no-store`.

**The person's reply.** A key-shaped text is refused with the contact form's `400 CONTACT_LOOKS_LIKE_SECRET` before anything is read;
then the owner and the limit; the reply is stored, and ONE atomic write moves the message (the time of its last message is the
reply's, the last word is the person's, and a handled message is open again **without** `handledAt`/`handledBy`, which an open
message never carries). If the message went between the two writes, or the account stopped being active (its deletion started), the
reply is taken back - no free text is left for an account that is gone. Recorded as `contact.reply_sent` (the conversation and
whether it opened it again, never the text), fire and forget like `contact.message_sent`.

**The support's answer** is recorded **before it exists** (`recordStrict`, `admin.message_replied`): if the log cannot be written,
nothing is stored and the answer is `503 REPLY_NOT_RECORDED` - a code of its own, so the page says "not sent, because it could not
be recorded" and keeps the text in the box. It is refused before the record for a key-shaped text (`400`), a visitor's message
(`409 CONTACT_NO_THREAD`) and a handled one (`409 CONTACT_THREAD_CLOSED`: the person's next message opens it again, and the list of
handled ones stays an archive). After the record the reply is stored and one atomic write that only an **open** message of an
**account** passes moves the message: a "handled" pressed in between, or a message gone with its account, takes the reply back
(`409` or `404`), and so does an account that is closing (`409 CONTACT_NO_THREAD`). The log then holds an attempt - never a reply
that was not recorded.

**Looks.** Opening one conversation is a look at what a person wrote and is recorded before it is answered (`admin.message_view`).
The count for the sign (`/waiting`) names nobody and is **not** recorded: read on every page of the operator, it would bury the log.
It counts every open message whose last word is not the support's, a visitor's too (it waits for an answer by mail).

**Limits.** An account writes at most **50 replies a day** in its conversations (the user's number, 2026-11-20; over it the answer is
`429 CONTACT_DAILY_LIMIT`, a code of its own, so the box can say "the limit of today" - the limit per IP answers `TOO_MANY_REQUESTS`), apart from the
five new messages a day, counted in the database and not atomic (a burst may leave a few above it); the reply route is also held
per IP (20 in 10 minutes), and "read" too (120 in 10 minutes). The operator has no daily limit: an admin with two-factor, every answer in the log, under the server's
own limit - and, for the list and one conversation, under the budget of the looks ([A stolen admin session](#a-stolen-admin-session-the-budget-and-the-alarm)).

**The time of the last message only moves forward.** Both writers move it with `$max`, and decide who wrote last against the
time as it was: when two replies are written at once and their writes land in the reverse order of their times, the later one
stays the last. "Read" is the time the page **showed** (`lastAt`), never later than now and never moved back, so an answer that
came after the page was drawn is never marked read. **Known limits:** a reply is stored first and its message moved after it,
with no transaction - if the process dies between the two, the reply is in the conversation but the message's time and its
"who wrote last" are one message behind (a flag is stale until the next message; deleting the account sweeps both). The daily
limit is counted, not claimed, so a burst may pass it by a few. A conversation is read whole, with no cap on its replies (at 50 a
day a very long one makes each open of the reader slower; a cap with a `truncated` flag, like the person page's sections, is the fix
if it matters). The two writes of the person's side are held per IP beside the
server's own limit (replies 20 and "read" 120 in 10 minutes); its reads have the server's limit alone.

**The words of the state** are one pair of functions in `@app/shared` (`contact-thread.ts`, with their truth table): for the person
"תשובה חדשה" (an answer not read yet - said even when the conversation was closed after it), "ממתינה לתשובה", "נענתה", "נסגרה"; for
the operator "ממתינה לתשובה שלכם", "נפתחה מחדש" (while the message that opened it again is the last one), "ממתינה ללקוח", "טופלה".

**The pages** (`feature/web-design-support-thread`, `docs/design/support-thread.md`, "What stage 4 built"). The person's are `/messages` and `/messages/:id`,
under the guard that asks for a session and nothing else; the operator's are the inbox's reader and `/admin/messages/:id` (a phone), behind the admin guard. A
conversation is read once it is **on screen**, with the time of the last message of the answer. On a wide screen the first row is chosen when the list opens, so the
person's first conversation counts as read at once, and the operator's first conversation is opened - and **that look is recorded in the log** (`admin.message_view`) -
at once. That is intended: it is on the screen. A phone opens nothing it was not asked to, a conversation is asked for once for each message (a re-render or the window
crossing 900 px asks again for nothing), and a message with no conversation (a visitor's, a deleted account's) is whole in its row and asks for nothing. A reply and a
"mark handled" ask the bar's number again; the number is `new-count` for a person and `waiting` for an admin with two-factor, read on every navigation, never announced,
never stored, and hidden when it cannot be read.

## Other rules

- **Query strings are parsed by `parseQuery`** (`platform/http/validate.ts`): `.strict()` schema, a parameter
  given twice or `?q[$ne]=x` is `400 VALIDATION_ERROR`. Express 5 makes `req.query` read-only, so it returns the
  typed result instead of replacing it.
- **The search is a literal.** `q` is trimmed, lower-cased, regex-escaped and anchored to the start of the
  address, so it uses the index and a pattern matches nothing it should not. A `q` that is a whole id also finds
  that account.
- **A control character in `q` (a NUL byte, a newline) is `400`**: the database refuses a NUL inside a pattern, which
  was a `500`.
- **A malformed id and an unknown one are both `404`**, as in the strategies routes.
- **`Cache-Control: no-store`** on every answer: it carries personal data.
- **The web pages** stay behind `RequireAdmin`; the nav link "משתמשים" is shown only to an admin who can act as
  one (presentation - the API is the boundary). A search that is answered after a newer one was sent is dropped,
  and "load more" moves the focus to the first new person. A card in the list flags only what is out of the
  ordinary (a status other than active, an admin, an unverified address, two-factor, documents not accepted) -
  fifty "active" badges would hide the one that is not. Every piece of text of another direction (a date, an
  address, a browser, an exchange's name) is its own `<bdi>`: in one line of Hebrew a Latin word would otherwise
  take the day of the date with it.

## Known limits

- **No search by name** (no index); address and id are enough for support.
- **`outcome=success` has no index of its own** (it walks `{ createdAt, _id }` and skips the failures in between): during
  a flood of failed sign-ins a deep page of "successes only" reads many failures. Fine for the beta; a partial index
  on successes is the fix if it matters.
- **"Who looked at this person" finds the looks that NAMED them** - their page (`admin.user_view`) and the log filtered
  by them (as the account, or as what the entries were about). A look at an unfiltered page of the log that happened
  to include entries of theirs is one `admin.audit_list` entry with no person, as a look at the people list is one
  `admin.users_list` entry: the record says that the log was read, with the filters, not every person it showed.
  Whether that is enough is for the lawyer (below).
- **The log has no search by address of the browser, no free text and no export.** None has an index, and a copy of
  other people's addresses leaving the site is a question for the lawyer first. A range of days is how to go far
  back. The `target` filter finds who looked at a **person**; the entries about a bot or a connection are shown
  in the list but not filtered by what they were about.
- **The log's filters are in the address**, so the web host's access log and the browser's history hold the id of a
  person, two days and an action (never an address someone typed).
- **A write to the log is fire-and-forget outside the operator's own looks** (a failure is logged as an error, the
  request goes on), so the log can miss an entry whose write failed. That is the choice for the rest of the product:
  the log must never be the reason a request fails.
- **The cursor is the id**, so "newest" is the order accounts were created in, not the last sign-in.
- **The events include entries made about the account by someone else**: a failed sign-in or a reset request is
  logged under the account it was aimed at, with the address of whoever sent it. That is what a security log is
  for - but it is another person's address on this page.
- **The search is a `GET`, so the address typed is in the URL** - in the browser's history and in whatever logs the
  URL in front of the API (a proxy, a load balancer); the API's own logs do not have it. Carrying it in a `POST` body
  would keep it out of all of those, at the price of a read that is not a `GET`; kept as a `GET` for now, and the
  proxy must not log query strings (roadmap, release conditions). Revisit if the lawyer says the address of a person
  must not travel in a URL at all.
- **The list's search lives in the browser's history entry, not in the address.** The status and the documents filter are
  in the address (so the consents report can link to "who has not accepted", and Back and Forward work); what was typed
  is carried as the router's history state, which stays in this browser: Back brings it back with its filters, and
  opening the list from the nav starts empty. The web host's access log and the history hold only the two filters.
- **The prefix search is a regular expression** (escaped, anchored, on the lower-cased address). A range
  (`>= q`, `< q + U+FFFF`) needs no escaping but misses an address with a character beyond U+FFFF right after the prefix.
- **A rare status or documents filter can walk the `_id` index**: `?status=suspended` and `?legal=pending` sort by `_id`
  and have no `{ status, _id }` or `{ termsVersion, _id }` index, so with many people and few matching each page may
  scan far (on the day a text moves `legal=pending` matches almost everyone). Admin-only and fine for the beta; add the
  index (a `db:indexes` step on deploy) when it matters.
- **The consents report is a snapshot, with no history.** It cannot say how many had accepted yesterday, and there is
  no export. Counting is done at each look, over the accounts; see "Cost" above for when to keep the counts instead.
- **The report counts the accounts and the bots in two or three queries**, so a change between them (an account that
  accepts at that moment) can leave the numbers a count apart. They are never negative, and the next look is right.
- **The inbox has no search, no reopen and no export**, and no count of open messages in the nav. A mistaken "handled" is
  fixed in the database. The operator learns of a message only by looking: there is no mail per message until a mail
  provider exists (stage 7).
- **A visitor's address is unproven, and anyone can type anyone's address.** Someone can write to the operator "as" another
  person (the operator replies to that person, who did not write), and a visitor is bounded only by the limit per IP - a
  flood from many addresses is not prevented. The operator's rule (never act on an account from such a message) is what
  keeps a message harmless; a captcha and a confirm-by-mail step are stage 7.
- **An account that never verified its address writes with an address that may be the typo it is writing about.** The
  contact page says so and points at the page that fixes it, or at writing as a visitor.
- **A visitor's message can outlive a deletion by its time-to-live, and an unread one expires.** A visitor message written
  with an address in the milliseconds after the final sweep of that address's account stays until its 180 days run out, and
  a visitor message that nobody read expires after 180 days without a trace: with no mail per message (stage 7) the operator
  is expected to look at the inbox well within that.
- **A message of only invisible characters** (zero-width spaces) passes the minimum length. It costs the operator a glance.
- **A taken-over admin account is slowed and reported, not stopped.** Since `feature/admin-look-limits` every look at people spends one budget of 100 requests
  in 15 minutes and more than 60 looks in an hour mail every admin, but a page is 50 people, so an account that is taken over can still read thousands before it
  is cut off. Two-factor on every admin is the protection; the budget and the alarm are what makes a theft visible and slow ([above](#a-stolen-admin-session-the-budget-and-the-alarm)).

## For the lawyer (also in [roadmap](roadmap.md), "Before launch")

- Who may see a person's data, and what the privacy policy must say about it.
- How long the record of an admin's views is kept, and whether the person must be told who looked at their
  account (today they are not; the map keeps it out of their copy). The operator can now answer "who looked at
  me" in a click (the log filtered by `target`) - so the answer to a person who asks exists; whether they are owed it
  is the lawyer's.
- Whether "who looked at me" may be answered from looks that named the person, or must also cover every page of the
  log or the people list that happened to include them (today it cannot).
- Whether the operator may read the whole security log (other people's addresses of sign-in attempts are in it), and
  how long it is kept - it has no end date today.
- **Running bots when a text moves.** The consents report now says how many bots run under an older risk disclosure,
  or with none on record; whether they must be paused until their owner accepts is the open question of
  [legal.md](legal.md), "Before launch". The report does not act.
- Whether the operator may write to the people who have not accepted a new text (the report only lists them; there is
  no mail for it, and a real mail provider is stage 7).
- **Messages to the operator.** How long they are kept: a visitor's expire after 180 days (a decision made here, not by a
  lawyer; the number is `CONTACT_VISITOR_MESSAGE_DAYS`, read by the database, the contact form's notice and the privacy
  policy), an account's are kept as long as the account and erased with it. The privacy policy names them since
  2026-10-15; the lawyer confirms the wording. Whether the operator may reply to an address nobody verified, and what the policy must say about a message that
  holds another person's address or details.
