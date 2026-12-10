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

Two copies that cannot take each other down (iron rule S8, `docs/compliance.md`):

- **Atlas Flex's own snapshots** (decided 2026-11-25): automatic daily snapshots, the last 8 kept, restorable to a new Flex cluster or an M10+ cluster; no on-demand
  snapshot. The free M0 has no Atlas backup at all, so it is not used for a site with real users. They live inside Atlas: a lost Atlas account or a dropped
  cluster takes them with the database.
- **The daily second copy, outside Atlas** (`chore/backup-second-copy`, ADR-15 below): the worker makes one encrypted file of the whole database every day and puts
  it in an S3 bucket of its own in Frankfurt. The server can write a copy and cannot read one; the key that opens it is the owner's and is not on the server.
- **A restore, tried:** `pnpm restore:check` against a database restored from a copy (or from a snapshot), with the production `ENCRYPTION_KEY`: it counts the
  documents of every collection and opens every stored exchange key (numbers only; exit 0 means every key opened). The date of the first one goes
  in `docs/compliance.md`, row S8.
- **Two keys kept away from the server, the owner's:** the `ENCRYPTION_KEY` (without it the stored exchange keys cannot be opened after a restore) and the **private
  age key** of the copies (without it no copy can be read, and nothing can be done about that).

> **Do not run with real users until a restore has been tried.** Losing the database
> without a backup is what ended the previous version of this project.

## The second copy (ADR-15, `chore/backup-second-copy`, approved 2026-12-10)

**Context.** The snapshots of Atlas Flex are in Atlas. An Atlas account that is lost or locked, a cluster dropped by a mistake, or bad data written through
a faulty release are one event for the database and its snapshots alike. Iron rule 25 asks for a backup of the customers' data that is automatic and was
restored once. And what the server writes somewhere else must not be something the server can read back: a stolen server must not open every person's data
and every sealed exchange key.

**Decision.**

- **A loop in the worker** (`modules/backup/run/`), looking every 5 minutes at the clock of Israel: a copy is due when none was made since the latest 03:30 Israel
  time (so a server that was down makes the copy when it is back, and a new server makes the first one at once). A failed copy is tried again after an hour,
  never at every look; the reason is logged by its code only.
- **One file of lines** (`copy-format.ts`): a header (format, layout version, the moment, the database), one line per document in canonical Extended JSON
  read with `promoteValues:false` (so an Int32, a Double, a Long, a Decimal128, a date and a binary all come back as the type they were), and a last line with the
  count of every collection. A restore that does not find that last line, or whose counts differ, loads nothing.
- **Sealed to the owner's PUBLIC key** (`seal/`): gzip, then age (`age-encryption`, X25519) to `BACKUP_AGE_RECIPIENT`, an `age1...` string whose checksum is checked
  at boot. The server holds no key that opens a copy.
- **One signed PUT to S3** (`store/put-copy.ts`, `aws4fetch`): the payload hash is the real one (S3 refuses bytes that were damaged on the way), three tries with
  pauses of 1 and 5 seconds for a timeout, a 429 or a 5xx, none for a refusal (a 403 is not helped by a retry). The key of a copy carries its own moment
  (`copies/YYYY/MM/skm-<moment>.jsonl.gz.age`): no copy overwrites another.
