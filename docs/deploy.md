# Putting the site on a server

`chore/staging-environment` (2026-11-25; counts toward stage 7, "Ready for real money"). The files are in `deploy/`; this page says what they
are for, what the person who sets the server up does and in which order, what was checked and what was not, and what is still open.

**There is one site.** The user's own words (2026-11-25): there is no second server for real money - the site receives the alert from TradingView
and sends the order to every user's bot. This branch puts that one site on a public server, on the Binance **testnet** (play money) under every
rule of production. `feature/exchange-mainnet` later lets the owner's own account trade real money on the same site (no cap on an order: a bot
trades all of its sub-account, whatever the amount). So the address the site gets now is the address every TradingView alert will hold: choose it once.

## What runs where

```
internet ──443──▶ Caddy ──▶ the web build (files)
                    │   └─▶ /api/* ──▶ API (:3000, not published) ──▶ MongoDB Atlas
                    │                          ▲
                    │   POST /api/webhooks/tradingview (the only thing the gate lets through)
                    ▼
              the gate: one user and password for the whole site
                                       worker ──▶ MongoDB Atlas, and the exchange (testnet)
```

| Part     | What it is                                                                                  | Where it is written                                                   |
| -------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Caddy    | The certificate, http to https, the gate, the security headers, the web build, `/api` proxy | `deploy/caddy/Caddyfile`                                              |
| API      | The Express app, the same image as the worker, no published port                            | `deploy/Dockerfile` (target `api`)                                    |
| Worker   | Claims signals, fans them out, sends orders; its own process (ADR-3 of `docs/engine.md`)    | `deploy/compose.yaml`                                                 |
| Database | MongoDB Atlas, outside the machine                                                          | `docs/database.md`                                                    |
| Mail     | Amazon SES, through `platform/mail/ses-mailer.ts`                                           | `docs/email-verification.md`                                          |
| Update   | Build by commit, index step, start, wait for healthy, go back if not                        | `deploy/update.sh`                                                    |
| Checks   | Step zero of a server; a rehearsal in CI; a smoke test from outside                         | `check-server.sh`, `check-env.sh`, `rehearse.sh`, `scripts/smoke.mjs` |

## Decisions (ADR-6)

1. **Production stays production.** `NODE_ENV=production` is set on the server. A new value of `NODE_ENV` was rejected: about ten places test
   `=== 'production'` (the `Secure` flag of every cookie, HSTS, `autoIndex`, the console mailer, the development scripts), and a third value would
   have switched each of them off by a missed comparison. The testnet is allowed by **two** variables that must both be there:
   `BINANCE_NETWORK=testnet` and `ALLOW_TESTNET_IN_PRODUCTION=true`. A development `.env` copied to a server is still refused. The server writes
   on every start that it trades play money. The real exchange branch replaces this switch.
2. **The number of proxies is a fact, not a default.** `TRUST_PROXY_HOPS` (0 to 3) is required in production. Caddy is the one proxy: 1. The webhook's
   address check and every limit read the caller's address from it; too high and anyone can forge TradingView's address, too low and TradingView
   is refused. Caddy trusts no forwarded header it is sent (no `trusted_proxies`) and sets `X-Forwarded-For` to the address it saw.
3. **HTTPS only.** Production refuses a `WEB_APP_URL`, a `CORS_ORIGINS` entry or a `GOOGLE_REDIRECT_URI` that is not `https`.
4. **A gate around everything but the alert.** HTTP basic authentication, one user and password, for the whole site. The one request let through
   is `POST` on exactly `/api/webhooks/tradingview` (a case, a trailing slash, an encoded slash or a dot segment is not it), and the API checks the
   caller's address (TradingView's four) and the alert's secret itself. The gate is not the login of the site: it keeps strangers off a site whose
   legal texts are drafts and whose registration is open, until the operator decides to open it (`docs/legal.md`, "Before launch").
5. **IPv4 only.** The API's limits count an IPv6 caller per address, so a client with a whole network could start a new count with each one. Caddy
   listens on `0.0.0.0`, the compose file publishes `0.0.0.0:80` and `0.0.0.0:443`, and no AAAA record is made. TradingView calls from IPv4 addresses.
6. **No second copy of Mongo, no Docker socket, one published port pair.** Only Caddy has `ports:`; a port Docker publishes goes around a host
   firewall such as `ufw`. A test fails for any other service that has one.
