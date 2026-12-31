#!/usr/bin/env bash
# Runs the whole Supermology simulation on this machine against a throwaway local MongoDB.
# Needs: Docker (or a local mongod on 27017), Node 20+, pnpm, and `pnpm install && pnpm build` done once.
set -euo pipefail
cd "$(dirname "$0")/.."
DB=${SIM_DB:-crmx_sim}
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
# fresh database every run
node -e "const m=require('$PWD/packages/database/node_modules/mongoose');m.connect(process.env.MONGODB_URI).then(()=>m.connection.dropDatabase()).then(()=>m.disconnect())"
pnpm --filter @super-crm/database seed >/tmp/sim-seed.log 2>&1

mkdir -p simulation/results
node simulation/lib/ai-mock.mjs 8001 >simulation/results/ai-mock.log 2>&1 & AI=$!
# main API: rate limits off (NODE_ENV=test) so one machine can play 650 people
NODE_ENV=test PORT=4000 node apps/api/dist/index.js >simulation/results/api.log 2>&1 & API=$!
# second API with production rate limits, to see what one office IP experiences at sign-in
NODE_ENV=production PORT=4001 node apps/api/dist/index.js >simulation/results/api-limited.log 2>&1 & API2=$!
trap 'kill $AI $API $API2 2>/dev/null || true' EXIT
for i in $(seq 1 30); do curl -sf http://127.0.0.1:4000/health >/dev/null && curl -sf http://127.0.0.1:4001/health >/dev/null && break; sleep 1; done

[ -f simulation/data/supermology.json ] || node simulation/generate-supermology.mjs
CRMX_API_LIMITED=http://127.0.0.1:4001/api/v1 node simulation/simulate.mjs
node simulation/verify.mjs
