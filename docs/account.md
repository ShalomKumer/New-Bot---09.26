# Account

The signed-in user manages their own account: the name, the password, and the other devices signed
in to it. Every route is for the account the session belongs to - there is no id in any path - and
every one needs a verified email, like the rest of the product.

| Route                               | Does                                                                                                 |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `GET /api/account`                  | The user, and how the account can sign in: `{ user, signIn: { password, google } }`. Never the hash. |
| `PATCH /api/account`                | `{ displayName }` - the same rule as registration (2-80 characters, trimmed).                        |
| `POST /api/account/password`        | `{ currentPassword, newPassword }` - see below.                                                      |
| `POST /api/account/sign-out-others` | `{}` - ends every other session of the account.                                                      |

Bodies are JSON only (`415` otherwise) and strict: a field the route does not name is a `400`, so a
`role` slipped into the rename changes nothing.

## Changing the password

1. The current password is checked first. A wrong one answers `400 INCORRECT_PASSWORD` - deliberately
   not a `401`, which the web app reads as "your session is gone" - and counts against the lock (below).
2. The new password must meet the policy (10-128 characters, not only whitespace), must differ from the
   current one, and must not contain the account's email address. All of that is checked before the
   current password is, except the email rule, which needs the account and so comes right after it.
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
faster at guessing the password than a stranger at the login page, and the count moves with one
atomic `$inc`, so guesses sent at the same moment are all counted. While locked, the change answers
`429 ACCOUNT_LOCKED`, even with the right password. A successful change clears the count and the lock.

## Sign out other devices

`$inc`s `sessionVersion`, revokes every refresh session, and returns a fresh session for this
browser. It needs no password: it is cheap to undo (the other devices sign in again) and it is what
the owner reaches for when they suspect someone else is in. A thief using a stolen session could
press it too - and be the only one left - but they could already do far worse from that session, and
the owner signing in again ends it.

## Google-only accounts

An account with no password has nothing to change: `POST /api/account/password` answers
`409 NO_PASSWORD`, and the page shows a line saying so instead of a form. **Nothing here adds a
password to such an account.** If it did, a stolen session could plant one and keep the account for
good; doing it safely needs a fresh Google sign-in right before, which is its own feature.

## Error codes

| Code                     | Status | Meaning                                                                                                                                                                 |
| ------------------------ | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `INCORRECT_PASSWORD`     | 400    | The current password is wrong.                                                                                                                                          |
| `VALIDATION_ERROR`       | 400    | A name outside 2-80 characters; a new password that breaks the policy, equals the current one, or contains the email (`details` points at `newPassword`); extra fields. |
| `ACCOUNT_LOCKED`         | 429    | Too many wrong passwords, here or at the login page.                                                                                                                    |
| `NO_PASSWORD`            | 409    | The account signs in with Google only.                                                                                                                                  |
| `ACCOUNT_CHANGED`        | 409    | The password or the account changed while the request was being handled.                                                                                                |
| `EMAIL_NOT_VERIFIED`     | 403    | The account is not verified.                                                                                                                                            |
| `UNAUTHORIZED`           | 401    | No session, or the session ended.                                                                                                                                       |
| `UNSUPPORTED_MEDIA_TYPE` | 415    | The body is not JSON.                                                                                                                                                   |
| `TOO_MANY_REQUESTS`      | 429    | The per-IP limit (30 renames, 10 password changes, 10 sign-outs per 15 minutes).                                                                                        |

Every attempt - including the refused ones, with the reason - is written to the audit log
(`account.rename`, `account.password_change`, `account.sign_out_others`). The log never holds a
password.

## If something dies in the middle

The password write is the point of no return. If revoking the sessions or issuing the new one fails
after it, the request answers `500`, but the password **has** changed, every old session is dead (the
version moved) and the user signs in with the new password. Nothing is left half-changed in a way that
keeps an old session alive.

## Web

`/account` (verified users): three cards - "פרטים" (the email, which cannot be changed here, and the
name, renamed in place), "שינוי סיסמה" (current + new twice; a Google-only account sees a line instead)
and "מכשירים מחוברים". The user's name in the bar is the way in; the phone menu has "החשבון שלי". See
`docs/web.md`.

## Not covered yet

- **Adding a password to a Google-only account**, which needs a recent re-authentication.
- **Changing the email**, which touches verification and the automatic link to Google.
- **Deleting the account**, which touches bots and exchange keys.
- **Listing the devices** one by one: only "all the others" is offered.
- **2FA.** When it lands, changing the password must demand the second factor too, and so must a reset
  (`docs/roadmap.md`).
