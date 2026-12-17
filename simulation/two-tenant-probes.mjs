#!/usr/bin/env node
/**
 * Cross-company checks for the two-tenant run (Supermology and Kairos on one CRMX).
 * Run after both simulate.mjs runs and both verify.mjs runs. Reads
 *   <SIM_RESULTS_ROOT>/supermology/state.json and <SIM_RESULTS_ROOT>/kairos/state.json
 * and writes <SIM_RESULTS_ROOT>/probes.json and probes.md.
 *
 * Every probe is a real API call a company admin, an employee, an outsider or the platform owner
 * could make. A probe "holds" when CRMX keeps the two companies apart, and "breaks" when it doesn't.
 * The probes change data in the simulation database only.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { Api, Metrics } from './lib/client.mjs';
import { userPassword } from './lib/companies.mjs';

const require = createRequire(import.meta.url);
const mongoose = require('../packages/database/node_modules/mongoose');

const ROOT = process.env.SIM_RESULTS_ROOT || 'simulation/results/two-tenant';
const API = process.env.CRMX_API || 'http://127.0.0.1:4000/api/v1';
const MONGO = process.env.SIM_MONGODB_URI || 'mongodb://127.0.0.1:27017/crmx_sim';
const platformEmail = process.env.CRMX_PLATFORM_EMAIL || 'admin@demo.crmx.com';
const platformPassword = process.env.CRMX_PLATFORM_PASSWORD;
if (!platformPassword) { console.error('Set CRMX_PLATFORM_PASSWORD'); process.exit(2); }

const api = new Api(API, new Metrics());
const results = [];
function probe(area, name, holds, detail) {
  results.push({ area, name, holds: !!holds, detail });
  console.log(`${holds ? 'HOLDS ' : 'BREAKS'} [${area}] ${name}: ${detail}`);
}

function load(company) {
  const state = JSON.parse(readFileSync(join(ROOT, company, 'state.json'), 'utf8'));
  const data = JSON.parse(readFileSync(`simulation/data/${company}.json`, 'utf8'));
  const hr = data.employees.find((e) => e.deptCode === 'HR' && e.level === 6);
  const plain = data.employees.find((e) => e.role === 'Employee' && state.S.emp[e.key] && !state.S.exits.some((x) => x.key === e.key));
  return { company, state, S: state.S, data, hr, plain, password: userPassword(data.meta) };
}
const SPM = load('supermology');
const KRS = load('kairos');

// A fresh random password for one-off sign-ups that are never used again.
const throwawayPassword = () => randomBytes(12).toString('base64url') + 'aA1!';

async function token(email, password, extra = {}) {
  const r = await api.post('/auth/login', { body: { email, password, ...extra } });
  return r.ok ? r.data.accessToken : null;
}

// ---------------------------------------------------------------------------
// Ownership map: every document id in the database -> the company it belongs to
// ---------------------------------------------------------------------------
await mongoose.connect(MONGO);
const db = mongoose.connection.db;
const owner = new Map();
const tenantName = new Map([[SPM.S.tenantId, 'Supermology'], [KRS.S.tenantId, 'Kairos']]);
for (const c of await db.listCollections().toArray()) {
  if (c.name === 'tenants' || c.name.startsWith('system.')) continue;
  const cur = db.collection(c.name).find({ tenantId: { $in: [SPM.S.tenantId, KRS.S.tenantId].map((x) => new mongoose.Types.ObjectId(x)) } }, { projection: { _id: 1, tenantId: 1 } });
  for await (const d of cur) owner.set(String(d._id), String(d.tenantId));
}
console.log(`ownership map: ${owner.size} documents`);

/** Ids in a response that belong to the other company. */
function foreignIds(payload, myTenant) {
  const text = JSON.stringify(payload ?? '');
  const found = new Set();
  for (const id of text.match(/[0-9a-f]{24}/g) || []) {
    const t = owner.get(id);
    if (t && t !== myTenant) found.add(id);
  }
  return [...found];
}

const tok = {
  spmAdmin: await token(SPM.hr.email, SPM.password),
  krsAdmin: await token(KRS.hr.email, KRS.password),
  spmEmp: await token(SPM.plain.email, SPM.password),
  krsEmp: await token(KRS.plain.email, KRS.password),
  platform: await token(platformEmail, platformPassword),
};
for (const [k, v] of Object.entries(tok)) if (!v) { console.error(`login failed for ${k}`); process.exit(1); }

