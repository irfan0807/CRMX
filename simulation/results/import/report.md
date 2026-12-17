# Onboarding and data import test

41 checks, 41 pass, 0 fail. 351 API requests, 0 server errors.

| Area | Check | Result | Detail |
|---|---|---|---|
| super admin | Create Supermology (Excel) with its first admin, who can sign in | pass | create 201, admin sign-in 200 |
| super admin | Create Supermology (SAP) with its first admin, who can sign in | pass | create 201, admin sign-in 200 |
| super admin | Create Kairos (Salesforce) with its first admin, who can sign in | pass | create 201, admin sign-in 200 |
| super admin | Create Kairos (by hand) with its first admin, who can sign in | pass | create 201, admin sign-in 200 |
| excel | Preview reads the sheet and matches the HR column names by itself | pass | preview 200, 661 rows, 12 columns matched |
| excel | Import adds everyone and reports the bad rows | pass | 200: 658 added, 3 refused (row 660: Missing email; row 661: Email "not-an-email" doesn't look like an email address; row 662: Appears twice in this import (SPM9003)), 18 departments made, 657 managers linked, 2.6 s |
| excel | Every person matches the sheet: name, number, department, manager, joining date | pass | 658 people (658 current), 18 departments; wrong: none |
| excel | The import shows up in the company's import history | pass | job 200: PARTIAL, 658 ok, 3 failed |
| excel | Uploading the same sheet again adds no duplicates and changes nothing | pass | 0 added, 0 updated, 658 unchanged; 658 people |
| excel | A finished import cannot be run twice | pass | second run of the same job -> 400 |
| excel | A sheet that would go past the plan is refused whole, nothing half-imported | pass | 400: "This import would add 20 employees, but the plan allows 670 and the company has 658. Nothing was imported. Ask your CRMX account manager to raise the limit, or import fewer people."; 658 people |
| excel | A CSV with a single name column and day-first dates works too | pass | 200; stored Anaya Rao, joined 2026-08-05 |
| excel | The server never reads a file path the client sends | pass | execute with a server path -> 422 |
| sap | A wrong SAP password is caught at "Test connection" with a plain message | pass | "The system refused the login. Check the username, password or client secret." |
| sap | After fixing just the password, the connection works | pass | update 200, test: "Connected to SAP SuccessFactors" |
| sap | The SAP password is stored encrypted and never shown back | pass | stored as __enc; screen shows password ******** |
| sap | A sync that would go past the plan stops before importing anyone | pass | FAILED, 0 people; "This import would add 658 employees, but the plan allows 600 and the company has 0. Nothing was imported. Ask your CRMX account manager to raise the limit, or import fewer people." |
| sap | After the platform owner raises the limit, SAP brings everyone in | pass | limit raised 200; sync SUCCESS: 658 added, 0 failed, in 2.1 s over 2 SAP pages |
| sap | Every person matches SAP: name, number, department, manager, joining date | pass | 658 people (658 current), 18 departments; wrong: none |
| sap | The next sync picks up leavers, a department move and a new joiner | pass | 1 added, 3 updated; 2 of 2 leavers marked as left; mover now in Finance; new joiner's manager linked |
| sap | Repeated syncs never duplicate anyone | pass | 659 people after three syncs (expected 659) |
| salesforce | Salesforce can be added and tested | pass | create 201, test: "Connected to Salesforce" |
| salesforce | Salesforce brings everyone in, page by page | pass | SUCCESS: 270 added, 0 failed, in 1.0 s over 2 pages |
| salesforce | A second sync started while one runs is refused | pass | second sync -> 400 |
| salesforce | Every person matches Salesforce: name, number, department, manager | pass | 270 people (270 current), 10 departments; wrong: none |
| salesforce | The client secret is stored encrypted | pass | stored as __enc |
| salesforce | Kairos's admin cannot run Supermology's SAP connection | pass | -> 404 |
| salesforce | Kairos's admin cannot run or see Supermology's Excel upload | pass | execute -> 404 |
| manual | Everyone can be entered by hand, with departments and managers | pass | 270 entered, 0 refused, 5.2 s through the API |
| manual | What was typed matches the source | pass | 270 people (270 current), 10 departments; wrong: none |
| manual | Adding person 271 on a 270-person plan is refused with a clear reason | pass | 400: "Your plan allows 270 employees and you have 270. Ask your CRMX account manager to raise the limit." |
| super admin | The platform owner sees every company with plan, limit and current head count | pass | A 659/670, B 657/800 (2 leavers not counted), C 270/300, D 270/270 |
| super admin | A company admin cannot change their own plan | pass | -> 403 |
| super admin | Lowering a limit below the current head count needs a deliberate yes | pass | -> 400: "This company has 270 employees, more than the new limit of 100. Send allowBelowCurrent: true to set it anyway (no one is removed; new hires are blocked)." |
| super admin | An upgrade takes effect at once: the next hire goes through | pass | upgrade 200, next hire 201 |
| super admin | The platform owner sees a company's admins and can't remove the last one by accident | pass | 1 admin listed; removing the only one -> 400 |
| super admin | Add a second admin, stay within the admin limit, and remove the first | pass | add 201, a third past the limit of 2 -> 400, remove 200, removed admin's sign-in 401, open session 401, new admin's sign-in 200 |
| super admin | Suspend a company: its open sessions and sign-ins stop at once, others carry on, and it comes back | pass | suspend 200; open session 403, sign-in 403 ("This company's CRMX subscription is not active. Contact your CRMX account manager."); other company 200; reactivate 200; session after 200 |
| super admin | The platform owner can't switch off their own company by mistake | pass | -> 400 |
| super admin | Every plan and status change is written to the audit log | pass | 4 tenant entries for this company |
| security | In production, SAP or Salesforce addresses pointing at our own servers are refused | pass | 5 of 5 internal or malformed addresses refused |
