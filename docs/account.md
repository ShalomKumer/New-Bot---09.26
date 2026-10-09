# Account

The signed-in user manages their own account: the name, the password, and the other devices signed
in to it. Every route is for the account the session belongs to - there is no id in any path - and
every one needs a verified email, like the rest of the product.

| Route                                | Does                                                                                                     |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| `GET /api/account`                   | The user, and how the account can sign in: `{ user, signIn: { password, google } }`. Never the hash.     |
| `PATCH /api/account`                 | `{ displayName }` - the same rule as registration (2-80 characters, trimmed).                            |
| `POST /api/account/password`         | `{ currentPassword, newPassword }` - see below.                                                          |
| `POST /api/account/password/add`     | `{ newPassword }` - a Google-only account's first password; needs a grant. See "Google-only accounts".   |
| `GET /api/auth/google/add-password`  | Starts the Google round trip that issues the grant (a full-page navigation). `docs/google-oauth.md`.     |
| `POST /api/auth/sign-out-others`     | `{}` - ends every other session of the account. Under `/api/auth`, see below.                            |
| `POST /api/account/2fa/setup`        | `{ currentPassword }` - start turning two-factor on. See `docs/two-factor.md`.                           |
| `POST /api/account/2fa/enable`       | `{ code }` - the first code from the app turns it on, ends every other session, returns 10 backup codes. |
| `POST /api/account/2fa/backup-codes` | `{ currentPassword, code }` - a new set of 10 backup codes; the old set stops working. No sessions end.  |
| `POST /api/account/2fa/disable`      | `{ currentPassword, code }` - turns it off and ends every other session.                                 |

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
(`auth/lockout.ts`): 5 failures lock the account for 15 minutes, for both. So a stolen session is no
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

## Sign out other devices

`$inc`s `sessionVersion`, revokes every refresh session, and returns a fresh session for this
browser. It needs no password: it is cheap to undo (the other devices sign in again) and it is what
the owner reaches for when they suspect someone else is in.

**It needs a whole sign-in, not only the access cookie.** It mints a 30-day session, and an access
token alone is worth 15 minutes - so the route lives under `/api/auth` (the only path the refresh
cookie is sent to) and refuses unless the caller also presents a live refresh token **of this
account** (not revoked, not already used, not expired). An access cookie that leaked on its own gets
`401` and no `Set-Cookie`. The version is compared in the same write, so a change that lands meanwhile
wins and nothing is ended.

Someone who holds a whole stolen sign-in could press it too, and be the only one left. Signing in
again does not end their session (a login revokes nothing): the owner presses it themselves, or
changes the password, which ends every session.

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

## Error codes

| Code                     | Status | Meaning                                                                                                                                                                 |
| ------------------------ | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `INCORRECT_PASSWORD`     | 400    | The current password is wrong.                                                                                                                                          |
| `VALIDATION_ERROR`       | 400    | A name outside 2-80 characters; a new password that breaks the policy, equals the current one, or contains the email (`details` points at `newPassword`); extra fields. |
| `ACCOUNT_LOCKED`         | 429    | Too many wrong passwords, here or at the login page.                                                                                                                    |
| `NO_PASSWORD`            | 409    | The account signs in with Google only.                                                                                                                                  |
| `PASSWORD_ALREADY_SET`   | 409    | Adding a password to an account that has one.                                                                                                                           |
| `REAUTH_REQUIRED`        | 403    | Adding a password without a live grant: Google has to be shown again.                                                                                                   |
| `ACCOUNT_CHANGED`        | 409    | The password or the account changed while the request was being handled.                                                                                                |
| `EMAIL_NOT_VERIFIED`     | 403    | The account is not verified.                                                                                                                                            |
| `UNAUTHORIZED`           | 401    | No session, or the session ended.                                                                                                                                       |
| `UNSUPPORTED_MEDIA_TYPE` | 415    | The body is not JSON.                                                                                                                                                   |
| `TOO_MANY_REQUESTS`      | 429    | The per-IP limit (30 renames, 10 password changes or additions, 10 sign-outs per 15 minutes).                                                                           |

Every attempt that reaches the service - the refused ones too, with the reason - is written to the
audit log (`account.rename`, `account.password_change`, `account.password_add`, `account.sign_out_others`). A request whose body
fails validation never gets that far, so it is not there. The log never holds a password, and the
request logger redacts `currentPassword`, `newPassword` and `passwordHash`.

## If something dies in the middle

The password write is the point of no return, so the audit record and the owner's email come
**right after it**, before the sessions are revoked or the new one issued. If one of those later steps
fails, the request answers `500`, but the password **has** changed, the change is on the record, the
owner has been told, every old session is dead (the version moved) and the user signs in with the new
password. Nothing is left half-changed in a way that keeps an old session alive.

## Web

`/account` (verified users): three cards - "פרטים" (the email, which cannot be changed here, and the
name, renamed in place), "שינוי סיסמה" (current + new twice; a Google-only account sees "הוספת סיסמה"
instead), "אימות דו-שלבי" and "מכשירים מחוברים". `/account/add-password` is where the first password
is chosen (`docs/web.md`). The user's name in the bar is the way in; the phone menu has "החשבון שלי". See
`docs/web.md`.

## Not covered yet

- **Changing the email**, which touches verification and the automatic link to Google.
- **Deleting the account**, which touches bots and exchange keys.
- **Listing the devices** one by one: only "all the others" is offered.
  Changing the password and a reset already demand the code from an account that has it on.
