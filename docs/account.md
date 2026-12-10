# Account

The signed-in user manages their own account: the name, the email, the password, and the devices
signed in to it, one by one. Every route is for the account the session belongs to - there is no id in any path - and
every one needs a verified email, like the rest of the product.

| Route                                | Does                                                                                                                                                                                  |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/account`                   | The user, how the account can sign in, backup codes left, and the address a change waits on: `{ user, signIn: { password, google }, backupCodesLeft, pendingEmail }`. Never the hash. |
| `PATCH /api/account`                 | `{ displayName }` - the same rule as registration (2-80 characters, trimmed).                                                                                                         |
| `POST /api/account/email`            | `{ newEmail, currentPassword, twoFactorCode? }` - emails a link to the NEW address; nothing changes yet.                                                                              |
| `POST /api/account/email/confirm`    | `{ token }` - redeems that link: the address changes, every session ends. See "Changing the email".                                                                                   |
| `POST /api/account/password`         | `{ currentPassword, newPassword }` - see below.                                                                                                                                       |
| `POST /api/account/password/add`     | `{ newPassword }` - a Google-only account's first password; needs a grant. See "Google-only accounts".                                                                                |
| `GET /api/auth/google/add-password`  | Starts the Google round trip that issues the grant (a full-page navigation). `docs/google-oauth.md`.                                                                                  |
| `POST /api/auth/sign-out-others`     | `{}` - ends every other session of the account. Under `/api/auth`, see below.                                                                                                         |
| `GET /api/auth/sessions`             | The devices signed in: `{ devices: [{ id, current, browser, os, ip, lastActiveAt }] }`. Under `/api/auth`, see "Devices".                                                             |
| `POST /api/auth/sessions/end`        | `{ id }` - ends one other device. See "Devices".                                                                                                                                      |
| `POST /api/account/2fa/setup`        | `{ currentPassword }` - start turning two-factor on. See `docs/two-factor.md`.                                                                                                        |
| `POST /api/account/2fa/enable`       | `{ code }` - the first code from the app turns it on, ends every other session, returns 10 backup codes.                                                                              |
| `POST /api/account/2fa/backup-codes` | `{ currentPassword, code }` - a new set of 10 backup codes; the old set stops working. No sessions end.                                                                               |
| `POST /api/account/2fa/disable`      | `{ currentPassword, code }` - turns it off and ends every other session.                                                                                                              |

Bodies are JSON only (`415` otherwise) and strict: a field the route does not name is a `400`, so a
`role` slipped into the rename changes nothing.

## Changing the password

1. The current password is checked first. A wrong one answers `400 INCORRECT_PASSWORD` - deliberately
   not a `401`, which the web app reads as "your session is gone" - and counts against the lock (below).
2. The new password must meet the policy (10-128 characters, not only whitespace), must differ from the
   current one, and must not contain the account's email address. All of that is checked before the
   current password is, except the email rule, which needs the account and so comes right after it.
   An account with **two-factor on** also sends `twoFactorCode` (`400 TWO_FACTOR_CODE_REQUIRED` when it is
   missing, asked before anything is counted). The code is checked **after** the password and the
   address rule, so a wrong password or a new password the rules refuse never burns a code
   (`docs/two-factor.md`).
3. One write sets the new password hash and `$inc`s `sessionVersion`, filtered on the account still
   being `active` **and still having the password hash that was checked** (the new hash is computed in
   between). A reset or a second change that landed meanwhile is never overwritten: it answers
   `409 ACCOUNT_CHANGED`.
4. Every refresh session of the account is revoked, a pending reset link is deleted, and **this
   browser gets a fresh session** (new cookies in the same response) - so whoever changed the password
   stays signed in here and nowhere else. The access tokens that were out die at once, through `sv`
   (`docs/password-reset.md`, "Sessions").
5. The owner is emailed that the password changed (the same message the reset sends). The answer does
   not wait for it, and a mail outage does not undo the change.

### Lock

A wrong current password counts against the **same** counter as a wrong password at the login page
(`auth/password/lockout.ts`): 5 failures lock the account for 15 minutes, for both. So a stolen session is no
faster at guessing the password than a stranger at the login page. While locked, the change answers
`429 ACCOUNT_LOCKED`, even with the right password.

**The attempt is claimed before the password is looked at** (`claimPasswordAttempt`). One atomic
update counts it, and when the count reaches 5 it sets the lock in the same write; an account that is
already locked is refused by that very update. Guesses sent at the same moment - from many addresses,
since each is limited to 10 per 15 minutes - each take their own number, so exactly 5 of them are ever
checked and the rest are `429`. (The count used to be written after the check, which let every guess
already in flight be checked.)

Because the attempt is counted on the way in, **a right password must forgive it**
(`clearFailedPasswords`): the change clears the count and the lock as soon as the current password
is proven, before the new one is judged, so a new password the rules refuse is not a guess at the old
one. The login page does the same, and does it also for a suspended account that proves its password.
A request that dies between the claim and the check leaves the attempt counted - the safe way round.

Two consequences, both known and accepted:

- **A short lock for the owner.** When the count is already 4 or more (also after a lock has run out),
  the claim of even a right password sets a fresh lock, which stays until the clear lands - about the
  time one password check takes. A second request for that account in that window (a double submit,
  a second tab) gets `429`; if the clear itself fails, the lock stands for its 15 minutes. It fails
  closed.
- **The owner's success forgives guesses in flight.** The clear is unconditional, so a right password
  that is being checked at the same moment as an attacker's guesses wipes the ones already counted:
  about 4 extra guesses claimed before it, then a fresh allowance of 5. The attacker cannot trigger or
  time the owner's sign-in, and the per-account cap holds across addresses.

The count is **not** reset when a lock runs out: the first wrong guess after it locks again, so a
guesser gets one try per 15 minutes rather than five. (A person who mistypes once after a lock waits
another 15 minutes; a successful sign-in clears everything.)

## Changing the email

Two steps, and the address does not move in the first.

1. `POST /api/account/email` `{ newEmail, currentPassword, twoFactorCode? }`. The same proof as a
   password change, in the same order: the code is asked for first (`TWO_FACTOR_CODE_REQUIRED`, nothing
   counted), then the current password on the login lock (claimed BEFORE it is looked at - see "Lock"),
   then the checks that need no code (the address is not the account's own, nobody else has it), then
   the 60-second cooldown as one atomic claim, and only then the second factor - so a code is spent only
   on a request that can go through, and of two requests at the same moment the loser has spent none. A
   refused code, or a mail that did not leave, gives the claim back. The link goes to the **new** address
   and names no other address and no name: whoever types an address into the form may not own it, and
   that mail (any verified account can have it sent to any address) must carry nothing of the account. The answer is
   `{ pendingEmail }`; the account is untouched and every session keeps working.
2. `POST /api/account/email/confirm` `{ token }`, from `/account/confirm-email?token=...`. One atomic
   write sets the new address, `emailVerified: true` (the link proved the inbox) and `$inc`s
   `sessionVersion`, only if the account still has the address and the version it had when the link was
   asked for. Then every session is revoked and this browser gets a fresh one, like a password change.
   Every link asked for under the old address - verification, password reset, a further change - is
   deleted, and the old address is told (below).

| Rule                                                                 | Why                                                                                                                                                                                                   |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The link is redeemed only by the signed-in account it was issued to. | Proving you can read an inbox is not enough: otherwise someone could ask for _your_ address on their account and have you finish it.                                                                  |
| It is tied to the old address and to `sessionVersion`.               | A password change, a reset, turning two-factor on or off, or another change in between ends the sessions - and the link with them.                                                                    |
| One link per account; each works once; it expires in 60 minutes.     | Asking again deletes the older link. Short on purpose, like the reset link: this one moves the account's address.                                                                                     |
| Only the SHA-256 of the token is stored.                             | A database leak does not hand out valid links.                                                                                                                                                        |
| One error for every bad link (`INVALID_EMAIL_CHANGE_TOKEN`).         | Unknown, expired, used, another account's, from before the sessions ended: no oracle for which tokens exist.                                                                                          |
| 60 s cooldown per account (an atomic claim on `emailChangeSentAt`).  | No mail-bombing through the form; two requests at the same moment cannot both send. The claim is made before the code is looked at, and given back if the code is refused or the mail cannot be sent. |
| The unique index on `email` has the last word.                       | The address may be taken between the request and the link: `EMAIL_TAKEN` (409), said plainly - the person asked for it with their password.                                                           |

**The address is asked for with its owner's password, so `EMAIL_TAKEN` is not an oracle for strangers** -
registration already answers the same code. Case and spaces are read as registration reads them.

**Who is told.** The new address gets the link. When the change goes through, the **old** address gets a
mail naming the new one with the way back - the "this was not me" link, see "If the change was not
yours" below, and never the confirm link - and only when that address was verified (an unverified one may
be a typo that belongs to a stranger, so it gets no mail and no undo link either). It is
fire-and-forget after the audit record, like the password-changed mail. A mailer that cannot send the
link answers `503 EMAIL_NOT_SENT` and keeps nothing: the person asks again at once.

**Who may.** Only an account with a password: a Google-only account is refused with `NO_PASSWORD` and
adds one first ("Google-only accounts" below) - the page says so, and the add-password flow is the same
one a new Google registration is offered. The Google link survives the change: identity is Google's
`sub`, never the address (`docs/google-oauth.md`). The routes are in the verified area like the rest of
this page (see "Not covered yet").

**If something dies in the middle.** At the request: a refused code, a failed link write or a mail
that did not leave gives the cooldown claim back (and removes the link that request made - the older
link was already replaced by it, so a failed ask leaves none). With two-factor on, a mail that did not
leave costs the code that was accepted: the next one from the app (a backup code is gone for good). At the
redemption: a write that **throws** leaves the account untouched and un-spends the link, so the page's
"נסו שוב" works; once the address has been written it is the point of no return, exactly like a password
change - the audit record and the old address's mail come right after it, and if a later step fails the
answer is `500`, the old sessions are dead (the version moved), and the person signs in with the new
address (the page says so).

Audit: `account.email_change_request` and `account.email_change` (the refused ones too, with the
reason; a successful change records both addresses, never a token).

## If the change was not yours

A change needs the password (and the code), so whoever made one held a session **and** the password. The
reset link cannot help the owner then: it goes to the _new_ address. So the mail to the old address
carries a way back, `POST /api/auth/email-change-undo` `{ token, password, twoFactorCode? }`, from
`/undo-email-change#token=...` (the fragment, like the reset link). It is **public** - whoever lost the
account cannot sign in - and rate-limited (10 per 15 minutes per IP).

