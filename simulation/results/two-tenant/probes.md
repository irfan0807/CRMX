# Two-company probes

30 probes, 22 hold, 8 break.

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
| mixed | Kairos admin cannot link: leave balance given to a Supermology employee | **breaks** | POST /leaves/balances/opening -> 200, and the link to Supermology was stored |
| mixed | Kairos admin cannot link: tax opening written for a Supermology employee | holds | POST /payroll/tax-openings -> 422 |
| mixed | Kairos admin cannot link: attendance marked for a Supermology employee | **breaks** | POST /attendance/bulk -> 200, and the link to Supermology was stored |
| settings | Each company keeps its own working week and pay day | holds | Supermology 5-day week, pay day 30; Kairos 6-day week, pay day 7 |
| settings | Kairos changing its own settings leaves Supermology's alone | holds | Kairos settings update 200; Supermology settings unchanged |
| settings | Each company keeps its own leave rules (same leave codes, different days) | holds | Casual leave: Supermology 12 days, Kairos 8 days |
| shared-person | The platform owner can make one consultant an admin in both companies | holds | Supermology 201, Kairos 201 |
| shared-person | The consultant can sign in to either company from the normal sign-in page | **breaks** | Supermology password -> 200 (Supermology); Kairos password -> 401 |
| shared-person | Naming the company at sign-in works for both | holds | with company named: Supermology 200, Kairos 200 (the web sign-in page never sends a company) |
| platform | The platform owner sees both companies with plan and head count | holds | Supermology ENTERPRISE, 658 employees listed (646 current), limit 2000; Kairos PROFESSIONAL, 270 listed (261 current), limit 300 |
| platform | The platform owner's head count matches the people still employed | **breaks** | listed 658/270 vs current 646/261 (people who left are still counted if these differ) |
| platform | A company admin cannot see the list of all customers | holds | GET /tenants as Kairos admin |
| platform | The platform owner can upgrade a company or mark it unpaid | **breaks** | PUT answered 200 but the plan is still PROFESSIONAL, limit 300, status ACTIVE |
| platform | Kairos cannot go past its 300-person plan | **breaks** | started at 261, 44 more hired, 0 refused, now 305 |
| platform | A switched-off company loses access | **breaks** | after switching Kairos off: open session 200, new sign-in 200 |
| platform | Switching one company off leaves the other working | holds | Supermology 200 |
| outsiders | A stranger cannot add themselves to Kairos by knowing its id | **breaks** | sign-up with Kairos's id answered 201, and a PENDING account now waits in Kairos's approval queue |
| outsiders | A Supermology address cannot sign up into Kairos | holds | answered 422 |
