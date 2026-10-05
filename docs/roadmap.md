# Roadmap

Living list of what's next. `/new-feature` reads "Committed next" before
starting a new branch and asks first if the branch name skips it.

## Committed next

Nothing is committed: the user picks the next feature. Shipped most recently:
`feature/binance-adapter` (Binance testnet adapter, one connection per sub-account) - see
`docs/binance-adapter.md` - and before it `feature/subaccount-connection-flow` (exchange choice,
editable step-by-step guide, key) - see `docs/connection-guide.md`. Binance is the first exchange;
the user's direction is that more exchanges follow one by one, so nothing in that flow may assume a
single exchange.

## Release conditions for real money (not for the testnet)

- **Binance mainnet:** call `GET /sapi/v1/account/apiRestrictions` and refuse a key that can
  withdraw or transfer, and require `enableSpotAndMarginTrading` for "can trade" (the account flags
  the testnet adapter reads describe the account, not the key); decide how users allowlist our
  server IP; and keep testnet and mainnet uids apart (`ExchangeAccount.exchangeUid` is not scoped
  to a network, which is fine only while the two never share a database). See
  `docs/binance-adapter.md`.

## After that

- **Replacing an exchange key (needed soon after the testnet works)** - a sub-account is now
  unique by the exchange's uid, so a user whose key leaked or expired cannot just add the new key
  as a second account (409), and an account that runs a bot cannot be deleted. They would have to
  delete the bot (its positions become theirs to manage), the account, and start over. Needs a
  "replace key" action on an existing account: verify the new key with the adapter, require the
  **same uid**, then swap the encrypted values in place and keep the connection, the bot and the
  `isUsable` state. Found in the `/code-review` of `feature/binance-adapter` (2026-10-04).
  Note: `/exchange-accounts` no longer has an add form (`chore/exchange-accounts-list-only`);
  it lists, renames and deletes, and an account that shows "לא תקין" has no action there yet, so this is
  where "replace key" belongs. New accounts still come only from the guided flow.

- **Connectivity monitor (release condition before real trading)** - the site can only
  act on a bot while it can reach the user's sub-account. Nothing re-checks an
  account after it is added: `ExchangeAccount.isUsable` is set once and never
  flipped. Needs (with the Binance adapter / the worker): a periodic
  `verifyApiKey` per connected account; on failure mark the account unusable,
  **pause its bot with its own reason** (like `strategy_deactivated`, so it does
  not silently resume when the link returns), and **email the user** (and show it
  on "בוטים" - the page already shows "אין קישוריות" for an unusable account).
  Until this exists the user only learns of a broken link if the flag is set
  some other way. Decided with the user 2026-09-30: "if the user changed
  something in the sub-account and there is no connectivity, the user must
  know, because the site cannot act".
- **Signal worker - what is already decided (2026-09-30, `feature/strategies-pages`)** -
  switching a strategy off **stops the users' bots automatically** and emails
  them; switching it back on **never restarts anyone** - only the owner can turn
  their bot on, and is emailed that the strategy is back; the API refuses to turn
  a bot on while its strategy is off or its account unusable. The site does **not**
  close or manage open positions when a bot stops (strategy off, the user's own
  off, or delete): the user is warned (site and email) that from then on the
  sub-account, including any open position, is theirs to manage. The worker must
  honor this: a bot only trades while its strategy is `active`, the connection is
  `active`, and the account is usable. The deactivation / reactivation emails are
  fire-and-forget; give them a durable queue with the worker.

- **Binance adapter (testnet) - BUILT in `feature/binance-adapter`; the real-browser walk
  below is only PARTLY done and the rest is deferred by the user.** (2026-10-05: walked against
  the real testnet in an isolated in-memory sandbox - a made-up key is refused, a real key
  reaches Binance and the signature is accepted, the uid and SPOT permission are read - but the
  real testnet reports `canWithdraw: true` for every account, so the withdrawal rule refuses every
  testnet key and the connect-an-account -> start-a-bot path could not be walked to the end. The
  user chose to keep developing and to settle this "when we are about to connect to exchanges for
  real"; the options are in `docs/binance-adapter.md`, "Known limits". This stays a release
  condition: do not call exchange connections done, and do not trade, before it is decided and
  walked.) Implements `ExchangeAdapter` from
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
