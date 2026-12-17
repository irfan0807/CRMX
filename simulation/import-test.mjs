// Onboarding test: the CRMX platform owner sets up four customer companies, and each company's
// admin brings its people in a different way, using the Supermology and Kairos data:
//
//   A. Supermology, from an Excel sheet laid out like a typical Indian HR export
//   B. Supermology, from SAP SuccessFactors (a stand-in that answers like SAP's OData v2 API)
//   C. Kairos, from Salesforce (a stand-in that answers like Salesforce's REST API)
//   D. Kairos, typed in by hand through the API the Employees screen uses
//
// Every imported person is then compared with the source: name, email, department, manager and
// joining date. Around that it checks what the platform owner can do (plans, limits, switching a
// company off, company admins) and the guard rails (plan limit, other companies' files, secrets).
//
// Run with simulation/run-import-test.sh (starts the API, the stand-ins and a fresh database).
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { execFileSync } from 'child_process';
import { randomBytes } from 'crypto';
import { Api, Metrics } from './lib/client.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const requireApi = createRequire(join(ROOT, 'apps/api/package.json'));
const requireDb = createRequire(join(ROOT, 'packages/database/package.json'));
const XLSX = requireApi('xlsx');
const mongoose = requireDb('mongoose');

const API = process.env.CRMX_API || 'http://127.0.0.1:4002/api/v1';
const MOCK = process.env.MOCK_URL || 'http://127.0.0.1:8100';
const OUT = join(HERE, 'results', 'import');
mkdirSync(OUT, { recursive: true });
const metrics = new Metrics();
const api = new Api(API, metrics);
await mongoose.connect(process.env.SIM_MONGODB_URI);
const db = mongoose.connection.db;
const oid = (s) => new mongoose.Types.ObjectId(String(s));

