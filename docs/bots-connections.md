# Strategies, bots, and their sub-accounts

Two models, two route groups, one job: let an admin publish a **bot** (a strategy: pair +
timeframe), and let a user start a **connection** on it - what the UI calls the user's "בוט".
A connection is the strategy plus the exchange sub-account it trades on, with that sub-account's
API key. There is no separate "exchange account": the sub-account lives inside the connection (see
"Decision" below). The signal worker (a later feature) is what actually trades - this feature only
sets up the wiring, safely.

(In the UI, "אסטרטגיה" is what the API calls a bot, and "בוט" is what the API calls a connection.)

## Routes

| Route                                     | Who                | What                                                                                                                                                                                                                                                   |
| ----------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /api/admin/bots`                    | admin              | Create a draft bot. Returns the webhook secret **once**.                                                                                                                                                                                               |
| `GET /api/admin/bots`, `GET /:id`         | admin              | List/get any bot, any status.                                                                                                                                                                                                                          |
| `PATCH /api/admin/bots/:id`               | admin              | Edit name/description/symbol/timeframe/exchanges.                                                                                                                                                                                                      |
| `PATCH /api/admin/bots/:id/status`        | admin              | `draft→active→paused↔active→retired`.                                                                                                                                                                                                                  |
| `POST /api/admin/bots/:id/rotate-secret`  | admin              | New webhook secret, shown once.                                                                                                                                                                                                                        |
| `DELETE /api/admin/bots/:id`              | admin              | Only while still `draft`.                                                                                                                                                                                                                              |
| `GET /api/bots`, `GET /:id`               | any signed-in user | Catalog: `active` only (404 otherwise), no `key`.                                                                                                                                                                                                      |
| `POST /api/connections`                   | owner              | Start a bot: the strategy and its sub-account with the key. Verifies the key through the exchange adapter, then stores both in one write.                                                                                                              |
| `GET /api/connections`, `GET /:id`        | owner              | List/get the caller's own bots, each with a `bot` (strategy) and an `account` summary.                                                                                                                                                                 |
| `PATCH /api/connections/:id/account`      | owner              | Rename the sub-account (`label`) only - not the credentials.                                                                                                                                                                                           |
| `PUT /api/connections/:id/account/key`    | owner              | Replace the key and secret of the bot's own sub-account (`apiKey`, `apiSecret` only). Same verification as starting a bot, and the key must belong to the **same** sub-account.                                                                        |
| `POST /api/connections/:id/account/check` | owner              | Ask whether a key could become the bot's **new** account (`exchange`, `apiKey`, `apiSecret`). Makes the same checks as moving the bot and writes nothing. Answers `{ verified: true }`.                                                                |
| `PUT /api/connections/:id/account`        | owner              | Move the bot to another sub-account, on this exchange or another (`exchange`, `label`, `subAccountRef`, `apiKey`, `apiSecret`). Verifies again, then re-points the bot in one atomic update; the old account and its keys are gone in that same write. |
| `PATCH /api/connections/:id/status`       | owner              | `active↔paused` only; turning **on** needs an active strategy and a usable account.                                                                                                                                                                    |
| `DELETE /api/connections/:id`             | owner              | Deletes the bot with its sub-account and keys; the sub-account is free again.                                                                                                                                                                          |

"Owner" routes are always scoped to `req.user` and 404 - never 403 - for
another user's resource, so a guessed id never confirms it exists.

Every route in this feature - both groups above - additionally requires a
**verified email** (`requireVerifiedEmail` in `modules/auth/auth.middleware.ts`,
wired in `app.ts` as `requireVerifiedAuth = requireAuth + requireVerifiedEmail`).
The site has no unverified-but-functional tier: a signed-in user who has not
clicked their verification link gets `403 EMAIL_NOT_VERIFIED` from every route
here, admin or not. `/api/auth/*` is the only exception (it must stay reachable
so an unverified user can resend the link, check `/me`, or log out).

## Rules

| Rule                                                                                                               | Why                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A sub-account runs at most one bot, on the whole site.                                                             | Identified by the exchange's own account id read at verification (`docs/binance-adapter.md`) and enforced by the unique index on `{ account.exchange, account.exchangeUid }` - retyping the name does not get around it. This is the mechanism that makes "trade 100% of the sub-account balance" safe, and nothing in application code can bypass it.                                                                                                                                                                                                                       |
| A sub-account never exists without its bot.                                                                        | It is inside the connection document: starting a bot is one write, deleting it takes the keys with it, nothing can be left half-done.                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| A replacement key must belong to the same sub-account.                                                             | The exchange's own id for the new key must equal the stored one (`EXCHANGE_ACCOUNT_MISMATCH`). Another sub-account is a different feature (moving a bot), and the answer never says whether that account is taken by someone else. The same id is also in the filter of the update, so a key can only ever land on the account it was verified against.                                                                                                                                                                                                                      |
| Replacing a key changes the key and nothing about the bot.                                                         | Both encrypted values, `isUsable: true` and the verification time are written in one update, so a reader never sees a key from one pair and a secret from the other. A paused bot stays paused and an active one stays active - only the owner turns a bot on. The old key stays valid at the exchange until the user deletes it there; the site says so, it cannot do it. A refused or failed replacement leaves the old key exactly as it was.                                                                                                                             |
| Moving a bot is checked first, written once, and writes the whole account.                                         | The check route asks the exchange and saves nothing; the move verifies the key again - "already checked" from the browser is never trusted - and then does ONE `findOneAndUpdate` that sets `account` as a single value, so nothing of the old account (keys, uid, an error mark) can survive beside the new one. The update's filter names the account the user was shown (exchange and uid), so a second move that raced the first gets `ACCOUNT_CHANGED_CONCURRENTLY` instead of overwriting it. A refusal or a failure at any point leaves the bot exactly where it was. |
| A key that belongs to the account the bot is already on is not a move.                                             | `SAME_EXCHANGE_ACCOUNT`: that is replacing a key. Said plainly, because it is the user's own account.                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| The sub-account moved to must be free; the answer is the same whoever holds it.                                    | `EXCHANGE_ACCOUNT_TAKEN`, by an early look and, if two requests race, by the unique index on `{ account.exchange, account.exchangeUid }` at the write. The same uid on another exchange is another account. The account left behind is free for anyone the moment the move is written.                                                                                                                                                                                                                                                                                       |
| A move waits for a signal that is being executed, and never the other way round.                                   | `Connection.signalLockUntil` is held by the signal worker with an expiry; the move's filter refuses while it is in the future (`SIGNAL_IN_PROGRESS`, the user is told to wait a moment and press again). Nothing writes the lock yet - the worker does, and must also refuse to place an order if the bot's account changed since it read it. Never shown to clients.                                                                                                                                                                                                        |
| Moving a bot changes its account and nothing about the bot.                                                        | Same bot: id, owner, strategy, history (orders point at the bot), and its status - active stays active, paused stays paused, `disabled` stays `disabled`. It is allowed whatever the strategy's state: the owner can always repoint a bot. Open positions and funds do **not** move; the screen says so before the user confirms, and says the old key stays valid at the exchange until they delete it there.                                                                                                                                                               |
| A key with withdrawal permission is refused; nothing is saved.                                                     | Checked before the key is ever encrypted or stored (`WITHDRAWAL_PERMISSION_DETECTED`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| A key is verified through an `ExchangeAdapter` before it is trusted.                                               | No adapter registered for that exchange yet → `503`, not a silent accept.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| A user runs a strategy once.                                                                                       | Unique index on `{ userId, botId }`: subscribing twice would double every trade.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| The exchange's own error text is never shown to the client.                                                        | It could describe internals we don't control; only our own generic message is returned.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Starting a bot needs an `active` strategy that supports the chosen exchange, and the user must not already run it. | Each is checked, with its own error code, **before** the exchange is asked about the key: a request that cannot succeed never sends the key anywhere.                                                                                                                                                                                                                                                                                                                                                                                                                        |
| The key and secret are bound to their bot and field.                                                               | AES-256-GCM with the context `connection:<id>:account.<field>`; `select: false`; never in `toJSON`. Loaded only by a query that names them (the worker, later).                                                                                                                                                                                                                                                                                                                                                                                                              |
| A bot's webhook secret is shown exactly once (create/rotate).                                                      | It is encrypted at rest; there is no "view secret" route, ever.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `disabled` is never a value the user can request for a connection.                                                 | Rejected at validation, before the transition table - it is set only by the system (bad key, no balance), by a later feature.                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| A retired bot can never move again, and can never be edited.                                                       | `retired` is terminal; publish a new bot instead of reviving an old one.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| A draft bot can be deleted; any bot that was ever `active` cannot.                                                 | Once live, a bot may have connections and audit history pointing at it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Every create/update/status/key-replace/account-switch/delete is audit-logged.                                      | `action`, actor, target, ip/user-agent - never the secret values.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

## Switching a strategy off (and back on)

An admin moving a strategy from `active` to `paused` (or `retired`) is the emergency
stop. It stops the users' bots too:

- **The bots stop automatically**, as part of the same request (awaited): every
  `active` connection of that bot becomes `paused` with `pauseReason:
'strategy_deactivated'`. Connections the owner had already paused (no reason) and
  system-disabled ones are left as they were. Audited as `bot.connections_paused`.
- **Users are told, on the site and by email.** Every connection response carries a
  closed `bot` summary (`id`, `name`, `symbol`, `timeframe`, `status` - never the key,
  secret or creator), so "בוטים" can name the strategy and say it was switched off even
  though the catalog no longer lists it. One email per user (nobody sees another
  address) says the strategy was switched off, the bot was stopped, and that **from
  now on the site no longer does entries and exits and the sub-account, including any
  open position, is the owner's to manage**. It is sent **after** the save and **not
  awaited**, so a slow or broken mailer can neither delay nor undo the stop; a failed
  send is logged as a count with no address; names are HTML-escaped in the body and
  flattened to one line in the subject. Only `active -> paused|retired` sends.
- **Switching it back on restarts no one.** `paused -> active` first stops any bot a
  failed first pass left `active` (so nothing is ever running right after a strategy
  restarts), keeps the rest stopped, and emails the users whose `pauseReason` is
  `strategy_deactivated` that the strategy is back and their bot stays off until they
  turn it on. Users who had paused their own bot are not emailed.
- **Only the owner turns a bot on**, and the API refuses while the strategy is not
  `active` (`BOT_NOT_ACTIVE`) or the account is unusable
  (`EXCHANGE_ACCOUNT_NOT_USABLE`). The write itself is conditioned on the account still being
  usable, so a flag set between the check and the write cannot be overwritten. Turning one off
  is always allowed. Any change by
  the owner clears `pauseReason`.
- If the auto-pause write fails, the strategy is still off (nothing trades on it), the
  error is logged loudly, and the pass on the way back repairs it. Known limit: if the
  process dies mid-send, some emails are lost - the site notice is the reliable channel
  until the signal worker brings a durable queue.

## Decision: the sub-account lives inside the bot

**Context.** An exchange account used to be a document of its own, and a connection pointed at it.
A user could hold accounts that run nothing, and starting a bot was two writes (save the account,
then the connection): a crash or a refusal in between left a stored key with no bot, and it blocked
that same sub-account from being connected again. The product rule is the opposite: the site keeps a
sub-account only while a bot runs on it.

**Options.** (A) Keep two documents and enforce the rule in code - compensating deletes, a sweep for
orphans. The project has no transactions (the tests run on a standalone in-memory MongoDB), so every
failure path is one more thing to get right with a key at stake. (B) Embed the sub-account in the
connection document: one write creates both, one delete removes both, and "no account without a bot"
is true by construction.

**Decision.** B. `Connection.account` holds the exchange, the label, `subAccountRef`, the exchange's
own id, the two encrypted values, the permissions seen at verification, and `isUsable`.

**Consequences.**

- Starting a bot is one request and one write; a refused key saves nothing, and the form keeps what
  was typed.
- Deleting a bot deletes its keys. The site cannot cancel a key at the exchange, so the UI tells the
  user to delete it there too.
- Replacing a key (`PUT /api/connections/:id/account/key`), or moving a bot to another
  sub-account or exchange (`PUT /api/connections/:id/account`), is one atomic update of one
  document, and the history stays: orders point at the bot (`connectionId`).
- Both rewrite `account`, so both lean on the model's pre-update guard (`connection.model.ts`): an
  update that writes permissions must say `canWithdraw: false`. It covers `findOneAndUpdate`,
  `updateOne` and `updateMany`; `replaceOne`, `bulkWrite` and pipeline updates are not seen and
  must never be used on a connection's account.
- The key check is one function (`modules/connections/exchange-key.ts`) - the one place the
  withdrawal rule lives.
- A database in the old shape is moved once with `db:migrate:bot-owns-account` (`docs/database.md`).

## Error codes

| Code                             | Status | Where                                                                                 |
| -------------------------------- | ------ | ------------------------------------------------------------------------------------- |
| `EMAIL_NOT_VERIFIED`             | 403    | Every route in this feature, for a signed-in but unverified user.                     |
| `BOT_KEY_TAKEN`                  | 409    | Admin bot create, duplicate `key`.                                                    |
| `BOT_RETIRED`                    | 409    | Admin bot update, bot is retired.                                                     |
| `BOT_NOT_DRAFT`                  | 409    | Admin bot delete, bot was ever activated.                                             |
| `INVALID_STATUS_TRANSITION`      | 409    | Bot or connection status move the lifecycle forbids.                                  |
| `SERVICE_UNAVAILABLE`            | 503    | No `ExchangeAdapter` registered for that exchange yet.                                |
| `EXCHANGE_KEY_REJECTED`          | 422    | The exchange rejected the key, or it cannot trade.                                    |
| `WITHDRAWAL_PERMISSION_DETECTED` | 422    | The key can withdraw funds.                                                           |
| `EXCHANGE_ACCOUNT_TAKEN`         | 409    | This sub-account already runs a bot - this user's or another's (same answer).         |
| `BOT_NOT_ACTIVE`                 | 409    | Starting, or turning on, a bot whose strategy is not `active`.                        |
| `EXCHANGE_ACCOUNT_NOT_USABLE`    | 422    | Turning a bot on when the exchange flagged the key as no longer usable.               |
| `EXCHANGE_NOT_SUPPORTED_BY_BOT`  | 422    | The chosen exchange is not in the strategy's `supportedExchanges`.                    |
| `STATUS_CHANGED_CONCURRENTLY`    | 409    | A bot's status changed between the check and the write (e.g. the system paused it).   |
| `NOT_FOUND`                      | 404    | Not the caller's, or not there - the same answer, so an id never confirms it exists.  |
| `ALREADY_CONNECTED_TO_BOT`       | 409    | This user already runs this strategy.                                                 |
| `EXCHANGE_ACCOUNT_MISMATCH`      | 422    | Replacing a key: the new key belongs to a different sub-account than the bot's.       |
| `SAME_EXCHANGE_ACCOUNT`          | 422    | Moving a bot: the key belongs to the account the bot is already on (use replace key). |
| `SIGNAL_IN_PROGRESS`             | 409    | Moving a bot while a signal is being executed for it; nothing changed, press again.   |
| `ACCOUNT_CHANGED_CONCURRENTLY`   | 409    | Moving a bot: its account changed between the check and the write.                    |

## Becoming an admin

Nothing in the product can create an admin - registration always makes a
regular user, on purpose. Promote one directly against the target database:

```bash
pnpm admin:grant -- <email>
```

`requireAuth` reloads the user from the database on every request, so an
already-open session picks up the new role on its very next request - no
re-login needed.

The role alone is not enough: the admin routes sit behind the same
`requireVerifiedAuth` as everything else, so a new admin must also have
verified their email, or every admin call answers `403 EMAIL_NOT_VERIFIED`
(the web app sends them to `/verify-email`).

## The exchange adapter port

`apps/api/src/exchanges/adapter.ts` defines `ExchangeAdapter` (currently just
`verifyApiKey`, which returns the exchange's account id and what the key may do) and a registry
built from the adapters a deployment has switched on (`exchanges/configured-adapters.ts`).
Binance's testnet adapter exists - see `docs/binance-adapter.md`. An exchange with no adapter
switched on answers `503` on `POST /api/connections`.

## The connection guide

The step-by-step "how to connect your sub-account" guide per exchange, its screenshots, and the
start-trading flow that uses them are in `docs/connection-guide.md`.

## Not built here

Placing orders, balances, symbol filters, and everything else an exchange
adapter eventually needs belong to the signal-worker feature. The signal worker
(later) is what reads `botAcceptsSignals`, decrypts a connection's sub-account
key, and actually trades.
