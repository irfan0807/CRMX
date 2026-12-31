#!/usr/bin/env bash
# Onboarding test: four customer companies set up by the platform owner, each bringing its people
# in a different way (Excel, SAP SuccessFactors, Salesforce, by hand), plus the platform owner's
# controls. SAP and Salesforce are local stand-ins that follow the vendors' documented APIs.
# Needs: Docker (or a local mongod on 27017), Node 20+, and `pnpm install && pnpm build` done once.
set -euo pipefail
cd "$(dirname "$0")/.."
DB=${SIM_DB:-crmx_import}
OUT=simulation/results/import
export MONGODB_URI="mongodb://127.0.0.1:27017/$DB"
export SIM_MONGODB_URI="$MONGODB_URI"
export JWT_SECRET=sim-only-jwt-secret-not-for-production
export ENCRYPTION_KEY=sim-only-encryption-key-32chars!!
export AI_SERVICE_URL=http://127.0.0.1:8001
export AI_SERVICE_KEY=sim-only-internal-key
export LOG_LEVEL=${LOG_LEVEL:-warn}
export CRMX_PLATFORM_EMAIL=${CRMX_PLATFORM_EMAIL:-admin@demo.crmx.com}
export CRMX_PLATFORM_PASSWORD=${CRMX_PLATFORM_PASSWORD:-"$(node -e "console.log(require('crypto').randomBytes(12).toString('base64url'))")a1!A"}
export SEED_ADMIN_PASSWORD=$CRMX_PLATFORM_PASSWORD
# Fresh logins for the SAP and Salesforce stand-ins on every run
export MOCK_SF_COMPANY=SUPERMOLOGYP MOCK_SF_USER=crmx_api MOCK_SFDC_CLIENT=kairos.connected.app
export MOCK_SF_SECRET=$(node -e "console.log(require('crypto').randomBytes(12).toString('base64url'))")
export MOCK_SFDC_SECRET=$(node -e "console.log(require('crypto').randomBytes(12).toString('base64url'))")
export CRMX_API=http://127.0.0.1:4002/api/v1 MOCK_URL=http://127.0.0.1:8100

if ! (echo > /dev/tcp/127.0.0.1/27017) 2>/dev/null; then
  docker run -d --rm --name sim-mongo -p 127.0.0.1:27017:27017 mongo:7 >/dev/null
  sleep 5
fi
node -e "const m=require('$PWD/packages/database/node_modules/mongoose');m.connect(process.env.MONGODB_URI).then(()=>m.connection.dropDatabase()).then(()=>m.disconnect())"
pnpm --filter @super-crm/database seed >/tmp/sim-import-seed.log 2>&1
for c in supermology kairos; do [ -f simulation/data/$c.json ] || node simulation/generate-company.mjs --company $c; done

rm -rf "$OUT"; mkdir -p "$OUT"
node simulation/lib/hr-systems-mock.mjs 8100 >"$OUT/hr-systems.log" 2>&1 & MOCK=$!
UPLOAD_DIR=$(mktemp -d) NODE_ENV=test PORT=4002 node apps/api/dist/index.js >"$OUT/api.log" 2>&1 & API=$!
trap 'kill $MOCK $API 2>/dev/null || true' EXIT
for i in $(seq 1 30); do curl -sf http://127.0.0.1:4002/health >/dev/null && curl -sf http://127.0.0.1:8100/health >/dev/null && break; sleep 1; done
node simulation/import-test.mjs | tee "$OUT/run.log"
