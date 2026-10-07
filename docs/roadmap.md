# Roadmap

Living list of what's next. `/new-feature` reads "Committed next" before
starting a new branch and asks first if the branch name skips it.

## Committed next

`feature/switch-trading-account` - move a bot to another sub-account or exchange (below,
"Switching a bot's trading account"). Agreed with the user 2026-10-06 ("סומך עליך" on the order).

After it, in this order: the signal worker and the connectivity monitor, then the bot's own numbers.
Shipped most recently: `feature/replace-exchange-key` - a new key for the same sub-account, from the
bot's card (`docs/bots-connections.md`) - and before it `feature/bot-owns-account` - the sub-account
lives inside the bot, there is no accounts page (`docs/bots-connections.md`, "Decision") -,
`feature/binance-adapter` (`docs/binance-adapter.md`) and `feature/subaccount-connection-flow`
(`docs/connection-guide.md`). Binance is the first exchange; the user's direction is that more
exchanges follow one by one, so nothing in the flow may assume a single exchange.

## Release conditions for real money (not for the testnet)

- **Binance mainnet:** call `GET /sapi/v1/account/apiRestrictions` and refuse a key that can
  withdraw or transfer, and require `enableSpotAndMarginTrading` for "can trade" (the account flags
  the testnet adapter reads describe the account, not the key); decide how users allowlist our
  server IP; and keep testnet and mainnet uids apart (`Connection.account.exchangeUid` is not scoped
  to a network, which is fine only while the two never share a database). See
  `docs/binance-adapter.md`.

- **Rate limit on starting a bot (QA, 2026-10-06):** `POST /api/connections` - and, since
  `feature/replace-exchange-key`, `PUT /api/connections/:id/account/key` - makes one signed
  request to the exchange per call, and the only limit is the global per-IP one. Add a per-user
  limit before mainnet, so a verified account cannot burn the server's exchange request weight (a
  Binance 418/429 is treated as "unreachable", which would also hit order placement).
- **Master account vs sub-account (found 2026-10-06):** nothing checks that a key belongs to a
  _sub-account_. The adapter reads the uid, `canTrade`, `canWithdraw` and the SPOT permission only
  (`binance-adapter.ts`), and `subAccountRef` is a label the user typed - so a user can connect their
  main account, and the bot will trade 100% of everything in it. Find out whether Binance exposes
  this on a key (not known); if it does not, the guide must say it in so many words.

## After that

- **Replacing an exchange key - BUILT in `feature/replace-exchange-key`** (rules in
  `docs/bots-connections.md`). One thing it deliberately leaves to the worker (the user agreed to
  defer it, 2026-10-07): nothing sets a bot to `disabled` yet, so replacing a key on one is allowed
  but does not bring it back. When the worker starts disabling bots for a bad key, decide how a
  disabled bot returns after a verified replacement. Recommended: back to `paused`, never straight
  to `active` - the same rule as a strategy that comes back - with the owner turning it on.