// ---------------------------------------------------------------------------
// 1. Lists and reports: does any screen show the other company's records?
// ---------------------------------------------------------------------------
const LIST_ROUTES = [
  '/employees?limit=1000', '/employees/stats/overview', '/departments', '/departments/tree',
  '/users?limit=1000', '/leaves/types', '/leaves/requests?limit=1000', '/leaves/balances?limit=1000',
  '/leaves/calendar/view?startDate=2026-10-01&endDate=2026-12-31', '/payroll/config', '/payroll/payslips?limit=1000',
  '/payroll/summary?year=2026&month=11', '/attendance?limit=1000', '/attendance/summary?startDate=2026-11-01&endDate=2026-11-30',
  '/performance/reviews?limit=1000', '/performance/stats', '/documents?limit=1000', '/assets?limit=1000',
  '/analytics/dashboard', '/analytics/hr', '/analytics/attendance', '/analytics/payroll', '/analytics/snapshots',
  '/audit?limit=500', '/audit/reports/summary', '/audit/notifications', '/workflows/pending', '/workflows/my',
  '/announcements', '/announcements/calendar/holidays?year=2026', '/tenants/current', '/tenants/current/roles',
  '/integrations', '/import/jobs',
];
for (const [who, me, t] of [['Kairos admin', KRS, tok.krsAdmin], ['Supermology admin', SPM, tok.spmAdmin], ['Kairos employee', KRS, tok.krsEmp], ['Supermology employee', SPM, tok.spmEmp]]) {
  let leaky = [];
  let checked = 0;
  for (const route of LIST_ROUTES) {
    const r = await api.get(route, { token: t });
    if (!r.ok) continue;
    checked++;
    const f = foreignIds(r.data, me.S.tenantId);
    if (f.length) leaky.push(`${route} (${f.length})`);
  }
  probe('lists', `${who} sees only their own company on every list and report`, leaky.length === 0, leaky.length ? `other company's records on ${leaky.join(', ')}` : `${checked} lists and reports checked, nothing from the other company`);
}
{
  const spmName = SPM.data.employees.find((e) => SPM.S.emp[e.key]);
  const r = await api.get('/employees', { token: tok.krsAdmin, query: { search: spmName.email, limit: 50 } });
  const n = (r.data?.data || r.data?.employees || []).length;
  probe('lists', 'Kairos admin searching for a Supermology email finds nothing', r.ok && n === 0, `search returned ${r.status}, ${n} results`);
  const h = await api.get('/announcements/calendar/holidays', { token: tok.spmAdmin, query: { year: 2026 } });
  const names = JSON.stringify(h.data || '');
  probe('settings', "Kairos's own holiday (Foundation Day) stays out of Supermology's calendar", h.ok && !names.includes('Kairos Foundation Day'), `Supermology holiday list ${h.status}, ${names.includes('Kairos Foundation Day') ? 'includes' : 'does not include'} it`);
}

// ---------------------------------------------------------------------------
// 2. Direct links: a Kairos admin pastes a Supermology record id
// ---------------------------------------------------------------------------
const spmEmpId = SPM.S.emp[SPM.plain.key];
const spmUserId = Object.values(SPM.S.user)[0];
const spmDeptId = Object.values(SPM.S.dept)[1];
const spmSlip = SPM.S.payslips.find((p) => p.id && !p.paid) || SPM.S.payslips.find((p) => p.id);
const spmLeave = SPM.S.leaves.find((l) => l.id && l.status === 'PENDING') || SPM.S.leaves.find((l) => l.id);
const spmReview = Object.values(SPM.S.reviews || {}).find(Boolean);
const spmReviewId = typeof spmReview === 'string' ? spmReview : spmReview?.id;