What it does, in this order: the link and the password policy are checked; with two-factor on the code is
asked for and checked **before the link is spent** (a missing or wrong code costs the link nothing); the link
is spent atomically; then **one write** puts the old address back (`emailVerified: true` - the link reached
that inbox), sets the new password, lifts the login lock and moves `sessionVersion`. Then every session is
revoked, the links of the account are deleted (this undo link and every **later** one, a pending change,
verification, reset - an **earlier** undo link survives, see the rules), a Google sign-in that was **not** linked when the address changed is removed (whoever
changed the address may have linked their own), the address taken off the account is told (no link; the audit record says if a Google sign-in was taken off), and the
restored address gets the password-changed mail. It signs nobody in: the person signs in with the new
password.

| Rule                                                                                                                                                                                             | Why                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The link is **not** tied to `sessionVersion`, nor to the address the account has now.                                                                                                            | The person holding the account can change the password, turn two-factor on or sign the other devices out - none of it may cut the owner's way back. It dies when used, expired, or with the account.                                                                                                                                                                                          |
| It lives 7 days (`EMAIL_CHANGE_UNDO_TTL_DAYS`) and is single-use; only its SHA-256 is stored.                                                                                                    | Longer than the other links: the owner may not read that inbox for days. A leaked copy is worth the owner's mailbox only - it needs the inbox the mail went to, and the code when two-factor is on.                                                                                                                                                                                           |
| One link per change. Using one kills it and every later one; an earlier one survives.                                                                                                            | A chain of changes (A→B→C) is undone from the first mail, and each link restores the address its own mail was sent to. A later link went to an address whoever made the chain may read: it must not be a way to cancel the owner's (redeeming the B link would otherwise erase the A link).                                                                                                   |
| It chooses the password in the same write.                                                                                                                                                       | Otherwise the person who changed the address still knows the old password and could sign in between the undo and a reset.                                                                                                                                                                                                                                                                     |
| While a link is live - or was spent a minute ago and the address is on its way back - nobody can **register** with its address (`EMAIL_TAKEN`), nor open a brand-new account for it with Google. | Registering costs no inbox: a stranger could squat on the address and block the undo. The change writes the link BEFORE the address moves, so an address that no account has is already held when a registration looks. Any new way to create an account must ask `isHeldForUndo` (the check is not a unique index, so a path that forgets it would only make the undo answer `EMAIL_TAKEN`). |
| One error for every bad link (`INVALID_EMAIL_CHANGE_UNDO_TOKEN`).                                                                                                                                | Unknown, used, expired, a suspended account, an account already at that address: no oracle.                                                                                                                                                                                                                                                                                                   |

