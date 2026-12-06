# Database setup

The application connects to **one** MongoDB database at a time. Which one is
decided entirely by the `MONGODB_URI` environment variable — the code is
identical for a local server and for MongoDB Atlas.

## Why not connect to two databases at once

Writing every change to a second database is not a backup, and we deliberately
do not do it:

- If one write succeeds and the other fails, the two databases diverge silently
  and there is no way to tell which one is correct.
- It doubles the latency and the failure surface of every single trade.
- A bug that deletes data would replicate to both copies instantly.

A backup is a **point-in-time copy you can restore from**, which is a separate
mechanism (see [Backups](#backups)).

## Setting up MongoDB Atlas

1. Create a free account at <https://www.mongodb.com/atlas> and create a
   project.
2. **Create a cluster.** The free **M0** tier is enough for development and
   costs nothing.
3. **Database Access** → create a database user.
   Give it the `readWrite` role on the application database only — not
   `atlasAdmin`. Use a generated password and store it in a password manager.
4. **Network Access** → add your current IP address.
   Never use `0.0.0.0/0` (allow from anywhere): an exposed database with no
   allowlist is exactly how the previous version of this platform was lost.
   In production, allowlist only the server's static IP.
5. **Connect** → _Drivers_ → copy the connection string. It looks like:

   ```
   mongodb+srv://<user>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority
   ```

6. Put it in your local `.env`, inserting the password and adding the database
   name before the `?`:

   ```
   MONGODB_URI=mongodb+srv://appuser:SECRET@cluster0.abcde.mongodb.net/automatic-trading?retryWrites=true&w=majority
   ```

   If the password contains `@ : / ? # & %` it must be percent-encoded.

## Verify the connection

```bash
pnpm db:ping
```

It prints the connection string with the credentials masked, then either
confirms the database answered or explains exactly what to fix (IP not
allowlisted, wrong password, unreachable cluster).

## Create the indexes

```bash
pnpm db:indexes
```

**This is a required step, not a convenience.** Several indexes are unique
constraints that the platform's money-safety guarantees depend on:

| Constraint                                                  | What it prevents                                      |
| ----------------------------------------------------------- | ----------------------------------------------------- |
| one bot per exchange sub-account (by the exchange's own id) | two bots each spending 100% of the same balance       |
| one order per signal per connection                         | a retried fan-out trading twice for the same person   |
| unique signal dedupe key                                    | a replayed webhook creating a second signal           |
| one guide per exchange                                      | two admins' first saves both creating a guide         |
| one bot per user per strategy                               | a user running a strategy twice, doubling every trade |

Moving a database from the old shape (an exchange account as its own collection, a bot pointing at
it) to the current one (the sub-account inside the bot) is one command, for development databases:

```bash
pnpm --filter @app/api db:migrate:bot-owns-account          # reports which database and what it would delete
pnpm --filter @app/api db:migrate:bot-owns-account -- --yes # then does it
```

Run bare, it only reports and changes nothing (`NODE_ENV` says nothing about which cluster
`MONGODB_URI` points at). With `--yes` it deletes the bots stored in the old shape, drops the old `exchangeaccounts` collection (its
encrypted keys included) and builds the indexes. It refuses to run in production: it was written
while no real user existed, and a production database holding old-shape bots would need their
sub-accounts carried over, not deleted. Until it has run, the new unique index on a sub-account's
exchange id cannot be built.

`db:indexes` also drops indexes the models no longer declare, so it removes an index a model gave up.

Without these indexes the application still runs — it is simply no longer safe.
In production `autoIndex` is disabled, so this command is part of deployment.

## Health checks

| Endpoint        | Meaning                                                       |
| --------------- | ------------------------------------------------------------- |
| `/health`       | The process is alive. Never touches the database.             |
| `/health/ready` | The process can serve traffic. Returns 503 if the DB is down. |

Liveness deliberately ignores the database, so a brief database blip does not
cause the process to be killed and restarted.

## Backups

The plan (`docs/deploy.md`, 12):

- **Atlas Flex** (decided 2026-11-25): automatic daily snapshots, the last 8 kept, restorable to a new Flex cluster or an M10+ cluster; no on-demand
  snapshot. The free M0 has no Atlas backup at all, so it is not used for a site with real users.
- **A restore, tried:** `pnpm restore:check` against a cluster restored from a snapshot, with the production `ENCRYPTION_KEY`: it counts the
  documents of every collection and opens every stored exchange key (numbers only; exit 0 means every key opened). The date of the first one goes
  in `docs/compliance.md`, row S8.
- A scheduled `mongodump` exported to Google Drive as an independent second copy, so a problem inside Atlas cannot take the backups with it - **not
  built**; a second copy of the key (`ENCRYPTION_KEY`) kept away from the server is, for now, the owner's.

> **Do not run with real users until a restore has been tried.** Losing the database
> without a backup is what ended the previous version of this project.

## On a database with nothing in it

In production `autoCreate` and `autoIndex` are off, so a new database has no index until `pnpm db:indexes` runs (`deploy/update.sh` runs it as
`node apps/api/dist/scripts/db-indexes.js`). It ends cleanly on an empty database - it used to end with a failure on a model whose collection was
never made - and **the server and the worker refuse to start in production when a declared index is missing** (`platform/db/indexes.ts`;
an index that exists and that no model declares is only logged). Anything that changes an index needs the step before the deploy, and the deploy
script does it for you.

## The encryption key

`ENCRYPTION_KEY` protects every stored exchange credential.

- Generate one with:
  `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`
- If it is **lost**, every stored credential becomes permanently unreadable and
  every user must reconnect their exchange account.
- If it **leaks**, rotate it and re-encrypt.
- Use a different key in development and production, and never commit either.

## Account deletion needs to update the audit log

`auditlogs` is append-only in the application except for one write: deleting an account removes the address-shaped
texts from the free-form `metadata` of that person's entries (`docs/personal-data.md`, "Deleting an account"). A database
user that may only insert into `auditlogs` makes every deletion stop at `closing` - give the application's user update
rights on that collection. New collections with deletion: run `pnpm db:indexes` (`deleteaccounttokens`, `closedaccounts`). The address-claim link adds `addressclaims` (unique on the address and on the token hash, and an expiry): run it again. The operator's security log (`feature/admin-audit-log`, `docs/admin.md`) changes the indexes of `auditlogs`: all end in `_id`, and two are partial (failures; entries with a target) - run it again; it drops the three old ones. Until it has run, the log still answers, sorting in memory. The messages to the operator (`feature/help-contact`, `docs/admin.md`, "The inbox") add `contactmessages`: the inbox index `{ state, createdAt, _id }`, one by account and one by address, and a **partial TTL index** that expires a visitor's message after 180 days - run `pnpm db:indexes` again; until it has, the inbox still answers but sorts in memory and a visitor's messages do not expire. The session limits (`fix/session-idle-timeout`, `docs/account.md`, "How long a sign-in lasts") move the TTL index of `refreshsessions` from `expiresAt` to `signedInAt` (30 days): run it again; it drops the old one. Until it has, the old index still deletes a renewed-away token 7 days after it was issued, so a replay of it later finds no row and does not kill its family; the checks themselves do not depend on the deletion.

## An exchange that does not answer (`feature/engine-connectivity`, 2026-11-25)

A new collection, **`exchangehealths`**, one row for each exchange and network (unique `{ exchange, network }`): whether it answers, and the series of tries. It holds nothing about a person. Orders gain the fields of an order that waits (`heldAt`, `resumedAt`, `closedBy`, `exchangeFailures`, `attemptsAtRenewal`, `releasedAt`, `unconfirmedFrom`, `heldCheckedAt`, and on a sent order `outageStartedAt`, `outageWentDown`, `outageUnwatched`; the health row has `unwatched` and `lastRecoveryPassAt`) and three indexes: `{ exchange, network, status, signalReceivedAt }`, `{ status, heldCheckedAt }` and `{ connectionId, closedBy }`. No row needs a backfill, so this release needs no `STOP_BEFORE_INDEX`; the index step of the deploy (or `pnpm db:indexes` in development) makes them, and production refuses to start until it ran.

## The network on every bot, order and proposal (`feature/exchange-mainnet`, 2026-11-25)

A sub-account is the exchange, the **network** it is on (`testnet` or `mainnet`) and the exchange's own id: the unique index of a bot is `{ account.exchange, account.network, account.exchangeUid }`, so a testnet account and a real one that share a number are two accounts. `Connection.account.network`, `Order.network` and `Proposal.network` are stored; a bot never changes its network.

**`pnpm db:indexes` (on the server: `node apps/api/dist/scripts/db-indexes.js`) writes `testnet` into every bot, order and proposal that lacks one BEFORE it makes the indexes** (a unique index reads what is stored, never a default: an old row with no network and a new row with `testnet` and the same id would both pass it). It prints how many. Production's server and worker **refuse to start** while any such row exists (`NetworkMissingError`), as they do for a missing index. On a development database run `pnpm db:indexes` once after pulling this change.

The deploy that brings this change is run as `STOP_BEFORE_INDEX=1 bash deploy/update.sh`, which stops the API and the worker just before the index step (`docs/deploy.md`, "Updating"): the backfill and the index are made while nothing that does not know the network is writing. Production's start looks for a row without a network in every collection that names one - a scan of the orders and the proposals, once for each start of the server and of the worker (nothing indexes a missing field); it is cheap now and grows with the data.

Known limit: once a number exists on both networks the old unique index cannot be rebuilt, so a rollback past this release fails at the index step. Roll forward.

## An order whose answer was lost (`feature/engine-unknown-outcome`, 2026-12-04)

One new index on the orders, **`{ accountExchangeUid: 1, exchangeOrderId: 1 }`** (not unique): which orders of a sub-account the bot already recorded the end of, by the exchange's own order number. Before an order the exchange cannot find is sent again, the worker reads the sub-account's trades
since the send and leaves out the ones that are accounted for (`docs/engine.md`, ADR-9). It is a rare read and must not scan the orders. No field is added, so the personal-data map is unchanged. **Run `pnpm db:indexes` before the production worker restarts:** the server and the worker refuse to start while a declared index is
missing. The mail the branch adds is a row of the existing outbox (`MailOutbox`), with its own kind and key (the order), under the indexes it already has.

## A strategy's history of signals (`feature/web-strategy-history`, 2026-12-06)

One new index on the signals, **`{ botId: 1, receivedAt: -1, _id: -1 }`** (not unique): a strategy's signals newest first, with the id as the tie-break, which is what the cursor of `GET /api/bots/:id/signals` reads
(`docs/bots-connections.md`). It serves the page of 20 and the counters of the strategy without scanning the strategy's signals. No field is added and none is read that was not classified, so the personal-data map is
unchanged. **Run `pnpm db:indexes` before the production server restarts:** the server and the worker refuse to start while a declared index is missing; `deploy/update.sh` runs the step itself.

## A bot's trades (`feature/web-bot-trades`, 2026-12-06)

One new index on the orders, **`{ connectionId: 1, signalReceivedAt: -1, _id: -1 }`** (not unique): a bot's orders of every state, newest signal first, with the id as the tie-break, which is what the cursor of `GET /api/bot-trades/:id` reads (`docs/bots-connections.md`). It serves the page of 20 with one walk of
the index and no sort of the collection; it guards nothing. No field is added and none is read that was not classified, so the personal-data map is unchanged. **Run `pnpm db:indexes` before the production server restarts:** the server and the worker refuse to start while a declared index is missing; `deploy/update.sh` runs the step itself.
