#!/bin/bash
# Builds a production-equivalent scratch schema by applying ALL existing migrations from a COPY of the main repo's prisma dir.
source "$(dirname "$0")/lib.sh"
cd "$SCRATCH"; guard
psql -h 127.0.0.1 -p "$PG_PORT" -U postgres -d postgres -tAc "DROP DATABASE IF EXISTS spreix_scratch" >/dev/null
psql -h 127.0.0.1 -p "$PG_PORT" -U postgres -d postgres -tAc "CREATE DATABASE spreix_scratch" >/dev/null
rm -rf "$SCRATCH/prisma-base" && cp -R "$MAIN_WEB/prisma" "$SCRATCH/prisma-base"
# The main repo's working tree has untracked CLAUDE.md-only directories where old migrations were replaced by a
# baseline (git commit 5e16289); Prisma refuses a migration directory without migration.sql, so drop those in the COPY.
for d in "$SCRATCH"/prisma-base/migrations/*/; do [ -f "$d/migration.sql" ] || rm -rf "$d"; done
"$PRISMA" migrate deploy --schema "$SCRATCH/prisma-base/schema.prisma" 2>&1 | tail -4
echo "tables: $(psql_scratch -tAc "select count(*) from information_schema.tables where table_schema='public'")"