**Known and accepted.**

- **The old mailbox is trusted for 7 days.** Whoever can read the old address can use the link, with
  no other proof but that inbox (and the code, when two-factor is on). If the owner moves the address
  precisely because that mailbox is not safe (leaked, shared, a former employer's), this is a way back
  in for whoever has it. The account form says so before the change is asked for. There is
  **deliberately no way to ask for no link, or to retract one**: whoever asks for a change shows the
  password (and the code), and so does the person this link protects against - a "send no link" box or a
  "cancel the link" button would be the first thing they press. Two-factor is the protection: with it on,
  the link asks for the code too, and the form says to turn it on first.
- **The address cannot be taken in the meantime by a registration** - password or Google (`address_held`
  at the Google callback) - but a **change of another account's address to it** needs that inbox too, and is
  not blocked: if one grabbed it first, the undo says `EMAIL_TAKEN` (409, before any code is spent; the link
  is **not** spent) and the owner writes to us.
- If whoever holds the account turned **two-factor on** with their own phone after the change, the owner has
  no code: the account comes back through the operator (`pnpm admin:reset-2fa`, `docs/two-factor.md`), and the
  mail to the old address tells them to contact us.
- The **code lock is shared** with the rest of the product: someone who knows the password can keep it
  engaged, and then the undo answers `ACCOUNT_LOCKED` for as long as they do - the same weakness as the reset
  link, whose window is an hour; this one's is the link's 7 days. The way out is the operator, as above.

## Sign out other devices

`$inc`s `sessionVersion`, revokes every refresh session, and returns a fresh session for this
browser. It needs no password: it is cheap to undo (the other devices sign in again) and it is what
the owner reaches for when they suspect someone else is in.

**It needs a whole sign-in, not only the access cookie.** It mints a new session (that keeps the clock of
the one it came from: see "How long a sign-in lasts"), and an access
token alone is worth 15 minutes - so the route lives under `/api/auth` (the only path the refresh
cookie is sent to) and refuses unless the caller also presents a live refresh token **of this
account** (not revoked, not already used, not expired). An access cookie that leaked on its own gets
`401` and no `Set-Cookie`. The version is compared in the same write, so a change that lands meanwhile
wins and nothing is ended.

Someone who holds a whole stolen sign-in could press it too, and be the only one left. Signing in
again does not end their session (a login revokes nothing): the owner presses it themselves, or
changes the password, which ends every session.

This browser gets a NEW sign-in out of it (`issueSession` starts a new family), so its device id changes: the
page asks for the list again afterwards. So it does after anything else that ends every other sign-in and gives this
browser a new one - a password changed or added, two-factor turned on or off: `AuthContext` counts them
(`sessionEpoch`), and until the new answer arrives the card shows no other device and no old failure.

## How long a sign-in lasts

Iron rule S5 (`docs/compliance.md`). A sign-in is the family of refresh tokens that rotate together (a device, below);
`auth/session/session-lifetime.ts` holds the two limits and the sooner one wins:

| Limit    | Value                                  | Where it lives                                                                                                                                                                                                                              |
| -------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Idle     | 7 days from the last renewal           | `expiresAt` of each row: `min(now + 7 days, signedInAt + 30 days)`. The browser renews on the first request after its 15-minute access token ran out (nothing polls), so the idle limit counts from the last time the person used the site. |
| Absolute | 30 days from the moment of the sign-in | `signedInAt`, set when a sign-in begins and copied by every renewal; none moves it.                                                                                                                                                         |

- **"Over" means signing in again.** Nothing of the account is deleted, no bot stops, no key is touched.
- **Read at the point of use, not left to the database.** `refresh`, `requireAuth` (`isSignInLive`), the device list and
  `findLiveRefreshSession` all check `expiresAt` and `signedInAt`. A row past 30 days, or with no `signedInAt` (made
  before the limit existed - the dev database only; nothing is deployed), is over even when its `expiresAt` says
  otherwise. The boundaries are exact: a sign-in that began 30 days ago to the millisecond is over, one millisecond
  earlier is live.
- **What starts a new 30 days:** a sign-in with a password, the two-factor code, Google or an address claim; registering;
  and the actions that mint a session after a proof (changing the password, adding one, turning two-factor on or off,
  confirming an address change). **What does not:** a renewal, and "sign out the other devices" - it asks for no proof,
  so its new session carries the `signedInAt` of the one it replaces (`issueSession(user, meta, { signedInAt })`);
  otherwise pressing it once a month would keep a sign-in for ever.
- **The cookie ends with its session.** The refresh cookie's `Max-Age` is the time left on the row, so a browser does
  not keep presenting a token the server will refuse (`IssuedTokens.refreshExpiresAt`).
- **Cleanup.** MongoDB deletes the rows of a sign-in 30 days after it began (TTL on `signedInAt`). Not at `expiresAt`: a
  token that was renewed away has to stay while its sign-in could still be live, or a replay of it would find no row
  and the family would not be killed (reuse detection). In production `autoIndex` is off: the index exists after
  `pnpm db:indexes` (which also drops the old TTL index on `expiresAt`). The checks never lean on the deletion.
- **A new sign-in ends the one the browser held.** Login (when no code is owed), registration, an address claim,
  Google and the two-factor code end the sign-in behind the refresh cookie they were given - every row of the family,
  whichever account's it was (`endSignInOf`, the same code as sign-out) - after the new sign-in succeeded and before its
  cookies are sent. Without it the old sign-in stayed live in the database for up to 30 days: a "device" in its
  account's list that no browser holds, and good for any copy of its cookies. Recorded as `auth.session_replaced` under
  the account whose sign-in ended, with no metadata (nothing of the account that signed in). A failed sign-in, or a
  password that is right but still owes its code, ends nothing. Ending is best effort: if it fails, the failure is
  logged and the sign-in goes on (the new cookies overwrite the old, so nothing on the device reaches the old sign-in; it
  then ends on its own limits). A sign-in that was already over (past its 7 days) is not counted as ended, so no event
  is recorded for it.
- **Not covered (a rare, bounded leftover):** a reset link, an undo link, a deleted account and a Google callback that
  fails also drop this browser's cookies. The first three end the sessions of the account they act on, but not a
  sign-in of a different account that the same browser happened to hold; a failed Google callback ends none. Such a
  sign-in lives until its own 7 days idle or 30 days (and nothing reaches it from the device: its cookies are gone).
- **Rows from before the limit existed** have no `signedInAt`: every check refuses them, the database's cleanup never
  deletes them (a TTL index skips a document without the field), and they stay until their account is deleted. Dev
  database only - nothing is deployed. A one-off `deleteMany({ signedInAt: { $exists: false } })` on `refreshsessions`
  clears them; it is not needed for anything to work.
- **A narrow race, as for sign-out:** a renewal in flight in another tab while a sign-in in the same browser ends its
  family gets a 401 and clears the cookies; if that answer lands after the sign-in's, the person is asked to sign in
  again. It needs the two to overlap by a few hundred milliseconds.

## Devices

`GET /api/auth/sessions` says where the account is signed in, `POST /api/auth/sessions/end` ends one of those
sign-ins. A **device** is one sign-in: the family of refresh tokens that rotate together (`familyId`), so it keeps
its id while its token renews. The list holds the sign-ins still alive - not revoked, not already rotated, not
expired, not past 30 days from the sign-in, and started under the account's current `sessionVersion` (one from before a password change or a
sign-out is over, whatever its row says) - this browser first, then the newest others, at most 100 of them. A token that is being
renewed has two live rows for a moment and its device is listed once.

