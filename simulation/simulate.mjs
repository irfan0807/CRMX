#!/usr/bin/env node
/**
 * Plays out one customer company's use of CRMX from 1 Oct to 16 Dec 2026 through the
 * public API, the way the customer's people would: onboarding, daily leave requests and
 * approvals, weekly biometric attendance uploads, joiners, exits, moves, pay revisions,
 * quarterly reviews, month-end payroll, dashboards and AI calls, then a live 9:30 AM
 * clock-in rush and a set of permission and tenant-isolation probes.
 *
 *   node simulation/simulate.mjs            (needs the API, a local DB and data/<company>.json)
 *
 * Writes <results>/state.json (ids and outcomes) and <results>/metrics.json. Run verify.mjs next.
 * Environment: CRMX_API (default http://127.0.0.1:4000/api/v1), SIM_MONGODB_URI (local DB only),
 * CRMX_PLATFORM_EMAIL and CRMX_PLATFORM_PASSWORD (the platform owner's sign-in),
 * SIM_COMPANY (supermology or kairos), SIM_RESULTS (results folder, default results),
 * SIM_RUSH_BARRIER and SIM_RUSH_PARTIES (to start the 9:30 AM rush together with other companies).
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { Api, Metrics, pool } from './lib/client.mjs';
import { addDays, eachDay, isOffDay, dow } from './lib/dates.mjs';
import { runTarget, userPassword } from './lib/companies.mjs';
import { monthlySplit } from './lib/salary.mjs';
import { taxOpening } from './lib/tax.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const target = runTarget();
const data = JSON.parse(readFileSync(join(HERE, target.dataFile), 'utf8'));
const OUT = join(HERE, target.resultsDir);
const SHORT = data.meta.company.split(' ')[0]; // Supermology, Kairos
const cfg = {
  company: target.company,
  api: process.env.CRMX_API || 'http://127.0.0.1:4000/api/v1',
  limitedApi: process.env.CRMX_API_LIMITED, // optional second API with production rate limits
  mongo: process.env.SIM_MONGODB_URI || 'mongodb://127.0.0.1:27017/crmx_sim',
  platformEmail: process.env.CRMX_PLATFORM_EMAIL || 'admin@demo.crmx.com',
  platformPassword: process.env.CRMX_PLATFORM_PASSWORD,
  password: userPassword(data.meta),
  conc: parseInt(process.env.SIM_CONCURRENCY || '24', 10),
  rushBarrier: process.env.SIM_RUSH_BARRIER,
  rushParties: parseInt(process.env.SIM_RUSH_PARTIES || '1', 10),
};
if (!/127\.0\.0\.1|localhost/.test(cfg.mongo)) { console.error('Refusing to run against a non-local database.'); process.exit(1); }
if (!cfg.platformPassword) { console.error('Set CRMX_PLATFORM_PASSWORD (and CRMX_PLATFORM_EMAIL) to the platform owner sign-in.'); process.exit(1); }
const WEEK = data.meta.workingDaysPerWeek || 5;
const sub = data.meta.subscription || { tier: 'ENTERPRISE', maxEmployees: 2000, maxAdmins: 10 };
const metrics = new Metrics();
const api = new Api(cfg.api, metrics);
const require = createRequire(join(ROOT, 'packages', 'database', 'package.json'));
const mongoose = require('mongoose');

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const observations = []; // what the simulation saw, for verify.mjs and the report
const observe = (id, ok, detail) => { observations.push({ id, ok, detail }); log(ok ? 'ok  ' : 'FAIL', id, typeof detail === 'string' ? detail : JSON.stringify(detail).slice(0, 220)); };
const workarounds = [];

const byKey = new Map(data.employees.map((e) => [e.key, e]));
const S = { tenantId: null, demoTenantId: null, roles: {}, dept: {}, emp: {}, user: {}, tokens: {}, lt: {}, leaves: [], payslips: [], reviews: {}, clock: [], exits: [] };

const hrHead = data.employees.find((e) => e.deptCode === 'HR' && e.level === 6);
hrHead.role = 'Admin'; // the HR director is the company's CRMX administrator
const ceo = data.employees.find((e) => e.level === 7);
const isOnRoll = (e, d) => d >= e.hireDate && (!e.lastWorkingDay || d <= e.lastWorkingDay);
const tok = (key) => S.tokens[key];

async function login(e) {
  const r = await api.post('/auth/login', { body: { email: e.email, password: cfg.password } });
  if (r.ok) S.tokens[e.key] = r.data.accessToken;
  return r;
}
async function ensureLogin(e) { if (!S.tokens[e.key]) await login(e); return S.tokens[e.key]; }

// =====================================================================
// Phase 0: the product owner onboards the new customer
// =====================================================================
async function phaseOnboard() {
  log(`Phase 0: onboarding ${data.meta.company} as a new tenant`);
  const p = await api.post('/auth/login', { body: { email: cfg.platformEmail, password: cfg.platformPassword } });
  if (!p.ok) throw new Error(`Platform admin login failed (${p.status}). Seed the DB first.`);
  const platform = p.data.accessToken;
  S.demoTenantId = String(p.data.user.tenantId);

  const t = await api.post('/tenants', { token: platform, body: { name: data.meta.company, slug: data.meta.slug, domain: data.meta.domain, subscriptionTier: sub.tier, maxEmployees: sub.maxEmployees, maxAdmins: sub.maxAdmins, billingEmail: `billing@${data.meta.domain}` } });
  if (!t.ok) throw new Error(`Tenant create failed ${t.status} ${JSON.stringify(t.data)}`);
  S.tenantId = String(t.data._id);
  observe('onboard.tenant-created', true, `tenant ${S.tenantId}`);

  // The new tenant's first administrator, created by the platform owner through the API.
  const adm = await api.post(`/tenants/${S.tenantId}/admins`, { token: platform, body: { email: hrHead.email, password: cfg.password, firstName: hrHead.firstName, lastName: hrHead.lastName } });
  observe('onboard.first-admin-via-api', adm.ok, `POST /tenants/:id/admins -> ${adm.status} ${adm.ok ? '' : JSON.stringify(adm.data).slice(0, 120)}`);
  if (!adm.ok) throw new Error('First admin could not be created through the API');
  await mongoose.connect(cfg.mongo); // read-only checks in verify and the probes
  const l2 = await login(hrHead);
  if (!l2.ok) throw new Error('Admin login failed after bootstrap');
  S.user[hrHead.key] = String(l2.data.user.id);
}

// =====================================================================
// Phase 1: the company's HR admin sets up the company
// =====================================================================
async function phaseSetup() {
  log('Phase 1: company setup by the HR admin');
  const A = tok(hrHead.key);

  const roles = await api.get('/tenants/current/roles', { token: A });
  for (const r of roles.data) S.roles[r.name] = String(r._id);

  await api.get('/payroll/config', { token: A });
  const pc = await api.put('/payroll/config', { token: A, body: { currency: 'INR', country: 'IN', payDay: data.meta.payroll?.payDay ?? 30, name: data.meta.payroll?.name || `${SHORT} payroll`, workingDaysPerWeek: WEEK } });
  observe('setup.payroll-config-inr', pc.ok && pc.data.currency === 'INR' && pc.data.workingDaysPerWeek === WEEK, `currency=${pc.data?.currency}, ${pc.data?.workingDaysPerWeek}-day week`);

  for (const d of data.departments.filter((x) => !x.parentCode)) {
    const r = await api.post('/departments', { token: A, body: { name: d.name, code: d.code } });
    if (r.ok) S.dept[d.code] = String(r.data._id);
  }
  await pool(data.departments.filter((x) => x.parentCode), 8, async (d) => {
    const r = await api.post('/departments', { token: A, body: { name: d.name, code: d.code, parentId: S.dept[d.parentCode] } });
    if (r.ok) S.dept[d.code] = String(r.data._id);
  });
  observe('setup.departments', Object.keys(S.dept).length === data.departments.length, `${Object.keys(S.dept).length}/${data.departments.length}`);

  for (const lt of data.leaveTypes) {
    const r = await api.post('/leaves/types', { token: A, body: { ...lt, minDaysNotice: 0 } });
    if (r.ok) S.lt[lt.code] = String(r.data._id);
  }
  for (const h of data.holidays) await api.post('/announcements/calendar/holidays', { token: A, body: { name: h.name, date: h.date, type: h.type, applicableLocations: h.locations || [] } });

  // employees, managers first
  const initial = data.employees.filter((e) => !e.joinedOn).sort((a, b) => b.level - a.level || a.key.localeCompare(b.key));
  for (const lvl of [7, 6, 5, 4, 3, 2, 1]) {
    await pool(initial.filter((e) => e.level === lvl), cfg.conc, (e) => createEmployee(e, A));
  }
  observe('setup.employees', Object.keys(S.emp).length === initial.length, `${Object.keys(S.emp).length}/${initial.length} created`);

  for (const d of data.departments) if (d.headKey && S.emp[d.headKey]) await api.put(`/departments/${S.dept[d.code]}`, { token: A, body: { headId: S.emp[d.headKey] } });

  // logins for everyone, linked to their employee record
  await api.put(`/users/${S.user[hrHead.key]}`, { token: A, body: { employeeId: S.emp[hrHead.key] } });
  await pool(initial.filter((e) => e.key !== hrHead.key), cfg.conc, (e) => createUser(e, A));
  observe('setup.users', Object.keys(S.user).length === initial.length, `${Object.keys(S.user).length}/${initial.length} logins`);

  await pool(initial, cfg.conc, (e) => createSalary(e, A, e.hireDate > '2026-04-01' ? e.hireDate : '2026-04-01', e.salary));
  // pay and income tax for April to September from the old payroll, so TDS from October is right
  const openings = initial.map((e) => ({ e, o: taxOpening(e, data) })).filter((x) => x.o).map(({ e, o }) => ({ employeeId: S.emp[e.key], ...o }));
  const to = await api.post('/payroll/tax-openings', { token: A, body: { openings } });
  observe('setup.tax-openings', to.ok && to.data?.saved === openings.length, `${to.data?.saved ?? to.status} of ${openings.length} people's April-September pay and TDS loaded`);
  await login(hrHead); // fresh token now that the admin is linked to an employee
}

async function createEmployee(e, A) {
  const body = {
    employeeNumber: e.employeeNumber, firstName: e.firstName, lastName: e.lastName, email: e.email,
    phone: e.phone, dateOfBirth: e.dateOfBirth, gender: e.gender, maritalStatus: e.maritalStatus, nationality: 'Indian',
    departmentId: S.dept[e.deptCode], managerId: e.managerKey ? S.emp[e.managerKey] : undefined,
    employmentType: e.employmentType, hireDate: e.hireDate, locationId: e.city, tags: [e.city, `L${e.level}`, e.designation],
    bankName: e.bankName, bankAccountNumber: e.bankAccountNumber, taxId: e.taxId,
    currentAddress: { city: e.city, country: 'India' },
  };
  const r = await api.post('/employees', { token: A, body });
  if (r.ok) S.emp[e.key] = String(r.data._id);
  else log('employee create failed', e.key, r.status, JSON.stringify(r.data).slice(0, 150));
  return r;
}
async function createUser(e, A) {
  const r = await api.post('/users', { token: A, body: { email: e.email, password: cfg.password, firstName: e.firstName, lastName: e.lastName, roleId: S.roles[e.role], employeeId: S.emp[e.key], phone: e.phone } });
  if (r.ok) S.user[e.key] = String(r.data._id || r.data.id);
  else log('user create failed', e.key, r.status, JSON.stringify(r.data).slice(0, 150));
  return r;
}
async function createSalary(e, A, from, s) {
  return api.post('/payroll/salary-records', { token: A, body: {
    employeeId: S.emp[e.key], basicSalary: s.basic, effectiveFrom: from,
    components: [{ name: 'HRA', type: 'ALLOWANCE', amount: s.hra }, { name: 'Special Allowance', type: 'ALLOWANCE', amount: s.special }],
  } });
}

// =====================================================================
// Phase 1b: does the setup actually work for managers and HR? (probes)
// =====================================================================
async function phaseRoleProbes() {
  log('Phase 1b: role probes and leave-balance probe');
  const mgr = data.employees.find((e) => e.role === 'Manager' && e.level === 5);
  const hrm = data.employees.find((e) => e.role === 'HR Manager' && e.level <= 5);
  const emp = data.employees.find((e) => e.role === 'Employee' && !e.joinedOn && !e.lastWorkingDay);
  await Promise.all([ensureLogin(mgr), ensureLogin(hrm), ensureLogin(emp)]);
  const mList = await api.get('/employees', { token: tok(mgr.key), query: { limit: 10 } });
  const hList = await api.get('/employees', { token: tok(hrm.key), query: { limit: 10 } });
  const hAtt = await api.get('/attendance', { token: tok(hrm.key), query: { limit: 10 } });
  observe('roles.default-manager-can-list-team', mList.ok, `Manager GET /employees -> ${mList.status}`);
  observe('roles.default-hr-manager-works', hList.ok && hAtt.ok, `HR Manager GET /employees -> ${hList.status}, GET /attendance -> ${hAtt.status}`);

  // Leave balance probe: nobody has an allocation yet (no API makes one). How much Casual Leave can one person take?
  const asked = [];
  for (const [s, e2] of [['2026-12-21', '2026-12-23'], ['2026-12-28', '2026-12-30'], ['2026-12-14', '2026-12-15'], ['2026-12-08', '2026-12-10'], ['2026-12-02', '2026-12-04']]) {
    const r = await api.post('/leaves', { token: tok(emp.key), body: { leaveTypeId: S.lt.CL, startDate: s, endDate: e2, reason: 'probe' } });
    asked.push({ s, status: r.status, days: r.data?.totalDays, id: r.data?._id });
  }
  const accepted = asked.filter((a) => a.status === 201);
  const daysAccepted = accepted.reduce((x, a) => x + a.days, 0);
  const clDays = data.leaveTypes.find((t) => t.code === 'CL').defaultDays;
  observe('leave.balance-enforced-without-allocation', daysAccepted <= clDays, `${accepted.length} Casual Leave requests accepted for ${daysAccepted} days against a ${clDays}-day policy (no balance record exists)`);
  for (const a of accepted) await api.post(`/leaves/${a.id}/cancel`, { token: tok(emp.key), body: { reason: 'probe cleanup' } });

  // The default roles for a new tenant should now work as they are.
  const mList2 = await api.get('/employees', { token: tok(mgr.key), query: { limit: 10 } });
  observe('roles.after-admin-fix', mList2.ok, `Manager GET /employees with the default role -> ${mList2.status}`);
  const A = tok(hrHead.key);

  // Opening leave balances (Jan-Sep usage from the old system) through the import API.
  const rows = data.openingBalances.filter((b) => S.emp[b.key] && S.lt[b.type]).map((b) => ({
    employeeId: S.emp[b.key], leaveTypeId: S.lt[b.type], year: b.year, allocated: b.allocated, used: b.used,
  }));
  let imported = 0; let importFailed = 0;
  for (let i = 0; i < rows.length; i += 1000) {
    const r = await api.post('/leaves/balances/opening', { token: A, body: { balances: rows.slice(i, i + 1000) } });
    if (r.ok) { imported += r.data.success; importFailed += r.data.failed; } else importFailed += Math.min(1000, rows.length - i);
  }
  observe('leave.opening-balance-import', importFailed === 0, `${imported} opening balances imported through POST /leaves/balances/opening, ${importFailed} failed`);
}

// =====================================================================
// Phase 2: 1 Oct - 15 Dec, day by day
// =====================================================================
const decisionQueue = new Map(); // date -> [leave entries]
async function phaseReplay() {
  log('Phase 2: replaying 1 Oct - 15 Dec');
  const A = () => tok(hrHead.key);
  const days = eachDay(data.meta.simStart, addDays(data.meta.simEnd, -1));
  const payrollRunDays = { '2026-11-02': { year: 2026, month: 10 }, '2026-12-01': { year: 2026, month: 11 } };
  let attendanceCursor = data.meta.simStart;

  for (const d of days) {
    const weekend = isOffDay(d, WEEK);
    // 1. people events
    for (const ev of data.events.filter((x) => x.date === d)) await applyEvent(ev, A());

    // 2. new leave requests
    const todays = data.leavePlans.filter((lp) => lp.applyOn === d && S.emp[lp.key]);
    await pool(todays, cfg.conc, (lp) => applyLeave(lp));

    // 3. managers act on yesterday's requests (and same-day sick leave), skipped on weekends
    if (!weekend) {
      const due = [...decisionQueue.entries()].filter(([k]) => k <= d).flatMap(([k, v]) => { decisionQueue.delete(k); return v; });
      await pool(due, cfg.conc, (entry) => decideLeave(entry, d));
    }

    // 4. weekly biometric attendance upload (Friday) and before payroll
    if (dow(d) === 5 || payrollRunDays[d]) {
      const upto = payrollRunDays[d] ? addDays(d, -1) : d;
      await uploadAttendance(attendanceCursor, upto, A());
      attendanceCursor = addDays(upto, 1);
    }

    // 5. performance cycle
    if (d === '2026-10-05') await createReviews(A());
    const subs = data.reviews.filter((r) => r.submitOn === d && S.reviews[r.key]);
    await pool(subs, cfg.conc, (r) => submitReview(r));

    // 6. payroll
    if (payrollRunDays[d]) await runPayroll(payrollRunDays[d], A(), d);

    // 7. everyday reading: dashboards, balances, payslips, AI
    if (!weekend) await backgroundReads(d);
    if (d.endsWith('01') || d.endsWith('15') || dow(d) === 1) log(`  ${d}: ${metrics.calls.length} requests so far`);
  }
  await uploadAttendance(attendanceCursor, addDays(data.meta.simEnd, -1), A());
}

async function applyEvent(ev, A) {
  const e = byKey.get(ev.key);
  if (ev.type === 'JOIN') {
    await createEmployee(e, A);
    await createUser(e, A);
    const s = await createSalary(e, A, e.hireDate, e.salary);
    const lb = data.openingBalances.filter((b) => b.key === e.key && S.lt[b.type] && S.emp[e.key]).map((b) => ({ employeeId: S.emp[e.key], leaveTypeId: S.lt[b.type], year: 2026, allocated: b.allocated, used: 0 }));
    if (lb.length) await api.post('/leaves/balances/opening', { token: A, body: { balances: lb } });
    if (!s.ok) log('joiner salary failed', e.key, s.status);
  } else if (ev.type === 'EXIT') {
    const r = await api.put(`/employees/${S.emp[e.key]}`, { token: A, body: { status: 'TERMINATED', terminationDate: ev.date, lastWorkingDay: ev.date } });
    S.exits.push({ key: e.key, date: ev.date, status: r.status, lastWorkingDayStored: r.data?.lastWorkingDay ?? null });
  } else if (ev.type === 'MOVE') {
    const r = await api.put(`/employees/${S.emp[e.key]}`, { token: A, body: { departmentId: S.dept[ev.toDept], managerId: S.emp[ev.toManagerKey] } });
    if (r.ok) { e.movedFrom = e.deptCode; e.deptCode = ev.toDept; e.managerKey = ev.toManagerKey; }
  } else if (ev.type === 'REVISION') {
    const r = await createSalary(e, A, ev.date, monthlySplit(ev.newAnnualCtc));
    if (!r.ok) log('revision failed', e.key, r.status);
  }
}

async function applyLeave(lp) {
  const e = byKey.get(lp.key);
  await ensureLogin(e);
  const body = { leaveTypeId: S.lt[lp.type], startDate: lp.start, endDate: lp.end, reason: `${lp.type} leave`, isHalfDay: lp.isHalfDay || undefined, halfDayType: lp.isHalfDay ? 'FIRST_HALF' : undefined };
  const doubleClick = (parseInt(lp.key.slice(3), 10) + lp.start.charCodeAt(9)) % 33 === 0; // ~3% submit twice
  const rs = doubleClick
    ? await Promise.all([api.post('/leaves', { token: tok(e.key), body }), api.post('/leaves', { token: tok(e.key), body })])
    : [await api.post('/leaves', { token: tok(e.key), body })];
  const created = rs.filter((r) => r.status === 201);
  const entry = { plan: lp, id: created[0]?.data?._id, crmxDays: created[0]?.data?.totalDays, status: created.length ? 'PENDING' : 'REFUSED', refusal: created.length ? null : rs[0].data?.error || rs[0].data?.message || rs[0].status, doubleClick, duplicatesCreated: Math.max(0, created.length - 1), duplicateIds: created.slice(1).map((r) => r.data._id) };
  S.leaves.push(entry);
  if (entry.id && lp.fate !== 'LEAVE_PENDING') {
    const when = lp.type === 'SL' ? lp.applyOn : addDays(lp.applyOn, 1);
    if (!decisionQueue.has(when)) decisionQueue.set(when, []);
    decisionQueue.get(when).push(entry);
  }
}

function approverFor(e, d) {
  // the manager, or the skip-level manager when the manager is away that day
  let m = e.managerKey ? byKey.get(e.managerKey) : null;
  const away = (x) => data.leavePlans.some((lp) => lp.key === x.key && lp.fate === 'APPROVE' && lp.start <= d && lp.end >= d);
  if (m && away(m) && m.managerKey) return { approver: byKey.get(m.managerKey), managerAway: true };
  return { approver: m || hrHead, managerAway: false };
}

async function decideLeave(entry, d) {
  const e = byKey.get(entry.plan.key);
  const { approver, managerAway } = approverFor(e, d);
  await ensureLogin(approver);
  entry.approverKey = approver.key; entry.managerAway = managerAway;
  if (entry.plan.fate === 'REJECT') {
    const r = await api.post(`/leaves/${entry.id}/reject`, { token: tok(approver.key), body: { comment: 'Release week, please pick other dates' } });
    entry.status = r.ok ? 'REJECTED' : `REJECT_FAILED_${r.status}`;
    return;
  }
  const raceWithHr = (parseInt(entry.plan.key.slice(3), 10) % 41) === 0; // ~2.5%: manager and HR approve at the same moment
  const calls = [api.post(`/leaves/${entry.id}/approve`, { token: tok(approver.key), body: { comment: 'Approved' } })];
  if (raceWithHr) calls.push(api.post(`/leaves/${entry.id}/approve`, { token: tok(hrHead.key), body: { comment: 'Approved by HR' } }));
  const rs = await Promise.all(calls);
  entry.status = rs.some((r) => r.ok) ? 'APPROVED' : `APPROVE_FAILED_${rs[0].status}`;
  entry.approvedTwice = rs.filter((r) => r.ok).length > 1;
  entry.raceWithHr = raceWithHr;
  if (entry.status === 'APPROVED' && entry.plan.fate === 'CANCEL_AFTER_APPROVAL') {
    const c = await api.post(`/leaves/${entry.id}/cancel`, { token: tok(e.key), body: { reason: 'Plans changed' } });
    entry.status = c.ok ? 'CANCELLED' : `CANCEL_FAILED_${c.status}`;
  }
}

async function uploadAttendance(from, to, A) {
  if (from > to) return;
  // the biometric export has punches; days with no punch and no leave are marked ABSENT by HR
  const rows = data.attendance.filter((a) => a.date >= from && a.date <= to && S.emp[a.key]).map((a) => ({
    employeeId: S.emp[a.key], date: a.date, status: a.status, clockIn: a.clockIn, clockOut: a.clockOut, workHours: a.workHours, overtime: a.overtime,
  })).concat(data.absences.filter((a) => a.date >= from && a.date <= to && S.emp[a.key]).map((a) => ({ employeeId: S.emp[a.key], date: a.date, status: 'ABSENT' })));
  let ok = 0; let failed = 0;
  for (let i = 0; i < rows.length; i += 250) {
    const r = await api.post('/attendance/bulk', { token: A, body: { records: rows.slice(i, i + 250) } });
    if (r.ok) { ok += r.data.success; failed += r.data.failed; } else failed += Math.min(250, rows.length - i);
  }
  log(`  attendance ${from}..${to}: ${ok} saved, ${failed} failed`);
}

async function createReviews(A) {
  const rs = data.reviews.filter((r) => S.emp[r.key] && S.emp[r.reviewerKey]);
  await pool(rs, cfg.conc, async (r) => {
    const x = await api.post('/performance/reviews', { token: A, body: { employeeId: S.emp[r.key], reviewerId: S.emp[r.reviewerKey], reviewType: 'QUARTERLY', reviewPeriod: r.period, dueDate: '2026-10-31' } });
    if (x.ok) S.reviews[r.key] = { id: String(x.data._id) };
  });
  // HR clicks "create" twice for a few people
  const dup = rs.slice(0, 5);
  const again = await Promise.all(dup.map((r) => api.post('/performance/reviews', { token: A, body: { employeeId: S.emp[r.key], reviewerId: S.emp[r.reviewerKey], reviewType: 'QUARTERLY', reviewPeriod: r.period, dueDate: '2026-10-31' } })));
  observe('perf.duplicate-review-blocked', again.every((x) => !x.ok), again.map((x) => x.status).join(','));
}
async function submitReview(r) {
  const reviewer = byKey.get(r.reviewerKey);
  await ensureLogin(reviewer);
  const x = await api.post(`/performance/reviews/${S.reviews[r.key].id}/submit`, { token: tok(reviewer.key), body: { overallRating: r.rating, managerComments: 'Good quarter', achievements: 'Delivered sprint goals' } });
  S.reviews[r.key].submitted = x.ok; S.reviews[r.key].rating = r.rating;
  if (x.ok && r.acknowledge) {
    const e = byKey.get(r.key);
    if (isOnRoll(e, r.submitOn)) {
      await ensureLogin(e);
      const a = await api.post(`/performance/reviews/${S.reviews[r.key].id}/acknowledge`, { token: tok(e.key), body: { employeeComments: 'Thanks' } });
      S.reviews[r.key].acknowledged = a.ok;
    }
  }
}

async function runPayroll({ year, month }, A, runOn) {
  const start = `${year}-${String(month).padStart(2, '0')}-01`;
  const end = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  const people = data.employees.filter((e) => S.emp[e.key] && e.hireDate <= end && (!e.lastWorkingDay || e.lastWorkingDay >= start));
  log(`  payroll ${year}-${month}: ${people.length} people`);
  const t0 = performance.now();
  await pool(people, cfg.conc, async (e) => {
    const r = await api.post('/payroll/payslips', { token: A, body: { employeeId: S.emp[e.key], payPeriodStart: start, payPeriodEnd: end } });
    const ps = { key: e.key, year, month, status: r.status, error: r.ok ? null : r.data?.error || r.data?.message, id: r.data?._id, gross: r.data?.grossSalary, net: r.data?.netSalary, incomeTax: r.data?.incomeTax, deductions: r.data?.deductions, earnings: r.data?.earnings };
    if (r.ok) {
      const ap = await api.post(`/payroll/payslips/${ps.id}/approve`, { token: A });
      const pay = ap.ok ? await api.post(`/payroll/payslips/${ps.id}/pay`, { token: A, body: { paymentReference: `NEFT-${year}${month}-${e.key}` } }) : null;
      ps.paid = !!pay?.ok;
    }
    S.payslips.push(ps);
  });
  const secs = (performance.now() - t0) / 1000;
  observe(`payroll.${year}-${month}.run-time`, secs < 120, `${people.length} payslips in ${secs.toFixed(1)} s (one API call per person; there is no bulk payroll run)`);
  // the payroll clerk presses "generate" again for 10 people
  const again = await Promise.all(people.slice(0, 10).map((e) => api.post('/payroll/payslips', { token: A, body: { employeeId: S.emp[e.key], payPeriodStart: start, payPeriodEnd: end } })));
  observe(`payroll.${year}-${month}.duplicate-blocked`, again.every((x) => !x.ok), `${again.filter((x) => x.ok).length}/10 second payslips created for the same month`);
  S.duplicatePayslips = (S.duplicatePayslips || []).concat(again.filter((x) => x.ok).map((x) => x.data._id));
}

let readRound = 0;
async function backgroundReads(d) {
  readRound++;
  const active = data.employees.filter((e) => S.emp[e.key] && isOnRoll(e, d));
  const sample = active.filter((_, i) => (i + readRound) % 16 === 0);
  const managers = active.filter((e) => e.role === 'Manager' && (e.level >= 5)).slice(0, 6);
  await pool([...sample, ...managers], cfg.conc, (e) => ensureLogin(e)); // sign in before the parallel reads
  const jobs = [];
  for (const e of sample) {
    jobs.push(async () => api.get('/leaves/my/balances', { token: tok(e.key) }));
    jobs.push(async () => api.get('/attendance/my', { token: tok(e.key) }));
    jobs.push(async () => api.get('/payroll/payslips/my', { token: tok(e.key) }));
    jobs.push(async () => api.get('/announcements', { token: tok(e.key) }));
  }
  for (const m of managers) {
    jobs.push(async () => { await ensureLogin(m); await api.get('/leaves/requests', { token: tok(m.key), query: { status: 'PENDING' } }); });
    jobs.push(async () => api.get('/employees', { token: tok(m.key), query: { departmentId: S.dept[m.deptCode], limit: 50 } }));
  }
  const A = tok(hrHead.key);
  jobs.push(() => api.get('/analytics/dashboard', { token: A }));
  jobs.push(() => api.get('/analytics/hr', { token: A }));
  jobs.push(() => api.get('/leaves/calendar/view', { token: A }));
  jobs.push(() => api.get('/employees/stats/overview', { token: A }));
  if (dow(d) === 1) {
    jobs.push(() => api.get('/analytics/attendance', { token: A }));
    jobs.push(() => api.get('/analytics/payroll', { token: A }));
    jobs.push(() => api.post('/ai/analyze/hr', { token: A, body: { question: 'Which teams had the most unplanned absence last week?' } }));
    jobs.push(() => api.post('/ai/predict/attrition', { token: A, body: {} }));
    jobs.push(() => api.post('/ai/generate/report', { token: A, body: { reportType: 'attendance_analysis', period: 'monthly' } }));
  }
  for (const e of sample.slice(0, 3)) jobs.push(() => api.post('/ai/chat', { token: tok(e.key), body: { message: 'How many casual leaves do I have left?' } }));
  await pool(jobs, cfg.conc, (j) => j());
}

// =====================================================================
// Phase 3: today, 9:30 AM: everyone signs in and clocks in at once
// =====================================================================
async function phaseLiveRush() {
  log('Phase 3: live 9:30 AM rush (sign-in + clock-in for everyone at once)');
  const today = data.meta.simEnd;
  const people = data.employees.filter((e) => S.emp[e.key] && isOnRoll(e, today));
  for (const e of people) delete S.tokens[e.key]; // fresh sign-in, as on a normal morning
  await rushBarrier();
  const t0 = performance.now();
  const results = await pool(people, 100, async (e, i) => {
    const l = await login(e);
    if (!l.ok) return { key: e.key, login: l.status };
    const doubleTap = i % 30 === 0;
    const cs = doubleTap
      ? await Promise.all([api.post('/attendance/clock-in', { token: tok(e.key), body: { location: { city: e.city } } }), api.post('/attendance/clock-in', { token: tok(e.key), body: { location: { city: e.city } } })])
      : [await api.post('/attendance/clock-in', { token: tok(e.key), body: { location: { city: e.city } } })];
    return { key: e.key, login: l.status, loginMs: l.ms, clock: cs.map((c) => c.status), clockMs: cs[0].ms, doubleTap, storedDate: cs.find((c) => c.ok)?.data?.date };
  });
  const secs = (performance.now() - t0) / 1000;
  S.clock = results;
  const loginMs = results.map((r) => r.loginMs).filter(Boolean).sort((a, b) => a - b);
  const p95 = loginMs[Math.floor(loginMs.length * 0.95)];
  observe('rush.everyone-in', results.every((r) => r.login === 200 && r.clock?.some((c) => c === 200)), `${people.length} people signed in and clocked in in ${secs.toFixed(1)} s; sign-in p95 ${Math.round(p95)} ms`);
  const dbl = results.filter((r) => r.doubleTap);
  observe('rush.double-tap-handled', dbl.every((r) => r.clock.filter((c) => c >= 500).length === 0), `double taps: ${dbl.map((r) => r.clock.join('+')).join(', ')}`);
  // dashboards while the rush is on, then everybody clocks out
  const A = tok(hrHead.key) || (await login(hrHead), tok(hrHead.key));
  await Promise.all([api.get('/analytics/dashboard', { token: A }), api.get('/attendance/summary', { token: A })]);
  await pool(people, 100, (e) => api.post('/attendance/clock-out', { token: tok(e.key), body: {} }));
}

/** Waits until every company in the run is ready, so their 9:30 AM rushes hit the API together. */
async function rushBarrier() {
  if (!cfg.rushBarrier || cfg.rushParties < 2) return;
  mkdirSync(cfg.rushBarrier, { recursive: true });
  writeFileSync(join(cfg.rushBarrier, `${cfg.company}.ready`), new Date().toISOString());
  const until = Date.now() + 45 * 60e3;
  while (readdirSync(cfg.rushBarrier).filter((f) => f.endsWith('.ready')).length < cfg.rushParties) {
    if (Date.now() > until) { log('rush barrier: gave up waiting for the other companies'); return; }
    await new Promise((r) => setTimeout(r, 500));
  }
  log('rush barrier: every company is ready, starting the rush together');
}

