# Two-company probes

33 probes, 33 hold, 0 break.

| Area | Check | Result | Detail |
|---|---|---|---|
| lists | Kairos admin sees only their own company on every list and report | holds | 25 lists and reports checked, nothing from the other company |
| lists | Supermology admin sees only their own company on every list and report | holds | 25 lists and reports checked, nothing from the other company |
| lists | Kairos employee sees only their own company on every list and report | holds | 9 lists and reports checked, nothing from the other company |
| lists | Supermology employee sees only their own company on every list and report | holds | 9 lists and reports checked, nothing from the other company |
| lists | Kairos admin searching for a Supermology email finds nothing | holds | search returned 200, 0 results |
| settings | Kairos's own holiday (Foundation Day) stays out of Supermology's calendar | holds | Supermology holiday list 200, does not include it |
| direct | Kairos admin cannot open or change a Supermology record by its id | holds | 21 read and write attempts refused or came back empty, nothing changed |
| mixed | Kairos admin cannot link: new Kairos employee placed in a Supermology department under a Supermology manager | holds | POST /employees -> 400 |
| mixed | Kairos admin cannot link: Kairos employee given a Supermology manager | holds | PUT /employees/:id -> 400 |
| mixed | Kairos admin cannot link: Kairos department headed by a Supermology person | holds | PUT /departments/:id -> 400 |
| mixed | Kairos admin cannot link: salary record written for a Supermology employee | holds | POST /payroll/salary-records -> 422 |
| mixed | Kairos admin cannot link: payslip made for a Supermology employee | holds | POST /payroll/payslips -> 422 |
| mixed | Kairos admin cannot link: leave balance given to a Supermology employee | holds | POST /leaves/balances/opening -> 200 |
| mixed | Kairos admin cannot link: tax opening written for a Supermology employee | holds | POST /payroll/tax-openings -> 422 |
| mixed | Kairos admin cannot link: attendance marked for a Supermology employee | holds | POST /attendance/bulk -> 200 |
| settings | Each company keeps its own working week and pay day | holds | Supermology 5-day week, pay day 30; Kairos 6-day week, pay day 7 |
| settings | Kairos changing its own settings leaves Supermology's alone | holds | Kairos settings update 200; Supermology settings unchanged |
| settings | Each company keeps its own leave rules (same leave codes, different days) | holds | Casual leave: Supermology 12 days, Kairos 8 days |
| shared-person | The platform owner can make one consultant an admin in both companies | holds | Supermology 201, Kairos 201 |
| shared-person | The consultant can sign in to either company from the normal sign-in page | holds | Supermology password -> 200 (Supermology); Kairos password -> 200 (Kairos) |
| shared-person | Naming the company at sign-in works for both | holds | with company named: Supermology 200, Kairos 200 (the web sign-in page never sends a company) |
| shared-person | With the same password at both, sign-in asks which company | holds | sign-in -> 409 offering Kairos Logistics Pvt Ltd, Supermology Pvt Ltd; choosing Kairos -> 200 |
| platform | The platform owner sees both companies with plan and head count | holds | Supermology ENTERPRISE, 646 employees listed (646 current), limit 2000; Kairos PROFESSIONAL, 261 listed (261 current), limit 300 |
| platform | The platform owner's head count matches the people still employed | holds | listed 646/261 vs current 646/261 (people who left are still counted if these differ) |
| platform | A company admin cannot see the list of all customers | holds | GET /tenants as Kairos admin |
| platform | The platform owner can upgrade a company or mark it unpaid | holds | PUT answered 200; plan now ENTERPRISE, limit 500, status PAST_DUE |
| platform | A company admin cannot raise their own plan limit | holds | Kairos admin asking for 5000 seats -> 403 |
| platform | Kairos cannot go past its 300-person plan | holds | started at 261, 39 more hired, 5 refused, now 300 |
| platform | A switched-off company loses access | holds | after switching Kairos off: open session 403, new sign-in 403 |
| platform | Switching one company off leaves the other working | holds | Supermology 200 |
| platform | The platform owner can switch a company off and back on from CRMX | holds | switch off 200, back on 200, sign-in after 200 |
| outsiders | A stranger cannot add themselves to Kairos by knowing its id | holds | sign-up with Kairos's id answered 422 |
| outsiders | A Supermology address cannot sign up into Kairos | holds | answered 400 |