- **Switching a bot's trading account (next - `feature/switch-trading-account`)** - decided
  with the user 2026-10-06. It reuses `verifyExchangeKey`; unlike a replaced key, the account's uid
  changes, so the unique index on `{ account.exchange, account.exchangeUid }` is what protects the
  new account, and the old one is gone in the same update. A user who bought a strategy for a period, and ran it on Binance, can move
  the **same bot** to another sub-account, or another exchange, without losing the strategy or its
  history (orders point at the bot, `connectionId`). The flow: a button on the bot ("החלפת חשבון
  מסחר"), then the same step-by-step guide and key form as starting a bot. **Nothing is saved until
  everything has succeeded**: the new key is verified without storing it (it lives only in the
  browser), the user confirms, the server verifies it again (never trust "already verified" from the
  browser), and one atomic update re-points the bot at the new sub-account while the old one - keys
  included - is gone. A sub-account that no bot runs on is never kept on the site. If the user leaves
  midway, nothing was written, and the screen says so up front. The confirm screen says: open
  positions at the old account do not move; the old account will no longer receive orders; delete its
  key at the exchange.
  - **Long-only makes funding simple, and it is the user's job**: the account holds either the coin
    (the bot is in a position) or USDT/USD (it is not), so they move the coin or the dollars. If the
    bot holds a coin and the new account holds dollars, the next sell does nothing (there is nothing
    to sell) and the next buy spends 100% of the dollars on the right coin.
  - **The bot stays on during the swap.** If a signal is being executed at that moment, it goes
    first, the user is told what ran in the old account (so they know whether to move a coin or
    dollars), and the swap starts again. This needs the worker to set a short lock, with an expiry,
    on the bot while it executes a signal, and to refuse to start an order if the bot's account
    changed since it read it. Without it the old account could receive an order after the user
    confirmed.
  - Another exchange needs its own adapter and guide (Coinbase is not even in `exchangeIdSchema`).
  - Orders must keep the account's label and exchange as they were, so history still reads right
    after the account is gone (worker feature).
- **Connectivity monitor (release condition before real trading)** - the site can only
  act on a bot while it can reach the user's sub-account. Nothing re-checks an
  account after it is added: `Connection.account.isUsable` is set once and never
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

- **Signal worker - what the bot/sub-account design adds (2026-10-06)** - a sell signal for a coin
  the account does not hold is a no-op (not an error, not a buy); a buy with no quote balance is a
  recorded failure the user is told about, and the bot stays on; the swap lock above; orders keep a
  snapshot of the account's label and exchange. Order idempotency is keyed on the connection, and a
  deleted-and-restarted bot is a new connection: fan a signal out only to bots created before it, and
  load a bot's keys through one explicit function (a query that selects `account` as a whole
  would pull them in).
- **A bot's own numbers (after the worker)** - the user sees, per bot and with the permission the
  site has: what the sub-account holds (coins / USDT), what that is worth in dollars or shekels,
  how many trades (buys and sells) the bot made **while it was on**, and the profit in percent **since
  the bot started** (not the strategy's own track record - that is another page). Profit is
  computed from the bot's trades, not from the balance: the user deposits and withdraws, and a
  balance that doubled because of a deposit is not a 100% gain. Needs the adapter to read balances
  and a source for the rates.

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
  bots-connections-ui golden path (start a bot →
  pause/resume → delete) could not be exercised end-to-end while this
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
- **Web a11y/UX polish, from `feature/bot-owns-account`:** a short success note after a bot starts
  (today the user lands on "בוטים" with nothing said), including the next step - move the money into
  the sub-account; the delete / turn-off note is not read when focus lands on the safe "ביטול"
  (point `aria-describedby` at it); a live region for "name saved".
- **Web a11y, from `feature/replace-exchange-key`:** the field border (`line`) is about 1.5:1 against
  the page in light and about 1.7:1 in dark; WCAG 1.4.11 asks 3:1 for the boundary of a control that
  the label alone does not identify. It is every input on the site, so it is a decision about the
  locked tokens (`docs/design.md`), not something one feature fixes. The text buttons in a card
  (`TextButton`) are 36px high; the pill buttons are 44px on a phone.
- Signal worker - durable queue, per-signal fan-out, order execution.
- Password reset.
- 2FA (TOTP), mandatory for admin accounts.

## Deferred, not scheduled

- **Several bots on one strategy.** Today a user runs a strategy once (unique `{ userId, botId }`);
  more exposure means more money in the one sub-account. Allowing N would mean changing that index,
  giving each bot a name to tell them apart, and a limit - which belongs with purchases, below. The
  one-sub-account-one-bot index already stops two bots sharing a balance.
- **Purchases.** What a user bought (a strategy, for a period) belongs to the **user and the
  strategy, with an expiry** - never to a sub-account or a bot, so switching the sub-account or
  deleting the bot never loses it. Billing is still hooks only.

- BullMQ + Redis migration for the signal queue, once real scale needs it.
- Billing (hooks only for now - plans/limits/entitlements, no implementation).
- Futures/leverage (spot, long-only for now).
- Production DB backups + Atlas IP allowlist for the dev machine.