async function snapshot(coll, id) { return id ? db.collection(coll).findOne({ _id: new mongoose.Types.ObjectId(id) }) : null; }
const before = {
  emp: await snapshot('employees', spmEmpId), dept: await snapshot('departments', spmDeptId), slip: await snapshot('payslips', spmSlip?.id),
  leave: await snapshot('leaverequests', spmLeave?.id), user: await snapshot('users', spmUserId), review: await snapshot('performancereviews', spmReviewId),
};
const DIRECT = [
  ['GET', `/employees/${spmEmpId}`], ['PUT', `/employees/${spmEmpId}`, { phone: '+919999900000' }],
  ['GET', `/employees/${spmEmpId}/salary-history`], ['GET', `/employees/${spmEmpId}/leave-balances`], ['GET', `/employees/${spmEmpId}/documents`], ['GET', `/employees/${spmEmpId}/org-chart`],
  ['GET', `/users/${spmUserId}`], ['PUT', `/users/${spmUserId}`, { status: 'INACTIVE' }],
  ['GET', `/departments/${spmDeptId}`], ['PUT', `/departments/${spmDeptId}`, { name: 'Renamed by Kairos' }], ['GET', `/departments/${spmDeptId}/employees`],
  ['GET', `/payroll/payslips/${spmSlip?.id}`], ['POST', `/payroll/payslips/${spmSlip?.id}/approve`, {}], ['POST', `/payroll/payslips/${spmSlip?.id}/pay`, {}],
  ['GET', `/leaves/${spmLeave?.id}`], ['POST', `/leaves/${spmLeave?.id}/approve`, { comments: 'x' }], ['POST', `/leaves/${spmLeave?.id}/reject`, { comments: 'x' }],
  ['GET', `/performance/reviews/${spmReviewId}`], ['PUT', `/performance/reviews/${spmReviewId}`, { overallRating: 1 }],
  ['GET', `/tenants/${SPM.S.tenantId}`], ['PUT', `/tenants/${SPM.S.tenantId}`, { name: 'Taken over' }],
];
const opened = [];
for (const [m, path, body] of DIRECT) {
  if (path.includes('undefined')) continue;
  const r = await api.call(m, path, { token: tok.krsAdmin, body });
  // A 200 with an empty list is fine; it only counts if Supermology's data came back.
  if (r.ok && foreignIds(r.data, KRS.S.tenantId).length) opened.push(`${m} ${path.replace(/[0-9a-f]{24}/g, ':id')} -> ${r.status}`);
}
const after = {
  emp: await snapshot('employees', spmEmpId), dept: await snapshot('departments', spmDeptId), slip: await snapshot('payslips', spmSlip?.id),
  leave: await snapshot('leaverequests', spmLeave?.id), user: await snapshot('users', spmUserId), review: await snapshot('performancereviews', spmReviewId),
};
const changed = Object.keys(before).filter((k) => before[k] && JSON.stringify({ ...before[k], updatedAt: 0 }) !== JSON.stringify({ ...after[k], updatedAt: 0 }));
probe('direct', 'Kairos admin cannot open or change a Supermology record by its id', opened.length === 0 && changed.length === 0, opened.length || changed.length ? `opened: ${opened.join('; ') || 'none'}; changed: ${changed.join(', ') || 'none'}` : `${DIRECT.length} read and write attempts refused or came back empty, nothing changed`);

