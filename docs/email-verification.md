# Email verification

Proves that the person who registered with a password controls the address.
`emailVerified` is what lets Google sign-in auto-link to an existing account
(see `docs/google-oauth.md`) and will gate notifications and trading. Password reset does not
need it: it works for an unverified account, and finishing a reset verifies the address (see
`docs/password-reset.md`).

## Flow

1. `POST /api/auth/register` (its body carries `legal`, the terms and privacy versions the person saw -
   `docs/legal.md`) creates the account, signs the user in, and emails
   a link: `WEB_APP_URL/verify-email?token=<43 chars>`. A mail failure is logged
   and does **not** fail the registration.
2. The web app reads `token` from the URL and, **while signed in**, calls
   `POST /api/auth/verify-email` with `{ "token": "..." }`. On success it
   returns the updated `user` (`emailVerified: true`).
3. `POST /api/auth/verify-email/send` with `{}` emails a fresh link to the
   signed-in user. Every older link stops working.
4. `POST /api/auth/verify-email/address` with `{ "email", "currentPassword" }` is for the person who
   mistyped the address at registration (see "Wrong address" below).

## Rules

| Rule                                                          | Why                                                                                                                                                                                               |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A link is redeemed only by the account it was issued to.      | Stops the pre-hijack: attacker registers with _your_ email, you click.                                                                                                                            |
| Redeeming requires being signed in.                           | Same reason - the attacker cannot sign in to your side of that trap.                                                                                                                              |
| Only the newest link works; each link works once.             | A link found later in an inbox or a log is worthless.                                                                                                                                             |
| Links expire after 24 hours (`EMAIL_VERIFICATION_TTL_HOURS`). | Limits the window in which a leaked link matters.                                                                                                                                                 |
| Only the SHA-256 of the token is stored.                      | A database leak does not hand out valid links.                                                                                                                                                    |
| The link is tied to the address it was sent to.               | Changing the account email later must not verify the new address. A change (`docs/account.md`) deletes every verification link and counts as verified itself; a correction (below) replaces them. |
| One error for every bad token (`INVALID_VERIFICATION_TOKEN`). | No oracle for which tokens exist, expired, or belong to whom.                                                                                                                                     |
| 60 s cooldown per account, plus per-IP rate limits.           | No mail-bombing through the resend route.                                                                                                                                                         |

## Wrong address (a typo at registration)

An unverified account is closed out of the account area (`docs/account.md`), so the person who mistyped
their address could not change it. `/verify-email` offers "הכתובת שגויה?" instead: the right address and the
current password.

`POST /api/auth/verify-email/address` takes `{ "email", "currentPassword" }`, from a signed-in account that
is **unverified** (a verified one gets `EMAIL_ALREADY_VERIFIED` and uses the account page, which asks for
more). It answers with the updated `user` - the new address, still `emailVerified: false` - and emails a
fresh link there.

| Rule                                                                                                                                                                                      | Why                                                                                                                                                                                                                                                                                         |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The current password is asked, on the login lock (`proveCurrentPassword`: the attempt is claimed before the password is looked at).                                                       | A stolen session is no faster at guessing than a stranger: the same proof as every other action on an account.                                                                                                                                                                              |
| One atomic write moves the address, only if the account is still active, unverified, without two-factor, on the address that was read, and with the password that was proved.             | A verification, a suspension, a password change or a second correction at the same moment cannot interleave into a half-moved account (`ACCOUNT_CHANGED`). (Two-factor cannot be on for an unverified account - it is offered to verified ones only - so that clause refuses, never helps.) |
| An address that is taken, or held for its owner's "this was not me" link, answers `EMAIL_TAKEN` - the same words as registering with it.                                                  | No new oracle (registering says the same). Moving here proves no inbox, so it must not be a way around the hold (`docs/account.md`).                                                                                                                                                        |
| The new address stays unverified until its link is opened.                                                                                                                                | Nothing in this request proves the inbox.                                                                                                                                                                                                                                                   |
| Every link made for the old address dies: the verification links (the new `send` replaces them) and any reset link.                                                                       | A link that went to the wrong inbox must not work on the corrected account. `verify` also matches the address it checked in its own write, so a link redeemed at the very moment of the correction cannot verify the new, unproven address.                                                 |
| Sessions are not ended.                                                                                                                                                                   | There is nothing to protect yet, and signing the person out in the middle of fixing their address would only be in the way.                                                                                                                                                                 |
| Nobody is told at the old address.                                                                                                                                                        | An unverified address may belong to a stranger (the same rule as an email change).                                                                                                                                                                                                          |
| 5 per hour per IP - the same budget as registering. A mail that cannot be sent is logged and does not fail the request: the address has moved, and the person can ask for the link again. | The route mails an address the caller chooses and needs no new account: it must not be a cheaper way to mail strangers than registering is.                                                                                                                                                 |

Every attempt is written to the audit log as `auth.email_corrected`: on success with `{ from, to }`, on
failure with the `reason` (`already_verified`, `wrong_password`, `locked`, `same_email`, `email_taken`,
`email_held_for_undo`, `email_taken_meanwhile`, `changed_meanwhile`; `no_password` is defensive - every unverified account registered with one).

Known and accepted:

- A "new link" request (`send`/`resend`) that passes its checks in the same few milliseconds as a
  correction can leave the account with a link for the OLD address, and no valid one until the next
  request (the cooldown is 60 s). Nothing can be verified by it - `verify` matches the address - and the
  stranger at the old address only receives a mail whose link cannot be used.
- A registration that loses the race for an address to a correction gets `EMAIL_TAKEN` from the unique
  index (like two registrations racing); it is not a 500.
- An account that becomes verified in another tab keeps showing this page until it is reloaded.

The web side is `FixEmailForm` inside `VerifyEmailPage` (`docs/web.md`).

## Error codes

| Code                         | Status | Meaning                                                                     |
| ---------------------------- | ------ | --------------------------------------------------------------------------- |
| `INVALID_VERIFICATION_TOKEN` | 400    | Unknown, expired, used, or another account's link.                          |
| `VALIDATION_ERROR`           | 400    | Token is not 43 base64url characters, or extra fields.                      |
| `UNAUTHORIZED`               | 401    | Not signed in.                                                              |
| `EMAIL_ALREADY_VERIFIED`     | 409    | Nothing to do.                                                              |
| `VERIFICATION_COOLDOWN`      | 429    | A link was sent less than a minute ago.                                     |
| `INCORRECT_PASSWORD`         | 400    | The address route: the password is wrong (counted on the login lock).       |
| `ACCOUNT_LOCKED`             | 429    | The address route: too many wrong passwords.                                |
| `EMAIL_TAKEN`                | 409    | The address route: the address is taken, or held for its owner's undo link. |
| `ACCOUNT_CHANGED`            | 409    | The address route: the account moved under the request.                     |
| `NO_PASSWORD`                | 409    | The address route: the account has no password to prove (defensive).        |

Every attempt is written to the audit log (`auth.email_verification_sent`,
`auth.email_verified`) with the failure reason for us - never for the client.

## Sending email

`platform/mail/mailer.ts` defines the `Mailer` interface. In development the
**console mailer** writes each email to the log, so the link can be copied
from the terminal (`pnpm --filter @app/api dev`, look for
`"Email written to the log"`). It refuses to start in `NODE_ENV=production`:
a real provider (planned: Resend over HTTPS) must be wired in `app.ts` before
the first production deploy.
