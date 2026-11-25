# Sign in with Google

## How it works

Authorization Code flow with PKCE, entirely server-side. The browser never
holds a Google token; it ends up with the same httpOnly session cookies as a
password login.

1. `GET /api/auth/google` — the API mints a `state`, a `nonce`, and a PKCE
   verifier, seals them in a signed 10-minute cookie (`gs`, path
   `/api/auth/google`), and redirects to Google.
2. The person picks an account at Google.
3. `GET /api/auth/google/callback?code&state` — the API checks `state`
   against the cookie (constant time), redeems the code with the client
   secret + verifier, verifies the ID token (signature via Google's JWKS,
   issuer, audience, expiry, `nonce`), and signs the person in.
4. Redirect to `WEB_APP_URL/` with session cookies, or to
   `WEB_APP_URL/login?error=<code>` without them. For an account with **two-factor on**, Google is only
   the first factor: no session is issued, the browser gets the challenge cookie and is sent to
   `WEB_APP_URL/login/2fa` (`docs/two-factor.md`) - this holds for the automatic link to a password
   account too.

The redirect target is always derived from `WEB_APP_URL`. Nothing in the
request can change it.

A **brand-new** Google account is the one exception to "redirect to `/`": it has no password, so the
callback also issues the add-password grant and sends it to `/account/add-password?from=register`
(`docs/account.md`, "Google-only accounts"). If the grant cannot be stored the person is signed in all
the same and lands on `/`.

## Proving Google again, to add a password

`GET /api/auth/google/add-password` is the same handshake with one more sealed field: the id of the
signed-in account that asked (`ap` in the signed cookie; a malformed value makes the whole handshake
void, never an ordinary sign-in). It needs a session (a visitor is redirected to `WEB_APP_URL/login`)
and shares the rate limit of the sign-in start. The callback then **starts no session**: it checks that
Google's `sub` is the account's `googleId`, that Google vouches for the email, that the account is active
and has no password, and issues the grant. Every outcome goes to `WEB_APP_URL/account/add-password`
(`?from=account` on success, `?error=<code>` otherwise, and the person stays signed in). The one
exception is a handshake cookie that is missing, expired or tampered with: the callback cannot know the
trip was this one, so it ends the session and goes to `/login?error=invalid_state` like any failed sign-in.

| `error=` on the add-password page | Meaning                                                   |
| --------------------------------- | --------------------------------------------------------- |
| `wrong_account`                   | Google answered with another account than the linked one. |
| `password_already_set`            | The account got a password in the meantime.               |
| any code of the table below       | As there.                                                 |

## Error codes the web app may see

| `error=`            | Meaning                                                                                                                                                                        |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `cancelled`         | The person declined at Google.                                                                                                                                                 |
| `invalid_state`     | Missing/expired handshake cookie or state mismatch. Start again.                                                                                                               |
| `google_failed`     | Google rejected the code or the ID token failed verification.                                                                                                                  |
| `email_unverified`  | Google does not vouch for this email address.                                                                                                                                  |
| `link_required`     | An account with this email exists and cannot be linked automatically (a verified account that already has another Google account; an admin, a suspended or a closing account). |
| `address_held`      | A brand-new account for an address just taken off another account (its owner may still undo the change, `docs/account.md`).                                                    |
| `account_suspended` | The account is suspended.                                                                                                                                                      |
| `server_error`      | Unexpected failure; details are in the server log only.                                                                                                                        |

## Account rules

- Identity is Google's `sub` (subject id), never the email.
- A first-time Google user gets an account with `emailVerified: true` and no
  password. It has accepted
  no legal document either (there is no form where a box could have been): the product stays closed
  to it (`403 LEGAL_CONSENT_REQUIRED`) until it passes `/legal/accept` (`docs/legal.md`).
- An existing account with the same email is linked **only if its email is
  already verified on our side**. Reason: without this rule an attacker who
  pre-registered with your email and their own password would share your
  account after you sign in with Google.
- An existing account that **never verified** its address is not linked and not refused: Google has just vouched
  for the inbox, which the registrant never proved, so that account is **released** - erased the way a deleted account
  is, after one atomic claim (`docs/email-verification.md`, "An address held by an account that never verified
  it") - and a brand-new, verified Google account is made. Nothing of the holder is inherited: no password, no
  name, no session. An admin, a suspended account and one being erased are not released: they stay `link_required`
  (or `account_suspended`).
- Two callbacks of the same person at once (from two browsers or devices - within one browser the second
  start replaces the first one's handshake, and the first gets `invalid_state`) both succeed. The one that
  loses the race - it finds the account the other one has just made or linked, or the unique index refuses
  the account it tried to make, or its atomic link matches nothing - signs in to the other one's account
  (reading it once more where needed); it never gets `link_required` for an account that is its own. A
  callback from a _different_ Google account for an address that is already linked still gets
  `link_required`.
- The link is written only on the account as it was read: still at that address, verified, active, with no
  Google account and no change that ends sessions since (two-factor on or off, a password or email change,
  its undo). Anything else goes back to one fresh read, which decides again - an account that turned
  two-factor on a moment ago gets the code, not a session.
- Password login on a Google-only account fails exactly like a wrong password.
- The account's address can change (`docs/account.md`, "Changing the email"), and the link to Google
  stays: the account is found by `sub`. The auto-link rule above reads the address the account has _at
  that moment_, and its verified flag - which a change sets, since the link proved the new inbox.

## Setup (Google Cloud Console)

1. Create a project (or reuse one) at https://console.cloud.google.com/.
2. **APIs & Services → OAuth consent screen**: External, add app name and
   support email. While in _Testing_, add your own address under _Test users_.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application**
   - Authorized JavaScript origins: `http://localhost:5173`
   - Authorized redirect URIs: `http://localhost:3000/api/auth/google/callback`
4. Put the client ID and secret into `.env` (`GOOGLE_CLIENT_ID`,
   `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, plus `WEB_APP_URL`).
   Never paste them anywhere else.
5. For production, create a **separate** client with the real domain, and
   move the consent screen out of Testing. The authorised origin and the redirect
   are `https://<the host>` and `https://<the host>/api/auth/google/callback`
   (production refuses an address that is not https); `docs/deploy.md`, 6.

## Manual check

With the API running: open `http://localhost:3000/api/auth/google` in a
browser, sign in, and you should land on `WEB_APP_URL/`. Then
`GET http://localhost:3000/api/auth/me` returns your user.