// ---------------------------------------------------------------------------
// 3. Mixed references: a Kairos admin points a Kairos record at Supermology's
// ---------------------------------------------------------------------------
const krsDeptId = KRS.S.dept.OPS_WH || KRS.S.dept['OPS-WH'] || Object.values(KRS.S.dept)[1];
const krsEmpId = KRS.S.emp[KRS.plain.key];
const mixes = [
  ['POST', '/employees', { employeeNumber: `KRS-X${randomBytes(2).toString('hex')}`, firstName: 'Cross', lastName: 'Ref', email: `cross.${randomBytes(3).toString('hex')}@kairoslogistics.in`, hireDate: '2026-12-01', employmentType: 'FULL_TIME', departmentId: spmDeptId, managerId: spmEmpId }, 'new Kairos employee placed in a Supermology department under a Supermology manager'],
  ['PUT', `/employees/${krsEmpId}`, { managerId: spmEmpId }, 'Kairos employee given a Supermology manager'],
  ['PUT', `/departments/${krsDeptId}`, { headId: spmEmpId, parentId: spmDeptId }, 'Kairos department headed by a Supermology person'],
  ['POST', '/payroll/salary-records', { employeeId: spmEmpId, effectiveDate: '2026-12-01', components: [{ name: 'Basic Salary', type: 'EARNING', amount: 1 }], currency: 'INR', reason: 'probe' }, 'salary record written for a Supermology employee'],
  ['POST', '/payroll/payslips', { employeeId: spmEmpId, year: 2026, month: 12 }, 'payslip made for a Supermology employee'],
  ['POST', '/leaves/balances/opening', { balances: [{ employeeId: spmEmpId, leaveTypeId: KRS.S.lt.EL, days: 50 }] }, 'leave balance given to a Supermology employee'],
  ['POST', '/payroll/tax-openings', { openings: [{ employeeId: spmEmpId, financialYear: '2026-27', grossSalary: 1, tdsDeducted: 1 }] }, 'tax opening written for a Supermology employee'],
  ['POST', '/attendance/bulk', { records: [{ employeeId: spmEmpId, date: '2026-12-14', status: 'ABSENT' }] }, 'attendance marked for a Supermology employee'],
];
for (const [m, path, body, label] of mixes) {
  const r = await api.call(m, path, { token: tok.krsAdmin, body });
  let crossed = false;
  if (r.ok) {
    // Did it really store a link to the other company? Look for Supermology ids in what came back or was written.
    // Bulk endpoints answer 200 with a per-row error list that names the refused id, so for those
    // only what reached the database counts.
    const dbChecked = path === '/attendance/bulk' || path.includes('balances/opening');
    crossed = !dbChecked && foreignIds(r.data, KRS.S.tenantId).length > 0;
    if (!crossed && path === `/employees/${krsEmpId}`) crossed = String((await snapshot('employees', krsEmpId))?.managerId) === spmEmpId;
    if (!crossed && path.startsWith('/departments/')) { const d = await snapshot('departments', krsDeptId); crossed = String(d?.headId) === spmEmpId || String(d?.parentId) === spmDeptId; }
    if (!crossed && path === '/attendance/bulk') crossed = !!(await db.collection('attendancerecords').findOne({ employeeId: new mongoose.Types.ObjectId(spmEmpId), date: { $gte: new Date('2026-12-14'), $lt: new Date('2026-12-15') }, tenantId: new mongoose.Types.ObjectId(KRS.S.tenantId) }));
    if (!crossed && path.includes('balances/opening')) crossed = !!(await db.collection('leavebalances').findOne({ employeeId: new mongoose.Types.ObjectId(spmEmpId), tenantId: new mongoose.Types.ObjectId(KRS.S.tenantId) }));
  }
  probe('mixed', `Kairos admin cannot link: ${label}`, !crossed, `${m} ${path.replace(/[0-9a-f]{24}/g, ':id')} -> ${r.status}${crossed ? ', and the link to Supermology was stored' : ''}`);
}

// ---------------------------------------------------------------------------
// 4. Settings: one company's changes must not reach the other
// ---------------------------------------------------------------------------
{
  const spmCfg = await api.get('/payroll/config', { token: tok.spmAdmin });
  const krsCfg = await api.get('/payroll/config', { token: tok.krsAdmin });
  const sw = spmCfg.data?.workingDaysPerWeek; const kw = krsCfg.data?.workingDaysPerWeek;
  probe('settings', 'Each company keeps its own working week and pay day', sw === 5 && kw === 6 && spmCfg.data?.payDay !== krsCfg.data?.payDay, `Supermology ${sw}-day week, pay day ${spmCfg.data?.payDay}; Kairos ${kw}-day week, pay day ${krsCfg.data?.payDay}`);
  const spmBefore = (await api.get('/tenants/current', { token: tok.spmAdmin })).data?.settings;
  const krsT = (await api.get('/tenants/current', { token: tok.krsAdmin })).data;
  const put = await api.put(`/tenants/${KRS.S.tenantId}`, { token: tok.krsAdmin, body: { settings: { ...(krsT?.settings || {}), timezone: 'Asia/Kolkata', dateFormat: 'MM/DD/YYYY', probe: 'kairos-only' } } });
  const spmAfter = (await api.get('/tenants/current', { token: tok.spmAdmin })).data?.settings;
  probe('settings', "Kairos changing its own settings leaves Supermology's alone", put.ok && JSON.stringify(spmBefore) === JSON.stringify(spmAfter), `Kairos settings update ${put.status}; Supermology settings ${JSON.stringify(spmBefore) === JSON.stringify(spmAfter) ? 'unchanged' : 'changed'}`);
  const spmTypes = (await api.get('/leaves/types', { token: tok.spmAdmin })).data;
  const krsTypes = (await api.get('/leaves/types', { token: tok.krsAdmin })).data;
  const days = (arr, code) => (Array.isArray(arr) ? arr : arr?.data || []).find((t) => t.code === code)?.defaultDays;
  probe('settings', 'Each company keeps its own leave rules (same leave codes, different days)', days(spmTypes, 'CL') !== days(krsTypes, 'CL') && days(krsTypes, 'CL') === 8, `Casual leave: Supermology ${days(spmTypes, 'CL')} days, Kairos ${days(krsTypes, 'CL')} days`);
}

