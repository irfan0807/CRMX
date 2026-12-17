# What broke when Supermology Pvt Ltd ran on CRMX

Run of 16 Dec 2026 on branch `claude/supermology-simulation` (based on `claude/fix-e2e-bugs` @ 0df92a4),
local MongoDB 7, one API process on a 4-core machine. Full numbers: `results/report.md`.

**Company simulated:** Supermology Pvt Ltd, a 640-person product company in Bengaluru, Pune, Hyderabad,
Chennai and Gurugram (18 departments, 7 levels, INR pay bands). Between 1 Oct and 16 Dec 2026: 18 joiners,
12 exits, moves, 15 pay revisions, 1,781 leave requests, 29,595 attendance days, 611 quarterly reviews, two
month-end payroll runs, dashboards and AI questions every day, and a 9:30 AM sign-in and clock-in rush for
all 646 people on 16 Dec. 640 sits in the middle of the 200 to 2,000 target and has enough managers,
departments and leave overlap to hit the messy cases.

**Totals:** 23,809 API requests in 11 minutes. 4 server errors (0.02%): 1 crash, 3 dropped connections.
About 700 of the 875 refused requests were the simulator's own reads racing ahead of sign-in (fixed in the
simulator since). AI replies came from a stand-in service with canned answers, because there is no AI key.

## After the fixes (rerun of 17 Dec 2026)

The five worst problems below were fixed on this branch and the whole simulation was run again from an
empty database (23,984 requests in 14 minutes, no crashes; 7 connections dropped during the 9:30 AM rush).

| Check | Before | After |
|---|---|---|
| Customer admin lists, edits or creates other customers | all allowed | all refused (403) |
| Attendance written into another customer's employee | written | refused |
| Payroll config moved to another customer by a body field | moved | ignored |
| People who got a payslip (Oct / Nov) | 634 / 633 of 646 | 646 / 646 |
| Payslips within 1% of the right take-home | 0 | 1,292 of 1,292 |
| October net pay total | ₹3.62 crore vs ₹6.99 crore right | ₹6,99,12,342 vs ₹6,99,12,345 |
| Duplicate payslips | 20 | 0 |
| People who left and can still sign in | 12 of 12 | 0 of 12 |
| Last working day saved on exit | 0 of 12 | 12 of 12 |
| Leave requests counted with the wrong days | 323 (689 extra days) | 0 |
| Genuine leave refused | 87 | 0 (5 more asked for more days than were left and were rightly refused) |
| Duplicates from double submits | 36 | 0 |
| Double approvals | 30 of 33 | 0 of 34 |
| Leave balances wrong | 308 of 2,632 | 0 of 2,632 |
| Manager approves own leave | allowed | refused |
| Manager's queue | whole company (1,718) | own team only |
| Admin's pending queue | 0 shown, 14 waiting | 14 shown, 14 waiting |
| Main dashboard headcount | 0 | 646 |
| Opening an employee profile with balances | 500 | 200 |
| Onboarding needed database access | yes (3 workarounds) | no: done through the API |

What changed in CRMX:
- **Customer isolation.** Tenant list, view, create and admin set-up are for the platform owner only
  (`tenants:manage`, which only the platform owner can grant). A company admin can edit their own company's
  name, logo and settings. Bulk attendance checks every employee belongs to the caller's company; payroll
  config and department updates accept only known fields; manager, department and parent ids are checked.
- **Onboarding.** `POST /tenants/:id/admins` creates a new customer's first admin. New tenants get default
  roles whose permissions the permission check understands. `POST /leaves/balances/opening` imports the
  balances a company brings from its old system.
- **Payroll.** Pay is prorated on calendar days using the salary record in effect each day, so joiners,
  leavers and mid-month revisions are paid right. Loss of pay is absent days not covered by paid leave, plus
  unpaid leave. For India, employee PF, ESI and professional tax are deducted (common state slabs; check
  them before going live). Overtime is paid only when the config turns it on. One payslip per person per
  period (409 on a second). Admins can open payslips. Income tax (TDS) is still not worked out.
