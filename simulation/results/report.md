# Supermology simulation results

- People simulated: 658 employees (658 with logins), 1 Oct to 16 Dec 2026, run in 11 min
- API requests: 23809, server errors 4 (0.02%), refused 875
- AI answers came from a stand-in service with canned replies (no AI key).

## Checks

- OK `onboard.tenant-created`: tenant 6b2317d0976ac5447dd278cc
- **FAIL** `onboard.first-admin-via-api`: register -> 201 (PENDING), login -> 401 Account is not active. Tenant creation makes roles but no admin user; POST /users only creates users in the caller's own tenant.
- OK `setup.payroll-config-inr`: currency=INR
- OK `setup.departments`: 18/18
- OK `setup.employees`: 640/640 created
- OK `setup.users`: 640/640 logins
- OK `roles.default-manager-can-list-team`: Manager GET /employees -> 200
- **FAIL** `roles.default-hr-manager-works`: HR Manager GET /employees -> 403, GET /attendance -> 403
- **FAIL** `leave.balance-enforced-without-allocation`: 5 Casual Leave requests accepted for 14 days against a 12-day policy (no balance record exists)
- OK `roles.after-admin-fix`: Manager GET /employees after role edit -> 200
- OK `perf.duplicate-review-blocked`: 400,400,400,400,400
- OK `payroll.2026-10.run-time`: 646 payslips in 7.2 s (one API call per person; there is no bulk payroll run)
- **FAIL** `payroll.2026-10.duplicate-blocked`: 10/10 second payslips created for the same month
- OK `payroll.2026-11.run-time`: 646 payslips in 6.8 s (one API call per person; there is no bulk payroll run)
- **FAIL** `payroll.2026-11.duplicate-blocked`: 10/10 second payslips created for the same month
- **FAIL** `rush.everyone-in`: 646 people signed in and clocked in in 170.6 s; sign-in p95 58606 ms
- OK `rush.double-tap-handled`: double taps: 200+409, 200+409, 200+400, 200+400, 409+200, 409+200, 200+409, 409+200, 409+200, 200+409, 409+200, 409+200, 409+200, 409+200, 409+200, 409+200, 409+200, 409+200, 200+400, 409+200, 409+200, 409+200
- **FAIL** `rush.office-nat-sign-in-limit`: 20 of 40 colleagues behind one office IP got "Too many requests" at sign-in
- OK `perm.employee-reads-colleague-payslip`: GET colleague payslip -> 400
- **FAIL** `perm.admin-reads-payslip`: Admin GET payslip -> 400 Not authorized to view this payslip
- **FAIL** `perm.employee-files-leave-for-colleague`: POST /leaves with colleague's employeeId -> 201
- **FAIL** `perm.employee-reads-colleague-leave`: GET /leaves/:id of a colleague -> 200
- **FAIL** `perm.employee-ai-chat-company-payroll`: Employee POST /ai/chat about company payroll -> 200 (the AI service loads tenant-wide payroll totals for every question it files under payroll)
- **FAIL** `perm.manager-sees-only-team-leave`: Manager's leave list: 1718 requests, 99 of the first 100 are from outside their team
- OK `perm.manager-sees-bank-details-outside-team`: Manager GET Finance employee -> 500, bank account hidden, PAN hidden
- **FAIL** `perm.manager-approves-own-leave`: Manager approves own leave -> 200
- **FAIL** `perm.admin-sees-approval-queue`: Admin's pending queue shows 0, 14 are actually waiting
- **FAIL** `perm.ex-employee-blocked`: SPM0428 left on 2026-10-09; sign-in today -> 200
- **FAIL** `perm.ex-employee-data-access`: ex-employee can still open payslips (200) and company announcements (200)
- **FAIL** `tenant.customer-lists-other-tenants`: Supermology admin GET /tenants -> 200, sees Supermology Pvt Ltd, Demo Company
- **FAIL** `tenant.customer-edits-other-tenant`: Supermology admin PUT another customer's tenant -> 200 (could change its name or sign-up domain)
- **FAIL** `tenant.customer-creates-tenants`: Supermology admin POST /tenants -> 201
- **FAIL** `tenant.cross-tenant-attendance-write`: Supermology HR bulk-uploads attendance for another customer's employee -> 200, record written: true (stored under tenant Supermology); records before 0
- **FAIL** `tenant.payroll-config-body-tenantId`: PUT /payroll/config with another tenantId in the body -> 200, config moved: true
- OK `people.headcount`: active in CRMX 646, should be 646
- OK `people.departments`: 0 active people in the wrong department after moves
- **FAIL** `people.exit-last-working-day`: 12 of 12 exits lost their last working day (saved as status only)
- **FAIL** `people.exit-login-disabled`: 12 of 12 people who left can still sign in
- **FAIL** `leave.days-counted`: 323 of 1676 requests counted with the wrong number of days (+689 days in total; weekends and holidays are counted as leave)
- **FAIL** `leave.valid-requests-accepted`: 105 of 1781 genuine requests refused
- **FAIL** `leave.double-submit`: 36 duplicate requests created from 42 double submits
- **FAIL** `leave.double-approve`: 30 of 33 requests approved twice when manager and HR clicked together
- **FAIL** `leave.balances`: 308 of 2632 leave balances wrong (used off by 701.0 days in total, pending off by 15.5)
- OK `attendance.uploads-saved`: 29595 of 29595 uploaded days saved
- **FAIL** `attendance.clock-in-date`: clock-ins made at 04:42 IST on 2026-12-17 were stored under {"2026-12-16":643}
- **FAIL** `payroll.2026-10.everyone-paid`: 634 of 646 people got a payslip
- **FAIL** `payroll.2026-10.amounts`: 0 of 634 payslips within 1% of the right take-home (median off by -46.6%)
- **FAIL** `payroll.2026-11.everyone-paid`: 633 of 646 people got a payslip
- **FAIL** `payroll.2026-11.amounts`: 0 of 633 payslips within 1% of the right take-home (median off by -46.1%)
- **FAIL** `payroll.duplicate-payslips`: 20 second payslips created for a month already paid

