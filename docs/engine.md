# The engine (stage 5)

Stage 5 turns one alert from TradingView into a trade for every person who runs that strategy. A bot in **automatic** mode gets an order in
its own sub-account. A bot in **manual** mode gets a proposal, which its owner approves or skips (after 30 minutes, with a warning that the price
has changed).

Everything here runs on the Binance **testnet only** (`BINANCE_NETWORK=testnet`; production refuses to boot with it). Real money waits
for stage 7 and the release conditions of `docs/roadmap.md`.

This document holds:

- the decisions the user made on 2026-11-22;
- the contract of the alert;
- the path from a signal to an order;
- the rules every branch keeps;
- ADR-3, which decides where the queue lives and how the worker runs;
- the map of the stage's branches.

It was written in `docs/stage-5-map` (docs only); the branches of the map build it, each planned and approved on its own. Nothing here
is legal advice.

## Goals and non-goals

**Goals**

1. One alert reaches every bot of its strategy that may trade, at most once per bot, and a bot's signals in the order they arrived.
2. A crash at any moment loses no signal and trades nobody twice.
3. A manual bot trades only on its owner's approval, within the window.
4. Every outcome is recorded (an order, a failure, a no-op, a proposal and what became of it), so stage 6 can show it.

**Not in this stage**

- Mainnet and real money: stage 7, after the release conditions - except the owner's own account, in `feature/exchange-mainnet` (decided 2026-11-24, "The order to real money"; **with no cap on an order**, decided 2026-11-25).
- Real TradingView alerts: in stage 7, once the server is hosted at a real address. In stage 5 a local script sends them (below); since 2026-11-24 the first public server comes earlier, with `chore/staging-environment` ("The order to real money").
- Choosing the size of a trade, short selling and limit orders. A bot is long-only: a buy spends all the dollars in its sub-account and a
  sell sells all the coin, each as a market order.
- The pages of numbers (a bot's balance, its trades, a strategy's history): stage 6.
- Closing a position when a bot stops. The site never does it (decided 2026-09-30, `docs/bots-connections.md`).

## Decided with the user (2026-11-22)

Each of these was the recommendation, chosen from options the user was shown. Later the same day the user revised decisions 2, 3 and
5 in their own words, after the map had merged (PR #90); the text below is the revised one.

**Manual or automatic (the reminder of 2026-10-10):**

1. **The decision of 2026-11-02 stands** (`docs/design/data-pages.md`):
   - both modes exist, chosen per bot at step 2 of the start-trading path, with nothing preselected;
   - going from manual to automatic asks for the password or the two-factor code;
   - going back to manual is one press.
2. **A proposal can be approved without a warning for 30 minutes.** After that it can still be approved, with a clear warning that the
   price has changed since the alert, until the strategy's next signal closes it or a cap passes; then it expires and nothing is sent.
   The cap is 24 hours, the example in the option the user chose, confirmed in the plan of `feature/engine-manual-api`. The 30 minutes
   and the cap are constants in `@app/shared`. (First decided as "15 minutes, then it expires".) _Amended 2026-12-04 (ADR-11, the user's decision of
   2026-11-25):_ there is no cap - a proposal never expires by time; the warning from 30 minutes stays.
3. **Two signals of opposite sides on the same bot cancel out:**
   - a buy waits and a sell arrives: both close and nothing waits (the buy was never done, so there is nothing to sell);
   - a sell waits and a buy arrives: both close, and the coin stays in the account;
   - two signals of the same side (rare): the newer replaces the older.

   A bot therefore has at most one waiting proposal, and after two opposite signals its account is as it was before the first. Different
   bots never affect each other. (First decided as "a new signal replaces the waiting one".)

4. **An approved proposal is a market order at the moment of approval**, like an automatic order. The proposal shows the signal's price
   and says the fill may differ. There is no price guard.
5. **No migration for the bots that exist today.** They are test bots in development, and the user said they can be deleted so that
   every bot has the choice. They are deleted in `feature/engine-manual-api`, with the user's yes for the deletion itself, and until then
   a bot with no mode is never traded. (First decided as "existing bots are manual".)
6. **Between the merge of the manual API and the merge of its pages,** a start request with no mode starts a manual bot. This is
   temporary: a test marks it, and `feature/web-manual-mode` makes the mode required. _Ended 2026-11-24:_ `mode` is required to start a bot.

**The alert (the reminder of 2026-10-27):**

7. **The strategy's identifier is readable** (`ichimoku-ada-usdt-4h`): the create page's suggestion and today's `key`.
8. **The secret is in the body of the alert, and every strategy uses one webhook URL.** A URL is written to logs and a body is not, so
   the secret never reaches a log.
9. **Only TradingView's published IP addresses are accepted.** The list is configuration, not code, and it is off in development and in
   the tests. A refused alert is written to the security log.
10. **In stage 5 a local script sends the alerts.** It sends a TradingView-shaped alert to the local server, against the testnet, so
    nothing is opened to the internet. _Amended 2026-11-24:_ `chore/staging-environment` opens a public server (still on the testnet) once the pages of manual mode are built.

**The map:**

11. **The testnet's withdrawal flag gets a testnet-only exception** (option A of `docs/binance-adapter.md`, "Known limits", deferred on
    2026-10-05). The testnet reports `canWithdraw: true` for every account, because the flag describes the account and the testnet has no
    withdrawals. The testnet adapter alone ignores it, and a test pins the exception to that adapter. Mainnet gets its own adapter, which
    reads the key's own restrictions (`GET /sapi/v1/account/apiRestrictions`, a release condition) and refuses a key that can withdraw or
    transfer.
12. **Manual mode is two branches**, the API (2 points) and then its pages (2 points).

## Decided with the user (2026-11-23, the plan of `feature/engine-worker`)

Each of these was the recommendation, chosen from options the user was shown.