// ---------------------------------------------------------------------------
// 5. One person, two companies: a consultant both companies make an admin
// ---------------------------------------------------------------------------
{
  const email = `payroll.consultant.${randomBytes(3).toString('hex')}@ledgerpartners.in`;
  const pwS = `Sp!${randomBytes(9).toString('base64url')}`;
  const pwK = `Kr!${randomBytes(9).toString('base64url')}`;
  const a1 = await api.post(`/tenants/${SPM.S.tenantId}/admins`, { token: tok.platform, body: { email, password: pwS, firstName: 'Meera', lastName: 'Consultant' } });
  const a2 = await api.post(`/tenants/${KRS.S.tenantId}/admins`, { token: tok.platform, body: { email, password: pwK, firstName: 'Meera', lastName: 'Consultant' } });
  probe('shared-person', 'The platform owner can make one consultant an admin in both companies', a1.ok && a2.ok, `Supermology ${a1.status}, Kairos ${a2.status}`);
  const lS = await api.post('/auth/login', { body: { email, password: pwS } });
  const lK = await api.post('/auth/login', { body: { email, password: pwK } });
  const tS = lS.ok ? tenantName.get(String(lS.data.user.tenantId)) : null;
  const tK = lK.ok ? tenantName.get(String(lK.data.user.tenantId)) : null;
  probe('shared-person', 'The consultant can sign in to either company from the normal sign-in page', lS.ok && lK.ok && tS === 'Supermology' && tK === 'Kairos', `Supermology password -> ${lS.status}${tS ? ` (${tS})` : ''}; Kairos password -> ${lK.status}${tK ? ` (${tK})` : ''}`);
  const lS2 = await api.post('/auth/login', { body: { email, password: pwS, tenantId: SPM.S.tenantId } });
  const lK2 = await api.post('/auth/login', { body: { email, password: pwK, tenantId: KRS.S.tenantId } });
  probe('shared-person', 'Naming the company at sign-in works for both', lS2.ok && lK2.ok, `with company named: Supermology ${lS2.status}, Kairos ${lK2.status} (the web sign-in page never sends a company)`);
  // Same password at both: CRMX must ask which company, not pick one silently.
  const email3 = `hr.partner.${randomBytes(3).toString('hex')}@ledgerpartners.in`;
  const pw3 = `Hp!${randomBytes(9).toString('base64url')}`;
  // Kairos's plan allows 3 admins and already has them, so the platform owner raises it first.
  await api.put(`/tenants/${KRS.S.tenantId}`, { token: tok.platform, body: { maxAdmins: 5 } });
  const r1 = await api.post(`/tenants/${SPM.S.tenantId}/admins`, { token: tok.platform, body: { email: email3, password: pw3, firstName: 'Ravi', lastName: 'Partner' } });
  const r2 = await api.post(`/tenants/${KRS.S.tenantId}/admins`, { token: tok.platform, body: { email: email3, password: pw3, firstName: 'Ravi', lastName: 'Partner' } });
  if (!r1.ok || !r2.ok) console.log(`adding Ravi: Supermology ${r1.status}, Kairos ${r2.status} ${JSON.stringify(r2.data)}`);
  const both = await api.post('/auth/login', { body: { email: email3, password: pw3 } });
  const names3 = (both.data?.companies || []).map((c) => c.name).sort().join(', ');
  const pick = both.data?.companies?.find((c) => c.name.startsWith('Kairos'));
  const picked = pick ? await api.post('/auth/login', { body: { email: email3, password: pw3, tenantId: pick.tenantId } }) : { ok: false, status: 'n/a' };
  probe('shared-person', 'With the same password at both, sign-in asks which company', both.status === 409 && (both.data?.companies || []).length === 2 && picked.ok, `sign-in -> ${both.status}${names3 ? ` offering ${names3}` : ''}; choosing Kairos -> ${picked.status}`);
}

