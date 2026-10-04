# The Binance adapter (testnet)

`apps/api/src/exchanges/binance/` is the first real `ExchangeAdapter`. It checks a key against the
**Binance Spot testnet** and reports whose account it is. It places no orders and reads no balances
yet; those belong to the signal-worker feature.

## Switching it on

| `BINANCE_NETWORK`                   | What happens                                                             |
| ----------------------------------- | ------------------------------------------------------------------------ |
| unset (the default)                 | Binance is off: every key is refused with `503`, as before.              |
| `testnet`                           | The adapter is registered (`exchanges/configured-adapters.ts`).          |
| anything else                       | The API refuses to boot. There is no value that names the real exchange. |
| `testnet` and `NODE_ENV=production` | The API refuses to boot. Production never runs on a test exchange.       |

The base URL (`https://testnet.binance.vision`) is a constant in the adapter, not a setting, so a
typo in configuration cannot send an API key and its signature to another host. Keys are created at
<https://testnet.binance.vision> (sign in with GitHub, "Generate HMAC_SHA256 Key"); testnet keys do
not work on the real exchange, and real keys do not work here.

## What `verifyApiKey` does

One signed, read-only request: `GET /api/v3/account` with the key in `X-MBX-APIKEY` and an
HMAC-SHA256 signature (`sign.ts`, tested against the vector in Binance's documentation).

| It returns / throws                    | When                                                                                                                                                                                       |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `{ accountId, canTrade, canWithdraw }` | `accountId` is the account's `uid`; `canTrade` also needs the `SPOT` permission.                                                                                                           |
| `invalid_credentials`                  | Binance codes `-2015`, `-2014`, `-2008`, `-1022`, a bare `401`, or a key that is not 16-128 letters and digits (refused **before** any request, so nothing can be injected into a header). |
| `unreachable` (worth retrying)         | Network error, timeout, a redirect (never followed), `429`, `418`, `403`, `451`, any `5xx`, a reply that stalls while being read, or our clock still wrong after one retry.                |
| `unknown`                              | Any other reply, or a `200` whose fields we rely on are missing or of the wrong type. A missing `canWithdraw` is **never** read as `false`.                                                |

A clock error (`-1021`) is retried once, with the timestamp taken from `GET /api/v3/time`; the key
is not sent to that endpoint.

**Nothing from the request or from Binance's reply text ever reaches an error or a log.** Errors
carry a static reason only; the service logs the reason, never the caught error.

## One sub-account, one connection

The sub-account is identified by **the exchange's own id for it** (`ExchangeAccount.exchangeUid`,
Binance's `uid`), read when the key is verified - never by what the user typed.
`subAccountRef` is only a label the user typed: it has no index, and nothing is decided from it.

A unique index on `{ exchange, exchangeUid }` means no two connections, by one person or two, can
share a sub-account; with the existing "one bot per account" index, that is what keeps two bots
from spending one balance. A duplicate answers `409 EXCHANGE_ACCOUNT_TAKEN` for both cases (the
same person adding it twice, or someone else holding it) with the same text, and is written to the
audit log (`exchange_account.create`, `sub_account_already_connected`). Run `pnpm db:indexes` after
deploying: it builds the new index.

The uid is not returned to clients. An adapter that returns an empty id is treated as a failed
verification (`422`), because the whole rule rests on it.

## Why only the testnet

Binance's real exchange offers `GET /sapi/v1/account/apiRestrictions`, which says what a _key_ may
do (`enableWithdrawals`, `enableInternalTransfer`, `permitsUniversalTransfer`). The testnet has no
`/sapi` endpoints. The `canWithdraw` the account endpoint returns describes the _account_, not the
key, so it must not be the only guard on real money. Before the real exchange is added, the adapter
must call `apiRestrictions` and refuse a key with any of those on, and the key must be tied to our
server's IP. Until then the environment cannot name the real exchange at all.

## Known limits

- **A testnet key may report `canWithdraw: true`.** The account flag is not about the key, and
  Binance's testnet examples show it as `true`. The platform's rule is to refuse such a key, and
  this adapter passes the flag through unchanged. If the real testnet does return `true`, the
  testnet cannot be used until that is decided; do not weaken the check silently.
- **IP-restricted keys.** A key limited to other IPs is refused as `invalid_credentials` (`-2015`).
  The connection guide should tell users how to handle that once we have a fixed server address.
- **No monitoring yet:** nothing re-checks a key after it is saved; see "Connectivity monitor" in
  `docs/roadmap.md`. That monitor can also confirm the key still belongs to the same `exchangeUid`.
