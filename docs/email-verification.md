# Email verification

Proves that the person who registered with a password controls the address.
`emailVerified` is what lets Google sign-in auto-link to an existing account
(see `docs/google-oauth.md`) and will gate notifications and trading. Password reset does not
need it: it works for an unverified account, and finishing a reset verifies the address (see
`docs/password-reset.md`).

## Flow

1. `POST /api/auth/register` creates the account, signs the user in, and emails
   a link: `WEB_APP_URL/verify-email?token=<43 chars>`. A mail failure is logged
   and does **not** fail the registration.
2. The web app reads `token` from the URL and, **while signed in**, calls
   `POST /api/auth/verify-email` with `{ "token": "..." }`. On success it
   returns the updated `user` (`emailVerified: true`).
3. `POST /api/auth/verify-email/send` with `{}` emails a fresh link to the
   signed-in user. Every older link stops working.

## Rules

| Rule                                                          | Why                                                                                                                                                           |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A link is redeemed only by the account it was issued to.      | Stops the pre-hijack: attacker registers with _your_ email, you click.                                                                                        |
| Redeeming requires being signed in.                           | Same reason - the attacker cannot sign in to your side of that trap.                                                                                          |
| Only the newest link works; each link works once.             | A link found later in an inbox or a log is worthless.                                                                                                         |
| Links expire after 24 hours (`EMAIL_VERIFICATION_TTL_HOURS`). | Limits the window in which a leaked link matters.                                                                                                             |
| Only the SHA-256 of the token is stored.                      | A database leak does not hand out valid links.                                                                                                                |
| The link is tied to the address it was sent to.               | Changing the account email later must not verify the new address. A change (`docs/account.md`) deletes every verification link and counts as verified itself. |
| One error for every bad token (`INVALID_VERIFICATION_TOKEN`). | No oracle for which tokens exist, expired, or belong to whom.                                                                                                 |
| 60 s cooldown per account, plus per-IP rate limits.           | No mail-bombing through the resend route.                                                                                                                     |

## Error codes

| Code                         | Status | Meaning                                                |
| ---------------------------- | ------ | ------------------------------------------------------ |
| `INVALID_VERIFICATION_TOKEN` | 400    | Unknown, expired, used, or another account's link.     |
| `VALIDATION_ERROR`           | 400    | Token is not 43 base64url characters, or extra fields. |
| `UNAUTHORIZED`               | 401    | Not signed in.                                         |
| `EMAIL_ALREADY_VERIFIED`     | 409    | Nothing to do.                                         |
| `VERIFICATION_COOLDOWN`      | 429    | A link was sent less than a minute ago.                |

Every attempt is written to the audit log (`auth.email_verification_sent`,
`auth.email_verified`) with the failure reason for us - never for the client.

## Sending email

`platform/mail/mailer.ts` defines the `Mailer` interface. In development the
**console mailer** writes each email to the log, so the link can be copied
from the terminal (`pnpm --filter @app/api dev`, look for
`"Email written to the log"`). It refuses to start in `NODE_ENV=production`:
a real provider (planned: Resend over HTTPS) must be wired in `app.ts` before
the first production deploy.
