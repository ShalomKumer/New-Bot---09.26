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

## An address held by an account that never verified it

A typo, or a stranger, can hold an address for good: nothing removes an unverified account. So **whoever proves
they control the inbox beats an account that never did** - the product is closed to an unverified address
(`requireVerifiedAuth`), so the holder has nothing to lose, and the person who owns the inbox is the only one who
can show they own it. Three ways in, all ending in the same release (`modules/auth/address-claim/release-address.ts`):

| The inbox's owner...                                | What happens                                                                                                                                                                                                                   |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| registers with the address                          | **No account is made.** `POST /api/auth/register` answers `202 { "claimSent": true }` and mails the address a link (`/claim-address#token=`). The name and password typed on the form are not kept anywhere.                   |
| asks to reset the password (`/forgot-password`)     | The same link is mailed instead of a reset link (the answer is still the same `202` for every address). A reset would have handed them the registrant's account: its name, and the consent rows with the registrant's address. |
| signs in with Google (Google vouches for the inbox) | No mail: the holder is released on the spot and a new Google account is made (`docs/google-oauth.md`).                                                                                                                         |

`POST /api/auth/claim-address` takes `{ token, password, displayName, legal }` - the name and the password are
chosen **here**, with the link in hand - and answers `201 { user }` with the cookies of the new account, which is
**verified** (the link went to the inbox and was opened).

| Rule                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Why                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The password and the name are chosen on the claim page, never taken from the registration that asked for the link.                                                                                                                                                                                                                                                                                                                                                        | Anyone can ask for the link by registering with another person's address. If the password typed then were kept, a stranger would set the password of the account that the owner opens.                               |
| Only an **active, ordinary user's, unverified account without Google** is released. A verified one, an admin, a suspended one, one being erased, or an address held for an undo link is never touched; the answer is the ordinary "taken" (`EMAIL_TAKEN`, or `INVALID_ADDRESS_CLAIM_TOKEN` on the claim page).                                                                                                                                                            | Each clause is something a stranger must not be able to take: a verified address is its owner's, an admin or a suspended account is the operator's to deal with, a Google account proved its inbox to Google.        |
| The holder is claimed in **one atomic write** (`closing`, sessions ended) that matches the account as it was read, and only then erased from the map of personal data - the bots, sessions and links first, the account last (`docs/personal-data.md`, "Deleting an account").                                                                                                                                                                                            | A verification that lands first wins; nothing is erased from an account that is still usable. A run that is cut off leaves a `closing` account that `pnpm admin:finish-deletions` finishes.                          |
| The consents and the security log of the released account stay, as in any deletion; **no `ClosedAccount` fingerprint is written**. A log entry `account.address_released` says why the account is gone.                                                                                                                                                                                                                                                                   | The fingerprint connects a later claim of an address to the evidence of the account that had it - here the address was never the holder\'s, and the owner of the inbox must not be linked to a stranger\'s evidence. |
| The link: 60 minutes, single use (atomic `usedAt`, matched on the hash that was looked up), only its SHA-256 stored, **carried in the URL fragment** (`#token=`, which no server - ours, a CDN, a proxy - ever sees: this link needs no session and hands out a signed-in account, like the reset link), **one row per address** (a new link replaces the old), and that row is the 60 s cooldown (one atomic upsert - the unique index on the address refuses a second). | Only the newest link works; two requests at the same moment send one mail. A mail that cannot be sent gives the claim back (`503 EMAIL_NOT_SENT`), at the cost of the older link, which a new row replaced.          |
| The link is not tied to an account: the holder is looked up by the address when the link is redeemed.                                                                                                                                                                                                                                                                                                                                                                     | The holder may have changed meanwhile (verified, deleted, moved away): the answer follows the state at that moment.                                                                                                  |
| A link that fails before the person has an account (a database error) is handed back; a refusal is final.                                                                                                                                                                                                                                                                                                                                                                 | They are told to try again, and the same link must work.                                                                                                                                                             |
| A password that contains the address, or old texts (`LEGAL_VERSION_OUTDATED`), are refused **before** the link is spent.                                                                                                                                                                                                                                                                                                                                                  | A refused form costs the person nothing.                                                                                                                                                                             |

Audit: `auth.address_claim_request` (the cooldown and a failed mail as `failure` with a `reason`), `auth.address_claim`
(`success` with `{ released }`, or `failure` with `unknown`, `used`, `expired`, `address_unavailable`,
`taken_meanwhile`), `account.address_released` under the released account\'s id, and `auth.register` `failure`
with `address_claimable` when a registration was answered with a link. No entry holds the address.

Known and accepted:

- The answer to a registration tells a verified holder (`409 EMAIL_TAKEN`) from an unverified one (`202`). It
  already said that an account exists; it now also says whether it was verified.