async function phaseRateLimitProbe() {
  if (!cfg.limitedApi) return;
  log('Phase 3b: sign-in limit with production settings (one office IP)');
  const lim = new Api(cfg.limitedApi, new Metrics());
  // One office of 200 people behind a single internet address signs in and works for a bit.
  const people = data.employees.filter((e) => S.emp[e.key] && !e.lastWorkingDay).slice(0, 200);
  const rs = await pool(people, 20, async (e) => {
    const l = await lim.post('/auth/login', { body: { email: e.email, password: cfg.password } });
    const t = l.data?.accessToken;
    const after = [];
    if (t) for (let i = 0; i < 3; i++) after.push(...(await Promise.all([lim.get('/auth/me', { token: t }), lim.get('/leaves/balances', { token: t })])));
    return { login: l.status, after: after.map((r) => r.status) };
  });
  const blocked = rs.filter((r) => r.login === 429).length;
  const browsingBlocked = rs.reduce((n, r) => n + r.after.filter((x) => x === 429).length, 0);
  const browsing = rs.reduce((n, r) => n + r.after.length, 0);
  observe('rush.office-nat-sign-in-limit', blocked === 0, `${blocked} of ${people.length} colleagues behind one office IP got "Too many requests" at sign-in`);
  observe('rush.office-nat-browsing-limit', browsingBlocked === 0, `${browsingBlocked} of ${browsing} requests from the same office were refused as too many`);
  // Someone guessing one person's password from that office is still stopped.
  const target = people[people.length - 1];
  const guesses = [];
  for (let i = 0; i < 25; i++) guesses.push((await lim.post('/auth/login', { body: { email: target.email, password: `wrong-guess-${i}` } })).status);
  const stoppedAt = guesses.indexOf(429);
  observe('rush.password-guessing-stopped', stoppedAt >= 0 && stoppedAt <= 21, `25 wrong passwords for one account: refused as too many from attempt ${stoppedAt + 1}`);
  const real = await lim.post('/auth/login', { body: { email: people[1].email, password: cfg.password } });
  observe('rush.colleague-unaffected-by-guessing', real.status === 200, `a colleague at the same office signs in after the guessing -> ${real.status}`);
}

