# Password reset

Lets someone who forgot their password choose a new one, and makes sure that doing so ends every
session the old password had opened. It is the one email link that is redeemed **without** being
signed in (whoever forgot the password cannot sign in), so it is also the one link that can take
over an account: everything below is built around that.

## Flow

1. The web app's `/forgot-password` calls `POST /api/auth/password-reset/request` with
   `{ "email": "..." }`. The answer is always `202 { "ok": true }`.
2. If the address belongs to an active account with a password, the API emails a link:
   `WEB_APP_URL/reset-password#token=<43 chars>`.
3. `/reset-password` reads `token` from the URL fragment (and removes it from the address bar and
   the history entry), asks for the new password twice, and calls `POST /api/auth/password-reset` with
   `{ "token": "...", "password": "..." }`. On success it answers `200 { "ok": true }`, **signs nobody
   in**, and clears this browser's auth cookies. The user signs in with the new password.

The token lives in the **fragment** (`#token=`), which a browser never sends to any server: not the
API, not the static host or CDN that serves the page, not a proxy in between - so it is in none of their
access logs, and not in a `Referer` either. It is then sent to the API in the request body, never in a URL.
(A verification link uses a query string; that one is only redeemable by the signed-in account it was
issued to, so a logged copy is worth nothing.)

## Rules

| Rule                                                                              | Why                                                                                                                                                                                   |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The request route answers every address identically, and answers first.           | The body, the status and the time it takes say nothing about whether an account exists. The work happens after the reply.                                                             |
| Only the newest link works; each link works once.                                 | A link found later in an inbox or a log is worthless. The single use is one atomic update.                                                                                            |
| Links expire after 60 minutes (`PASSWORD_RESET_TTL_MINUTES`).                     | Shorter than a verification link on purpose: this one can take over an account.                                                                                                       |
| Only the SHA-256 of the token is stored.                                          | A database leak does not hand out valid links.                                                                                                                                        |
| The link is tied to the address it was sent to.                                   | Changing the account's email later must not leave a live link behind.                                                                                                                 |
| One error for every bad link (`INVALID_RESET_TOKEN`).                             | No oracle for which tokens exist, expired, were used, or belong to a suspended account.                                                                                               |
| A new password is checked before the link is spent.                               | A password the policy refuses costs the user nothing; they try another with the same link.                                                                                            |
| An account with two-factor on needs its code too, asked before the link is spent. | The link alone is a mailbox, which is what two-factor is meant not to be enough. A missing or wrong code costs the link nothing (`docs/two-factor.md`).                               |
| Success ends every session of the account.                                        | See "Sessions" below.                                                                                                                                                                 |
| 60 s cooldown per account, plus 5 requests / 15 min per IP.                       | No mail-bombing. The cooldown is one atomic claim on the user, so two requests at once cannot both send.                                                                              |
| A suspended account gets nothing, and cannot redeem a link.                       | Suspension must not be undone by an email.                                                                                                                                            |
| Redeeming verifies the address (`emailVerified: true`).                           | The link reached the inbox, which is the proof verification asks for. (Nothing issues a reset link to an unverified account any more, so only a link issued before then can do this.) |

## Sessions

Revoking refresh sessions is not enough: an access token already out stays valid for up to 15
minutes, and a stolen one could spend that on deleting a bot or moving a trading account. So:

- `User.sessionVersion` is stamped into every access token as the `sv` claim, and into every refresh
  session row as `sessionVersion`.
- `requireAuth` compares the token's `sv` with the user it loads from the database on every request. A
  token without `sv`, or with another value, is refused (`401`). `refresh` does the same with the
  session row: a sign-in that started under an older version cannot refresh, whatever its row says.
  That is what makes the guarantee hold for a sign-in that was in flight while the reset ran, and for a
  reset that died between its two writes. (Rows and users from before the field count as version 0.)
- A successful reset sets the password, `emailVerified`, and `$inc: { sessionVersion: 1 }` in **one**
  write - filtered on the account still being `active` and still having the address the link was sent
  to, because the password is hashed in between - lifts the lockout (`failedLoginCount`,
  `lockedUntil`), and then revokes every refresh session of the user. `refresh` creates the new session
  before it retires the old one, so a refresh racing a reset either fails or leaves a session the
  reset revokes in the same sweep.