- **Exits.** Marking someone terminated or resigned keeps the last working day, blocks their sign-in and
  ends their sessions.
- **Leave.** Days are working days (weekends and holidays skipped), half days are 0.5, the
  "max in a row" rule counts working days, balances are created from the yearly allowance (prorated for
  joiners) when missing, overlapping and double submits are refused, approvals are atomic, nobody approves
  their own leave, and managers see and decide only their own team's requests.
- **Dashboards.** Id strings are now turned into ObjectIds in aggregate pipelines, so every analytics query
  finds the company's data again. Leave balances got their missing `leaveType` link, which ended the 500.

## Second round: the issues left open after the first fixes

Rerun on 17 Dec 2026: 43 of 43 live checks and every verify check pass, with income tax now on payslips.

- **9:30 AM sign-in rush.** Password checks ran on the server's single main thread, so 646 sign-ins queued
  behind each other. They now run on a pool of worker threads (one per core, `PASSWORD_WORKERS` to change it).
  Sign-in p95 for 646 people at once went from 37 s to 8.9 s on a 4-core test machine that also runs the
  database and the simulator; a real server with more cores, or two API servers, brings it down further.
- **Office IP lockout.** Sign-in was limited per IP address, so one office behind one internet address got
  locked out. Failed sign-ins are now limited per account (20 by default) and per address (200 failures,
  `AUTH_FAILED_PER_IP_MAX`), and successful sign-ins don't count. Browsing is limited per signed-in person.
  200 colleagues behind one address: 0 refused (before: most of them). 25 wrong passwords on one account:
  refused from attempt 21, and a colleague at the same office still signs in.
- **Clock-in date.** Dates are now the company's own calendar day (`settings.timezone`, India time if unset),
  not the server's UTC day. Clocking out after midnight closes the night shift's open record.
- **AI and company payroll.** The AI chat now tells the AI service which company data the person's role may
  read (employees, attendance, payroll). An employee asking about total payroll gets an answer from no
  payroll data; HR still gets it. The answer lists which data it used. The employee's own leave balance is
  added to their context.
- **Bank details and PAN.** Bank name, account, routing, IBAN, SWIFT, PAN and tax choices are removed from
  employee records unless the reader is that person, has payroll access, or has full employee access.
  This also hides them from a manager for their own team, on purpose: managers don't need them to manage.
  Salary records likewise need payroll access.
- **Income tax (TDS).** Payslips now deduct monthly TDS: the year's tax on salary paid so far (including
  what the company's old payroll paid from April, loaded once through `POST /payroll/tax-openings`), this
  month, and the rest of the year at the current salary, minus TDS already deducted, spread over the months
  left. October and November: 1,292 of 1,292 payslips deduct the amount an independent calculation expects.

### Income tax rules used, and what was assumed
- Rates are those the Income Tax Department publishes for AY 2026-27 (FY 2025-26). Budget 2026 kept them for
  FY 2026-27, per news reports; check them each year.
- New regime (the default for every employee): 0-4L nil, 4-8L 5%, 8-12L 10%, 12-16L 15%, 16-20L 20%,
  20-24L 25%, above 24L 30%. No tax up to 12L of taxable income, with marginal relief just above it.
  The official page doesn't spell out the above-24L rate; 30% is assumed from the Finance Act as reported.
- Old regime (employee can choose it): 2.5L nil (3L at 60-79, 5L at 80+), 5%, 20% to 10L, 30% above;
  rebate up to 12,500 at or below 5L; professional tax, 80C (with employee PF, capped at 1.5L) and other
  declared deductions reduce income.
- Assumed, not checked on an official page: standard deduction 75,000 (new) and 50,000 (old); 20% when the
  employee has no PAN; surcharge 10%/15%/25% above 50L/1Cr/2Cr (37% above 5Cr in the old regime) with
  marginal relief; 4% cess; income rounded to the nearest 10. Age defaults to 30 without a date of birth.
