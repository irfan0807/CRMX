#!/usr/bin/env bash
# CRMX as a SaaS with two customers at once: the platform owner onboards Supermology (640 staff,
# 5-day week, Bengaluru) and Kairos Logistics (260 staff, 6-day week, Chennai), both run their
# daily work side by side on one API and one database, their 9:30 AM sign-in rushes hit together,
# and then the cross-company probes look for anything that leaks or bleeds between them.
# Needs: Docker (or a local mongod on 27017), Node 20+, pnpm, and `pnpm install && pnpm build` done once.
set -euo pipefail
cd "$(dirname "$0")/.."
DB=${SIM_DB:-crmx_two_tenant}
ROOT=${SIM_ROOT:-simulation/results/two-tenant}
REL=${ROOT#simulation/}
export MONGODB_URI="mongodb://127.0.0.1:27017/$DB"
export SIM_MONGODB_URI="$MONGODB_URI"
export JWT_SECRET=sim-only-jwt-secret-not-for-production
export ENCRYPTION_KEY=sim-only-encryption-key-32chars!!
export AI_SERVICE_URL=http://127.0.0.1:8001
export AI_SERVICE_KEY=sim-only-internal-key
export AI_MOCK_KEY=$AI_SERVICE_KEY
export LOG_LEVEL=${LOG_LEVEL:-warn}
export CRMX_PLATFORM_EMAIL=${CRMX_PLATFORM_EMAIL:-admin@demo.crmx.com}
# The platform owner that the local seed creates, with a fresh password on every run.
export CRMX_PLATFORM_PASSWORD=${CRMX_PLATFORM_PASSWORD:-"$(node -e "console.log(require('crypto').randomBytes(12).toString('base64url'))")a1!A"}
export SEED_ADMIN_PASSWORD=$CRMX_PLATFORM_PASSWORD

if ! (echo > /dev/tcp/127.0.0.1/27017) 2>/dev/null; then
  docker run -d --rm --name sim-mongo -p 127.0.0.1:27017:27017 mongo:7 >/dev/null
  sleep 5
fi
node -e "const m=require('$PWD/packages/database/node_modules/mongoose');m.connect(process.env.MONGODB_URI).then(()=>m.connection.dropDatabase()).then(()=>m.disconnect())"
pnpm --filter @super-crm/database seed >/tmp/sim-seed.log 2>&1

rm -rf "$ROOT"; mkdir -p "$ROOT/supermology" "$ROOT/kairos" "$ROOT/barrier"
node simulation/lib/ai-mock.mjs 8001 >"$ROOT/ai-mock.log" 2>&1 & AI=$!
NODE_ENV=test PORT=4000 node apps/api/dist/index.js >"$ROOT/api.log" 2>&1 & API=$!
NODE_ENV=production PORT=4001 node apps/api/dist/index.js >"$ROOT/api-limited.log" 2>&1 & API2=$!
trap 'kill $AI $API $API2 2>/dev/null || true' EXIT
for i in $(seq 1 30); do curl -sf http://127.0.0.1:4000/health >/dev/null && curl -sf http://127.0.0.1:4001/health >/dev/null && break; sleep 1; done

for c in supermology kairos; do [ -f simulation/data/$c.json ] || node simulation/generate-company.mjs --company $c; done

export SIM_RUSH_BARRIER="$PWD/$ROOT/barrier" SIM_RUSH_PARTIES=2
SIM_COMPANY=supermology SIM_RESULTS=$REL/supermology CRMX_API_LIMITED=http://127.0.0.1:4001/api/v1 \
  node simulation/simulate.mjs >"$ROOT/supermology/simulate.log" 2>&1 & S1=$!
SIM_COMPANY=kairos SIM_RESULTS=$REL/kairos node simulation/simulate.mjs >"$ROOT/kairos/simulate.log" 2>&1 & S2=$!
rc=0; wait $S1 || rc=$?; wait $S2 || rc=$?
[ $rc -eq 0 ] || { echo "a simulation failed, see $ROOT/*/simulate.log"; exit $rc; }

# The demo only needs the two companies at work, not the checks that follow.
[ "${SKIP_PROBES:-}" = 1 ] && exit 0
SIM_COMPANY=supermology SIM_RESULTS=$REL/supermology node simulation/verify.mjs >"$ROOT/supermology/verify.log" 2>&1 || true
SIM_COMPANY=kairos SIM_RESULTS=$REL/kairos node simulation/verify.mjs >"$ROOT/kairos/verify.log" 2>&1 || true
SIM_RESULTS_ROOT=$ROOT node simulation/two-tenant-probes.mjs | tee "$ROOT/probes.log"
