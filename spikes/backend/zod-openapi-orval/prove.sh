#!/bin/sh
# 1. committed openapi.json + client match a fresh generation, 2. types, 3. runtime.
set -eu

mkdir -p /tmp/committed
cp openapi.json packages/shared/src/api/generated.ts /tmp/committed/
npm run generate
diff -u /tmp/committed/openapi.json openapi.json
diff -u /tmp/committed/generated.ts packages/shared/src/api/generated.ts
echo "ok - committed openapi.json and generated client are up to date"

npm run typecheck -w @area/shared
echo "ok - tsc --noEmit (success + error types, every @ts-expect-error fires)"

npm run prove -w @area/shared
