# The check that keeps bots out of the public forms

Stage 7, `feature/forms-turnstile` (iron rule S7, rule 24; it touches L1, L3, L4, L5, L6, L7, L8, H1, A1, A3, A5, S1, S3, S4, S9).
Cloudflare Turnstile, not reCAPTCHA (a Google script with tracking cookies). Three forms carry it; everything else does not.

## What is checked, and what is not

| Form                                 | Route                                   | Action           | Checked                                        |
| ------------------------------------ | --------------------------------------- | ---------------- | ---------------------------------------------- |
| Registration                         | `POST /api/auth/register`               | `register`       | yes                                            |
| Password-reset request               | `POST /api/auth/password-reset/request` | `password-reset` | yes                                            |
| Contact, as a visitor                | `POST /api/contact`                     | `contact`        | yes                                            |
| Sign-in                              | `POST /api/auth/login`                  |                  | **no, on purpose**                             |
| Contact, signed in                   | `POST /api/contact/me`                  |                  | no (a session is already a person)             |
| Password reset with the new password | `POST /api/auth/password-reset`         |                  | no (the link is secret and single-use)         |
| Taking over an unverified address    | `POST /api/auth/claim-address`          |                  | no (the emailed link is secret and single-use) |

**The sign-in is not checked.** A person who has a bot on real money must always be able to sign in and stop it, even when Cloudflare is
down or a blocker hides its script. The sign-in is held by the lock and the limits (`docs/account.md`). This is the user's decision of
2026-12-09.

