# Legal documents and consent

The site has three documents: the **terms of use**, the **privacy policy** and the **risk disclosure**. Each is
versioned, and every acceptance is recorded, in the database, as evidence. The API enforces it - the site only
collects the answer.

> **The texts are drafts.** They were written to be reviewed by a lawyer ("טיוטה לבדיקת עורך דין" is shown above
> each one), for an audience in Israel and abroad (Israeli privacy law and the GDPR). Nothing here is legal
> advice. What must happen before the first real user is in [Before launch](#before-launch).

## What a person accepts, and when

| Document        | Accepted                                    | How it is asked                                                    |
| --------------- | ------------------------------------------- | ------------------------------------------------------------------ |
| Terms of use    | Once per account, again when its text moves | One box at registration; `/legal/accept` for Google and for a move |
| Privacy policy  | Once per account, again when its text moves | The same box                                                       |
| Risk disclosure | **For every bot**, at the moment it starts  | A box above the button of the start form                           |

The box at registration also states that the person is 18 or older.

## Versions

A version is **the date a text took effect** (`2026-10-10`). The version in force for each document is one constant,
`CURRENT_LEGAL_VERSIONS` in `packages/shared/src/domain/legal.ts`. The API refuses anything else, and the site shows
the text of exactly that version.

The text itself is data in `apps/web/src/legal/` (`terms.ts`, `privacy.ts`, `risk.ts`), rendered by the site.

**Changing a document** (a word counts):

1. Edit the text.
2. Move its version in `CURRENT_LEGAL_VERSIONS` to today's date.
3. Add an entry for the new version to `PUBLISHED` in `apps/web/src/legal/documents.test.ts` (the test prints the
   fingerprint to paste). **Never edit an entry that was published**: people accepted exactly that text.
4. Every account is asked again at its next sign-in (terms and privacy), and every new bot asks for the risk
   disclosure again. Bots that already run are not stopped or asked (see [Before launch](#before-launch)).

The gate itself has a tripwire too (`modules/legal/legal-gate.test.ts`): every router mounted in `app.ts` and every
route of the connections router is listed there as open or closed, so a new one fails until someone decides. A router
mounted with `requireVerifiedAuth` instead of `requireProductAuth` would otherwise be open to everyone, silently.

`PUBLISHED` is a tripwire, not a lock: a text changed without a new version fails `pnpm verify`, but someone who edits
the pinned fingerprint instead of adding an entry would pass. Review that file like the text itself.

While any text has a `[bracketed placeholder]` in it, the draft notice (`DRAFT_NOTICE` in
`apps/web/src/legal/documents.ts`) cannot be removed - a test fails.

## What is recorded

`consents` (`modules/legal/consent.model.ts`) - **append-only**, nothing in the application updates or deletes a row
(not when a newer version is accepted, not when a bot is deleted):

| Field                                    | Meaning                                                                                                                                                                                                  |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `userId`                                 | Who.                                                                                                                                                                                                     |
| `document`, `version`                    | What was accepted: `terms`, `privacy` or `risk`, and the version that was on screen.                                                                                                                     |
| `via`                                    | `register`, `accept` (the accept screen) or `bot_start`.                                                                                                                                                 |
| `connectionId`, `strategyId`, `exchange` | Only for `risk`: the bot it was accepted for (the connection - the user's bot, **not** `connections.botId`, which is the strategy), the strategy it runs and the exchange. Kept when the bot is deleted. |
| `ip`, `userAgent`                        | From the request, clipped to the column size - a long header never stops an acceptance.                                                                                                                  |
| `createdAt`                              | When.                                                                                                                                                                                                    |

`ip` is as trustworthy as `req.ip`: the API trusts exactly one proxy (`trust proxy 1`), so behind anything else the
header is forgeable and so is this field.

A unique index on `(userId, document, version, connectionId)` makes the same acceptance twice (a double click, two tabs)
one row. Run `pnpm db:indexes` on deploy, like the other indexes.

The account also remembers the version of each account document it accepted last (`termsVersion`,
`privacyVersion`). That is what the gate reads on every request - it costs no extra query - and it is always written
**after** the rows. The account is never open without proof:

- **Registration** writes the rows under the id the account is about to get, then creates the account WITH its flags in
  one write. A failure to write the proof creates no account (the form is simply sent again); the one cost is a row for
  an account that was never made, when the unique index on the address then loses a race.
- **`/legal/accept`** writes the rows, then the flags. If the second write fails the account stays closed and the person
  is asked again.

The risk disclosure leaves no flag on the account. A row can exist for a bot that was never saved: the proof is
written after the key is verified and after the sub-account was seen to be free, but before the bot is stored, so a
start that fails in between (a race on the same sub-account) leaves the record of a click that did happen.

## Rules

| Rule                                                                                                                                      | Why                                                                                                |
| ----------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| The server decides. A route that needs the documents answers `403 LEGAL_CONSENT_REQUIRED` without them.                                   | The site can be bypassed; the API cannot.                                                          |
| The request carries **the versions the person saw**, not "the latest". Anything but the version in force is `409 LEGAL_VERSION_OUTDATED`. | A page that was open while a text changed must not record an acceptance of a text it never showed. |
| Registration checks the versions **before** it looks anything up or creates anything.                                                     | An old page creates no account.                                                                    |
| Starting a bot checks the risk version **before the key leaves for the exchange**.                                                        | A request that cannot succeed never sends the key anywhere.                                        |
| Evidence first, flag second; risk proof before the bot is saved.                                                                          | No acceptance without a row to show for it.                                                        |
| Accepting is idempotent.                                                                                                                  | Double clicks and retries are harmless.                                                            |
| A version that is **newer** than the one in force is not an acceptance either (equality, not "at least").                                 | A version nobody published says nothing about any text.                                            |

## API

| Route / body                       | What changed                                                                                                                                           |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /api/auth/register`          | The body needs `legal: { terms, privacy }` (versions). The evidence is written under the new account's id, then the account is created with its flags. |
| `POST /api/legal/accept`           | `{ terms, privacy }`, signed in (a verified email is **not** needed). Answers `{ user }` with `legalPending: []`.                                      |
| `POST /api/connections`            | The body needs `riskAccepted` (the risk version). Moving a bot to another account, pausing or resuming it ask for nothing.                             |
| `GET /api/auth/me`, login, refresh | The user carries `legalPending`: the account documents still to accept (`[]` when open).                                                               |

**Closed without the documents** (`403 LEGAL_CONSENT_REQUIRED`, after the verified-email check): `/api/bots`,
`/api/guides`, `/api/guide-images` and every `/api/admin/*` route - and, under `/api/connections`, **what starts a bot
or changes where it trades**: start, turning a bot back on (`PATCH /:id/status` with `active`), checking or replacing a
key, moving it to another account.
**Always open:** `/api/auth/*`, `/api/account/*`, `/api/legal/*`, `/health` - and, under `/api/connections`, **what
shows or stops a bot**: list, get, rename, pause (`PATCH /:id/status` with `paused`) and delete. Whoever declines new
terms must still be able to stop what runs for them; a person locked out of that could only revoke the key at the
exchange.

A brand-new Google account has accepted nothing (`docs/google-oauth.md`): it is created, signed in and closed until it
passes the accept screen.

| Code                     | Status | Where                                                                    |
| ------------------------ | ------ | ------------------------------------------------------------------------ |
| `LEGAL_VERSION_OUTDATED` | 409    | Register, accept, start a bot: the version sent is not the one in force. |
| `LEGAL_CONSENT_REQUIRED` | 403    | Every closed route above.                                                |

An audit entry `legal.accept` is written when rows were written for the account documents (with `via` and the versions) - a replay of what is already on record is not an event.

## The site

| Where                               | What                                                                                                                                                                                                                                                         |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/legal/terms`, `/privacy`, `/risk` | Open to everyone; linked from the footer of every page.                                                                                                                                                                                                      |
| `/register`                         | One `Checkbox` for terms, privacy and being 18+; the links open in another tab so the form keeps its values.                                                                                                                                                 |
| `/legal/accept`                     | The one signed-in page open to an account with documents to accept; sends on to where the person was going.                                                                                                                                                  |
| Start-a-bot form                    | A box for the risk disclosure, above the button; `AccountForm` takes `requireRisk`.                                                                                                                                                                          |
| Guards                              | `RequireVerified`, `RequireAdmin`, `RequireAccepted` (`/verify-email`) and `RequireGuest` send an account with `legalPending` to `/legal/accept`. `/bots` and `/account` use `RequireVerified allowUnacceptedLegal`: they stay open, as the API leaves them. |

The web is a little stricter than the API for two pages: `/account/add-password` (where a brand-new Google account
lands) and `/account/confirm-email` (a link from an email) ask for the documents first and bring the person back; the
API would serve both. `/account` itself, and `/bots`, are open.

A `LEGAL_CONSENT_REQUIRED` that still reaches a page (a text changed while it was open) is handled by
`useRedirectOnEmailNotVerified`: it asks who is signed in again and goes to the accept screen.

## Looking at the evidence

The operator sees both checks below as counts, without the shell: `/admin/consents` shows how many accounts accepted the
version in force of each document, how many bots run under an older risk disclosure or none, and the number of accounts
that remember a version with no row to show for it (must be 0) - `docs/admin.md`, "The consents report". The queries
below are what to run to see WHICH.

```js
// Accounts that say they accepted a version but have no row for it (should be none) - the same check as the
// consents report's "evidence" count (accounts being deleted are left out). Change 'terms' to 'privacy' (and
// termsVersion to privacyVersion) for the other document: an account is listed once per document it lacks proof for.
db.users.aggregate([
  { $match: { status: { $ne: 'closing' }, termsVersion: { $type: 'string' } } },
  {
    $lookup: {
      from: 'consents',
      let: { u: '$_id', v: '$termsVersion' },
      pipeline: [
        {
          $match: {
            $expr: {
              $and: [
                { $eq: ['$userId', '$$u'] },
                { $eq: ['$document', 'terms'] },
                { $eq: ['$version', '$$v'] },
              ],
            },
          },
        },
      ],
      as: 'rows',
    },
  },
  { $match: { rows: { $size: 0 } } },
]);

// Bots without the proof of their risk disclosure (should be none started after this feature):
db.connections.aggregate([
  { $lookup: { from: 'consents', localField: '_id', foreignField: 'connectionId', as: 'proof' } },
  { $match: { proof: { $size: 0 } } },
]);

// Everything one person agreed to, in order:
db.consents.find({ userId: ObjectId('...') }).sort({ createdAt: 1 });
```

## Before launch

None of this is code, and none of it is decided here. It is the operator's to close with a lawyer before the first
real user (`docs/roadmap.md`):

- A lawyer reviews the three texts and fills the `[placeholders]` (the operator's name, address and privacy contact,
  the retention periods, the limit of liability, the court). **Filled on 2026-12-09** (`chore/server-first-run`, privacy version
  `2026-12-09`, everyone asked again): the hosting provider (Amazon Web Services, Lightsail), the database provider (MongoDB Atlas),
  the mail provider (Amazon SES) and the region (Frankfurt), once the accounts existed and the facts were true (iron rule H1). Still
  blank: the provider of the inbox the operator answers from, and the transfer mechanism, which is the lawyer's.
- **Cloudflare's bot check (2026-12-10, `feature/forms-turnstile`, privacy version `2026-12-10`, everyone asked again):** the policy names
  Cloudflare, Inc. (Turnstile) on the registration, the password-reset request and the visitor's contact form: what it receives (the visitor's
  address and browser details), the purpose, that Cloudflare also uses it to improve its detection, and that the site keeps no result of it. It
  does **not** say the check uses no cookies or storage, because that was not verified. For the lawyer: whether the check may be treated as
  strictly necessary (no consent banner, the user's decision), the transfer mechanism for Cloudflare, and what its script stores in the browser.
  `docs/bot-check.md`.
- **The display choice (2026-12-10, `feature/web-home-dashboard`, privacy version `2026-12-12`, everyone asked again):** one clause in the bullet "פרטי חשבון": whether the person chose to hide the amounts of their money on the pages of the site (the eye button of the bar) - it affects only what is shown to them, and it is kept on the account so that it follows them to every device. The theme's line ("נשמרת בדפדפן שלכם בלבד") is unchanged: the site still keeps nothing on a device but the theme. The version is a day after `2026-12-11` (the copy of the database took it a day ahead of its date), so two policies never share a version (`documents.test.ts` holds the fingerprint).
- **The second copy of the database (2026-12-10, `chore/backup-second-copy`, privacy version `2026-12-11`, everyone asked again; `2026-12-10` may already have been
  published to the running server, so the version moved a day):** a new section "עותקי גיבוי" (a daily encrypted copy of the whole database, outside Atlas, in Amazon S3 in
  Frankfurt, that the server cannot read, deleted about 30 days after it is made, and that an erased account stays in the copies made before it until then), Amazon S3 among
  the providers, a pointer from the retention section. It says nothing about a restore having been tried (none has). Blank, for the lawyer: how long Atlas keeps its own
  snapshots, and what is done about an account erased after the copy that a restore is made from. `docs/database.md`, ADR-15.
- **Licensing:** whether a service that copies trading signals into other people's accounts is a regulated activity -
  portfolio management (Israel Securities Authority), a financial-asset service provider (Capital Market Authority),
  MiCA if there are users in the EU. The texts say "no advice" and "no custody"; they do not answer this.
- **Database registration** under the Israeli privacy law (after amendment 13).
- **The operator is an individual** today. Whether to set up a company before real users is the operator's decision,
  with a lawyer or an accountant.
- **Retention after an account closes.** Account deletion now exists (`docs/personal-data.md`, "Deleting an account"): it
  erases the account, its bots and keys, and keeps the `consents` and the security log **with no end date** - the policy
  says `[תקופה - למילוי]`. The lawyer sets the period (and removing the rows after it is stage 7 work), and decides:
  whether the kept log may hold the address and browser of each entry, and the **exchange sub-account ids** of a bot
  switch (deleting an account removes the readable email addresses from the log but keeps those ids, and the application
  now updates the log in that one way); whether the **fingerprint of the address**
  (`ClosedAccount`, an HMAC kept to connect a later claim to the evidence) is acceptable or the evidence should be kept
  with no such connection; and whether **trading records** (`orders`, erased with the account today because nothing
  writes them yet) have to be kept for tax or other law once the signal worker exists.
- **Self-service export and deletion.** Both exist (`docs/personal-data.md`); the policy text still points to the
  privacy contact for them. The lawyer should have the policy mention them, and decide whether the free-form `metadata`
  of the audit log belongs in the copy. The site does not close positions or cancel exchange keys when an account is
  deleted - the texts say so, and a lawyer should confirm that wording.
- **The contact topic "נגישות"** (2026-11-18, `feature/web-design-help-contact`, the user's decision). A message about
  accessibility is logged like every message: the security log keeps its entry (the topic, the sender's account id or a
  visitor's IP and browser) after the account closes, with no end date - and a person who writes under that topic may be
  telling the operator something about a disability, which the privacy law treats as sensitive. The user chose to keep the
  topic in the log as it is; the lawyer decides whether the entry should hold the topic at all, and for how long (the policy
  already says that the log records the topic, so no text changed).
- **The signal worker** (not built yet) must decide whether a bot of an account that never accepts a new text keeps
  trading. Today nothing stops it: only starting, resuming and moving are closed.
- **Running bots when the risk text changes.** A new risk version is asked only when the next bot starts. Whether a
  bot that already runs should be paused until its owner accepts the new text is open. The operator's consents report
  now counts them (`bots.running`: under the version in force, an older one, or none on record); it does not act.
- **Messages to the operator** (the contact form, `docs/admin.md`, "The inbox"). A visitor's message expires after
  `CONTACT_VISITOR_MESSAGE_DAYS` (180) days and an account's goes with the account. The privacy policy names them since
  2026-10-15 (what a message holds, who reads it, what the log keeps, the purpose, the retention) and the form says the
  same under the text. **Since 2026-11-21 it names the conversation** that follows a message of an account (`docs/admin.md`,
  "The conversation"): what it keeps (the person's messages, the support's answers, when each was written and when the person
  last opened it), that the answers are signed "התמיכה" and who of the staff wrote each is kept for security and not shown,
  that the log keeps no text, that it is kept with the account and erased with it, and that an answer inside the site is not
  sent by mail. That version moved the policy, so every account is asked to accept it again. **Since 2026-11-24 it also names the mode of a bot and the proposals a manual bot is offered** (the act, the symbol, the alert's price, when, what became of it and when the person decided; the log keeps that a decision was made, on which bot and in which direction, and no symbol or price; erased with the bot and the account); that version moved the policy again. **Since 2026-11-25 it also names an order that waits while its exchange does not answer** (since when it waits, whether the person renewed it or gave it up or a newer signal closed it, and when; the log keeps that it started to wait and the person's decision, on which bot and in which direction, and no symbol or price); that version moved the policy again. **Since 2026-12-05 it also names the numbers of a bot** (what they are made of: the confirmed orders, their quantities, amounts and commissions and the coins of the symbol; that they are computed on every read and not stored; that the operator sees them, and that every look of the operator is written to the security log with who looked and at whom, and not the numbers), **the balance of a bot** (read from the exchange after an order of the bot that may have changed it and once a day, and again an hour after a failed try: the coin it buys with, the free amount, when it was read and when a try last failed; shown to the person and to the operator; erased with the bot - added to the same version on the same day, before it was published) **and that an order also waits when the exchange refused the bot's key**; that version moved the policy again. The lawyer confirms the wording, and whether an automatic order and an approved proposal differ for licensing (`docs/engine.md`, "Open for the user and the lawyer"). The lawyer decides whether
  keeping the name of the staff member out of the person's copy is right under the right of access. The lawyer confirms the wording and the legal basis (the policy brackets it), sets the retention,
  and decides whether the operator may reply to an address nobody verified. **When backups are turned on (stage 7)** the
  retention sentences must say how long a backup copy of an expired message lives, or the policy would promise a deletion
  the backups do not make. Deleting one visitor's message before its days run out is done by hand in the database
  today (the inbox has no button for it).
- **The words of the public pages** (`apps/web/src/home/content.ts` for the home page, `help/content.ts` for the help page).
  Both are drafts. The notice that stood on top of them (one text and one switch, `src/notice.ts`) was switched off on 2026-12-10 by
  the owner's decision, before the lawyer approved the words; the legal documents keep their own draft notice (`DRAFT_NOTICE`, another
  switch), so the words that need the lawyer are still marked as drafts where they are read. They say what the site does today, and "is meant to"
  where the engine does not trade yet; a test pins that they promise no result, carry no figure and name no price (free or paid is
  undecided). The home page's box with the risk disclosure's own summary under the sign-up button was taken off on 2026-12-10 (the owner);
  the risk stays in the facts of that page, in the footer's link and in the document accepted at registration. The lawyer should
  confirm that this is enough and that the lead sentence ("a signal that is meant to be carried out in your own sub-account") is
  acceptable for a service that copies signals.
- **The character and the artwork** (`docs/design.md`, "The character"). The site's mascot, a green candle, is original artwork
  drawn for this project with an AI tool. The lawyer says who holds the rights in such artwork, whether it can be registered
  as a mark if it becomes the logo, and whether a trading service may show a character at all, given that it is kept away
  from risk, money and law and never reacts to a gain or a loss (the "gamification" of trading apps has drawn criticism from
  regulators; this is not legal advice).
