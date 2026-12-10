#!/usr/bin/env bash
# A rehearsal of the whole stack on a machine with Docker (CI runs it on every change, `.github/workflows/ci.yml`). It runs the REAL files:
# deploy/compose.yaml (its hardening, health checks and order of start), with a database added by deploy/compose.rehearsal.yaml, and the
# real deploy/update.sh - with production settings and values that open nothing - and then the smoke test (`scripts/smoke.mjs`) against it.
# It shows what a unit test cannot: that the images have every file they need (the shared package, the pictures of the mails, the native
# password library), that they run read only with no capability, that the deploy step works on an EMPTY database, that the server refuses to
# start without the indexes and starts with them, that update.sh works, that the Caddyfile is valid and the gate holds.
#
#   bash deploy/rehearse.sh
#
# It needs ports 80 and 443 free, writes deploy/stack.env and deploy/api.env and removes them (it refuses to run where they exist: they would
# be a real server's), and removes everything it makes. Nothing in it is a secret: the keys are made on the spot or are AWS's documentation examples.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT/deploy"

for file in stack.env api.env .last-good; do
  [ ! -e "$file" ] || { echo "deploy/$file exists: this is a rehearsal and will not touch the files of a real deploy." >&2; exit 1; }
done

export COMPOSE_PROJECT_NAME=rehearsal
export COMPOSE_FILE="$ROOT/deploy/compose.yaml:$ROOT/deploy/compose.rehearsal.yaml"
IMAGE_TAG="$(git -C "$ROOT" rev-parse --short=12 HEAD)"
export IMAGE_TAG
GATE_USER="rehearsal"
GATE_PASSWORD="rehearsal-$(head -c 12 /dev/urandom | base64 | tr -dc 'A-Za-z0-9')"
LOG_FILE="$(mktemp)"
CA_FILE="$(mktemp)"
compose() { docker compose --env-file stack.env "$@"; }

cleanup() {
  compose down --volumes --remove-orphans >/dev/null 2>&1 || true
  rm -f stack.env api.env .last-good "$LOG_FILE" "$CA_FILE"
}
trap cleanup EXIT

fail() {
  echo "REHEARSAL FAILED: $1" >&2
  compose ps --all >&2 || true
  compose logs --tail 40 >&2 || true
  exit 1
}

# Waits up to $2 seconds for the command $1 to succeed.
wait_for() {
  local what="$1" seconds="$2"
  shift 2
  for _ in $(seq 1 "$seconds"); do
    if "$@" >/dev/null 2>&1; then return 0; fi
    sleep 1
  done
  fail "$what did not happen in ${seconds}s"
}

HASH="$(docker run --rm caddy:2-alpine caddy hash-password --plaintext "$GATE_PASSWORD")"
cat > stack.env <<EOF
SITE_ADDRESS=localhost
ACME_EMAIL=rehearsal@example.test
GATE_USER=$GATE_USER
GATE_PASSWORD_HASH='$HASH'
EOF
cat > api.env <<EOF
NODE_ENV=production
PORT=3000
LOG_LEVEL=info
CORS_ORIGINS=https://localhost
WEB_APP_URL=https://localhost
MONGODB_URI=mongodb://mongo:27017/rehearsal
ENCRYPTION_KEY=$(head -c 32 /dev/urandom | base64 -w0)
JWT_SECRET=$(head -c 48 /dev/urandom | base64 -w0)
GOOGLE_CLIENT_ID=rehearsal
GOOGLE_CLIENT_SECRET=rehearsal
GOOGLE_REDIRECT_URI=https://localhost/api/auth/google/callback
TRUST_PROXY_HOPS=1
TRADINGVIEW_WEBHOOK_IPS=52.89.214.238,34.212.75.30,54.218.53.128,52.32.178.7
BINANCE_NETWORK=testnet
ALLOW_TESTNET_IN_PRODUCTION=true
MAIL_FROM=no-reply@example.test
SES_REGION=eu-central-1
SES_ACCESS_KEY_ID=AKIAIOSFODNN7EXAMPLE
SES_SECRET_ACCESS_KEY=wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY
# Cloudflare's own published dummy pair for Turnstile: it passes every proof and opens nothing (docs/bot-check.md). Nothing in the smoke test posts a form.
TURNSTILE_SITE_KEY=1x00000000000000000000AA
TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA
# Settings that open nothing (AWS's own documentation example key, a bucket that does not exist, the public half of an age pair whose private half was
# thrown away): the rehearsal only has to boot, and a copy it tries to make is refused by AWS (docs/database.md, "Backups"). The key is checked at boot.
BACKUP_S3_BUCKET=rehearsal-no-such-bucket
BACKUP_S3_REGION=eu-central-1
BACKUP_ACCESS_KEY_ID=AKIAIOSFODNN7EXAMPLE
BACKUP_SECRET_ACCESS_KEY=wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY
BACKUP_AGE_RECIPIENT=age12lxngk4tgpl4g7m0rkrn0ggntcq9tr7u3rv548udec8vnz9gz5ts8002nu
EOF

