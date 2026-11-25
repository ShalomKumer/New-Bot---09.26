#!/usr/bin/env bash
# `docker compose` for the stack that is deployed on this machine (docs/deploy.md): the same files, the same stack.env, and the tag of the
# last good deploy - so the commands the operator types (logs, ps, the first admin, a restore check) need no variable set by hand.
#
#   bash deploy/compose.sh logs -f api
#   bash deploy/compose.sh run --rm --no-deps api node apps/api/dist/scripts/grant-admin.js <email>
#
# The compose file refuses to start without IMAGE_TAG, so a bare `docker compose` from a fresh shell stops at once; this is the way in.
set -euo pipefail
cd "$(dirname "$0")"

[ -f .last-good ] || {
  echo "No deploy has finished yet (deploy/.last-good is missing): run deploy/update.sh first." >&2
  exit 1
}

IMAGE_TAG="$(cat .last-good)" exec docker compose --env-file stack.env "$@"