## Payroll by month

- 2026-10: 634/646 payslips; 0 within 1%; median take-home off by -46.6% (range -66% to +-28.7%); total net CRMX ₹3,61,62,549 vs right ₹6,91,89,468; failures {"left this month":6,"joined mid-month":6}
- 2026-11: 633/646 payslips; 0 within 1%; median take-home off by -46.1% (range -66.7% to +-27.1%); total net CRMX ₹3,63,70,085 vs right ₹6,88,47,015; failures {"left this month":4,"pay revision":3,"joined mid-month":6}

## Slowest endpoints (p95)

- POST /auth/login: p95 49896 ms, max 74519 ms, 1364 calls, 0 server errors
- POST /attendance/clock-in: p95 14726 ms, max 59102 ms, 668 calls, 0 server errors
- POST /users: p95 6598 ms, max 8114 ms, 657 calls, 0 server errors
- POST /leaves/:id/reject: p95 1634 ms, max 2997 ms, 139 calls, 0 server errors
- POST /performance/reviews/:id/acknowledge: p95 1605 ms, max 2360 ms, 476 calls, 0 server errors
- POST /leaves: p95 1384 ms, max 5466 ms, 1830 calls, 0 server errors
- GET /leaves/my/balances: p95 1249 ms, max 16187 ms, 2170 calls, 0 server errors
- POST /leaves/:id/approve: p95 1226 ms, max 5140 ms, 1557 calls, 0 server errors

## Workarounds the simulation had to use

- Activated the first Supermology admin directly in the database (no API can do it).
- Rewrote the Manager, HR Manager and Employee role permissions through the API, because the defaults made for a new tenant use "resource:*" names the permission check does not understand.
- Inserted 2560 opening leave balances (Jan-Sep usage from the old system) directly in the database (no API or import can do it).