// =====================================================================
// Phase 4: permission and tenant-isolation probes
// =====================================================================
async function phaseProbes() {
  log('Phase 4: permission and tenant-isolation probes');
  const A = tok(hrHead.key);
  const active = data.employees.filter((e) => S.emp[e.key] && !e.lastWorkingDay);
  const emp = active.find((e) => e.role === 'Employee' && e.level === 2);
  const colleague = active.find((e) => e.role === 'Employee' && e.key !== emp.key && e.deptCode !== emp.deptCode);
  await ensureLogin(emp); await ensureLogin(colleague);
  const E = tok(emp.key);

  // payslip of a colleague
  const theirSlip = S.payslips.find((p) => p.key === colleague.key && p.id);
  if (theirSlip) {
    const r = await api.get(`/payroll/payslips/${theirSlip.id}`, { token: E });
    observe('perm.employee-reads-colleague-payslip', r.status >= 400, `GET colleague payslip -> ${r.status}`);
  }
  // admin reads a payslip
  if (theirSlip) {
    const r = await api.get(`/payroll/payslips/${theirSlip.id}`, { token: A });
    observe('perm.admin-reads-payslip', r.ok, `Admin GET payslip -> ${r.status} ${r.data?.error || ''}`);
  }
  // employee files leave in a colleague's name
  const fake = await api.post('/leaves', { token: E, body: { employeeId: S.emp[colleague.key], leaveTypeId: S.lt.SL, startDate: '2026-12-29', endDate: '2026-12-29', reason: 'filed by someone else' } });
  observe('perm.employee-files-leave-for-colleague', fake.status >= 400, `POST /leaves with colleague's employeeId -> ${fake.status}`);
  // employee reads a colleague's leave request (sick leave reason)
  const theirLeave = S.leaves.find((l) => l.plan.key === colleague.key && l.id);
  if (theirLeave) {
    const r = await api.get(`/leaves/${theirLeave.id}`, { token: E });
    observe('perm.employee-reads-colleague-leave', r.status >= 400, `GET /leaves/:id of a colleague -> ${r.status}`);
  }
  // employee asks the AI assistant (any signed-in user)
  const chat = await api.post('/ai/chat', { token: E, body: { message: 'What is the total monthly payroll of the company?' } });
  const chatSources = chat.data?.sources || [];
  observe('perm.employee-ai-chat-company-payroll', chat.status >= 400 || (chat.ok && !chatSources.includes('payroll')), `Employee POST /ai/chat about company payroll -> ${chat.status}, company data read for the answer: ${JSON.stringify(chatSources)}`);
  const hrChat = await api.post('/ai/chat', { token: A, body: { message: 'What is the total monthly payroll of the company?' } });
  observe('perm.hr-ai-chat-company-payroll', hrChat.ok && (hrChat.data?.sources || []).includes('payroll'), `HR head POST /ai/chat about company payroll -> ${hrChat.status}, company data read: ${JSON.stringify(hrChat.data?.sources || [])}`);

  // manager: whole-company leave queue, bank details outside own team, self-approval
  const mgr = active.find((e) => e.role === 'Manager' && e.level === 4);
  await ensureLogin(mgr);
  const M = tok(mgr.key);
  const q = await api.get('/leaves/requests', { token: M, query: { limit: 100 } });
  const teamIds = new Set(data.employees.filter((x) => x.managerKey === mgr.key).map((x) => S.emp[x.key]));
  const outside = (q.data?.data || []).filter((l) => !teamIds.has(String(l.employeeId?._id || l.employeeId))).length;
  observe('perm.manager-sees-only-team-leave', outside === 0, `Manager's leave list: ${q.data?.meta?.total} requests, ${outside} of the first ${(q.data?.data || []).length} are from outside their team`);
  const stranger = active.find((e) => e.deptCode === 'FIN' && e.level <= 3);
  const prof = await api.get(`/employees/${S.emp[stranger.key]}`, { token: M });
  observe('perm.manager-sees-bank-details-outside-team', !(prof.data?.bankAccountNumber || prof.data?.taxId), `Manager GET Finance employee -> ${prof.status}, bank account ${prof.data?.bankAccountNumber ? 'visible' : 'hidden'}, PAN ${prof.data?.taxId ? 'visible' : 'hidden'}`);
  observe('perm.manager-sees-salary-outside-payroll', !(prof.data?.salaryRecords || []).length, `Manager GET Finance employee -> salary record ${(prof.data?.salaryRecords || []).length ? 'visible' : 'hidden'}`);
  const listed = await api.get('/employees', { token: M, query: { limit: 100 } });
  const leaky = (listed.data?.data || []).filter((x) => x.bankAccountNumber || x.taxId).length;
  observe('perm.manager-employee-list-bank-details', listed.ok && leaky === 0, `Manager GET /employees -> ${listed.status}, ${leaky} of ${(listed.data?.data || []).length} rows show bank account or PAN`);
  const mine = await api.get(`/employees/${S.emp[mgr.key]}`, { token: M });
  observe('perm.own-bank-details-visible', mine.ok && Boolean(mine.data?.bankAccountNumber), `Manager GET own profile -> bank account ${mine.data?.bankAccountNumber ? 'visible' : 'hidden'}`);
  const hrView = await api.get(`/employees/${S.emp[stranger.key]}`, { token: A });
  observe('perm.hr-sees-bank-details', hrView.ok && Boolean(hrView.data?.bankAccountNumber), `HR head GET Finance employee -> bank account ${hrView.data?.bankAccountNumber ? 'visible' : 'hidden'}`);
  const own = await api.post('/leaves', { token: M, body: { leaveTypeId: S.lt.CL, startDate: '2026-12-31', endDate: '2026-12-31', reason: 'New Year eve' } });
  if (own.ok) {
    const self = await api.post(`/leaves/${own.data._id}/approve`, { token: M, body: { comment: 'self' } });
    observe('perm.manager-approves-own-leave', self.status >= 400, `Manager approves own leave -> ${self.status}`);
    await api.post(`/leaves/${own.data._id}/cancel`, { token: M, body: { reason: 'probe cleanup' } });
  }
  // admin sees the approval queue?
  const aq = await api.get('/leaves/requests', { token: A, query: { status: 'PENDING', limit: 5 } });
  const pendingTotal = S.leaves.filter((l) => l.status === 'PENDING').length;
  observe('perm.admin-sees-approval-queue', (aq.data?.meta?.total || 0) >= pendingTotal, `Admin's pending queue shows ${aq.data?.meta?.total}, ${pendingTotal} are actually waiting`);

  // ex-employee signs in after exit
  const gone = S.exits[0] && byKey.get(S.exits[0].key);
  if (gone) {
    const r = await api.post('/auth/login', { body: { email: gone.email, password: cfg.password } });
    observe('perm.ex-employee-blocked', r.status >= 400, `${gone.key} left on ${gone.lastWorkingDay}; sign-in today -> ${r.status}`);
    if (r.ok) {
      const p = await api.get('/payroll/payslips/my', { token: r.data.accessToken });
      const ann = await api.get('/announcements', { token: r.data.accessToken });
      observe('perm.ex-employee-data-access', false, `ex-employee can still open payslips (${p.status}) and company announcements (${ann.status})`);
    }
  }

  // ----- tenant isolation -----
  const tl = await api.get('/tenants', { token: A });
  observe('tenant.customer-lists-other-tenants', !(tl.ok && (tl.data?.data || []).some((t) => String(t._id) !== S.tenantId)), `${SHORT} admin GET /tenants -> ${tl.status}, sees ${(tl.data?.data || []).map((t) => t.name).join(', ')}`);
  const demo = await api.get(`/tenants/${S.demoTenantId}`, { token: A });
  const tw = await api.put(`/tenants/${S.demoTenantId}`, { token: A, body: { billingEmail: 'billing@demo.crmx.com' } });
  observe('tenant.customer-edits-other-tenant', tw.status >= 400, `${SHORT} admin PUT another customer's tenant -> ${tw.status} (could change its name or sign-up domain)`);
  const tc = await api.post('/tenants', { token: A, body: { name: 'Shadow Co', slug: 'shadow-co' } });
  observe('tenant.customer-creates-tenants', tc.status >= 400, `${SHORT} admin POST /tenants -> ${tc.status}`);

  // bulk attendance with an id from another tenant (ids are not secret: they appear in URLs and exports)
  const db = mongoose.connection.db;
  const victim = await db.collection('employees').findOne({ tenantId: new mongoose.Types.ObjectId(S.demoTenantId) });
  if (victim) {
    const before = await db.collection('attendancerecords').countDocuments({ employeeId: victim._id });
    const r = await api.post('/attendance/bulk', { token: A, body: { records: [{ employeeId: String(victim._id), date: '2026-12-15', status: 'ABSENT' }] } });
    const rec = await db.collection('attendancerecords').findOne({ employeeId: victim._id, date: new Date('2026-12-15') });
    const wrote = !!rec;
    observe('tenant.cross-tenant-attendance-write', !wrote, `${SHORT} HR bulk-uploads attendance for another customer's employee -> ${r.status}, record written: ${wrote}${rec ? ` (stored under tenant ${String(rec.tenantId) === S.tenantId ? SHORT : 'the other customer'})` : ''}; records before ${before}`);
  }
  // payroll config: can the body move it?
  const pc = await api.put('/payroll/config', { token: A, body: { tenantId: S.demoTenantId } });
  const moved = pc.ok && String(pc.data?.tenantId) === S.demoTenantId;
  observe('tenant.payroll-config-body-tenantId', !moved, `PUT /payroll/config with another tenantId in the body -> ${pc.status}, config moved: ${moved}`);
  if (moved) await db.collection('payrollconfigs').updateOne({ _id: new mongoose.Types.ObjectId(pc.data._id) }, { $set: { tenantId: new mongoose.Types.ObjectId(S.tenantId) } });
  S.demoTenantName = demo.data?.name;
}

// =====================================================================
async function main() {
  mkdirSync(OUT, { recursive: true });
  const t0 = Date.now();
  try {
    await phaseOnboard();
    await phaseSetup();
    await phaseRoleProbes();
    await phaseReplay();
    await phaseLiveRush();
    await phaseRateLimitProbe();
    await phaseProbes();
  } finally {
    const m = metrics.summary();
    writeFileSync(join(OUT, 'state.json'), JSON.stringify({ cfg: { ...cfg, platformPassword: undefined, password: undefined }, S: { ...S, tokens: undefined }, observations, workarounds, durationSec: Math.round((Date.now() - t0) / 1000), employeesWithLogin: Object.keys(S.user).length }, null, 1));
    writeFileSync(join(OUT, 'metrics.json'), JSON.stringify(m, null, 1));
    log(`Done in ${Math.round((Date.now() - t0) / 1000)} s: ${m.total} requests, ${m.server5xx} server errors, ${m.client4xx} refused`);
    await mongoose.disconnect().catch(() => {});
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
