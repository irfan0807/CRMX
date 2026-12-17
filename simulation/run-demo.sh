#!/usr/bin/env bash
# A local demo of CRMX as a SaaS: the platform owner, Supermology (658 staff) and Kairos Logistics
# (270 staff), with about three months of attendance, leave, payroll and reviews made by the
# two-company simulation. Open http://localhost:3001 and sign in with the logins printed at the end.
# Needs: Docker (or a local mongod on 27017), Node 20+, pnpm, and `pnpm install && pnpm build` done once.
# The first run takes about 8 minutes to build the data; later runs reuse it (DEMO_FRESH=1 rebuilds).
set -euo pipefail
cd "$(dirname "$0")/.."
export SIM_DB=${SIM_DB:-crmx_demo}
export MONGODB_URI="mongodb://127.0.0.1:27017/$SIM_DB"
export CRMX_PLATFORM_EMAIL=${CRMX_PLATFORM_EMAIL:-admin@demo.crmx.com}

if ! (echo > /dev/tcp/127.0.0.1/27017) 2>/dev/null; then
  docker run -d --rm --name sim-mongo -p 127.0.0.1:27017:27017 mongo:7 >/dev/null
  sleep 5
fi
have=$(node -e "const m=require('$PWD/packages/database/node_modules/mongoose');m.connect(process.env.MONGODB_URI).then(()=>m.connection.db.collection('tenants').countDocuments({name:/Kairos/})).then(n=>{console.log(n);return m.disconnect()})")
if [ "${DEMO_FRESH:-}" = 1 ] || [ "$have" = 0 ]; then
  echo "Building the demo data (about 8 minutes)..."
  SIM_ROOT=simulation/results/demo SKIP_PROBES=1 bash simulation/run-two-tenant.sh
fi

node simulation/demo-logins.mjs

export JWT_SECRET=demo-only-jwt-secret-not-for-production
export ENCRYPTION_KEY=sim-only-encryption-key-32chars!!
export LOG_LEVEL=warn
PORT=4000 node apps/api/dist/index.js > /tmp/crmx-demo-api.log 2>&1 & API=$!
trap 'kill $API 2>/dev/null || true' EXIT
for i in $(seq 1 30); do curl -sf http://127.0.0.1:4000/health >/dev/null && break; sleep 1; done
echo
echo "CRMX demo: open http://localhost:3001 (API on 4000). Press Ctrl+C to stop."
NEXT_PUBLIC_API_URL=http://localhost:4000 pnpm --filter @super-crm/web start
