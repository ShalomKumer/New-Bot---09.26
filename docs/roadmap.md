# Roadmap

Living list of what's next. `/new-feature` reads "Committed next" before
starting a new branch and asks first if the branch name skips it.

## Committed next

- **`feature/strategies-pages` (web; decided with the user 2026-09-30 after the
  bots-connections-ui browser walk)** - restructure the product pages:
  - **"אסטרטגיות"** (today `/bots`, the catalog): active strategies only. Each
    card has a "להתחיל לסחור" button, and clicking the card opens a detail page
    that has the same button.
  - "להתחיל לסחור" leads to a **separate page where the user connects their
    sub-account** (like the old site). The user will specify that flow; until
    then it holds today's account picker.
  - **"בוטים"** (today "החיבורים שלי", `/connections`): the user's own bots,
    active and inactive, each with a simple active/inactive toggle that affects
    **only that user's bot**, never the strategy for everyone.
  - **The admin edits in place on the strategy pages** (create, edit,
    active/inactive) instead of the separate `/admin/bots` area. No deleting a
    strategy - active / not active only. Controls are hidden from non-admins in
    the UI; the API's `requireRole('admin')` stays the real boundary.
  - **An inactive strategy is hidden from users.** Users whose bots use it must
    be told it is no longer active (how - to design; what happens to their open
    positions is money logic, decided with the signal worker).
  - Server-side names (bots, connections) stay; only UI text and routes change.

## After that

- **Binance adapter (testnet)** - implements `ExchangeAdapter` from
  `apps/api/src/exchanges/adapter.ts`. Release condition, not optional: the
  bots-connections-ui golden path (add exchange account → connect to a bot →
  pause/resume → disconnect) could not be exercised end-to-end while this
  adapter didn't exist (every real key was refused with 503) - the user
  accepted shipping the UI on tests alone only on the condition that it gets
  walked in a real browser against testnet once this adapter lands
  (2026-09-20, "אסור לשכוח להעביר את זה לבדיקות אמיתיות" - see project
  memory). Do this before calling the Binance feature done. (2026-09-30: the
  flow was walked once in a real browser against a fake adapter in an isolated
  sandbox - mobile nav, contrast, targets and focus fixed in that PR - but that
  does not replace the testnet walk: a real exchange's latency and errors are
  what is still unseen.)
- **Resume guard on connections (API, money logic)** - `changeStatus` in
  `apps/api/src/modules/connections/connection.service.ts` moves `paused → active`
  without re-checking `exchangeAccount.isUsable`; only `POST /api/connections`
  checks it. A paused connection whose key the exchange later flagged unusable
  can therefore be resumed by calling the API directly. The web UI blocks the
  resume button for such an account, but that is a convenience - the API must
  refuse it (`EXCHANGE_ACCOUNT_NOT_USABLE`). Small `fix/` branch with a test;
  must land before the signal worker, which is what would trade on it. Found by
  `/code-review` on bots-connections-ui, deliberately not fixed inside that PR.
- **Web a11y/UX polish** - left over from the bots-connections-ui browser
  walk: a skip-to-content link; a live region for silent status changes
  (rename saved, bot activated/paused, "הועתק"); a focus target and title
  announcement on client-side route changes; `motion-reduce` for the spinner;
  bot detail's account select lists accounts already connected elsewhere (the
  API refuses them) and its "no suitable account" text does not mention an
  unusable one; admin "תיאור מלא" is a one-line input, should be a textarea;
  a stale form-level alert stays after a field error replaces the cause; the
  "ביטול" that receives `autoFocus` on an inline confirm is disabled while the
  action runs, so a failed attempt leaves focus on `<body>` (move it to the error
  or back to the confirm button); `contrast.test.ts` pulls Node types into the
  whole web type-check via a triple-slash reference.
- Signal worker - durable queue, per-signal fan-out, order execution.
- Password reset.
- 2FA (TOTP), mandatory for admin accounts.

## Deferred, not scheduled

- BullMQ + Redis migration for the signal queue, once real scale needs it.
- Billing (hooks only for now - plans/limits/entitlements, no implementation).
- Futures/leverage (spot, long-only for now).
- Production DB backups + Atlas IP allowlist for the dev machine.
