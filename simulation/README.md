# Supermology simulation

Plays out a 640-person Indian company (Supermology Pvt Ltd) using CRMX through the API from 1 Oct to
16 Dec 2026, then checks CRMX's numbers against what they should be. Findings: `FINDINGS.md`.

```
pnpm install && pnpm build          # once
./simulation/run-local.sh           # fresh local DB, seed, mock AI, two API processes, simulate, verify
```

- `generate-supermology.mjs [--size 640] [--seed N]` makes `data/supermology.json` (people, leave plans,
  attendance, reviews, joiners, exits, moves, pay revisions, opening balances). Same seed, same company.
- `simulate.mjs` replays it through the API (`CRMX_API`, default `http://127.0.0.1:4000/api/v1`), including
  a 9:30 AM sign-in rush and permission and tenant-isolation probes. It only runs against a local database.
- `verify.mjs` compares headcount, leave days and balances, attendance, payroll and dashboards with the
  expected values in `lib/expected.mjs`, and writes `results/report.md` and `results/report.json`.
- `lib/ai-mock.mjs` stands in for the AI service with canned answers.