1. **An owner who has not accepted the newest documents keeps trading.** The fan-out does not ask about consent (`requireLegalConsent` closes the product routes, but seeing, pausing and deleting a bot stay open, and stopping a bot by itself would drop the exit of an open position). The site keeps asking for the acceptance. The lawyer confirms.
2. **The bot's mode field exists now.** `mode` (`auto` | `manual`) is optional with no default; only `auto` is traded, and a bot with no mode never is (decision 5 above). A development helper, `pnpm bot:auto -- --email <address> --strategy <key>`, marks one bot automatic: it refuses production and any machine that is not on the testnet, and the change is in the security log (`connection.mode_change`). The real mode change, with the password or the code, comes with `feature/engine-manual-api`.
3. **An order that was never sent is good for 10 minutes** from the signal's own time (`ORDER_VALIDITY_MS`); after that it is skipped as `stale`. It covers every retry round with room. It never applies to an order that was sent: that one is asked about. _Amended 2026-11-25 (ADR-7):_ the ten minutes still hold while the exchange answers; an order whose exchange does not answer waits instead.
4. **The mail to the owner about a buy that failed for lack of dollars came with the outbox** (`feature/engine-durable-mail`, row 22 of `docs/design/emails.md`; its words wait for the user's yes). Before it the failure was on the order and in the security log (`connection.order_failed`), and it still is.

## Decided with the user (2026-11-23, the plan of `feature/engine-manual-api`)

Each of these was the recommendation, chosen from options the user was shown.

1. **Starting a bot directly as automatic asks for no password or code.** The key and the risk tick are the act; the proof is asked only when a bot that exists goes from manual to automatic (decision 1 of 2026-11-22).
2. **Today's test bots are deleted by a script the user runs:** `pnpm bots:clear-test` shows what it would delete (the bots with no mode, their orders, the orders from before the worker) and deletes only with `-- --confirm`. The development database is never touched from a session.
3. **Approving a proposal is open to an owner who has not accepted the newest documents.** An approved sell is the way out of a position, and the owner of an automatic bot keeps trading in the same case (decision 1 of 2026-11-23). Turning a bot to automatic does need the documents. The lawyer confirms.
4. **The cap of a waiting proposal is 24 hours** (`PROPOSAL_EXPIRES_AFTER_MS`), counted from the alert; the warning is from 30 minutes (`PROPOSAL_WARN_AFTER_MS`). _Ended 2026-12-04 (ADR-11):_ the cap and its constant are gone.
5. **The branch is measured as 3 points, not 2** (the plan said so and the user approved it): the map is 17 points.

## Decided with the user (2026-11-25, the plan of `chore/staging-environment`)

Each of these was the recommendation, chosen from options the user was shown, except the second, which is the user's own statement.

1. **The plan was approved with four recommendations:** AWS Lightsail in Frankfurt with a static IP for the server, MongoDB Atlas Flex for the database, Amazon SES in `eu-central-1` for the mail, and one QA agent on the finished diff. The user is the one who opens the accounts; the privacy policy's blanks for them are filled when the facts are true, with a new version.
2. **There is one site** (the user: "I have no money server - the site receives the alert from TradingView and sends the buy or sell to every user and bot"). So the address of the site is the final one, there is no `staging.` name, and the real exchange comes to the same site for the owner's own account (`docs/deploy.md`, ADR-6).
3. **A new dependency, `@aws-sdk/client-sesv2` 3.1156.0** (Apache-2.0, 23 packages, all on the licence allow-list), instead of a signature written by hand: the request is signed by code AWS tests.
4. **Caddy was downloaded to a temporary folder** (2.11.9, 17.5 MB, its SHA-512 checked against the release's checksums) to run the real Caddyfile on this machine; it is deleted afterwards.
5. **Open, the user's:** what becomes of the old site at `api.skm-signal.com` and of the alerts that hold its address, before that name is pointed at this server.

## Decided with the user (2026-11-25, the plan of `feature/exchange-mainnet`)

Each of these is the user's own statement in answer to the questions of the plan, except the last two, which were the recommendation.

1. **No cap on an order.** The user: the order "does not depend on how much money is in the account, between a dollar and a billion dollars"; what matters is that it is 100% of the sub-account. A bot buys with all the free USDT of its sub-account (the base currency of the account is USDT now and may be another one later) and sells all of the strategy's coin in it. This replaces "a hard cap on every order" of 2026-11-24. No maximum position, no "sell only what the bot bought", no maximum in the code or in the environment.
2. **No allowlist of sub-account ids.** Binance does not say whether a key belongs to a main account or to a sub-account, and the site does not guess. The user: following the guide to make the key of a dedicated sub-account is the user's responsibility; a main-account key pasted by mistake is that user's mistake. The guide and the key step say so in so many words (`feature/web-mainnet`); nothing in the server checks it.
3. **The product, in the user's words:** a TradingView alert arrives at the site, and the site sends it to every bot connected to the strategy, each on its own, adapted to the bot's own exchange (Binance now; Bybit and Interactive Brokers are other adapters later).
4. **Two branches:** `feature/exchange-mainnet` (the server, the engine and the proofs) and then `feature/web-mainnet` (the pages). Until the second is merged a real-money connection cannot be made from a browser: the API takes it, the existing pages never send it.
5. **The owner only.** _(Replaced on 2026-12-09 by the owner's own decision: see "Decided with the user (2026-12-09, the plan of `feature/web-mainnet`)" below; kept here as the record of what was decided and built first.)_ A real key is accepted from one account, named by `REAL_MONEY_OWNER_ID` on the server, with two-factor on, and only with the password and a code in the same request; everyone else stays on the testnet.
6. **The network is on every bot, order and proposal**, `testnet` by default, and a bot never moves from one network to the other (the key check, the replacement of a key and the move to another account all stay inside the bot's network; only starting a bot chooses it).

## Decided with the user (2026-12-09, the plan of `feature/web-mainnet`)

The owner's own statements, in answer to the plan's questions, and what they changed:

1. **The real money is every user's, not the owner's alone.** The owner: "אני רוצה שהכסף האמיתי יהיה לכל המשתמשים ולא רק לי" - and, asked whether he wanted to walk on it alone first and open it later: no, "כרגע אין משתמשים באתר חוץ ממני, לכן ישר לכולם". This **reverses decision 5 of 2026-11-25**.
2. **One switch, and it is the kill switch.** `REAL_MONEY_OPEN=true` (off by default; it needs `BINANCE_MAINNET=true`) opens the real market to every person; deleting it closes it for everyone at once. `REAL_MONEY_OWNER_ID` is retired: a server that still has the line stops at boot and is told what replaced it.
3. **Two-factor is the person's, at the connection and at every send.** To connect a real key, replace it, move the bot or turn it on again a person needs two-factor ON, and for the first three also the password and a code in the same request. The worker asks again before every send of an order of the real market: with the switch closed the order is skipped (`real_money_not_allowed`), with the person's two-factor off it is skipped (`two_factor_off`) - the bot stays, sends nothing, and the pause and the delete stay open. An order that was **already sent** is asked about whatever the gate says (ADR-5). _This second part is the plain reading of what the owner approved ("two-factor for real money") and was named to him in the hand-off._
4. **The page asks which money, and only where it can be answered.** `GET /api/real-money` says on which exchanges the real market is open (the switch is on and the adapter exists); only there the screen of the mode asks "which money", with nothing preselected and the answer kept in memory, never in the address. A bot on the real exchange wears the sign "כסף אמיתי" in the list and on its page.
5. **The sentence "the trading does not yet work with real money" is gone from the public notice** (`apps/web/src/notice.ts`): it would be false the day the switch is opened, and a static page cannot know the switch (iron rule H1). The words about the lawyer stay.
6. **Left as it was:** no cap on an order (decision 1 of 2026-11-25); the key must be of a dedicated sub-account by the guide's words and is not checked (decision 2); approving a proposal asks no password or code (a known limit, below).
7. **The first walk is still the owner's**, on a dedicated sub-account with a small amount, after `live-check` has said the site would keep the key. The legal condition of a site open to the public with real money (a lawyer, real business details: iron rules L11 and L12) belongs to the day the gate in front of the site (Caddy's basic auth) is taken down, not to this branch.

## Decided with the user (2026-11-25, the plan of `feature/engine-connectivity`)

The rules of an exchange that does not answer are the user's own words of 2026-11-25 (`docs/roadmap.md`, "Added by the user on 2026-11-25"). These are the
answers to the plan's questions and to the two the advisor raised; each was the recommendation but the second, which is the user's own statement.

1. **Three branches:** `feature/engine-connectivity` (the engine and the API), then `feature/web-connectivity` (the pages), then `feature/engine-account-monitor`
   (the check of each key). The map of this stage grew from 18 to 23 points.
2. **The 24 hours are counted from the alert of TradingView, in every case.**
3. **An action that waits for its owner has no time limit.** It waits until the opposite alert (then both are cancelled), a newer alert of the same side, a pause, a
   change of the mode or of the account, a strategy that is switched off, a rejected key, or until the owner renews it or gives it up.
4. **A renewed action never runs by itself after another long outage.** Renewing is the owner's own decision for the price of that moment, so if the exchange
   again does not answer for the whole series of tries, the action waits for another renewal. (The plan had said that after a renewal the 24 hours count from
   the renewal; that contradicted decision 2 and was withdrawn.)
5. **An action that failed against the exchange ten times itself waits for its owner.** It is never marked failed. This bounds one order that the exchange
   refuses again and again while it answers everyone else: it cannot be sent for a day, nor keep stopping the other bots of that market.

## Decided with the user (2026-11-26, the plan of `feature/web-connectivity`)

1. **The site says that an exchange does not answer,** not only what waits for the owner. For this the API gets one small read, `GET /api/exchange-status`
   (the exchanges of the person's own bots whose series reached `down`, since when, and the person's orders on them; no amounts). The branch grew from 2 to 3
   points and the map from 23 to 24.
2. **The card of an order that waits looks like the card of a proposal:** no round of designs.
3. **One number on the link "בוטים"** counts the proposals and the orders that wait, together.
4. **Sending an order that waited asks no second question,** like approving a proposal: the card is the confirmation. The price may be far from the alert's;
   the user knows, and the card says the order is a market order that may fill at another price.

## Decided with the user (2026-12-03, the plan of `feature/engine-durable-mail`)

1. **The branch is 3 points and the map 26** (it was 2): the outbox is 2, and 1 is for two mails the engine did not send before - a buy that failed for lack
   of dollars (decision 4 of 2026-11-23) and an order that waits for its owner (what ADR-7 calls "the owner is told"). The words of both wait for the user's
   yes (rows 22 and 23 of `docs/design/emails.md`).
2. **A mail that was sent, or given up, stays in the outbox for seven days** and is then erased by the database. A row names the person by id and never holds an
   address or any text of theirs: the address is read from the account at the moment of sending.
3. **The privacy policy does not change** (its version stays): the outbox is the delivery of mails the policy already names. The lawyer's list has it.

## The order to real money (decided 2026-11-24)

The user asked to put the site on a server outside their machine, to test the connection to real trading accounts, and to reach production as early as it can be done safely. The testnet is not a real account (it reports a withdrawal flag for every account, decision 11), and a public server shows what a laptop cannot: HTTPS, a mail provider, Google's redirect, TradingView reaching the webhook, the number of proxies. The order, approved by the user:

1. **`feature/web-manual-mode`.** Without its pages nothing can be approved, or switched, from a browser.
2. **`chore/staging-environment`:** a public server under the production rules, with no money. `NODE_ENV` is only `development`, `test` or `production` today. Production refuses `BINANCE_NETWORK`, so every key is refused; development accepts an empty webhook allowlist and a console mailer. A public server can be neither. _Built 2026-11-25 (`docs/deploy.md`, ADR-6):_ `NODE_ENV=production` stays, and the testnet is allowed by two variables that must both be there, `BINANCE_NETWORK=testnet` and `ALLOW_TESTNET_IN_PRODUCTION=true` (a new value of `NODE_ENV` was rejected: ten places test `=== 'production'`); the mail goes through Amazon SES, which production requires; every address production is given is https; the number of proxies is required. **There is one site** (the user, 2026-11-25: no second server for real money - the site receives the alert and sends the order to every bot), so the real exchange comes to the same site, for the owner's own account. The address of the site is chosen there, before any alert exists: the name of the site is a brand in three places of the code and is cheap to change, but every TradingView alert holds the webhook's address.
3. **`feature/exchange-mainnet`:** the real Binance adapter. `GET /sapi/v1/account/apiRestrictions` refuses a key that can withdraw or transfer and requires spot trading (a release condition, `docs/roadmap.md`), the user decides how to allowlist our address, and the testnet and mainnet uids are kept apart. It is **gated**: only the owner's own account may connect a real key; everyone else stays on the testnet. **No cap on an order** (the user, 2026-11-25), and the allowlist of sub-account ids was dropped (below). Planned on Opus, with the advisor and a QA agent; split in two on 2026-11-25: the server and the engine first, then `feature/web-mainnet`.
4. **`feature/engine-connectivity` and `feature/engine-durable-mail`,** after the first real walk. Until the monitor exists a rejected account is marked unusable and written to the log, and the owner is not told; with one owner, they watch it themselves. _Amended 2026-11-25:_ the user chose to start `feature/engine-connectivity` before the first walk (the walk needs the server, which is not set up yet); the monitor became its own branch, `feature/engine-account-monitor` ("The map").

Never skipped, even on the fast road: `NODE_ENV=production` (or the staging mode) on the server, `pnpm db:indexes` before the first start, one restore of a backup tried, and the advisor and a QA agent on the mainnet branch. What belongs to opening to the public stays in stage 7: the real business details, the lawyer on the texts (and on whether trading the owner's own account alone is enough - not claimed here), the retention periods, the contact form's captcha and mail, the alerts on the operator's window.

**Points.** `chore/staging-environment` and `feature/exchange-mainnet` are measured in their own plans and count toward stage 7 ("Ready for real money": hosting and deploy), which keeps its own map until it opens. The stage 5 map below keeps seven branches and is 18 points since `feature/web-manual-mode` was measured as 3; the stage stays open until its last two branches are done.

## The alert contract

TradingView sends `POST /api/webhooks/tradingview`, the one address for every strategy, with this message, which the operator pastes into
the alert:

```json
{
  "key": "ichimoku-ada-usdt-4h",
  "secret": "<the strategy's secret, shown once>",
  "action": "{{strategy.order.action}}",
  "ticker": "{{ticker}}",
  "price": "{{close}}",
  "time": "{{timenow}}"
}
```

1. **One schema in `@app/shared`, `.strict()`, builds both sides.** It is what the route accepts. It also builds the message shown on
   the create page and after a rotation. A test ties the shown message to the route, and `feature/engine-intake` makes the provisional
   message of `docs/design/trading.md` final.
2. **Every refusal looks the same from outside.** An unknown key, a wrong secret and a strategy that is not `active` get the same answer
   (one status, one code). The reason is written to the security log only. The secret is decrypted and compared in constant time.
3. **The values must match the strategy and the clock:**
   - `ticker` must name the strategy's pair: its own symbol, or - for a strategy priced in USDT - its coin followed by any kind of dollar
     (below, "The alert's dollar");
   - `action` is `buy` or `sell`;
   - `price` is a decimal string above zero (it stays a string);
   - `time` is no older than a few minutes and not in the future beyond a small clock skew (the constant is set in the intake's plan).
4. **A duplicate succeeds and writes nothing.** The `dedupeKey` (strategy, action and `time`) is unique. A duplicate gets the answer of a
   success, so TradingView does not retry, and no second signal is written.
5. **The request only records.** It writes one `pending` signal and answers at once: no exchange call, no fan-out. TradingView waits
   only seconds for an answer.
6. **The stored alert has no secret.** `rawPayload` is kept without the `secret` field.
7. **The IP allowlist is configuration.** An environment variable (named in the intake's plan) holds the list, and it is off in
   development and the tests. It reads `req.ip`, which is right only while `trust proxy` equals the real number of proxies in front of
   the API. That number is `TRUST_PROXY_HOPS`, required in production since 2026-11-25 (`docs/deploy.md`): too high and anyone can forge the address, too low and TradingView is refused.
8. **The webhook has its own limit, counted per strategy.** TradingView's four addresses are shared by every strategy, and at a candle's
   close many strategies fire at once, so a per-IP limit would refuse real signals. The route is therefore left out of the global
   per-IP limiter (mounted before it, or skipped by it).
9. **A body that is not JSON is refused with its own reason in the log.** TradingView sends `application/json` only when the message is
   valid JSON, and plain text otherwise. `feature/engine-intake` confirms this against TradingView's documentation.
10. **`{{strategy.order.action}}` exists only in the alerts of a Pine _strategy_**, not of an indicator. The intake confirms this, and the
    operator's guide says so.
11. **No browser is involved.** A request from server to server has no `Origin` and passes the CORS check (`isOriginAllowed`, checked
    2026-11-22). The route reads no cookie and has no session.
12. **The local sender** (a `pnpm` script, named in the intake's plan) builds the same body from the shared schema. It reads the secret
    from an environment variable, never from an argument, because arguments stay in the shell's history. It refuses to run in
    production.

### The alert's dollar (`feature/alert-usd-ticker`, 2026-12-10)

**The owner's decision (2026-12-10):** one coin per strategy, every strategy trades its coin against USDT, and the kind of dollar the
alert's chart is priced in does not matter - his alerts may say `ADAUSDY`, `BNBUSDC`, `DOGEUSDF` or `SOLUSDD`. He chose this over an alert
that names the coin itself (one strategy buying whatever coin the alert asks for), which would have mixed coins in one sub-account,
broken the rule that a buy waiting and a sell arriving cancel each other, and let a leaked alert secret make every follower's bot buy any
coin.

- **The rule** (`modules/webhooks/alert-ticker.ts`, `alertNamesStrategyPair`): the strategy's own symbol, always; and for a strategy whose
  symbol ends in `USDT`, its coin followed by `USD` and at most one letter or digit (`USD`, `USDT`, `USDC`, `USDD`, `USDY`, `USDF`, `USDS`,
  `USD1`, ...). A strategy priced in anything else keeps the exact match.
- **Refused as before (`symbol_mismatch`):** another coin; a coin whose name only starts with the strategy's (`ETHFIUSDT` for `ETHUSDT`,
  `BTCDOMUSD` for `BTCUSDT`); a price in anything that is not a dollar (`BTCEUR`, `BTCTRY`, `ETHBTC`); a longer ending (`BTCUSDTT`,
  `BTCFDUSD`). The ending is closed on purpose: "any letters" would let another coin through.
- **A check, nothing more.** The signal keeps the strategy's own symbol and `rawPayload` keeps the alert as it came; the order's pair, its
  size and the balance it reads come from the exchange's rules for the strategy's symbol (`getSymbolRules`), never from the alert's letters.
- **Known limits:** the alert's `price` is the price of the chart it came from, so a manual proposal's card and the signal history show a
  dollar price that can differ a little from Binance's (the order itself is a market order at Binance's price). Two alerts of the same
  strategy, action and moment from two charts (`BTCUSD` and `BTCUSDT`) are one signal: the `dedupeKey` holds no ticker.

### What `feature/engine-intake` built (2026-11-22)

- **Where:** `packages/shared/src/domain/webhook.ts` (the schema, the placeholders, `buildAlertMessage`, the window, the closed list of refusal reasons), `apps/api/src/modules/webhooks/` (the router, its parser, the address allowlist, the two limiters, the service, the signal writer, the refusal recorder, the notifier and the mail) and `apps/api/src/scripts/send-signal.ts`.
- **The answers:** a recorded alert and a duplicate are both `200 {"ok": true}`; every refusal is `400 WEBHOOK_REFUSED` with one message; over a limit is `429 TOO_MANY_REQUESTS`.
- **The order of the route:** the refusal limiter (first, so it sees what the later steps refuse), the address check (before any body is read), the parser, the shape, the per-strategy limit (it needs the key), then the service. It is mounted after the security headers, `no-store` and CORS, before the global limiter and the global parser.
- **The numbers (set in the intake's plan with the user):** an alert may be 5 minutes old and 1 minute ahead (both inclusive: `ALERT_MAX_AGE_MS`, `ALERT_MAX_AHEAD_MS`); 30 accepted alerts a minute per strategy, a refused alert is given back; 60 refusals a minute per address that is not on the allowlist. The window of an alert and the limits are therefore settled.
- **`TRADINGVIEW_WEBHOOK_IPS`:** comma-separated addresses, each checked as an IP at boot; empty means the check is off; production refuses to boot without it. TradingView's four, as its page lists them on 2026-11-22: `52.89.214.238`, `34.212.75.30`, `54.218.53.128`, `52.32.178.7` - read them again from its page before they are put in a production environment. They are IPv4 (TradingView does not send webhooks over IPv6); an IPv4 address that arrives in IPv6 form is read as IPv4.
- **The signal:** `dedupeKey` is `<strategy id>:<action>:<the alert's time as an ISO string>`, so the same moment written two ways is one alert; the price is a string on the signal (`Signal.price`), the pair is the strategy's own; `rawPayload` holds the alert without the secret.
- **The secret:** opened under the strategy's own id, both sides hashed with SHA-256, compared with `timingSafeEqual`; an unknown key spends a comparison of the same cost; a secret that cannot be opened is our fault, logged, and refused like a wrong one.
- **The security log:** every refusal is a `webhook.refused` entry (failure, the address, the browser string, the strategy when it was found, `metadata.reason` from the closed list) and never the body. The operator's filter has an area for it.
- **The mail to the operator** (`docs/design/emails.md`, row 20): to every active admin, for a refusal that names a strategy that exists - a wrong secret, a strategy that is not active, the wrong pair, a stale or future time, or a message of the right key whose shape is broken (the usual mistake of an indicator, sent without the secret being checked) - at most once an hour per strategy: the claim is one atomic update of `Bot.lastRefusalAlertAt` (hidden from the API's answers), so two refusals at once send one mail. A stranger's address, an unknown key and a body that is not JSON are in the log only. Since `feature/engine-durable-mail` the mail goes through the outbox (ADR-8): the API claims the hour and puts one row for each admin, and the worker sends it with retries, so the hour is no longer spent on a mail that was lost.
- **The sender:** `SIGNAL_SECRET=<secret> pnpm signal:send -- --key <key> --action buy|sell --ticker <PAIR> --price <price>`. It reads the secret from the environment only (the arguments have no option for it), builds the alert with the same schema, sends only to this machine (`http://localhost`, `127.0.0.1`, `[::1]`) and never runs in production.
- **Checked against TradingView's page (2026-11-22):** the four addresses; `application/json` only for a message that is valid JSON, `text/plain` for anything else; ports 80 and 443 only; a request that takes over three seconds is cancelled; no IPv6; webhook alerts need two-factor on the TradingView account. **Not confirmed by that page:** the placeholders `{{strategy.order.action}}` and `{{timenow}}` and the format of the latter (the schema needs UTC with a `Z`), and what TradingView does after a failed request (the page says only that a webhook may occasionally fail). The first real alert in stage 7 settles both: if `{{timenow}}` arrives in another shape the intake refuses every alert as `invalid_alert`, and the operator's mail says so.
- **A cost the user chose to keep:** TradingView's own page advises against credentials in an alert message, and it has no header to carry one. The secret stays in the body (decision 8); the page that shows the message says who can see it, and replacing the secret is the answer to an exposure.
- **What the QA agent found and what became of it (2026-11-22, no blocker):** the per-strategy limit moved AFTER the authentication, so a burst of failed alerts cannot spend a strategy's quota, delay a real alert or show by a 429 that a key exists (the limiter used to count a request before it knew whether it was the strategy's own); the refusal limit counts an IPv6 address as its /64 network; the limiters send no `RateLimit` headers; the sender never follows a redirect (a server on this machine could have passed the secret on); the operators' mail goes to admins whose address is verified; an unreadable time is never fresh; the logger redacts the secret two levels down; the copy button tells a screen reader what it copied.
- **Known limits, kept on purpose or for stage 7:**
  - The limiters keep their counts in memory, so a second API instance needs a shared store.
  - The address check is only as good as `req.ip`: see the release conditions in the roadmap (the number of proxies, `NODE_ENV`, and `pnpm db:indexes` for the unique `dedupeKey`).
  - Every refusal writes a row in the security log, as a failed sign-in does; what bounds them is the limit per address (per /64 for IPv6), which does not apply to TradingView's own addresses.
  - The hour of the operator's mail belongs to the strategy, not to the reason: a stranger who guesses a key can send a message of the right key and a broken shape and take the hour, so that a wrong secret in the same hour is in the log but not in a second mail (the words the user approved say one mail an hour about the strategy).
  - The fingerprint of an alert is the strategy, the action and the second of its time: two real alerts of the same action in the same second are one, which is right for a bot that is long-only and uses all of its balance.
  - Requests from TradingView's own addresses are not limited before the database work (the refusal limit skips them, and the per-strategy limit comes after the authentication): someone with a TradingView account could send many refused alerts from an allowlisted address, each costing a lookup, a decrypt and a log row. TradingView limits how often an alert fires, and a cap that would also stop a stranger's flood would stop other strategies' real signals; the right number is chosen with real traffic in stage 7.
  - A price TradingView writes with an exponent (a very small price) is refused as `invalid_alert`; the format of `{{close}}` is one of the things the first real alert settles in stage 7. **Settled (2026-12-08):** the first real alert from TradingView (message `{{strategy.order.action}}`, `{{close}}`, `{{timenow}}` in UTC) reached the route and passed the address allowlist, the secret and the shape of the message - it was refused only as `symbol_mismatch` (a mistyped pair) - and the next one was recorded as a signal.
  - An authenticated alert over the per-strategy limit gets a 429 and is lost (TradingView does not send it again); it is written to the log as a warning with the strategy's key, not to the security log.
  - A known key takes a little more work than an unknown one (a decrypt and a query), a difference far below what a network shows.

## From a signal to an order

1. **Intake.** The route writes a `pending` signal (above).
2. **Fan-out (the signal's step).** The worker claims the signal in one atomic update (`pending` -> `processing`) and finds the bots that
   may trade it. Each must pass five checks:
   - its strategy is `active`;
   - the bot is `active`;
   - its account is usable;
   - its owner is `active`, so neither `suspended` nor `closing`;
   - it was created before the signal was received. A deleted and restarted bot is a new connection, so it never gets an older signal.

   For each bot that passes, the worker writes either an order (an automatic bot) or a proposal (a manual bot), each under a unique
   index, so running the fan-out again writes nothing twice. Then the signal is `completed`. The fan-out never calls the exchange.

3. **The order of signals is kept per bot, not per strategy.** A bot's order runs only when no earlier order of that bot is unfinished:
   - one person's order in a retry delays nobody else's;
   - that person's next signal waits for the earlier order to end;
   - a sell therefore never overtakes the buy it closes.

   An order that reaches its retry cap ends `failed`, and the next one runs.

4. **Execution (one order).**
   1. **Claim it.** The worker claims the order and takes the bot's swap lock (`Connection.signalLockUntil`) in one atomic update:
      - the lock is written with the database's clock, with a short expiry;
      - the filter asks that the lock is free, the bot is still `active`, its account still usable, and the account is still the one the
        order was made for (`account.token`).

      If the account moved, or the bot stopped, between the fan-out and now, nothing is sent and the order ends with its own reason.

   2. **Load the keys.** One explicit function does it. A query that selects `account` as a whole would pull the keys in too.
   3. **Long-only and 100%:**
      - **A buy** reads the quote balance (USDT) and buys at market for that amount, within the symbol's minimum. With no dollars it is a
        recorded failure the person is told about, and the bot stays on.
      - **A sell** reads the free coin, rounds it down to the symbol's step and sells it at market. With nothing to sell it is a recorded
        no-op: not an error, and never a buy.
   4. **Send it once.** Our `clientOrderId` is the same for the same order every time. After a crash, the exchange is asked about that
      id before anything is sent again, so an order is never sent blind twice.
   5. **Finish.** The outcome is written: filled, partly filled, failed with our own kind, the commission, and the account's label and
      exchange as they were, so the history reads right after the account is gone. Then the lock is released.
5. **The reaper.** A signal or an order left in `processing` after its lock expired goes back to be claimed again. There is a cap on
   attempts, and past the cap it ends `failed` and is logged loudly.
6. **The site and the swap lock.** Moving a bot to another account is refused while the lock is held (`SIGNAL_IN_PROGRESS`, built). The
   worker, for its part, never sends to an account other than the one it locked.

### What `feature/engine-worker` built (2026-11-23)

- **Where:** `apps/api/src/modules/engine/` - `fan-out/` (the claim, the five checks, the fan-out, the signal reaper), `execution/` (the bot lock, the earlier-signal gate, the one function that opens the keys, the size, the guarded writes, the two steps of an order, the loop over the bots), `worker-loop.ts`, `engine.constants.ts` (every number, with a test that pins the relations between them), `dev-tools/mark-bot-auto.ts`; the entry is `apps/api/src/worker.ts`, and `pnpm dev` now starts the API, the worker and the web app (`scripts/dev.mjs`).
- **The order's state and who may move it:** ADR-5.
- **The five checks of the fan-out** are made in one query plus the owner's status, the mode is a sixth, and the bot must be older than the signal (strictly). The fan-out never calls the exchange and writes one order per bot as an upsert on the unique (signal, bot) pair.
- **The size:** a buy spends the whole free balance of the quote asset, a sell sells the whole free balance of the coin, each cut DOWN to what the exchange takes (`sizeOrder`, pure). A holding above the exchange's maximum for one order is sold up to the maximum; the next sell signal sells the rest.
- **Known limits, kept on purpose or for stage 7:**
  - The minimum VALUE of a sell needs a price, and the worker does not multiply: an order the exchange refuses for it comes back `rejected` with the exchange's kind, which is recorded.
  - An order the exchange reports as still open ends `unconfirmed` after an hour (`UNCONFIRMED_AFTER_MS`); ending it frees the bot's next order, and the next sell is sized from the balance, so it is safe either way - but a person should look at it (the log has it at error level).
  - A `submitted` order of a bot that moved to another account cannot be asked about (the old key is gone) and ends `unconfirmed`.
  - _Since `feature/engine-unknown-outcome` (ADR-9):_ an order the exchange cannot find by our id is not sent again while the sub-account holds a trade that may be it - it ends `unconfirmed` (`possible_trade`) and its owner gets a mail.
  - The scan for due bots reads at most 100 orders a tick, so a very long queue of orders that wait behind one stuck signal could starve others; the right number is chosen with real traffic in stage 7.
  - The move-to-another-account check of the API reads the bot's lock with the API's own clock, while the worker writes it with the database's. The difference is seconds against a two-minute lock, and the worker's margin before a send covers the end of the lock; moving the filter to the database's clock is a small change for the connections code, left for its own branch.
  - The lock's time left is measured with the worker's wall clock against a value the database wrote, so a worker clock far ahead of the database's (more than the margin) would refuse to send, with a warning each tick; the wall clock is the right one for a machine that slept. Machines run time sync.
  - The testnet resets its balances from time to time; a reset shows as "no dollars" or "nothing to sell" and not as a failure of the worker.
  - _Closed by `feature/engine-account-monitor`:_ a refused key now pauses the bot (`key_rejected`), the owner is mailed and the operator's view says why ("The account monitor").
- **Tested by removing each rule once** (about twenty): a resend before the proof time, a lock that does not check the bot is free or that it is on, a release that frees another worker's lock, a sent order that needs an active bot, a missing earlier-signal gate (or one that ignores a signal the reaper gave back), an unknown outcome treated as a refusal, an intent that does not mark the order as sent, an open order called filled, no stale check, no owner check, a rejected key that is not marked unusable, a write that does not name the send it belongs to, no margin before a send, a head that does not prefer the order in flight, ties broken by the wrong id, no cap on sends, a failing stage that skips the orders, and a fan-out that hides a real failure: each makes a named test fail. The fake exchange keeps every order it accepts in a list, so "one order" is counted and not read from a map that a second order with the same id would overwrite.

## Manual mode

1. **The mode is a field of the bot.** `mode` (`auto` | `manual`) is a field of the connection:
   - a new bot carries its owner's choice;
   - no bot is carried over: today's are deleted first (decision 5), and a bot with no mode is never traded;
   - until the pages merge, a start request with no mode is manual (decision 6).
2. **A proposal** records:
   - the signal, the bot and the side;
   - when it was made and when its warning starts (30 minutes), from a constant in `@app/shared` that the page reads too (it also had a cap,
     until ADR-11: a proposal now never expires by time);
   - its state, one of `waiting`, `approved`, `skipped`, `expired`, `replaced`, `cancelled_out` or `cancelled`;
   - when it was decided.

   Two unique indexes, both in `pnpm db:indexes`:
   - one waiting proposal per bot (a partial unique index on the bot, for `waiting`);
   - one proposal per signal per bot.

3. **A new signal on a bot with a waiting proposal is handled in one step.** Of the same side, it replaces it: the old one becomes
   `replaced` and the new one `waiting`. Of the other side, both become `cancelled_out`, and nothing waits (decision 3).
4. **Approval does not trade in the request.**
   - It claims the proposal in one atomic update (`waiting` -> `approved`). The filter asks that it is still waiting and belongs to the
     person; the time of the decision is the database's clock. (Until ADR-11 it also asked that the cap had not passed.)
   - It then writes an order under the existing unique index (one order per signal per bot), and the worker runs that order on the same
     path as an automatic one (above).
   - An approval pressed twice trades once.
   - An approval after the 30 minutes is accepted the same way. The page shows the warning before it (designed in
     `feature/web-manual-mode`), and the order records the time between the signal and the approval.
   - The execution takes the swap lock and checks the account again, so a proposal made for the old account never trades in a new one.
5. **What becomes of a waiting proposal:**

   | Event                                                         | The proposal becomes                                         |
   | ------------------------------------------------------------- | ------------------------------------------------------------ |
   | 30 minutes pass                                               | still `waiting`, now with the warning that the price changed |
   | Any more time passes                                          | still `waiting`: no time limit (ADR-11)                      |
   | A new signal of the same side                                 | `replaced`                                                   |
   | A new signal of the other side                                | `cancelled_out`, and so is the new one                       |
   | A sell, for an unapproved buy of a bot that may hold the coin | the buy is `replaced`, and the sell waits (ADR-11)           |
   | The owner skips it                                            | `skipped`                                                    |
   | The owner pauses the bot                                      | `cancelled`                                                  |
   | The strategy is switched off (its bots pause)                 | `cancelled`                                                  |
   | The account monitor pauses the bot                            | `cancelled`                                                  |
   | The mode changes to automatic                                 | `cancelled` (the next signal is traded)                      |
   | The bot is moved to another account                           | `cancelled`                                                  |
   | The bot is deleted                                            | erased with the bot                                          |
   | The owner's account starts closing, or is deleted             | `cancelled`, then erased with the account                    |

   None of these sends anything.

6. **Changing the mode:**
   - Manual -> automatic asks for the password or the two-factor code. The attempt is claimed on the login lock before the answer is
     looked at (`auth/password/lockout.ts`), and the change is written to the security log before it happens.
   - Automatic -> manual is one press, and it is audited too.
7. **Personal data (L1, L8, L9).**
   - The mode and the proposals are classified in the personal-data map in the same change. They are in the person's copy and go with
     the bot and the account.
   - The privacy policy says what is recorded (a decision and its time), and its version moves.

### What `feature/engine-manual-api` built (2026-11-24)

- **Where:** `packages/shared/src/domain/proposal.ts` (the seven states, the two times, the phase, the allowlisted view); `modules/proposals/` (the model with its two unique indexes, `GET /api/proposals`, `POST /api/proposals/:id/approve` and `/skip`, the use cases, and `isTradable`, the one rule for whether a bot can still trade a proposal); `modules/engine/proposals/` (`settle-proposal`, `may-hold-coin`, `reconcile-proposals`, `finish-approvals`; `expire-proposals` was removed by ADR-11); `modules/orders/order-from-proposal.ts`; `modules/connections/use-cases/change-mode.ts` (`PUT /api/connections/:id/mode`); `modules/engine/dev-tools/clear-test-bots.ts`.
- **The fan-out** writes an order for an `auto` bot and a proposal for a `manual` one. Both modes are NAMED in the query, so a bot with no mode (or any other value) gets neither.
- **A new signal and the proposal that waits** (`settleProposal`) is a loop of guarded updates, never a sequence. The waiting proposal moves only `{state: 'waiting'}`; when it did not move (an approval won the race) the decision is made again from what is there now. The same side replaces, the other side cancels both out. Both writes carry `closedBy`, the signal that closed the old one, so a run repeated after a crash between the two writes ends the new proposal the way the first run would have. A duplicate on the (signal, bot) index means "already done"; a duplicate on the one-waiting-per-bot index means "decide again". An OLDER signal that reaches a newer proposal is only recorded, as `replaced`.
- **Proposals are made in the order of the signals.** The fan-out of a signal that has a manual bot waits while an earlier signal of its strategy is open (`hasEarlierOpenSignal`, the gate the orders already use): the signal is put back (`requeueSignal`, guarded by who holds it) with `nextClaimAt` a few seconds ahead, its attempt is given back, and the claim skips it until then - so one strategy that waits never holds up another's signals, and nothing spins. The automatic bots' orders are written BEFORE the gate (they are gated at execution, and the write is idempotent). A bot whose proposal cannot be settled does not hold the others back: all are tried and the signal is left for the reaper.
- **Approval** is one atomic claim: `waiting` to `approved`, by the proposal's id AND its owner, only while the cap has not passed by the DATABASE's clock (`$$NOW` in an update pipeline). The order follows under the unique (signal, bot) index (`writeOrderOfApproval`, an upsert): its `notAfter` and `approvedAt` come from the same value the claim wrote, so an approval 40 minutes after the alert is not born stale, and it is queued by the signal's own time like every order. If the request cannot write the order, the decision stands and the worker's `finishApprovals` writes it (a marker, `orderWrittenAt`, says which approvals are done). Pressed twice, or at once, it trades once. Nothing in the request calls the exchange. The decision is written to the security log first (`recordStrict`, `503 PROPOSAL_NOT_RECORDED`), and a lost race leaves an attempt in the log and a failure entry after it - never the reverse.
- **The lifecycle table lives in one place:** `reconcileProposals` cancels a waiting proposal whose bot is not (any more) an active manual bot on the very account it was made for, with a usable key, under a strategy that takes signals, for an active owner - and the approval asks the same `isTradable`, so a proposal not yet cancelled is refused at once. _(Amended 2026-12-04, ADR-11: `expireProposals` and the cap are gone; nothing closes a proposal by time.)_ A bot's proposals are deleted with the bot (`remove.ts`) and erased with the account (the map).
- **The mode change** to `manual` is one press and open to everyone; to `auto` it needs the documents, the code first when two-factor is on (nothing is counted for a request that lacks it), the password on the login lock BEFORE it is looked at, and the code on its own lock; a Google-only account adds a password first. The write is conditioned on the mode that was read, the entry is written first, and the same mode costs nothing (`409 MODE_UNCHANGED`).
- **A bot made manual stops its unsent orders.** An automatic order that was never sent is taken only while its bot is `auto` (`requireAuto` in the lock's filter, skipped as `mode_changed` otherwise), so "manual" means that nothing goes out without the owner from that moment. An order made from an approval does not ask it (it is the owner's decision), and an order that was sent is still asked about. (Found by `/code-review`.)
- **The privacy policy** names the mode and the proposals (version 2026-11-24, so everyone is asked again); the map classifies `Proposal` field by field and `Order.approvedAt`; the person's copy has a section `proposals`.
- **Known limits, kept on purpose:** the cleanup reads the waiting proposals a page of 500 at a time (`PROPOSALS_PER_TICK`) and, since ADR-11, goes through every page; a proposal is closed by the worker within a tick, and until then the approval's own check refuses it; the list shows `waiting` proposals only (the history is stage 6); no size is stored, because an order is always the whole balance; nothing tells the owner by mail that a proposal waits (the site is the channel, built in `feature/web-manual-mode`; a mail would come with the outbox); a start with no mode is manual until the start page asks for the choice, and a test marks it; `pnpm bot:auto` still skips the password, for the testnet only. An approval whose order the request could not write waits for the worker: if the worker is down for more than ten minutes the order ends `skipped` as stale while the proposal reads `approved` - the page of `feature/web-manual-mode` must show the order's outcome beside the approval. A proposal being settled at the very moment its bot is deleted can leave a closed (`replaced` or `cancelled_out`) row of the gone bot until the account is erased; the cleanup removes orphans in the waiting state only. The QA agent and both reviews found nothing else (no blocker, no major).
- **Tested by removing each rule once** (about forty-five): each unique index, the documents gate for automatic, the password, the code, the code's first place, the condition on the mode read, the same-mode refusal, the same-side and other-side rules, the guard on every close, the cut-off finish of both pairs, the older-signal rule, the retry on the one-waiting index, the idempotency check, the gate before a proposal, the attempt given back, who holds a signal, the claim's wait, the cap by the database's clock, every row of the lifecycle table, the order's validity from the approval, the finished-approvals filter, the record-first of an approval, a skip and a deletion, and the script's selection.

### What `feature/web-manual-mode` built (2026-11-24)

- **Where:** the web app (`apps/web/src/pages/bot/` - the page `/bots/:id`; `trading/ModeChoice.tsx` and `GuideFlow`'s mode step; `dna/ui/fields/RadioCards.tsx`; `contexts/WaitingProposalsContext.tsx`; `api/proposals/`; `lib/bots/modeWords.ts` and `proposalWords.ts`), and two small changes of the API: `mode` is REQUIRED to start a bot (in the create schema only - the stored field stays optional, because the bots made before the choice existed are still read, and `pnpm bots:clear-test` deletes them), and `GET /api/proposals/last?connectionId=`, the newest decision of one of the person's own bots within a day with the `status`, the `skipReason` and the `failureKind` of the order an approval made (a strict shared view: never the exchange's text, an amount or an id; another's bot reads like a missing one; the index `{connectionId, decidedAt}` is in `pnpm db:indexes`).
- **The mode step.** It sits right after the exchange: two radio cards, each saying what it does and what it costs, nothing chosen. The choice lives in the page's memory and NEVER in the address: until one is made the mode's step is the only screen, so a link or a refresh at a later step lands on it (and the address is brought back with a replace, so choosing a card does not move the person on). The dots after it are `aria-disabled`, with the reason in their names. The mode travels with the key, in the one request that starts the bot. The path that moves a bot has no such step: the bot keeps its mode.
- **The bot's page** (`/bots/:id`, open while documents wait): the strategy, the pair, the exchange, the two flags (what the bot is doing and how it trades) and "שינוי מצב המסחר". For a manual bot the proposal card: the act and its size, the alert's price, and three moments in absolute time (the alert, the hour the price may have changed from, the cap) - never a countdown; the one filled button is "אישור הפקודה", beside the outline "דילוג על ההצעה". A decision is ONE request even when pressed twice in one tick (a ref, not only the state). The approval is closed while the bot cannot trade; skipping never is. After a decision the page reads the proposal and the last decision again and shows what became of the ORDER - never just "approved". It is said from closed lists, an order that may have been sent (`unconfirmed`) is never "no trade", and an approval whose order is not written yet says so in its own words.
- **The dialog that changes the mode:** to manual, one press; to automatic, the password (and the code with two-factor) in a form the confirming button submits (`ConfirmDialog` got an additive `formId`: Enter does what the button does and never cancels). The password is dropped from memory the moment the request is answered, whatever the answer; a Google-only account is told to add a password first; a mode that is not what the page showed (another tab) closes the question and says so.
- **The number of proposals that wait:** on "בוטים" (words for a screen reader, the digit hidden, never a live region), as the SUM with the conversations' number on the phone's menu button (its name says both), as a flag and a note on the signed-in home, and as a flag on the bots page. It is read when a page loads, and only for an account with a verified address.
- **Decided by me, for the user to see** (the approved sketch could not show them): the card always prints the hour from which the price may have changed - the page does not update, so a card loaded at minute 29 and approved at 45 never showed the warning; after an approval the announcer says "האישור התקבל, הפקודה ממתינה לשליחה לבורסה" and not "נשלחה" (the worker sends it, H1); the menu button's number is a sum; the dialog's first choice for a bot with no mode is manual (the safe one).
- **Known limits, kept on purpose:** no live update (a proposal that arrives while a page is open does not appear; the sign is read on load, as the design says); only the last decision of the past day is shown (the history is stage 6); the page does not follow an order to its end; the editor of the guide is a page of its own, so an operator who edits a guide in the middle of the start path chooses the mode again; **the start path, the bot's page and the dialog were not walked in a signed-in browser** (the pane is not signed in, and no test account was made on the user's development database) - the radio cards were walked in the development gallery, and the rest is covered by tests through the DOM.

### What `feature/exchange-mainnet` built (2026-11-25; counts toward stage 7)

Planned on Opus, approved by the user, built on Sonnet; one advisor call before the first chunk (its points are applied below); the QA agent and both reviews ran before the push. **Nothing here was run against the real exchange**: the first run is the owner's, on the server, with `live-check` (`docs/deploy.md`, 11b).

- **The network is on every bot, order and proposal** (`Connection.account.network`, `Order.network`, `Proposal.network`; `testnet` | `mainnet`, the shared `exchangeNetworkSchema`). The unique index of a sub-account is `{ exchange, network, exchangeUid }`. Every comparison of an account carries it: the worker's lock and its diagnosis, the guard of a refusal, the scan of due orders (by exchange **and** network, so an order of a market with no adapter is left alone), the check that a proposal can still be traded, the fan-out and the approval, the replacement of a key and the move of a bot. A bot never changes its network; only starting it names one. `db:indexes` writes `testnet` into rows from before (before the index is made), and a production server or worker refuses to start while a row lacks one (`docs/database.md`).
- **The registry resolves by exchange and network** (`resolve(id, network)`), and every adapter says which market it is. `BINANCE_NETWORK=testnet` registers the testnet's; `BINANCE_MAINNET=true` (production only, by the environment's own rule) registers the real market's. `REAL_MONEY_OWNER_ID` (24 hexadecimal characters; needs `BINANCE_MAINNET`) named the one account that may use it; unset, nobody may - the kill switch (since 2026-12-09 it is `REAL_MONEY_OPEN`, for every person: below).
- **The key of a real market is read by what the key may do** (`docs/binance-adapter.md`): spot trading, locked to an address, nothing else, as an allowlist; `KEY_TOO_BROAD` and `KEY_NOT_IP_RESTRICTED` are codes of their own, and the connections code refuses a real-market key whose adapter did not say `verified`.
- **The owner gate and the proof** (as built on 2026-11-25; since 2026-12-09 the gate is the open switch and two-factor, below) (`modules/connections/network/`): starting a bot on the real market, replacing its key and moving it are the owner's, with two-factor on and the password and a code in the same request, before the key goes anywhere; asking about a new account and turning the bot on are the owner's (no password: nothing is written). Everyone else gets `REAL_MONEY_NOT_ALLOWED` before anything is read. The refusal is in the security log with its reason and the network.
- **The worker sends to the real market only for the owner** (`send-pending.ts`: an order of the real market whose bot is not the owner's is skipped as `real_money_not_allowed`). The gate is asked **only before a send**: an order that was already sent is asked about whatever the gate says, because only the exchange's answer moves a submitted order (ADR-5) - a test removes the owner while an order is submitted and the order still resolves.
- **No cap on an order and no allowlist of sub-accounts** (decisions 1 and 2 above): the order's size is the one of `size-order.ts`, all of the balance, on both markets.
- **A limit per person** on what asks the exchange with a key (20 in 15 minutes across starting a bot, replacing a key, asking about an account and moving a bot) and **an account tag that is an HMAC** under a key derived from `ENCRYPTION_KEY` (both from the release conditions, `docs/roadmap.md`).
- **`live-check`** (`apps/api/src/scripts/live-check.ts`): a look at the owner's real key on the server; asks and never sends.
- **The dev tools** (`bot:auto`, `bots:clear-test`) leave a bot of the real market alone.
- **Known limits, said plainly:** approving a proposal of a bot of the real market asks no password or code, like the testnet's approval (a stolen session of the owner could approve what waits; with no cap that is the whole sub-account); the operator's page of a person does not show the network of a bot yet; the mainnet adapter and the key rules were written from Binance's documentation and fixtures of our own, not against a real key; `enableMargin` is refused as too broad, and if Binance reports it true for an ordinary trading key the walk will show it; a main-account key pasted by mistake is not detected (decision 2); with no cap, a bug in the size would trade the whole sub-account; the legal question (does trading the owner's own account alone need a licence) stays the lawyer's. **Added by `feature/web-mainnet` (2026-12-09), after the QA agent's read:** (a) a person who turns two-factor off keeps an active real bot that looks alive and sends nothing - every signal is skipped for good as `two_factor_off` (visible in the list of the bot's orders and in the words of a proposal), a SELL included, so a position can stay open; the turn-off screen does not warn of it, and whether an exit should still be allowed with two-factor off is the owner's to decide (not decided); (b) the switch is read once at boot by the API and by the worker, so closing it needs both recreated (`docs/deploy.md`, 11b) and each now logs its state at boot, so a process that kept the old value can be told apart; skips are final, so after the switch is opened again the bot's state no longer matches the signals that came while it was closed; (c) asking about a key of the real market for a move (`.../account/check`) needs the switch open and nothing more - it writes nothing and takes no code, limited to 20 in 15 minutes, and a session without two-factor can use it to have the server send a key to the exchange (the same is true of a session with it: the proof is of the move that writes); (d) two-factor can be turned off in the moments between the worker's check and its send, so one order can still go out - pausing is the stop that always works; (e) the pages for all of this are built (`feature/web-mainnet`).

### What `feature/engine-connectivity` built (2026-11-25)

Planned on Opus, approved by the user, built on Sonnet; one advisor call before the first chunk (its four points are in ADR-7). The QA agent ran once before the push and found two blockers, four majors and some minors, each a way an order that waited could be sent when it must not be, or be dropped when it must wait: a gap with no checks (the worker down), a later alert that wrote nothing for a paused bot, a sent order proved absent after an outage, alerts fanned out of order, the 24 hours at the send, and two workers. All were fixed, each with a test that fails without its fix (`outage-guards.test.ts`) and checked by removing the guard. Its second look, at the fixing commit alone, found no blocker and three majors the fixes had left or added (a held order that had been sent could never be renewed; the new close of a held order did not wait for earlier signals; a long recovery dropped what it had released), fixed the same way. The engine and the API only: the pages are `feature/web-connectivity`.

- **Where:** `modules/exchange-health/` (the health row of each market, the series and its schedule); `modules/engine/outage/` (the check and the recovery, the 24 hours, the cancel of opposite actions, the check of held orders); `modules/orders/held/` (`GET /api/held-orders`, `POST /api/held-orders/:id/resume` and `/dismiss`); the adapter's `checkAvailability` and `Retry-After` (`docs/binance-adapter.md`).
- **Approving a proposal** of a market whose series reached `down` is refused (`409 EXCHANGE_NOT_ANSWERING`), like a renewal: the order could only wait and come back.
- **A rejected key at a read** (the balance, before a send) now marks the account unusable and ends the order `rejected`, as a refused send did. Before this branch it looked like an exchange that could not be asked, and was tried until the order went stale.
- **The web app** has only the words for the new state, the new skip reasons, the new codes and the new log actions. There is no page for a held order yet. _(The pages came with `feature/web-connectivity`, below.)_
- **Known limits, said plainly:** an order that waits only because its exchange does not answer (still `pending`) is told to its owner on the site alone - the mail of `feature/engine-durable-mail` goes when it becomes `held`; renewing an order of the real market asks no password or code, like approving a proposal; an order with no time limit can be renewed days later at the price of that moment (the page must show the alert's time); the check is a public ping, so an exchange that answers it and refuses orders is found only by the orders themselves (the series carries on, and each order is held after ten failures of its own); while a market is failing, orders already sent are not asked about until its check passes; only the worker reports to a market's health (a ban the API meets while checking a key is not seen by it until the worker meets it); a held sell is cancelled by a newer buy even when its owner still holds the coin (the exception for a skipped sell belongs to the branch where proposals stop expiring); a recovery waits for any signal of a waiting order's strategy that is still being fanned out, so one stuck signal keeps its whole market `recovering` until the reaper ends it (about ten minutes: five tries of two minutes); with two workers, a `Retry-After` reported while the market is `recovering`, or late while it is `retrying`, may not be kept; a step that keeps throwing for one order keeps its market's recovery from finishing (it is logged at error level).

### What `feature/web-connectivity` built (2026-11-26)

Planned on Opus, approved by the user, built on Sonnet; one advisor call before the first chunk. Pages and one read, so no QA agent.

- **Where:** `modules/exchange-health/` (`exchange-status.routes.ts`, `use-cases/list-own-outages.ts`) and `packages/shared` (`exchange-status.ts`); in the web app `api/held-orders/`, `api/exchange-status/`, `contexts/WaitingDecisionsContext.tsx` (it replaced `WaitingProposalsContext`), `pages/bot/` (`HeldOrderCard`, `BotExchangeNote`, `readBotData`, and `useCardDecision`, which the proposal card now shares), `pages/home/panel/`, `hooks/useOutages.ts` and the words in `lib/bots/` (`heldOrderWords`, `outageWords`, `decisionWords`).
- **`GET /api/exchange-status`** answers with the exchanges of the person's own bots whose series reached `down` - the very rule by which approving and renewing are refused (`isInDownSeries`) - as `down` or `recovering`, since the first failure, with the ids of the person's bots there and their orders that wait: `not_sent` (pending) or `unknown` (submitted, no answer yet). A strict allowlisted view; every query carries the owner; open to an account with documents to accept, like the held orders.
- **The pages:** the card of a held order on the bot's page, of an automatic bot too; a note about an exchange that is not working on the bot's page and the home; on the home a note for held orders apart from the proposals' (until ADR-11 only a proposal expired; now none does); the flag "פקודה מחכה לכם" on the rows; one number on "בוטים" for both kinds. When either list cannot be read there is no number (a smaller one would be false), and the bot's page shows its error rather than hide a decision; the exchange status only explains, so its failed read says nothing.
- **Why the words are what they are:** an order is held for more than one reason (the exchange did not answer, nobody watched it, it failed ten times itself), so the card says there was trouble with the connection and not that the exchange did not answer; no interval of the check is named, because an exchange may ask to be left alone for longer; an automatic order only "may" run by itself; after a renewal it waits to be sent; `EXCHANGE_NOT_ANSWERING` was reworded because the refusal also holds while the connection comes back, which has words of its own.
- **Seen in a browser:** the real app with made-up data on a temporary page that was then deleted (1280 and 375 px, light and dark, the keyboard). It found two things, both fixed: an automatic bot's line "every signal becomes an order without approval" read as a contradiction under a card asking for a decision, and while the connection came back a closed button still said there was trouble. Left as it is: a closed orange button looks pressed more than closed (the DNA's rule), and on a phone the exchange note pushes the card below the first screen.
- **Reviews:** `/code-review` found two, both fixed with a test: a refused decision whose card went took its reason with it and left the focus on the page body (also true of a proposal until now), and a failed reread said a decision was saved when none had been. `/security-review` found nothing.
- **Known limits, said plainly:** the pages read when they load, so what arrives while one is open does not appear (rule 27 of `docs/design/data-pages.md`), and a closed button opens only after the page is read again (its words say so); the owner is mailed when an order becomes `held` (`feature/engine-durable-mail`), not while it only waits for the exchange; renewing an order of the real market asks no password or code, like approving a proposal; not seen with a signed-in account against the real API, nor with a screen reader or a phone.

## ADR-7: an exchange that does not answer (`feature/engine-connectivity`)

**Status:** Accepted (the plan of `feature/engine-connectivity`, approved by the user on 2026-11-25, with the advisor's four points and the user's answers to its two questions). **Deciders:** the user. The ADR of the deploy is ADR-6 (`docs/deploy.md`).

### Context

The user's rules of 2026-11-25: for an automatic bot's order or one its owner approved, ten tries in about eight minutes; then the owner is told the action did not happen; then one check for the exchange (not for each user), every minute for an hour and then every five. When it answers within 24 hours of the alert an automatic order runs by itself and a manual one waits for its owner; after 24 hours nothing runs by itself. An alert of the other side cancels what waits. A sent order whose answer was lost is asked about first. Before this branch each order was retried on its own and skipped as stale after ten minutes.

Two forces shape the design. Binance counts its limits by the **address of the server**, not by key (`429`, then a ban, `418`, of two minutes to three days): ten tries for each of many bots would get every bot banned. And ADR-5 stands: only the exchange's answer moves an order that was sent, and an order is sent again only after a proof that none exists.

### Decision

- **One health row for each exchange and network** (`ExchangeHealth`, unique): `up`, `retrying`, `down`, `recovering`. A market with no row answers. Every change is a compare-and-set on the state and the count of tries.
- **What starts a series** is a failure that is the market's and not one key's: a read that says `unreachable` (a connection that did not complete, a `5xx`, `429`, `418`, `403`, `451`, a clock that stays wrong, Binance's busy codes `-1001 -1003 -1006 -1007 -1008`), or an order's `transient` failure. A rejected key is not one. The first failure stops every other step of that market in the same tick.
- **The series:** waits of 5, 10, 20, 30, 60, 60, 90, 90 and 120 seconds, ten tries in about eight minutes; `down` at the tenth; then a check every minute for an hour and every five after it. A `Retry-After` is always kept, and one longer than the rest of the series makes the market `down` at once.
- **The check is one public ping with no key** (`checkAvailability`), taken by one worker at a time.
- **The orders of a market that does not answer are kept out of the worker's scan,** so they cannot go stale there, nor fill the tick and starve the other markets.
- **A new order state, `held`:** not sent, waiting for its owner. It is not unfinished (the worker never reads it, and it blocks no queue) and not final (the owner renews it or gives it up). Only a `pending` order can become `held`.
- **Recovery** (`recovering`, in batches, crash-safe because each order is marked with the recovery that dealt with it): first the cancel of opposite actions for each bot, then for each order that was not sent, in this order: it was stale before the trouble began - skipped; its bot cannot trade it any more (paused, moved, another mode, a rejected key) - skipped with that reason, before any alert is asked; a signal of its strategy is still being fanned out - the market waits for it (it stays `recovering`); the next alert wrote nothing that can settle it together with it (its bot was paused then, say) - closed by that alert, cancelled by the other side or replaced by the same one; it failed against the exchange or was sent ten times - `held`; nobody watched the market (a check overdue by ten minutes or more: the worker was down, or the market was switched off) and it is past its ten minutes - `held`; it is not the owner's own decision and its alert is 24 hours old or more - `held`, whatever the series was; **only if the series reached `down`:** the owner's own decision (approved or renewed) - `held`; otherwise released, good again for ten minutes. A short series holds no decision of the owner's. While a market stays `down`, orders whose alert passes 24 hours are held at once. **The 24 hours are asked again at the send:** a released order that is not the owner's decision is held if its turn comes after them. When the last order was dealt with, what the recovery released earlier is good again for ten minutes (it could not be sent while the recovery lasted); a silence of ten minutes or more between two passes (the worker stopped in the middle) starts the recovery again as one nobody watched, the released orders included. Only then does the market answer again.
- **The series carries on** when the exchange fails again within five minutes of answering and has taken no order since. So an exchange that answers the check and refuses orders still reaches `down`.
- **One order cannot hold a market for ever:** each failure of an order's own step that starts or carries on a series is counted on the order (`exchangeFailures`). At ten it is `held` (never failed). Apart from that, one order is sent at most ten times for one decision (`ORDER_MAX_SENDS`, counted from `attemptsAtRenewal`), however its failures were classified. A renewal starts both counts again. So it pauses its market at most ten times for each decision of its owner. A sent order whose question keeps failing stops counting at ten, and then follows the rule of an order that cannot be asked about, asked every two minutes; a wait the exchange asks for (`Retry-After`) is still kept for the whole market.
- **A sent order** stays `submitted` and is asked about first, as in ADR-5. While its market does not answer it never ends `unconfirmed`; after a series that reached `down`, its hour counts from the answer (again at every such recovery). At the recovery it records what it waited through; **if the exchange then proves it has none,** before it is ever sent again it is judged like every waiting order, on a step of its own: the alerts that came meanwhile settle it (the other side cancels both), then the release rules above.
- **An alert while an action waits** (`compactBot`): the other side cancels both (`cancelled_out`), the same side replaces the older (`replaced`). It covers held orders, orders not sent while their market does not answer, and the waiting proposal - only those of the bot's present account (one made for an account it left can never be sent, and cancels nothing), and only those before the earliest signal still being fanned out (its own action may be missing). In normal operation nothing is closed: a buy and the sell after it both run. A pair is closed older first, with the signal that closed it (`closedBy`), and an action whose signal cancelled out another - an order or a proposal - is closed before anything is sent; a pending order is checked once more under the bot's lock, so two workers cannot send one half of a pair either.
- **A waiting order that can no longer be traded** - `held`, or `pending` on a market that does not answer - is closed by the worker with the skip reason of what is wrong (`heldBlocker`: the bot paused, deleted, moved, in another mode, its key rejected, its strategy off, its owner not in good standing), like a waiting proposal. A held order the next alert wrote nothing against is closed by that alert, so it is not offered for renewal - only once no signal of the strategy is still being fanned out, because alerts decide in their order (`supersedingSignal`). The check goes round the oldest looked at, because a held order has no time limit.
- **Renewing** is one atomic claim (`held` to `pending`), written to the security log first, refused while the series is `down`, when the bot cannot trade, or when any newer alert of the strategy came - looked at again after the claim, so an alert that arrived while the decision was written puts the order back. It is the owner's own decision (`resumedAt`): after another `down` it waits for them again. A hold and a renewal both forget the outage the order waited through, so a renewal is never judged by it.

### Options considered

| Option                                                    | Why not                                                                                                                                      |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Ten tries for each order                                  | Many bots would send many times ten requests from one address in eight minutes: a ban of every bot, the opposite of waiting.                 |
| A signed read with one bot's key as the check             | It opens a key outside that bot's lock, needs a turn between bots, and still does not see an exchange that answers reads and refuses orders. |
| A new series each time it fails again                     | An exchange that answers the ping and refuses orders would start from one for ever and never reach `down`.                                   |
| A cap on sends that ends the order `failed`               | A long outage would fail an order the user's rules say must wait; the owner would have nothing to renew.                                     |
| Giving a released order a fresh ten minutes without a cap | One order the exchange keeps refusing would be sent for a day and stop the market each time.                                                 |
| `held` as a flag on a `pending` order                     | Every reader of `pending` (the lock, the scan, the one-in-flight index, the pages) would have to remember it; a state is read by one list.   |
| Closing the older action with a transaction               | The tests run a single in-memory MongoDB without a replica set; an ordered pair of guarded writes with `closedBy` is crash-safe and tested.  |

### Consequences

_Amended 2026-12-03 (`feature/engine-durable-mail`):_ "the owner is told" is the site's note while an order only waits (`pending` on a market that does not answer), and a mail through the outbox when the order becomes `held` - it is the hold that changes what will happen to the bot. No mail goes at `down` for an order that is still trying.

- **Easier:** an outage costs the exchange one request for each check, however many people it touches; what waited and why is on each order and in the security log.
- **Harder:** there is one more state to word on a page, and two more numbers a person may meet (ten tries, 24 hours); a market's pause also delays the question about sent orders until its check passes.
- **Revisit:** the numbers with real traffic; whether the check should also look at the exchange's own system status on mainnet (`/sapi/v1/system/status`, not on the testnet); the mail of an action that waits (the outbox).

## ADR-8: the outbox of the engine's mails (`feature/engine-durable-mail`)

**Status:** Accepted (the plan of `feature/engine-durable-mail`, approved by the user on 2026-12-03, with the advisor's points and the user's three answers). **Deciders:** the user.

### Context

Until this branch the engine's mails were fire and forget: a mail started in the process that wrote the change, and lost when the provider did not answer or the process stopped in the middle. That was
a known loss while the notice on the site was the reliable channel (the mail of a bot stopped for its key, of a strategy switched off or back on, and of a refused alert to the operator). Two more mails are due and cannot be lost
either: a buy that failed for lack of dollars, and an order that waits for its owner.

### Decision

- **One collection, `MailOutbox`.** A row is one mail to one person: its kind (a closed list, `outbox-kinds.ts`), the person's id, the facts of the event (ids, a closed reason, a time - each kind has its own strict shape),
  the moment the event happened (`occurredAt`), a key, and the delivery's own state (`queued`, `sent`, `given_up`, the tries, the next try, a lease, the name of the last failure).
- **No address and no words of a person in a row.** What the letter says is built at the moment of sending from the account and the order as they are THEN (the address, the name, the label of the sub-account, the
  strategy's name), but the time it prints is the event's own `occurredAt`, so a mail that went three hours late still says when it happened. A person whose account is gone, closing or suspended (and an operator who is
  no longer an active, verified admin) gets nothing, and the row is deleted at once, not kept for seven days.
- **The key names the event, not only its subject,** under a unique index: a bot paused for its key twice, an order held, renewed and held again, a strategy switched off, on and off within the week each make two mails. The same event
  twice makes one row.
- **Enqueueing is a plain database write** that never fails the step that called it (it is logged by the name of the error only). Who is mailed is decided then (the owners of a strategy's bots as they are; the active
  verified admins, after the hourly claim of a refused alert, which stays where it is); whether and where is decided when it is sent. An order's mail is written only when the write that moved the order succeeded, and the mail of a
  failed buy only for a buy.
- **The one kind that is not about money (stage 7, `feature/mail-production`):** `contact_waiting` tells an admin that something waits in the inbox. Its subject is the admin
  (never a message), its key is the admin and the clock hour (one mail per admin per hour, the unique index doing the limiting, so a message in the same hour is a row that
  already exists and not an error), it carries no text of a person, and its letter is dropped at send time when nothing waits any more. Row 27 of `docs/design/emails.md`;
  `docs/admin.md`, "The inbox".
- **The worker is the one that sends,** in a loop of its own beside the signals and the monitor. It takes a mail with one atomic `findOneAndUpdate` and a lease longer than the timeout of the provider, at most 20 in a tick, in the
  order of their next try. A failed try is tried again after 1, 2, 4 ... up to 60 minutes, and a mail is given up 24 hours after the event, with the name of the failure on the row and in the log (never the address).
  The delivery is **at least once**: a worker that stops after the provider took a mail sends it again when the lease ends. A mail twice is better than none.
- **Only the engine's mails go through it.** A mail that carries a single-use link (verification, reset, an address change, a deletion, a copy of the data) stays a direct send: the outbox would hold a content the database must
  never keep, and a person waiting for a link wants the answer at once.
- **Seven days after it was sent or given up a row is erased** by a TTL on `doneAt` (set on those two states only, so a waiting row can never expire). The collection is in the personal-data map and goes with the account.

### Options considered

| Option                                           | Why not                                                                                                                                             |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Retries inside the process that wrote the change | A process that stops loses every mail it was holding, and a slow provider holds the step that called it (an order refusal runs under the bot lock). |
| A queue library or a message service             | One more thing to run and secure, for a few mails a day; ADR-3 already decided that the queue is MongoDB.                                           |
| The rendered letter in the row                   | The address and the body would sit in the database for days: personal data that exists nowhere else, and a text that may be stale when it goes.     |
| The address in the row                           | An address changed or a deletion during the wait would still be mailed; the outbox would be a second copy of an address to find and erase.          |
| A row kept for ever                              | Nobody reads the history, and L8 asks for only what is needed.                                                                                      |

### Consequences

- **Easier:** a provider that is down for an hour loses nothing; every mail has a record of whether it left (a row, a try count, a failure name); the step that stops a bot or holds an order never waits for a mail.
- **Harder:** a mail may arrive twice, and up to a minute after the event; one more collection to classify, index and erase; the tests drain the outbox with a helper where they used to read what was sent.
- **Not built, said plainly:** an order that waits only because its exchange does not answer (still `pending`) gets no mail - the notice at `down` is the site, and the mail goes when the order becomes `held`. The bounces and complaints of a real provider are stage 7.
- **Revisit:** the seven days and the 24 hours with real traffic; a digest instead of one mail for each order when many are held at once.

### What `feature/engine-durable-mail` built (2026-12-03)

- **The outbox** (`apps/api/src/modules/mail-outbox/`): `outbox.model.ts` (`MailOutbox`, four indexes, the TTL on `doneAt`), `outbox-kinds.ts` (the closed list of six kinds, the request shape of each, the key
  of an event), `enqueue-mail.ts` (a plain write that never rejects; `enqueueMails` for the owners of a strategy), `claim-due-mail.ts` (one atomic claim with a 60-second lease), `send-due-mails.ts` (the tick: at most 20
  mails, the retry schedule of `retry-schedule.ts`, the give-up after 24 hours, a row of a person who is gone deleted at once), `build-outbox-letter.ts` (the letter of each kind from the account and the order as they are
  now, with the time of the event) and `order-letters.ts` (the two new letters). The worker runs it as a third loop (`MAIL_TICK_MS`, five seconds) beside the signals and the monitor, through the same letter mailer.
- **The three senders now only queue:** `createKeyRejectedNotice` (the seam is `(connectionId, at)` and `pauseForRejectedKey` awaits it - it is a database write), `createBotNotifier` (one row for each user of the strategy,
  one moment for the whole change) and `createRefusalNotifier` (the hourly claim stays in the API, one row for each active, verified admin). Their `mailer` option is gone.
- **The two new mails:** `failOrder` queues the mail of a buy that failed for lack of dollars (a buy only, once for each order: its key is the order), and `holdOrder` queues the mail of an order that waits for its owner,
  only when the write that held it succeeded. Rows 22 and 23 of `docs/design/emails.md`; **their words wait for the user's yes.**
- **Personal data:** `MailOutbox` is in the map as `security-state`, owned by `userId`, erased with the account (the deletion test seeds a row for the account and for a stranger). The privacy policy is unchanged (the lawyer's list has it).
- **Tests:** the outbox's own (claim, retries, give-up, the time of the event printed and not the time of sending - mutation-checked, a worker that stops, a gone or suspended person, a hostile name), the three notifiers,
  the two new mails in `run-orders` and `outage-flow`, the catalog of twenty-three letters, and the routes that used to read what was sent (they drain the outbox with `test/outbox.ts`).
- **For the owner of the site:** run `pnpm db:indexes` before the production worker restarts (new indexes, the TTL among them), and restart the worker and `pnpm dev`; the worker gets its mail settings from the same `api.env` as the API.
- **Known limits, said plainly:** a mail may arrive twice (at least once) and up to a minute late; an order that only waits for its exchange is told on the site and not by mail; the order's letter says what the order is
  when the mail is sent, so an order that was closed meanwhile has no mail (the row is deleted); the bounces and complaints of a real provider are stage 7; the words of rows 21, 22 and 23 wait for the user.

## ADR-9: an order the exchange cannot find is not sent again while a trade may be it (`feature/engine-unknown-outcome`)

**Status:** Accepted (the plan of `feature/engine-unknown-outcome`, approved by the user on 2026-12-04, with the advisor's points). **Deciders:** the user. Part (b) of the user's decision of 2026-12-02; part (a), the hour of an order that was never confirmed, is ADR-5.

### Context

ADR-4 and ADR-5 make one question the only guard against a double order: "do you have the order with our id?". The exchange answers "no such order" and, after `NOT_FOUND_PROOF_MS`, the order goes back to `pending` and is sent again. That answer is weaker than it sounds (ADR-4): the
exchange's id rule covers only open orders, and Binance itself says a timeout does not always mean the request failed in the matching engine, so "none" can mean "not visible yet". The pause after the proof time is a guess about the exchange's timing, and a wrong guess buys (or sells) a second time with the
owner's real money. The question has to be backed by a second one that does not depend on our id: what did the sub-account itself trade after we sent?

### Decision

- **One more read before an order goes back to `pending`.** After the exchange has answered "none" for our id, and the proof time has passed, the worker reads the sub-account's trades of the order's symbol (`ExchangeTrader.getTradesSince`, Binance `GET /api/v3/myTrades`) from the time of the
  last send. The order goes back to `pending` only when that read is whole and holds no trade that may be it. Anything else is not sent:
  - **A match** - a trade of the same side after the send that the bot has not recorded as the end of one of its own orders - ends the order `unconfirmed`, with the error `possible_trade`.
  - **The read failed** (`unreachable`, a refused key, any other failure): nothing is known, the order stays `submitted` and is asked about again by the same rules as a failed read of the order itself (`read-failure.ts`: the series of the market while it does not answer, `couldNotAsk` otherwise, the hour of ADR-5).
  - **The list is a full page** (1000 trades): the trades that are not in it cannot be ruled out, so it counts as a match.
- **What counts as "may be it".** The same symbol (asked of the exchange), the SAME SIDE, any quantity (a partial fill, or any size, is still a trade this order could have made), at or after the time of the last send less a minute. A trade whose exchange order number the bot already recorded for an order of the same
  exchange, network, sub-account AND symbol (`exchangeOrderId`), last written no earlier than five minutes before the window starts, is accounted for and is left out; a trade the bot cannot place is a match. The symbol and the time are there because an exchange numbers its orders for each symbol and
  a testnet that was reset starts its numbers again: a number alone could account for a trade that is not that order's, and that is the one direction of a wrong "none" (the QA agent's finding; each of the two is pinned by a test and by a mutation). A failure to read the bot's own records is never caught: it rises, the step ends, and the order stays `submitted` - it is never turned into "none" (it is asked again at the next step, with no backoff: a database that fails here fails the whole worker).
- **Every doubt is "match".** Wrongly saying "match" costs an order that is not sent and an owner who is told to look. Wrongly saying "none" sends a second order. So the owner's own manual trade in the account, or an earlier unconfirmed order's trade inside the window, can stop an order that was never sent: that is accepted, and said in the mail.
- **The end is `unconfirmed`, not `held`** (the user's decision of 2026-12-04). `held` would offer the order back to its owner, but an opposite alert cancels a held order together with the sell that is the way out of the position, ADR-7's rule that only a `pending` order becomes `held` stays as it is, and the web
  already words `unconfirmed` ("it was sent and we never learned the result"). The record never says "no trade".
- **The window is read on the exchange's own clock.** The adapter asks the public time endpoint, moves the send's time by the difference to our clock, starts a minute before it (a trade is stamped when the exchange matches it, which can be before our reply), and covers at most the day after it (the largest window `myTrades` takes is 24 hours): an order sent more than a day ago is
  read for its first day only, and a start that is not a safe time, or after its end, is refused as a failure to read, never as "none". Ids are read digit for digit (a 19-digit order number is exact).
- **The owner is told** (mail `order_unconfirmed`, row 24 of `docs/design/emails.md`, through the outbox of ADR-8): once for each order, for the match AND for the two other ways an order ends `unconfirmed` (the hour of not being able to ask, an order still open after an hour), because the owner has the same thing to do in each:
  look at the sub-account on the exchange. The key of the row is the order, so the same order never sends two.
- **One index for it:** `{ accountExchangeUid, exchangeOrderId }` on the orders (the lookup of the trades the bot already recorded). It is rare and must not scan the collection; production refuses to start until `pnpm db:indexes` has run.

### Options considered

| Option                                               | Why not                                                                                                                                                            |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Match on the quantity as well                        | A partial fill, a fill cut by the exchange's step, or a commission in the base asset all change the quantity: a wrong "no match" is a double order.                |
| Read the matched trade's order by its number         | Would let a match be told from a stranger's trade, but one more call that can fail on the money path; left for a later branch if the matches turn out to be noise. |
| Return the order to `held` on a match                | An opposite alert cancels a held order with the sell that closes the position; ADR-7 lets only a `pending` order become `held`.                                    |
| Resend after a longer wait instead of reading trades | A longer wait only changes the guess about the exchange's timing; it is still a guess, and a wrong one is a double order.                                          |
| Read the trades by the order's own `orderId`         | We do not have it: the answer that gave it to us is the one that was lost.                                                                                         |
| Count the owner's manual trade as not a match        | The exchange does not say who placed an order; guessing is how a second order is sent.                                                                             |

### Consequences

- **Easier:** the one remaining way to a double order after a lost reply is closed; the owner has a mail and a clear state to act on; the order stops being retried against an exchange that may already have it.
- **Harder:** a false match (a manual trade of the owner's, or an unconfirmed trade of an earlier order inside the same window) stops an order that was never sent, and the owner has to look; every `unconfirmed` order now sends a mail; one more signed call (and the public time call) on the rare path.
- **Not built, said plainly:** no read of the matched trade's order; no way to tell the owner's own trade from ours; the window is a day, so an order that was last sent more than a day before the read is judged on its first day only (the hour of ADR-5 and the 15-second reads make that a path
  of a stopped worker, not a normal one).
- **Revisit:** the number of matches with real traffic, and whether to read the matched trade's order (`orderId`) to tell ours from a stranger's.

### What `feature/engine-unknown-outcome` built (2026-12-04; counts toward stage 7)

- **The adapter reads trades** (`exchanges/binance/binance-trades.ts`, `ExchangeTrader.getTradesSince`, the types `AccountTrade` and `AccountTrades` in `exchange-order.types.ts`): the exchange's clock, the window, the page limit, the strict shape of the answer, the failures as `ExchangeAdapterError` ("could not ask", never "none"), no secret on any error. The fake exchange records
  a trade for every fill and can fail or return a full page on demand.
- **The engine decides** (`modules/engine/execution/`): `trades-after-send.ts` (`lookForTradeOfOrder`: `none` / `match` / `unreadable`), `read-failure.ts` (the handling of a failed read, shared by the read of the order and the read of the trades), and `resolve-submitted.ts` (the tail of the step: `none` returns the order to `pending`, `match` ends it `unconfirmed` with `possible_trade`).
- **The mail** (`modules/mail-outbox/`): the kind `order_unconfirmed` with its three reasons, its key (the order), its letter (`orderUnconfirmedEmail`) and the guard at send time (the order must still be `unconfirmed`, or the row is deleted; rows are made only for the three reasons).
- **The tests:** the adapter's own (27: the signed request, the window on the exchange's clock, a 19-digit id, a full page, every failure, no secret on an error), the flow (`unknown-outcome.test.ts`: a lost reply with a fill is never resent, hidden and never placed orders still resend, a sell, mainnet, two workers, another side or symbol or an earlier trade does not match, a recorded order is left
  out, the reads that fail, the queue is not blocked afterwards), and the mail (the letter, the enqueue, the outbox send). Every rule was checked by a mutation: removing it makes a test fail.
- **For the owner of the site:** run `pnpm db:indexes` before the production worker restarts (the new index), and restart the worker.
- **Known limits, said plainly:** the matches above (a false match stops an order); the words "a trade of the same kind" are untrue for a full page of other-side trades (a thousand trades in a day on one pair and one sub-account: not a case that exists); the mail is queued by a write after the ending's, like the mails of ADR-8, so a crash between the two leaves an `unconfirmed` order that is on the site and has no mail (a sweep for it is not built); an order sent more than a day before the read; a sent order that can no longer be asked about (its bot moved, is gone, or its account is unusable) still ends `unconfirmed` with its own reason and sends no mail; the two reason lines that only the hour-timeout mails use (`could_not_ask`, `still_open`) are shown to the user before `/ship`; the words of rows 21 to 23 still wait for the user's yes.

## ADR-10: an order the exchange refused because of the key waits for its owner (`feature/engine-key-held-order`)

**Status:** Accepted (the plan of `feature/engine-key-held-order`, approved by the user on 2026-12-04 with both recommendations - two mails, and the web part in the same branch - and the advisor's four points). **Deciders:** the user. Part (a) of the user's decision of 2026-12-02; part (b) is ADR-9.

### Context

When the exchange refused a bot's key - on the read before an order was sent, or as the answer to the order itself - the bot was stopped (`pauseForRejectedKey`: paused for `key_rejected`, its account unusable, audited, its owner mailed) and the order ended `rejected`. The owner who then replaced the key and turned the bot on found nothing to send: the alert that the key had made impossible was gone, and a sell was the way out of a position. The user decided on 2026-12-02 that such an order waits for its owner like the orders of ADR-7, even for an automatic bot: send it or give it up.

Two things stand in the way. ADR-7 lets only a `pending` order become `held`, and an order that was sent may exist on the exchange. And a held order is closed at once for a bot that is paused (`heldBlocker`), which is exactly what the refusal made the bot.

### Decision

- **Which orders.** An order `rejectKey` handles: the key refused on the read before the send (`from: pending`), or the refusal that is the answer to the order (`from: submitted`, only when the exchange said so in a way that proves no order exists, `outcomeUnknown` false - the rule of `handleRefusal`). **A key refused on the read of an order that was already sent** (the question to the exchange by our id, or the read of the trades) is not a refusal of an order: it never held anything and still does not (`read-failure.ts`).
- **Only when this refusal stopped the bot.** The order is held only when `pauseForRejectedKey` answered `paused`. When it answered `marked` (the owner had already paused the bot) or `unchanged` (the key was replaced, the bot moved on), nothing was stopped here, and the order ends `rejected` as it always did: a held order's mail and card say that the bot stopped, and must not say it when it did not (H1).
- **One more way into `held`, written in one place.** ADR-7's rule widens by exactly one case: a SENT order whose refusal proves no order exists. `holdRefusedOrder` (`order-writes.ts`) holds from `pending` or from `submitted`, guarded by the exact state the worker read (status, count of sends, the time of the send), and is the only writer of the reason `key_rejected`; `holdPendingOrder` still holds only from `pending` and cannot write it (its type excludes it).
- **Why it waits is stored.** A new Order field, `heldReason` (`heldReasonSchema` of `@app/shared`: the four reasons of ADR-7 and `key_rejected`), written in the same update as the state by every hold, cleared by a renewal (and put back by the put-back of a renewal that met a newer alert). It is classified in the map of personal data (`yes`: our own closed word, about what happened to the person), and no index reads it, so a normal deploy needs no `db:indexes`. A row held before the field exists is read as the exchange not answering - what the page said for all four of those reasons.
- **It stays while the bot is paused for that key.** `reconcileWaiting` closes a waiting order when its bot cannot trade it; for this order the pause is the reason it waits, so it cannot also be the reason it is closed. The check uses its own predicate, `closingReason` (`orders/held/held-blocker.ts`), which waives exactly two things - the bot is not on, its account is not usable - and only when the ORDER is held for the key AND the bot is `paused` with `pauseReason: key_rejected`. It never keys on the account being unusable: a replaced key makes the account usable while the bot is still paused, and the order must stay then too. The account, the mode, the strategy and the owner are judged as they are, and a newer alert closes it as it closes every held order. The check reads `pauseReason` itself (a mutation of the select fails five tests).
- **Renewing is unchanged.** `heldBlocker` and `blockerOf` (the claim of `resume.ts`) still refuse a bot that is paused: the order can be sent once the key is replaced and the owner turns the bot on, and not before. Giving it up is open at once.
- **Two mails** (the user's decision): the existing "the bot was stopped for its key" (row 21, once for each stop), and `order_held` with a fifth reason `key_rejected` (row 23), whose words say that sending needs a new key and the bot turned on, and that giving up is open now. The held mail is dropped if the order no longer waits when it is sent, like every `order_held` mail.
- **The web:** the last-decision line and the panel's note say only that the order was not done and waits (they cannot tell why, and must not blame a fault in the connection); the card for this reason says the bot was stopped for the key and the order never sent (never "a fault in the connection"), what would close it, and - while the key is not replaced - what to do first on the closed button; giving up is never closed. After the key is replaced the general "the bot is not on" words apply.

### Options considered

| Option                                                          | Why not                                                                                                                                                     |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Keep ending it `rejected`                                       | The owner loses the alert that the key made impossible, and a sell may be the way out of a position: the opposite of the user's decision.                   |
| Hold whatever `pauseForRejectedKey` answered                    | The mail and the card would say that the bot stopped when it did not (an owner who had paused it, a key already replaced).                                  |
| Add the exception to `heldBlocker`                              | The renewal asks the same predicate: it would renew an order into a queue the paused bot can never send, and the check would then close it as stale.        |
| Key the exception on the account being unusable                 | A replaced key makes the account usable while the bot stays paused (only the owner turns it on): the order would be closed in the moment the key was fixed. |
| Hold only from `pending`, and end a refused sent order `failed` | Most refusals are the answer to a sent order: the common case would stay lost.                                                                              |
| A flag on a `pending` order                                     | The reasons for ADR-7 against a flag stand: a state is read by one list.                                                                                    |
| One mail                                                        | The stop and the order are two things to know; the user chose two.                                                                                          |

### Consequences

- **Easier:** an order a bad key made impossible is not lost; the owner sees what it was and why, and decides after the key is fixed.
- **Harder:** one more reason to word everywhere an order that waits is worded; `reconcileWaiting` has an exception that must stay narrow (the tests pin each of its edges).
- **Known limits, said plainly:** (1) a held order is closed by the next alert of its strategy, as every held order is (ADR-7), so a key-held SELL is cancelled together with the next BUY while the owner still holds the coin - the mail says a new alert may close it; (2) it has no time limit, so it can stay while the bot stays paused for its key, until an alert closes it or the account is deleted; (3) an order of a bot whose key was refused while the owner had paused it, or after the key was replaced, still ends `rejected`; (4) the first order is held, but the orders that come after it for the same paused bot are not made at all (a paused bot gets no order); (5) the privacy policy's line about an order that waits names the exchange not answering as the cause - see the roadmap for the decision it waits for; (6) an order held from `submitted` keeps its count of sends and its deterministic id, and a renewal sends it with the usual guards (the intent first), without asking the exchange for the id first: the refusal that held it proves no order exists, and the earlier lost-reply case is ADR-9's; (7) the line about the last decision of an approved proposal and the note of the control panel are neutral ("not done, waits for your decision"): they do not say why, the card does.
- **Revisit:** whether a key-held order should survive the next alert of the same side; whether the owner should be told again after some days.

### What `feature/engine-key-held-order` built (2026-12-04; counts toward stage 7)

- **Shared:** `HELD_ORDER_REASONS`, `heldReasonSchema` and `reason` in `heldOrderViewSchema` (`domain/held-order.ts`).
- **The API:** the Order field and its classification; `holdPendingOrder` taking a reason and `holdRefusedOrder` (`execution/order-writes.ts`); `announceHold` in `outage/hold-order.ts` (log, security log, mail - shared by both ways into `held`) and `holdForKey` (`execution/hold-for-key.ts`); `rejectKey` holds on `paused` and ends `rejected` otherwise; `closingReason` and `reconcileWaiting`'s select; `resume.ts` clears the reason and the put-back restores it; the view maps a missing reason to `exchange_failures`; the mail kind's reasons are the shared list, with the words of the key.
- **The web:** the card's words, the closed note and `BotPage`'s choice of it (`HELD_WHY_KEY`, `HELD_NO_LIMIT_KEY`, `CANNOT_SEND_KEY_NOW`).
- **The tests:** the writes (every reason, from `pending` and from `submitted`, a stale state writes nothing, the fields a hold clears); the worker (a refused key held from a sent order and from a read, twice mailed, never resent, the stale-bot and replaced-key cases still `rejected`, a read refused for the key never held); the check (kept for the key while paused, usable account or not, active again; closed for every other reason, an outage-held order, an old row, a newer alert); the renewal (refused while paused, the reason cleared, restored by the put-back); the view; the mail and its send; the card and the page.
- **Not walked on the testnet:** the whole path with a real refused key (the dev stack has no worker running; the tests use the fake exchange).

## ADR-11: a proposal never expires by time (`feature/engine-proposal-no-expiry`)

**Status:** Accepted (the user's decision of 2026-11-25, said in a side session; the plan of `feature/engine-proposal-no-expiry`, approved by the user on 2026-12-04 with both recommendations - the exception for a bot that may hold the coin, and the privacy policy left as it is - and the advisor's six points). **Deciders:** the user. It replaces decision 2 of 2026-11-22 and decision 4 of 2026-11-23 (the cap of 24 hours).

### Context

A manual bot's proposal waited at most 24 hours from the alert, and then became `expired`: the owner who was away for a day found nothing to approve, and a sell - the way out of a position - was gone with it. The user decided that a proposal waits until it is decided or until the strategy's opposite alert comes, and then both are deleted ("you did not buy, so there is nothing to sell"). A same-side alert still replaces it; a skip, a pause, a strategy switched off, a change of the mode or of the account and a rejected key still close it. One edge was told to the user and accepted with a recommendation: a person who SKIPPED a sell and still holds the coin, then an unapproved buy waits, then a sell comes - "both deleted" would hide a sell that does have something to sell.

### Decision

- **No cap.** `PROPOSAL_EXPIRES_AFTER_MS`, the stored `Proposal.expiresAt` and its index `{ state, expiresAt }`, the worker's step that expired proposals (`expire-proposals.ts`), the cap in the approval's claim (`$expr` on `$$NOW`), `PROPOSAL_EXPIRED`, the view's `expiresAt` and the card's line "the proposal expires" are gone. The warning from 30 minutes stays, and an approval at any time is the same market order at the moment of the approval. The state `expired` stays in the list, only for the rows made before.
- **What still closes a waiting proposal:** the owner's skip; a signal (same side: replaced; other side: both `cancelled_out`; the exception below); the bot paused, its strategy switched off, its key rejected, its mode changed, its account moved, its owner leaving; the bot deleted.
- **The exception, `botMayHoldCoin` (`engine/proposals/may-hold-coin.ts`).** A SELL that arrives while an unapproved BUY waits, for a bot that MAY still hold the coin: the buy is closed as `replaced` by the sell and the sell WAITS. "May hold" is read from the bot's OWN orders - never from the exchange - on its present account (exchange, network and account id), for the symbol, from signals no later than this one: the newest order that traded or MAY have (`filled`, `partially_filled`, `unconfirmed`, `submitted`, and `pending`, which is still on its way) is a buy, or a sell that did not finish selling. Orders that never traded (`held`, `rejected`, `failed`, `skipped`) say nothing: a `held` order never traded (ADR-7 lets only a `pending` order become held, and ADR-10's refusal proves no order exists). A filled sell, or no order at all, means nothing is held, and both proposals are deleted as before. In doubt the sell is shown: a sell for a bot that holds nothing trades nothing, and a sell that is hidden leaves the position open. The check runs only on this path (a waiting buy, a sell arriving); the other direction and the same-side replacement read no order.
- **The buy is `replaced`, never `cancelled_out`.** The recovery of a run cut off between the two writes looks for a `cancelled_out` proposal whose `closedBy` is the arriving signal and then ends the new proposal the same way. A buy closed as `cancelled_out` would make a repeated run end the sell as `cancelled_out` too; closed as `replaced` it leaves the sell to wait, and a test cuts the run between the two writes to pin it. `replaced` therefore no longer means "of the same side": the words of the last decision say "a new signal replaced it".
- **Old rows.** A waiting proposal made before the change keeps a past `expiresAt` that nothing reads, so it waits like any other; no backfill. The field is no longer in the map of personal data (a schema that does not hold it, a row that still does is outside what the map classifies); the person's copy does not carry it. `pnpm db:indexes` (`syncIndexes`) drops the old index `state_1_expiresAt_1`.
- **The words.** The card prints its two moments (the alert, the hour the price may have changed from) and a line - no deadline: it waits for the person's decision, and it closes without being sent if they skip it, if a new signal comes, or if the bot is paused or changes. The mode dialog, the panel's note and the last-decision line say the same; the refusal code `PROPOSAL_EXPIRED` and its words are gone, and the `expired` words stay for old rows.

### Options considered

| Option                                                      | Why not                                                                                                                                                  |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Keep the cap, longer                                        | The user's decision is no time limit; any number would be the same loss on the day it is passed.                                                         |
| Keep `expiresAt` set far ahead (a year)                     | A cap in disguise, with a worker step, an index and an error code to keep; and a number nobody chose.                                                    |
| Never delete the pair: show both when a sell comes          | The user's rule is that a buy that was never done leaves nothing to sell; the exception is for a bot that may hold the coin only.                        |
| Ask the exchange whether the bot holds the coin             | The settle runs in the fan-out, which never calls the exchange; a read there would make one outage hold up every manual bot's alert.                     |
| Count a `pending` or `held` buy as holding                  | They never traded; the sell would be shown for a bot that has nothing, and the buy is a reason that is not true (ADR-7, ADR-10).                         |
| Close the buy as `cancelled_out` and write the sell waiting | A run repeated after a crash would end the sell `cancelled_out` (the recovery reads `cancelled_out` rows); a different state keeps it simple.            |
| Move the privacy policy's version                           | "It expired" stays true of the old rows, and the policy promises no time limit; a new version asks everyone again for nothing the person must know (L1). |

### Consequences

- **Easier:** an owner who is away does not lose the proposal, least of all a sell; one worker step, one index and one error code fewer.
- **Harder:** a proposal can be approved days after its alert, at the market price of that moment - the warning from 30 minutes says the price may have changed, and it is the owner's decision; the words everywhere a deadline was mentioned had to change (a test pins each).
- **Known limits, said plainly:** (1) the check reads only the bot's own orders, so two cases still delete both: a sell that was filled but left a remainder (it was cut to the exchange's maximum for one order, the next sell sells the rest) and coin the person put in the sub-account themselves; (2) the cleanup of ADR-7 (`compactBot`) still compares a waiting action with the bot's other waiting actions while an order is held or an exchange does not answer: a held BUY order, which never traded, or a `pending` buy while the market does not answer, and the waiting sell would cancel each other though the bot may hold coin from an earlier buy (or is about to) - a rule of ADR-7 left as it is; an approved buy whose order is not written yet (the moment between the claim and the order, or a crash until the next tick) is not seen by `botMayHoldCoin` either; (3) an old waiting proposal past its former cap now waits without limit, and one that nobody ever decides stays until a signal, a skip, a pause or the account closes it; (4) a proposal is not listed by time anywhere, so there is nothing to show an owner how old it is but the moment of the alert, which the card still prints; (5) the privacy policy says a proposal's end can be that it "expired" - true for the old rows, and the policy's version does not move (L1, decided with the plan).
- **Revisit:** whether a proposal should be shown as old after some days; whether the exception should also read the exchange when it can.

### What `feature/engine-proposal-no-expiry` built (2026-12-04; counts toward stage 7)

- **Shared:** `PROPOSAL_EXPIRES_AFTER_MS` and the view's `expiresAt` removed (a test fails for any export that names an expiry and for the field in the view); the comments of `expired` and `replaced`.
- **The API:** `may-hold-coin.ts` and its use in `settleProposal`; the worker's step, `expire-proposals.ts` and its test deleted; the model's field and index; the approval's claim (a claim that returns nothing is a lost race or a missing row: `PROPOSAL_NOT_WAITING` or `404`); `proposalExpired` removed; the map and the fixtures; `reconcileProposals` now goes through ALL the waiting proposals, a page of 500 at a time in the order of their bot (the partial unique index serves it), because with no expiry a proposal could otherwise stay beyond the first 500 for good and never be checked after its bot was paused.
- **The web:** the card's line, the words of the mode dialog, the panel's note, the last-decision line for `replaced`, the code `PROPOSAL_EXPIRED` out of the messages and the card's list of stale codes.
- **The tests:** `botMayHoldCoin` (each status, each side, the order of the signals, another symbol, account, network, bot, a later signal); `settleProposal` (the exception, each reason it does not apply, a run really cut between the two writes - the write of the sell throws once, and the run is repeated - and a repeated run); `reconcileProposals` (more than one page); an approval of a proposal more than a day old trades once; an old row with a past `expiresAt` is approved; the card, the dialog and the panel. Mutation checked: closing the buy as `cancelled_out` fails two tests.
- **Not walked** in a signed-in browser or on the testnet (the tests go through the DOM and the fake exchange).

## ADR-12: a bot's numbers (`feature/engine-bot-numbers`, stage 6)

**Status:** Accepted (the user's decisions of 2026-11-25, "A bot's own numbers" in `docs/roadmap.md`; the plan of `feature/engine-bot-numbers`, approved by the user on 2026-12-04 with three recommendations and the advisor's nine points; two wordings the plan changed, confirmed on 2026-12-05). **Deciders:** the user.

### Context

The user wants numbers for every bot, for the person who owns it and for the operator, and they must be true: computed only from orders that were sent AND confirmed by the exchange, never from the alert's price, after commissions, and only what the bot itself bought counts as a result. An order stored only its `symbol`; the coins it traded, the commissions other than the first, and the order of replay were not recorded in a form a ledger can rely on. The strategy's own percent waits for the lawyer (the decision of 2026-11-02), and the site never says that an automatic bot earns more than a manual one (H1).

### Decision

- **Only the confirmed count.** `filled` and `partially_filled`, at the exchange's own quantity and quote amount, after its commissions. `rejected`, `failed`, `skipped`, `held`, `pending` and `submitted` count for nothing. **`unconfirmed` is a category of its own** in the breakdown of trades and is never "did not trade" (ADR-9: it was sent and may have traded); it is in no result either.
- **The coins are stored on the order, at the send.** `baseAsset` and `quoteAsset` are written by `writeIntent`, in the same update as the intent, from the exchange's own `SymbolRules` - never cut out of the symbol's text, never assumed to be USDT. Every amount of the answer names its coin, and amounts of different quote coins or of different networks are never added (the home's totals are one block per network, one result per coin). **Every commission** of the fill is stored (`commissions`, one entry per asset; `commission` keeps the first as before).
- **The ledger (`modules/bot-numbers/ledger.ts`) is pure.** A position is the coin the bot bought and has not sold, kept as two running totals (quantity, cost) per (network, sub-account, symbol) - **never an average price**. A buy adds what the exchange delivered (the filled quantity less a commission in that coin) and what it cost (the quote paid plus a commission in the quote coin). A sell is counted for the quantity the bot recorded buying and no more: its share of what the sell brought and of what the coin cost is each ONE multiplication and ONE division at 18 digits (`proportionOf`), cut down; a whole is never divided (`botsPart == sold` takes the proceeds as they are). Both shares are cut down, so a result is off by less than 10^-18 of a coin per sell, in no fixed direction (the cost half leans to a gain, the proceeds half to a loss); the page that rounds for display decides how many digits to show.
- **Replay is in the engine's order:** `signalReceivedAt`, then `signalId` (the order `findHead` runs them in; unique per bot by the (signal, bot) index) - never `createdAt` or `completedAt` (a manual bot's order is made late and must not overtake the buy it follows). The index that serves it is `{ connectionId, network, status, signalReceivedAt, signalId }`.
- **Positions are kept per sub-account, not closed by a switch.** `switch-account` never changes the network, so a bot that comes back to an earlier sub-account resumes its position there; the open position shown is the present account's. (This replaces the plan's first wording, "a switch closes the old position".)
- **A sell in full ends the position.** The strategy's sell is 100% of its own coin, so a `filled` sell closes the position, and what it left unsold (dust below the exchange's step, or coin the person withdrew) leaves without a result. That leftover is remembered as a QUANTITY only (`leftBehind`), so the next sell is not called "beyond what the bot recorded buying" for selling its own dust. A sell the exchange closed part way takes its part and leaves the rest as the bot's.
- **Coin beyond the record is shown apart, never a result.** The quantity a sell took beyond what the bot recorded buying (and beyond its dust) is `beyondRecorded`, in its coin. The words are "beyond what the bot recorded buying" - never "you deposited" (H1): the site does not know where the coin came from. (This replaces the plan's first wording.)
- **A commission in a third coin (BNB) is not converted.** No source of rates exists and none is invented; the amount is added up apart (`commissionsLeftOut`) and the answer says how much is left out.
- **"Not yet" is `null` or an empty list, never `0`.** A bot that has not closed a sell has no result; `closedSells` says how many sells a result is made of.
- **The bot's present network only.** The numbers are of the network the bot is on now; testnet and real money are never added, the home included.
- **The trades are orders only.** The answer counts the orders of a bot. The approved design's rows for a skipped or an old proposal are not orders and are not here; `feature/web-bot-numbers` did not add them (decided 2026-12-06: the list of trades is a branch of its own, later). **Built (`feature/web-bot-trades`, 2026-12-06):** the list is orders only, and a skipped proposal stays in "ההחלטה האחרונה" on the bot's page (the user's decision, "דילוגים נשארים ב'ההחלטה האחרונה'"), below.
- **The routes.** `GET /api/bot-numbers/:id` (one of the person's own bots; another's reads like a missing one, a malformed id too) and `GET /api/bot-numbers` (every bot of the person, newest first, and the totals of each network). **They are closed to a person who has not accepted the documents in force** (`requireProductAuth`, pinned in `legal-gate.test.ts`): seeing, pausing and deleting a bot stay open - they are how someone who declines new terms stops what runs - and reading numbers is none of those. A limit of 60 reads in 15 minutes per person.
- **The operator reads the same numbers.** `GET /api/admin/bot-numbers/:id` takes a PERSON's id (the operator reads people), is for an admin with two-factor, answers exactly what `GET /api/bot-numbers` answers for that person - it reads through the same service, so the operator never sees a number the person does not - and writes `admin.bot_numbers` with `recordStrict` BEFORE it answers, with the person as the subject; a miss is a `failure` with `reason: not_found`, and an id of the wrong shape writes no `targetId`. Two layers: an inclusion `select` of named fields, then a mapper into named fields; a test seeds every kind of secret and pins every key.
- **The privacy policy moves to `2026-12-05`** (`docs/legal.md`): the numbers (what they are made of, that they are not stored, that the operator sees them and that every look is recorded), and the open sentence of L1 - an order waits also because the bot's key was refused - joins the same version. No real users exist yet, so asking twice harms nobody.
- **Old rows.** A confirmed order from before the coins were written has no `baseAsset`: it is counted in the trades and in `ordersLeftOut`, and nothing is guessed from its symbol. They are testnet play money and no production server exists yet, so there is no backfill.
- **No percent anywhere.** A bot's result is an amount in its quote coin; the strategy's percent waits for the lawyer. The bot's balance (what the sub-account holds) is `feature/engine-bot-balance` (ADR-13).

### Options considered

| Option                                              | Why not                                                                                                                                                  |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Keep an average price on the position               | Each rounding changes it, and every later sell inherits the error; running totals of quantity and cost are exact and the cut happens once, at the share. |
| Cut the base and quote coins out of the symbol      | `ADAUSDT`, `BTCUSDC`, `ETHBTC`: the suffix is a guess; the exchange's own rules name the coins.                                                          |
| Assume USDT                                         | The first symbol quoted in another coin would be added to dollars.                                                                                       |
| Convert a commission in BNB                         | Needs a source of rates the site has not got; an invented rate is a number nobody can check.                                                             |
| Close the position when the bot changes account     | The network never changes with an account, and a switch back would find the old coin forgotten.                                                          |
| Keep the leftover of a sell in full in the position | A person who withdrew coin would leave a ghost that every later sell averages with.                                                                      |
| Order the replay by `createdAt` or `completedAt`    | A manual bot's order is made after later signals; a sell could be replayed before the buy it closes.                                                     |
| Store the result on the bot                         | A second copy of money that a late settle, a repair or a fix to the rules makes wrong; the numbers are computed from the orders each time.               |
| Show the strategy's percent beside the bot's        | The lawyer has not said what may be shown (2026-11-02).                                                                                                  |

### Consequences

- **Easier:** one place (`ledger.ts`) holds every rule of the money, and it is a test of strings; the operator and the person cannot disagree; a new rule is a change to one file.
- **Harder:** every read walks the bot's confirmed orders (a cursor on one index, selected fields only). Fine for the hundreds a bot makes; if it is ever slow, the answer to measure is a stored snapshot per bot with the time it covers, not a cache of the result.
- **Known limits, said plainly:** (1) dust and coin the person withdrew look the same to the ledger - both leave a sell in full unsold - so a later sell may be given the dust's quantity as the bot's own, up to what the earlier sells left; (2) a sell cut to the exchange's maximum for one order is a filled sell, so it ends the position and the rest of the coin is forgotten, as `botMayHoldCoin` admits too (ADR-11); (3) an order from before the coins were written is left out; (4) a commission in a third coin is not in the result; (5) a position of another symbol of the same bot is its own - a bot has one strategy, so in practice one; **(6) an `unconfirmed` order is not in the ledger, and the answer does not say WHICH numbers it touches** (found by the QA agent, 2026-12-05): a sell that did execute but was never confirmed leaves a coin in the position that is no longer there, so the cost share of every later sell is too large (buy 100 for 100, an unconfirmed sell of 100, buy 50 for 100, a filled sell of 50 for 110 reads +43.33 where the truth is +10). The one signal is `trades.unconfirmed`; **the page of `feature/web-bot-numbers` must show a notice beside the results and the open positions whenever it is above zero**, in words that say the numbers may be off (never "failed", ADR-9). **Done (`feature/web-bot-numbers`, 2026-12-06):** the bot's page shows it beside the result and position cards, which point at it, and the home shows one in each network's block. A finer flag per position and per coin was weighed and left: it needs the unconfirmed orders in the replay, and a bot-wide count is the safer sign until there is one in real use; (7) an order that an older worker settled holds only `commission` (the first one) and no `commissions`: the reader counts that one, so a rolling deploy does not overstate a result.
- **Revisit:** a stored snapshot if the walk is slow; a rate source for the third-coin commission; the page of `feature/web-bot-numbers` for what the numbers say in words.

### What `feature/engine-bot-numbers` built (2026-12-05; counts toward stage 6)

- **Shared:** the answer types (`BotNumbers`, `BotTradeCounts`, `BotQuoteResult`, `BotOpenPosition`, `BotAssetAmount`, `NetworkTotals`, `HomeTotals`, `PersonNumbers`, `domain/bot-numbers.ts`) and the audit action `admin.bot_numbers`.
- **The API:** `baseAsset`, `quoteAsset` and `commissions` on the order (`writeIntent` and `settleOrder`; classified in the map of personal data); `addSignedDecimal`, `subtractDecimal` and `proportionOf` in `platform/money/decimal.ts`; `modules/bot-numbers/` (the ledger, the counts, the reader, the totals, the service and the owner's routes); `modules/admin-bot-numbers/` (the operator's look); the trades index on the order; both routers mounted in `app.ts` and classified closed in `legal-gate.test.ts`.
- **The web:** the Hebrew label of `admin.bot_numbers` in the log's page, and the privacy policy's new text and fingerprint.
- **The tests:** the ledger (every rule above, the dust cycle with a buy paid in the coin, a sell in full that leaves dust and a second round trip, each network, each coin, an unreadable order); the counts and the totals; the owner's routes (the gate, another person's bot, the replay order, the present network, the secrets kept out, every key pinned); the operator's (the roles, the look recorded before it is answered, a miss, a look that cannot be recorded answers nothing, the same answer as the person's).
- **Not walked** on the testnet. The pages are `feature/web-bot-numbers` (below); they were walked in a browser only through a temporary page with fake answers.

## ADR-13: the balance of a bot (`feature/engine-bot-balance`, stage 6)

**Status:** Accepted (the user's decision of 2026-11-02, "the USDT balance with the time it was read", `docs/design/data-pages.md`; the plan of `feature/engine-bot-balance`, approved by the user on 2026-12-05 with two recommendations, and the advisor's seven points). **Deciders:** the user.

### Context

The bot's page and the home show what the sub-account holds, with the time it was read. The exchange is the only source, a read costs request weight that orders need, and a number that looks fresher than it is - read before a trade that has since settled - is a number the person may act on. The numbers of ADR-12 are computed from orders; the balance cannot be: the person deposits and withdraws, which is why the result never depends on it.

### Decision

- **One reading per bot: the free amount of the coin the bot buys with.** That coin is the quote coin the exchange itself names for the strategy's symbol (`getSymbolRules`), never cut out of the symbol's letters; today USDT. The amount is the free balance (`getFreeBalance`): what is locked in an order that is open on the exchange is not in it. It is a decimal string; `"0"` is a reading (an empty account was read), and no reading is `null` (never read) - never zero.
- **It is stored inside the bot's `account`** (`account.balance { asset, free, readAt }` and three stamps: `balanceDueAt`, `balanceClaimedAt`, `balanceFailedAt`). Moving the bot to another sub-account writes the whole `account` (`switch-account.ts`), which takes the old account's reading with it - a pinned test - so a number is never shown for an account the bot has left, and the new one is due at once. The fields are not in the connection's JSON: the one road to a client is the bot's numbers (`balanceOf`), which says how old it is.
- **`readAt` is the moment of the REQUEST (the claim), never the moment the answer came.** A trade that settled between the two makes the answer older than the time of its arrival says.
- **A loop of its own** (`modules/engine/balance-reader/`, started by the worker beside the orders, the account monitor and the mail): one bot a step, so a slow exchange costs one wait and no order or signal waits for a reading.
- **When a bot is due:** at once when it was never read; again after an order of it ended (`settle-placed.ts` marks the bot due in the SAME write that stamps `lastTradeAt`, for a `filled` and a `partially_filled` order; `endUnconfirmed` marks it too, because an order that was sent may have traded; a `rejected` ending that came from settling a sent order, closed with nothing filled, marks it too, because the funds the order locked while it was open are free again; an order that was refused before it was sent, failed or skipped marks nothing); and a day after its last reading. A reading that failed is tried again an hour later. The marks are `$set`s of a time, so a repeat changes nothing.
- **The claim is a lease, and the write is a compare-and-set on it.** The claim is one atomic update that moves `balanceDueAt` ahead by `BALANCE_CLAIM_LEASE_MS` (5 minutes) and stamps `balanceClaimedAt`; two workers never read one bot, and a worker that dies leaves the bot due again when the lease ends. The write stores the value (stamped with the claim time, only while the bot is still on the sub-account that was asked, and never over a reading taken later) and then moves the due time to a day after the claim ONLY IF `balanceDueAt` still equals the lease the claim set. **An order that ended while the exchange was being asked has moved it (the mark), so the reading, which may predate that order, leaves the bot due and it is read again at once** (the advisor's point; pinned by a test that settles an order between the request and the answer).
- **The budget** is `BALANCE_READS_PER_MINUTE` (20), counted from the stamps in the database, so a restart or a second worker cannot double it. A reading is one signed read of the account (weight 20 on Binance): 20 a minute is about 7% of the 6,000 an address may spend, beside the account monitor's 7%. After a signal that fills 100 bots, the last of them is read about five minutes later.
- **Only a running bot is read** (`status: 'active'` with a mode), like the key check: a bot stopped for its key would be refused every day, and nothing a stopped bot shows is live. **A paused bot keeps its last reading with its time, and that time can be older than its last trade** - an order that was already sent is asked about even when its bot is paused, so it can settle while the bot is not read. The page shows the time of the reading beside the number; it never says the number is current.
- **A failure never invents a number.** The last reading stays, `balanceFailedAt` records the try (only while its claim is still the bot's latest, so a late failure of an older claim cannot call a newer reading old), and the numbers answer `lastReadFailed` when the last try came after the reading. An exchange that did not answer is told to its market (the same report the monitor makes), so a ban or a wait it asked for is kept by every part of the engine; an answer we cannot use (an unlisted symbol, a reply that is not an amount, a key that will not open) is only logged, by the name of the error and never its text, and is not an outage.
- **It only reads.** It places nothing and stops no bot: a key the exchange refuses is the account monitor's to judge.
- **The answer.** `BotNumbers.balance` is `{ asset, free, readAt, lastReadFailed }` or `null`; a stored value that is not a coin and an amount is `null` too. The home's totals add the readings of each network apart and each coin apart (`balances`: the sum, how many bots it is made of and the OLDEST reading in it) and say how many bots were never read (`botsWithoutBalance`), so a page can say a sum is partial and how old it is. The operator reads the same through the same service.
- **Personal data and the policy.** The six stored fields are classified in the map and are in the person's copy; they go with the bot. The privacy policy's sentence about the balance (what is read, when, what is kept, who sees it) joined version `2026-12-05` while that day lasted (the entry had not been published: it was merged to `dev` the same day and no server ran on it), so its fingerprint moved; a later day would have been a new version.
- **Indexes.** `{ 'account.balanceDueAt': 1 }` and `{ 'account.balanceClaimedAt': 1 }` on the connection. Production builds them with `db:indexes` (the API and the worker refuse to start until they exist); there is no backfill - a bot with no stamp is simply due at once.

### Options considered

| Option                                                 | Why not                                                                                                                                    |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Read the balance whenever a page asks for it           | A person opening a page would spend the exchange's request weight that orders need, and a signed read per page view is a way to be banned. |
| Read it in the order's own step                        | A slow or banned read would hold the bot's order; the reader is a loop of its own so no order ever waits for it.                           |
| Stamp the reading with the time the answer came        | A trade that settled in between would make an old number look fresh.                                                                       |
| Move the due time with a plain write after a read      | The mark of an order that ended during the read would be overwritten, and the stored number would stay wrong for a day.                    |
| A collection of readings, one row each                 | A second place that outlives the sub-account; inside `account` a move of the bot erases it for free, and one number is all the page shows. |
| Read a paused bot too                                  | Its key may be the very thing that was refused; the call would fail every day and spend weight for a number nobody acts on.                |
| Take the coin from the symbol's letters or assume USDT | `ADAUSDT`, `BTCUSDC`: the suffix is a guess; the exchange's own rules name the coin.                                                       |
| Show the balance as money (a rate, shekels)            | No source of rates exists, and an invented rate is a number nobody can check.                                                              |

### Consequences

- **Easier:** the page and the home answer from the database alone, with the time of the reading; the exchange is asked by one loop at a rate the operator can read in the constants.
- **Harder:** a number is never live. After a trade it is wrong until the reader has taken the bot (seconds, or minutes under a very large fan-out), and the page must always print the time beside it.
- **Known limits, said plainly:** (1) the free balance leaves out what an open order of the person's own locks on the exchange; (2) a paused bot's reading can predate its last trade, as above; (3) with a very large number of bots the budget makes the last one wait for minutes; (4) the reading is of one coin only - the coin the bot buys with - so the coin it holds is the open position of ADR-12, which is computed from orders and not read from the exchange. (5) the mark is a second write after the order's own (as `lastTradeAt` already was): a crash between the two leaves a settled order that never marks, and the number is stale until the daily reading - a rule that also treats `lastTradeAt` after the reading as due would heal it, and is not built; (6) the budget counts claims and is checked before the claim, so several workers at the same instant can pass it by a few readings, and a large fan-out spends its own weight beside the 7% (the 3-second tick of each worker is what really limits it); (7) a bot that is `active` with a key the exchange refused (before the monitor has paused it) is read, fails, and is tried again every hour, spending a signed call each time.
- **Revisit:** a faster budget if the exchange's weight allows it (measured, never guessed); a second coin if a strategy ever needs one.

### What `feature/engine-bot-balance` built (2026-12-05; counts toward stage 6)

- **The API:** `modules/engine/balance-reader/` (`claim-due-balance.ts`, `read-bot-balance.ts`, `write-balance.ts`, `mark-balance-due.ts`, `run-balance-reader.ts`), `modules/exchange-health/answering-markets.ts` (the markets that answer, taken out of the account monitor so the two loops share it), the six fields on the connection's `account` with two indexes, the worker's fourth loop, the marks in `settle-placed.ts` and `order-endings.ts`, `modules/bot-numbers/balance-of.ts` and the balance in the numbers and the home's totals.
- **Shared:** `BotBalance`, `BalanceSum`, `BotNumbers.balance`, `NetworkTotals.balances` and `botsWithoutBalance`.
- **The web:** the privacy policy's new sentence and the moved fingerprint.
- **The tests:** the reader (a first reading, `"0"`, once a day, the order of the claims, an order that ends marks it due, no double claim and the lease of a dead worker, the budget, a paused bot and a bot of another market and a market that does not answer, a failure that keeps the last reading and tries again in an hour, an unreadable key, nothing of the key in the log, and the order that ends while the exchange is asked); the two writes alone (`write-balance.test.ts`: never over a later reading, the lease, a bot that moved, a late failure); the marks in `run-orders.test.ts` (a filled order, an order that did not trade, an unconfirmed one, one closed with nothing filled); the numbers' routes for the owner and the operator (null, `"0"`, `lastReadFailed`, a value that is not an amount, no stamp in the answer, the home's sums apart by network and coin); the move of a bot erasing the reading; the personal-data map.
- **Not walked** on the testnet. The balance is on the pages since `feature/web-bot-numbers` (below).

### What `feature/web-bot-numbers` built (2026-12-06; counts toward stage 6)

The pages of ADR-12 and ADR-13: no change in the API, the shared package or the database. Three places, all built from one set of cards (`docs/design/data-pages.md`, "The four numbers" and "The home: the money row").

- **The clients and their contexts:** `api/botNumbersClient.ts` (`forPerson`, `forBot`), `api/adminBotNumbersClient.ts` (`ofPerson`), their providers in `contexts/`, the fakes in `test/fakeBotNumbersClient.ts`, wired through `App.tsx`, `main.tsx` and the test renderers like every other client.
- **How money is written (`lib/money/`, `dna/money/`):** `formatAmount` rounds a decimal STRING with `BigInt` (half away from zero) and never `Number`; two digits for the stable coins and eight for the rest; a value that rounds to zero is shown as "less than" the last digit with the sign in the words, never as 0; `AssetAmount` refuses a negative balance in words; `SignedAmount` is the arrow, the sign and the word in `up` or `down`, and zero is neither. `NumberCard` is the card of every number of money: a label, the value with its coin and the notes that say how it was made; `NumberCards` is its list.
- **The bot's page (`pages/bot/numbers/`):** one section under the decision and the proposal that asks for its own data, so numbers that cannot be read never hide a decision that waits. One heading in every state (loading, closed until the documents are accepted with a link to them, failed with a quiet retry that moves the focus back to the heading, ready); the network in a flag; the four cards (balance with the time it was read, closed result per coin, trades, open position with its cost); then what qualifies them (`trading/numbers/`): the notice for an order of unknown outcome (ADR-12, known limit 6) which the result and position cards point at, what was sold beyond the record, commissions left out, orders left out, and when the numbers are as of.
- **The home's money row (`pages/home/panel/MoneyRow.tsx`):** mounted only for a person who has bots and has accepted the documents, so nobody else asks; one block per network (testnet and real money are never one sum) with the balance added per coin, the closed result and the trades, the same cards and notes as the bot's page (`trading/numbers/NetworkNumbers.tsx`). A sum that is made of fewer bots than the network has says so aloud and gets the dark edge.
- **The operator's card (`pages/admin/users/PersonNumbers.tsx`):** nothing is asked until the button is pressed, because the API writes `admin.bot_numbers` before it answers; the note above the button says so. The button stays in place (`aria-disabled`) while the answer comes, becomes "reload" after one, and a second press is swallowed. The answer is the person's own cards bot by bot (named by strategy and sub-account; a bot the list does not show is named by the end of its id), with the totals by network when there is more than one bot. Failures are words by code, never the server's text; what was loaded for one person is never shown for another.
- **Shared on the way (`lib/bot-numbers/numbersLoad.ts`, `trading/numbers/`, `dna/ui/headingStyles.ts`):** the load states and the classification of a failure; the cards the three places share, so the operator's page never imports from another page; the heading classes, moved out of `pages/home/`.
- **The words:** `lib/bot-numbers/numbersWords.ts` and `operatorWords.ts` hold every sentence; a test scans them for a percent, a deposit and a failure word for an order whose outcome is unknown.
- **The tests:** the clients, the rounding and the signed amounts (26 cases), the cards, the bot's section in each state and with each qualifier, the money row (who gets one, each state, networks apart, partial sums, two coins, the notice per network, the error and its retry), the operator's card (no request before the press, one look per press, bots by name, totals only for more than one bot, an id of its own per notice, errors by code, another person), and the words.
- **Not done, on purpose:** the list of trades (its own branch), a percent, a live value or a countdown, a chart.
- **Not walked** on the testnet or against a real API with a signed-in session: the browser walk used a temporary page with fake answers (desktop, 375 px, dark, loading, the card of the error, the operator's press) and is not in the repository.

### What `feature/web-bot-trades` built (2026-12-06; counts toward stage 6)

The list of a bot's trades, the last open piece of stage 6: one read route and one section of the bot's page. The engine, the model's fields and the personal-data map are untouched; the only change to the orders is one non-unique index. A row is an ORDER of the person's own bot, in every state (including "not sent", with the reason); a skipped proposal is not an order and stays in "ההחלטה האחרונה" (the user's decision of 2026-12-06 - a departure from the approved sketch, `docs/design/data-pages.md`).

- **The route:** `GET /api/bot-trades/:id?cursor=` (`modules/bot-trades/`: the router, the service, the strict query schema, `read-bot-trades.ts` and `trade-row.ts`; the shapes are `BotTradesPage`, `BotTradeRow` and `BOT_TRADES_PAGE_SIZE` (20) in `@app/shared`). Closed to a person who has not accepted the documents in force (`requireProductAuth`, pinned in `legal-gate.test.ts`: seeing, pausing and deleting a bot stay open, reading what it traded is none of those), `userRateLimit(env, 120, 15)`, `no-store`. **For the owner only:** the operator has no route to a person's orders (decided in the plan: the operator reads the numbers, which are counts and sums, never the rows).
- **Scope:** the bot is found by its id AND its owner, and every order read carries `connectionId` AND `userId`, so another person's bot, a missing one and a malformed id are one identical `404`, and a cursor made for another bot finds nothing of it. A query that is not a cursor, a parameter given twice, an object and any other parameter are `400`.
- **The cursor** is `<millis>_<24-hex id>` on (`signalReceivedAt`, `_id`), newest first, 20 a page, one more is read to know whether there is a next page. It moved to `platform/pagination/time-id-cursor.ts` and is shared with a strategy's history of signals.
- **The answer is an allowlist in two layers:** an inclusion `select` (`TRADE_FIELDS`, fifteen fields) and a mapper with named keys. It never carries the exchange's reply, our id of the order or the exchange's, the sub-account's exchange id, the commissions, the counters, the held fields or `closedBy`; a test pins every key.
- **Figures** (`quantity`, `total`, `averagePrice`) are the exchange's own strings, only for `filled` and `partially_filled` (an order closed with nothing filled stores a quantity of `"0"`, which is never shown), gross of commission, and `null` - never `0` - for what was not recorded. Each names its coin (`baseAsset`, `quoteAsset`); a row from before the coins were written says its figures were not recorded.
- **A row made elsewhere says so, by the server:** `otherAccountLabel` when the order was made for a sub-account the bot is no longer on, and `otherNetwork` when it was made on the other market than the bot's present one (a bot's key can be replaced by one of the other market, so one list could hold play money and real money side by side; the numbers above it count only the present market). Found by the code review, fixed in the same branch.
- **The index** on the orders: `{ connectionId: 1, signalReceivedAt: -1, _id: -1 }` (not unique; `docs/database.md`). Production builds it with `db:indexes`.
- **The web:** `api/botTradesClient.ts` and its context; `hooks/useCursorPages.ts` (the paging of a cursor list - the first page, "show more", a generation that drops an answer for a list the section has left, a press swallowed while a page is on its way, rows de-duplicated by id, the row that takes the focus when the last page removes the button - taken out of the strategy's history, which now uses it too); `lib/money/writtenPrice.ts` (the price as written, moved from `strategy-history`); `lib/bot-trades/` (every sentence, and what a row shows); `pages/bot/trades/` (the section, the list, the row, the hook). The section sits under the numbers on the bot's page, asks for its own data, and is keyed by the bot AND by the orders that are held for their owner, so deciding a held order reads the list again.
- **What a row says:** the side (a quiet flag in words), the state (a flag for each of the nine, a `Record` that fails the typecheck for a tenth), the pair, the moment the alert came, the moment the order ended only for an order that traded and only when it is a minute or more later, a sentence for what became of an order that did not trade (the reason by its closed code, never the server's text), and the three figures. An order of unknown outcome is "לא ידוע אם בוצעה", never "failed" (ADR-9). The section says in every state that a row is one order as the exchange reported it, and that the bot's closed result is computed apart and is not the sum of the rows.
- **The tests (all green):** the API (18: every key, a figure only for a traded order, the coins, `null` for what was not written, every state, the pages and a page's edge, the cursor across orders of one moment, an exact page, another person's bot and a hidden one answered alike, the other sub-account and the other market, every refused query, the documents gate, `no-store`); the cursor (3); the client (4); the paging hook (7); the words and the facts (17); the written price (4); the section in every state (26: loading, empty, full, closed until the documents are accepted, failed, a failed "show more", the focus after the last page, the other market); the page (6: its place under the decision and the numbers, an unreadable list never hides a decision that waits, the list is read again after a held order is decided and not otherwise, another bot starts from loading).
- **Not done, on purpose:** an operator's route, a percent, a filter or a total, the skipped proposals as rows.
- **Not walked:** a signed-in browser against a real API, a real screen reader, a phone, and `pnpm db:indexes` on a real server. The section was walked through a temporary page with fake answers (desktop, 375 px, dark: loading, empty, failed, closed until the documents are accepted, many rows, "show more", the focus) and the page is not in the repository.
- **Known limits, said plainly:** (1) the list is read when the page loads, not live: an order that settles while the page is open shows as it was until the page is read again (except after a held order is decided); (2) the figures are gross of commission and the rows do not add up to the closed result, which is computed in the ledger (ADR-12) - the section says so; (3) a row from before the coins were recorded says its figures were not recorded; (4) the section is keyed by the held orders, so a decision reads the list again from the first page and drops "show more" pages already read.

## The account monitor

1. **A key that stops working pauses its bot.** Each running bot's key is checked once a day through `ExchangeAdapter.verifyApiKey`.
   The check also confirms that the key still belongs to the same `exchangeUid`. On a clear refusal:
   - the account becomes unusable;
   - the bot is paused with a pause reason of its own (`key_rejected`), so it does not start again by itself when the link comes back;
   - the event is audited (`connection.key_rejected`, with where it was met and why);
   - the owner is told on the site ("אין קישוריות", built) and by mail (through the outbox, ADR-8).
2. **The owner turns the bot back on.** A bot the system stopped, for a bad key or for this reason, returns to `paused` after a verified
   replacement of its key, and never straight to `active` (the rule of a strategy that comes back, `docs/roadmap.md`, "After that").
3. **The checks keep within the exchange's request weight.** One check a day for each bot, and no more than 20 checks a minute for the
   whole site (about 7% of Binance's weight for one IP), counted from the database so a restart or a second worker cannot double it.

### What `feature/engine-account-monitor` built (2026-12-02)

The decisions of the plan (the user, 2026-12-02): a check once a day (first planned as hourly; the user moved it to daily on 2026-12-02 - an order refused for its key stops the bot at once, so a daily look is enough for a key that breaks while nothing trades); a pause on the first DEFINITE refusal and never on a doubt; the QA
agent once on the finished diff; measured as 3 points.

- **One judge of what an exchange says about a key** (`connections/key-judgement.ts`), used by starting a bot, replacing a key and the
  monitor, so the three can never disagree. A key is refused when it can withdraw, cannot trade, or - on the real market - is no longer
  restricted to an address or is broader than spot trading; an answer that is not a clear yes or no (a flag of another type, a scope that
  was not read, an unusable account id) is _unreadable_, which is never a refusal.
- **One pause for a refused key** (`engine/execution/pause-for-rejected-key.ts`), used by both places that meet a refusal: an order the
  exchange turned down for its key, and the monitor. Two writes, each conditioned on what was read: a bot that is `active` is paused for
  `key_rejected` with its account marked unusable - audited and mailed, once, by whoever wins the write; any other bot (paused by its
  owner, disabled by the system) only has its account marked and nothing else changes. The monitor's write names the very key it asked
  about (the base64 iv of the sealed key, `loadKeyedCredentials`), so a key the owner replaced meanwhile is never paused for the old
  one's refusal. _This also closes a gap of stage 5's first branches: an order's refusal used to leave the bot `active`, so replacing the
  key started it again._
- **The monitor** (`engine/account-monitor/`) is a second loop of the worker process, one bot a tick (3 s), so a slow exchange costs one
  wait and signals and orders never wait for a check: `claim-due-account.ts` takes the running bot (automatic or manual, on a market with an
  adapter whose health row is `up`) whose check is longest overdue, in one atomic update that stamps `account.lastCheckedAt`;
  `check-account-key.ts` asks and says `fine`, `refused` or `unclear`; `run-account-monitor.ts` acts. A refusal pauses; an exchange that
  did not answer is told to its market's health row (so a ban or a Retry-After is kept by the whole engine) and the bot waits for its next
  turn; an answer that cannot be read is logged by kind and changes nothing.
- **What counts as a refusal** (and so pauses): the exchange rejects the key (`invalid_credentials`); the key can withdraw; the key cannot
  trade; a real-market key whose scope is no longer verified (`too_broad`, `not_ip_restricted`); the key names another account. Never:
  unreachable, 429/418, `unknown`, any plain error, a key that will not open with our own `ENCRYPTION_KEY`, an answer we cannot read.
- **Replacing a key** (`connections/use-cases/replace-key.ts`) never starts a bot: a bot stopped for its key stays `paused` with its reason
  (the site then says that the new key is fine and the bot stays off); a bot that is still `active` with an unusable account (what a
  refused order left before this branch) is stopped first, before the key makes the account usable. The write lands only while no signal
  is being executed for the bot (the lock a move to another account honours), so a refusal of the old key cannot stop a bot that has just
  been given a good one. The lock is read once, before the key is sent to the exchange, and is compared with the API's clock (the worker
  writes it with the database's, like the move to another account): the guard that holds is the filter of the write, not that first look.
  The error is `409 SIGNAL_IN_PROGRESS`. A refusal is written only to the key that was refused (`KeyedCredentials.keyIv`, for an order
  as for the monitor), so a key replaced a moment ago is never paused for the old one's refusal.
- **The words** (they wait for the user's yes, and say no more than the site knows - the exchange may have accepted a key that the
  site's own rule refused): the mail is row 21 of `docs/design/emails.md`; the site says "המפתח החדש עבר בדיקה. הבוט שלך נשאר כבוי
  עד שתפעיל אותו בעצמך." on the bot's card and page, and the operator's view of a person labels the reason "בדיקת המפתח נכשלה".
- **Known limits, kept on purpose:**
  - A key can stay refused for up to a day before the monitor sees it; an order meets it sooner and stops the bot the same way, at once.
  - A server whose address changes on the real market makes Binance refuse every restricted key: every bot of the real market is paused,
    and every owner is mailed. That is the rule working; the owner of the site is the only owner of real money today.
  - The mail goes through the outbox (`feature/engine-durable-mail`, ADR-8): after the stop is written, one row is put in `MailOutbox` - a plain
    database write that is awaited and never fails the step (an order's refusal runs under the bot's lock, and a slow mail provider must not hold the
    bots after it, which is why the provider is the worker's loop and not this step) - and the worker sends it with retries; the letter prints the moment
    of the stop. The site's note stays the other channel.
  - A refusal that is systematic pauses every bot it touches, one by one: a signing bug (`-1022`), a new permission flag of Binance that
    counts as `tooBroad`, or a change of the server's address. There is no circuit breaker; each stop is on the record and mailed.
  - A bot that is `active` with an unusable account (a legacy of the order path before this branch) is checked like any other and paused
    when its key is refused, but a good check never makes its account usable again: only replacing its key does.
  - Marking the account of a bot that is not running and stopping a bot its owner turns on at that very moment are two writes, tried twice:
    the second round stops the bot rather than leave it `active` with an account that never trades.
  - A bot whose market is down is not asked about (the market's own check goes first), and one whose key will not open is logged, not paused.
  - The check stamps `lastCheckedAt` when it takes a bot, so a check that came to nothing waits a day, like one that went well.
  - `account.lastCheckedAt` has an index: `pnpm db:indexes` runs before the production worker restarts.

## Mail

- **The engine's mails go through the outbox** (`feature/engine-durable-mail`, ADR-8): a bot stopped for its key, a strategy switched off or back on, a
  refused alert to the operator, a buy that failed for lack of dollars, an order that waits for its owner (for an exchange that did not answer, ADR-7, or for a key the exchange refused, ADR-10), and (since `feature/engine-unknown-outcome`, ADR-9) an order that may have traded and is not sent again. The step that decides puts a row in
  `MailOutbox`; the worker's mail loop sends it with retries (1, 2, 4 ... 60 minutes, given up 24 hours after the event). A process that dies in the middle
  loses nothing; a mail may arrive twice.
- **The row holds no address and no word of a person** (L8, L9): it is classified in the map as `security-state`, erased with the account, and erased by the
  database seven days after it was sent or given up. The address, the name and the label are read from the account when the mail is sent.
- **A mail with a single-use link is not here.** Verification, reset, an address change, the copy of the data and the deletion are sent at once by the request
  that asks for them. In development the console mailer still prints the mails; a real provider (bounces, complaints) is stage 7.

## Rules every branch keeps

1. **Testnet only, until `feature/exchange-mainnet`.** Production refuses `BINANCE_NETWORK`, and nothing in this stage names mainnet. _Amended 2026-11-24, built 2026-11-25:_ `chore/staging-environment` lets a public server run on the testnet when `BINANCE_NETWORK=testnet` and `ALLOW_TESTNET_IN_PRODUCTION=true` are both set (production refuses it with only the first); `feature/exchange-mainnet` lifts this rule for the owner's own account alone (no cap on an order, decision 1 of 2026-11-25): the testnet stays on for everyone else, and every bot, order and proposal names its network.
2. **Money is a string end to end.** Arithmetic on an amount follows the exchange's rounding rules and uses a decimal library under an
   allow-listed licence (C4) if one is needed; never `Number`.
3. **One order per signal per bot.** The unique index, a deterministic `clientOrderId`, and a question to the exchange before anything is
   sent again.
4. **No exchange call inside a request** of the intake or of an approval.
5. **The keys and the secret stay out of sight.** The exchange keys are loaded by one function; neither they nor the webhook secret are
   ever in a log, an answer, the security log or a stored alert.
6. **The exchange's own error text never reaches a person.** Failure kinds are ours.
7. **Every change the system makes to a bot is audited:** a pause, an unusable account, a failed order.
8. **The site never closes a position** when a bot stops, and says so.
9. **Every check is repeated under the lock.** The worker re-checks, inside the atomic claim, anything it read before taking the lock
   (the bot's state, its account).
10. **A rule needs its test.** A rule the tests can pin (an index, a refusal, the shape of an answer) gets a test in the branch that
    builds it.

## ADR-3: the queue is MongoDB, and the worker is its own process

**Status:** Proposed (2026-11-22, in `docs/stage-5-map`; accepted when the user approves the map). **Deciders:** the user.

### Context

MongoDB (Atlas, Mongoose 9) is the project's only datastore. The models written at the start of the project already treat a signal
document as the queue:
`pending` -> `processing` by one atomic update, a unique `dedupeKey`, `attempts`, `lockedAt` and `lockedBy`, a claim index per strategy
in order, and a reaper index. Orders have a unique `{ signalId, connectionId }` and a deterministic `clientOrderId`.

The volume is small: a strategy fires a few times a day, and each signal fans out to tens or hundreds of bots. What matters is that
nothing is lost and nothing is sent twice. Throughput does not matter.

### Decision

**The queue is MongoDB.**

- The worker claims signals and orders by atomic `findOneAndUpdate` and polls at a short interval. Change streams can replace the
  polling later if the latency matters; they need a replica set, which Atlas has.
- **The worker is its own process:** a second entry point beside `server.ts`, sharing the modules, started by `pnpm dev` beside the API.
- One instance runs at first. A second would be safe, because every claim is atomic, but it is not needed.

### Options considered

- **A. MongoDB as the queue, polling (chosen).**
  - Nothing new to run, pay for or secure.
  - The claim, the order and the swap lock live in the same database, so the atomic filters can check them together.
  - Tested with the `mongodb-memory-server` the tests already use.
  - Costs: a few queries a second while idle, and latency up to one poll interval.
- **B. Redis with BullMQ.**
  - Rejected: a second datastore to host, back up (S8) and secure.
  - A job in Redis and an order in MongoDB cannot be written atomically together, so the guarantees would move into the code.
- **C. A hosted queue (SQS or similar).**
  - Rejected for the same split between the job and the order.
  - It also adds a provider and its credentials, and it does not run in the tests without a fake.
- **D. The worker inside the API process.**
  - Rejected: a slow exchange or a stuck loop would slow the API's answers.
  - A deploy of the API would cut an execution in the middle more often.
  - The two cannot be scaled or restarted apart.

### Consequences

- **Easier:**
  - every guarantee is a MongoDB index or an atomic filter, testable in memory;
  - one datastore to back up and restore (S8).
- **Harder:**
  - two processes to run and to watch (stage 7: health, restarts, an alert on a stuck queue);
  - the poll interval is a constant to tune.
- **Revisit:**
  - change streams, if a second's latency matters;
  - a second worker instance, if one cannot keep up.

## ADR-4: the exchange interface for orders (`feature/exchange-orders`)

**Status:** Accepted (the plan of `feature/exchange-orders`, approved by the user on 2026-11-22). **Deciders:** the user.

### Context

The worker has to trade on an exchange, and money moves. A reply can be lost after the exchange has already acted, and the exchange's own duplicate rule is weaker than it sounds: Binance's documentation (checked 2026-11-22) says `newClientOrderId` is unique "among open orders" and that an order with the id of a filled one can be accepted. A market order is filled at once, so sending it a second time with the same id can place a second order.

### Decision

- **`ExchangeAdapter` is `ExchangeKeyVerifier` plus `ExchangeTrader`.** The connections code and its fakes depend on the narrow verifier only; the worker depends on the whole adapter. The registry is generic over what it holds.
- **Five trader operations:** the free balance of an asset, the rules of a symbol, a market buy by quote amount, a market sell by base quantity, and an order read by our id (`null` when the exchange has no such order).
- **Amounts are decimal strings from the exchange to the database.** The arithmetic is `platform/money/decimal.ts` (BigInt, no library, no `Number`): compare, add, divide, floor to a step, format to a step's decimals. The worker floors what it sends; the adapter refuses an amount that is not a plain positive decimal. Every amount read from the exchange is parsed as a decimal string, never as a number.
- **A failed order call carries our failure kind** (the shared `FailureKind`) **and `outcomeUnknown`.** It is true whenever the request may have reached the exchange: a timeout, a dropped connection, a `5xx`, a `200` that cannot be read. A POST is never retried by the adapter. The one retry in its HTTP helper is the clock correction (`-1021`), which the exchange answers before it processes anything.
- **The question to the exchange is the only duplicate guard.** Before any resend the worker reads the order by our id, and the adapter keeps three answers apart: found, not found (`-2013`), and could not ask.
- **Our id** is 32 characters of base64url of the SHA-256 of the JSON array `[signal id, connection id]` (no choice of ids can make two pairs write the same text): inside Binance's 36 characters and its alphabet (`^[A-Za-z0-9_-]{1,36}$`). The order model's `clientOrderId` is limited to 36 and stays unique.
- **The rules of a symbol** come from `exchangeInfo` and are cached for ten minutes. For a market sell the step and the minimum are `MARKET_LOT_SIZE`'s, or `LOT_SIZE`'s when the market step is 0 (the real testnet reply of 2026-11-22: step 0 for ADAUSDT and BTCUSDT, minimum notional 5 and applied to market orders). The base and quote assets are read from the reply, never cut out of the symbol's text.
- **A refusal has to be proved; the default is "the order may exist".** `outcomeUnknown` is false only for a 4xx that carries one of Binance's
  refusal codes (the key and signature, too many requests, the message and the order's parameters and filters - the whole -11xx range - the
  clock, a rejected new order) or a bare 429 / 418 / 403 / 451. A 5xx, Binance's own server errors (-1000, -1008, -1016 ...), a code we do not
  know and an answer with no code all say unknown. A duplicate id is unknown too: it says an order with that id exists, so the worker reads it.
- **`null` is not proof after an unknown outcome.** Binance says a timeout does not always mean the request failed in the matching engine, so a
  `-2013` right after one can mean "not visible yet". The worker asks again after a pause longer than the order's deadline before it sends anything. _Since ADR-9 it also reads the sub-account's trades since the send; a trade that may be the order ends it `unconfirmed` and it is never sent again._
- **Commissions cannot be silently wrong.** The fills of a reply, and the trades read for an order, must add up to the quantity the order
  executed (a missing or short list is an error, not "no commission"); `myTrades` is asked with the largest page and a full page is not trusted.
- **A market sell's step must satisfy both lot filters:** a market step that is not a multiple of the lot step makes the symbol unusable, and the
  smaller of the maximum quantities is exposed (`null` when neither is set). A buy whose commission is taken in the base asset leaves less than
  `executedQuantity`: a sell is sized from the balance.
- **Rules are cached ten minutes; "not listed" one minute; questions at the same moment share one request.**
- **The testnet-only exception for the withdrawal flag** (decision 11) is tied to the testnet's base URL and pinned by a test.

### Options considered

| Option                                 | Why not                                                                                                |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| A decimal library (`big.js`, MIT)      | Three operations are all that is needed; a module of our own adds no dependency and keeps C4 as it is. |
| Retrying a failed order in the adapter | An order that may exist must be asked about, not sent again; that decision is the worker's.            |
| Returning the exchange's status text   | The exchange's text never reaches a person (rule 6); the adapter classifies it and drops it.           |

### Consequences

- The worker treats `outcomeUnknown` as "ask first" and never as "try again".
- The testnet resets its balances and data from time to time: a walk against it must not read a reset as a failure.
- Mainnet needs its own adapter (key restrictions, no exception), and nothing here names it.

## ADR-5: the state of an order, and who may move it (`feature/engine-worker`)

**Status:** Accepted (the plan of `feature/engine-worker`, approved by the user on 2026-11-23, with the advisor's points; the fence on every write and the lock margin were added after the QA agent's review). **Deciders:** the user.

### Context

The worker can die at any moment, and the exchange's replies can be lost after it has already acted. The order's states have to say what is known, and the rule for moving between them has to hold when the worker restarts, when two workers run, and when a person pauses or moves the bot meanwhile.

### Decision

- **Two states are not over.** `pending`: never sent. `submitted`: sent, or about to be - the order MAY EXIST. _Since ADR-7 there is a third kind, `held`: not sent, waiting for its owner; it is neither unfinished nor final._ The other six are final: `filled`, `partially_filled`, `rejected` (the exchange refused it, or closed it with nothing filled), `failed` (we did not send it, or ran out of tries after proved refusals), `skipped` (it never ran, with a reason) and `unconfirmed` (it WAS sent and we never learned the result - the record never says "no trade" when there may have been one). One list, `UNFINISHED_ORDER_STATUSES`, is read by the head query and the scan.
- **The intent is written before the exchange is called.** The write moves `pending` to `submitted`, counts the attempt and keeps what was asked. If the process dies after it, the order is `submitted` and is asked about.
- **The invariant:** once an order is `submitted`, only the exchange's own answer to "do you have the order with our id?" moves it. Not the clock, not the order's validity, not a cap on tries, not a pause of the bot, not the reaper. The one way back to `pending` is a proof that no order exists: the exchange has none, `NOT_FOUND_PROOF_MS` (30 s) have passed since the last send, _and (ADR-9, 2026-12-04) the sub-account's trades since the send hold none that may be it_ - more than the request's deadline (10 s) plus the window the exchange accepts a signed request in (5 s), so a request that timed out can no longer arrive. A test pins that relation. **The step that proves it only returns the order to `pending` and ends:** the order is sent again on a LATER step, as the head of the bot's queue, because that step takes the bot with the bot-must-be-active filter - the lock of the proving step was taken for an order that was only being asked about, and a bot the owner paused (or an account the exchange rejected) meanwhile must not trade. (The QA agent's second round found the same-step resend.)
- **A bot's orders are a queue. Its head is the order in flight (`submitted`) if it has one, and otherwise the oldest unfinished order by the SIGNAL's time** (ties broken by the signal's id, the tie-break the claim and the gate use), never by when the order was made: an order made late (a manual bot's approval) still goes after the signals that came before it, and an order made late for an older signal never blocks the one that was already sent. The queue waits for its head, including a head that waits for a retry.
- **An order of a later signal waits while an earlier signal of the same strategy is not over** (`pending` or `processing`). It is a check at execution, not a serialization at the claim, so it holds with any number of workers.
- **The bot lock is taken with the database's clock** (an update pipeline with `$$NOW`), and its filter asks that the lock is free, the bot is on the account the order was made for, and - for an order that was never sent - that the bot is `active` with a usable account. A `submitted` order takes the bot even when it is paused, because it is asked about and not sent. The lock is released with the exact value that was written, so a lapsed lock that another worker took is never freed by the first one. After the lock the head is read again.
- **Every write of an order names the exact send it belongs to** - its id, its status, its count of sends and, once sent, the time of the last send - so a worker that stalled past its lock (a database failover, a machine that slept) and wakes up holding what it read at an OLDER send can never move the order into the state of a NEWER send. The lock alone could not promise that: a lock that lapsed is taken by another worker, who may wait out the proof time and send again.
- **Nothing is sent under a lock that is about to lapse:** the intent is written, and the request made, only while at least `LOCK_MARGIN_BEFORE_SEND_MS` (20 s: the request's deadline plus the signed window, with room) of the lock is left, measured just before the intent and again right after it (the write can stall too; the order is then left `submitted` and asked about). The time of the send is taken right before the intent too, after the reads that came before it, so the proof time counts from the real send.
- **At most one `submitted` order per bot, in the database:** a partial unique index. A bug in the lock logic cannot send two orders to one account; the second write fails.
- **An order that was never sent is good for 10 minutes** from its signal. A transient refusal that proves no order exists is tried again after 5 s, 15 s, 45 s and 2 minutes, up to 5 sends, then `failed`. _Replaced by ADR-7 (2026-11-25):_ a failure that is the exchange's starts a series for its market; the order is never `failed` for it, and its validity does not run out while its market does not answer.
- **A refusal that proves no order exists** (`outcomeUnknown` false) is decided at once: a rejected or non-trading key stops the bot (`paused`, `key_rejected`, the account unusable - since `feature/engine-account-monitor`; before it only the account was marked) and is on the record (`connection.key_rejected`), anything else ends the order `rejected` with the kind. Any other failure, including one we cannot classify, leaves the order `submitted` and asked about; only its kind is logged, never the error.
- **A sent order that cannot be asked about, or is still open, is asked again** every 15 s and ends `unconfirmed` after an hour.
- **An order whose bot AND owner are gone is erased,** not skipped: it was written in the instant between an account's deletion sweeps and holds a deleted person's data. A bot deleted by an owner who is still here keeps its orders as skipped.
- **Orders need no reaper.** No process holds an order: the bot's lock expires by itself, and a `submitted` order is picked up again when its time comes. Only signals have one.

### Options considered

| Option                                        | Why not                                                                                                                    |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Keep a strategy's signals apart at the claim  | A check followed by an update is not atomic across two workers; the gate at execution holds whatever the claim does.       |
| Send again when a `submitted` order times out | It can place a second order: the first request may land late, and the exchange's id rule is weaker than it sounds (ADR-4). |
| Write the lock with the worker's clock        | Two machines can disagree by seconds; the filter and the value must come from one clock.                                   |
| One "ask next" state beside `submitted`       | It would be `submitted` with a time; `nextAttemptAt` already says when, and one state keeps the invariant in one place.    |
| Order the queue by when the order was made    | A late order (a manual approval) would overtake the signals before it, and a sell could overtake the buy it closes.        |

### Consequences

- **Easier:** every guarantee is an index or an atomic filter, tested in memory with a fake exchange that loses replies, delays orders and refuses; a second worker is safe.
- **Harder:** a person who looks at an order sees states they have to be told about; stage 6 words them. A sent order of a bot that moved cannot be resolved.
- **Revisit:** the numbers (`engine.constants.ts`) with real traffic; whether an `unconfirmed` order should pause its bot (the pause reason `key_rejected` exists since `feature/engine-account-monitor`, but an `unconfirmed` order says nothing about the key).

## The map (26 points)

In this order; each branch is planned and approved on its own, and the map changes only with the user's yes. Sizes count 1 / 2 / 3.

| #   | Branch                           | Points | What it builds                                                                                                                                                                                                                                                                                                            | Iron rules                 | QA agent             |
| --- | -------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- | -------------------- |
| 1   | `feature/engine-intake`          | 3      | The webhook and its contract (above), the shared schema and the final message on the create page and after a rotation, the IP allowlist, the per-strategy limit, the local sender                                                                                                                                         | S1, S3, S4                 | Yes (security)       |
| 2   | `feature/exchange-orders`        | 2      | The adapter learns to trade on the testnet: balances, the symbol's rules (step, minimum), market buy by amount and sell by quantity, an order read by our id; the testnet-only exception (decision 11); the walk the user asked for on 2026-09-20 (start a bot, pause and resume it, delete it, against the real testnet) | C4 (if a library)          | Yes (money)          |
| 3   | `feature/engine-worker`          | 3      | The worker process: claim, fan-out, the order kept per bot, the swap lock, execution, the reaper, the cap; automatic bots trade end to end on the testnet from the local sender                                                                                                                                           | L8 (order fields)          | Yes (money, indexes) |
| 4   | `feature/engine-manual-api`      | 3      | The mode, the proposals and their two indexes, approval and skip, the lifecycle table, the mode change with the password or the code, the personal-data map and the privacy policy's version                                                                                                                              | L1, L8, L9, S3             | Yes (money, auth)    |
| 5   | `feature/web-manual-mode`        | 3      | The mode step of the start-trading path, `/bots/:id` (the bot's page, without numbers) with the proposal card and the mode dialog, and the sign on "בוטים", from `docs/design/data-pages.md`; the mode becomes required                                                                                                   | A1, A3, A4, A5, H1, S9     | No (pages)           |
| 6   | `feature/engine-connectivity`    | 3      | What happens when an exchange does not answer: one series of tries for each exchange and network, the actions that wait, the 24-hour rule, the cancel of opposite actions, and the API to renew or give up (ADR-7)                                                                                                        | L1, L8, L9, S1, S3, S4, H1 | Yes (money)          |
| 7   | `feature/web-connectivity`       | 3      | The pages of the branch above: what waits for the exchange and what waits for its owner, renew and give up; and a read of which exchange of the person's bots does not answer (`GET /api/exchange-status`)                                                                                                                | A1, A3, A4, A5, H1, S3, S9 | No (pages, one read) |
| 8   | `feature/engine-account-monitor` | 3      | The check of each key once a day and its pause reason, the way back to `paused`, the notice on the site                                                                                                                                                                                                                   | L8                         | Decided in its plan  |
| 9   | `feature/engine-durable-mail`    | 3      | The outbox with retries for every mail the engine sends (ADR-8), classified and erased with the account, and two mails the engine did not send before: a buy that failed for lack of dollars and an order that waits for its owner                                                                                        | L1, L8, L9, H1, A4         | No                   |

Why this order:

- the intake first, so that signals exist;
- the adapter's orders before the worker, so that the worker has something to call;
- automatic trading before manual, because manual trades through the same path;
- the monitor and the outbox last, because they only make the earlier branches safer and change nothing they built;
- since 2026-11-24, between the pages of manual mode and the monitor, the road to real money: a public server (`docs/deploy.md`; merged), then the owner's own real account with a cap ("The order to real money", above; those two branches count toward stage 7 and are not rows of this table);
- after the stage was closed (2026-12-04), `feature/engine-unknown-outcome` (ADR-9; about 2 points, stage 7): the one way left to a double order after a lost reply. It is not a row of this table either.
- after it, `feature/engine-key-held-order` (ADR-10; about 3 points, stage 7): an order the exchange refused because of the key waits for its owner. Not a row of this table either.

## Open for the user and the lawyer

- **An owner who has not accepted new terms or a new risk disclosure: does the bot keep trading?** Decided by the user on 2026-11-23: it keeps trading and the site keeps asking (above). **The lawyer confirms**, and the answer can still change the fan-out.
- **For the lawyer** (from `docs/design/data-pages.md`): whether an automatic order and an approved proposal differ for licensing, and the
  two sentences of consequence in the mode step and the dialog.
- **Set in each branch's plan, with the user:**
  - ~~the freshness window of an alert~~ and ~~the limits of the webhook~~ (settled in the intake's plan, above);
  - the limits of approval and of the mode change;
  - the monitor's period;
  - ~~how long a sent mail stays in the outbox~~ (seven days, settled in the plan of `feature/engine-durable-mail`, above).
- **A release condition, not a stage-5 task:** nothing checks that a key belongs to a sub-account and not to the main account
  (`docs/roadmap.md`, "Release conditions").
