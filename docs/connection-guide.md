# Connecting a sub-account: the exchange choice, the guide, the key

"להתחיל לסחור" (`/strategies/:id/start`) is a short flow, kept in the address so that back,
forward and refresh land where the user was:

```
?                              pick an exchange
?exchange=binance              the guide, from step 1
?exchange=binance&step=3       guide step 3
?exchange=binance&step=connect the last screen: enter the key
```

Starting the bot is **one request**: the last screen sends the strategy and the sub-account with its
key together (`POST /api/connections`), so it either starts or nothing is saved. A refusal (a key that
can withdraw, a key the exchange rejects, a sub-account already in use) leaves the form as it was,
with what was typed, ready for another try - there is no half-saved account to retry or clean up. A
sub-account exists only inside its bot, so the flow always goes through the guide: there is no list of
accounts to pick from.

**Moving a bot to another account** (`/bots/:id/switch-account`, from "החלפת חשבון מסחר" on the
bot's card) reuses the same exchange choice, guide and key form: `GuideWizard` takes its last screen
from the page, and `AccountForm` is the one form both flows end in. The difference is what pressing
the button does. Here it only _checks_ the key (`POST /api/connections/:id/account/check`) and
shows a confirmation (`?exchange=binance&step=confirm`); only the confirmation writes
(`PUT /api/connections/:id/account`). The key and the secret stay in the page's memory - never in the
address - so a refresh at the confirmation lands on the key form, with nothing saved.

## The fields of the key form

Four fields end the guide (`AccountKeyForm`, one form for starting a bot and for moving it): **שם התת-חשבון** (`label`, what the person's own list
of bots shows: "Binance · <name>"), **השם של התת-חשבון בבורסה** (`subAccountRef`), the API key and the API secret.

`subAccountRef` is a note of the person's own, up to 200 characters, and nothing is decided from it: the sub-account is identified by the
exchange's own id, read when the key is verified and never shown (`docs/binance-adapter.md`, "One sub-account, one connection"). It was called
"מזהה חשבון המשנה" until 2026-12-09, and a first user read that as an id to look up at the exchange and typed what the site could not use; the name
and the hint under it now say it is a note (for example the name given to the sub-account at the exchange; never an address, which the site does not need) and that the site identifies the sub-account by
the key. The page does not show it after the connection (it is in the person's copy of their data, `docs/personal-data.md`), so no text may promise
that it will appear. It is written left to right or right to left by what is typed (`dir="auto"`). Removing the field is a decision for the branch of the real
exchange (`feature/web-mainnet`): it changes the API and the privacy policy's version.

## Exchanges

`EXCHANGE_NAMES`, `SUPPORTED_EXCHANGES` and `isSupportedExchange` in `packages/shared` are the
only list. The exchange choice shows every exchange the platform knows: one that has no adapter yet
reads "בקרוב", one the strategy does not run on says so, and only one that is both can be picked.
An address naming anything else is ignored.

**Adding an exchange** takes no page changes: add it to `exchangeIdSchema` and to
`EXCHANGE_NAMES` (a `Record`, so it does not compile until it has a name), register its adapter and
add it to `SUPPORTED_EXCHANGES`, then have an admin write its guide from the site.

## The guide

One guide per exchange, shared by every strategy on it: an ordered list of steps, each with a
title and a list of items, each item a paragraph or a screenshot. Everything is plain data.

- **Text is text.** It is rendered as a React text node - no HTML, no markdown, no links. Line
  breaks are kept.
- **A screenshot is a reference** (`imageId`, 24 hex characters) to an uploaded file, never a URL
  someone typed, and must carry a description (`alt`) for screen readers.
- Limits (`GUIDE_LIMITS` in `packages/shared/src/domain/guide.ts`): 30 steps, 20 items per step,
  120-character titles, 2000-character paragraphs, 200-character descriptions. Step and item ids
  are unique across the guide.

### Who can do what

| Route                                     | Who               | What                                              |
| ----------------------------------------- | ----------------- | ------------------------------------------------- |
| `GET /api/guides/:exchange`               | any verified user | `{ guide }`; version 0 and no steps if unwritten. |
| `PUT /api/admin/guides/:exchange`         | admin             | Save the whole guide (see versioning below).      |
| `POST /api/admin/guides/:exchange/images` | admin             | Upload one screenshot as a raw image body.        |
| `GET /api/guide-images/:id`               | any verified user | The image bytes.                                  |

A path segment that is not a known exchange is a 404. The web hides the edit button from everyone
but admins with two-factor on, but that is presentation; `requireRole('admin')` is the boundary (it
also closes to an admin without two-factor), and a regular user's page never calls the admin routes.

### Saving: one version at a time

A save sends `expectedVersion` (the version the admin opened) and the full list of steps. The write
is conditional on that version (`findOneAndUpdate({ exchange, version })`), and the first save is
guarded by the unique index on `exchange`, so of two simultaneous saves exactly one wins and the
other gets `409 GUIDE_VERSION_CONFLICT`. The editor keeps the admin's draft on screen and offers to
load the current version. Every save is audited (`guide.saved`).

### Screenshots

Stored in the database, in their own collection (`GuideImage`), not on disk or in a storage
service.

- Only **PNG, JPEG and WebP**, decided by the **first bytes** (`guide-image-type.ts`), never by the
  header the uploader sent or the file name. SVG is refused because it can carry script; a file that
  claims to be an image and is not is refused with `415 UNSUPPORTED_IMAGE_TYPE`.
- At most **3 MB**, enforced while the body is read (`413` otherwise). The web checks type and size
  first.
- Served to **signed-in users only**, with the detected type, `X-Content-Type-Options: nosniff`
  (helmet) and `Cache-Control: private, max-age=300`. The cache is short on purpose: a screenshot
  an admin removes (say, one that showed too much) must stop being served from browser caches
  within minutes, not a year.
- **Drafts stay private.** A screenshot that no saved guide shows yet (just uploaded, or just
  removed) is readable by admins only; everyone else gets a 404 even if they know the id.
- A guide may only point at images uploaded for **the same exchange**
  (`400 GUIDE_IMAGE_UNKNOWN` otherwise).
- **Cleanup:** a save deletes the images the previous version used and the new one does not, and
  any image of that exchange that no guide uses and is over an hour old. A failed cleanup is logged
  and does not fail the save. Uploads are audited (`guide.image_uploaded`).
- An upload is not JSON, so a hostile page's form cannot drive it: a cross-origin `image/*` request
  needs a CORS preflight, and only our own site passes it.

**Admins must hide secrets in screenshots.** A guide about creating an API key is full of places
where a real key, secret, email or account number could end up on screen, and every signed-in user
sees the result. The editor says so above the upload control; nothing can check it.

## Decisions

### Why screenshots live in MongoDB

**Context.** The guide needs maybe tens of screenshots per exchange, edited rarely, read only by
signed-in users. The project has no file storage, and every new service is a new secret and a new
place to secure.

**Options.** (A) MongoDB `Buffer` in its own collection. (B) Files on the API's disk - lost on a
redeploy or a second instance. (C) An object store (S3 and the like) - a new dependency, credentials
and bucket policy for a few megabytes. (D) Base64 inside the guide document - bloats every read and
risks the 16 MB document limit.

**Decision.** A. One backup, nothing to configure, and access control is the same middleware as the
rest of the API. The 3 MB cap keeps each document small; immutable ids let browsers cache it.

**Consequences.** Reads come from the database, but they are rare and cached briefly by the browser. If the
number of images or their traffic ever grows enough to matter, move the bytes to an object store
behind the same two functions (`addImage`, `getImage`) - the guide only holds ids, so nothing else
changes.

### Why the whole guide is saved at once, with a version

The editor works on a local draft and saves once, so a half-edited guide is never shown to users. It is in the new look since `feature/web-design-trading-tools`: leaving it with changes that are not saved asks first (the shared dialog), what is missing is marked field by field and listed as links, and taking a step or an item out is not asked - a note stands where it was (`docs/design/trading.md`, "The guide editor").
Whole-document saves keep the server small (no per-step routes) and make ordering trivial. The
version turns "two admins editing" from a silent overwrite into a message. Merging is deliberately
not attempted: the guide has one or two authors.

## Not built yet

- Interactive Brokers and other non-crypto brokers: not `ExchangeId`s yet, and they need their own
  adapter and guide.
- Copying a guide from one exchange to another.
- The editor is reached from the start-trading page only (an active strategy, then the exchange).
  A dedicated admin page for guides can be added without changing the API.
