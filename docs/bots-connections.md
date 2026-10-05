# Bots, exchange accounts, and connections

Three models, three route groups, one job: let an admin publish a **bot**
(strategy + pair + timeframe), let a user register an **exchange account**
(a sub-account + API key), and let a user **connect** the two. The signal
worker (a later feature) is what actually trades - this feature only sets up
the wiring, safely.

## Routes

| Route                                    | Who                | What                                                                                |
| ---------------------------------------- | ------------------ | ----------------------------------------------------------------------------------- |
| `POST /api/admin/bots`                   | admin              | Create a draft bot. Returns the webhook secret **once**.                            |
| `GET /api/admin/bots`, `GET /:id`        | admin              | List/get any bot, any status.                                                       |
| `PATCH /api/admin/bots/:id`              | admin              | Edit name/description/symbol/timeframe/exchanges.                                   |
| `PATCH /api/admin/bots/:id/status`       | admin              | `draft→active→paused↔active→retired`.                                               |
| `POST /api/admin/bots/:id/rotate-secret` | admin              | New webhook secret, shown once.                                                     |
| `DELETE /api/admin/bots/:id`             | admin              | Only while still `draft`.                                                           |
| `GET /api/bots`, `GET /:id`              | any signed-in user | Catalog: `active` only (404 otherwise), no `key`.                                   |
| `POST /api/exchange-accounts`            | owner              | Verify the key through the exchange adapter, then store it encrypted.               |
| `GET /api/exchange-accounts`, `GET /:id` | owner              | List/get the caller's own accounts.                                                 |
| `PATCH /api/exchange-accounts/:id`       | owner              | Rename (`label`) only - not the credentials.                                        |
| `DELETE /api/exchange-accounts/:id`      | owner              | 409 while still linked to a connection.                                             |
| `POST /api/connections`                  | owner              | Link a bot to one of the caller's own accounts.                                     |
| `GET /api/connections`, `GET /:id`       | owner              | List/get the caller's own connections, each with a `bot` summary.                   |
| `PATCH /api/connections/:id/status`      | owner              | `active↔paused` only; turning **on** needs an active strategy and a usable account. |
| `DELETE /api/connections/:id`            | owner              | Frees the exchange account immediately.                                             |

"Owner" routes are always scoped to `req.user` and 404 - never 403 - for
another user's resource, so a guessed id never confirms it exists.

Every route in this feature - all four groups above - additionally requires a
**verified email** (`requireVerifiedEmail` in `modules/auth/auth.middleware.ts`,
wired in `app.ts` as `requireVerifiedAuth = requireAuth + requireVerifiedEmail`).
The site has no unverified-but-functional tier: a signed-in user who has not
clicked their verification link gets `403 EMAIL_NOT_VERIFIED` from every route
here, admin or not. `/api/auth/*` is the only exception (it must stay reachable
so an unverified user can resend the link, check `/me`, or log out).

## Rules

| Rule                                                                                           | Why                                                                                                                                                                      |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| One exchange sub-account can be connected to at most one bot.                                  | Enforced by a DB unique index on `exchangeAccountId` - the mechanism that makes "trade 100% of the sub-account balance" safe. Nothing in application code can bypass it. |
| A key with withdrawal permission is refused; nothing is saved.                                 | Checked before the key is ever encrypted or stored (`WITHDRAWAL_PERMISSION_DETECTED`).                                                                                   |
| A key is verified through an `ExchangeAdapter` before it is trusted.                           | No adapter registered for that exchange yet → `503`, not a silent accept.                                                                                                |
| An exchange sub-account belongs to one connection on the whole site.                           | Identified by the exchange's own account id read at verification, enforced by a unique index on `{ exchange, exchangeUid }` (`docs/binance-adapter.md`).                 |
| The exchange's own error text is never shown to the client.                                    | It could describe internals we don't control; only our own generic message is returned.                                                                                  |
| A connection needs an `active` bot and a `usable`, owned account, on a bot-supported exchange. | Each is checked explicitly, in that order, with its own error code.                                                                                                      |
| A bot's webhook secret is shown exactly once (create/rotate).                                  | It is encrypted at rest; there is no "view secret" route, ever.                                                                                                          |
| `disabled` is never a value the user can request for a connection.                             | Rejected at validation, before the transition table - it is set only by the system (bad key, no balance), by a later feature.                                            |
| A retired bot can never move again, and can never be edited.                                   | `retired` is terminal; publish a new bot instead of reviving an old one.                                                                                                 |
| A draft bot can be deleted; any bot that was ever `active` cannot.                             | Once live, a bot may have connections and audit history pointing at it.                                                                                                  |
| Every create/update/status/delete is audit-logged.                                             | `action`, actor, target, ip/user-agent - never the secret values.                                                                                                        |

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
  (`EXCHANGE_ACCOUNT_NOT_USABLE`). Turning one off is always allowed. Any change by
  the owner clears `pauseReason`.
- If the auto-pause write fails, the strategy is still off (nothing trades on it), the
  error is logged loudly, and the pass on the way back repairs it. Known limit: if the
  process dies mid-send, some emails are lost - the site notice is the reliable channel
  until the signal worker brings a durable queue.

## Error codes (new in this feature)

| Code                                 | Status | Where                                                                                   |
| ------------------------------------ | ------ | --------------------------------------------------------------------------------------- |
| `EMAIL_NOT_VERIFIED`                 | 403    | Every route in this feature, for a signed-in but unverified user.                       |
| `BOT_KEY_TAKEN`                      | 409    | Admin bot create, duplicate `key`.                                                      |
| `BOT_RETIRED`                        | 409    | Admin bot update, bot is retired.                                                       |
| `BOT_NOT_DRAFT`                      | 409    | Admin bot delete, bot was ever activated.                                               |
| `INVALID_STATUS_TRANSITION`          | 409    | Bot or connection status move the lifecycle forbids.                                    |
| `SERVICE_UNAVAILABLE`                | 503    | No `ExchangeAdapter` registered for that exchange yet.                                  |
| `EXCHANGE_KEY_REJECTED`              | 422    | The exchange rejected the key, or it cannot trade.                                      |
| `WITHDRAWAL_PERMISSION_DETECTED`     | 422    | The key can withdraw funds.                                                             |
| `EXCHANGE_ACCOUNT_TAKEN`             | 409    | This sub-account is already connected - by this user or another (same answer).          |
| `EXCHANGE_ACCOUNT_CONNECTED`         | 409    | Deleting an account that is still linked.                                               |
| `BOT_NOT_ACTIVE`                     | 409    | Connecting to, or turning on, a bot whose strategy is not `active`.                     |
| `EXCHANGE_ACCOUNT_NOT_USABLE`        | 422    | Connecting, or turning a bot on, when the exchange flagged the key as no longer usable. |
| `EXCHANGE_NOT_SUPPORTED_BY_BOT`      | 422    | The account's exchange is not in the bot's `supportedExchanges`.                        |
| `ALREADY_CONNECTED_TO_BOT`           | 409    | This user already has a connection to this bot.                                         |
| `EXCHANGE_ACCOUNT_ALREADY_CONNECTED` | 409    | This account already trades a different bot.                                            |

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
switched on answers `503` on `POST /api/exchange-accounts`.

## The connection guide

The step-by-step "how to connect your sub-account" guide per exchange, its screenshots, and the
start-trading flow that uses them are in `docs/connection-guide.md`.

## Not built here

Placing orders, balances, symbol filters, and everything else an exchange
adapter eventually needs belong to the signal-worker feature. The signal worker
(later) is what reads `botAcceptsSignals`, decrypts a connection's exchange
account, and actually trades.
