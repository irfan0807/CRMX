# Kairos Logistics Pvt Ltd simulation results

- People simulated: 270 employees (270 with logins), 1 Oct to 16 Dec 2026, run in 6 min
- API requests: 11669, server errors 0 (0.00%), refused 115
- AI answers came from a stand-in service with canned replies (no AI key).

## Checks

- OK `onboard.tenant-created`: tenant 6b234ab57fa2a981268c23c1
- OK `onboard.first-admin-via-api`: POST /tenants/:id/admins -> 201 
- OK `setup.payroll-config-inr`: currency=INR, 6-day week
- OK `setup.departments`: 10/10
- OK `setup.employees`: 260/260 created
- OK `setup.users`: 260/260 logins
- OK `setup.tax-openings`: 260 of 260 people's April-September pay and TDS loaded
- OK `roles.default-manager-can-list-team`: Manager GET /employees -> 200
- OK `roles.default-hr-manager-works`: HR Manager GET /employees -> 200, GET /attendance -> 200
- OK `leave.balance-enforced-without-allocation`: 1 Casual Leave requests accepted for 2 days against a 8-day policy (no balance record exists)
- OK `roles.after-admin-fix`: Manager GET /employees with the default role -> 200
- OK `leave.opening-balance-import`: 1040 opening balances imported through POST /leaves/balances/opening, 0 failed
- OK `perf.duplicate-review-blocked`: 400,400,400,400,400
- OK `payroll.2026-10.run-time`: 264 payslips in 4.6 s (one API call per person; there is no bulk payroll run)
- OK `payroll.2026-10.duplicate-blocked`: 0/10 second payslips created for the same month
- OK `payroll.2026-11.run-time`: 263 payslips in 3.2 s (one API call per person; there is no bulk payroll run)
- OK `payroll.2026-11.duplicate-blocked`: 0/10 second payslips created for the same month
- OK `rush.everyone-in`: 261 people signed in and clocked in in 41.2 s; sign-in p95 14597 ms
- OK `rush.double-tap-handled`: double taps: 200+409, 200+400, 200+409, 200+409, 200+400, 409+200, 200+400, 200+409, 200+400
- OK `perm.employee-reads-colleague-payslip`: GET colleague payslip -> 403
- OK `perm.admin-reads-payslip`: Admin GET payslip -> 200 
- OK `perm.employee-files-leave-for-colleague`: POST /leaves with colleague's employeeId -> 403
- OK `perm.employee-reads-colleague-leave`: GET /leaves/:id of a colleague -> 404
- OK `perm.employee-ai-chat-company-payroll`: Employee POST /ai/chat about company payroll -> 200, company data read for the answer: []
- OK `perm.hr-ai-chat-company-payroll`: HR head POST /ai/chat about company payroll -> 200, company data read: ["payroll"]
- OK `perm.manager-sees-only-team-leave`: Manager's leave list: 30 requests, 0 of the first 30 are from outside their team
- OK `perm.manager-sees-bank-details-outside-team`: Manager GET Finance employee -> 200, bank account hidden, PAN hidden
- OK `perm.manager-sees-salary-outside-payroll`: Manager GET Finance employee -> salary record hidden
- OK `perm.manager-employee-list-bank-details`: Manager GET /employees -> 200, 0 of 100 rows show bank account or PAN
- OK `perm.own-bank-details-visible`: Manager GET own profile -> bank account visible
- OK `perm.hr-sees-bank-details`: HR head GET Finance employee -> bank account visible
- OK `perm.manager-approves-own-leave`: Manager approves own leave -> 403
- OK `perm.admin-sees-approval-queue`: Admin's pending queue shows 7, 7 are actually waiting
- OK `perm.ex-employee-blocked`: KRS0017 left on 2026-10-09; sign-in today -> 401
- OK `tenant.customer-lists-other-tenants`: Kairos admin GET /tenants -> 403, sees 
- OK `tenant.customer-edits-other-tenant`: Kairos admin PUT another customer's tenant -> 403 (could change its name or sign-up domain)
- OK `tenant.customer-creates-tenants`: Kairos admin POST /tenants -> 403
- OK `tenant.cross-tenant-attendance-write`: Kairos HR bulk-uploads attendance for another customer's employee -> 200, record written: false; records before 0
- OK `tenant.payroll-config-body-tenantId`: PUT /payroll/config with another tenantId in the body -> 200, config moved: false
- OK `people.headcount`: active in CRMX 261, should be 261
- OK `people.departments`: 0 active people in the wrong department after moves
- OK `people.exit-last-working-day`: 0 of 9 exits lost their last working day (saved as status only)
- OK `people.exit-login-disabled`: 0 of 9 people who left can still sign in
- OK `leave.days-counted`: 0 of 848 requests counted with the wrong number of days (0 days in total; weekends and holidays are counted as leave)
- OK `leave.valid-requests-accepted`: 0 of 848 genuine requests refused (18 more asked for more days than were left and were rightly refused)
- OK `leave.double-submit`: 0 duplicate requests created from 28 double submits
- OK `leave.double-approve`: 0 of 18 requests approved twice when manager and HR clicked together
- OK `leave.balances`: 0 of 1080 leave balances wrong (used off by 0.0 days in total, pending off by 0.0)
- OK `attendance.uploads-saved`: 14359 of 14359 uploaded days saved
- OK `attendance.clock-in-date`: clock-ins made at 08:13 IST on 2026-12-17 were stored under {"2026-12-17":261}
- OK `payroll.2026-10.everyone-paid`: 264 of 264 people got a payslip
- OK `payroll.2026-10.income-tax`: 264 of 264 payslips deduct the right income tax (TDS); company total 687401 vs 687401 expected
- OK `payroll.2026-10.amounts`: 264 of 264 payslips within 1% of the right take-home (median off by 0%)
- OK `payroll.2026-11.everyone-paid`: 263 of 263 people got a payslip
- OK `payroll.2026-11.income-tax`: 263 of 263 payslips deduct the right income tax (TDS); company total 694050 vs 694050 expected
- OK `payroll.2026-11.amounts`: 263 of 263 payslips within 1% of the right take-home (median off by 0%)
- OK `payroll.duplicate-payslips`: 0 second payslips created for a month already paid

## Payroll by month

- 2026-10: 264/264 payslips; 264 within 1%; median take-home off by 0% (range 0% to +0%); total net CRMX ₹1,15,76,027 vs right ₹1,15,76,033; failures {}
- 2026-11: 263/263 payslips; 263 within 1%; median take-home off by 0% (range 0% to +0%); total net CRMX ₹1,16,54,257 vs right ₹1,16,54,263; failures {}

## Slowest endpoints (p95)

- POST /auth/login: p95 14573 ms, max 14840 ms, 555 calls, 0 server errors
- POST /users: p95 3497 ms, max 3545 ms, 269 calls, 0 server errors
- POST /attendance/bulk: p95 1563 ms, max 3502 ms, 62 calls, 0 server errors
- POST /attendance/clock-out: p95 1350 ms, max 1390 ms, 261 calls, 0 server errors
- POST /ai/chat: p95 652 ms, max 827 ms, 197 calls, 0 server errors
- POST /ai/analyze/hr: p95 651 ms, max 651 ms, 11 calls, 0 server errors
- POST /ai/generate/report: p95 636 ms, max 636 ms, 11 calls, 0 server errors
- POST /ai/predict/attrition: p95 580 ms, max 580 ms, 11 calls, 0 server errors

## Workarounds the simulation had to use

