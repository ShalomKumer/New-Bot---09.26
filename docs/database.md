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

| Constraint                          | What it prevents                                    |
| ----------------------------------- | --------------------------------------------------- |
| one bot per exchange sub-account    | two bots each spending 100% of the same balance     |
| one order per signal per connection | a retried fan-out trading twice for the same person |
| unique signal dedupe key            | a replayed webhook creating a second signal         |
| one guide per exchange              | two admins' first saves both creating a guide       |
| one connection per exchange account | two people (or bots) trading one sub-account        |

If `db:indexes` ever fails on `exchangeaccounts` with a duplicate `exchangeUid: null`, the
collection holds accounts saved before that field existed (none can exist in a normal deployment:
every create answered `503` until the Binance adapter shipped). Delete or backfill them first.

`db:indexes` also drops indexes the models no longer declare, so it removes the old per-user
`subAccountRef` index from a database that built it; until it runs there, a user adding two
different sub-accounts under the same name still gets a misleading `409`.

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

Not yet implemented — to be built before the platform handles real users.

The plan:

- Atlas automated snapshots (available on paid tiers) for point-in-time
  recovery.
- A scheduled `mongodump` exported to Google Drive as an independent second
  copy, so a problem inside Atlas cannot take the backups with it.

> **Do not run with real users until backups are in place.** Losing the database
> without a backup is what ended the previous version of this project.

## The encryption key

`ENCRYPTION_KEY` protects every stored exchange credential.

- Generate one with:
  `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`
- If it is **lost**, every stored credential becomes permanently unreadable and
  every user must reconnect their exchange account.
- If it **leaks**, rotate it and re-encrypt.
- Use a different key in development and production, and never commit either.
