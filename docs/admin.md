# The operator's window: people

Where the operator looks at the people who have an account, to answer "I got no email" or "my bot does not
work" without opening the database. **Read only**: nothing here changes anyone. (Suspending a person, and the
rest of the window - the security log, the consents report - are separate features, see
[roadmap](roadmap.md), stage 2.)

## Who may use it

An admin **with two-factor on** who has accepted the documents in force. Nothing in the product makes an admin
(`pnpm admin:grant -- <email>`), and `requireRole('admin')` also needs `twoFactorEnabled`, so an admin without it
is refused with `403 TWO_FACTOR_REQUIRED` - the web app shows `TwoFactorNeededPage` and does not even ask.
The router is mounted behind `requireProductAuth` (verified email, documents accepted), like the other admin
routes.

## Routes

| Route                      | What                                                                                                          |
| -------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `GET /api/admin/users`     | A page of 50 people, newest first. `?q=` (start of an address, or a whole id), `?status=`, `?cursor=`.        |
| `GET /api/admin/users/:id` | One person: the account, the consents, the bots and the 50 latest security events. `404 NOT_FOUND` otherwise. |
| `/admin/users` (web)       | The list: a search (submit, not as you type), a status filter, "load more".                                   |
| `/admin/users/:id` (web)   | The person's page.                                                                                            |

The list answers `{ users, nextCursor }`; the cursor is the id of the last person, and the next page is what is
older than it. A person has `{ id, email, displayName, role, status, emailVerified, twoFactorEnabled, signIn:
{ password, google }, termsVersion, privacyVersion, legalCurrent, botCount, createdAt, lastLoginAt }`;
`legalCurrent` is "both documents accepted in the version in force" - when it is false the product is closed to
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

Every request writes to the security log, under the **admin's** account:

| Action             | When               | Notes                                                                                                                                                                                             |
| ------------------ | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `admin.users_list` | each list request  | `metadata: { searched, status, returned }`. **What was typed is not recorded**: it is somebody's address, and the log is kept.                                                                    |
| `admin.user_view`  | each person's page | `targetType: 'user'`, `targetId: <the person>`. A miss is a `failure` with `reason: not_found`. A miss on text that is not an id keeps no `targetId` (it would be whatever was typed in the URL). |

The pages say so. The record is written fire-and-forget like the rest of the log (a failed write is logged as an
error, never thrown). Because `targetId` now names another person, the personal-data map keeps it out of an
admin's own copy and says why (`AuditLog.targetId`); whether the person should be told who looked at their
account is a question for the lawyer (below).

## Other rules

- **Query strings are parsed by `parseQuery`** (`platform/http/validate.ts`): `.strict()` schema, a parameter
  given twice or `?q[$ne]=x` is `400 VALIDATION_ERROR`. Express 5 makes `req.query` read-only, so it returns the
  typed result instead of replacing it.
- **The search is a literal.** `q` is trimmed, lower-cased, regex-escaped and anchored to the start of the
  address, so it uses the index and a pattern matches nothing it should not. A `q` that is a whole id also finds
  that account.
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
- **The cursor is the id**, so "newest" is the order accounts were created in, not the last sign-in.
- **The events include entries made about the account by someone else**: a failed sign-in or a reset request is
  logged under the account it was aimed at, with the address of whoever sent it. That is what a security log is
  for - but it is another person's address on this page.
- **No rate limit of its own** (only the global one): an admin account that is taken over could page through
  every person. Two-factor on every admin is the protection; a limit and an alert on `admin.users_list` volume
  belong to "Ready for real money" (stage 7).

## For the lawyer (also in [roadmap](roadmap.md), "Before launch")

- Who may see a person's data, and what the privacy policy must say about it.
- How long the record of an admin's views is kept, and whether the person must be told who looked at their
  account (today they are not; the map keeps it out of their copy).
