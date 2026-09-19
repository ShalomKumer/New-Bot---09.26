# Roadmap

Living list of what's next. `/new-feature` reads "Committed next" before
starting a new branch and asks first if the branch name skips it.

## Committed next

1. **`feature/bots-connections-ui`** - the web pages for what
   `feature/bots-connections` just built on the API: catalog, bot detail +
   connect flow, my connections, exchange accounts, admin bot pages.
   Not optional: the user approved splitting bots/connections into
   API-then-UI only on the condition that the UI ships immediately after
   (2026-09-19, "מאשר רק בתנאי שזה לא ישכח" - see project memory). Starting a
   different feature first means asking the user about this one, not
   silently skipping it.

## After that

- Binance adapter (testnet) - implements `ExchangeAdapter` from
  `apps/api/src/exchanges/adapter.ts`.
- Signal worker - durable queue, per-signal fan-out, order execution.
- Password reset.
- 2FA (TOTP), mandatory for admin accounts.

## Deferred, not scheduled

- BullMQ + Redis migration for the signal queue, once real scale needs it.
- Billing (hooks only for now - plans/limits/entitlements, no implementation).
- Futures/leverage (spot, long-only for now).
- Production DB backups + Atlas IP allowlist for the dev machine.
