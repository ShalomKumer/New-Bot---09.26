#!/usr/bin/env bash
# A rehearsal of the whole stack on a machine with Docker (CI runs it on every change, `.github/workflows/ci.yml`): the images that
# deploy/Dockerfile makes are started the way deploy/compose.yaml starts them - Mongo, the API, the worker, Caddy in front - with
# production settings and values that open nothing, and the smoke test (`scripts/smoke.mjs`) is run against them. It shows what a
# unit test cannot: that the image has every file it needs (the shared package, the pictures of the mails, the native password
# library), that the deploy step works on an EMPTY database, that the server refuses to start without the indexes and does start
# with them, that the Caddyfile is valid and the gate holds.
#
#   docker build -f deploy/Dockerfile --target api -t trading-api:ci .
#   docker build -f deploy/Dockerfile --target caddy -t trading-caddy:ci .
#   bash deploy/rehearse.sh
#
# It needs ports 80 and 443 free, and it removes everything it makes. Nothing in it is a secret: the keys are made on the spot or are
# AWS's documentation examples.
set -euo pipefail
cd "$(dirname "$0")/.."

API_IMAGE="${API_IMAGE:-trading-api:ci}"
CADDY_IMAGE="${CADDY_IMAGE:-trading-caddy:ci}"
NET="rehearsal-$$"
GATE_USER="rehearsal"
GATE_PASSWORD="rehearsal-$(head -c 12 /dev/urandom | base64 | tr -dc 'A-Za-z0-9')"
ENV_FILE="$(mktemp)"
LOG_FILE="$(mktemp)"

cleanup() {
  docker rm -f rehearsal-api rehearsal-worker rehearsal-caddy rehearsal-mongo >/dev/null 2>&1 || true
  docker network rm "$NET" >/dev/null 2>&1 || true
  rm -f "$ENV_FILE" "$LOG_FILE"
}
trap cleanup EXIT

fail() {
  echo "REHEARSAL FAILED: $1" >&2
  for name in api worker caddy; do
    echo "--- the log of $name (last lines)" >&2
    docker logs --tail 40 "rehearsal-$name" 2>&1 >&2 || true
  done
  exit 1
}

cat > "$ENV_FILE" <<EOF
NODE_ENV=production
PORT=3000
LOG_LEVEL=info
CORS_ORIGINS=https://localhost
WEB_APP_URL=https://localhost
MONGODB_URI=mongodb://rehearsal-mongo:27017/rehearsal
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
EOF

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

echo "== A database with nothing in it"
docker network create "$NET" >/dev/null
docker run -d --name rehearsal-mongo --network "$NET" mongo:7 >/dev/null
wait_for "Mongo answering" 60 docker exec rehearsal-mongo mongosh --quiet --eval 'db.runCommand({ ping: 1 })'

echo "== The server refuses to start without the indexes"
if docker run --rm --network "$NET" --env-file "$ENV_FILE" "$API_IMAGE" node apps/api/dist/server.js > "$LOG_FILE" 2>&1; then
  fail "the server started on a database with no indexes"
fi
grep -q "Indexes are missing" "$LOG_FILE" || { cat "$LOG_FILE" >&2; fail "the server stopped, but not for the indexes"; }

echo "== The index step, twice (the second finds nothing to do)"
docker run --rm --network "$NET" --env-file "$ENV_FILE" "$API_IMAGE" node apps/api/dist/scripts/db-indexes.js > "$LOG_FILE" 2>&1 \
  || { cat "$LOG_FILE" >&2; fail "the index step failed on an empty database"; }
docker run --rm --network "$NET" --env-file "$ENV_FILE" "$API_IMAGE" node apps/api/dist/scripts/db-indexes.js > "$LOG_FILE" 2>&1 \
  || { cat "$LOG_FILE" >&2; fail "the index step failed the second time"; }

echo "== The API and the worker start"
docker run -d --name rehearsal-api --network "$NET" --network-alias api --env-file "$ENV_FILE" "$API_IMAGE" >/dev/null
wait_for "the API ready" 60 docker exec rehearsal-api node -e \
  "fetch('http://127.0.0.1:3000/health/ready').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
docker run -d --name rehearsal-worker --network "$NET" --env-file "$ENV_FILE" "$API_IMAGE" node apps/api/dist/worker.js >/dev/null
wait_for "the worker starting" 60 bash -c 'docker logs rehearsal-worker 2>&1 | grep -q "Worker started"'

echo "== Caddy in front"
HASH="$(docker run --rm caddy:2-alpine caddy hash-password --plaintext "$GATE_PASSWORD")"
caddy_env=(-e SITE_ADDRESS=localhost -e ACME_EMAIL=rehearsal@example.test -e "GATE_USER=$GATE_USER" -e "GATE_PASSWORD_HASH=$HASH")
docker run --rm "${caddy_env[@]}" "$CADDY_IMAGE" caddy validate --config /etc/caddy/Caddyfile >/dev/null 2>&1 \
  || fail "the Caddyfile is not valid"
docker run -d --name rehearsal-caddy --network "$NET" -p 80:80 -p 443:443 "${caddy_env[@]}" "$CADDY_IMAGE" >/dev/null
# For `localhost` Caddy is its own certificate authority. Its root is taken out of the container and trusted by name - the
# certificate is checked like any other, and no check is switched off.
CA_FILE="$(mktemp)"
trap 'cleanup; rm -f "$CA_FILE"' EXIT
wait_for "Caddy's certificate authority" 60 docker exec rehearsal-caddy test -f /data/caddy/pki/authorities/local/root.crt
docker cp rehearsal-caddy:/data/caddy/pki/authorities/local/root.crt "$CA_FILE" >/dev/null
wait_for "Caddy answering" 60 curl -sS --cacert "$CA_FILE" -o /dev/null https://localhost/

echo "== The smoke test, from outside"
NODE_EXTRA_CA_CERTS="$CA_FILE" SMOKE_GATE_USER="$GATE_USER" SMOKE_GATE_PASSWORD="$GATE_PASSWORD" \
  node scripts/smoke.mjs https://localhost || fail "the smoke test failed"

echo "== The rehearsal passed"
