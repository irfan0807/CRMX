# Super admin control and company data import

Checked on 17 Dec 2026 with `simulation/run-import-test.sh`, using the Supermology (658 people) and Kairos (270 people) data. 41 checks, 41 pass, 0 server errors. Details are in `simulation/results/import/report.md`.

## What existed before

- **Super admin:** by API only, could create a company, list and view companies, edit name, logo, domain, settings and billing, and add a company admin. Could not change plan, staff limit or status, suspend a company or remove an admin. No screens.
- **Excel/CSV upload:** broken end to end; the screen was a mock-up.
- **SAP:** called the wrong API; the screen showed made-up data.
- **Salesforce:** no connector.
- **By hand:** worked.

## What works now

- **Super admin (Companies screen and API):** create a company together with its first admin; change plan, status and limits; lower a limit below head count only with a deliberate yes; suspend and reactivate (sessions end at once); list, add and remove admins (a removed admin is signed out). Every change is audited. A company admin gets refused.
- **Excel/CSV:** upload, match columns, preview, then import. 658 people added; 3 bad rows refused with plain reasons; the same sheet again adds and changes nothing. A sheet over the plan limit is refused whole. A full-name column and day-first dates work.
- **SAP SuccessFactors (OData v2 User entity, Basic auth user@companyId):** a wrong password is caught at "Test connection"; the password is stored encrypted and never shown back; 658 people synced over 2 pages in 3.2 s; the next sync picks up leavers, movers and joiners; no duplicates after three syncs.
- **Salesforce (OAuth client credentials, SOQL on User):** connects, syncs 270 people over 2 pages in 1.1 s, refuses a second sync while one runs, stores the client secret encrypted.
- **By hand:** 270 people entered; person 271 refused by the plan limit.
- **Safety:** the import refuses a file path sent by the browser, and the connector refuses internal network addresses in production (5 of 5).

## Not tested live

SAP and Salesforce were tested only against local stand-ins built from their documented APIs, not against real accounts. Field names in a real SAP or Salesforce org can differ, and the first live connection may need its field mapping adjusted. Salesforce's User object has no hire date, so people imported from Salesforce get no joining date until HR adds it.

## Demo

`bash simulation/run-demo.sh` builds a local demo database with both companies (about 7 minutes the first time), prints fresh demo sign-ins for the super admin and each company admin, and starts the API on port 4000 and the web app on port 3001. Run `pnpm install && pnpm build` first. The sign-ins are made up for that local database and are only printed, never saved in the repo.
