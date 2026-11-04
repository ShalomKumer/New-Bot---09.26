# Two-factor authentication

A six-digit code from an authenticator app (TOTP, RFC 6238: SHA-1, 6 digits, 30 seconds - what every
app assumes), asked for after the password. **Anyone can turn it on, and it is mandatory for admins**:
an admin without it can sign in and use the site like anyone, but every admin route answers
`403 TWO_FACTOR_REQUIRED`. A regular user is never pushed to it; a lost phone is covered by the ten
**backup codes** every account gets when it turns it on (below).

Why admins first: an admin acts for every user's bots - switching a strategy off stops all of them -
and today nothing but a password stands between a stranger and that.

The code itself is `auth/two-factor/totp.ts`, about 50 lines on `node:crypto`, checked against the RFC 4226
and RFC 6238 test vectors. No library on the server.

## Turning it on

All of it is `/api/account/2fa/*`, for a signed-in account with a verified email.

1. `POST /api/account/2fa/setup` `{ currentPassword }` - the **password again**, so a stolen session
   cannot plant its own authenticator. A wrong one counts against the password lock (same counter as the
   login page, `docs/account.md`). The answer is `{ secret, otpauthUrl }` - the base32 secret and the
   `otpauth://` link a QR code carries - with `Cache-Control: no-store`. This is the only time the API ever
   says the secret. It is stored **pending** (`twoFactorPendingSecret`, 15 minutes) and nothing is on yet. A
   second setup replaces the first. **The owner is emailed the moment a setup starts**, not only when it ends.
2. `POST /api/account/2fa/enable` `{ code }` - the first code from the app, checked against the pending secret.
   One write moves the secret to `twoFactorSecret`, sets the flag, records the time step the code spent, and
   bumps `sessionVersion`. **Every session of the account ends** (refresh sessions revoked, access tokens
   dead through `sv`); this browser gets a fresh one in the same response. The owner is emailed. The same
   write stores the **ten backup codes**, and the answer carries them (`{ user, backupCodes }`,
   `Cache-Control: no-store`) - the only time they are ever shown.

An account with no password (Google only) gets `409 NO_PASSWORD` at step 1: the password is what the setup
asks for. Such an account adds a password first, after showing Google again (`docs/account.md`, "Google-only
accounts"), and then turns two-factor on. Until it does, an admin of that kind stays an admin without
two-factor, so its admin routes stay closed - `pnpm admin:grant` says so.

## Signing in

A right password - or a Google sign-in - on an account with two-factor on **does not issue a session**:

- `POST /api/auth/login` answers `200 { "twoFactorRequired": true }` and sets the **challenge cookie** `tf`
  (httpOnly, `SameSite=Lax`, path `/api/auth`, 5 minutes). No `at`/`rt`, no user in the body.
- Google redirects to `WEB_APP_URL/login/2fa` with the same cookie. Google is the first factor only: an
  account that links to Google by email still owes its code.
- `POST /api/auth/2fa` `{ code }` reads the cookie and, for a right code, answers `200 { user }` with the
  session cookies and clears `tf`.

The challenge (`TwoFactorChallenge`) stores only the SHA-256 of its token and the account's
`sessionVersion` at the time. It is **spent atomically** (one challenge, one session - two codes racing for
it give one session), and it dies with a password change, a reset, a suspension, or two-factor going
off. Only a right code spends it: a wrong one can be retried until the code lock closes. One error for every
dead challenge (`SIGN_IN_EXPIRED`, 400 - never 401, which the web app reads as "your session is gone").
A password that is wrong answers exactly as it does for an account without two-factor (no oracle).
`lastLoginAt` is stamped by the code, not by the password.

## Where else a code is asked

| Action                             | The code is asked...                                                    |
| ---------------------------------- | ----------------------------------------------------------------------- |
| `POST /api/account/password`       | after the current password, before the new one is hashed and written.   |
| `POST /api/auth/password-reset`    | before the link is spent: a refused attempt costs the person nothing.   |
| `POST /api/account/email`          | first (nothing counted when missing), spent after the cooldown claim.   |
| `POST /api/auth/email-change-undo` | before the link is spent, like a reset (`docs/account.md`).             |
| `POST /api/account/2fa/disable`    | together with the password: both, always (`{ currentPassword, code }`). |

For a change or a reset the field is `twoFactorCode`, optional in the schema and required by the service
for an account that has it on (`400 TWO_FACTOR_CODE_REQUIRED`, before anything is counted). A code sent to an
account that does not have it on is ignored. Order matters: **a code is spent only on an action that can go
through** - a wrong password, a new password the rules refuse, or one that contains the address never
burns a code.

Turning it off ends every session like turning it on, and emails the owner; the account is then an admin
without two-factor.

## Backup codes

For a lost phone, so that two-factor can be open to everyone. `auth/two-factor/backup-codes.ts`.

- **Ten codes**, `xxxxx-xxxxx`: ten symbols from an alphabet of 31 (lowercase and digits without
  `i l o 0 1`), about 49.5 bits, drawn with `crypto.randomInt` (no modulo bias). Typed any way: capitals,
  spaces, no dash.
- **Stored as keyed hashes only** (`twoFactorBackupCodes`, `select: false`): HMAC-SHA256 under a key derived
  from `ENCRYPTION_KEY` **and the owner's id**. A dump of the database holds no code and no way to test a
  guess offline; a hash copied onto another account matches nothing. If `ENCRYPTION_KEY` is ever changed,
  every backup code stops matching - they fail **closed**, like the sealed secret - and the owner turns
  two-factor off and on again (or the operator runs `admin:reset-2fa`).
- **Where one is accepted.** Anywhere a code is asked: the sign-in challenge, password change, changing the
  email, password reset (the emailed link is still required), turning two-factor off, and asking for a new set. The field
  is the same (`code` / `twoFactorCode`); the service tells the two apart by shape (six digits = the app).
  The first code of a setup is the app's only.
- **Same lock, same claim.** A backup code goes through the same `claimTwoFactorAttempt` as an app code - the
  attempt is claimed BEFORE the code is looked at - so five wrong codes of either kind lock both.
- **Good once, atomically.** The match and the spend are one write (`$pull` of the hash where the hash is in
  the array), so two requests with the same code give one success. A used code no longer exists, so it
  answers exactly as a wrong one (`INVALID_TWO_FACTOR_CODE`, audit reason `wrong_code`; there is no
  `replayed` for these).
- **The owner is told.** Each use sends an email with how many are left; a new set sends one too.
  Neither holds a code.
- **A new set** - `POST /api/account/2fa/backup-codes` `{ currentPassword, code }` (a backup code works as
  the `code`) - replaces all ten in one write; the old set stops working at once. Sessions are **not**
  ended (nothing about who can sign in changed). Audit `account.two_factor_backup_codes`.
- **Spent before the action finishes.** Like an app code, a backup code is spent when it is proved: if the
  action after it then fails for a reason outside the person's control (a database error, a race for the
  same challenge), that code is gone and the person uses another. Order keeps it rare: a wrong password or a
  refused new password is checked before the code.
