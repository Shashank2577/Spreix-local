#!/bin/bash
# Prints the SQL Prisma would need to turn the scratch DB into the given schema.prisma (empty output = no drift).
# usage: SPREIX_SCRATCH=... diff-vs-schema.sh <path/to/schema.prisma>
source "$(dirname "$0")/lib.sh"
cd "$SCRATCH"; guard
"$PRISMA" migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel "${1:?schema path}" --script 2>&1 | grep -v '^$'