- **An upload-only key** (`BACKUP_ACCESS_KEY_ID`, `BACKUP_SECRET_ACCESS_KEY`): an IAM user that may `s3:PutObject` under `copies/` and nothing else, so even a stolen
  server cannot read, list or delete a copy. A PUT to a key that exists is also a write, so the bucket has **Object Lock** (Governance mode, a default retention of 30
  days): whatever is written over a copy, every version of it stays 30 days and the upload-only key cannot shorten that (found by the QA read of this branch: without it
  a stolen server could overwrite yesterday's copy and let the lifecycle rule delete the real one the next day). The bucket is versioned, public access blocked, and a
  lifecycle rule ends every copy about 30 days after it was made (`docs/deploy.md`, 12b). The privacy policy says so (version 2026-12-11).
- **The loop's pulse is stored only after the PUT succeeded** and is NOT wrapped in the "beat" of the other loops: a look that finds nothing due is not a copy.
  The API's watch (ADR-14) judges it on its own last pulse: **26 hours without one is a problem** (the longest regular gap is 25 hours, on the night the clocks go
  back), mailed to every active admin (`docs/design/emails.md`, rows 25 and 26: "עותק הגיבוי לא נוצר"). It is watched only where the settings exist. **With no copy
  ever**, the 26 hours count from the first moment the loop ran (`OpsHeartbeat.armedAt`, written once by the first look and kept in the database): a copy that never
  works - a wrong policy, region or bucket - is mailed about a day after the first start however often the API is restarted meanwhile.
- **A restore script for the owner's machine** (`pnpm backup:restore`, "Restoring a copy" below). It fills an EMPTY database only, reads the whole copy and checks
  its counts before it writes anything, and leaves sign-ins and single-use links out.
- **Required in production:** all five `BACKUP_*` settings or none (a half set stops the boot in any environment); production refuses to boot without them, so
  the update that brings this release fails until they are in `api.env`, and `update.sh` starts the last good stack again.

**Options considered.**

