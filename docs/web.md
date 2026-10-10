# Web app

`apps/web` - React 19, Vite, Tailwind 4, React Router 8, Vitest + Testing
Library. Hebrew RTL (`<html lang="he" dir="rtl">`), light by default with a
persisted dark toggle.

## Running

```bash
pnpm dev                        # api on :3000 and web on :5173 together
pnpm --filter @app/web dev      # web only
pnpm --filter @app/web test:run # web tests only
```

In development Vite proxies `/api` to `http://localhost:3000`, so the browser
sees one origin: auth cookies are first-party and CORS is never involved. The
API's `WEB_APP_URL` and `CORS_ORIGINS` already point at `http://localhost:5173`.

In production either serve the built `dist/` behind the same host as the API,
or set `VITE_API_URL` (the API origin) at build time and let CORS do its job.

## Routes

| Path                                            | Who                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Page                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                                             | everyone                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Landing for visitors; greeting + status when in.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `/register`                                     | visitors only                                                                                                                                                                                                                                                                                                                                                                                                                                             | Two options: Google (the main action, a solid pill; `docs/design.md`) and "המשך עם אימייל", which opens the form (name, email, password, confirmation) in its place.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `/login`                                        | visitors only                                                                                                                                                                                                                                                                                                                                                                                                                                             | Two options: Google (the main action) and "המשך עם אימייל", which opens the email and password form in its place ("שכחתי סיסמה" leads to `/forgot-password`). Reads `?error=` from the Google callback.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `/forgot-password`                              | visitors only                                                                                                                                                                                                                                                                                                                                                                                                                                             | Asks for a reset link; always answers "if there is an account, we sent a link"; resend with 60 s cooldown (`docs/password-reset.md`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `/reset-password`                               | everyone                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Opened by the emailed link: reads `#token=` once (and removes it from the URL and the history entry), new password twice. Open to signed-in users too; one who is gets signed out when the password changes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `/undo-email-change`                            | everyone                                                                                                                                                                                                                                                                                                                                                                                                                                                  | The "this was not me" link of an email change (`docs/account.md`): the same page flow as the reset page (`NewPasswordFlow`) - `#token=` read once, new password twice, the two-factor code when the API asks for it - and it puts the old address back. Open to signed-in users too.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `/verify-email`                                 | signed in                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Redeems `?token=` once, resend with 60 s cooldown, and "הכתובת שגויה?" (`FixEmailForm`: the right address + the current password; the address moves, a link goes there, the password leaves the page with the form, the focus returns to the button that opened it).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `/legal/terms`, `/legal/privacy`, `/legal/risk` | everyone                                                                                                                                                                                                                                                                                                                                                                                                                                                  | The legal documents (`docs/legal.md`): a draft notice, the version's date, and the sections as data from `src/legal/`. Linked from the footer of every page.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `/legal/accept`                                 | signed in                                                                                                                                                                                                                                                                                                                                                                                                                                                 | The one page open to an account with documents still to accept (`user.legalPending`): a box with links to them, then on to where the person was going. Guards send every other page here first - except `/bots` and `/account`, which stay open to such an account (to stop its bots and secure the account; the API closes starting or moving a bot).                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `/login/2fa`                                    | visitors only                                                                                                                                                                                                                                                                                                                                                                                                                                             | The second step of signing in for an account with two-factor on: one code field (`TwoFactorCodeInput`: a single input, `autocomplete="one-time-code"`, numeric keypad, spaces dropped; "אין לך את הטלפון? קוד גיבוי" turns it into a plain text field for a backup code - the same switch is on the password-change, reset and turn-off forms), back to where the person was going. A dead sign-in (`SIGN_IN_EXPIRED`) offers the way back to `/login`. Google lands here too (`docs/two-factor.md`).                                                                                                                                                                                                                                                                                                               |
| `/account/add-password`                         | verified                                                                                                                                                                                                                                                                                                                                                                                                                                                  | A Google-only account chooses its first password (twice, with the hidden username field a password manager needs). Right after a Google registration (`?from=register`, skippable with "אחר כך") or from the "סיסמה" card (`?from=account`). The page cannot see the grant cookie: it asks the API how the account signs in, tries, and on `REAUTH_REQUIRED` - or an `?error=` the callback brought back - offers "אימות מחדש מול Google". An account that has a password sees a line and a way to `/account`. `docs/account.md`.                                                                                                                                                                                                                                                                                   |
| `/account/export`                               | verified; open to an account with documents to accept                                                                                                                                                                                                                                                                                                                                                                                                     | The data-export link's page: sign-in first, the token leaves the address bar at once, **nothing is redeemed until "הורדת הקובץ" is pressed** (a scanner that opens the link spends nothing), then the file is made and saved as `my-data-<date>.json`. Another try is offered only when the answer says nothing about the link. `docs/personal-data.md`.                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `/account/confirm-email`                        | verified                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Where the email-change link lands: reads `token` from the query, takes it out of the address bar, redeems it **once** (a `StrictMode` double render does not redeem twice), then says what the address is now - the other devices were signed out, this browser was not - or why it did not work (`INVALID_EMAIL_CHANGE_TOKEN` is one message for every bad link; `EMAIL_TAKEN` and `ACCOUNT_CHANGED` get their own - "ask again", never "refresh", since the link is spent). The token stays in the page's memory, so an answer that says nothing about the link (no connection, a server error - the page then warns that the address may already have changed) offers "נסו שוב" without opening the email again. A visitor is sent to sign in and brought back with the token in the address. `docs/account.md`. |
| `/account`                                      | "החשבון שלי": details (the email - "החלפת כתובת" asks for the new address, the password and, with two-factor on, the code, then says a link went to the new address while the account keeps the old one - and the name renamed in place), change password (current + new twice; a Google-only account is offered "הוספת סיסמה" instead), sign out the other devices (`docs/account.md`). The name in the bar leads here; the phone menu has "החשבון שלי". |
| `/strategies`                                   | verified                                                                                                                                                                                                                                                                                                                                                                                                                                                  | "אסטרטגיות": active strategies, each with "להתחיל לסחור". An admin sees all.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `/strategies/new`                               | admin                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Create a strategy (as a draft); shows the webhook secret once.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `/strategies/:id`                               | verified                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Strategy page + "להתחיל לסחור". An admin also gets the management panel.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `/strategies/:id/start`                         | verified                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Exchange choice, the exchange's step-by-step guide, then the key. See `docs/connection-guide.md`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `/bots`                                         | verified                                                                                                                                                                                                                                                                                                                                                                                                                                                  | "בוטים": the user's own bots - the sub-account each runs on (rename it, replace its key, move the bot to another account), on/off switch, delete (its key goes with it), strategy-off notice.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `/bots/:id/switch-account`                      | verified                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Move a bot to another sub-account or exchange: the exchange choice, the same guide and key form as `/strategies/:id/start`, a check of the key (nothing saved), then a confirmation that writes. The strategy and the exchanges it runs on are read from the bot itself (`connection.bot`), never from the catalog, which lists active strategies only - so a bot whose strategy was switched off can still be moved. The key lives in the page's memory only; `?exchange=…&step=…` is the place in the flow, and a refresh at the confirmation lands back on the key form.                                                                                                                                                                                                                                         |
| anything else                                   | everyone                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Not found (the old `/exchange-accounts` page is gone: a sub-account belongs to its bot).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

Guards (`components/guards.tsx`): `RequireGuest` sends a signed-in user home
(or to `/verify-email` when unverified) - **or back to the path that sent them to sign in**, taken from
`location.state` right here: the login page has not navigated yet when this guard sees the new user, and
without it a person who opened an emailed link while signed out landed on the home page and had to open
the link again (`App.test.tsx`, "brings a visitor back to the link they opened"); `RequireAuth` sends a visitor to
`/login` and brings them back to the same path and query afterwards, so an
emailed verification link still works after signing in. `RequireVerified`
(everything above marked "verified") is `RequireAuth` plus an email-verified
check - the site has no unverified-but-functional tier, so a signed-in but
unverified user is sent to `/verify-email` instead of the page. `RequireAdmin`
adds a role check on top - and, for an admin who has not turned two-factor on, shows
`TwoFactorNeededPage` (the API closes every admin route to such an admin) instead of a page whose every
call would fail. `useAdminAccess()` is the same rule for pages that mix public and admin content:
`isAdmin` is an admin **with** two-factor, `needsTwoFactor` an admin without it (a notice with the way to
`/account`, and no admin calls). It checks the role first: a non-admin, verified or
not, gets `NotFoundPage` (the same as an unknown URL, so the UI never hints
that the page exists), and only an admin with an unverified email is sent
to `/verify-email`. That hiding is presentation - the API answers `403` to a
non-admin on `/api/admin/*` and is the real boundary. There is no separate admin
area: an admin manages strategies on the strategy pages themselves
(`StrategyAdminPanel` inside `StrategyDetailPage`), and non-admins never load the
admin API. Return paths must be
in-app (`/...`, never `//host` or a full URL).

Navigation (`components/Navbar.tsx`): from `sm` (640 px) up the product links sit in
the bar; below that a "תפריט" disclosure button opens the same links in a list under
the bar (`aria-expanded` / `aria-controls`; the current page carries `aria-current`).
It closes on Escape - focus returns to the button unless it had moved into a form
field - on a tap outside the bar, and on any navigation, Back included (it forgets the
location it was opened at, since a history entry keeps its key). A phone would
otherwise have no way to reach "בוטים" (switch on/off, delete) or the strategies.
It appears only when the product links do: never for a visitor or an unverified user.

Page titles: `Layout` sets `document.title` to `<page> · מסחר אוטומטי` from its `title`
prop, so every route has its own title for tabs, history and screen readers.

## Keyboard and screen readers

- **Skip link.** `Layout` starts with "דלג לתוכן", the first Tab stop, hidden until it has focus. It
  moves focus to `<main id="content" tabindex="-1">` from its click handler and does not touch the
  address (a bare `#content` link would be read by the router as a navigation).
- **After a route change** `components/RouteFocus.tsx` (rendered after the routes in `App`) puts focus
  on the new page's `h1` - the control that was pressed is gone with the old page, and the old
  scroll position would otherwise stay. Not on the first render (that is the browser's page load), not
  for `?step=` changes (a page's own business), and not when the page already put focus in its
  content (an `autoFocus` field, or an in-flow heading through `useFocusOnMount`). `h1` and `main`
  are `tabIndex={-1}`; `hooks/focusPageHeading.ts` is the same move for a page whose focused control
  was removed (a deleted bot's card).
- **Silent changes are announced** through one polite live region, `contexts/AnnouncerContext.tsx`
  (`useAnnounce()`, provided in `App` and in the test renderer): "השם נשמר", "הבוט הופעל",
  "הבוט כובה", "הבוט נמחק", "הועתק ללוח", and what to do after a bot starts. The same words twice in
  a row are still spoken twice; they are cleared after 5 s. Errors never go here: they are an
  `Alert`, which interrupts. A text the page already shows inside its own live region (the
  key-replaced note in a card) stays there.
- **A closing confirmation hands the focus back**: the switch-off confirmation to the switch, a
  cancelled delete to "מחיקה", a deleted card to the heading. The warning in each confirmation
  describes both of its buttons (`aria-describedby`), so it is read whichever has focus.
- The spinner is slowed down under `prefers-reduced-motion`, not stopped.

## Talking to the API

`api/http.ts` is the only place that calls `fetch`. `createHttpClient` sends
JSON with `credentials: 'include'`, never touches tokens (they live in
httpOnly cookies), and turns every failure into a typed error:

- `ApiError { status, code, details }` from the `{ error: { code, message } }`
  envelope. The shape is validated; a proxy's HTML error page becomes
  `INTERNAL_ERROR`, not a crash.
- `NetworkError` when the API cannot be reached.

On a 401 the client calls `POST /api/auth/refresh` once (shared between
concurrent requests) and retries; sign-in routes are exempt. `api/messages.ts`
maps codes to Hebrew. Server text is never shown to the user.

`api/authClient.ts` (auth) and `api/botsClient.ts` (strategies, guides and
the user's bots) are both built on top of one `HttpClient` - `main.tsx` creates it
once and passes it to both, so a burst of requests across, say, `AuthContext`'s
boot check and a page's data load still rotates the refresh token exactly
once instead of racing two independent refreshes. `contexts/BotsClientContext`
(`useBotsClient()`) hands the `botsClient` instance down; `contexts/AuthContext.tsx`
does the same for auth state and checks the session once at boot
(`GET /api/auth/me`), forgetting the user when a signed-in action answers 401.

`hooks/useRedirectOnEmailNotVerified.ts` is the second half of the
`RequireVerified` guard: a page's own data call can still come back
`EMAIL_NOT_VERIFIED` (stale client state, a second tab), and this sends the
user to `/verify-email` instead of showing a raw error. Every page that calls
the API - admin pages and per-row actions included - runs it first in each
`catch` (`if (redirectOnUnverified(error)) return;`), for loads and mutations
alike.

## Forms

Client-side checks (`pages/auth/validation.ts`,
`pages/strategies/accountValidation.ts`, `pages/strategies/validation.ts`)
mirror the API's rules - purely for fast feedback. The API validates again;
its `VALIDATION_ERROR` details are mapped back onto the fields in Hebrew via
`api/fieldErrors.ts`'s `invalidFieldsOf`, shared by every page with a form.

**A control that cannot be used right now keeps its focus.** `components/Button.tsx` is
`aria-disabled` (with the click swallowed) while it is `loading` or `disabled` - never the `disabled`
attribute, which can make a browser drop the focus of the key the user just pressed - and a form
holds its fields with `readOnly` while it submits, for the same reason. Enter inside a field
therefore cannot send a second request, and every submit handler also ignores a submit while one is in
flight. Genuinely unavailable options (a "coming soon" exchange, "move up" on the first step) stay
`disabled`. After a failed attempt `hooks/useFocusFirstInvalid.ts` moves focus to the first field
marked `aria-invalid` (a form calls `focusFirstInvalid()` next to the `setErrors` that shows them), and
the form-level message of the earlier attempt is cleared when the next one starts. A longer text
(a strategy's full description) is `components/Textarea.tsx`, with the same label, hint and error as
`Input`; the strategy page keeps its line breaks (`whitespace-pre-line`).

After a bot is started, `StartBotForm` navigates to `/bots` with `{ startedConnectionId }` in the
router state - the id and nothing else - and "בוטים" builds the note from that bot's own card (connected
to the sub-account; next, move the dollars into it at the exchange - "(USDT)" only for a USDT pair; the bot
trades 100% of the balance). The
state is taken out of the history entry once read, so a reload or Back does not say it again.

A destructive action (delete a bot and its key, retire or
delete a strategy, rotate a webhook secret) never fires on the first click: every
page uses the same inline two-step confirm (click → "כן, ..." / "ביטול"
appear in place) rather than a modal or a native `confirm()`. A one-time
secret (a bot's webhook secret, shown on create and on rotate) is rendered
with `components/CopyButton.tsx` and a note that it will never be shown
again - it never touches `localStorage` or a log.

## Tests

`src/test/render.tsx` renders with every provider (auth, bots client, theme, announcer)
at a given route (a path, or a location with state); `src/test/fakeAuthClient.ts` and
`src/test/fakeBotsClient.ts` give spy-backed clients that start signed out / empty. Pages are
tested through the DOM (labels, roles, accessible descriptions), never through implementation
details. `src/test/availability.ts` says what a held control looks like: `expectUnavailable` /
`expectAvailable` for a `Button` (`aria-disabled`; jest-dom's `toBeDisabled` does not see it) and
`expectFieldLocked` / `expectFieldOpen` for a field a form holds with `readOnly`.

## Strategies and bots (UI vocabulary)

The UI says **"אסטרטגיה"** for what the API calls a _bot_ (the thing an admin
publishes) and **"בוט"** for what the API calls a _connection_ (one user's strategy
running on one of their sub-accounts). Only the UI text and routes changed; the API,
models and error codes keep their names.

- A strategy's state, as an admin sees it: `draft` = טיוטה, `active` = פעילה,
  `paused` = לא פעילה. A user only ever sees active strategies; retiring and deleting
  are not offered in the UI (the API still allows them).
- A user's bot switch (`Switch`, `role="switch"`) maps `active` / `paused` on the
  connection and affects **only that user**. It shows what the bot is **doing**, not
  just what was stored: on a switched-off strategy, or with no link to the sub-account
  (`isUsable === false`), the bot reads "לא פעיל" and the switch is held (focusable, the
  reason as its description). Turning a bot **on** is immediate; turning it **off** asks
  first, because from then on the site no longer does entries and exits and the
  sub-account, open position included, is the owner's to manage - the same warning is
  on every stopped bot, in the delete confirmation, on the start-trading page and in
  the emails.
- When an admin switches a strategy off, its users' bots are **stopped automatically**.
  They see it on "בוטים" (badge, reason, a notice above the list) because each connection
  carries a summary of its bot, and they get an email (see `docs/bots-connections.md`).
  When the strategy comes back the bot **stays off** - a note says so, and only the user
  can turn it on.
- An admin deletes a draft from its page (after a confirmation); a strategy that was ever
  active cannot be deleted, and retiring is not offered in the UI.