## Other kinds of account

| Account                       | `request` does                                                                                                                                                                                                                                                                                                                                |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Password, verified            | Emails the link.                                                                                                                                                                                                                                                                                                                              |
| Password, never verified      | Emails the **address-claim link** instead (`docs/email-verification.md`, "An address held by an account that never verified it"): a reset would hand the inbox's owner the registrant's account - its name and the consent rows with the registrant's address. The owner opens a fresh account on the address and chooses their own password. |
| Google only (no password)     | Emails a notice - "this account signs in with Google" - with **no link**. No token is created.                                                                                                                                                                                                                                                |
| Both Google and a password    | Emails the link, like a password account.                                                                                                                                                                                                                                                                                                     |
| Suspended, or unknown address | Nothing is sent. The audit log records why.                                                                                                                                                                                                                                                                                                   |

A reset never adds a password to a Google-only account: there is no token to redeem.

## Error codes

| Code                       | Status | Meaning                                                                                                                                                                        |
| -------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `INVALID_RESET_TOKEN`      | 400    | Unknown, expired, used, superseded, another address, or a suspended account.                                                                                                   |
| `TWO_FACTOR_CODE_REQUIRED` | 400    | The account has two-factor on and the body carries no `twoFactorCode`. The link is not spent.                                                                                  |
| `INVALID_TWO_FACTOR_CODE`  | 400    | The code is wrong or was already used. The link is not spent.                                                                                                                  |
| `ACCOUNT_LOCKED`           | 429    | Too many wrong codes (the code lock, `docs/two-factor.md`).                                                                                                                    |
| `VALIDATION_ERROR`         | 400    | Not an email; a token that is not 43 base64url characters; a password that breaks the policy (including "contains your email" - `details` points at `password`); extra fields. |
| `UNSUPPORTED_MEDIA_TYPE`   | 415    | The body is not JSON.                                                                                                                                                          |
| `TOO_MANY_REQUESTS`        | 429    | The per-IP limit.                                                                                                                                                              |

The request route returns `400`/`415`/`429` only for a malformed body or the IP limit - never for
anything about the account.

## Emails

Three, each a letter of `docs/design/emails.md` (content only, put in the shared frame by `platform/mail/letter/`) and
sent through `platform/mail/mailer.ts` (the console mailer in development, which logs the link):

- **Reset link** - the 60-minute link.
- **Google-only notice** - tells the user to press "המשך עם Google" on the sign-in page.
- **Password changed** - sent after a successful reset, without holding the answer. A failure to send
  it (or a mailer that hangs) is logged and does not touch the reset: the password has already changed.

Every attempt is written to the audit log (`auth.password_reset_requested`, `auth.password_reset`) with
the reason, for us - never for the client. The log never holds a token or a password.

## The other link that needs no session

The "this was not me" link of an email change (`docs/account.md`, "If the change was not yours") is
redeemed the same way - without a session, from a fragment, choosing a new password, with the two-factor
code asked first - and the web uses the same page flow for both (`NewPasswordFlow`). It differs on purpose
in one thing: it is **not** tied to `sessionVersion` and lives 7 days, because it is the way back for an
owner whose account is in someone else's hands.

## Not covered yet

- **Two-factor** is built (`docs/two-factor.md`): a reset of an account that has it on needs the code
  as well, or the reset would be a way around it. An admin who lost the phone uses `pnpm admin:reset-2fa`,
  not this link.
- **Changing a password while signed in** is `docs/account.md`: it uses the same session-version bump.
- The per-IP limit is the only limit on the request route besides the per-account cooldown; the
  cooldown is invisible to the caller by design.
- **Anyone who knows an address can make its owner's inbox receive a reset email a minute apart, and
  each one replaces the previous link** (only the newest works, as with verification links). The
  cooldown and the per-IP limit bound it; keeping several live links would only put more secrets in
  the inbox, so it was left as is.
- **The uniform answer is not the whole picture.** `POST /api/auth/register` still answers `409
EMAIL_TAKEN` for a registered address, so addresses can be told apart there. That predates this
  feature; closing it means changing the registration flow.

## Web

`/forgot-password` (visitors only) and `/reset-password` (open to everyone, so the link works for
someone who is signed in in the same browser - they are signed out once the password changes). See
`docs/web.md`.