A row of the list is `{ id, current, browser, os, ip, lastActiveAt }`:

- `browser` and `os` are two short fixed names read from the `User-Agent` stored when the sign-in started
  (`devices/device-label.ts`: Chrome, Edge, Opera, Samsung Internet, Firefox, Safari; Windows, macOS, iOS,
  Android, ChromeOS, Linux), `null` where nothing is recognised. Safari on a Mac is `macOS / iPadOS`: since iPadOS 13
  an iPad's Safari says it is a Mac, word for word, and a person would not know their own iPad. The agent itself is
  text the client wrote about itself: it is never sent back, and nothing is decided by it.
- `ip` is the address stored with the sign-in, without a `::ffff:` prefix. It is already part of the person's own
  copy of their data (`docs/personal-data.md`).
- `lastActiveAt` is when the live token was written - the last renewal. The browser renews on the first request after
  its 15-minute access token ran out, so this is "last seen" to within 15 minutes while the site is in use.

| Rule                                                                                                                                                                          | Why                                                                                                                                                                                                    |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Both calls need a whole sign-in - a live refresh token **of this account**, `findLiveRefreshSession`, the check "sign out all others" uses too - not the access cookie alone. | The list shows where else the account is in use and ending reaches the other sign-ins; an access cookie that leaked on its own is a 15-minute pass. They live under `/api/auth` for the cookie's path. |
| Ending matches `{ userId, familyId }`. An id that is unknown, already over, or another account's answers `200 { ok: true }` like a live one, and writes no audit entry.       | No oracle for which ids exist, and ending twice is not an error.                                                                                                                                       |
| The device the request comes from is refused: `409 CURRENT_DEVICE`.                                                                                                           | That is signing out, which also clears this browser's cookies.                                                                                                                                         |
| Every row of the family is revoked in one write; a renewal in flight finds its token revoked when it retires it, takes that for a replay and ends the family.                 | A device cannot come back out of the renewal that was running when it was ended.                                                                                                                       |
| Open to an account that has not accepted the current documents (`legal-gate.test.ts` lists the mount as open).                                                                | It is the person's own security, not the product - like "sign out all others".                                                                                                                         |
| Audit `account.end_device`: success with the `familyId`, failure with a reason (`no_refresh_token`, `refresh_token_not_live`, `changed_meanwhile`).                           | The same trail as `account.sign_out_others`.                                                                                                                                                           |

