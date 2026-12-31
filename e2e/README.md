# CRMX end-to-end tests (Playwright)

Browser tests for the web app (port 3001) against the real API (port 4000) and AI service (port 8001), on a throwaway local MongoDB.

## Run

```bash
# 1. local MongoDB (never point this at Atlas)
docker run -d --name crmx-mongo -p 27017:27017 mongo:7

# 2. seed + start the stack (from the repo root)
export MONGODB_URI=mongodb://127.0.0.1:27017/crmx_e2e JWT_SECRET=e2e ENCRYPTION_KEY=e2e-32-char-encryption-key-xxxxx
export AI_SERVICE_KEY=e2e-internal-key INTERNAL_API_KEY=e2e-internal-key
export SEED_ADMIN_PASSWORD="$(openssl rand -hex 10)Aa1!" && export E2E_ADMIN_PASSWORD=$SEED_ADMIN_PASSWORD
pnpm install && pnpm build && pnpm db:seed
CORS_ORIGINS=http://localhost:3001 AI_SERVICE_URL=http://localhost:8001 NODE_ENV=test pnpm --filter @super-crm/api dev &
python e2e/tools/ai_mock_server.py apps/ai-service 8001 &   # canned answers, no OpenAI key needed
pnpm --filter @super-crm/web start &

# 3. tests
cd e2e && npm install && npx playwright install chromium && npx playwright test
```

Start each run from a fresh database (drop `crmx_e2e`, then seed), because the seed does not clear old data and the clock-in test fails if the admin already clocked in today.

`NODE_ENV=test` turns off the API rate limiter, which otherwise locks the test user out after a few pages.

## Extra checks

- `python tools/contract_check.py <repo root>`: lists every web-client API call that has no matching API route.
- `tools/ai_mock_server.py` + `tools/ai_live_smoke.py`: run the AI service with the LLM replaced by a canned reply and call every POST endpoint, so AI flows can be tested without an OpenAI/Anthropic key.