// ---------------------------------------------------------------------------
// 6. Subscriptions: limits, plan changes and suspension
// ---------------------------------------------------------------------------
{
  const list = await api.get('/tenants', { token: tok.platform });
  const arr = Array.isArray(list.data) ? list.data : list.data?.data || list.data?.tenants || [];
  const row = (id) => arr.find((t) => String(t._id) === id);
  const s = row(SPM.S.tenantId); const k = row(KRS.S.tenantId);
  const actual = async (id) => db.collection('employees').countDocuments({ tenantId: new mongoose.Types.ObjectId(id), deletedAt: null, status: { $in: ['ACTIVE', 'ON_LEAVE', 'PROBATION', 'NOTICE_PERIOD'] } });
  const aS = await actual(SPM.S.tenantId); const aK = await actual(KRS.S.tenantId);
  probe('platform', 'The platform owner sees both companies with plan and head count', !!s && !!k, s && k ? `Supermology ${s.subscriptionTier}, ${s._count?.employees} employees listed (${aS} current), limit ${s.maxEmployees}; Kairos ${k.subscriptionTier}, ${k._count?.employees} listed (${aK} current), limit ${k.maxEmployees}` : `list returned ${list.status}`);
  probe('platform', "The platform owner's head count matches the people still employed", s && k && s._count?.employees === aS && k._count?.employees === aK, `listed ${s?._count?.employees}/${k?._count?.employees} vs current ${aS}/${aK} (people who left are still counted if these differ)`);
  probe('platform', 'A company admin cannot see the list of all customers', (await api.get('/tenants', { token: tok.krsAdmin })).status === 403, 'GET /tenants as Kairos admin');

  const up = await api.put(`/tenants/${KRS.S.tenantId}`, { token: tok.platform, body: { subscriptionTier: 'ENTERPRISE', maxEmployees: 500, subscriptionStatus: 'PAST_DUE' } });
  const t1 = await db.collection('tenants').findOne({ _id: new mongoose.Types.ObjectId(KRS.S.tenantId) });
  probe('platform', 'The platform owner can upgrade a company or mark it unpaid', up.ok && t1.subscriptionTier === 'ENTERPRISE' && t1.maxEmployees === 500, `PUT answered ${up.status}; plan now ${t1.subscriptionTier}, limit ${t1.maxEmployees}, status ${t1.subscriptionStatus}`);

  // Put Kairos back on its 300-person plan, then hire past it.
  const back = await api.put(`/tenants/${KRS.S.tenantId}`, { token: tok.platform, body: { subscriptionTier: 'PROFESSIONAL', maxEmployees: 300, subscriptionStatus: 'ACTIVE' } });
  const kAdminChange = await api.put(`/tenants/${KRS.S.tenantId}`, { token: tok.krsAdmin, body: { maxEmployees: 5000 } });
  probe('platform', "A company admin cannot raise their own plan limit", !kAdminChange.ok, `Kairos admin asking for 5000 seats -> ${kAdminChange.status}`);
  const cap = back.ok ? 300 : t1.maxEmployees;
  const now = await actual(KRS.S.tenantId);
  let made = 0; let refused = 0;
  for (let i = 0; i < cap - now + 5; i++) {
    const tag = randomBytes(3).toString('hex');
    const r = await api.post('/employees', { token: tok.krsAdmin, body: { employeeNumber: `KRSCAP${tag}`, firstName: 'Seasonal', lastName: `Loader ${i}`, email: `seasonal.${tag}@kairoslogistics.in`, hireDate: '2026-12-15', employmentType: 'CONTRACT', departmentId: krsDeptId } });
    if (r.ok) made++; else refused++;
  }
  const finalK = await actual(KRS.S.tenantId);
  probe('platform', `Kairos cannot go past its ${cap}-person plan`, finalK <= cap, `started at ${now}, ${made} more hired, ${refused} refused, now ${finalK}`);

  // Suspension: the owner switches a company off through the API (the database is the fallback for older builds).
  const off = await api.put(`/tenants/${KRS.S.tenantId}`, { token: tok.platform, body: { subscriptionStatus: 'SUSPENDED' } });
  if (!off.ok) await db.collection('tenants').updateOne({ _id: new mongoose.Types.ObjectId(KRS.S.tenantId) }, { $set: { isActive: false, subscriptionStatus: 'CANCELLED' } });
  const stillIn = await api.get('/employees', { token: tok.krsAdmin, query: { limit: 1 } });
  const newLogin = await api.post('/auth/login', { body: { email: KRS.hr.email, password: KRS.password } });
  probe('platform', 'A switched-off company loses access', !stillIn.ok && !newLogin.ok, `after switching Kairos off: open session ${stillIn.status}, new sign-in ${newLogin.status}`);
  const spmStill = await api.get('/employees', { token: tok.spmAdmin, query: { limit: 1 } });
  probe('platform', 'Switching one company off leaves the other working', spmStill.ok, `Supermology ${spmStill.status}`);
  const on = await api.put(`/tenants/${KRS.S.tenantId}`, { token: tok.platform, body: { subscriptionStatus: 'ACTIVE', isActive: true } });
  if (!on.ok) await db.collection('tenants').updateOne({ _id: new mongoose.Types.ObjectId(KRS.S.tenantId) }, { $set: { isActive: true, subscriptionStatus: 'ACTIVE' } });
  const backIn = await api.post('/auth/login', { body: { email: KRS.hr.email, password: KRS.password } });
  probe('platform', 'The platform owner can switch a company off and back on from CRMX', off.ok && on.ok && backIn.ok, `switch off ${off.status}, back on ${on.status}, sign-in after ${backIn.status}`);
}