**An ended device is cut off at once.** The access token names the sign-in it was minted for (`fid`, the `familyId` of its
refresh tokens) and `requireAuth` asks, on every request, whether that family still has a row that is not revoked and not
expired (`isSignInLive`, one indexed read beside the one for the account). Ending a device revokes its rows, so the
device's next request - not only its next refresh - is refused (`devices.routes.test.ts`). The same check is what makes a
sign-out, a reset and the kill of a family whose rotated token was replayed take effect on the next request, and a
cookie that outlived a sign-out worthless (`docs/compliance.md`, S9). Tokens minted before the claim existed carry no
`fid` and are refused once; the browser refreshes and holds a new one. "Sign out all others" is still one press for
every other device, and moves `sessionVersion` as well.

Neither call asks for the password or a two-factor code: ending is cheap to undo (that device signs in again),
like "sign out all others". What can take an account over - changing the password, a reset - already demands the
code from an account that has it on (`docs/two-factor.md`).

**The list shows a browser once.** A new sign-in ends the one the browser presented ("How long a sign-in lasts"). It
can still show twice when the browser lost its cookies without signing out (the person cleared them): the earlier
sign-in then lives until 7 days unused, or 30 days, or until it is ended. The older one shows an older "last active",
and ending it is harmless.

## Google-only accounts

