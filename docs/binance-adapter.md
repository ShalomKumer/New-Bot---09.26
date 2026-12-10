# The Binance adapter (testnet)

`apps/api/src/exchanges/binance/` is the first real `ExchangeAdapter`. It checks a key against the
**Binance Spot testnet** and reports whose account it is, and (from `feature/exchange-orders`) it trades there: it
reads a balance and the rules of a symbol, sends a market buy or sell, and reads an order by our id. Which signal becomes which
order, and when, belongs to the worker (`docs/engine.md`, ADR-4).

## The two markets (`feature/exchange-mainnet`)

`createBinanceAdapter({ network })` is the adapter of one market: `testnet` (`https://testnet.binance.vision`) or `mainnet` (`https://api.binance.com`). Both hosts are constants of one closed map (`binance-hosts.ts`), never a setting. The registry holds an exchange's adapters by exchange **and network** (`resolve(id, network)`, both always named), so a bot, an order or a proposal of one market never meets the other's adapter. The rules of a symbol are cached per adapter.

A key of the testnet is checked as below (one signed read, the account's own withdrawal flag ignored there). A key of the **real** market is checked by what the key itself may do:

| Read                                   | What it gives                                                                                                                                                                                                                                   |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v3/account`                  | the account's `uid` and whether the account trades on the spot market. Its `canWithdraw` is **not** read: a real account reports `true` and that describes the account, not the key.                                                            |
| `GET /sapi/v1/account/apiRestrictions` | the key's permissions. Read as an **allowlist**: `ipRestrict`, `enableSpotAndMarginTrading`, `enableWithdrawals`, `enableInternalTransfer` and `permitsUniversalTransfer` must be present booleans (a field that is gone never reads as "off"). |

The key is **kept only when** it trades on the spot market, is locked to an address, and every other permission is off - except reading and FIX read-only. `enableWithdrawals`, `enableInternalTransfer` and `permitsUniversalTransfer` on make it a key that **can withdraw** (`WITHDRAWAL_PERMISSION_DETECTED`); margin, futures, options, portfolio margin, FIX trading, and **any other boolean field of the reply that is on and is not known to be harmless** (so a permission that does not exist yet, whatever it is called) make it **too broad** (`KEY_TOO_BROAD`); `ipRestrict` off is `KEY_NOT_IP_RESTRICTED`. The adapter answers `keyScope: 'verified'` and the connections code refuses a real-market key that does not say so (an adapter that left it out has not checked). Checked against Binance's page on 2026-11-25; the page's own example has the transfer flags on, so it is not a trade-only key. **`enableSpotAndMarginTrading` is ONE permission at Binance** ("Enable Spot & Margin Trading"): a key that has it may also trade margin where the account has a margin account with funds, so the site cannot prove a key is spot-only - it proves the key has no other permission and is locked to an address. **Not verified against a real key** (the walk on the server is the first): if Binance reports `enableMargin: true` for an ordinary trading key, the site would refuse it - `live-check` shows which flag.

## Switching it on

| `BINANCE_NETWORK`                   | What happens                                                                                                                                                                |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| unset (the default)                 | The testnet is off: every key for it is refused with `503`, as before.                                                                                                      |
| `testnet`                           | The testnet adapter is registered (`exchanges/configured-adapters.ts`).                                                                                                     |
| anything else                       | The API refuses to boot. The real exchange is not named here: it has `BINANCE_MAINNET`.                                                                                     |
| `testnet` and `NODE_ENV=production` | The API refuses to boot, **unless** `ALLOW_TESTNET_IN_PRODUCTION=true` is also set: a public server on play money (`docs/deploy.md`). It says so in its log on every start. |

The base URL (`https://testnet.binance.vision`) is a constant in the adapter, not a setting, so a
typo in configuration cannot send an API key and its signature to another host. Keys are created at
<https://testnet.binance.vision> (sign in with GitHub, "Generate HMAC_SHA256 Key"); testnet keys do
not work on the real exchange, and real keys do not work here.

## What `verifyApiKey` does

One signed, read-only request: `GET /api/v3/account` with the key in `X-MBX-APIKEY` and an
HMAC-SHA256 signature (`sign.ts`, tested against the vector in Binance's documentation).

| It returns / throws                    | When                                                                                                                                                                                       |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `{ accountId, canTrade, canWithdraw }` | `accountId` is the account's `uid`; `canTrade` also needs a spot account (below, "A spot account").                                                                                        |
| `invalid_credentials`                  | Binance codes `-2015`, `-2014`, `-2008`, `-1022`, a bare `401`, or a key that is not 16-128 letters and digits (refused **before** any request, so nothing can be injected into a header). |
| `unreachable` (worth retrying)         | Network error, timeout, a redirect (never followed), `429`, `418`, `403`, `451`, any `5xx`, a reply that stalls while being read, or our clock still wrong after one retry.                |
| `unknown`                              | Any other reply, or a `200` whose fields we rely on are missing or of the wrong type. A missing `canWithdraw` is **never** read as `false`.                                                |

A clock error (`-1021`) is retried once, with the timestamp taken from `GET /api/v3/time`; the key
is not sent to that endpoint.

**Nothing from the request or from Binance's reply text ever reaches an error or a log.** Errors
carry a static reason only; the service logs the reason, never the caught error.

**Ids keep every digit (`binance-json.ts`, `binance-id.ts`).** Binance's ids are signed 64-bit whole numbers, and a
JavaScript number holds a whole number exactly only up to 2^53, so `JSON.parse` alone can read two ids as one. Every
reply is parsed with a reviver that turns a whole number past that range into a `bigint` with the digits it was written
with (the source text Node gives a reviver). Every other value is read as before, and where no source text is given the
number stays and is refused. An account's `uid` and an order's `orderId` take a safe number or such a `bigint`, up to
2^63−1 (`uid` from 1, `orderId` from 0), and come out as their digits, which is what the site keeps and compares (one
bot per sub-account rests on the `uid`). Digits in a string, a number that is not whole, a number written as a power
past the exact range, and anything past 64 bits are refused as `unknown`. A whole number of more than 19 digits is never
turned into a `bigint`, and a reply that arrived but cannot be parsed (not JSON, or nested too deeply for the reviver)
has no body, while one that stopped arriving is "unreachable". Found on the first walk against the real testnet
(2026-11-28): its `uid` is written with 19 digits, so every such key was refused at this check; the tests had used a
9-digit one. What the real exchange writes has not been seen. No stored row changes: an id the site had read before was
an exact number, and its digits are the same. With the fix, `pnpm testnet:try` then ran to the end against the testnet
with the user's key (2026-11-28), and a bot connected on the site with the same key then bought and sold through the
worker (2026-11-29). The rest of the bot walk ran the same night (2026-11-29, one manual bot, then the same bot automatic): a signal to a paused bot made
nothing and nothing came back at resume; a skipped proposal made no order; an automatic buy and sell were each filled at the first
attempt; a deleted bot took its proposals with it and kept its orders. The testnet's order ids in that walk had 6 digits, so a long
order id has been read by the tests only; an exchange that does not answer and the held orders were not walked either.

## What it does besides `verifyApiKey` (`feature/exchange-orders`)

| Operation                  | The request                                                                                                                  | It returns                                                                                                                                                    |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| free balance of an asset   | `GET /api/v3/account` (signed)                                                                                               | the `free` amount as a decimal string, `"0"` when the asset is not listed                                                                                     |
| the rules of a symbol      | `GET /api/v3/exchangeInfo?symbol=` (public, cached ten minutes)                                                              | the assets, the step and minimum of a market sell, the minimum notional, the quote precision, whether it trades; `null` when Binance does not list the symbol |
| market buy by quote amount | `POST /api/v3/order`, `quoteOrderQty`, `newOrderRespType=FULL`                                                               | the order with its fills summed: executed quantity, executed quote amount, average price, commission per asset                                                |
| market sell by quantity    | `POST /api/v3/order`, `quantity`, `newOrderRespType=FULL`                                                                    | the same                                                                                                                                                      |
| an order by our id         | `GET /api/v3/order?origClientOrderId=` and, when something was executed, `GET /api/v3/myTrades?orderId=` for the commissions | the same, or `null` for `-2013`                                                                                                                               |

**A POST is never retried.** The only retry anywhere is the clock one (`-1021`), which Binance answers before it processes the
request. A timeout, an abort, a dropped connection, a `5xx` or a `200` that cannot be read after the request was sent is
`outcomeUnknown`: the order may exist, and the caller asks the exchange by our id before it does anything else. A rejection with a
code (`-2010` for a balance, `-1121` for a symbol, `-2015` for a key) is final and says the order does not exist. Binance's own
text is read to classify and then dropped, as everywhere in this adapter.

**What counts as "no order exists" is proved, not assumed.** Only a 4xx with one of Binance's refusal codes (or a bare 429/418/403/451) says so; a
server error, a code we do not know, no code, and a duplicate id all say `outcomeUnknown`. The fills of a reply and the trades read for an order
must add up to the executed quantity, or the order is read again by id; a `null` right after a timeout is not proof (the caller asks again after a pause).

**The exchange does not guard against a second market order.** `newClientOrderId` is unique only among open orders, and a market
order is never open for long, so the question to the exchange is the guard, not the id (ADR-4).

**Real replies are the fixtures:** `binance/fixtures/exchange-info-ADAUSDT.json` and `...-BTCUSDT.json` were fetched from the testnet
on 2026-11-22 (public, no key). They show `MARKET_LOT_SIZE` with step 0 (use `LOT_SIZE`'s), a minimum notional of 5 applied to
market orders, and 8 digits of quote precision.

## The account's trades since a moment (`feature/engine-unknown-outcome`)

`ExchangeTrader.getTradesSince(credentials, symbol, since)` is the second question the worker asks before an order that the exchange cannot find by our id is sent again (`docs/engine.md`, ADR-9). It is `binance/binance-trades.ts` and answers with the trades' exchange order numbers and sides, and whether the list is whole.

| Step                | What it does                                                                                                                                                                                                                                                            |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| the exchange's time | `GET /api/v3/time` (public). The window is counted on Binance's clock: `since` is moved by the difference to ours.                                                                                                                                                      |
| the window          | From a minute before the moved `since` (a trade is stamped when the exchange matches it, which can be before our reply), to the exchange's now or 24 hours after the start, whichever is first (`myTrades` takes at most 24 hours between its two times).               |
| the trades          | `GET /api/v3/myTrades?symbol=&startTime=&endTime=&limit=1000` (signed, weight 20 without an `orderId`). Each trade is read as its `orderId` (digit for digit, like every id here), its `time`, and `isBuyer` (a buy or a sell); a trade of another symbol is a failure. |
| the answer          | `{ trades, complete }`. `complete` is false when the page is full (1000): the trades past it cannot be ruled out, and the engine reads that as "may be it".                                                                                                             |

Every failure is "could not ask" (`ExchangeAdapterError`: `unreachable` for a network error, a timeout, a `5xx`, a `429` with its `Retry-After`; `invalid_credentials` for a refused key; `unknown` for an answer of a shape we do not rely on, a start that is not a safe time or is after its end), **never** an empty list: an empty list is "no trade", and the worker acts on it. No secret reaches an error or a log. The tests (`binance-trades.test.ts`, 27) pin the signed request, the clock offset in both directions, a 19-digit order number, an order sent three days ago, a send in the future, every failure and the two hosts.

What the call does NOT do: it does not say whose trade it is (the exchange does not say who placed an order: the owner's own manual trade counts), and it does not read the matched trade's order.

## When Binance does not answer (`feature/engine-connectivity`)

- **`checkAvailability`** is `GET /api/v3/ping` (weight 1, no key, on both markets). Only an answer it can read says the exchange is there: a page that is not JSON does not.
- **Binance's busy and broken codes** (`-1001`, `-1003`, `-1006`, `-1007`, `-1008`) read as "unreachable" whatever status carries them; on an order they keep "outcome unknown" where they did before, and `-1008` (server overloaded) joins them.
- **`Retry-After`** on a `429` or a `418` is read in whole seconds, capped at three days (Binance's longest ban), and travels on the error, so the engine waits at least that long. Binance counts its limits by the address, not by key (its documentation, read 2026-11-25).

## Trying it against the real testnet (`pnpm testnet:try`)

A walk of the adapter through the whole path the engine will use, with play money. The user makes the key and runs it; the assistant
never types a key and never trades.

1. Make a key at <https://testnet.binance.vision> (sign in with GitHub, "Generate HMAC_SHA256 Key"; the testnet funds the account with test coins).
2. In `apps/api/.env`, or in the shell: `BINANCE_NETWORK=testnet`, `TESTNET_API_KEY=...`, `TESTNET_API_SECRET=...`.
3. `pnpm testnet:try -- --symbol ADAUSDT --spend 6` (the spend must reach the symbol's minimum value, 5 for ADAUSDT).

It checks the key, reads the symbol's rules and the balance, makes a market buy, asks the exchange for that order **by our id**, sells what the
account holds (floored to the step) and asks again. It prints only our own words and numbers: never the key, the secret or Binance's text.
If the outcome of a placement is unknown it asks by our id and prints what it finds, which is what the worker will do.

**Exit codes:** `0` it went through; `2` the testnet or the account was not ready (a key that is not accepted, no dollars, a symbol that is
not listed) - the testnet resets its balances and data from time to time, and that is not a failure of the adapter: make a new key and fund
it; `1` something went wrong with what was tried.

## One sub-account, one connection

The sub-account is identified by **the exchange's own id for it** (`Connection.account.exchangeUid`,
Binance's `uid`), read when the key is verified - never by what the user typed.
`subAccountRef` is only a label the user typed: it has no index, and nothing is decided from it.

A unique index on `{ account.exchange, account.exchangeUid }` means no two bots, by one person or
two, can share a sub-account; that is what keeps two bots from spending one balance. A duplicate
answers `409 EXCHANGE_ACCOUNT_TAKEN` for both cases (the same person, or someone else holding it)
with the same text, and is written to the audit log (`connection.create`,
`sub_account_already_connected`). Run `pnpm db:indexes` after deploying: it builds the index.

The uid is not returned to clients. An adapter that returns an empty id is treated as a failed
verification (`422`), because the whole rule rests on it.

## A spot account (`bugfix/real-account-spot-check`, 2026-12-10)

`canTrade` is true only for an account that may trade (`canTrade` of `GET /api/v3/account`) and is a **spot account**
(`binance-spot-account.ts`, `isSpotAccount`, used by the testnet's check and the real market's; on the real market the key's own
spot-trading permission is required on top). A spot account is one of two replies:

- **`permissions` lists `SPOT`** - the classic reply, and the testnet's.
- **`accountType` is `"SPOT"` and `permissions` lists a trade group** (an entry that is exactly `TRD_GRP_` and digits). Binance puts
  some accounts in a trade group and then lists the group, not the word `SPOT`. **Seen on 2026-12-10**, on the owner's real sub-account,
  through `live-check`: `canTrade: true`, `accountType: "SPOT"`, `permissions: ["TRD_GRP_082"]`; the key was right in every other way
  (locked to the server's address, spot trading on, nothing that moves money) and the old check, which wanted `SPOT` in the list, refused it.

Nothing wider, on purpose: a type of `SPOT` whose list holds only `MARGIN`, a trade group without the type, a lookalike of a group
(`TRD_GRP_`, `trd_grp_082`, `TRD_GRP_082X`) or a type in another case is **not** a spot account. The type is read as it comes and only
the exact string `"SPOT"` counts, so a missing, `null` or odd type only closes the trade-group way in and never makes a reply unreadable.

**Which symbol a trade group may trade is the exchange's to say.** A symbol's `permissionSets` (`GET /api/v3/exchangeInfo`) is an AND
of OR-sets, and the account needs one permission in each set; checked on 2026-12-10, the one set of `ADAUSDT` holds both `SPOT` and
`TRD_GRP_082`. The site does not check this when a bot is connected: Binance refuses an order on a symbol that is not open to the account
with `-2010` ("This symbol is not permitted for this account", Binance's error-codes page), which `binance-errors.ts` already reads as a
plain refusal - the order is known not to exist, and nothing moved. A check of the symbol at the moment a bot is connected is a possible
later step, not built.

## Why the real exchange needs more than the testnet

Binance's real exchange offers `GET /sapi/v1/account/apiRestrictions`, which says what a _key_ may
do (`enableWithdrawals`, `enableInternalTransfer`, `permitsUniversalTransfer`). The testnet has no
`/sapi` endpoints. The `canWithdraw` the account endpoint returns describes the _account_, not the
key, so it must not be the only guard on real money. **Built in `feature/exchange-mainnet`:** the adapter of the real market
calls `apiRestrictions`, refuses a key with any money-moving permission on, and a key that can do more than spot trading
or that is not locked to an address (above). The environment names the real exchange only through `BINANCE_MAINNET`, in production.

## Known limits

- **The real testnet reports `canWithdraw: true` for every account** (the exception of decision 11, built below, is what lets a testnet key be connected).
  Observed on 2026-10-05 against `testnet.binance.vision` with a freshly generated HMAC key: the
  reply was `canTrade: true`, `canWithdraw: true`, `permissions: ["SPOT"]`, with a `uid`. The flag
  describes the account, not the key (the testnet has no key permissions to set and no real
  withdrawals), so the rule "refuse a key that can withdraw" refuses every testnet key with
  `WITHDRAWAL_PERMISSION_DETECTED`. The adapter passes the flag through unchanged, on purpose:
  the rule is not weakened silently. What _did_ work against the real testnet: the signature
  (a wrong secret gives `-1022`, a made-up key `-2015`, a malformed one `-2014`), reading the
  `uid`, and the `SPOT` permission.
  **Decision deferred by the user (2026-10-05): continue developing, and settle this when the
  platform is about to connect to exchanges for real.** The two options on the table: (A) a
  testnet-only exception in this adapter (the flag is ignored because the testnet has no
  withdrawals; mainnet needs its own adapter that checks `apiRestrictions`, and the environment
  already cannot name mainnet), or (B) keep refusing and test connections some other way. Until
  then nothing that needs a connected testnet account (connecting a bot, the signal worker) can be
  exercised end to end against the testnet.
  **Decided by the user on 2026-11-22: option A** (`docs/engine.md`, decision 11). **Built in `feature/exchange-orders`:** `accountCanWithdraw` (`binance-account.ts`) returns
  `false` only for the testnet's base URL and the exchange's own value for any other host; the schema still requires the flag (a reply
  without it fails as `unknown`), and a test fails if the function is used by any other file under `exchanges/`. The rule in
  `connections/exchange-key.ts` (refuse a key that can withdraw) is untouched; the rule for every other adapter stays as it is. Mainnet gets its own adapter, which reads the key's own restrictions
  (`GET /sapi/v1/account/apiRestrictions`) and refuses a key that can withdraw or transfer ("Release
  conditions" in `docs/roadmap.md`).
- **IP-restricted keys.** A key limited to other IPs is refused as `invalid_credentials` (`-2015`).
  The connection guide should tell users how to handle that once we have a fixed server address.
- **No monitoring yet:** nothing re-checks a key after it is saved; see "Connectivity monitor" in
  `docs/roadmap.md`. That monitor can also confirm the key still belongs to the same `exchangeUid`.
