# Exchanges beyond Binance: what was checked and what was decided

**Decided by the user on 2026-12-10:** after Binance, **Bybit first, then Kraken**. Coinbase, KuCoin, Crypto.com and
Interactive Brokers are left out for now. Each exchange that goes ahead is its own branch, planned on Opus and reviewed
by the QA agent (money logic), and none starts before the branches open on that day are merged. The order is in
`docs/roadmap.md`, "Committed next"; where it sits in the stage map is settled when the Bybit branch is planned.

The facts below come from each venue's official API documentation, read on 2026-12-10. The two that the order rests on,
Bybit's and Kraken's key endpoints, were read again on the source pages. Crypto.com's API reference was read from an
archived copy (its site refused the fetch), and Coinbase's help pages did not load. **No venue says in its own words that
it serves residents of Israel**: that is the owner's check, with the lawyer, before a venue opens to users (L12).

## The rules a venue has to meet

The adapter contract is `apps/api/src/exchanges/adapter.ts`; the rules for a real market are in `CLAUDE.md`, "Security
non-negotiables", and `docs/binance-adapter.md`. A venue fits only if its API lets the site:

1. read the **key's own permissions** (spot trading, and no withdrawal or transfer) and the **addresses it is locked to**,
   so a key that could move money, or be used from anywhere, is refused before it is stored;
2. read a **stable id of the account** the key belongs to, which the unique index of one bot per sub-account rests on;
3. give **each bot its own sub-account** with its own key and balance;
4. buy at the market for a quote amount, sell a base quantity, read the symbol's rules without a key, set our own order
   id and find the order by it, and list the account's trades since a moment (the reads after a lost answer, ADR-9);
5. be tried before real money: a testnet or a demo, or else a small real order from the owner's own account.

## Bybit - fits (first)

- `GET /v5/user/query-api` answers with `permissions` per product (`Spot`, `Wallet` with `Withdraw` and the transfers),
  `readOnly`, `ips` (the bound addresses), `userID`, `parentUid` and `isMaster`: rules 1 and 2 in one request.
  <https://bybit-exchange.github.io/docs/v5/user/apikey-info>
- Sub-accounts with their own keys (`/v5/user/create-sub-member`, `/v5/user/create-sub-api`). A key with no bound address
  expires after 90 days; the site refuses such a key anyway.
- `POST /v5/order/create` with `marketUnit=quoteCoin` buys for a quote amount; `orderLinkId` is up to 36 characters (our
  ids are 36); orders by it from `/v5/order/realtime` and `/v5/order/history` (7 days); `/v5/execution/list` lists
  trades, 7 days a query; `/v5/market/time` needs no key. Symbols are written `BTCUSDT`, as the strategies write them.
- Trying it: a testnet and, apart from it, Demo Trading (`api-demo.bybit.com`, keys made in the demo mode of a real
  account). Whether the key endpoint answers on either is not documented; the plan checks it first.
- Israel is not among the excluded jurisdictions of Bybit's own page (updated 2026-10-16; the list may change).
  <https://www.bybit.com/en/help-center/article/Service-Restricted-Countries>
- Already in `exchangeIdSchema`, shown as "בקרוב" in the exchange choice.

## Kraken - fits the key rules, one bot per account (second)

- `POST /0/private/GetApiKeyInfo` answers with `permissions` (`withdraw-funds`, `modify-trades`, ...), `ip_allowlist`
  (empty when not restricted) and `iban`, the account's internal id: rules 1 and 2.
  <https://docs.kraken.com/api-reference/account-data/get-api-key-info>
- **Sub-accounts are for institutional clients only**, so a person with an ordinary account can run one bot on it.
- `AddOrder` with `oflags=viqc` buys for a quote amount; `cl_ord_id` is a UUID or free text up to 18 characters;
  `TradesHistory` lists trades (rows carry the exchange's order id, not ours). Every private request carries a nonce that
  must always grow for a key, so the requests of one key are sent one at a time. Bitcoin is `XBT` (`XBTUSDT`).
- No spot sandbox: it is tried with a small real order from the owner's own account.
- Israel is not on Kraken's list of prohibited regions. <https://support.kraken.com/articles/360001368823-geographic-restrictions>

## Left out for now

- **Coinbase (Advanced Trade, CDP keys)** - `key_permissions` says whether the key can trade and transfer and names its
  portfolio, but the addresses a key is locked to are not readable, so rule 1 cannot be proven. Its sandbox answers with
  fixed replies only. <https://docs.cdp.coinbase.com/api-reference/advanced-trade-api/rest-api/data-api/get-api-key-permissions>
- **KuCoin** - the key endpoint gives the permissions but not the IP whitelist (rule 1 again); a key also needs a
  passphrase, a third secret field through every layer that holds a key; the sandbox was closed in 2023.
  <https://www.kucoin.com/docs-new/rest/account-info/account-funding/get-apikey-info>
- **Crypto.com Exchange** - no endpoint tells a key's permissions or addresses at all, and its help centre says retail
  sub-accounts are for the holder's own use and not for third parties. <https://help.crypto.com/en/articles/5580404-sub-accounts>
- **Interactive Brokers** - a broker of shares, without API keys for an individual: its Web API needs the person's own
  daily sign-in through a gateway, and a third party that trades for its customers needs IBKR's compliance approval (weeks
  to months) and, IBKR says, a registration with the regulator of every region it serves. IBKR's list of countries for
  crypto does not include Israel. Copying trades into customers' securities accounts may be portfolio management under
  Israeli law: a question for the lawyer, not for the code.
  <https://www.interactivebrokers.com/docs/web-api/trading/getting-started/trading-access-for-third-parties.md>

**The rule stays as it is:** on 2026-12-10 the user left Coinbase and KuCoin out rather than relax it, so a key of a real
market whose address lock cannot be read is still not accepted. The lock is what makes a leaked key useless anywhere but
on the site's own server. Coinbase and KuCoin come back only if they start to report it, or if the user decides to relax
the rule in a plan of its own.

## What the home page may show

The flow on the home page (one alert, the site, each person's own sub-account) shows only exchanges that work on the
site today - never one that is still "בקרוב" (H1).
