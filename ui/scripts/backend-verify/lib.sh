#!/bin/bash
# Shared guards for verifying backend specs against the main repo WITHOUT touching it or any real database.
# The main repo's services/web/.env points at a real remote database, so:
#   - Prisma is only ever run from a scratch directory that has no .env;
#   - DATABASE_URL is set explicitly and must be the local scratch Postgres, or everything aborts.
set -euo pipefail

MAIN_WEB="${SPREIX_MAIN_WEB:-/Users/shashanksaxena/Documents/Personal/Code/spreix-notetaker/services/web}"
SCRATCH="${SPREIX_SCRATCH:?set SPREIX_SCRATCH to a scratch directory outside both repos}"
PG_PORT="${SPREIX_PG_PORT:-55432}"
PRISMA="$MAIN_WEB/node_modules/.bin/prisma"

export DATABASE_URL="postgresql://postgres@127.0.0.1:${PG_PORT}/spreix_scratch"

guard() {
  if [[ "$DATABASE_URL" != *"127.0.0.1:${PG_PORT}/spreix_scratch" ]]; then
    echo "REFUSING: DATABASE_URL is not the local scratch database" >&2; exit 1
  fi
  if [[ "$PWD" == "$MAIN_WEB"* ]]; then
    echo "REFUSING: never run from inside the main repo (its .env targets a real database)" >&2; exit 1
  fi
  if [[ -e "$PWD/.env" ]]; then
    echo "REFUSING: $PWD contains a .env that Prisma would load" >&2; exit 1
  fi
}

psql_scratch() { psql -h 127.0.0.1 -p "$PG_PORT" -U postgres -d spreix_scratch -v ON_ERROR_STOP=1 "$@"; }