An account with no password has nothing to change: `POST /api/account/password` answers
`409 NO_PASSWORD`, and the card offers "הוספת סיסמה" instead of a form. It can **add** a password, but
not on the strength of a session alone: if a session were enough, a stolen one could plant a password
and keep the account for good (the thief could then sign in without Google). So it takes a **grant** -
proof that this very browser has just shown Google again, for the Google account this account belongs to.

### The grant

`AddPasswordGrant`: a 43-character token in the httpOnly cookie `pg` (`SameSite=Lax`, path
`/api/account/password`, 10 minutes); only its SHA-256 is stored, with the account and its
`sessionVersion`. It is spent atomically (one grant, one password), and it dies with the version: signing
the other devices out, or the password this grant is for, ends every grant of the account. A new grant
retires the ones an earlier trip left behind. It is issued in exactly two places, both the Google
callback (`docs/google-oauth.md`):

1. **A brand-new Google registration.** The person is signed in and sent to
   `/account/add-password?from=register`, with a grant in hand. The page is part of the registration but
   can be skipped ("אחר כך"); the card offers it again later.
2. **A round trip made on purpose.** The account page's "הוספת סיסמה" is a full-page link to
   `GET /api/auth/google/add-password`. It needs a signed-in account (a visitor is sent to `/login`),
   seals that account's id into the handshake cookie, and sends the browser to Google. At the callback
   the Google `sub` must be the one linked to the account, the email must be verified by Google, the
   account active and still without a password. No session is started or touched; only the grant is
   issued and the browser goes to `/account/add-password?from=account`. A failure goes to the same page
   with `?error=<code>` and signs nobody out - except when the handshake cookie itself is missing,
   expired (ten minutes) or tampered with: the callback cannot then know which trip it was, and ends the
   session like any failed sign-in (`/login?error=invalid_state`).

