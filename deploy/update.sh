#!/usr/bin/env bash
# Deploys the commit that is checked out on this machine (docs/deploy.md, "Updating"):
#   1. builds the images, tagged with the commit;
#   2. runs the index step against the database - the API and the worker refuse to start without the indexes. A release that adds a field an
#      index reads says so in docs/deploy.md ("Updating") and is deployed with STOP_BEFORE_INDEX=1: the API and the worker are then stopped after the
#      build and just before this step, so the old code, which does not know the field, is not writing while it is made;
#   3. starts the stack and waits until every service is healthy;
#   4. when it does not become healthy, starts the images of the last good deploy again and exits with a failure.
# Needs Docker with Compose, and the two files stack.env and api.env made from their examples. Run it from anywhere.
set -euo pipefail
cd "$(dirname "$0")"

[ -f stack.env ] || { echo "stack.env is missing: copy stack.env.example and fill it in." >&2; exit 1; }
[ -f api.env ] || { echo "api.env is missing: copy api.env.example and fill it in." >&2; exit 1; }
# A hidden character in a setting (a direction mark typed on a Hebrew keyboard) cannot be seen and costs a deploy, or a certificate: refuse it first.
bash check-env.sh
if [ -n "$(git status --porcelain)" ]; then
  echo "The working tree is not clean: deploy a commit, not a state of the files." >&2
  exit 1
fi

TAG="$(git rev-parse --short=12 HEAD)"
compose() { docker compose --env-file stack.env "$@"; }
export IMAGE_TAG="$TAG"

echo "== Building $TAG"
compose build

if [ "${STOP_BEFORE_INDEX:-0}" = "1" ]; then
  echo "== Stopping the API and the worker (STOP_BEFORE_INDEX=1): alerts that arrive until the stack is up again are lost"
  compose stop api worker
fi

echo "== Index step (the unique indexes keep a signal and an order written once)"
if ! compose run --rm --no-deps -T api node apps/api/dist/scripts/db-indexes.js; then
  echo "== The index step failed." >&2
  if [ "${STOP_BEFORE_INDEX:-0}" = "1" ]; then
    echo "== The API and the worker are STOPPED. Fix the cause and run this again. Starting the last good deploy by hand (bash deploy/compose.sh up -d) works only if the old indexes are all there: look at the output above first." >&2
  fi
  exit 1
fi

echo "== Starting"
if compose up -d --wait --wait-timeout 180; then
  echo "$TAG" > .last-good
  echo "== Deployed $TAG"
  exit 0
fi

echo "== The stack did not become healthy." >&2
if [ -f .last-good ]; then
  PREVIOUS="$(cat .last-good)"
  echo "== Going back to $PREVIOUS" >&2
  # The index step above made the NEW code's indexes and dropped what the new code no longer declares; the old code refuses to start without
  # its own, so the old image puts them back first (the same step, run by the image that is about to start).
  IMAGE_TAG="$PREVIOUS" compose run --rm --no-deps -T api node apps/api/dist/scripts/db-indexes.js \
    || echo "== The old index step failed; the last good deploy may not start." >&2
  IMAGE_TAG="$PREVIOUS" compose up -d --wait --wait-timeout 180 || echo "== The last good deploy did not start either." >&2
else
  echo "== There is no earlier deploy to go back to." >&2
fi
exit 1
