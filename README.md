# Automatic Trading (working name: "מסחר אוטומטי")

A crypto copy-trading platform. One TradingView alert reaches a webhook and is fanned out to every subscriber, where it
is executed in **that subscriber's own exchange sub-account**. The money never leaves the exchange; the site holds a
trading-only key (never one that can withdraw), encrypted.

This is real-money software: correctness and security come before speed. Nothing is deployed yet and the exchange
side runs on the Binance **testnet** only.

## Stack

pnpm monorepo, Node 22.

| Part              | What                                                                            |
| ----------------- | ------------------------------------------------------------------------------- |
| `apps/api`        | Express 5, TypeScript, Mongoose 9                                               |
| `apps/web`        | React 19, Vite, Tailwind 4, React Router; Hebrew, right to left, light and dark |
| `packages/shared` | Zod schemas and domain types used by both                                       |

Tests: Vitest, Supertest and mongodb-memory-server (api); Vitest, Testing Library and jsdom (web).

## Run it

```bash
pnpm install
cp .env.example apps/api/.env   # fill it in; the API refuses to start with a missing secret
pnpm --filter @app/shared build
pnpm dev                        # API on :3000, web on :5173 (it proxies /api to the API)
pnpm verify                     # format + lint + typecheck + tests + licences: what CI runs
```

Never commit an `.env` file. `CLAUDE.md` lists every command and the rules of the repository.

## Iron rules

The project follows a fixed set of rules about the law around a public site, accessibility, server security and
licences. Each one has a status, a way to check it, and a place on the roadmap when it is not yet met. The full table
is [`docs/compliance.md`](docs/compliance.md); in short:

- **Law and privacy:** privacy policy, terms and cookies text that match what the site does; a notice at every form;
  the account can be deleted; only the data that is needed; no third-party script, font or tracker without consent
  first; real business details before launch; the minimum age is stated.
- **Honesty:** no fake reviews, no claim the site cannot back, a refund policy before the first charge, affiliate
  links disclosed.
- **Payments:** a hosted checkout only; card details never reach our server or database.
- **Accessibility:** WCAG 2.1 AA at least (contrast, alt text, keyboard-only forms, clear button labels) and a
  published accessibility statement.
- **Server:** injection and XSS closed, HTTPS only, rate limits, no internal errors shown, sessions that end when
  unused, a confirmed address before anything opens, bots blocked at forms, automatic backups.
- **Licences:** fonts and icons only under an open licence and self-hosted; every dependency under an allow-listed
  licence (`pnpm licenses:check`); no copied code or images.

## Documents

`docs/` holds one file per area: [`compliance.md`](docs/compliance.md) (the iron rules),
[`roadmap.md`](docs/roadmap.md) (the stages and where the work stopped), [`legal.md`](docs/legal.md),
[`personal-data.md`](docs/personal-data.md), [`design.md`](docs/design.md), [`web.md`](docs/web.md),
[`database.md`](docs/database.md), and the rest as listed in [`CLAUDE.md`](CLAUDE.md).

## How work is done

`main` is production only and is never touched during development. Work happens on one branch per feature, cut from
`dev` and merged back by pull request. Every branch goes through `pnpm verify`, `/code-review` and `/security-review`
before it is pushed.