7. **A page under a content security policy.** Scripts, styles, fonts, images and requests from the site's own address only. The one script the
   page needed before React, the saved theme, is `apps/web/public/theme.js` (a plain blocking script in the head); Vite writes no asset into the page. **One host is let in since `feature/forms-turnstile`:** `challenges.cloudflare.com`, for `script-src` and `frame-src` only (Cloudflare's Turnstile on three forms, `docs/bot-check.md`); the Caddyfile and its tripwire test name it and no other.
8. **One machine, one instance.** The rate limiters keep their counts in memory, so a second API instance needs a shared store first
   (`docs/compliance.md`, S3). Not built; not needed for one owner.

## What was run, and what was not

Run on this machine (Windows, no Docker) with the real files:

- The compiled API, the index step and the worker, on an **empty** database, with the production settings: the index step ended cleanly twice, the
  server refused to start before it and started after it, `/health/ready` answered, the worker started.
- The real `Caddyfile` (Caddy 2.11.9, downloaded to a temporary folder with the user's yes, size and SHA-512 checked against the release's checksums,
  deleted afterwards) in front of the compiled API and the built web app, with `scripts/smoke.mjs` and with `curl`: the gate holds for the API,
  the old singular address, `GET` on the alert address, capitals, a trailing slash, an encoded slash, raw and encoded dot segments; the alert
  gets through and the API refuses it for a stranger; a forged `X-Forwarded-For` does not make a stranger TradingView; the API never sees the gate's
  `Authorization` header; Caddy's access log has no query string and no credential. This found three faults in the first version of the file (the
  gate's own 401 had no security headers, `Via` was added to API answers, HTTP/3 was advertised on a port nobody published); they are fixed and
  pinned by tests. The same walk found a fourth, older fault in the API: a request from an origin that is not in `CORS_ORIGINS` was answered with a `500`; it is a `403` with the code `ORIGIN_NOT_ALLOWED` now, and a test.
- The built site in a browser under the real policy: the page, the fonts and `theme.js` load, the saved dark theme is applied before the first paint,
  no violation is reported.

**Not run on that machine:** the images. There was no Docker there, so `deploy/Dockerfile` and `deploy/compose.yaml` were not built or started, and
`deploy/update.sh`, `compose.sh`, `check-server.sh` and `rehearse.sh` were only syntax-checked. Their first run was CI's job `images, boot and
smoke` (`deploy/rehearse.sh`: the real compose file with a database added by `compose.rehearsal.yaml`, and the real `update.sh`, then the smoke test), then the server's.

**Run on the server since** (`chore/server-first-run` records it, 2026-12-09):

- **2026-12-07.** `check-server.sh` passed on the Lightsail machine. The first `update.sh` built the images (their first build outside CI) and ended with `Deployed 8751ed337d97`, the API, the worker and Caddy healthy.
  The certificate was refused at first: an invisible direction mark, typed with the Hebrew keyboard, sat before the address in `ACME_EMAIL`, so both certificate authorities refused the contact. It was found in Caddy's log
  (`bash deploy/compose.sh logs caddy`) and removed; `deploy/check-env.sh` now refuses such a character before anything is built. After that the site was live over HTTPS, checked from outside: a Let's Encrypt
  certificate valid to 2027-03-07, TLS 1.3, `308` from http to https, the gate's `401` with the security headers, and the stranger's half of the smoke test (13 checks, the dot segment `401`).
- **2026-12-08.** The first account registered, a verification mail from SES arrived, the first admin (with two-factor on) was made. The first real TradingView alert reached the route and was refused as `symbol_mismatch` (a mistyped pair: the
  exchange is asked about it now, `feature/strategy-symbol-check`); the next one was recorded as a signal, so the route works from outside, through the gate's exception and the address allowlist, into the database.
- **2026-12-09.** The update to `133c71f` (the monitoring) ended with `Deployed 133c71f357fa`, the three services healthy and the two new collections' indexes made; the worker's new health check passed on a real server for the first time
  (reported from the deploy log by the session that helped the user, not run by this branch). From outside the same day: the certificate verifies, http gives `308`, HSTS is sent.

**Still not run:** a rollback (`update.sh`'s way back), a monitoring mail from the real server (SES is in its sandbox: only a verified address receives mail), the operator's half of the smoke test, one restore (step 12), a real
exchange key (`live-check`). Nothing has been sent to the real exchange.

## What the person who sets the server up does

Everything with a password, a payment or a verification code is done by the user; none of it is done by a session. In this order:

### 0. Decide

- **The address of the site** - it goes into every TradingView alert. A name the user owns; the host name only, with no scheme.
- **`skm-signal.com`.** The alert the user showed on 2026-11-25 points at `https://api.skm-signal.com/api/webhook/tradingview` (the old platform: the
  path is singular, and the message has `strategyKey`, `symbol` and `timestamp`). Before that name is pointed at this server, decide what happens
  to the old site, and to the alerts that still hold its address. An alert of this platform is different in three ways: the path
  (`/api/webhooks/tradingview`), the fields (`key`, `ticker`, `time`, `price`, `action`, `secret`) and the secret; the create page of a strategy shows
  the exact message to paste. The `ticker` must name the strategy's pair: since `feature/alert-usd-ticker` (2026-12-10) an alert on an `ADAUSD`
  or `ADAUSDC` chart fits an `ADAUSDT` strategy, and one on `ADAEUR` or another coin does not (`docs/engine.md`, "The alert's dollar").
  The old alert's message in the screenshot held a secret in full: if it is still valid on the old server, replace it there.

### 1. Accounts

