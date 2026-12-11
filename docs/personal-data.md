# Personal data: the map, and the copy a person can take

The site holds data about people, and a person has a right to a copy of it (Israeli privacy law, GDPR). This page
describes two things that belong together: **the map** - every collection and field of the database, classified -
and **the copy** - what a signed-in account can download, built from that map and nothing else.

Deleting an account ([below](#deleting-an-account)) reads the same map. It is built here so that neither feature
can forget a collection, or hand out a secret, by accident.

## The map

`modules/account/data-export/personal-data-map.ts` names **every registered Mongoose model**. Each is one of:

| Kind                      | Meaning                                                                                                                                                                                                                                                                    | In the copy?               |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| `person`                  | Rows about one person, found by one field (`ownedBy`). **Every field is classified:** given back, or kept out - and why.                                                                                                                                                   | The fields that say so     |
| `security-state`          | Short-lived state that holds nothing readable about the person: a sign-in challenge or grant (minutes), and the outbox of the engine's mails (ids, a kind and times; seven days after it is done).                                                                         | No                         |
| `evidence`                | What is left of a deleted account (`ClosedAccount`): its id and a keyed fingerprint of its address.                                                                                                                                                                        | Never: the account is gone |
| `pre-account`             | A link mailed to an address that has no account of its own (`AddressClaim`): the address, the stored form of the link, an hour. Points at no account.                                                                                                                      | No                         |
| `person` + `addressField` | A `person` collection that also holds a **visitor's** rows, found by the address the visitor typed instead of an account id (`ContactMessage`). Those rows are in no copy; they go when an account with that address is deleted, and they expire (a test pins the expiry). | The account's own rows     |
| `operator`                | The operator's own content: strategies, guides, the list of time frames, signals. May point at an account only as its author (`authoredBy`).                                                                                                                               | No                         |

Nothing is exported unless the map says so. `personal-data-map.test.ts` walks the registered models and **fails** for:

- a model that is not in the map, or a map entry for a model that no longer exists;
- a field of a `person` collection that is not classified, or a rule that matches no field;
- an exported field that the schema hides by default (`select: false` - by convention, where the secrets are);
- an exported field that is not **one value** - a subdocument, a list of them, or a free-form (`Mixed`) object: the
  projection would hand out everything under it, children the map never looked at included. Export the leaves;
- an exported path whose name looks like a credential (`hash`, `secret`, `password`, `key`, `token`, `salt`,
  `seed`, `otp`, `recovery`, `cookie`, ...), whatever the table says - a backstop, the classification is the control;
- a `not exported` rule without a reason;
- a pointer to an account in an `operator` collection other than its author;
- a collection of a person with no `onDelete`, one kept on deletion without a reason, and **any collection kept
  that the privacy policy does not name** (the list is pinned to the consents, the security log and the fingerprint);
- what is left of a deleted account holding anything but an id, a fingerprint and a date - never the address.

**Adding a model or a field:** classify it in the map in the same change - for a collection, also say what becomes of
its rows when the account is deleted (`erase`, or `keep` with the reason; keeping needs the policy and the lawyer). When in doubt, keep it out. The test tells you
what is missing. The check itself (`problemsOf` in the test) is exercised against synthetic schemas, one mistake each,
so a hole in it shows as a failing test and not as a leak.

## What the copy holds

One JSON file, English keys, with a Hebrew note at the top (`about`) saying what it is and what it leaves out. The
sections are always all there, empty when there is nothing, and `truncated` lists the sections that hold only the
newest rows (empty for nearly everyone):

| Section       | From                                                  | Notes                                                                                                                                                                                                                                                                                                                                                   |
| ------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `account`     | `users`                                               | Email, name, role, status, the Google id (an identifier, not a credential), versions of the documents accepted, dates; and `hasPassword`.                                                                                                                                                                                                               |
| `bots`        | `connections`                                         | Each bot with its strategy's key and name, its exchange sub-account (label, reference, uid, permissions, state). **No key or secret.**                                                                                                                                                                                                                  |
| `orders`      | `orders`                                              | Every field of an order the person can use. Not the diagnostic text, nor the exchange's raw reply.                                                                                                                                                                                                                                                      |
| `proposals`   | `proposals`                                           | What a manual bot was offered for each signal (the act, the symbol, the alert's price, the account as it was, the times) and what the person decided and when. Not the internal marker the worker uses to finish an approval.                                                                                                                           |
| `consents`    | `consents`                                            | What was accepted, which version, from where (the evidence).                                                                                                                                                                                                                                                                                            |
| `devices`     | `refreshsessions`                                     | When the sign-in began, from which address and browser, until when. Not the tokens.                                                                                                                                                                                                                                                                     |
| `messages`    | `contactmessages` written **by the account**          | What the person wrote to the operator: its `id`, the topic, the text, whether it was handled and when, the time of its last message, who wrote the last reply, when the person read it and when it was opened again. Not who handled it. **Not a visitor's message that happens to carry the person's address** - nobody proved the address was theirs. |
| `replies`     | `contactreplies` of the account's conversations       | Every message after the first one of a conversation, the person's and the support's: who wrote it in words (`author`), the text, when, and `messageId` - the `id` of its message in `messages`. **Not which operator answered** (`operatorId`).                                                                                                         |
| `securityLog` | `auditlogs` where the person **is the actor**         | Action, target type, outcome, time. **Not the target's id, the free-form `metadata`, nor the address and browser** (see the limits). The newest 5,000 entries.                                                                                                                                                                                          |
| `emailLinks`  | the four email-link collections, and the export's own | Which links were sent (`kind`), to which address, when, until when, and whether used. Not the stored form of the link.                                                                                                                                                                                                                                  |

**Never in the file:** the password hash, the two-factor secret and backup codes, the exchange keys, the stored form of any
link or token, the internal counters and locks of the sign-in, and other people's data.

## The flow

1. **Account page → "המידע שלי"** asks for the copy. With two-factor on, the code is asked there.
2. **`POST /api/account/data-export`** `{ twoFactorCode? }` - a verified account only (the link goes to its own address).
   Emails a single-use link, valid for an hour, to the account's own address, and answers `{ sentTo }`.
3. **`/account/export?token=...`** - the page the link opens. Sign-in first, the token leaves the address bar at once,
   and **nothing is redeemed until the button is pressed**: a mail scanner or a preview that opens the link spends
   nothing.
4. **`POST /api/account/data-export/download`** `{ token }` - redeems the link for the signed-in account it was issued
   to, builds the file at that moment and answers it as JSON (`Content-Disposition: attachment`,
   `Cache-Control: no-store`). **Nothing is stored:** a second copy needs a second link.

## Rules

| Rule                                                                                                                                                                                                             | Why                                                                                           |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| The link goes to the account's **own** address, never to one typed in the form.                                                                                                                                  | A stolen session cannot send the data anywhere; the owner's inbox is told that someone asked. |
| The link is tied to the address and the `sessionVersion` it was issued for; a password reset, a sign-out of the other devices, two-factor on or off, or a change of address kills it.                            | Same as the email-change link: an event that ended the sessions ends the link.                |
| Only the newest link works; it works once (one atomic claim); it lives an hour.                                                                                                                                  | A stale link in an old mail must die.                                                         |
| Another account's link is refused like any bad link - one error for unknown, expired, spent, other account's, outdated.                                                                                          | Nobody can probe which tokens exist. The reason goes to the audit log.                        |
| A refused two-factor code does not cost the person the minute. A code that was accepted is spent for good: if the mail then fails, the minute comes back but the code does not (the page asks for the next one). | Same claim-first order as the email change (`docs/account.md`).                               |
| The cooldown (60 s) is claimed **before** the code is looked at.                                                                                                                                                 | Two requests at once cannot both pass, and the loser has spent no code.                       |
| A file that could not be built gives the link back.                                                                                                                                                              | Nothing was handed out, so "try again" must work.                                             |
| Open to an account with documents still to accept (like `/account`).                                                                                                                                             | A right of the person, not a part of the product.                                             |

Audit: `account.data_export_request` and `account.data_export`, with `outcome: failure` and a `reason` for the refused
ones (`two_factor_code_required`, `cooldown`, `changed_meanwhile`, `mail_failed`, `unknown`, `wrong_user`, `used`,
`expired`, `email_changed`, `sessions_ended`, or the code's own refusal).

| Code                                                  | Status | Where                                                                                                            |
| ----------------------------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------- |
| `INVALID_DATA_EXPORT_TOKEN`                           | 400    | Download: the link is unknown, expired, spent, or not this account's.                                            |
| `DATA_EXPORT_COOLDOWN`                                | 429    | Request: a link went out less than a minute ago.                                                                 |
| `EMAIL_NOT_SENT`                                      | 503    | Request: the mailer refused; nothing was kept.                                                                   |
| `ACCOUNT_CHANGED`                                     | 409    | Request: the account moved under it (a reset, a sign-out of the other devices, two-factor on or off). Ask again. |
| `TWO_FACTOR_CODE_REQUIRED`, `INVALID_TWO_FACTOR_CODE` | 400    | Request, with two-factor on.                                                                                     |

## Deleting an account

`DeleteAccountSection` on `/account` ("מחיקת החשבון") and the page the emailed link opens, `/account/delete`. Shaped
like the copy above - an emailed single-use link to the account's own address, nothing happens until the last button -
but irreversible, so it asks one thing more: a box saying the deletion is final.

1. **`POST /api/account/delete`** `{ twoFactorCode? }` - a verified account only (open to one with documents to accept:
   a right of the person). Emails a link, valid for an hour, to the account's own address and answers `{ sentTo }`.
   Refused, before anything is counted or a code spent, for an **admin** (`ADMIN_ACCOUNT_NOT_DELETABLE`: there must
   always be somebody to run the site; the operator removes the role first) and **while the "this was not me" link of
   an address change is live** (`EMAIL_CHANGE_UNDO_PENDING`, up to 7 days: whoever holds a stolen session could
   otherwise delete the account and take that way back from the owner). The cooldown (60 s) and the two-factor code
   work as in the export.
2. **`/account/delete?token=...`** - sign-in first, the token leaves the address bar at once. It says what goes, what
   is kept and that the site does not touch the exchange, and deletes **only when the box is ticked and the button
   pressed** (a scanner that opens the link deletes nothing).
3. **`POST /api/account/delete/confirm`** `{ token }` - redeems the link for the signed-in account it was issued to
   (same address, same `sessionVersion`, one atomic `usedAt` claim, one error for every bad link:
   `INVALID_DELETE_ACCOUNT_TOKEN`), then:
   1. **The claim** - one atomic write sets the account `closing` and moves its `sessionVersion`, only if it is still
      exactly what the link was issued for (active, not an admin, the same address and sessions). Every access token
      dies on its next request, and no way in accepts an account that is not `active` (sign-in, refresh, Google,
      reset). From here the account can do nothing.
   2. **The evidence** - `ClosedAccount` gets the account id, the date and `emailFingerprint`: an HMAC of the address
      under a key derived from `ENCRYPTION_KEY` (prefixed `v1:`, so a changed scheme or a rotated key can be told from
      an old row). From an address a claim can be connected to the consents and the log
      (compute the fingerprint, find the id); the address cannot be read back from the row.
   3. **The erasure**, from the map (`account-erasure.ts`): the **bots and their exchange keys first** (the
      `Connection` rows - the keys live inside them), then every collection the map says `erase`, then the account,
      and **the readable addresses are removed from the person's entries of the security log**: every top-level text in
      their `metadata` that is shaped like an address (the old and new address of a change, its undo and a correction
      write one), whatever the action - an address nested deeper is not looked for, so an entry must not put one there -
      then the account, then **the same sweep once more** for a write that was in flight
      (a bot being started from a page that was open).
      `connections/use-cases/create.ts` also looks at its owner after writing a new bot and takes the bot back out if the owner is
      no longer `active`.
   4. The audit entry `account.delete`, the browser's cookies are cleared, and a last email says the account is gone and
      that **the site does not close positions or cancel keys at the exchange**. A mail that does not leave undoes
      nothing.
4. **`/account-deleted`** - public: the confirm page moves there first (its sign-in guard would otherwise send the
   person to sign in) and this page ends the session in the browser, only when arrived at from the deletion.

| What                                                                                                                           | Becomes of it                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| The account, its bots and exchange keys, orders, proposals, devices (sessions), every email link and short-lived sign-in state | **Erased**                                                                         |
| `consents` (what was accepted, and when) and `auditlogs` (the security log)                                                    | **Kept**, as the privacy policy says, found by an account id that now names nobody |
| `ClosedAccount`                                                                                                                | **Kept**: the id, the date and the fingerprint of the address                      |
| The address and the Google id                                                                                                  | Free again: the same person (or anyone) can register with them                     |

The erasure itself (`eraseAccountData`, `closeAccount`) refuses an account that is not `closing`, and refuses to erase by a
field the schema does not have (a filter Mongoose drops would match every row), so nothing but the claim can start it.

**Nothing is a transaction**, so every step may be run twice and a deletion that is cut off - after the claim, before
the end - is finished by **`pnpm admin:finish-deletions`** (it takes every `closing` account through the same steps; the
farewell mail is not re-sent). Such an account is already closed to everyone, and its bots are the first thing erased.
The request that was cut off answers `409 DELETION_IN_PROGRESS` (and logs `Account deletion was cut off`): the page says the
account is closed and the deletion will be completed, with no second try. Sign-in to such an account says it is suspended
(every path refuses what is not `active` with one message) - the person waits for the operator. One account that cannot
be finished does not stop the others: the script reports it, finishes the rest and exits with an error.

Audit: `account.delete_request` and `account.delete`, with `outcome: failure` and a `reason` for the refused ones
(`admin`, `email_change_undo_pending`, `two_factor_code_required`, `cooldown`, `changed_meanwhile`, `mail_failed`,
`unknown`, `wrong_user`, `used`, `expired`, `email_changed`, `sessions_ended`, `erase_failed`, or the code's own
refusal).

| Code                                                   | Status        | Where                                                                                        |
| ------------------------------------------------------ | ------------- | -------------------------------------------------------------------------------------------- |
| `INVALID_DELETE_ACCOUNT_TOKEN`                         | 400           | Confirm: the link is unknown, expired, spent, not this account's, or outdated.               |
| `DELETE_ACCOUNT_COOLDOWN`                              | 429           | Request: a link went out less than a minute ago.                                             |
| `ADMIN_ACCOUNT_NOT_DELETABLE`                          | 403           | Request and confirm: an admin.                                                               |
| `EMAIL_CHANGE_UNDO_PENDING`                            | 409           | Request and confirm: the way back of an address change is still open. The link is not spent. |
| `EMAIL_NOT_SENT`, `ACCOUNT_CHANGED`, the two 2FA codes | 503, 409, 400 | As in the export.                                                                            |

**Deploy:** new collections (`deleteaccounttokens`, `closedaccounts`) - run `pnpm db:indexes`.

**What the signal worker (stage 5) must do:** treat a connection whose owner is not `active` as nothing to trade for;
the erasure takes no notice of a signal being executed (`Connection.signalLockUntil`), so an order may be in flight
while its bot is deleted - the worker must cope with a connection that vanishes under it; and take the orders of a
deleted account into account: `Order` is erased with the account today because nothing writes
orders yet - whether trading records have to be kept is a question for the lawyer (`docs/legal.md`, "Before launch").

### The same erasure, for an address that is claimed

An account that never verified its address can be erased by someone else: whoever proves the inbox
(`docs/email-verification.md`, "An address held by an account that never verified it"). It goes through
`eraseAccountData` like a deletion - one atomic claim to `closing` first, then the bots and links, the log scrub,
the account - and what stays is the same (the consents and the log). The difference is `ClosedAccount`: **no row is
written**, because the fingerprint connects the address to the evidence of the account that had it, and an address
that was never the holder's must not connect its real owner to a stranger's consents (which hold the stranger's
address and browser). The `pre-account` kind has a test of its own: no id of any account, an expiry, and a pinned field set. Its rows hold
an address, so deleting an account takes that address out of them (`addressField` in the map - the claim link of an
address that verified meanwhile does not outlive its account); a release does not, it is the link being used.

## Limits, and what is not covered

- **`securityLog` leaves out the free-form `metadata`** of each entry: a test cannot certify what it holds (other
  addresses, reasons). Whether to include it is a question for the lawyer (`docs/legal.md`, "Before launch").
- **`securityLog` leaves out the address and the browser of each entry.** A failed sign-in, an account lock or a
  password-reset request is logged under the account it was aimed at, with the address of whoever sent it - so the
  log of a person can hold the data of a stranger who only tried the account. The person's own addresses are in
  `devices` (their sessions) and `consents`. The log itself, as events, is given.
- **Every list is capped at its newest rows** (`DEFAULT_ROW_LIMIT`, 20,000, unless the map sets less; the log is set to
  5,000) and the file says which sections were cut (`truncated`). The log because anyone can add rows to it by trying
  the account; the orders because they grow with every signal; the rest so no download is unbounded. The log is
  read by `{ actorUserId, createdAt, _id }` (an index of its own - run `pnpm db:indexes` on deploy).
- **A bot's `disabledReason`** is left out: it is free text that the signal worker may fill with exchange or server error
  text. `status` and `pauseReason` (a fixed list) say what state the bot is in. Revisit with the worker.
- **The target of a log entry** (`targetId`) is left out: for an admin acting on someone it names another person's
  account - since `feature/admin-users`, every look at a person's page is a `admin.user_view` entry with that person's
  id, and a look at the security log filtered by a person is an `admin.audit_list` entry with theirs
  (`docs/admin.md`). `targetType` stays. Revisit when an admin route changes an account.
- **If the answer is lost after the server built the file** (the connection drops mid-download), the link is spent:
  the person asks for a new one. Spending first is what makes it single-use; the page keeps the file it was given
  only against a failure of the browser's own save. Likewise a session that ends between opening the link and
  pressing the button sends the person to sign in, and the link is opened again from the email.
- **The link carries its token in the query string** (`/account/export?token=...`), like the email-change link, and
  not in a fragment: the page is behind sign-in, and the way back after signing in keeps the path and the query, not
  the fragment. It reaches the web host's access log for the hour it lives; redeeming it needs the owner's session,
  and the site sends `Referrer-Policy: no-referrer`.
- **Entries where the person is the _target_** (an admin who looked at their account, `admin.user_view`) are not in
  `securityLog`: it holds the actions the person made. Whether they must be told who looked is a question for the
  lawyer (`docs/admin.md`).
- **Data at processors** (the hosting, the mail provider, Google, the exchange) is not in the file; the privacy policy
  says who they are.
- **A snapshot.** The file is built when the button is pressed. Nothing keeps it.
- **The privacy policy text still sends people to the privacy contact** for access requests. It is not changed here
  (a word of it moves its version and asks everyone again); the lawyer's review of the three texts should mention this
  self-service route.
- **Deleting an account keeps the consents and the security log forever** until the lawyer sets the period the privacy
  policy leaves as `[תקופה - למילוי]`; removing the rows after that period is not built (stage 7, "Release conditions").
- **The link carries its token in the query string** (`/account/delete?token=...`), like the export's, and not in a
  fragment: the page is behind sign-in, and redeeming it needs the owner's session and mailbox.
- **A deletion cut off between the claim and the end** is finished by hand (`pnpm admin:finish-deletions`); nothing runs it
  on a schedule.
- **A stray row** - a link or a session written in the milliseconds after the final sweep by a request that was already
  in flight (it passed its `active` check just before the claim) - is possible. It names an account that does not exist,
  so it opens nothing, but it can hold an address or an IP and nothing erases it later: a sweep of rows whose owner is gone
  is future work. A bot cannot be left: it is checked after it is written (and the check is recorded in the log).
- **What a visitor's message leaves behind (`ContactMessage`, `addressField`).** Deleting an account removes the messages the
  account wrote and the visitor messages that carry **the address it has when it is deleted** (swept before the account goes
  and again after, so a step cut off in between is finished by `admin:finish-deletions`; both are idempotent). Not removed,
  until their 180 days run out: a visitor's message written with an **earlier address** of the account (after an address
  change), and the messages with the address of an **unverified holder** that was released for the owner of the inbox
  (`eraseAccountData` runs with no address sweep, because the address was never the holder's) - the second sweep of a
  deletion covers `userId` only. A message of an account written in the milliseconds around its deletion is checked after it
  is written, and taken back out when the account is no longer active.
- **A suspended account cannot ask for its own deletion** (every route refuses it first); the operator unsuspends it or
  deletes it by hand. There is no admin tool for that yet.
- **The log is no longer untouched:** the only change the application makes to an entry is this removal of addresses
  when its owner is deleted - an insert-only database role for `auditlogs` would stop deletions at `closing`
  (`docs/database.md`).
- **Orders and proposals:** the worker writes orders (`feature/engine-worker`) and the fan-out and the approval write proposals
  (`feature/engine-manual-api`). Both are classified field by field, so a field added later is not exported by default: `error` and
  `exchangeResponse` of an order stay out, and so does `orderWrittenAt` of a proposal. Proposals are erased with the bot and with the account.
- **The numbers of a bot** (`feature/engine-bot-numbers`, ADR-12): an order also holds the two coins of its symbol (`baseAsset`, `quoteAsset`) and every commission of its fill (`commissions.amount`, `commissions.asset`), all in the person's copy. The numbers that are made of them are computed on every read, shown to the person and to the operator, and stored nowhere.
- **The balance of a bot** (`feature/engine-bot-balance`, ADR-13): the bot's `account` also holds what the balance reader read from the person's own sub-account - the coin the bot buys with and the free amount (`account.balance.asset`, `.free`, `.readAt`) - and the reader's three stamps (`account.balanceDueAt`, `balanceClaimedAt`, `balanceFailedAt`). All six are classified in the map, are in the person's copy, are shown to the person and to the operator through the bot's numbers (the stamps never are), and go with the bot; moving the bot to another sub-account erases them with the old account.

## Tests

`personal-data-map.test.ts` (the tripwire, deletion rules included) and `data-export.routes.test.ts` (request, download,
and a "full" account whose file is scanned for every secret it holds and for another account's data).
`delete-account.routes.test.ts` (request, confirm, a "full" account erased collection by collection from the map with
another account's rows untouched, a scan of every collection for the person's secrets, address and name, the bots-first
order, a deletion that is cut off and finished, an account that moves between the checks and the claim) and, in
`connection.routes.test.ts`, a bot started while the account is being deleted. On the site: `PersonalDataSection.test.tsx`,
`DataExportPage.test.tsx`, `DeleteAccountSection.test.tsx`, `DeleteAccountPage.test.tsx` and `AccountDeletedPage.test.tsx`.

## An order that waits (`feature/engine-connectivity`, 2026-11-25)

An order whose exchange did not answer can wait for its owner. The copy of a person holds since when it waits (`heldAt`), when they renewed it (`resumedAt`) and the signal that closed it (`closedBy`); the counters and markers the worker keeps for itself (`exchangeFailures`, `attemptsAtRenewal`, `releasedAt`, `unconfirmedFrom`, `heldCheckedAt`, `outageStartedAt`, `outageWentDown`, `outageUnwatched`) are left out with the reason in the map. All of it is erased with the account like every order. `ExchangeHealth` is the platform's own state (whether an exchange answers) and holds nothing about a person. The privacy policy names what is kept (version 2026-11-25).

## The network (`feature/exchange-mainnet`, 2026-11-25)

`account.network` of a bot and `network` of an order and of a proposal (`testnet` or `mainnet`) are classified in the map as the person's own: they are in their copy, and go with the bot when it is deleted. A real-market bot is the owner's; nothing about the real exchange is kept anywhere else.

## The account check (`feature/engine-account-monitor`, 2026-12-02)

`account.lastCheckedAt` of a bot (when the daily check of its key last took the bot) is classified as the person's own: it is in their copy and goes with the bot when it is deleted. The new `pauseReason` value `key_rejected` is a value of a field that was already classified. The check stores no answer of the exchange, and the mail about a stopped bot is not kept. The privacy policy already says that the site checks the key with the exchange and what it reads (the sub-account's id and the key's permissions); how often is not in its text, and a lawyer may want it there before launch.

## The outbox of the engine's mails (`feature/engine-durable-mail`, 2026-12-03)

`MailOutbox` is one row for each mail the engine owes a person: a bot stopped for its key, a strategy switched off or back on, a refused alert (to an admin), a buy that failed for lack of dollars, an order that waits for its owner. It is classified in the map as `security-state` owned by `userId`: **not in the person's copy** (it is the delivery of a mail, not something they gave or the site decided about them) and **erased with the account** (the deletion test seeds a row for the account and for a stranger, and only the account's goes).

A row holds ids (the person, the bot, the strategy or the order), a closed kind, a closed reason where the kind has one, the moment of the event, and the delivery's own state (queued, sent or given up; the tries; the next try; the name of the last failure). It holds **no address, no display name and no rendered text**: the letter is built when it is sent, from the account as it is then. The one text it keeps is the strategy's name on a strategy kind (the operator's own text, kept so the mail says what the owner saw), and none of it is a person's. A row of a person who is gone, closing or suspended is deleted when the worker meets it; a sent or given-up row is erased by the database seven days after it was done (a TTL on `doneAt`, set on those two states only). The privacy policy does not change: the outbox is the delivery of mails it already names (the lawyer's list has it).

## The monitoring (`feature/ops-monitoring`, 2026-12-08)

`OpsHeartbeat` (when each loop of the worker last finished a pass) and `OpsProblem` (what the monitoring found wrong and whether the operator was told: kinds, counts, names of exchanges, moments) are the platform's own state and hold nothing about a person. The mails go to the admins' own addresses, read from their accounts when they are sent. The sign of life to the outside monitor is a request with no content of ours; that service sees the server's address, never a visitor's.

## The second copy of the database (`chore/backup-second-copy`, 2026-12-10)

Once a day the worker writes **every collection** of the database into one encrypted file outside Atlas (`docs/database.md`, ADR-15). It adds no collection and no field,
so nothing needs classifying; it is a copy of what the map already classifies, **sealed to a public key whose private half is not on the server**: the server can write
a copy and cannot read one. The copy is in no person's own export (it is not a collection) and is not touched by the erasure of an account.

- **An erased account stays in the copies made before the erasure until they end** - about 30 days, a lifecycle rule of the bucket (`docs/deploy.md`, 12b). The privacy
  policy says so (section "עותקי גיבוי", version 2026-12-11). This is the same kind of fact as "the consents and the security log are kept", and the lawyer's question
  is the same: whether a copy that nobody opens except to restore the whole site is enough (`docs/legal.md`, "Before launch").
- **A restore brings back an account erased after the copy was made.** The owner keeps the day of each erasure, and after a restore erases those accounts again before the
  site is opened (`docs/database.md`, "Restoring a copy"). The restore does not bring back sign-ins or single-use links (`NOT_RESTORED`), so a link that was spent, or
  a device that was signed out, after the copy cannot come back.
- **`OpsHeartbeat`** gained the value `backup` for its `loop`: the moment the last copy reached the bucket. Platform state, nothing about a person.

## The display choice (`feature/web-home-dashboard`, 2026-12-10)

`User.hideAmounts` (the eye button of the bar: the amounts of money are shown as dots, or not): the person's own display setting, **classified `yes`** - it is in
the copy of their data ("account") and erased with the account like every other field of `User`. It changes nothing a bot, an order or an exchange does. It is
kept on the account and not on the device because the web app keeps nothing on a device but the theme (rule S9). The privacy policy names it (version `2026-12-12`,
everyone asked again), and the operator's window does not show it (L8: not needed there).
