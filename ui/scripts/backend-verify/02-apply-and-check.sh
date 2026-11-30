#!/bin/bash
# Applies docs/handoff/backend/migration.sql as a new migration on top of the baseline scratch DB and checks:
#   1. it applies through the real `prisma migrate deploy`;
#   2. the resulting DB matches the proposed schema.prisma EXACTLY as well as the baseline matched the original
#      (i.e. the only drift left is the pre-existing raw indexes Prisma cannot model);
#   3. re-running the SQL is a no-op;
#   4. existing rows survive untouched (sessions get kind='web');
#   5. the statement list contains no destructive keyword.
source "$(dirname "$0")/lib.sh"
HERE="$(cd "$(dirname "$0")/../.." && pwd)"
SQL="$HERE/docs/handoff/backend/migration.sql"
cd "$SCRATCH"; guard

echo "== 5. destructive-statement scan"
if grep -nEi '^\s*(DROP|TRUNCATE|DELETE|UPDATE)\b|ALTER\s+COLUMN|RENAME|SET\s+NOT\s+NULL' <(grep -v '^\s*--' "$SQL"); then
  echo "FAIL: destructive statement in migration"; exit 1
fi
echo "ok (none)"

echo "== seed existing rows before migrating"
psql_scratch -qtAc "INSERT INTO users (id,email,name,updated_at) VALUES ('11111111-1111-4111-8111-111111111111','seed@example.test','Seed',now()) ON CONFLICT DO NOTHING" 2>&1 | tail -1
psql_scratch -qtAc "INSERT INTO sessions (id,session_token,user_id,expires,updated_at) VALUES ('22222222-2222-4222-8222-222222222222','hash-of-cookie-token','11111111-1111-4111-8111-111111111111',now()+interval '30 days',now()) ON CONFLICT DO NOTHING" 2>&1 | tail -1

# The baseline has drift vs schema.prisma that predates this work (raw HNSW/tsvector indexes Prisma cannot model).
# Capture it from this very database so the check does not depend on a hand-written list.
"$PRISMA" migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel "$SCRATCH/prisma-base/schema.prisma" --script 2>&1 | grep -v '^$' | sort > "$SCRATCH/drift.before"
echo "baseline drift lines (pre-existing, not mine): $(wc -l < "$SCRATCH/drift.before" | tr -d ' ')"

echo "== 1. migrate deploy"
NEW="$SCRATCH/prisma-base/migrations/20261020000001_native_clients"
rm -rf "$NEW"; mkdir -p "$NEW"; cp "$SQL" "$NEW/migration.sql"
"$PRISMA" migrate deploy --schema "$SCRATCH/prisma-base/schema.prisma" 2>&1 | grep -E "applied|Applying|error|Error|No pending" | head

echo "== 2. drift vs proposed schema must equal the pre-existing drift"
"$PRISMA" migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel "$SCRATCH/schema.proposed.prisma" --script 2>&1 | grep -v '^$' | sort > "$SCRATCH/drift.after"
if diff "$SCRATCH/drift.before" "$SCRATCH/drift.after"; then echo "ok: drift after == drift before (my objects match the proposed Prisma schema exactly)"; else echo "FAIL: migration introduced or hides drift (above)"; exit 1; fi

echo "== 3. idempotent re-run (twice)"
psql_scratch -q -f "$SQL" 2>&1 | grep -iE "error" && { echo "FAIL"; exit 1; }
psql_scratch -q -f "$SQL" 2>&1 | grep -iE "error" && { echo "FAIL"; exit 1; }
echo "ok"

echo "== 4. existing rows unchanged"
psql_scratch -tAc "SELECT 'session kind=' || kind || ', device_name=' || coalesce(device_name,'NULL') || ', cookie hash intact=' || (session_token='hash-of-cookie-token') FROM sessions WHERE id='22222222-2222-4222-8222-222222222222'"
psql_scratch -tAc "SELECT 'sessions with kind != web: ' || count(*) FROM sessions WHERE kind <> 'web'"