AWS (Lightsail and SES), MongoDB Atlas, Google Cloud (the OAuth client), the registrar of the domain, TradingView. Where a provider has a choice,
the recommendation that the user approved on 2026-11-25:

| What     | Recommendation                                                         | Why                                                                                                                                                                     |
| -------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Server   | AWS Lightsail, Frankfurt, Linux, 2 GB, a static IP (about $12 a month) | A fixed address is required (below). AWS's terms name mining only; Hetzner's written terms name mining too, but the company said in 2022 that trading is not permitted. |
| Database | Atlas Flex, an AWS region next to the server ($8 to $30 a month)       | Daily snapshots, 8 kept, restorable to a Flex or an M10+ cluster. The free M0 has no Atlas backup at all.                                                               |
| Mail     | Amazon SES, `eu-central-1`                                             | No open or click tracking unless a configuration set asks for it (the mailer names none). Resend keeps account data in the US.                                          |

Prices and terms change: check them on the provider's page at the time.

### 2. The server (Lightsail)

1. Create the instance in Frankfurt, attach a **static IP** and never release it: the Binance key of the real-exchange branch is allowlisted to it
   (a key with no IP restriction is read-only for trading).
2. The firewall of the provider: 22 from the user's own address only, 80 and 443 from anywhere. No other port. Switch IPv6 off for the instance.
3. Install Docker with Compose and git. Clone the repository.
4. `bash deploy/check-server.sh` - **step zero.** It prints the address Binance sees, whether the testnet and the real exchange answer from it
   (a `451` means the place is refused: choose another), the clock difference from the exchange, the tools and the firewall. `ufw status` answers only to root, so it is asked through `sudo -n` (no
   password prompt); when that is not possible the line says what to run, and prints no error. On Lightsail the provider's own firewall is the one that counts. Do not go on with a `FAIL`.

### 3. The name

An `A` record to the static IP. **No `AAAA` record.**

### 4. The database (Atlas)

A Flex cluster. A database user with `readWrite` on the application's database only, never `atlasAdmin`. **Network Access: the server's static IP and
nothing else - never `0.0.0.0/0`** (`docs/database.md`). Copy the connection string, with the database name before the `?`.

### 5. Mail (SES)

1. Verify the domain (the DKIM records), in `eu-central-1`. `MAIL_FROM` is an address of that domain.
2. While the account is in the SES sandbox, mail goes only to addresses verified in SES - enough for the owner alone. Moving out of the sandbox is a
   request to AWS, and is needed before anyone else registers.
3. An IAM user that may send mail and nothing else: the action `ses:SendEmail`, with the condition `ses:FromAddress` equal to `MAIL_FROM`. Its key is
   `SES_ACCESS_KEY_ID` and `SES_SECRET_ACCESS_KEY`.