- Not handled: HRA exemption, perquisites, bonuses paid outside the payslip, income from a previous employer
  (only through a tax opening), and refunds. Two people who left on 13 Nov had October TDS deducted
  (15,520 and 6,908) because their exit wasn't recorded yet when October payroll ran; their full-year
  salary turned out below the 12L limit, and CRMX doesn't give that back on the final payslip, so they
  would claim it in their tax return.

## Third round: remaining gaps and a smoke test

- **AI service had no authentication.** It now requires a shared key (`INTERNAL_API_KEY`) in `X-Internal-Key`
  on every route but health; the API sends it (`AI_SERVICE_KEY`). In production without a key it refuses
  every call. docker-compose now requires the key.
- **Bonuses.** `POST /payroll/payslips` takes `oneTimeEarnings` (such as a Diwali bonus). They add to gross
  and to income tax, with all the extra tax taken that month; PF, ESI and professional tax stay on regular pay.
- **HRA exemption (old regime).** Least of HRA received, rent paid less 10% of basic, and 50% of basic
  (Mumbai, Delhi, Kolkata, Chennai, Bengaluru, Hyderabad, Pune, Ahmedabad, per the Income-tax Rules, 2026)
  or 40% elsewhere. Employees declare `taxDeclarations.rentPaidAnnual` and optionally `rentCity`; tax
  openings can carry April-September basic and HRA. Dearness allowance isn't modelled.
- **Found by the smoke test:** `PUT /payroll/config` returned 404 for a new customer who hadn't opened payroll
  yet (so payroll ran without Indian statutory deductions); it now creates the config. Employees got 403
  opening their own record by id; they can now, and see only what their own view allows.
- **Smoke test** (`simulation/smoke.mjs`): a new customer, first admin, payroll setup, one employee on the
  old regime with rent and 80C, sign-in, clock-in, AI chat, the AI service called without the key, an
  October payslip with a bonus checked against an independent tax calculation, approve and pay, dashboard,
  exit and sign-out. 24 of 24 checks pass.
