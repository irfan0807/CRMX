# CRMX as a SaaS: two companies at once

Run on 17 Dec 2026 with `simulation/run-two-tenant.sh`. The platform owner (super admin) onboarded two customers on one CRMX API and one database, and both ran 11 weeks of daily work (1 Oct to 15 Dec) side by side, then a shared 9:30 AM sign-in rush, then 30 cross-company checks.

| | Supermology Pvt Ltd | Kairos Logistics Pvt Ltd |
|---|---|---|
| Plan | Enterprise, up to 2,000 staff | Professional, up to 300 staff |
| People | 640 at start, 18 joiners, 12 leavers | 260 at start, 10 joiners, 9 leavers |
| Base | Bengaluru (+ Pune, Hyderabad) | Chennai warehouses and fleet (+ Mumbai, Kolkata, Hyderabad) |
| Working week | 5 days | 6 days (Sunday off) |
| Pay day | 30th | 7th |
| Casual leave | 12 days | 8 days, at most 2 in a row |
| Requests made | 23,996 | 11,669 |
| Server errors | 0 | 0 |

## What held up

- **No data crossed between the companies.** Every list, report, dashboard, search, audit log, holiday calendar and approval queue was checked for any record of the other company, for admins and for ordinary staff: nothing came through (25 screens for admins, 9 for staff, both ways). Opening or editing the other company's employee, user, department, payslip, leave request, review or company profile by its id was refused or came back empty, and nothing changed.
- **Each company's own checks all passed** (18 of 18 each): head count, moves, leavers locked out, leave days counted on each company's own week and holidays, balances, no double approvals, every payslip paid with the right income tax (1,292 Supermology payslips, 527 Kairos payslips).
- **Settings stay with their company.** Supermology kept a 5-day week and pay day 30 while Kairos ran a 6-day week and pay day 7. Same leave codes, different rules (casual leave 12 vs 8 days). Kairos's own holiday never showed in Supermology's calendar, and Kairos changing its settings left Supermology's untouched.
- **Mixed links are mostly refused.** A Kairos admin could not put a Kairos employee under a Supermology manager or department, or make a salary record, payslip or tax opening for a Supermology employee.
- **A company admin cannot see the customer list**, and switching one company off didn't affect the other.

## What broke

Ranked by harm to the customer.

1. **Switching a company off does nothing.** With Kairos marked inactive and its subscription cancelled, its open sessions kept working and its staff could still sign in. Neither sign-in nor each request looks at whether the company is active or paid up.
2. **The super admin can't change a customer's plan or status.** Upgrading Kairos to Enterprise, raising its limit to 500, or marking it unpaid through the API answered "OK" but changed nothing: the update only accepts name, logo, domain, settings and billing details. There is also no screen for the super admin at all; everything is by API.
3. **Plan limits aren't enforced.** Kairos's plan allows 300 staff; HR hired 44 more and CRMX accepted all of them (305 current staff). Only the number of admins is checked.
4. **Strangers can join a company's sign-up queue.** The public sign-up accepts any company's id, so someone with a Gmail address added themselves to Kairos's approval queue. The id shows up in many places (links, API answers), so this invites spam and social engineering of HR.
5. **One person in two companies can only reach one of them.** A payroll consultant made admin in both companies (allowed, with separate passwords) could sign in to Supermology but got "wrong password" for Kairos: sign-in picks whichever account it finds first, and the web sign-in page has no way to choose the company. It works only when the company is named, which the page never does.
6. **Stray records pointing at the other company.** A Kairos admin could save attendance and an opening leave balance for a Supermology employee's id. Supermology never saw them (they are filed under Kairos), but Kairos's own reports now hold rows for someone who isn't on its staff.
7. **The super admin's head count includes people who left** (658 listed vs 646 current for Supermology, 270 vs 261 for Kairos), so billing by head count would overcharge.
8. **A busy neighbour slows sign-in.** With both companies' 907 people signing in at 9:30 together, sign-in p95 was about 14.7 s for both (everyone clocked in within 67 s). Supermology alone was 8.9 s in the last round. Password checking is CPU-bound on one server, so one big customer's rush slows every other customer; more API instances behind the load balancer fix this, not code.

## After the fixes

Rerun on 17 Dec 2026 on branch `claude/super-admin-and-import`: 33 of 33 cross-company checks hold, 18 of 18 own checks for each company, 0 server errors (23,996 Supermology and 11,669 Kairos requests).

1. **Switching a company off now works.** Sign-in and every request check that the company is active and paid up; switching Kairos off ended its open sessions at once and switching it back on restored access. The platform owner can't switch off their own company.
2. **The super admin controls plan, status and limits.** Plan, status, staff limit and admin limit change through the API and the new Companies screen. Lowering a limit below the current head count needs a deliberate "save anyway". Each change is in the audit log, and a company admin trying it gets refused.
3. **Plan limits are enforced** on hiring, Excel/CSV upload, SAP and Salesforce sync and hand entry. A sheet or sync that would go over is refused whole before anything is saved. Only people still employed count.
4. **Sign-up goes by email domain only**, so a stranger with a Gmail address can no longer join a company's approval queue.
5. **One person in two companies can reach both.** Sign-in asks which company when the same email and password fit more than one, and the web sign-in page shows a company picker.
6. **Stray records are no longer saved** for the other company's employees (attendance and opening leave balances are checked in the database, not just the answer).
7. **The super admin's head count matches the people still employed** (646 and 261).

Still open: when both companies sign in at 9:30 together on one API server, sign-in p95 is about 14.6 s (Supermology) and 16.3 s (Kairos). This needs more API instances, or a cheaper password check, not a code fix.

## How to rerun

```
pnpm install && pnpm build
bash simulation/run-two-tenant.sh
```

Results land in `simulation/results/two-tenant/` (`probes.md` has every check). It uses a throwaway local MongoDB database `crmx_two_tenant` and the seed's demo platform admin; set `CRMX_PLATFORM_EMAIL` and `CRMX_PLATFORM_PASSWORD` to use another.