echo "== The compose files, merged, and the images"
compose config --quiet || fail "the compose files do not make a valid stack"
compose build || fail "the images did not build"

echo "== A database with nothing in it"
compose up -d --wait mongo || fail "Mongo did not become healthy"

echo "== The server refuses to start without the indexes"
if compose run --rm --no-deps -T api node apps/api/dist/server.js > "$LOG_FILE" 2>&1; then
  fail "the server started on a database with no indexes"
fi
grep -q "Indexes are missing" "$LOG_FILE" || { cat "$LOG_FILE" >&2; fail "the server stopped, but not for the indexes"; }

echo "== deploy/update.sh: the index step, the start, the wait for healthy"
bash "$ROOT/deploy/update.sh" || fail "update.sh failed"
[ "$(cat .last-good)" = "$IMAGE_TAG" ] || fail "update.sh did not record the deploy it made"

echo "== The index step is safe to run again, and compose.sh reaches the stack"
bash "$ROOT/deploy/compose.sh" run --rm --no-deps -T api node apps/api/dist/scripts/db-indexes.js > "$LOG_FILE" 2>&1 \
  || { cat "$LOG_FILE" >&2; fail "the index step failed the second time"; }

echo "== The worker really started (update.sh already waited for its health check; the log says which markets it serves)"
worker_id="$(compose ps -q worker)"
wait_for "the worker starting" 60 bash -c 'docker logs "$0" 2>&1 | grep -q "Worker started"' "$worker_id"

echo "== What runs is as hardened as the file says"
for service in api worker caddy; do
  id="$(compose ps -q "$service")"
  [ "$(docker inspect --format '{{.HostConfig.ReadonlyRootfs}}' "$id")" = "true" ] || fail "the file system of $service is not read only"
done
api_id="$(compose ps -q api)"
[ "$(docker inspect --format '{{.Config.User}}' "$api_id")" = "node" ] || fail "the API does not run as the node user"
[ -z "$(docker inspect --format '{{json .NetworkSettings.Ports}}' "$api_id" | grep -o '"HostPort"' || true)" ] || fail "the API publishes a port"

echo "== Caddy in front"
wait_for "Caddy's certificate authority" 60 compose exec -T caddy test -f /data/caddy/pki/authorities/local/root.crt
# For `localhost` Caddy is its own certificate authority. Its root is taken out of the container and trusted by name - the certificate is
# checked like any other, and no check is switched off.
compose cp caddy:/data/caddy/pki/authorities/local/root.crt "$CA_FILE" >/dev/null
wait_for "Caddy answering" 60 curl -sS --cacert "$CA_FILE" -o /dev/null https://localhost/

echo "== The smoke test, from outside"
NODE_EXTRA_CA_CERTS="$CA_FILE" SMOKE_GATE_USER="$GATE_USER" SMOKE_GATE_PASSWORD="$GATE_PASSWORD" \
  node "$ROOT/scripts/smoke.mjs" https://localhost || fail "the smoke test failed"

echo "== The rehearsal passed"
