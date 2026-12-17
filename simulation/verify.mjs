#!/usr/bin/env node
/**
 * Compares what CRMX stored and reports after the simulation with what the synthetic
 * company says should be true, and writes <results>/report.json and <results>/report.md.
 * Uses the same SIM_COMPANY and SIM_RESULTS as simulate.mjs.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { Api, Metrics } from './lib/client.mjs';
import { expectedPayslip, onRoll } from './lib/expected.mjs';
import { expectedTds } from './lib/tax.mjs';
import { runTarget, userPassword } from './lib/companies.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(HERE, '..', 'packages', 'database', 'package.json'));
const mongoose = require('mongoose');
const target = runTarget();
const OUT = join(HERE, target.resultsDir);
const data = JSON.parse(readFileSync(join(HERE, target.dataFile), 'utf8'));
const { S, observations, workarounds, durationSec, cfg } = JSON.parse(readFileSync(join(OUT, 'state.json'), 'utf8'));
const metrics = JSON.parse(readFileSync(join(OUT, 'metrics.json'), 'utf8'));
const oid = (x) => new mongoose.Types.ObjectId(x);
const byKey = new Map(data.employees.map((e) => [e.key, e]));
const keyByEmp = new Map(Object.entries(S.emp).map(([k, v]) => [v, k]));
const TODAY = data.meta.simEnd;
const checks = [];
const check = (id, ok, detail, extra) => { checks.push({ id, ok, detail, ...(extra ? { extra } : {}) }); console.log(ok ? 'ok  ' : 'FAIL', id, detail); };
const pctOf = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '-');

await mongoose.connect(cfg.mongo);
const db = mongoose.connection.db;
const T = oid(S.tenantId);

// ---------- people ----------
const finalDept = new Map(data.employees.map((e) => [e.key, e.deptCode]));
for (const ev of data.events.filter((x) => x.type === 'MOVE')) finalDept.set(ev.key, ev.toDept);
const shouldBeActive = data.employees.filter((e) => onRoll(e, TODAY));
const emps = await db.collection('employees').find({ tenantId: T }).toArray();
const activeDb = emps.filter((e) => e.status === 'ACTIVE');
check('people.headcount', activeDb.length === shouldBeActive.length, `active in CRMX ${activeDb.length}, should be ${shouldBeActive.length}`);
let deptWrong = 0;
for (const e of activeDb) { const k = keyByEmp.get(String(e._id)); if (k && S.dept[finalDept.get(k)] !== String(e.departmentId)) deptWrong++; }
check('people.departments', deptWrong === 0, `${deptWrong} active people in the wrong department after moves`);
const exits = S.exits || [];
const lwdLost = exits.filter((x) => !x.lastWorkingDayStored).length;
check('people.exit-last-working-day', lwdLost === 0, `${lwdLost} of ${exits.length} exits lost their last working day (saved as status only)`);
const exitUsers = await db.collection('users').find({ tenantId: T, employeeId: { $in: exits.map((x) => oid(S.emp[x.key])) } }).toArray();
check('people.exit-login-disabled', exitUsers.every((u) => u.status !== 'ACTIVE'), `${exitUsers.filter((u) => u.status === 'ACTIVE').length} of ${exits.length} people who left can still sign in`);

// ---------- leave ----------
const L = S.leaves;
const created = L.filter((l) => l.id);
const daysWrong = created.filter((l) => l.crmxDays !== l.plan.workingDays);
const overCount = daysWrong.reduce((s, l) => s + (l.crmxDays - l.plan.workingDays), 0);
check('leave.days-counted', daysWrong.length === 0, `${daysWrong.length} of ${created.length} requests counted with the wrong number of days (${overCount > 0 ? '+' : ''}${overCount} days in total; weekends and holidays are counted as leave)`);
// A request for more days than are left is rightly refused: the synthetic plan didn't check the balance.
const left = new Map(data.openingBalances.map((b) => [`${b.key}|${b.type}`, b.allocated - b.used]));
const overBalance = new Set();
for (const l of [...L].sort((a, b) => a.plan.applyOn.localeCompare(b.plan.applyOn))) {
  const k = `${l.plan.key}|${l.plan.type}`;
  const avail = left.has(k) ? left.get(k) : Infinity;
  if (l.plan.workingDays > avail) { overBalance.add(l); continue; }
  if (l.id && ['APPROVED', 'PENDING'].includes(l.status)) left.set(k, avail - l.plan.workingDays);
}
const refused = L.filter((l) => !l.id && !(overBalance.has(l) && /Insufficient leave balance/.test(l.refusal || '')));
const rightlyRefused = L.filter((l) => !l.id && overBalance.has(l) && /Insufficient leave balance/.test(l.refusal || '')).length;
const refusedWhy = {};
for (const l of refused) refusedWhy[l.refusal] = (refusedWhy[l.refusal] || 0) + 1;
check('leave.valid-requests-accepted', refused.length === 0, `${refused.length} of ${L.length - rightlyRefused} genuine requests refused (${rightlyRefused} more asked for more days than were left and were rightly refused)`, refusedWhy);
const dupes = L.reduce((s, l) => s + Math.max(0, l.duplicatesCreated || 0), 0);
const doubleClicks = L.filter((l) => l.doubleClick).length;
check('leave.double-submit', dupes === 0, `${dupes} duplicate requests created from ${doubleClicks} double submits`);
const twice = L.filter((l) => l.approvedTwice).length;
const races = L.filter((l) => l.raceWithHr).length;
check('leave.double-approve', twice === 0, `${twice} of ${races} requests approved twice when manager and HR clicked together`);
const awayApprovals = L.filter((l) => l.managerAway).length;

// expected balances: opening used + approved working days (still approved at the end)
const exp = new Map();
const add = (k, t, f, v) => { const id = `${k}|${t}`; if (!exp.has(id)) exp.set(id, { used: 0, pending: 0 }); exp.get(id)[f] += v; };
for (const b of data.openingBalances) add(b.key, b.type, 'used', b.used);
for (const l of L) {
  if (l.status === 'APPROVED') add(l.plan.key, l.plan.type, 'used', l.plan.workingDays);
  if (l.status === 'PENDING') add(l.plan.key, l.plan.type, 'pending', l.plan.workingDays);
}
const ltKey = new Map(Object.entries(S.lt).map(([k, v]) => [v, k]));
const bals = await db.collection('leavebalances').find({ tenantId: T }).toArray();
let balWrong = 0; let balChecked = 0; let usedDiff = 0; let pendDiff = 0;
const balExamples = [];
for (const b of bals) {
  const k = keyByEmp.get(String(b.employeeId)); const t = ltKey.get(String(b.leaveTypeId));
  if (!k || !t) continue;
  const e2 = exp.get(`${k}|${t}`) || { used: 0, pending: 0 };
  balChecked++;
  const du = Number(b.used) - e2.used; const dp = Number(b.pending) - e2.pending;
  if (Math.abs(du) > 0.01 || Math.abs(dp) > 0.01) { balWrong++; usedDiff += du; pendDiff += dp; if (balExamples.length < 5) balExamples.push({ emp: k, type: t, crmxUsed: b.used, shouldUse: e2.used, crmxPending: b.pending, shouldPending: e2.pending }); }
}
check('leave.balances', balWrong === 0, `${balWrong} of ${balChecked} leave balances wrong (used off by ${usedDiff.toFixed(1)} days in total, pending off by ${pendDiff.toFixed(1)})`, balExamples);
const extraBal = bals.filter((b) => !data.openingBalances.some((o) => S.emp[o.key] === String(b.employeeId) && S.lt[o.type] === String(b.leaveTypeId))).length;

// ---------- attendance ----------
const uploaded = data.attendance.filter((a) => a.date < TODAY && S.emp[a.key]).length + data.absences.filter((a) => a.date < TODAY && S.emp[a.key]).length;
const attDb = await db.collection('attendancerecords').countDocuments({ tenantId: T, employeeId: { $in: Object.values(S.emp).map(oid) }, date: { $lt: new Date(`${TODAY}T00:00:00Z`) } });
check('attendance.uploads-saved', attDb === uploaded, `${attDb} of ${uploaded} uploaded days saved`);
const clock = S.clock || [];
const clockDates = {};
for (const c of clock) if (c.storedDate) { const d = String(c.storedDate).slice(0, 10); clockDates[d] = (clockDates[d] || 0) + 1; }
const runIst = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
check('attendance.clock-in-date', Object.keys(clockDates).every((d) => d === runIst), `clock-ins made at ${new Date(Date.now() + 330 * 60000).toISOString().slice(11, 16)} IST on ${runIst} were stored under ${JSON.stringify(clockDates)}`);

// ---------- payroll ----------
const lop = new Set(data.absences.map((a) => `${a.key}|${a.date}`));
const slips = S.payslips;
const expectedCount = {};
for (const pm of [{ year: 2026, month: 10 }, { year: 2026, month: 11 }]) {
  expectedCount[`${pm.year}-${pm.month}`] = data.employees.filter((e) => e.hireDate <= `2026-${String(pm.month).padStart(2, '0')}-${pm.month === 10 ? 31 : 30}` && (!e.lastWorkingDay || e.lastWorkingDay >= `2026-${String(pm.month).padStart(2, '0')}-01`)).length;
}
const pay = { months: {} };
const payMonths = [{ year: 2026, month: 10, runOn: '2026-11-02' }, { year: 2026, month: 11, runOn: '2026-12-01' }];
const tdsCache = new Map();
function tdsFor(e) {
  if (!tdsCache.has(e.key)) {
    const g = {};
    for (const pm of payMonths) g[`${pm.year}-${String(pm.month).padStart(2, '0')}`] = expectedPayslip(e, pm.year, pm.month, data, lop).gross;
    tdsCache.set(e.key, expectedTds(e, data, payMonths, g));
  }
  return tdsCache.get(e.key);
}
for (const [m, want] of Object.entries(expectedCount)) {
  const [y, mo] = m.split('-').map(Number);
  const ms = slips.filter((p) => p.year === y && p.month === mo);
  const okS = ms.filter((p) => p.id);
  const failedWhy = {};
  for (const p of ms.filter((x) => !x.id)) { const k = `${p.status} ${p.error}`; failedWhy[k] = (failedWhy[k] || 0) + 1; }
  const failedWho = ms.filter((x) => !x.id).map((x) => {
    const e = byKey.get(x.key);
    const why = e.joinedOn ? 'joined mid-month' : e.lastWorkingDay ? 'left this month' : data.events.some((ev) => ev.type === 'REVISION' && ev.key === x.key) ? 'pay revision' : 'other';
    return why;
  }).reduce((a, w) => ((a[w] = (a[w] || 0) + 1), a), {});
  let tdsN = 0; let tdsOk = 0; const tdsBad = []; let totalExpTds = 0; let totalCrmxTds = 0;
  let within1 = 0; let totalExpGross = 0; let totalCrmxGross = 0; let totalExpNet = 0; let totalCrmxNet = 0;
  const diffs = []; const examples = [];
  for (const p of okS) {
    const e = byKey.get(p.key);
    const x = expectedPayslip(e, y, mo, data, lop);
    const tds = tdsFor(e)[`${y}-${String(mo).padStart(2, '0')}`] || 0;
    const crmxTds = p.incomeTax ?? (p.deductions || []).filter((dd) => dd.name === 'Income Tax (TDS)').reduce((a, dd) => a + dd.amount, 0);
    tdsN++; if (Math.abs(crmxTds - tds) <= Math.max(2, tds * 0.005)) tdsOk++; else if (tdsBad.length < 4) tdsBad.push({ emp: p.key, shouldTds: tds, crmxTds });
    totalExpTds += tds; totalCrmxTds += crmxTds;
    const expNet = x.netBeforeTds - tds;
    totalExpGross += x.gross; totalCrmxGross += p.gross; totalExpNet += expNet; totalCrmxNet += p.net;
    const d = (p.net - expNet) / expNet;
    diffs.push(d);
    if (Math.abs(d) <= 0.01) within1++;
    if (examples.length < 4 && Math.abs(d) > 0.05) examples.push({ emp: p.key, level: e.level, city: e.city, shouldGross: x.gross, crmxGross: Math.round(p.gross), shouldNet: expNet, crmxNet: Math.round(p.net), crmxDeductions: (p.deductions || []).map((dd) => `${dd.name} ${Math.round(dd.amount)}`).join(', '), crmxEarnings: (p.earnings || []).map((dd) => `${dd.name} ${Math.round(dd.amount)}`).join(', ') });
  }
  diffs.sort((a, b) => a - b);
  pay.months[m] = { shouldHavePayslip: want, created: okS.length, failed: ms.length - okS.length, failedWhy, failedWho, within1pct: within1, medianNetDiffPct: Math.round((diffs[Math.floor(diffs.length / 2)] || 0) * 1000) / 10, worstLowPct: Math.round((diffs[0] || 0) * 1000) / 10, worstHighPct: Math.round((diffs[diffs.length - 1] || 0) * 1000) / 10, totalExpGross, totalCrmxGross: Math.round(totalCrmxGross), totalExpNet, totalCrmxNet: Math.round(totalCrmxNet), tdsRight: tdsOk, totalExpTds, totalCrmxTds: Math.round(totalCrmxTds), tdsExamples: tdsBad, examples };
  check(`payroll.${m}.everyone-paid`, okS.length === want, `${okS.length} of ${want} people got a payslip`, failedWho);
  check(`payroll.${m}.income-tax`, tdsOk === tdsN, `${tdsOk} of ${tdsN} payslips deduct the right income tax (TDS); company total ${Math.round(totalCrmxTds)} vs ${totalExpTds} expected`, tdsBad);
  check(`payroll.${m}.amounts`, within1 === okS.length, `${within1} of ${okS.length} payslips within 1% of the right take-home (median off by ${pay.months[m].medianNetDiffPct}%)`);
}
const dupSlips = (S.duplicatePayslips || []).length;
check('payroll.duplicate-payslips', dupSlips === 0, `${dupSlips} second payslips created for a month already paid`);
const slipDocs = await db.collection('payslips').find({ tenantId: T }).limit(1).toArray();
const cfgDoc = await db.collection('payrollconfigs').findOne({ tenantId: T });

// ---------- reports, as the HR admin sees them ----------
const api = new Api(cfg.api, new Metrics());
const hr = data.employees.find((e) => e.deptCode === 'HR' && e.level === 6);
const lg = await api.post('/auth/login', { body: { email: hr.email, password: userPassword(data.meta) } });
const A = lg.data?.accessToken;
const reports = {};
for (const p of ['/analytics/dashboard', '/analytics/hr', '/analytics/attendance', '/analytics/payroll', '/attendance/summary', '/employees/stats/overview', '/payroll/summary', '/leaves/balances', '/tenants/current/roles', '/tenants/current']) {
  const r = await api.get(p, { token: A, query: p === '/attendance/summary' ? { startDate: '2026-11-01', endDate: '2026-11-30' } : p === '/payroll/summary' ? { year: 2026, month: 11 } : undefined });
  reports[p] = { status: r.status, data: r.data };
}
const truth = {
  activeToday: shouldBeActive.length,
  novAttendance: (() => { const c = {}; for (const a of data.attendance.filter((x) => x.date.startsWith('2026-11'))) c[a.status] = (c[a.status] || 0) + 1; c.ABSENT = data.absences.filter((a) => a.date.startsWith('2026-11')).length; return c; })(),
  byDept: (() => { const c = {}; for (const e of shouldBeActive) { const d = finalDept.get(e.key); c[d] = (c[d] || 0) + 1; } return c; })(),
};

await mongoose.disconnect();

// ---------- metrics ----------
const top = metrics.rows.filter((r) => r.requests >= 5).slice(0, 8);
const errorRate = ((metrics.server5xx / metrics.total) * 100).toFixed(2);
const out = { durationSec, people: Object.keys(S.emp).length, logins: Object.keys(S.user).length, requests: metrics.total, server5xx: metrics.server5xx, client4xx: metrics.client4xx, errorRatePct: Number(errorRate), awayApprovals, extraBalancesCreatedByCrmx: extraBal, payroll: pay, checks, observations, workarounds, slowest: top, errorSamples: metrics.errorSamples, reports, truth, payrollConfigCurrency: cfgDoc?.currency, samplePayslipCurrency: slipDocs[0]?.currency };
writeFileSync(join(OUT, 'report.json'), JSON.stringify(out, null, 1));

const md = [];
md.push(`# ${data.meta.company} simulation results\n`);
md.push(`- People simulated: ${out.people} employees (${out.logins} with logins), 1 Oct to 16 Dec 2026, run in ${Math.round(durationSec / 60)} min`);
md.push(`- API requests: ${out.requests}, server errors ${out.server5xx} (${errorRate}%), refused ${out.client4xx}`);
md.push(`- AI answers came from a stand-in service with canned replies (no AI key).\n`);
md.push(`## Checks\n`);
for (const c of [...observations.map((o) => ({ ...o, src: 'live' })), ...checks]) md.push(`- ${c.ok ? 'OK' : '**FAIL**'} \`${c.id}\`: ${typeof c.detail === 'string' ? c.detail : JSON.stringify(c.detail)}`);
md.push(`\n## Payroll by month\n`);
for (const [m, v] of Object.entries(pay.months)) md.push(`- ${m}: ${v.created}/${v.shouldHavePayslip} payslips; ${v.within1pct} within 1%; median take-home off by ${v.medianNetDiffPct}% (range ${v.worstLowPct}% to +${v.worstHighPct}%); total net CRMX ₹${v.totalCrmxNet.toLocaleString('en-IN')} vs right ₹${v.totalExpNet.toLocaleString('en-IN')}; failures ${JSON.stringify(v.failedWho)}`);
md.push(`\n## Slowest endpoints (p95)\n`);
for (const r of top) md.push(`- ${r.route}: p95 ${r.p95} ms, max ${r.max} ms, ${r.requests} calls, ${r.server5xx} server errors`);
md.push(`\n## Workarounds the simulation had to use\n`);
for (const w of workarounds) md.push(`- ${w}`);
writeFileSync(join(OUT, 'report.md'), md.join('\n') + '\n');
console.log(`\nWrote ${target.resultsDir}/report.md and ${target.resultsDir}/report.json`);