**No consent banner.** The check is treated as strictly necessary security of three forms, and the policy says what Cloudflare receives
(the user's decision, 2026-12-09). What the script keeps in the browser was **not verified** (see "Known limits").

## The flow

1. A page with one of the three forms mounts. Nothing is loaded yet.
2. The page asks `GET /api/bot-check` (open to visitors, `no-store`) for `{ siteKey }`. `null` means the check is off: the form is sent as it
   always was, with no proof, and Cloudflare is never contacted.
3. With a key, the page adds Cloudflare's script (`https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit`), once, and draws the
   widget for the form's `action`. The widget is invisible unless the visitor has something to do.
4. The visitor fills the form. A proof comes in the background. A send waits for it (up to 20 seconds - and without a limit while the widget is asking the visitor to tick a box; a wait that ends with no answer at all draws the widget again for the next try).
5. The request goes out with the proof in the header `x-bot-check` (a header, so no body changes).
6. The server checks the proof with Cloudflare, after everything that can fail for free.
7. A proof is good once, whatever the answer was: the page asks for a new one after every send that reached the network, including the
   "send a new link" button of the registration notice and of the reset answer.

## The server (`apps/api/src/platform/security/bot-check/`)

- The order on each route: limiter, `requireJsonBody`, `validateBody`, `botCheck.gate(action)`, handler. A typo costs the visitor no proof
  and costs us no call to Cloudflare.
- A missing, empty or longer-than-2048-character header is `403 BOT_CHECK_FAILED` with no call to Cloudflare.
- One `POST` to `https://challenges.cloudflare.com/turnstile/v0/siteverify`, form-urlencoded, with the secret and the response **only** (no
  `remoteip`: the visitor's address is not sent from our server), a 5 second timeout, and an injected `fetch` for the tests.
- The outcomes:
  - `passed` goes on;
  - `refused` (Cloudflare says the proof is wrong, spent or expired) is `403 BOT_CHECK_FAILED`;
  - `unavailable` (network, timeout, a status of 500 or more, a body that is not the expected shape, `internal-error`) is
    `503 BOT_CHECK_UNAVAILABLE` and a warning in the log;
  - `misconfigured` (`missing-input-secret`, `invalid-input-secret`) is the **same** 503 body and an error in the log. The visitor is never
    told they failed, and never told about the key.
- Error codes from Cloudflare are filtered to `/^[a-z0-9-]{1,64}$/`, at most 8, before they reach a log.
- **In production** a success must also name the form's `action` and the site's own hostname (from `WEB_APP_URL`, compared without case). A good proof that fails this is refused with our own words `hostname-mismatch` or `action-mismatch`, and the API writes one warning for it (never the proof): a widget whose host name list lacks the site's name would otherwise refuse every visitor in silence.
  A proof made for the registration is refused at the contact form; a proof made on another site is refused here. Outside production neither
  is asked, because Cloudflare's dummy keys answer `example.com` and no action.

### Configuration

| Variable               | Rule                                                     |
| ---------------------- | -------------------------------------------------------- |
| `TURNSTILE_SITE_KEY`   | public; `[A-Za-z0-9_-]{20,100}`                          |
| `TURNSTILE_SECRET_KEY` | secret; same shape; never logged, never sent to a client |

Both or neither. **Required in production** (`platform/env/rules.ts`): the API refuses to boot without them, and says which one is missing by
name, never by value. In development and tests, with neither set, the check is off (`disabledBotCheck`, `siteKey: null`).

## The web app (`apps/web/src/lib/botCheck/`, `dna/form/BotCheckBox.tsx`)

- `useBotCheck(action)` is called by the page's own hook (not by the form), so its state survives the switch from the form to the notice.
  It exposes `attach` (the element the widget is drawn in), `visible`, `needsAction` and `withProof(send)`.
- The script is loaded only when a place for the widget is on the screen: never on the sign-in page, never on a page without one of the
  three forms. A script that did not load is tried again on the next press.
- The widget is drawn with `action`, the site's own saved theme (never `auto`, which follows the system and can disagree with the page),
  `language: 'he'`, `appearance: 'interaction-only'`, and `size: 'flexible'` where the place is at least 300 px wide (Cloudflare's own minimum for it), `'compact'` below that
  (the flexible widget is never narrower than 300 px and would leave the card at 320 px).
- When the visitor has to tick a box, the page says so in a status line (`role="status"`, announced) and the widget's own box is a
  keyboard stop.
- A line under each form names the check and links the policy. It shows only when the check is on.
- A send with no proof in time says so (`BotCheckUnreachableError`, nothing is sent). The words for each case are in `api/messages.ts`:
  `BOT_CHECK_FAILED` ("the check did not pass"), `BOT_CHECK_UNAVAILABLE` ("not available now, try in a few minutes") and the browser-side
  failure ("a blocker or the network may be stopping it"). The contact page adds that a person with an account can sign in and write from
  there, where there is no check.
- Removing the widget on unmount makes the check safe under React's StrictMode.

## Privacy, consent and the policy

- The policy version is **2026-12-10** (`CURRENT_LEGAL_VERSIONS.privacy`; `2026-12-09` had already run on the server, so the date moved
  forward and everyone is asked again). It names Cloudflare, Inc. in the data collected, the purposes, the recipients, the transfer outside
  the country and the cookies section.
- What Cloudflare receives: the visitor's address and browser details, on those three forms. By its own statement it also uses them to improve
  its detection. The site does not store the proof or the result, and sends Cloudflare no form content and no visitor address.
- The policy does **not** say the check uses no cookies or storage (H1): that was not verified.
- Nothing is stored by us, so the personal-data map is unchanged.

## What is logged

The API's access log writes the request headers, with `authorization` and the cookies redacted by the logger; `x-bot-check` is redacted the same
way (`platform/logger.ts`, pinned in `logger.test.ts`), because a live proof, good once for a few minutes, has no business in a log. On a failure
the check logs only Cloudflare's own error codes (a fixed word list, at most 8), never the proof or the key. Caddy's access log also writes request
headers, so its filter deletes `X-Bot-Check` (pinned in `deploy-files.test.mjs`).

## Content security policy

`deploy/caddy/Caddyfile`: `script-src 'self' https://challenges.cloudflare.com` and `frame-src https://challenges.cloudflare.com`, as Cloudflare's
own reference asks, and no other host anywhere. `scripts/deploy-files.test.mjs` pins both and fails for any other host in the policy;
`scripts/smoke.mjs` reads it from the running site.

## Trying it

- **In tests:** `apps/web/src/test/fakeTurnstile.ts` puts a fake of Cloudflare's script on the window (the page's loader finds it and adds no
  script); `fakeBotCheckClient.ts` is a client whose key is `null`, so no other page test shows a widget. The server side injects a fake
  `fetch`. Nothing in the tests reaches Cloudflare.
- **On a development machine with Cloudflare's dummy keys** (they work on any host): `TURNSTILE_SITE_KEY=1x00000000000000000000AA` and
  `TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA` (always pass); the site key `3x00000000000000000000FF` forces the visible
  challenge. The dummy widget shows a red strip saying it is for testing: that is Cloudflare's own.
- The CI rehearsal of the deploy (`deploy/rehearse.sh`) runs with dummy keys; its smoke test posts no form.

## Known limits

- **The real keys have not been used.** The first real proof is the owner's own key on the server. What was checked: the three forms with
  Cloudflare's real script and the dummy keys, in a browser, under the real header lines of the Caddyfile (no policy violation, the proof
  reached the API in `x-bot-check`).
- **Cookies and storage of Cloudflare's frame** are not readable from the page and were not listed. If a later look finds one that is not
  strictly necessary, a consent step comes first (iron rule 2) and the widget waits for it.
- `Referrer-Policy: no-referrer` was in force in that walk. With a real key the hostname Cloudflare reports is also checked by the API, so
  a widget whose hostname list lacks the site's name makes every proof `refused`.
- **A visitor who cannot pass the check at all** (a blocker that cannot be switched off, a browser too old for the widget) cannot register, ask for
  a reset or write as a visitor. The page says why in words and to try another browser or network; there is no human alternative yet, because the
  operator's contact address is still a placeholder (L11). The visible step Cloudflare may ask for is one box to tick, not a puzzle.
- When Cloudflare is down the three forms answer `503`. The sign-in, the signed-in contact form and every other route are unaffected.
- Adding a form: add its action to `BOT_CHECK_ACTIONS` in `@app/shared`, put `botCheck.gate('<action>')` after its `validateBody`, call
  `useBotCheck('<action>')` in the page's hook and render `BotCheckBox` in each view that holds the button, then add the route to
  `bot-check.routes.test.ts`.