- **Accounts from before this feature** that already have two-factor on hold no codes: the card says none are
  left and offers a new set (which needs a working app code - do it before the phone is lost).
- **Gone with the secret.** Turning two-factor off and `admin:reset-2fa` delete the codes.
- `GET /api/account` says how many are left (`backupCodesLeft`, `null` while two-factor is off) - never which.

## The code lock and replay

- **Its own lock.** 5 wrong codes lock **the codes** for 15 minutes (`twoFactorFailedCount`,
  `twoFactorLockedUntil`), apart from the password lock. A right password does not reset it, or every
  login would hand a guesser five fresh tries. Same claim-first mechanism as the password lock
  (`auth/password/lockout.ts`, one atomic update that counts and locks): codes sent at the same moment cannot all
  be checked. The count is not reset when a lock expires: after the first lock a guesser gets one try
  per 15 minutes. While locked, every place a code is asked answers `429 ACCOUNT_LOCKED`.
- **A code is good once.** `twoFactorLastStep` is the newest time step accepted, and a code of a step at
  or below it is refused (RFC 6238 section 5.2). The right code is spent in **one write** that also
  forgives the count, so a code cannot be both forgiven and replayed, and several requests with the same
  right code give one success. A code seen over a shoulder or in a log is worth nothing.
- **Clock drift.** One step either side of the current one is accepted. Every step in the window is
  compared, whatever the first ones say, with a constant-time comparison.
- **The refusal is one answer** (`INVALID_TWO_FACTOR_CODE`, 400): a wrong code and a used one look alike. The
  audit log tells them apart (`wrong_code`, `replayed`, `two_factor_locked`) - and never holds a code or a
  secret.

Known and accepted: someone who knows the password can keep the **codes** locked (a nuisance for the
owner, not a way in), and someone who just used a code for one thing must wait for the next code for
the next (up to 30 seconds).

**Enrolment is first come, first served.** Until an admin has turned it on, whoever has the password
(or a reset link, which asks for no code while it is off) can run setup and enable with their own phone.
The owner is then locked out of the admin routes and of changing the password, and only the operator's
`admin:reset-2fa` gets the account back. This is how any password-protected enrolment works, and an
attacker with the password of an admin who has not enrolled already had that admin's power before this
feature - but the window is real: it is open after `pnpm admin:grant`, after `pnpm admin:reset-2fa`, and for
any admin who has not enrolled yet. **Enrol immediately after either**; the emails at the start and at the end
of a setup are how the owner finds out otherwise.

