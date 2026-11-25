# syntax=docker/dockerfile:1
#
# The site as two images (docs/deploy.md): `api` runs both the API and the worker (the command differs), `caddy` serves the web build and
# stands in front of the API. Built from the repository root: `docker build -f deploy/Dockerfile --target api .`
#
# The base image is a floating tag on purpose until a digest is chosen on the machine that builds it (docs/deploy.md, "Pinning").

# ---- build: everything, compiled. Nothing of this stage reaches an image but the compiled output.
FROM node:22-bookworm-slim AS build
# `mongodb-memory-server` (tests only) downloads a mongod when it is installed; the image never runs a test.
ENV MONGOMS_DISABLE_POSTINSTALL=1 CI=true
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile
COPY tsconfig.base.json ./
COPY packages packages
COPY apps apps
RUN pnpm --filter @app/shared build \
 && pnpm --filter @app/api build \
 && pnpm --filter @app/web build

# ---- api: the API and the worker. Production dependencies of the API only, the compiled code, and the pictures of the mails.
FROM node:22-bookworm-slim AS api
ENV NODE_ENV=production
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --prod --filter "@app/api..."
COPY --from=build /app/packages/shared/dist packages/shared/dist
COPY --from=build /app/apps/api/dist apps/api/dist
COPY --from=build /app/apps/api/assets apps/api/assets
# Not root: the process needs to read its files and to talk to the network, and nothing else.
USER node
CMD ["node", "apps/api/dist/server.js"]

# ---- caddy: HTTPS, the gate, the security headers, the web build, and the proxy to the API.
FROM caddy:2-alpine AS caddy
COPY deploy/caddy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/apps/web/dist /srv