- Someone who knows an address can make the site mail it a claim link (once a minute per address, 5 per hour per IP).
  The mail says what the link does and that ignoring it changes nothing - the same reach as the verification mail.
- A moved-to address is not covered: a **verified** account that changes its address to one an unverified account holds
  gets `EMAIL_TAKEN` (and so does an unverified one that corrects its address - nothing there proves the inbox).
- A release that is cut off after the claim leaves the holder `closing`, with the link handed back: the next
  redemption of the same link **finishes the erasure itself** (an unverified `closing` account can only be a release -
  the product is closed to it, so nobody could have asked to delete it - and a verified one is never finished this
  way), and `pnpm admin:finish-deletions` erases it with **no fingerprint** for the same reason. The address stays
  unavailable only until one of the two runs.
- Unverified accounts are still never cleaned up: a typo nobody fixed stays until its owner claims the address.
  A retention rule needs a scheduled job (stage 7).
- A new request replaces the link in an inbox, so anyone who keeps asking (once a minute per address) can keep the
  owner's link from lasting - the same reach as the verification mail, and the owner can ask again.
- Two Google callbacks of one person at the very same moment, with an unverified holder: the loser can see the holder
  `closing` and be told `account_suspended` before the winner's account exists; trying again works.
- A backstop: `releaseUnverifiedAddress` refuses (`blocked`) a holder that owns a bot (`Connection`), though nothing makes
  that possible - erasing it would delete an exchange key without closing a position, which is never a stranger's call.
- "Did you mean gmail.com?" is advice in the browser (`docs/web.md`); the API does not look at it.

## Error codes

| Code                          | Status | Meaning                                                                        |
| ----------------------------- | ------ | ------------------------------------------------------------------------------ |
| `INVALID_VERIFICATION_TOKEN`  | 400    | Unknown, expired, used, or another account's link.                             |
| `INVALID_ADDRESS_CLAIM_TOKEN` | 400    | The claim link is unknown, expired, used, or the address is now properly held. |
| `VALIDATION_ERROR`            | 400    | Token is not 43 base64url characters, or extra fields.                         |
| `UNAUTHORIZED`                | 401    | Not signed in.                                                                 |
| `EMAIL_ALREADY_VERIFIED`      | 409    | Nothing to do.                                                                 |
| `VERIFICATION_COOLDOWN`       | 429    | A link was sent less than a minute ago.                                        |
| `INCORRECT_PASSWORD`          | 400    | The address route: the password is wrong (counted on the login lock).          |
| `ACCOUNT_LOCKED`              | 429    | The address route: too many wrong passwords.                                   |
| `EMAIL_TAKEN`                 | 409    | The address route: the address is taken, or held for its owner's undo link.    |
| `ACCOUNT_CHANGED`             | 409    | The address route: the account moved under the request.                        |
| `NO_PASSWORD`                 | 409    | The address route: the account has no password to prove (defensive).           |

Every attempt is written to the audit log (`auth.email_verification_sent`,
`auth.email_verified`) with the failure reason for us - never for the client.

## Sending email

A mail is content (a `Letter`), and `platform/mail/letter/` puts it in the
one letter every mail of the site shares - the heading, Or, the button with
its link written in full, the time in Israel time and the footer, in HTML and
in plain text (`docs/design/emails.md`, "What stage 4 built"). The services
send through that letter mailer; `platform/mail/mailer.ts` defines the
`Mailer` interface under it, the provider. In development the
**console mailer** writes each email's plain text to the log, so the link can
be copied from the terminal (`pnpm --filter @app/api dev`, look for
`"Email written to the log"`). It refuses to start in `NODE_ENV=production`.

**In production the provider is Amazon SES** (`platform/mail/ses-mailer.ts`, chosen by `platform/mail/resolve-mailer.ts` when the environment
configures it; `docs/deploy.md`). `MAIL_FROM`, `SES_REGION`, `SES_ACCESS_KEY_ID` and `SES_SECRET_ACCESS_KEY` are all four or none, and required in
production, so a production boot without a provider fails at the environment, before anything is sent. A mail is its text, its HTML, and Or's picture
as an **inline attachment by its `cid`** - nothing is fetched from anywhere. **No configuration set is named**, and tracking of opens and clicks
lives in a configuration set, so a single-use link never passes through a redirect of the provider's (iron rule L6). A failure is logged by the
provider's name for it (`MessageRejected`, `TooManyRequestsException`, ...) and thrown as `MailDeliveryError` carrying that name and nothing
else - no address, subject, text or link; the caller decides whether a mail that was not sent matters. One more try is SES's own, for what it calls
retryable; the deadline is 10 seconds. Until the SES account leaves its sandbox, mail goes only to addresses verified in SES. **Not yet run against SES:**
the first real send needs the domain and the key, which are the owner's (`docs/deploy.md`, 5).