const results = [];
const check = (area, what, holds, detail) => {
  results.push({ area, what, holds: !!holds, detail });
  console.log(`${holds ? 'PASS' : 'FAIL'}  [${area}] ${what}: ${detail}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pw = () => `Ad!${randomBytes(9).toString('base64url')}`;
const load = (name) => JSON.parse(readFileSync(join(HERE, 'data', `${name}.json`), 'utf8'));
const SPM = load('supermology');
const KRS = load('kairos');

// ---------------------------------------------------------------------------
// Platform owner signs in and sets up the four companies
// ---------------------------------------------------------------------------
const plat = await api.post('/auth/login', { body: { email: process.env.CRMX_PLATFORM_EMAIL, password: process.env.CRMX_PLATFORM_PASSWORD } });
if (!plat.ok) throw new Error(`platform sign-in failed: ${plat.status} ${JSON.stringify(plat.data)}`);
const P = plat.data.accessToken;
const platformTenant = plat.data.user.tenantId;

const companies = {
  A: { label: 'Supermology (Excel)', data: SPM, slug: 'spm-excel', domain: 'excel.supermology.in', tier: 'ENTERPRISE', max: 670 },
  B: { label: 'Supermology (SAP)', data: SPM, slug: 'spm-sap', domain: 'sap.supermology.in', tier: 'ENTERPRISE', max: 600 },
  C: { label: 'Kairos (Salesforce)', data: KRS, slug: 'krs-sfdc', domain: 'sfdc.kairoslogistics.in', tier: 'PROFESSIONAL', max: 300 },
  D: { label: 'Kairos (by hand)', data: KRS, slug: 'krs-manual', domain: 'manual.kairoslogistics.in', tier: 'PROFESSIONAL', max: KRS.employees.length },
};
for (const [k, c] of Object.entries(companies)) {
  c.adminEmail = `admin@${c.domain}`;
  c.adminPassword = pw();
  const r = await api.post('/tenants', { token: P, body: {
    name: c.label, slug: c.slug, domain: c.domain, subscriptionTier: c.tier, maxEmployees: c.max, maxAdmins: 3,
    firstAdmin: { email: c.adminEmail, firstName: 'Company', lastName: `Admin ${k}`, password: c.adminPassword },
  } });
  c.id = r.data?._id;
  const login = await api.post('/auth/login', { body: { email: c.adminEmail, password: c.adminPassword } });
  c.token = login.data?.accessToken;
  check('super admin', `Create ${c.label} with its first admin, who can sign in`, r.status === 201 && r.data?.firstAdmin?.email === c.adminEmail && login.ok && String(login.data.user.tenantId) === String(c.id), `create ${r.status}, admin sign-in ${login.status}`);
}

// ---------------------------------------------------------------------------
// Helpers: compare what CRMX holds with the source file
// ---------------------------------------------------------------------------
async function compare(c, { expectActive } = {}) {
  const src = c.data.employees;
  const deptName = Object.fromEntries(c.data.departments.map((d) => [d.code, d.name]));
  const byKey = Object.fromEntries(src.map((e) => [e.key, e]));
  const emps = await db.collection('employees').find({ tenantId: oid(c.id), deletedAt: null }).toArray();
  const depts = await db.collection('departments').find({ tenantId: oid(c.id) }).toArray();
  const dName = new Map(depts.map((d) => [String(d._id), d.name]));
  const byEmail = new Map(emps.map((e) => [e.email, e]));
  const byId = new Map(emps.map((e) => [String(e._id), e]));
  const wrong = { missing: 0, name: 0, department: 0, manager: 0, hireDate: 0, number: 0 };
  const samples = [];
  for (const s of src) {
    const e = byEmail.get(s.email);
    if (!e) { wrong.missing++; if (samples.length < 5) samples.push(`${s.email} missing`); continue; }
    if (e.firstName !== s.firstName || e.lastName !== s.lastName) wrong.name++;
    if (e.employeeNumber !== s.employeeNumber) { wrong.number++; if (samples.length < 5) samples.push(`${s.email} number ${e.employeeNumber} vs ${s.employeeNumber}`); }
    if (dName.get(String(e.departmentId)) !== deptName[s.deptCode]) { wrong.department++; if (samples.length < 5) samples.push(`${s.email} dept ${dName.get(String(e.departmentId))} vs ${deptName[s.deptCode]}`); }
    const mgr = e.managerId ? byId.get(String(e.managerId))?.email : null;
    const wantMgr = s.managerKey ? byKey[s.managerKey].email : null;
    if (mgr !== wantMgr) { wrong.manager++; if (samples.length < 5) samples.push(`${s.email} manager ${mgr} vs ${wantMgr}`); }
    if (c.checkHireDate !== false && (!e.hireDate || e.hireDate.toISOString().slice(0, 10) !== s.hireDate)) { wrong.hireDate++; if (samples.length < 5) samples.push(`${s.email} joined ${e.hireDate?.toISOString().slice(0, 10)} vs ${s.hireDate}`); }
  }
  const extra = emps.filter((e) => !src.some((s) => s.email === e.email)).length;
  const active = emps.filter((e) => ['ACTIVE', 'ON_LEAVE', 'PROBATION', 'NOTICE_PERIOD'].includes(e.status)).length;
  return { count: emps.length, active, depts: depts.length, extra, wrong, samples, ok: Object.values(wrong).every((v) => v === 0) && extra === 0 && (expectActive === undefined || active === expectActive) };
}
const fmt = (r) => `${r.count} people (${r.active} current), ${r.depts} departments; wrong: ${Object.entries(r.wrong).filter(([, v]) => v).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'}${r.extra ? `; ${r.extra} not in the source` : ''}${r.samples.length ? ` (${r.samples.join('; ')})` : ''}`;

async function upload(token, fileName, buffer, entity = 'employees') {
  const fd = new FormData();
  fd.append('entity', entity);
  fd.append('file', new Blob([buffer]), fileName);
  const t0 = performance.now();
  const res = await fetch(`${API}/import/preview`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: fd });
  const data = await res.json().catch(() => null);
  metrics.record('POST', '/import/preview', res.status, performance.now() - t0, data);
  return { status: res.status, ok: res.ok, data };
}

// ---------------------------------------------------------------------------
// A. Excel
// ---------------------------------------------------------------------------
{
  const c = companies.A;
  const deptName = Object.fromEntries(SPM.departments.map((d) => [d.code, d.name]));
  const byKey = Object.fromEntries(SPM.employees.map((e) => [e.key, e]));
  const header = ['Employee ID', 'First Name', 'Last Name', 'Official Email', 'Department', 'Designation', 'Date of Joining', 'Reporting Manager', 'Employment Type', 'Gender', 'Mobile', 'Location'];
  const dmy = (iso) => iso.split('-').reverse().join('/');
  const rows = SPM.employees.map((e, i) => [
    e.employeeNumber, e.firstName, e.lastName, e.email, deptName[e.deptCode], e.designation,
    // half the joining dates as typed text (DD/MM/YYYY), half as real Excel date cells
    i % 2 ? dmy(e.hireDate) : new Date(`${e.hireDate}T00:00:00Z`),
    e.managerKey ? byKey[e.managerKey].employeeNumber : '', e.employmentType === 'CONTRACT' ? 'Contract' : 'Permanent',
    e.gender === 'FEMALE' ? 'F' : 'M', e.phone, e.city,
  ]);
  // three bad rows a real sheet tends to have
  rows.push(['SPM9001', 'Blank', 'Email', '', 'Sales', 'Executive', '01/12/2026', '', 'Permanent', 'M', '', 'Bengaluru']);
  rows.push(['SPM9002', 'Bad', 'Email', 'not-an-email', 'Sales', 'Executive', '01/12/2026', '', 'Permanent', 'F', '', 'Bengaluru']);
  rows.push(['SPM9003', SPM.employees[0].firstName, SPM.employees[0].lastName, SPM.employees[0].email, 'Sales', 'Executive', '01/12/2026', '', 'Permanent', 'F', '', 'Bengaluru']);
  const ws = XLSX.utils.aoa_to_sheet([header, ...rows], { cellDates: true });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Employees');
  const file = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  writeFileSync(join(OUT, 'supermology-employees.xlsx'), file);

  const pre = await upload(c.token, 'Supermology employees.xlsx', file);
  const m = pre.data?.suggestedMappings || {};
  check('excel', 'Preview reads the sheet and matches the HR column names by itself', pre.ok && pre.data.summary.totalRows === rows.length && m.employeeNumber === 'Employee ID' && m.email === 'Official Email' && m.departmentName === 'Department' && m.hireDate === 'Date of Joining' && m.managerRef === 'Reporting Manager' && (pre.data.unmappedRequired || []).length === 0,
    `preview ${pre.status}, ${pre.data?.summary?.totalRows} rows, ${Object.keys(m).length} columns matched${pre.data?.unmappedRequired?.length ? `, not matched: ${pre.data.unmappedRequired}` : ''}`);
  const t0 = performance.now();
  const run = await api.post('/import/execute', { token: c.token, body: { importJobId: pre.data?.importJobId } });
  const secs = ((performance.now() - t0) / 1000).toFixed(1);
  check('excel', 'Import adds everyone and reports the bad rows', run.ok && run.data.created === SPM.employees.length && run.data.failed === 3 && run.data.status === 'PARTIAL',
    `${run.status}: ${run.data?.created} added, ${run.data?.failed} refused (${(run.data?.errors || []).filter((e) => !/Manager/.test(e.error)).map((e) => `${e.row}: ${e.error}`).join('; ')}), ${run.data?.departmentsCreated} departments made, ${run.data?.managersLinked} managers linked, ${secs} s`);
  c.excelResult = run.data;
  const cmp = await compare(c, { expectActive: SPM.employees.length });
  check('excel', 'Every person matches the sheet: name, number, department, manager, joining date', cmp.ok, fmt(cmp));
  const job = await api.get(`/import/jobs/${pre.data?.importJobId}`, { token: c.token });
  check('excel', 'The import shows up in the company\'s import history', job.ok && job.data.status === 'PARTIAL' && job.data.successRows === SPM.employees.length, `job ${job.status}: ${job.data?.status}, ${job.data?.successRows} ok, ${job.data?.failedRows} failed`);

  const again = await upload(c.token, 'Supermology employees.xlsx', file);
  const run2 = await api.post('/import/execute', { token: c.token, body: { importJobId: again.data?.importJobId } });
  const n2 = await db.collection('employees').countDocuments({ tenantId: oid(c.id) });
  check('excel', 'Uploading the same sheet again adds no duplicates and changes nothing', run2.ok && run2.data.created === 0 && run2.data.unchanged === SPM.employees.length && n2 === SPM.employees.length, `${run2.data?.created} added, ${run2.data?.updated} updated, ${run2.data?.unchanged} unchanged; ${n2} people`);
  const rerun = await api.post('/import/execute', { token: c.token, body: { importJobId: pre.data?.importJobId } });
  check('excel', 'A finished import cannot be run twice', rerun.status === 400, `second run of the same job -> ${rerun.status}`);

  // Plan limit: A is on 670 seats and has 658 people; a sheet with 20 new people is refused whole.
  const extra = Array.from({ length: 20 }, (_, i) => [`SPMX${i}`, 'Seasonal', `Hire ${i}`, `seasonal.${i}@supermology.in`, 'Operations', 'Associate', '01/12/2026', '', 'Contract', 'M', '', 'Pune']);
  const ws2 = XLSX.utils.aoa_to_sheet([header, ...extra]); const wb2 = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb2, ws2, 'New');
  const pre3 = await upload(c.token, 'new joiners.xlsx', XLSX.write(wb2, { type: 'buffer', bookType: 'xlsx' }));
  const run3 = await api.post('/import/execute', { token: c.token, body: { importJobId: pre3.data?.importJobId } });
  const n3 = await db.collection('employees').countDocuments({ tenantId: oid(c.id) });
  check('excel', 'A sheet that would go past the plan is refused whole, nothing half-imported', run3.status === 400 && run3.data?.code === 'SEAT_LIMIT' && n3 === SPM.employees.length, `${run3.status}: "${run3.data?.error || run3.data?.message}"; ${n3} people`);

  // CSV with a full-name column and day-first dates
  const csv = ['Emp Code,Name,Email ID,Dept,DOJ', 'SPMC1,Anaya Rao,anaya.rao.csv@supermology.in,Finance,05-08-2026'].join('\n');
  const pre4 = await upload(c.token, 'one more.csv', Buffer.from(csv));
  const run4 = await api.post('/import/execute', { token: c.token, body: { importJobId: pre4.data?.importJobId } });
  const csvEmp = await db.collection('employees').findOne({ tenantId: oid(c.id), email: 'anaya.rao.csv@supermology.in' });
  check('excel', 'A CSV with a single name column and day-first dates works too', run4.ok && csvEmp?.firstName === 'Anaya' && csvEmp?.lastName === 'Rao' && csvEmp?.hireDate?.toISOString().slice(0, 10) === '2026-08-05', `${run4.status}; stored ${csvEmp?.firstName} ${csvEmp?.lastName}, joined ${csvEmp?.hireDate?.toISOString().slice(0, 10)}`);

  // Old way of calling: a file path from the client. Must be refused.
  const sneak = await api.post('/import/execute', { token: c.token, body: { filePath: '/etc/passwd', entity: 'employees', columnMappings: { email: 'root' } } });
  check('excel', 'The server never reads a file path the client sends', !sneak.ok, `execute with a server path -> ${sneak.status}`);
  c.importJobId = pre.data?.importJobId;
}

// ---------------------------------------------------------------------------
// B. SAP SuccessFactors
// ---------------------------------------------------------------------------
async function waitSync(token, integrationId, syncLogId) {
  for (let i = 0; i < 240; i++) {
    const r = await api.get(`/integrations/${integrationId}/logs`, { token, query: { limit: 5 } });
    const log = (r.data?.data || []).find((l) => String(l._id) === String(syncLogId));
    if (log && log.status !== 'IN_PROGRESS') return log;
    await sleep(500);
  }
  return { status: 'TIMEOUT' };
}
const sapCreds = { apiUrl: `${MOCK}/sf/supermology`, companyId: process.env.MOCK_SF_COMPANY, username: process.env.MOCK_SF_USER, password: process.env.MOCK_SF_SECRET };
{
  const c = companies.B;
  const bad = await api.post('/integrations', { token: c.token, body: { type: 'SAP', name: 'SAP SuccessFactors', credentials: { ...sapCreds, password: 'wrong-password' } } });
  const badTest = await api.post(`/integrations/${bad.data?._id}/test`, { token: c.token });
  check('sap', 'A wrong SAP password is caught at "Test connection" with a plain message', badTest.ok && badTest.data.success === false && /refused the login/.test(badTest.data.message), `"${badTest.data?.message}"`);
  const fix = await api.put(`/integrations/${bad.data?._id}`, { token: c.token, body: { credentials: { password: sapCreds.password } } });
  const okTest = await api.post(`/integrations/${bad.data?._id}/test`, { token: c.token });
  check('sap', 'After fixing just the password, the connection works', fix.ok && okTest.data?.success === true, `update ${fix.status}, test: "${okTest.data?.message}"`);
  const id = bad.data?._id;
  const raw = await db.collection('integrations').findOne({ _id: oid(id) });
  const shown = await api.get(`/integrations/${id}`, { token: c.token });
  check('sap', 'The SAP password is stored encrypted and never shown back', !JSON.stringify(raw).includes(sapCreds.password) && shown.data?.credentials?.password === '********' && shown.data?.credentials?.username === sapCreds.username, `stored as ${Object.keys(raw.credentials).join(',')}; screen shows password ${shown.data?.credentials?.password}`);

  // B is on 600 seats; Supermology has 640 people, so the first sync must stop before importing anyone.
  const s1 = await api.post(`/integrations/${id}/sync`, { token: c.token, body: {} });
  const l1 = await waitSync(c.token, id, s1.data?.syncLogId);
  const n1 = await db.collection('employees').countDocuments({ tenantId: oid(c.id) });
  check('sap', 'A sync that would go past the plan stops before importing anyone', l1.status === 'FAILED' && n1 === 0 && /plan allows 600/.test((l1.errorMessages || []).join(' ')), `${l1.status}, ${n1} people; "${(l1.errorMessages || [])[0]}"`);
  const raise = await api.put(`/tenants/${c.id}`, { token: P, body: { maxEmployees: 800 } });
  const t0 = performance.now();
  const s2 = await api.post(`/integrations/${id}/sync`, { token: c.token, body: {} });
  const l2 = await waitSync(c.token, id, s2.data?.syncLogId);
  const secs = ((performance.now() - t0) / 1000).toFixed(1);
  check('sap', 'After the platform owner raises the limit, SAP brings everyone in', raise.ok && l2.status === 'SUCCESS' && l2.recordsCreated === SPM.employees.length, `limit raised ${raise.status}; sync ${l2.status}: ${l2.recordsCreated} added, ${l2.recordsFailed} failed, in ${secs} s over ${Math.ceil(SPM.employees.length / 500)} SAP pages`);
  const cmp = await compare(c, { expectActive: SPM.employees.length });
  check('sap', 'Every person matches SAP: name, number, department, manager, joining date', cmp.ok, fmt(cmp));

  // Changes in SAP: two people leave, one moves department, one joins. The next sync follows.
  const [p1, p2, p3] = [SPM.employees[100].key, SPM.employees[200].key, SPM.employees[300].key];
  await fetch(`${MOCK}/control/supermology`, { method: 'POST', body: JSON.stringify({ leave: [p1, p2], move: { [p3]: 'Finance' }, hire: [{ key: 'NEW1', employeeNumber: 'SPM0999', firstName: 'Diya', lastName: 'Menon', email: 'diya.menon@supermology.in', deptName: 'Engineering', designation: 'Engineer', hireDate: '2026-12-15', managerKey: SPM.employees[5].key, city: 'Bengaluru', employmentType: 'FULL_TIME', gender: 'FEMALE', phone: '' }] }) });
  const s3 = await api.post(`/integrations/${id}/sync`, { token: c.token, body: {} });
  const l3 = await waitSync(c.token, id, s3.data?.syncLogId);
  const left = await db.collection('employees').countDocuments({ tenantId: oid(c.id), email: { $in: [SPM.employees[100].email, SPM.employees[200].email] }, status: 'TERMINATED' });
  const moved = await db.collection('employees').findOne({ tenantId: oid(c.id), email: SPM.employees[300].email });
  const movedDept = await db.collection('departments').findOne({ _id: moved.departmentId });
  const joiner = await db.collection('employees').findOne({ tenantId: oid(c.id), email: 'diya.menon@supermology.in' });
  const joinerMgr = joiner?.managerId ? await db.collection('employees').findOne({ _id: joiner.managerId }) : null;
  check('sap', 'The next sync picks up leavers, a department move and a new joiner', l3.status === 'SUCCESS' && l3.recordsCreated === 1 && left === 2 && movedDept?.name === 'Finance' && joinerMgr?.email === SPM.employees[5].email,
    `${l3.recordsCreated} added, ${l3.recordsUpdated} updated; ${left} of 2 leavers marked as left; mover now in ${movedDept?.name}; new joiner's manager ${joinerMgr ? 'linked' : 'missing'}`);
  const total = await db.collection('employees').countDocuments({ tenantId: oid(c.id) });
  check('sap', 'Repeated syncs never duplicate anyone', total === SPM.employees.length + 1, `${total} people after three syncs (expected ${SPM.employees.length + 1})`);
  c.integrationId = id;
}

// ---------------------------------------------------------------------------
// C. Salesforce
// ---------------------------------------------------------------------------
const sfdcCreds = { instanceUrl: `${MOCK}/sfdc/kairos`, clientId: process.env.MOCK_SFDC_CLIENT, clientSecret: process.env.MOCK_SFDC_SECRET };
{
  const c = companies.C;
  c.checkHireDate = false; // Salesforce's User object has no joining date
  const r = await api.post('/integrations', { token: c.token, body: { type: 'SALESFORCE', name: 'Salesforce', credentials: sfdcCreds } });
  const t = await api.post(`/integrations/${r.data?._id}/test`, { token: c.token });
  check('salesforce', 'Salesforce can be added and tested', r.status === 201 && t.data?.success === true, `create ${r.status}, test: "${t.data?.message}"`);
  const t0 = performance.now();
  const s = await api.post(`/integrations/${r.data?._id}/sync`, { token: c.token, body: {} });
  const dup = await api.post(`/integrations/${r.data?._id}/sync`, { token: c.token, body: {} });
  const l = await waitSync(c.token, r.data?._id, s.data?.syncLogId);
  const secs = ((performance.now() - t0) / 1000).toFixed(1);
  check('salesforce', 'Salesforce brings everyone in, page by page', l.status === 'SUCCESS' && l.recordsCreated === KRS.employees.length, `${l.status}: ${l.recordsCreated} added, ${l.recordsFailed} failed, in ${secs} s over ${Math.ceil(KRS.employees.length / 200)} pages`);
  check('salesforce', 'A second sync started while one runs is refused', dup.status === 400, `second sync -> ${dup.status}`);
  const cmp = await compare(c, { expectActive: KRS.employees.length });
  check('salesforce', 'Every person matches Salesforce: name, number, department, manager', cmp.ok, fmt(cmp));
  const raw = await db.collection('integrations').findOne({ _id: oid(r.data?._id) });
  check('salesforce', 'The client secret is stored encrypted', !JSON.stringify(raw).includes(sfdcCreds.clientSecret), `stored as ${Object.keys(raw.credentials).join(',')}`);
  const other = await api.post(`/integrations/${companies.B.integrationId}/sync`, { token: c.token, body: {} });
  check('salesforce', "Kairos's admin cannot run Supermology's SAP connection", other.status === 404, `-> ${other.status}`);
  const otherJob = await api.post('/import/execute', { token: c.token, body: { importJobId: companies.A.importJobId } });
  check('salesforce', "Kairos's admin cannot run or see Supermology's Excel upload", otherJob.status === 404 && (await api.get(`/import/jobs/${companies.A.importJobId}`, { token: c.token })).status === 404, `execute -> ${otherJob.status}`);
}

// ---------------------------------------------------------------------------
// D. By hand
// ---------------------------------------------------------------------------
{
  const c = companies.D;
  const t0 = performance.now();
  const deptIds = {};
  for (const d of KRS.departments) {
    const r = await api.post('/departments', { token: c.token, body: { name: d.name, code: d.code } });
    deptIds[d.code] = r.data?._id;
  }
  // managers before the people who report to them
  const byKey = Object.fromEntries(KRS.employees.map((e) => [e.key, e]));
  const depth = (e) => (e.managerKey ? 1 + depth(byKey[e.managerKey]) : 0);
  const order = [...KRS.employees].sort((a, b) => depth(a) - depth(b));
  const ids = {}; let failed = 0; const errs = [];
  for (const e of order) {
    const r = await api.post('/employees', { token: c.token, body: {
      employeeNumber: e.employeeNumber, firstName: e.firstName, lastName: e.lastName, email: e.email, phone: e.phone,
      gender: e.gender, dateOfBirth: e.dateOfBirth, hireDate: e.hireDate, employmentType: e.employmentType,
      departmentId: deptIds[e.deptCode], managerId: e.managerKey ? ids[e.managerKey] : undefined,
    } });
    if (r.ok) ids[e.key] = r.data._id; else { failed++; if (errs.length < 3) errs.push(`${e.email}: ${r.status} ${r.data?.error || r.data?.message}`); }
  }
  const secs = ((performance.now() - t0) / 1000).toFixed(1);
  check('manual', 'Everyone can be entered by hand, with departments and managers', failed === 0, `${Object.keys(ids).length} entered, ${failed} refused${errs.length ? ` (${errs.join('; ')})` : ''}, ${secs} s through the API`);
  const cmp = await compare(c, { expectActive: KRS.employees.length });
  check('manual', 'What was typed matches the source', cmp.ok, fmt(cmp));
  const one = await api.post('/employees', { token: c.token, body: { employeeNumber: 'KRS9999', firstName: 'One', lastName: 'Toomany', email: 'one.toomany@kairoslogistics.in', hireDate: '2026-12-16', departmentId: deptIds[KRS.departments[0].code] } });
  check('manual', `Adding person ${KRS.employees.length + 1} on a ${c.max}-person plan is refused with a clear reason`, one.status === 400 && /plan allows/.test(one.data?.error || one.data?.message || ''), `${one.status}: "${one.data?.error || one.data?.message}"`);
}

// ---------------------------------------------------------------------------
// Super admin control
// ---------------------------------------------------------------------------
{
  const c = companies.D;
  const list = await api.get('/tenants', { token: P });
  const rows = Array.isArray(list.data) ? list.data : list.data?.data || [];
  const row = (id) => rows.find((t) => String(t._id) === String(id));
  check('super admin', 'The platform owner sees every company with plan, limit and current head count',
    list.ok && row(companies.A.id)?._count?.employees === companies.A.data.employees.length + 1 && row(companies.B.id)?._count?.employees === SPM.employees.length - 1 && row(companies.B.id)?.maxEmployees === 800,
    `A ${row(companies.A.id)?._count?.employees}/${row(companies.A.id)?.maxEmployees}, B ${row(companies.B.id)?._count?.employees}/${row(companies.B.id)?.maxEmployees} (2 leavers not counted), C ${row(companies.C.id)?._count?.employees}/${row(companies.C.id)?.maxEmployees}, D ${row(companies.D.id)?._count?.employees}/${row(companies.D.id)?.maxEmployees}`);

  const self = await api.put(`/tenants/${c.id}`, { token: c.token, body: { maxEmployees: 5000, subscriptionTier: 'UNLIMITED' } });
  check('super admin', 'A company admin cannot change their own plan', self.status === 403, `-> ${self.status}`);
  const lower = await api.put(`/tenants/${c.id}`, { token: P, body: { maxEmployees: 100 } });
  check('super admin', 'Lowering a limit below the current head count needs a deliberate yes', lower.status === 400, `-> ${lower.status}: "${lower.data?.error || lower.data?.message}"`);
  const up = await api.put(`/tenants/${c.id}`, { token: P, body: { subscriptionTier: 'ENTERPRISE', maxEmployees: 500, maxAdmins: 2 } });
  const one = await api.post('/employees', { token: c.token, body: { employeeNumber: 'KRS9998', firstName: 'Now', lastName: 'Fits', email: 'now.fits@kairoslogistics.in', hireDate: '2026-12-16', departmentId: (await db.collection('departments').findOne({ tenantId: oid(c.id) }))._id } });
  check('super admin', 'An upgrade takes effect at once: the next hire goes through', up.ok && up.data.subscriptionTier === 'ENTERPRISE' && one.status === 201, `upgrade ${up.status}, next hire ${one.status}`);

  const admins = await api.get(`/tenants/${c.id}/admins`, { token: P });
  const lastOne = await api.del(`/tenants/${c.id}/admins/${admins.data?.data?.[0]?._id}`, { token: P });
  check('super admin', "The platform owner sees a company's admins and can't remove the last one by accident", admins.ok && admins.data.data.length === 1 && lastOne.status === 400, `${admins.data?.data?.length} admin listed; removing the only one -> ${lastOne.status}`);
  const second = { email: `ops.head@${c.domain}`, password: pw() };
  const add = await api.post(`/tenants/${c.id}/admins`, { token: P, body: { ...second, firstName: 'Ops', lastName: 'Head' } });
  const third = await api.post(`/tenants/${c.id}/admins`, { token: P, body: { email: `third@${c.domain}`, password: pw(), firstName: 'Third', lastName: 'Admin' } });
  const remove = await api.del(`/tenants/${c.id}/admins/${admins.data?.data?.[0]?._id}`, { token: P });
  const oldLogin = await api.post('/auth/login', { body: { email: c.adminEmail, password: c.adminPassword } });
  const oldSession = await api.get('/employees', { token: c.token, query: { limit: 1 } });
  const newLogin = await api.post('/auth/login', { body: second });
  check('super admin', 'Add a second admin, stay within the admin limit, and remove the first', add.status === 201 && third.status === 400 && remove.ok && !oldLogin.ok && !oldSession.ok && newLogin.ok,
    `add ${add.status}, a third past the limit of 2 -> ${third.status}, remove ${remove.status}, removed admin's sign-in ${oldLogin.status}, open session ${oldSession.status}, new admin's sign-in ${newLogin.status}`);
  c.token = newLogin.data?.accessToken;

  const off = await api.put(`/tenants/${c.id}`, { token: P, body: { subscriptionStatus: 'SUSPENDED' } });
  const during = await api.get('/employees', { token: c.token, query: { limit: 1 } });
  const loginDuring = await api.post('/auth/login', { body: second });
  const others = await api.get('/employees', { token: companies.C.token, query: { limit: 1 } });
  const on = await api.put(`/tenants/${c.id}`, { token: P, body: { subscriptionStatus: 'ACTIVE' } });
  const after = await api.get('/employees', { token: c.token, query: { limit: 1 } });
  check('super admin', 'Suspend a company: its open sessions and sign-ins stop at once, others carry on, and it comes back', off.ok && during.status === 403 && loginDuring.status === 403 && others.ok && on.ok && after.ok,
    `suspend ${off.status}; open session ${during.status}, sign-in ${loginDuring.status} ("${loginDuring.data?.error || loginDuring.data?.message}"); other company ${others.status}; reactivate ${on.status}; session after ${after.status}`);
  const own = await api.put(`/tenants/${platformTenant}`, { token: P, body: { isActive: false } });
  check('super admin', "The platform owner can't switch off their own company by mistake", own.status === 400, `-> ${own.status}`);
  const audit = await db.collection('auditlogs').countDocuments({ entityType: 'tenant', tenantId: oid(c.id) });
  check('super admin', 'Every plan and status change is written to the audit log', audit >= 4, `${audit} tenant entries for this company`);
}

// ---------------------------------------------------------------------------
// Outbound guard: in production, a connection address can't point inside our network
// ---------------------------------------------------------------------------
{
  const script = `const { checkOutboundUrl } = require(${JSON.stringify(join(ROOT, 'apps/api/dist/services/connectors/outbound.js'))});
    (async () => { const out = {};
      for (const u of ['http://169.254.169.254/latest/meta-data/', 'https://127.0.0.1:27017/', 'https://localhost/', 'https://10.0.0.5/odata/v2/User', 'https://user:pass@api4.successfactors.com/']) {
        try { await checkOutboundUrl(u); out[u] = 'allowed'; } catch (e) { out[u] = 'refused'; } }
      console.log(JSON.stringify(out)); })();`;
  const out = JSON.parse(execFileSync(process.execPath, ['-e', script], { env: { ...process.env, NODE_ENV: 'production', CONNECTOR_ALLOW_PRIVATE: '' } }).toString());
  const refused = Object.values(out).filter((v) => v === 'refused').length;
  check('security', 'In production, SAP or Salesforce addresses pointing at our own servers are refused', refused === Object.keys(out).length, `${refused} of ${Object.keys(out).length} internal or malformed addresses refused`);
}

await mongoose.disconnect();
const fails = results.filter((r) => !r.holds);
const s = metrics.summary();
writeFileSync(join(OUT, 'report.json'), JSON.stringify({ results, requests: s.total, server5xx: s.server5xx, errorSamples: s.errorSamples }, null, 1));
const md = ['# Onboarding and data import test', '', `${results.length} checks, ${results.length - fails.length} pass, ${fails.length} fail. ${s.total} API requests, ${s.server5xx} server errors.`, '',
  '| Area | Check | Result | Detail |', '|---|---|---|---|',
  ...results.map((r) => `| ${r.area} | ${r.what} | ${r.holds ? 'pass' : '**FAIL**'} | ${String(r.detail).replace(/\|/g, '/')} |`)];
if (s.server5xx) md.push('', '## Server errors', '', ...Object.entries(s.errorSamples).map(([k, v]) => `- ${k}: ${v}`));
writeFileSync(join(OUT, 'report.md'), md.join('\n') + '\n');
console.log(`\n${results.length} checks, ${fails.length} fail, ${s.server5xx} server errors`);
process.exit(fails.length ? 1 : 0);
