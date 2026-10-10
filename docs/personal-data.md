# Personal data: the map, and the copy a person can take

The site holds data about people, and a person has a right to a copy of it (Israeli privacy law, GDPR). This page
describes two things that belong together: **the map** - every collection and field of the database, classified -
and **the copy** - what a signed-in account can download, built from that map and nothing else.

Deleting an account (`feature/delete-account`, next) reads the same map. It is built here so that neither feature
can forget a collection, or hand out a secret, by accident.

## The map

`modules/account/data-export/personal-data-map.ts` names **every registered Mongoose model**. Each is one of:

| Kind             | Meaning                                                                                                                  | In the copy?           |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------- |
| `person`         | Rows about one person, found by one field (`ownedBy`). **Every field is classified:** given back, or kept out - and why. | The fields that say so |
| `security-state` | Short-lived sign-in state (a challenge, a grant) that lasts minutes and holds nothing about the person.                  | No                     |
| `operator`       | The operator's own content: strategies, guides, signals. May point at an account only as its author (`authoredBy`).      | No                     |

Nothing is exported unless the map says so. `personal-data-map.test.ts` walks the registered models and **fails** for:

- a model that is not in the map, or a map entry for a model that no longer exists;
- a field of a `person` collection that is not classified, or a rule that matches no field;
- an exported field that the schema hides by default (`select: false` - by convention, where the secrets are);
- an exported field that is not **one value** - a subdocument, a list of them, or a free-form (`Mixed`) object: the
  projection would hand out everything under it, children the map never looked at included. Export the leaves;
- an exported path whose name looks like a credential (`hash`, `secret`, `password`, `key`, `token`, `salt`,
  `seed`, `otp`, `recovery`, `cookie`, ...), whatever the table says - a backstop, the classification is the control;
- a `not exported` rule without a reason;
- a pointer to an account in an `operator` collection other than its author.

**Adding a model or a field:** classify it in the map in the same change. When in doubt, keep it out. The test tells you
what is missing. The check itself (`problemsOf` in the test) is exercised against synthetic schemas, one mistake each,
so a hole in it shows as a failing test and not as a leak.

## What the copy holds

One JSON file, English keys, with a Hebrew note at the top (`about`) saying what it is and what it leaves out. The
sections are always all there, empty when there is nothing, and `truncated` lists the sections that hold only the
newest rows (empty for nearly everyone):

| Section       | From                                                  | Notes                                                                                                                                                          |
| ------------- | ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `account`     | `users`                                               | Email, name, role, status, the Google id (an identifier, not a credential), versions of the documents accepted, dates; and `hasPassword`.                      |
| `bots`        | `connections`                                         | Each bot with its strategy's key and name, its exchange sub-account (label, reference, uid, permissions, state). **No key or secret.**                         |
| `orders`      | `orders`                                              | Every field of an order the person can use. Not the diagnostic text, nor the exchange's raw reply.                                                             |
| `consents`    | `consents`                                            | What was accepted, which version, from where (the evidence).                                                                                                   |
| `devices`     | `refreshsessions`                                     | When, from which address and browser, until when. Not the tokens.                                                                                              |
| `securityLog` | `auditlogs` where the person **is the actor**         | Action, target type, outcome, time. **Not the target's id, the free-form `metadata`, nor the address and browser** (see the limits). The newest 5,000 entries. |
| `emailLinks`  | the four email-link collections, and the export's own | Which links were sent (`kind`), to which address, when, until when, and whether used. Not the stored form of the link.                                         |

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
  read by `{ actorUserId, createdAt }` (an index of its own - run `pnpm db:indexes` on deploy).
- **A bot's `disabledReason`** is left out: it is free text that the signal worker may fill with exchange or server error
  text. `status` and `pauseReason` (a fixed list) say what state the bot is in. Revisit with the worker.
- **The target of a log entry** (`targetId`) is left out: for an admin acting on someone it names another person's
  account. `targetType` stays. Revisit when admin routes act on accounts.
- **If the answer is lost after the server built the file** (the connection drops mid-download), the link is spent:
  the person asks for a new one. Spending first is what makes it single-use; the page keeps the file it was given
  only against a failure of the browser's own save. Likewise a session that ends between opening the link and
  pressing the button sends the person to sign in, and the link is opened again from the email.
- **The link carries its token in the query string** (`/account/export?token=...`), like the email-change link, and
  not in a fragment: the page is behind sign-in, and the way back after signing in keeps the path and the query, not
  the fragment. It reaches the web host's access log for the hour it lives; redeeming it needs the owner's session,
  and the site sends `Referrer-Policy: no-referrer`.
- **Entries where the person is the _target_** (an admin acting on their account) are not in `securityLog`: it holds the
  actions the person made.
- **Data at processors** (the hosting, the mail provider, Google, the exchange) is not in the file; the privacy policy
  says who they are.
- **A snapshot.** The file is built when the button is pressed. Nothing keeps it.
- **The privacy policy text still sends people to the privacy contact** for access requests. It is not changed here
  (a word of it moves its version and asks everyone again); the lawyer's review of the three texts should mention this
  self-service route.
- **Orders:** the model exists and nothing writes it yet (the signal worker). The map classifies it now so the worker
  cannot add a field that is exported by default - revisit `error` and `exchangeResponse` with it.

## Tests

`personal-data-map.test.ts` (the tripwire) and `data-export.routes.test.ts` (request, download, and a "full" account
whose file is scanned for every secret it holds and for another account's data). On the site: `PersonalDataSection.test.tsx`
and `DataExportPage.test.tsx`.