## Storage

On the user (`select: false`, never serialised): `twoFactorSecret` (AES-256-GCM through `secret-box`, bound
to `user:<id>:twoFactorSecret` - a ciphertext copied onto another account does not open), the pending
secret and its expiry, `twoFactorLastStep`, the failed count and the lock. `twoFactorEnabled` is the flag the
public user carries. The request logger redacts `twoFactorCode`, `twoFactorSecret` and `otpauthUrl`.

If `ENCRYPTION_KEY` is ever changed, every stored secret stops opening and every code check fails
**closed** (500). Recovery is `admin:reset-2fa` per account.

## The admin gate

`requireRole('admin')` (`auth.middleware.ts`) also requires `twoFactorEnabled` on the account, reloaded
from the database on every request like the role: turning it off closes the admin routes **at once**.
A route that regular users may use too is unaffected. Anything inside a shared route that only an admin may
see (today the unpublished guide screenshots) uses the same definition, `isActingAdmin` (`auth/middleware/admin-access.ts`):
the role AND two-factor, so there is one rule to keep. The web app does not call admin routes for an admin
without it: it shows a notice with a link to `/account` (`hooks/useAdminAccess.ts`).

## Lost phone

`pnpm admin:reset-2fa <email>` - the operator, with the database, turns it off for the account, wipes
the secret and every trace of the lock, ends every session, and writes `admin.two_factor_reset` to the
audit log. Nothing in the product can do it for someone else, on purpose. The admin signs in with the
password and turns it on again from `/account`.

A person who lost the phone and has no backup code writes from `/contact` (the help page says so). That message is from
a visitor, so **the address in it is unproven** (`docs/admin.md`, "The inbox"): the operator replies to the address on the
account, checks that the writer owns it, and only then runs the command.

## Error codes

| Code                       | Status | Meaning                                                                              |
| -------------------------- | ------ | ------------------------------------------------------------------------------------ |
| `INVALID_TWO_FACTOR_CODE`  | 400    | The code is wrong, or its time step was already used.                                |
| `TWO_FACTOR_CODE_REQUIRED` | 400    | The account has it on and the request carries no code (change password, reset).      |
| `SIGN_IN_EXPIRED`          | 400    | No challenge, or one that is unknown, spent, expired, or of an account that changed. |
| `ACCOUNT_LOCKED`           | 429    | Too many wrong codes (or passwords): the same answer, whichever lock closed.         |
| `TWO_FACTOR_REQUIRED`      | 403    | An admin route, and the admin has not turned it on.                                  |
| `TWO_FACTOR_ALREADY_ON`    | 409    | Setup or enable when it is on.                                                       |
| `TWO_FACTOR_NOT_ON`        | 409    | Disable when it is off.                                                              |
| `TWO_FACTOR_SETUP_EXPIRED` | 409    | Enable with no pending secret, or one older than 15 minutes.                         |
| `NO_PASSWORD`              | 409    | Setup by an account that signs in with Google only.                                  |
| `INCORRECT_PASSWORD`       | 400    | Setup or disable with a wrong current password.                                      |
| `ACCOUNT_CHANGED`          | 409    | The account changed while the request was being handled.                             |

Audit actions: `auth.two_factor_challenge` (the password step), `auth.two_factor_login`,
`account.two_factor_setup|enable|disable|backup_codes`, `admin.two_factor_reset`, and the existing
`account.password_change` / `auth.password_reset` with the new reasons.

## Web

`/login/2fa` (visitors only): one field - a single `<input>`, not six boxes, so the browser's one-time-code
autofill, paste and screen readers all work - then back to where the person was going. The `/account` card
"אימות דו-שלבי" (everyone) walks password -> QR + typed key + first code -> **the ten backup codes**
(copy, download as `.txt`, and the card stays on them until "שמרתי אותם"). Once on, the card says how many
are left and offers a new set. Every field that asks for a code has "אין לך את הטלפון? קוד גיבוי", which turns
it into a plain text field (`TwoFactorCodeInput`). The QR is
drawn **in the browser** (`qrcode.react`): the secret never goes to a third party, and it lives in the
card's memory only until the setup ends or is cancelled. The password-change card and the "החלפת כתובת" form get a code field when
the account has it on; the reset page shows the field once the API asks for it. See `docs/web.md`.

## Not covered yet

- **Recent re-authentication** for other sensitive actions.
