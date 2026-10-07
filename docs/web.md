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

| Path                       | Who           | Page                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------------------------- | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                        | everyone      | Landing for visitors; greeting + status when in.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `/register`                | visitors only | Name, email, password, confirmation, Google.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `/login`                   | visitors only | Email, password, Google. Reads `?error=` from the Google callback.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `/verify-email`            | signed in     | Redeems `?token=` once, resend with 60 s cooldown.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `/strategies`              | verified      | "אסטרטגיות": active strategies, each with "להתחיל לסחור". An admin sees all.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `/strategies/new`          | admin         | Create a strategy (as a draft); shows the webhook secret once.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `/strategies/:id`          | verified      | Strategy page + "להתחיל לסחור". An admin also gets the management panel.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `/strategies/:id/start`    | verified      | Exchange choice, the exchange's step-by-step guide, then the key. See `docs/connection-guide.md`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `/bots`                    | verified      | "בוטים": the user's own bots - the sub-account each runs on (rename it, replace its key, move the bot to another account), on/off switch, delete (its key goes with it), strategy-off notice.                                                                                                                                                                                                                                                                                                                                                                               |
| `/bots/:id/switch-account` | verified      | Move a bot to another sub-account or exchange: the exchange choice, the same guide and key form as `/strategies/:id/start`, a check of the key (nothing saved), then a confirmation that writes. The strategy and the exchanges it runs on are read from the bot itself (`connection.bot`), never from the catalog, which lists active strategies only - so a bot whose strategy was switched off can still be moved. The key lives in the page's memory only; `?exchange=…&step=…` is the place in the flow, and a refresh at the confirmation lands back on the key form. |
| anything else              | everyone      | Not found (the old `/exchange-accounts` page is gone: a sub-account belongs to its bot).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

Guards (`components/guards.tsx`): `RequireGuest` sends a signed-in user home
(or to `/verify-email` when unverified); `RequireAuth` sends a visitor to
`/login` and brings them back to the same path and query afterwards, so an
emailed verification link still works after signing in. `RequireVerified`
(everything above marked "verified") is `RequireAuth` plus an email-verified
check - the site has no unverified-but-functional tier, so a signed-in but
unverified user is sent to `/verify-email` instead of the page. `RequireAdmin`
adds a role check on top and checks the role first: a non-admin, verified or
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

A destructive action (delete a bot and its key, retire or
delete a strategy, rotate a webhook secret) never fires on the first click: every
page uses the same inline two-step confirm (click → "כן, ..." / "ביטול"
appear in place) rather than a modal or a native `confirm()`. A one-time
secret (a bot's webhook secret, shown on create and on rotate) is rendered
with `components/CopyButton.tsx` and a note that it will never be shown
again - it never touches `localStorage` or a log.

## Tests

`src/test/render.tsx` renders with every provider (auth, bots client, theme)
at a given route; `src/test/fakeAuthClient.ts` and `src/test/fakeBotsClient.ts`
give spy-backed clients that start signed out / empty. Pages are tested
through the DOM (labels, roles, accessible descriptions), never through
implementation details.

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
