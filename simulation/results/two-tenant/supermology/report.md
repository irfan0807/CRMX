# Supermology Pvt Ltd simulation results

- People simulated: 658 employees (658 with logins), 1 Oct to 16 Dec 2026, run in 7 min
- API requests: 23996, server errors 0 (0.00%), refused 138
- AI answers came from a stand-in service with canned replies (no AI key).

## Checks

- OK `onboard.tenant-created`: tenant 6b234ab57fa2a981268c23cd
- OK `onboard.first-admin-via-api`: POST /tenants/:id/admins -> 201 
- OK `setup.payroll-config-inr`: currency=INR, 5-day week
- OK `setup.departments`: 18/18
- OK `setup.employees`: 640/640 created
- OK `setup.users`: 640/640 logins
- OK `setup.tax-openings`: 640 of 640 people's April-September pay and TDS loaded
- OK `roles.default-manager-can-list-team`: Manager GET /employees -> 200
- OK `roles.default-hr-manager-works`: HR Manager GET /employees -> 200, GET /attendance -> 200
- OK `leave.balance-enforced-without-allocation`: 4 Casual Leave requests accepted for 11 days against a 12-day policy (no balance record exists)
- OK `roles.after-admin-fix`: Manager GET /employees with the default role -> 200
- OK `leave.opening-balance-import`: 2560 opening balances imported through POST /leaves/balances/opening, 0 failed
- OK `perf.duplicate-review-blocked`: 400,400,400,400,400
- OK `payroll.2026-10.run-time`: 646 payslips in 9.3 s (one API call per person; there is no bulk payroll run)
- OK `payroll.2026-10.duplicate-blocked`: 0/10 second payslips created for the same month
- OK `payroll.2026-11.run-time`: 646 payslips in 9.0 s (one API call per person; there is no bulk payroll run)
- OK `payroll.2026-11.duplicate-blocked`: 0/10 second payslips created for the same month
- OK `rush.everyone-in`: 646 people signed in and clocked in in 66.9 s; sign-in p95 14554 ms
- OK `rush.double-tap-handled`: double taps: 409+200, 200+409, 200+409, 200+409, 200+400, 400+200, 200+400, 409+200, 200+409, 200+400, 200+409, 200+400, 200+400, 409+200, 200+409, 200+400, 200+400, 200+409, 200+400, 200+400, 200+409, 409+200
- OK `rush.office-nat-sign-in-limit`: 0 of 200 colleagues behind one office IP got "Too many requests" at sign-in
- OK `rush.office-nat-browsing-limit`: 0 of 1200 requests from the same office were refused as too many
- OK `rush.password-guessing-stopped`: 25 wrong passwords for one account: refused as too many from attempt 21
- OK `rush.colleague-unaffected-by-guessing`: a colleague at the same office signs in after the guessing -> 200
- OK `perm.employee-reads-colleague-payslip`: GET colleague payslip -> 403
- OK `perm.admin-reads-payslip`: Admin GET payslip -> 200 
- OK `perm.employee-files-leave-for-colleague`: POST /leaves with colleague's employeeId -> 403
- OK `perm.employee-reads-colleague-leave`: GET /leaves/:id of a colleague -> 404
- OK `perm.employee-ai-chat-company-payroll`: Employee POST /ai/chat about company payroll -> 200, company data read for the answer: []
- OK `perm.hr-ai-chat-company-payroll`: HR head POST /ai/chat about company payroll -> 200, company data read: ["payroll"]
- OK `perm.manager-sees-only-team-leave`: Manager's leave list: 28 requests, 0 of the first 28 are from outside their team
- OK `perm.manager-sees-bank-details-outside-team`: Manager GET Finance employee -> 200, bank account hidden, PAN hidden
- OK `perm.manager-sees-salary-outside-payroll`: Manager GET Finance employee -> salary record hidden
- OK `perm.manager-employee-list-bank-details`: Manager GET /employees -> 200, 0 of 100 rows show bank account or PAN
- OK `perm.own-bank-details-visible`: Manager GET own profile -> bank account visible
- OK `perm.hr-sees-bank-details`: HR head GET Finance employee -> bank account visible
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
- OK `attendance.clock-in-date`: clock-ins made at 08:13 IST on 2026-12-17 were stored under {"2026-12-17":646}
- OK `payroll.2026-10.everyone-paid`: 646 of 646 people got a payslip
- OK `payroll.2026-10.income-tax`: 646 of 646 payslips deduct the right income tax (TDS); company total 5547964 vs 5547964 expected
- OK `payroll.2026-10.amounts`: 646 of 646 payslips within 1% of the right take-home (median off by 0%)
- OK `payroll.2026-11.everyone-paid`: 646 of 646 people got a payslip
- OK `payroll.2026-11.income-tax`: 646 of 646 payslips deduct the right income tax (TDS); company total 5539541 vs 5539541 expected
- OK `payroll.2026-11.amounts`: 646 of 646 payslips within 1% of the right take-home (median off by 0%)
- OK `payroll.duplicate-payslips`: 0 second payslips created for a month already paid

## Payroll by month

- 2026-10: 646/646 payslips; 646 within 1%; median take-home off by 0% (range 0% to +0%); total net CRMX ₹6,43,64,378 vs right ₹6,43,64,381; failures {}
- 2026-11: 646/646 payslips; 646 within 1%; median take-home off by 0% (range 0% to +0%); total net CRMX ₹6,41,93,098 vs right ₹6,41,93,099; failures {}

## Slowest endpoints (p95)

- POST /auth/login: p95 14523 ms, max 14631 ms, 1374 calls, 0 server errors
- POST /users: p95 3527 ms, max 3846 ms, 657 calls, 0 server errors
- POST /attendance/bulk: p95 729 ms, max 2533 ms, 126 calls, 0 server errors
- POST /ai/analyze/hr: p95 668 ms, max 668 ms, 11 calls, 0 server errors
- POST /ai/chat: p95 632 ms, max 717 ms, 164 calls, 0 server errors
- POST /ai/generate/report: p95 575 ms, max 575 ms, 11 calls, 0 server errors
- POST /ai/predict/attrition: p95 553 ms, max 553 ms, 11 calls, 0 server errors
- POST /attendance/clock-out: p95 524 ms, max 2101 ms, 646 calls, 0 server errors

## Workarounds the simulation had to use

