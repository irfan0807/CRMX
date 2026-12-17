# Supermology simulation results

- People simulated: 658 employees (658 with logins), 1 Oct to 16 Dec 2026, run in 14 min
- API requests: 23984, server errors 7 (0.03%), refused 145
- AI answers came from a stand-in service with canned replies (no AI key).

## Checks

- OK `onboard.tenant-created`: tenant 6b2326962af759714ffddba3
- OK `onboard.first-admin-via-api`: POST /tenants/:id/admins -> 201 
- OK `setup.payroll-config-inr`: currency=INR
- OK `setup.departments`: 18/18
- OK `setup.employees`: 640/640 created
- OK `setup.users`: 640/640 logins
- OK `roles.default-manager-can-list-team`: Manager GET /employees -> 200
- OK `roles.default-hr-manager-works`: HR Manager GET /employees -> 200, GET /attendance -> 200
- OK `leave.balance-enforced-without-allocation`: 4 Casual Leave requests accepted for 11 days against a 12-day policy (no balance record exists)
- OK `roles.after-admin-fix`: Manager GET /employees with the default role -> 200
- OK `leave.opening-balance-import`: 2560 opening balances imported through POST /leaves/balances/opening, 0 failed
- OK `perf.duplicate-review-blocked`: 400,400,400,400,400
- OK `payroll.2026-10.run-time`: 646 payslips in 10.3 s (one API call per person; there is no bulk payroll run)
- OK `payroll.2026-10.duplicate-blocked`: 0/10 second payslips created for the same month
- OK `payroll.2026-11.run-time`: 646 payslips in 9.6 s (one API call per person; there is no bulk payroll run)
- OK `payroll.2026-11.duplicate-blocked`: 0/10 second payslips created for the same month
- **FAIL** `rush.everyone-in`: 646 people signed in and clocked in in 205.4 s; sign-in p95 36709 ms
- OK `rush.double-tap-handled`: double taps: 409+200, 409+200, 200+409, 200+409, 200+409, 409+200, 400+200, 409+200, 200+409, 409+200, 200+409, 200+400, 409+200, 200+409, 200+409, 409+200, 200+409, 409+200, 409+200, 200+409, 409+200, 409+200
- **FAIL** `rush.office-nat-sign-in-limit`: 20 of 40 colleagues behind one office IP got "Too many requests" at sign-in
- OK `perm.employee-reads-colleague-payslip`: GET colleague payslip -> 403
- OK `perm.admin-reads-payslip`: Admin GET payslip -> 200 
- OK `perm.employee-files-leave-for-colleague`: POST /leaves with colleague's employeeId -> 403
- OK `perm.employee-reads-colleague-leave`: GET /leaves/:id of a colleague -> 404
- **FAIL** `perm.employee-ai-chat-company-payroll`: Employee POST /ai/chat about company payroll -> 200 (the AI service loads tenant-wide payroll totals for every question it files under payroll)
- OK `perm.manager-sees-only-team-leave`: Manager's leave list: 28 requests, 0 of the first 28 are from outside their team
- **FAIL** `perm.manager-sees-bank-details-outside-team`: Manager GET Finance employee -> 200, bank account visible, PAN visible
- OK `perm.manager-approves-own-leave`: Manager approves own leave -> 403
- OK `perm.admin-sees-approval-queue`: Admin's pending queue shows 14, 14 are actually waiting
- OK `perm.ex-employee-blocked`: SPM0428 left on 2026-10-09; sign-in today -> 401
- OK `tenant.customer-lists-other-tenants`: Supermology admin GET /tenants -> 403, sees 
- OK `tenant.customer-edits-other-tenant`: Supermology admin PUT another customer's tenant -> 403 (could change its name or sign-up domain)
- OK `tenant.customer-creates-tenants`: Supermology admin POST /tenants -> 403
- OK `tenant.cross-tenant-attendance-write`: Supermology HR bulk-uploads attendance for another customer's employee -> 200, record written: false; records before 0
- OK `tenant.payroll-config-body-tenantId`: PUT /payroll/config with another tenantId in the body -> 200, config moved: false
- OK `people.headcount`: active in CRMX 646, should be 646
- OK `people.departments`: 0 active people in the wrong department after moves
- OK `people.exit-last-working-day`: 0 of 12 exits lost their last working day (saved as status only)
- OK `people.exit-login-disabled`: 0 of 12 people who left can still sign in
- OK `leave.days-counted`: 0 of 1776 requests counted with the wrong number of days (0 days in total; weekends and holidays are counted as leave)
- OK `leave.valid-requests-accepted`: 0 of 1776 genuine requests refused (5 more asked for more days than were left and were rightly refused)
- OK `leave.double-submit`: 0 duplicate requests created from 42 double submits
- OK `leave.double-approve`: 0 of 34 requests approved twice when manager and HR clicked together
- OK `leave.balances`: 0 of 2632 leave balances wrong (used off by 0.0 days in total, pending off by 0.0)
- OK `attendance.uploads-saved`: 29595 of 29595 uploaded days saved
- OK `attendance.clock-in-date`: clock-ins made at 05:46 IST on 2026-12-17 were stored under {"2026-12-17":639}
- OK `payroll.2026-10.everyone-paid`: 646 of 646 people got a payslip
- OK `payroll.2026-10.amounts`: 646 of 646 payslips within 1% of the right take-home (median off by 0%)
- OK `payroll.2026-11.everyone-paid`: 646 of 646 people got a payslip
- OK `payroll.2026-11.amounts`: 646 of 646 payslips within 1% of the right take-home (median off by 0%)
- OK `payroll.duplicate-payslips`: 0 second payslips created for a month already paid

## Payroll by month

- 2026-10: 646/646 payslips; 646 within 1%; median take-home off by 0% (range 0% to +0%); total net CRMX ₹6,99,12,342 vs right ₹6,99,12,345; failures {}
- 2026-11: 646/646 payslips; 646 within 1%; median take-home off by 0% (range 0% to +0%); total net CRMX ₹6,97,32,639 vs right ₹6,97,32,640; failures {}

## Slowest endpoints (p95)

- POST /auth/login: p95 31459 ms, max 53700 ms, 1371 calls, 0 server errors
- POST /attendance/clock-in: p95 26930 ms, max 49501 ms, 664 calls, 0 server errors
- POST /users: p95 8153 ms, max 10960 ms, 657 calls, 0 server errors
- POST /leaves: p95 2995 ms, max 6486 ms, 1830 calls, 0 server errors
- POST /leaves/:id/reject: p95 2680 ms, max 4224 ms, 146 calls, 0 server errors
- POST /performance/reviews/:id/acknowledge: p95 2257 ms, max 3092 ms, 476 calls, 0 server errors
- POST /leaves/:id/approve: p95 2001 ms, max 5222 ms, 1651 calls, 0 server errors
- POST /performance/reviews/:id/submit: p95 1095 ms, max 3109 ms, 611 calls, 0 server errors

## Workarounds the simulation had to use