// ---------------------------------------------------------------------------
// 7. Outsiders: the public sign-up form
// ---------------------------------------------------------------------------
{
  const email = `stranger.${randomBytes(3).toString('hex')}@gmail.com`;
  const r = await api.post('/auth/register', { body: { email, password: throwawayPassword(), firstName: 'Random', lastName: 'Stranger', tenantId: KRS.S.tenantId } });
  // the sign-up form normalises Gmail addresses (drops the dots), so match on the random tag
  const u = await db.collection('users').findOne({ email: new RegExp(email.split('@')[0].replace(/\./g, '') + '@') });
  probe('outsiders', 'A stranger cannot add themselves to Kairos by knowing its id', !u, `sign-up with Kairos's id answered ${r.status}${u ? `, and a ${u.status} account now waits in Kairos's approval queue` : ''}`);
  const email2 = `fake.${randomBytes(3).toString('hex')}@supermology.com`;
  const r2 = await api.post('/auth/register', { body: { email: email2, password: throwawayPassword(), firstName: 'Fake', lastName: 'Staff', tenantId: KRS.S.tenantId } });
  const u2 = await db.collection('users').findOne({ email: email2 });
  probe('outsiders', "A Supermology address cannot sign up into Kairos", !u2 || tenantName.get(String(u2.tenantId)) !== 'Kairos', `answered ${r2.status}${u2 ? `, account created in ${tenantName.get(String(u2.tenantId))}` : ''}`);
}

await mongoose.disconnect();
const breaks = results.filter((r) => !r.holds);
writeFileSync(join(ROOT, 'probes.json'), JSON.stringify(results, null, 1));
const md = ['# Two-company probes', '', `${results.length} probes, ${results.length - breaks.length} hold, ${breaks.length} break.`, '', '| Area | Check | Result | Detail |', '|---|---|---|---|',
  ...results.map((r) => `| ${r.area} | ${r.name} | ${r.holds ? 'holds' : '**breaks**'} | ${String(r.detail).replace(/\|/g, '/')} |`)];
writeFileSync(join(ROOT, 'probes.md'), md.join('\n') + '\n');
console.log(`\n${results.length} probes, ${breaks.length} break`);