- **Still not done:** refunding excess TDS on a final payslip (deposited tax is claimed back in the
  employee's return, so CRMX leaves it), perquisites, and a one-call payroll run for the whole company
  (payroll is still one request per person; 646 payslips take about 7 seconds).

## Before the fixes: ranked by harm to the customer

Everything below describes the first run, before the fixes above.


### 1. One customer can see and change other customers (critical for SaaS)
- Any company admin can list every tenant (`GET /tenants`), rename or change the sign-up domain of another
  company (`PUT /tenants/:id` returned 200), and create new tenants (`POST /tenants` returned 201).
- `POST /attendance/bulk` wrote an attendance record for another company's employee (it trusts the
  `employeeId` and stamps the caller's tenant on it).
- `PUT /payroll/config` with another `tenantId` in the body moved Supermology's payroll config to the other
  company.
- Fix: a separate platform-owner role for `/tenants` (not the tenant `*`), check every incoming id belongs
  to `req.user.tenantId`, and whitelist fields on every update instead of spreading `req.body`.

### 2. Payroll is wrong for every single person
- 0 of 634 October payslips and 0 of 633 November payslips were within 1% of the right take-home.
  Median take-home was 46% too low; total October net was ₹3.62 crore against ₹6.92 crore.
- Causes in `POST /payroll/payslips`: weekends, holidays, LATE, WORK_FROM_HOME and HALF_DAY all count as
  unpaid days; basic is prorated by present days *and* an "Unpaid Leave" deduction is taken again for the
  rest of the month; approved leave is not linked (only ON_LEAVE attendance rows count); allowances are never
  prorated; overtime is paid on every recorded hour.
- 12 to 13 people a month get no payslip at all: mid-month joiners and people with a mid-month pay revision
  ("No active salary record"), and anyone who left during the month ("Employee not found", it only pays
  ACTIVE staff, so there is no final settlement).
- Pressing "generate" twice made a second payslip for the same month (20 of 20 tries).
- The company Admin cannot open a payslip ("Not authorized"), because the check looks for the literal
  `payroll:read` and does not understand `*`.
- No PF, ESI, professional tax or TDS (already known). Payslips store no currency.
- Fix: one payroll run per month per tenant (unique index), paid days = calendar days minus loss-of-pay
  days, LOP only from ABSENT days and unpaid leave, prorate every component, split pay at joining, exit and
  revision dates, then add statutory deductions.

### 3. People who left keep their access
- 12 of 12 people who left can still sign in today and open their payslips and company announcements.
- The last working day is silently dropped by `PUT /employees/:id`.
- Fix: on exit, set the user to INACTIVE and revoke sessions; save `lastWorkingDay`.

### 4. Leave balances drift and the rules don't hold
- No API ever creates leave balances, so before the simulator loaded them directly, one person was allowed
  14 days of Casual Leave against a 12-day policy (balances fall back to "unlimited").
- Leave is counted in calendar days: 323 of 1,676 requests were overcounted, 689 extra days in total.
- Because of that, 87 genuine Casual Leave requests (Friday to Monday, 2 working days) were refused as
  "more than 3 consecutive days".
- A double-click created 36 duplicate requests out of 42 double submits.
- When the manager and HR approved at the same moment, 30 of 33 requests were deducted twice.
- After 11 weeks, 308 of 2,632 balances were wrong (701 days too many used).
- Managers see the whole company's leave queue (1,718 requests) and can approve their own leave; the Admin
  sees an empty queue while 14 requests wait.
- Any employee can file leave in a colleague's name and read a colleague's leave request.
- Fix: create balances when an employee is added (prorated), count working days using the holiday
  calendar, make apply and approve atomic (status check inside the update), limit the queue to direct and
  indirect reports, block self-approval.

### 5. Dashboards show zero
- The main dashboard shows 0 employees and no departments; attendance analytics, payroll year-to-date,
  gender split and hiring trend are all empty; `/attendance/summary` returns no status counts.
- Cause: these aggregations match on the tenant id as a string, so MongoDB finds nothing.
  `/employees/stats/overview` (which uses `find`) is right: 646 active.
- Fix: cast `req.user.tenantId` to an ObjectId in every aggregate `$match`.

### 6. Onboarding a new customer needs database access
- Creating a tenant makes roles but no admin; self sign-up gives a PENDING Employee who cannot sign in,
  and there is no API to activate the first admin of a new company. The simulator did it in the database.
- The default HR Manager role gets 403 on employees and attendance (its permissions use `employees:*`,
  which the permission check does not understand). The simulator's admin rewrote the roles through the API.
- Opening an employee's profile crashes with a 500 once they have leave balances
  (`leaveBalances.leaveType` is not a valid populate path).

### 7. The 9:30 AM rush is slow, and an office IP gets locked out
- 646 people signing in at once took 2 min 50 s; sign-in p95 was 50 s (max 75 s) and clock-in p95 15 s.
  3 clock-ins were dropped (connection reset). Password hashing at cost 12 on one process is the limit.
- With production settings, 20 of 40 colleagues behind one office IP got "Too many requests" at sign-in
  (limit is 20 per 15 minutes per IP), which would lock out most of an office every morning.
- Fix: rate-limit sign-in per account plus a high per-IP ceiling, run the API in a cluster or several
  instances, consider bcrypt cost 10 to 11.

### 8. Smaller issues
- Clock-in date uses the server's UTC day: clock-ins at 04:41 IST on 17 Dec were stored as 16 Dec.
- Any employee can ask the AI assistant about company-wide payroll totals; the AI service itself has no
  authentication.
- Clock-in double taps were handled well (409, no crash).

## What worked
Headcount (646) and department moves were right, all 29,595 attendance days were saved, duplicate reviews
were blocked, a payroll run of 646 payslips took about 7 seconds, and there were almost no server errors.

## Workarounds the simulator used in the first run (no longer needed)
- Activated Supermology's first admin directly in the database (now `POST /tenants/:id/admins`).
- Rewrote the Manager, HR Manager and Employee role permissions through the API (defaults now work).
- Loaded opening leave balances (Jan to Sep) directly in the database (now `POST /leaves/balances/opening`).