### `POST /api/account/password/add` `{ newPassword }`

Needs the session **and** the grant cookie. The answer is `403 REAUTH_REQUIRED` when the grant is missing,
expired, used, another account's, or older than the account's last session change; the page then sends
the person through Google again. The body is checked first, as everywhere (`400` for a password that
breaks the length policy, before anything about the account is looked at). Then, in this order: the
account has no password (`409 PASSWORD_ALREADY_SET`); the grant; the address rule (`400`, the grant is
**not** spent: a refused password costs a retry, nothing else); then the grant is spent and one write sets the
password and bumps `sessionVersion`, conditional on the account still being active, at the same
version and still without a password (`409 ACCOUNT_CHANGED` otherwise - and the grant is gone, so the
person starts again). It then ends every session and returns a fresh one for this browser, like a
password change; the owner is emailed ("נוספה סיסמה לחשבון שלך"). Audit: `account.password_add`
(failures with a `reason`), `auth.add_password_grant` (`via: registration | google_again`).

**What the proof is worth.** Google documents `prompt=none|consent|select_account` and no way to force it
to ask for the password again, so the round trip may complete silently if the browser is already signed
in to Google. What it does prove is that the browser that holds our session also holds a live Google
session of the same account - a session cookie copied to another machine has none. It is the same
standard as signing in with Google.

The effect for an **admin** who signs in with Google only: add a password, then turn two-factor on at
`/account` (`docs/two-factor.md`).

## A copy of the data

"המידע שלי" on the account page asks for a copy of what the site holds about the account: an emailed single-use link
to the account's own address (the code first, with two-factor on), a page that makes the file only when its button
is pressed. It is built from a classified map of the whole database and never contains a secret. The rules, the
sections and the limits are in `docs/personal-data.md`.

## Deleting the account

"מחיקת החשבון" on the account page: an emailed single-use link (and the code, with two-factor on), a confirm page with a
box that says the deletion is final, then everything the map of personal data says to erase goes - the bots and their
exchange keys first - and the consents and the security log stay, as the privacy policy says. **The site never closes
positions or cancels keys at the exchange**: the page and the last email say so. Closed to an admin, and while the
"this was not me" link of an address change is live. The whole flow, the rules, the codes and what is kept are in
`docs/personal-data.md`, "Deleting an account".


## Display preferences

`PATCH /api/account/preferences` `{ hideAmounts: boolean }` (`feature/web-home-dashboard`, 2026-12-10): saves how the site shows the signed-in person's own money - today one
thing, whether the amounts are drawn as dots (the eye button of the bar) - and answers `{ user }` like a rename. It is on the account router, so it has the sign-in
guard; the body is `.strict()` (a missing value, a word, a number, `null` or any other field is `400 VALIDATION_ERROR` and changes nothing); a request limit; and the
account is matched on its id **and** `status: active`. It writes **no audit entry** (the security log is for acts that change who can do what) and ends no session.
`users.hideAmounts` defaults to `false`, and a document made before it reads as `false` (`toPublicUser`). It is kept on the account, not on the device, so that it
follows the person (the web app keeps nothing on a device but the theme, S9); it is classified in the personal-data map (given back in the copy, erased with the
account, `docs/personal-data.md`), named in the privacy policy (version `2026-12-12`), and not shown to the operator. It is a screen preference and nothing more: the API still sends every figure, so hiding is for whoever looks at the screen, not a way to keep the data from the browser. Tests: `account/preferences/preferences.routes.test.ts`.

## Error codes

