# Roadmap

Living list of what's next. `/new-feature` reads "Committed next" before
starting a new branch and asks first if the branch name skips it.

## Committed next

Nothing standing right now - see "After that" for what's next.

## After that

- **Binance adapter (testnet)** - implements `ExchangeAdapter` from
  `apps/api/src/exchanges/adapter.ts`. Release condition, not optional: the
  bots-connections-ui golden path (add exchange account → connect to a bot →
  pause/resume → disconnect) could not be exercised end-to-end while this
  adapter didn't exist (every real key was refused with 503) - the user
  accepted shipping the UI on tests alone only on the condition that it gets
  walked in a real browser against testnet once this adapter lands
  (2026-09-20, "אסור לשכוח להעביר את זה לבדיקות אמיתיות" - see project
  memory). Do this before calling the Binance feature done.
- Signal worker - durable queue, per-signal fan-out, order execution.
- Password reset.
- 2FA (TOTP), mandatory for admin accounts.

## Deferred, not scheduled

- BullMQ + Redis migration for the signal queue, once real scale needs it.
- Billing (hooks only for now - plans/limits/entitlements, no implementation).
- Futures/leverage (spot, long-only for now).
- Production DB backups + Atlas IP allowlist for the dev machine.