4. **Leaving the sandbox** is a request to AWS (the SES console, "Request production access"), needed before anyone but the owner registers: until then the mail
   to everyone else - the verification of a new account, the notice of an inbox that waits - does not arrive. AWS asks how bounces and complaints are handled. A draft of
   the answer, in the words of what is built (to be sent by the owner, with the owner's own estimate of the volume filled in):
   > Transactional mail only, for a web application: the verification of an address, a password reset, security notices about the person's own account, and notices about
   > the person's own trading bots. Every recipient registered on the site and confirms the address with a single-use link; there is no marketing, no purchased or shared
   > list, and no open or click tracking. Every mail says why the person received it. Expected volume: [the owner's estimate]. Bounces and complaints: the account-level
   > suppression list is on for both, so SES stops sending to an address that bounced or complained; the operator opens the SES console (the account's sending
   > statistics and the suppression list) every week during the first month and whenever a person writes that a mail did not arrive, and removes an address from the list
   > only after the person confirms it is theirs.
5. **The suppression list** (SES console, "Suppression list"). An account that began using SES after 2019-11-25 has it on, for bounces and complaints, by default; check
   that both are ticked. Only a hard bounce enters it, and an address stays until it is removed. When a person writes that a mail does not arrive: look the address up
   there (a typo, a closed mailbox) and remove it only once the person says the address is right.
6. **Bounce and complaint notices are not mailed to an inbox, on purpose (the user, 2026-12-09).** SES, when nothing else is configured, mails each notice to the sending
   address (`MAIL_FROM`), and a notice carries the recipient's address - so an address a person typed would reach an inbox of a provider the privacy policy does not name
   yet (iron rules L1 and H1). So **`MAIL_FROM` has no mailbox** until the policy names the provider of that mailbox. SES lets the forwarding be turned off only after a
   topic is set for both bounces and complaints (the console: the identity, Notifications); the site does not read such a topic. What this leaves, said plainly: the
   site does not learn that an address bounced (nothing tells the person on the account page); a rate of bounces or complaints that climbs is seen only when someone
   opens the dashboard; and AWS may ask for more than this before it lifts the sandbox - the answer then is the wider option of the plan of `feature/mail-production`
   (a worker that reads the suppression list and marks the account, about 2 points). Sources: AWS, "Using the Amazon SES account-level suppression list" and
   "Receiving Amazon SES notifications through email".

### 6. Google sign-in

A **separate** OAuth client for this address (`docs/google-oauth.md`): the authorised origin `https://<the host>` and the redirect
`https://<the host>/api/auth/google/callback`.

### 6b. The bot check (Cloudflare Turnstile, `feature/forms-turnstile`)

The registration, the password-reset request and the visitor's contact form ask Cloudflare for a proof (`docs/bot-check.md`). The two keys
must be in `api.env` **before the update that brings this release**: in production the API refuses to boot without them, so an update without
them fails and `update.sh` starts the last good stack again.

1. A free Cloudflare account (an email address and its confirmation). The site does not have to be on Cloudflare's network or use its DNS.
2. In the dashboard, **Turnstile**, **Add widget**: a name; **Hostname**: the site's own host name exactly as it is in `WEB_APP_URL` (when the
   final domain replaces this one, add the new host name to the same widget before the move: the API refuses a proof made on any other
   host); **Widget mode: Managed**; pre-clearance: off.
3. Copy the **Site Key** (public) and the **Secret Key** (secret: never in a chat, a screenshot or git).
4. Put them in `api.env` on the server: `TURNSTILE_SITE_KEY=` and `TURNSTILE_SECRET_KEY=` (both, plain ASCII, no quotes).
5. After the update, from a browser that has passed the gate: `https://<the host>/api/bot-check` answers `{"siteKey":"..."}` with the public key,
   and each of the three forms is tried once. The first real proof is this walk. A form that answers "the check did not pass" for every
   visitor usually means the widget's host name list does not hold the site's name.

### 7. The two files

In `deploy/`: `stack.env` from `stack.env.example` and `api.env` from `api.env.example` (with the two Turnstile keys of 6b). Both are ignored by git. Generate the secrets on the
server. **Keep a copy of `ENCRYPTION_KEY` somewhere that is not this machine**: without it every stored exchange key is unreadable. The gate's
password is a long random one; its hash is made with `docker run --rm -it caddy:2-alpine caddy hash-password` and pasted **in single quotes**.

### 8. Deploy

`bash deploy/update.sh`. It first runs `deploy/check-env.sh` over `stack.env` and `api.env`, which refuses a setting with a character that is not plain ASCII (an invisible direction mark from the Hebrew
keyboard, a tab, a carriage return from a Windows editor, a byte-order mark) and names the file, the line and the setting, never its value: type that setting again on the server. It refuses a working tree that is not clean, builds the images tagged with the commit, runs the index step on the database
(the server and the worker refuse to start in production until the indexes exist), starts the stack, waits until every service is healthy, and
records the commit as the last good one. When the new stack does not become healthy it starts the last good one again and exits with a failure.
Do not remove the last good images. When the site answers no HTTPS after a deploy, read Caddy's log first (`bash deploy/compose.sh logs caddy`): a certificate refused for its contact address, or for a
host name that does not point at this machine, is written there.

### 9. The first admin

Register on the site, then on the server, from the repository:

```bash
bash deploy/compose.sh run --rm --no-deps api node apps/api/dist/scripts/grant-admin.js <email>
```

`deploy/compose.sh` is `docker compose` for the stack that is deployed: the same files and `stack.env`, and the tag of the last good deploy. The compose file refuses to
start without `IMAGE_TAG`, so a bare `docker compose` in a fresh shell stops at once; every command of this guide goes through the wrapper (it needs one finished deploy).

(Scripts run as `node apps/api/dist/scripts/<name>.js` - the image has no `tsx`. The same for `reset-2fa.js`, `finish-deletions.js` and `revoke-admin.js`.) An admin needs
two-factor on, and a Google-only account must add a password first.

To turn an admin back into a person - an account made an admin by mistake - never edit the database by hand; run the other half:

```bash
bash deploy/compose.sh run --rm --no-deps api node apps/api/dist/scripts/revoke-admin.js <email>
```

It refuses to take the role from the last admin who can act (active, with two-factor on): make another account an admin first. Nothing else about the account changes (its sessions, bots and two-factor stay as
a person's), and the change is written to the security log as `admin.role_revoked` under that account, with no address.

### 10. The smoke test, from the user's own machine

```powershell
$env:SMOKE_GATE_USER = '...'; $env:SMOKE_GATE_PASSWORD = '...'; node scripts/smoke.mjs https://<the host>
```

It checks, from outside, what a stranger and the operator see: http sent to https, the gate, the variants of the alert address, the headers, the
cache rules. It does not send an alert that is accepted - from the user's machine the address check refuses it, which is what it asserts.
A raw dot segment cannot be written in a URL a script builds; check it with `curl --path-as-is -X POST https://<host>/api/webhooks/tradingview/../auth/me`
(it must answer `401`).

### 11. The first alert

On the create page of a strategy: the message to paste, the secret (shown once). The alert's webhook URL is `https://<the host>/api/webhooks/tradingview`,
on port 443, from a Pine **strategy** (`{{strategy.order.action}}` exists only there). TradingView waits only seconds for an answer and sends from
four IPv4 addresses (`TRADINGVIEW_WEBHOOK_IPS`; copy the current list from TradingView's page before use). `pnpm signal:send` and the other development scripts
refuse production, on purpose: the first real alert is the first test of the route from outside.

### 11b. The real exchange (`feature/exchange-mainnet`) - only after step 11, and only when the owner decides

The server can hold both markets of Binance at once: the testnet and the real exchange. Since 2026-12-09 (the owner's decision, `docs/engine.md`) the real exchange is **every person's** who has two-factor on, behind one switch of the server; before that it was the owner's account alone. Nothing here is on until the owner writes it, and the rehearsal and the example file never switch it on (a test pins both).

1. **The key, at Binance.** In the account of a **dedicated sub-account**, make an API key with **Enable Reading** and **Enable Spot & Margin Trading** and nothing else (no withdrawals, no transfers, no margin, no futures, no options), and **restrict it to the static IP of the server** (Binance gives an unrestricted HMAC key reading only, so a trading key is IP-locked anyway). The site checks all of this by what the key itself says (`GET /sapi/v1/account/apiRestrictions`) and refuses a key that can do more, or that is not locked to an address. **The site does not check that it is a sub-account's key** (the user's decision, 2026-11-25): a main-account key is the owner's own mistake, and the guide says so.
2. **Look at the key first, on the server, without sending anything** (before step 3: the command switches the real market's adapter on for itself and never opens the switch `REAL_MONEY_OPEN`, which is the kill-switch state):
   Type the lines one at a time (pasted together, the first `read` would take the next lines as the key):
   `read -rs LIVE_CHECK_API_KEY; read -rs LIVE_CHECK_API_SECRET; export LIVE_CHECK_API_KEY LIVE_CHECK_API_SECRET`
   `bash deploy/compose.sh run --rm --no-deps -T -e BINANCE_MAINNET=true -e LIVE_CHECK_API_KEY -e LIVE_CHECK_API_SECRET api node apps/api/dist/scripts/live-check.js --symbol ADAUSDT`
   `unset LIVE_CHECK_API_KEY LIVE_CHECK_API_SECRET`
   (`read -rs` takes the two values without echoing them and without leaving them in the shell's history; never put them in an argument or in a file). It prints what the site would make of the key, the account's number at Binance (compare it with the page there), the free USDT that every buy would spend and the free coin every sell would sell, and **`Nothing was bought or sold.`** Exit `0`: the site would keep the key. `2`: it would refuse it, and says why by the names of the permissions. `1`: the exchange could not be asked (from another address the exchange answers "not accepted").
3. **Switch it on, in `api.env`:** `BINANCE_MAINNET=true` and `REAL_MONEY_OPEN=true` (the second needs the first, or the server refuses to start). **Delete any `REAL_MONEY_OWNER_ID` line first**: the old owner-only switch stops the boot now, and says what replaced it. Then `bash deploy/update.sh`. The log says `The REAL Binance exchange is switched on and OPEN` on every start (or `... but CLOSED` when only the first line is there: the adapter exists and nobody may trade). `BINANCE_NETWORK=testnet` and `ALLOW_TESTNET_IN_PRODUCTION=true` stay: a person chooses, on the step of the mode, between the trial network and real money. Every person who connects a real key needs two-factor on, and the password and a code in the same request; a person who turns two-factor off afterwards keeps the bot, which sends nothing until it is back on (the order is skipped as `two_factor_off`).
4. **Connect the bot** on the site: "התחלת מסחר", the exchange, then the money - "כסף אמיתי" - and the mode; the key is the one of step 1 (a key of the trial network does not open the real exchange, and the other way round). **The first walk is the owner's, on a dedicated sub-account with a small amount**, after step 2 has said the site would keep the key.
5. **The kill switch:** delete the line `REAL_MONEY_OPEN` from `api.env` and recreate the two processes that read it: `bash deploy/compose.sh up -d --force-recreate api worker` (a plain restart does not re-read the file; `update.sh` also works, but needs a clean tree and a full build). Nothing new goes to the real exchange for anyone (an order that has not been sent is skipped with the reason "real money is closed on the site"; a real bot cannot be connected, have its key replaced, be moved or be turned on, while pausing and deleting stay open), and an order that was **already sent** is still asked about until the exchange answers - the adapter stays. `BINANCE_MAINNET=false` removes the adapter too, and orders already sent can then no longer be asked about: use it only when none is open.
6. **Rolling back past this release** is not clean once a bot of the real market exists: the old image's index step cannot rebuild the old unique index on a number that exists on both networks. Roll forward.

### 12. A restore, tried (iron rule S8)

A backup nobody has restored is not yet a backup, and a restore whose keys do not open is worse than none. Before anyone else uses the site:

1. In Atlas, restore the newest snapshot into a **new** cluster (a snapshot of a Flex cluster restores to a Flex or an M10+ cluster).
2. On the server, with that cluster's connection string and the production `ENCRYPTION_KEY`:
   `bash deploy/compose.sh run --rm --no-deps -e MONGODB_URI='<the restored cluster>' api node apps/api/dist/scripts/restore-check.js`
3. It prints how many documents each collection has and how many stored exchange keys open. Exit `0`: every key opened. `1`: a key does not (the
   backup and the key do not belong together). `2`: the database holds no key, so nothing was proven - make a bot first.
4. Write the date in `docs/compliance.md`, row S8, and delete the new cluster.

### 12b. The second copy, outside Atlas (`chore/backup-second-copy`, ADR-15 of `docs/database.md`)

A daily encrypted copy of the whole database in a bucket Atlas cannot reach. The five settings must be in `api.env` **before the update that brings this
release**: in production the API and the worker refuse to boot without them, so an update without them fails and `update.sh` starts the last good stack again.

1. **The bucket** (the AWS account of step 1, a region next to the server): S3, Frankfurt (`eu-central-1`), a name of your own, **Block all public access** on,
   **Bucket Versioning** on, default encryption on, and **Object Lock** on **at creation**, with a **default retention of 30 days in Governance mode** (it is what keeps a
   stolen server from overwriting a copy and having the lifecycle rule delete the real one; the upload-only key has no right to bypass it, you have). A **lifecycle rule** on the prefix `copies/`: expire current versions after **29 days**, permanently delete
   noncurrent versions **1 day** after they become noncurrent, remove expired delete markers, abort incomplete multipart uploads after 1 day. That is what the
   privacy policy calls about 30 days; S3 applies a rule once a day, so a copy can stay a day longer. **Look after a month** that the oldest object is about 30 days old: the
   policy's words rest on this rule and nothing in the code checks it.
2. **The upload-only key:** an IAM user with no console access and one inline policy, `s3:PutObject` on `arn:aws:s3:::<the bucket>/copies/*` and nothing else (no
   get, list or delete), then one access key for it. A stolen server can then add a file and read or delete none.
3. **The key pair of the copies, on your own machine, never on the server:** `age-keygen -o skm-backup.key` (age, <https://github.com/FiloSottile/age>, BSD-3). The
   file holds the private key; the line `# public key: age1...` is the public one. Keep the private file in **two places away from the server** (a password manager
   and an offline copy), **next to the copy of `ENCRYPTION_KEY`**: without it no copy can be read.
4. **In `api.env`** (plain ASCII, no quotes): `BACKUP_S3_BUCKET=`, `BACKUP_S3_REGION=eu-central-1`, `BACKUP_ACCESS_KEY_ID=`, `BACKUP_SECRET_ACCESS_KEY=` (secret: never in a
   chat, a screenshot or git) and `BACKUP_AGE_RECIPIENT=` (the `age1...` public key). Then `bash deploy/update.sh`.
5. **The first copy** is made by the worker at its first look after it starts (a few minutes), and then every day at 03:30 Israel time. See it: the worker's log
   (`bash deploy/compose.sh logs worker`) says "The daily copy of the database was made" with the key and the size, never a document; the object is in the bucket.
   A refusal is logged by its code and its HTTP status (a 403 is the key or the policy), and tried again after an hour. If no copy ever reaches the bucket, every admin is
   mailed about 26 hours after the worker's first start ("עותק הגיבוי לא נוצר"), whatever restarts happen meanwhile. **Do not wait for that mail the first time:** the upload
   was never run against a real bucket with Object Lock, so look at the log a few minutes after the update, and if it says `upload-failed` with a status (a 400 or a 403),
   fix the bucket or the policy at once. Then look at the object once with `aws s3api list-object-versions --bucket <the bucket> --prefix copies/`: one object, one version.
6. **The restore that is tried** (the point of the branch): download that object with your own AWS access, load it into an empty cluster with `pnpm backup:restore`
   (`docs/database.md`, "Restoring a copy"), then `pnpm db:indexes` and `pnpm restore:check`. **Write the date in `docs/compliance.md`, row S8**, and delete the
   cluster. Until then S8 is _Partial_ and the copies are a hope.

### 13. The outside monitor (optional; recommended before real money)

What it is for is in "Monitoring" below: it is the one thing that tells when the whole machine, or the API itself, is down.

1. Pick a service that expects a request every few minutes and alerts when none comes. Healthchecks.io was looked at on 2026-12-08: a free plan
   ("Hobbyist", 20 checks), which its own "About" page describes as free for hobby use, open source and non-profits - **read its terms before the site is a
   business**; a paid plan starts at 20 dollars a month. It records requests from the server's address, and nothing about a visitor.
2. Make one check there that expects a request every 5 minutes, with a few minutes of grace, and its alert to your email.
3. In `deploy/api.env`: `OPS_HEARTBEAT_URL=https://<the check's address>` (a secret: whoever holds it can say the site is well). Then
   `bash deploy/update.sh`.
4. Try it once, before real money is on: `bash deploy/compose.sh stop worker`, wait for the site's mail (about six minutes) and for the service's
   own alert, then `bash deploy/compose.sh up -d worker`. No order is sent while the worker is stopped.

## Monitoring (ADR-14, `feature/ops-monitoring`, approved 2026-12-08)

**Context.** One machine and one worker, and nothing noticed a worker that hung. The health routes are closed behind the gate. The engine's mails are
sent by the worker, so a mail about a dead worker cannot go through its outbox.

**Decision.**

- **A pulse for each loop of the worker** (`modules/ops/heartbeat/`): engine, account monitor, balance reader, mail and (`chore/backup-second-copy`) the copy of
  the database. After a pass that did not throw it stores a row, at most once in 30 seconds; the copy's pulse is stored only after a copy reached the bucket. The engine loop also writes a file in `/tmp`, and the worker container's health check
  (`apps/api/dist/scripts/worker-health.js`) reads its age: `update.sh` waits for it and goes back when it never comes.
- **A watch in the API**, once a minute (`modules/ops/watch/`), so that what it watches is not what runs it:

  | What                                                 | When it is a problem               |
  | ---------------------------------------------------- | ---------------------------------- |
  | A loop of the worker without a pulse                 | engine: 5 minutes; the others: 15  |
  | The daily copy of the database without a pulse       | 26 hours (`docs/database.md`)      |
  | A signal still `pending` or `processing`             | 5 minutes after it arrived         |
  | A mail the outbox gave up on                         | for 24 hours after it was given up |
  | An exchange that is `down` (`docs/engine.md`, ADR-7) | after 30 minutes                   |
  | One admin account's looks at people                  | more than 60 in the last hour      |

  Only the markets that are switched on are watched: the state of a market that was switched off is never asked about again, so an
  open problem about it ends at the next look.

- **A mail to every active, verified admin** when a problem starts and when it ends, sent straight through the letter mailer
  (`docs/design/emails.md`, rows 25 and 26). One row for each problem (`opsproblems`); a pass claims it before it sends, so two passes send once; a mail
  that did not leave is tried on the next pass; a start of the same problem waits an hour after the last one.
- **A sign of life outside** (`OPS_HEARTBEAT_URL`, optional, https): asked every 5 minutes, only while no problem is open. **The user decided on
  2026-12-08 that any open problem stops it**, so an exchange that is down for over half an hour (the testnet too) or a mail that was given up (for a
  day) also raises the outside service's alert; an alarm of the admin's looks does not (it is no fault of the site: `docs/admin.md`, "A stolen admin session").

**Rejected:** opening the health routes to a prober outside (the gate stays shut, and no new address exists); reporting through the outbox.

**Limits, said plainly.**

- The watch lives in the API: when the API or the machine is down, only the outside service tells, and without `OPS_HEARTBEAT_URL` nobody does.
- A look that cannot read the database changes nothing and sends no sign of life.
- After a restart of the API a silent loop is judged again only after its whole limit; a problem that is open stays open meanwhile.
- A pass whose own stage failed (logged, and the pass goes on) still counts as a pulse: a stuck signal is what shows it.
- Mails sent directly (a verification, a password reset) are not in the outbox, so a failure of theirs is not counted.
- While the mail provider is in its sandbox the mails reach verified addresses only; a site with no admin tells nobody.
- **The mail of the inbox** (`contact_waiting`, row 27) is limited to one per admin in each clock hour, not a sliding hour: a message at 10:59 and one at 11:01 are two mails, and one in the same hour as an earlier mail is only in the inbox. If the first mail has left and its message is answered before the second message arrives, the second is not mailed either - look at the inbox's number on the "פניות" link now and then.

## Updating, and what never to do

- Update: `git pull`, `bash deploy/update.sh`. A release that adds only a new collection or new indexes over new fields (the one that brought an exchange that does not answer, `feature/engine-connectivity`, is one) needs nothing more: the index step makes them, and the API and the worker refuse to start until it ran. The balance reader (`feature/engine-bot-balance`) is the same kind: two new indexes over fields no row has yet (`account.balanceDueAt`, `account.balanceClaimedAt`), no backfill - a bot with no stamp is simply due at once - so the usual `update.sh` is enough. The history of a strategy's signals (`feature/web-strategy-history`) is the same kind again: one new index on the signals (`{ botId, receivedAt, _id }`), over fields every signal already has, so the usual `update.sh` is enough. So is the list of a bot's trades (`feature/web-bot-trades`): one new index on the orders (`{ connectionId, signalReceivedAt, _id }`), over fields every order already has, no backfill. **A release that adds a field that an index reads** (the one that brought the network is the first) is deployed as `STOP_BEFORE_INDEX=1 bash deploy/update.sh`: the images are built while the old stack still serves, and the API and the worker are stopped only just before the index step (the alerts that arrive until the new stack is up are lost - TradingView does not retry reliably - so pick a quiet hour, or pause the alerts). The index step writes the field into old rows and makes the index while the OLD code, which does not know the field, would still be serving: it could write a row with none (one bot or one order that the new rules read as another account) or, by moving a bot, wipe the field it had just been given. A server that was never deployed before this release has no old code and needs none of this. Logs: `bash deploy/compose.sh logs -f api` (the compose file keeps five files of 10 MB per service:
  a log is kept for days, not for ever; the retention period is the lawyer's to set).
- **The bot check (`feature/forms-turnstile`)** needs the two Turnstile keys in `api.env` first (step 6b): without them the API refuses to boot and the
  update rolls back. It adds no collection and no index. The privacy policy moves to version 2026-12-10, so every account is asked to accept it again.
- **The second copy (`chore/backup-second-copy`)** needs the five `BACKUP_*` settings in `api.env` first (step 12b): without them the API and the worker refuse to boot
  and the update rolls back. It adds no collection and no index (the pulse is a row of the existing `opsheartbeats`, its `loop` now also `backup`). The privacy
  policy moves to version 2026-12-11, so every account is asked to accept it again. Until step 12b's last point is done, row S8 stays _Partial_.
- **The monitoring (`feature/ops-monitoring`)** adds two new collections with their indexes, so the usual `update.sh` is enough. It also gives the worker a
  health check that the image before it does not have: **if this one release is rolled back**, `update.sh` prints that the last good deploy did not start
  either, although its worker runs - look at `bash deploy/compose.sh ps` and the log before doing anything.
- **Never release the static IP.** **Never lose `ENCRYPTION_KEY`.** Never open Atlas to `0.0.0.0/0`. Never put a real exchange key in a `.env` of a machine that
  is not the server. Never publish a port of a service but Caddy's.
- **Pinning (2026-12-09):** the base images of `deploy/Dockerfile` are pinned as `tag@sha256:<digest>` (`node:22-bookworm-slim` for the build and the API, `caddy:2-alpine`), and a tripwire in `scripts/deploy-files.test.mjs` fails for a `FROM` that is not.
  The caddy digest is the one the server already ran; the node one is the registry's digest of the tag on the day it was pinned (the server keeps no local copy of it), and CI's rehearsal is the first build that used it. Both are the digest of the
  multi-platform index, the one `docker buildx imagetools inspect <tag>` or the registry's `Docker-Content-Digest` header gives. **Moving to a newer image is a decision:** look up the new digest, change it in the Dockerfile, let CI build it, then deploy. A
  security fix of Debian or Alpine does not reach the site until that is done, so look at it now and then. Not pinned: `mongo:7` of the CI rehearsal and the `caddy:2-alpine` of the rehearsal's own hash command - play data, thrown away with the run.

## Known limits, said plainly

- The images, the compose file, `update.sh` and the rehearsal have run, in CI and on the server (above). What has not run is the way back, in the next two points.
- **A release that changes a declared index** and then fails its health check is rolled back by `update.sh` after the old image has put the old indexes back (the new index step
  dropped what the new code no longer declares, and the old code refuses to start without its own). That path has never run; look at the log before trusting it.
- **No cap on an order, on purpose** (the user, 2026-11-25): a bot of the real market buys with all the free USDT of its sub-account and sells all of its coin, whatever the amount. What is left of the guards: the owner gate, the key's own permissions and its IP lock, the unique indexes, and the question to the exchange before anything is sent twice. A main-account key pasted by mistake would be traded in full.
- **Binance's rate limits belong to the server's address**, not to a key: a 429 or a ban (418) from an excess of key checks would also hit every order. The checks are limited to 20 in 15 minutes for each person, in this process's memory.
- Amazon SES is called with one retry of the SDK's own (`maxAttempts` 2): after a timeout that was in fact a success, a single-use mail can arrive twice, with the same link.
- The gate is HTTP basic authentication: a password guess is not counted by anything at Caddy, and each one costs a bcrypt (cost 14 by default, about a second of one
  CPU), so a flood of guesses from someone who knows the host name - it is public in the certificate logs - can slow the machine that also runs the worker. Use a long random
  password. A hash of a lower cost made by another tool works the same (Caddy accepts any bcrypt hash); a real limit needs an edge in front of the site (a later step).
- One machine, one instance. What watches it, and what it cannot see, is "Monitoring" above; the worker's health check and the monitoring's mails have not run on a server yet.
- HSTS is sent with `preload`, but the site is not submitted to the browsers' preload list: that is permanent for the domain and the user's decision.
- **The privacy policy names the hosting provider (Amazon Web Services, Lightsail), the database (MongoDB Atlas) and the mail provider (Amazon SES), all in Frankfurt, since 2026-12-09** (version `2026-12-09`; everyone was asked again
  - the owner's was the only account). Still blanks, and not to be guessed (iron rule H1): the operator's own details (L11), the provider of the inbox the operator answers from, the transfer mechanism (the lawyer's) and the days to answer a right.
- Not decided here: whether trading the owner's own account alone is enough in law. That is the lawyer's call (`docs/legal.md`, "Before launch").