| Option                                                      | Why not                                                                                                                                                                                                          |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mongodump` to Google Drive (the first plan of this doc)    | A Drive token on the server can read and delete every file of the account, not only add one; the binary has to be in the image; the file lands on the server's disk before it is sent; no encryption of its own. |
| Atlas's own export of snapshots to a bucket                 | Not checked for Flex (a feature of dedicated clusters as far as known), and it is still Atlas that makes and holds the copy: the same failure for both.                                                          |
| Multipart upload / the dump streamed straight to the bucket | S3 signs a single PUT over a known length, so the sealed file is held in memory (cap below). Multipart lifts the cap; it is a later branch, taken when a copy gets near it.                                      |
| The same, with the private key on the server                | Would let a stolen server read every copy. The public-key seal is what makes the upload-only key worth having.                                                                                                   |

**Consequences.** A third host (Amazon S3) enters the privacy policy; an erased account stays in the copies already made until they end (about 30 days), said in
the policy and in `docs/personal-data.md`; the monitoring has a fifth loop; the owner holds a private key whose loss makes the copies unreadable.

**Limits, said plainly.**

- **The copy is not a snapshot of one instant.** The collections are read one after another while the site runs, so a copy can hold an order whose signal changed
  a moment after the signal was read. After a restore the exchange is the truth about the money: stop the worker, compare, then start it (below).
- **A sealed copy over 100 MiB fails** (`MAX_SEALED_COPY_BYTES`, code `copy-too-large`) and the 26-hour alarm says so. The copy is held in memory (S3 signs one PUT over a
  known length) and the peak is two to three times its size on the machine that also runs the API, which is why the number is not higher. The answer is the multipart
  branch; 100 MiB is far above what the database holds with the first users. One try of the upload gives up after 10 minutes.
- **A copy that fails after the dump** (a refused key, a missing bucket, a copy over the cap) reads the whole database again at every try, once an hour, until the cause is
  fixed or the worker is restarted (the wait is in memory). The alarm tells within about a day; the log has the code of the refusal.
- **A stolen server can add copies, and a copy does not say who sealed it** (age does not sign): the upload-only key can put a validly sealed file under a new name, or
  over an old one - an overwrite adds a **version** to that name, the real copy stays under it as an older version (Object Lock) and the junk becomes the current one. It
  cannot take a copy away. The log of the worker names every copy it made, with its size; a normal day has **one object, with one version**, under `copies/`
  (`aws s3api list-object-versions --bucket <the bucket> --prefix copies/`). A second object on a day, a name the log never showed, or a name with a second version is a
  reason to stop before restoring: restore from the older version of that name, whose size and date match the log.
- **If an update is rolled back to code without this branch** while a backup problem is open, the old code has no words for it: the monitoring logs an error every minute
  and the mail "the problem is over" is never sent. Nothing crashes; close the problem by hand or deploy forward.
- **The PUT carries `Content-MD5`** because a bucket with a default retention (Object Lock) asks every upload for it or for a checksum header, and S3 checks the bytes against
  it. **Not run against a real lock-enabled bucket**: if S3 refuses (a 400 is not retried), the log says `upload-failed` with its status and code and the alarm comes after
  26 hours - the first copy of `docs/deploy.md`, 12b, step 5, is the test, so look at the log the first morning.
- **What the privacy policy says rests on the owner's settings** (Frankfurt, about 30 days, Object Lock): nothing in the code checks the bucket. `docs/deploy.md`, 12b, says
  how to look.
- **Never run against a real bucket, Atlas cluster or the real server by this branch.** It was tried against the in-memory MongoDB of the tests: the sealed round
  trip with every BSON type, the real restore script against a throwaway database (loads, then refuses a second run), the schedule over the change of clocks.
  Row S8 stays _Partial_ until the owner's first restore from a real copy (`docs/deploy.md`, 12b).
- **The last 24 hours can be missing** from a restore of the newest copy: what happened after it exists only on the exchange and in the mails.
- **The first copy is not a restored one.** Until the owner has opened one with the private key and loaded it, the copies are a hope, not a backup.

## Restoring a copy

On the owner's machine (the private key never goes to the server), with the repository checked out and a `.env` that parses:

1. Download the newest object under `copies/` from the bucket with the owner's own AWS access (the upload-only key cannot read). Before trusting "newest", check that
   the bucket holds one object, with one version, for that day and that its name is one the worker's log showed; the script prints the moment and the database name the copy says it is
   from, and they must match the object's own date.
2. Make an **empty** target: a new Atlas cluster or database. The script refuses a database that holds anything (`target-not-empty`).
3. Load it, naming the files, never the key's text:

   ```powershell
   $env:MONGODB_URI = '<the empty database>'
   pnpm backup:restore -- --copy C:\path\skm-<moment>.jsonl.gz.age --identity C:\path\skm-backup.key
   ```

   It prints how many documents it loaded per collection and the collections it left out, and nothing of the copy. It builds no index.

   `pnpm` runs the script from `apps/api`, so give both paths in full (`C:\...`).

4. With the same `MONGODB_URI`: `pnpm db:indexes`, then `pnpm restore:check` with the production `ENCRYPTION_KEY` (every stored exchange key must open).
5. **What a restore does not bring back, on purpose:** every sign-in (`RefreshSession`) and every single-use link or step (`TwoFactorChallenge`, `AddPasswordGrant`,
   `EmailVerificationToken`, `PasswordResetToken`, `EmailChangeToken`, `EmailChangeUndoToken`, `DataExportToken`, `DeleteAccountToken`, `AddressClaim`): one that was
   ended or spent after the copy must not come back (iron rule S9). Everyone signs in again and asks for a new link. The list is `NOT_RESTORED`
   (`modules/backup/restore/not-restored.ts`); a test ties each name to a model.
6. **Before the site is pointed at the restored database:**
   - Keep the worker **stopped** and compare what the bots show with the exchange: an order sent after the copy is not in it, and a signal that was handled
     twice must not be sent twice. The exchange is the truth.
   - The mail outbox is restored: a mail that went out after the copy can go out again.
   - **An account erased after the copy is back.** Erase it again (the person's request is in no copy made before it): the owner keeps the day of each erasure
     and does it again after a restore (`docs/personal-data.md`).
   - **What a person changed after the copy is back as it was**: a password, a two-factor setting, an email address. The sign-ins are gone anyway, so each person
     signs in with what the copy holds (the old password), or uses "forgot my password".
   - The sealed copy of the keys of the exchange opens with the same `ENCRYPTION_KEY` and with no other.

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
