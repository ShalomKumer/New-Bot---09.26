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

| Path            | Who           | Page                                                               |
| --------------- | ------------- | ------------------------------------------------------------------ |
| `/`             | everyone      | Landing for visitors; greeting + status when in.                   |
| `/register`     | visitors only | Name, email, password, confirmation, Google.                       |
| `/login`        | visitors only | Email, password, Google. Reads `?error=` from the Google callback. |
| `/verify-email` | signed in     | Redeems `?token=` once, resend with 60 s cooldown.                 |
| anything else   | everyone      | Not found.                                                         |

Guards (`components/guards.tsx`): `RequireGuest` sends a signed-in user home
(or to `/verify-email` when unverified); `RequireAuth` sends a visitor to
`/login` and brings them back to the same path and query afterwards, so an
emailed verification link still works after signing in. Return paths must be
in-app (`/...`, never `//host` or a full URL).

## Talking to the API

`api/authClient.ts` is the only place that calls `fetch`. It sends JSON with
`credentials: 'include'`, never touches tokens (they live in httpOnly cookies),
and turns every failure into a typed error:

- `ApiError { status, code, details }` from the `{ error: { code, message } }`
  envelope. The shape is validated; a proxy's HTML error page becomes
  `INTERNAL_ERROR`, not a crash.
- `NetworkError` when the API cannot be reached.

On a 401 the client calls `POST /api/auth/refresh` once (shared between
concurrent requests) and retries; sign-in routes are exempt. `api/messages.ts`
maps codes to Hebrew. Server text is never shown to the user.

`contexts/AuthContext.tsx` checks the session once at boot (`GET /api/auth/me`)
and forgets the user when a signed-in action answers 401.

## Forms

Client-side checks (`pages/auth/validation.ts`) mirror the API's rules - name
2-80, password 10-128, not whitespace only, not containing the email - purely
for fast feedback. The API validates again; its `VALIDATION_ERROR` details are
mapped back onto the fields in Hebrew.

## Tests

`src/test/render.tsx` renders with every provider at a given route;
`src/test/fakeAuthClient.ts` gives a spy-backed `AuthClient` that starts
signed out. Pages are tested through the DOM (labels, roles, accessible
descriptions), never through implementation details.