| Code                                                   | Status | Meaning                                                                                                                                                                 |
| ------------------------------------------------------ | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `INCORRECT_PASSWORD`                                   | 400    | The current password is wrong.                                                                                                                                          |
| `TWO_FACTOR_CODE_REQUIRED` / `INVALID_TWO_FACTOR_CODE` | 400    | Changing the email on an account with two-factor on: the code is missing, wrong, or spent (`docs/two-factor.md`).                                                       |
| `EMAIL_TAKEN`                                          | 409    | Another account has the new address - at the request, or when the link is redeemed.                                                                                     |
| `INVALID_EMAIL_CHANGE_TOKEN`                           | 400    | The link is unknown, expired, used, another account's, or from before the sessions ended or the address changed.                                                        |
| `INVALID_EMAIL_CHANGE_UNDO_TOKEN`                      | 400    | The "this was not me" link is unknown, expired, used, for a suspended account, or for the address the account already has. The link is public: this is its one answer.  |
| `EMAIL_CHANGE_COOLDOWN`                                | 429    | A confirmation mail went out less than a minute ago.                                                                                                                    |
| `EMAIL_NOT_SENT`                                       | 503    | The mailer refused the confirmation mail; nothing was kept.                                                                                                             |
| `VALIDATION_ERROR`                                     | 400    | A name outside 2-80 characters; a new password that breaks the policy, equals the current one, or contains the email (`details` points at `newPassword`); extra fields. |
| `ACCOUNT_LOCKED`                                       | 429    | Too many wrong passwords, here or at the login page.                                                                                                                    |
| `NO_PASSWORD`                                          | 409    | The account signs in with Google only.                                                                                                                                  |
| `PASSWORD_ALREADY_SET`                                 | 409    | Adding a password to an account that has one.                                                                                                                           |
| `REAUTH_REQUIRED`                                      | 403    | Adding a password without a live grant: Google has to be shown again.                                                                                                   |
| `ACCOUNT_CHANGED`                                      | 409    | The password or the account changed while the request was being handled.                                                                                                |
| `CURRENT_DEVICE`                                       | 409    | Ending a device: it is the one the request comes from. Sign out instead.                                                                                                |
| `EMAIL_NOT_VERIFIED`                                   | 403    | The account is not verified.                                                                                                                                            |
| `UNAUTHORIZED`                                         | 401    | No session, or the session ended.                                                                                                                                       |
| `UNSUPPORTED_MEDIA_TYPE`                               | 415    | The body is not JSON.                                                                                                                                                   |
| `TOO_MANY_REQUESTS`                                    | 429    | The per-IP limit (30 renames, 10 password changes, additions or email changes, 10 sign-outs per 15 minutes).                                                            |

Every attempt that reaches the service - the refused ones too, with the reason - is written to the
audit log (`account.rename`, `account.password_change`, `account.password_add`, `account.sign_out_others`, `account.email_change_request`, `account.email_change`, `account.email_change_undo`). A request whose body
fails validation never gets that far, so it is not there. The log never holds a password, and the
request logger redacts `currentPassword`, `newPassword` and `passwordHash`.

## If something dies in the middle

The password write is the point of no return, so the audit record and the owner's email come
**right after it**, before the sessions are revoked or the new one issued. If one of those later steps
fails, the request answers `500`, but the password **has** changed, the change is on the record, the
owner has been told, every old session is dead (the version moved) and the user signs in with the new
password. Nothing is left half-changed in a way that keeps an old session alive.

## Web

`/account` (verified users): five cards - "פרטים" (the email, with "החלפת כתובת": the new address, the
password and, with two-factor on, the code; afterwards the card says a link went to the new address while
the account keeps the old one - and the name, renamed in place), "שינוי סיסמה" (current + new twice; a Google-only account sees "הוספת סיסמה"
instead), "אימות דו-שלבי", "מכשירים מחוברים" (the list, a "ניתוק" for each other device, and the instant "ניתוק מכל המכשירים האחרים"), "המידע שלי" (a copy of the data, `docs/personal-data.md`) and "מחיקת החשבון".
`/account/export` is where that copy's emailed link lands, `/account/delete` where the deletion's does, and
`/account-deleted` is where a deleted account ends (public). `/account/add-password` is where the first password
is chosen, and `/account/confirm-email` is where the emailed link lands (it redeems the token once and takes it
out of the address bar; a visitor is sent to sign in and brought back with it). `/undo-email-change` is the "this was not
me" page, open to everyone (`docs/web.md`). The user's name in the bar is the way in; the phone menu has "החשבון שלי". See
`docs/web.md`.

## Not covered yet

- **Accounts that never verify**: nothing removes an unverified account on a timer, so a mistyped address that
  was never fixed stays on its account until the real owner of the address claims it - registering, resetting
  the password or signing in with Google erases the unverified holder and opens a verified account
  (`docs/email-verification.md`, "An address held by an account that never verified it"). Fixing the address is
  built too ("Wrong address"). A **verified** account that changes its address to one an unverified account holds
  still gets `EMAIL_TAKEN`; a retention rule for the rest needs a scheduled job.
- **Naming or locating a device** beyond the browser, the system and the address: there is no device name to set, and the address is not looked up for a place.
