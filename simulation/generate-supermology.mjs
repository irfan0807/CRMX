#!/usr/bin/env node
/**
 * Builds the made-up company "Supermology Pvt Ltd" and ten weeks of HR events
 * (1 Oct - 16 Dec 2026), and writes them to simulation/data/supermology.json.
 *
 *   node simulation/generate-supermology.mjs [--size 640] [--seed 20261216]
 *
 * Everything is synthetic: names, emails, PANs, bank accounts and phone numbers
 * are generated and belong to nobody.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeRng } from './lib/rng.mjs';
import { monthlySplit } from './lib/salary.mjs';
import { FIRST_MALE, FIRST_FEMALE, SURNAMES } from './lib/names.mjs';
import { addDays, eachDay, isWeekend, istToUtcIso } from './lib/dates.mjs';

const args = Object.fromEntries(process.argv.slice(2).join(' ').split('--').filter(Boolean).map((s) => s.trim().split(/\s+/)));
const SIZE = parseInt(args.size || '640', 10);
const rng = makeRng(parseInt(args.seed || '20261216', 10));
const HERE = dirname(fileURLToPath(import.meta.url));

export const SIM_START = '2026-10-01';
export const SIM_END = '2026-12-16'; // the "today" of the simulation
const DOMAIN = 'supermology.in';

// ---------- company calendar (made-up company holiday list for 2026 Q4) ----------
const holidays = [
  { name: 'Gandhi Jayanti', date: '2026-10-02', type: 'PUBLIC' },
  { name: 'Vijayadashami', date: '2026-10-20', type: 'PUBLIC' },
  { name: 'Kannada Rajyotsava (Bengaluru)', date: '2026-11-02', type: 'REGIONAL', locations: ['Bengaluru'] },
  { name: 'Deepavali', date: '2026-11-09', type: 'PUBLIC' },
  { name: 'Christmas', date: '2026-12-25', type: 'PUBLIC' },
];

// ---------- departments ----------
// share = part of total headcount; cities = office split
const DEPTS = [
  { code: 'EXE', name: 'Leadership', share: 0.01, cities: { Bengaluru: 1 } },
  { code: 'ENG', name: 'Engineering', children: [
    { code: 'ENG-PLAT', name: 'Platform Engineering', share: 0.12 },
    { code: 'ENG-PROD', name: 'Product Engineering', share: 0.18 },
    { code: 'ENG-QA', name: 'Quality Engineering', share: 0.08 },
    { code: 'ENG-DATA', name: 'Data and AI', share: 0.07 },
    { code: 'ENG-SRE', name: 'DevOps and SRE', share: 0.05 },
  ], cities: { Bengaluru: 0.55, Pune: 0.2, Hyderabad: 0.25 } },
  { code: 'PRD', name: 'Product and Design', share: 0.05, cities: { Bengaluru: 0.8, Pune: 0.2 } },
  { code: 'SAL', name: 'Sales', children: [
    { code: 'SAL-ENT', name: 'Enterprise Sales', share: 0.05 },
    { code: 'SAL-INS', name: 'Inside Sales', share: 0.05 },
  ], cities: { Gurugram: 0.4, Bengaluru: 0.3, Chennai: 0.15, Pune: 0.15 } },
  { code: 'MKT', name: 'Marketing', share: 0.04, cities: { Bengaluru: 0.7, Gurugram: 0.3 } },
  { code: 'CS', name: 'Customer Success and Support', share: 0.09, cities: { Chennai: 0.5, Bengaluru: 0.5 } },
  { code: 'FIN', name: 'Finance and Accounts', share: 0.03, cities: { Bengaluru: 1 } },
  { code: 'HR', name: 'People and HR', share: 0.03, cities: { Bengaluru: 0.8, Hyderabad: 0.2 } },
  { code: 'OPS', name: 'Operations and Admin', share: 0.06, cities: { Bengaluru: 0.5, Chennai: 0.2, Pune: 0.15, Hyderabad: 0.15 } },
  { code: 'IT', name: 'IT and Security', share: 0.03, cities: { Bengaluru: 1 } },
  { code: 'LEG', name: 'Legal and Compliance', share: 0.01, cities: { Bengaluru: 1 } },
];

// Annual CTC bands in INR by level (made-up, mid-market Bengaluru-like)
const LEVELS = {
  1: { title: 'Associate', ctc: [420000, 750000] },
  2: { title: 'Engineer / Executive', ctc: [700000, 1300000] },
  3: { title: 'Senior', ctc: [1200000, 2100000] },
  4: { title: 'Lead', ctc: [2000000, 3200000] },
  5: { title: 'Manager', ctc: [2800000, 4500000] },
  6: { title: 'Director', ctc: [5000000, 8000000] },
  7: { title: 'Chief', ctc: [9000000, 15000000] },
};
const IC_LEVEL_MIX = [[1, 30], [2, 40], [3, 30]];

const usedEmails = new Set();
let seq = 0;
const employees = [];

function salaryFor(level) {
  const [lo, hi] = LEVELS[level].ctc;
  const ctc = Math.round((lo + rng.next() * (hi - lo)) / 12000) * 12000; // whole rupees per month
  return monthlySplit(ctc);
}
function person(gender) {
  const first = rng.pick(gender === 'FEMALE' ? FIRST_FEMALE : FIRST_MALE);
  const last = rng.pick(SURNAMES);
  let local = `${first}.${last}`.toLowerCase();
  let email = `${local}@${DOMAIN}`;
  let n = 2;
  while (usedEmails.has(email)) { email = `${local}${n++}@${DOMAIN}`; }
  usedEmails.add(email);
  return { firstName: first, lastName: last, email };
}

function fakePan(lastName) {
  const L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const r = () => L[rng.int(0, 25)];
  return `${r()}${r()}${r()}P${lastName[0].toUpperCase()}${rng.int(1000, 9999)}${r()}`;
}

function makeEmployee({ dept, level, managerKey, city, hireDate, role }) {
  const gender = rng.chance(0.38) ? 'FEMALE' : 'MALE';
  const p = person(gender);
  seq += 1;
  const age = level >= 6 ? rng.int(38, 52) : level >= 4 ? rng.int(30, 42) : rng.int(22, 33);
  const key = `SPM${String(seq).padStart(4, '0')}`;
  const e = {
    key,
    employeeNumber: key,
    ...p,
    gender,
    dateOfBirth: `${2026 - age}-${String(rng.int(1, 12)).padStart(2, '0')}-${String(rng.int(1, 28)).padStart(2, '0')}`,
    maritalStatus: age > 29 && rng.chance(0.7) ? 'MARRIED' : 'SINGLE',
    deptCode: dept,
    level,
    designation: LEVELS[level].title,
    managerKey,
    city,
    hireDate,
    employmentType: level === 1 && rng.chance(0.1) ? 'INTERN' : 'FULL_TIME',
    phone: `+91 9${rng.int(100000000, 999999999)}`,
    bankName: rng.pick(['HDFC Bank', 'ICICI Bank', 'State Bank of India', 'Axis Bank', 'Kotak Mahindra Bank']),
    bankAccountNumber: String(rng.int(10000000, 99999999)) + String(rng.int(1000, 9999)),
    taxId: fakePan(p.lastName),
    salary: salaryFor(level),
    role, // CRMX role name to give this person's login
  };
  employees.push(e);
  return e;
}

function pickCity(cities) { return rng.weighted(Object.entries(cities)); }
function oldHireDate(level) {
  const years = level >= 5 ? rng.int(2, 9) : rng.int(0, 7);
  const d = new Date(Date.UTC(2026 - years, rng.int(0, 11), rng.int(1, 28)));
  const s = d.toISOString().slice(0, 10);
  return s < '2017-04-01' ? '2017-04-01' : s >= SIM_START ? '2026-08-03' : s;
}

// ---------- build the org ----------
const ceo = makeEmployee({ dept: 'EXE', level: 7, managerKey: null, city: 'Bengaluru', hireDate: '2017-04-01', role: 'Admin' });
const departments = [];
for (const d of DEPTS) {
  departments.push({ code: d.code, name: d.name, parentCode: null });
  if (d.code === 'EXE') continue;
  const head = makeEmployee({ dept: d.code, level: 6, managerKey: ceo.key, city: 'Bengaluru', hireDate: oldHireDate(6), role: d.code === 'HR' ? 'HR Manager' : 'Manager' });
  departments[departments.length - 1].headKey = head.key;
  const teams = d.children || [{ code: d.code, name: d.name, share: d.share, sameAsParent: true }];
  for (const t of teams) {
    if (!t.sameAsParent) departments.push({ code: t.code, name: t.name, parentCode: d.code });
    const n = Math.max(4, Math.round(SIZE * t.share));
    // team manager (if the team is a sub-team or bigger than 12)
    let mgr = head;
    if (!t.sameAsParent || n > 12) {
      mgr = makeEmployee({ dept: t.code, level: 5, managerKey: head.key, city: pickCity(d.cities), hireDate: oldHireDate(5), role: d.code === 'HR' ? 'HR Manager' : 'Manager' });
      if (!t.sameAsParent) departments[departments.length - 1].headKey = mgr.key;
    }
    const leads = [];
    const nLeads = Math.floor((n - 1) / 8);
    for (let i = 0; i < nLeads; i++) leads.push(makeEmployee({ dept: t.code, level: 4, managerKey: mgr.key, city: pickCity(d.cities), hireDate: oldHireDate(4), role: 'Manager' }));
    const ics = n - 1 - nLeads;
    for (let i = 0; i < ics; i++) {
      const boss = leads.length ? leads[i % leads.length] : mgr;
      const lvl = rng.weighted(IC_LEVEL_MIX);
      makeEmployee({ dept: t.code, level: lvl, managerKey: boss.key, city: boss.city === 'Bengaluru' || rng.chance(0.8) ? boss.city : pickCity(d.cities), hireDate: oldHireDate(lvl), role: d.code === 'HR' ? 'HR Manager' : 'Employee' });
    }
  }
}
// trim or pad to SIZE with extra ICs in Product Engineering
while (employees.length < SIZE) {
  const leads = employees.filter((e) => e.deptCode === 'ENG-PROD' && e.level === 4);
  const boss = rng.pick(leads);
  makeEmployee({ dept: 'ENG-PROD', level: rng.weighted(IC_LEVEL_MIX), managerKey: boss.key, city: boss.city, hireDate: oldHireDate(2), role: 'Employee' });
}
const initialCount = employees.length;

// ---------- leave policy ----------
const leaveTypes = [
  { code: 'CL', name: 'Casual Leave', defaultDays: 12, maxConsecutive: 3, isPaid: true },
  { code: 'SL', name: 'Sick Leave', defaultDays: 12, isPaid: true },
  { code: 'EL', name: 'Earned Leave', defaultDays: 18, allowCarryForward: true, maxCarryForward: 30, isPaid: true },
  { code: 'ML', name: 'Maternity Leave', defaultDays: 182, applicableGender: 'FEMALE', isPaid: true },
  { code: 'PTL', name: 'Paternity Leave', defaultDays: 5, applicableGender: 'MALE', isPaid: true },
];

// ---------- events between SIM_START and SIM_END ----------
const workingDays = eachDay(SIM_START, SIM_END).filter((d) => !isWeekend(d) && !holidays.some((h) => h.date === d && h.type === 'PUBLIC'));
const events = [];

// joiners: 18, mostly mid-month
const joinDates = ['2026-10-05', '2026-10-12', '2026-10-19', '2026-11-03', '2026-11-16', '2026-11-23', '2026-12-01', '2026-12-07', '2026-12-14'];
for (let i = 0; i < 18; i++) {
  const date = joinDates[i % joinDates.length];
  const team = rng.pick(['ENG-PROD', 'ENG-PLAT', 'ENG-QA', 'ENG-DATA', 'CS', 'SAL-INS', 'OPS']);
  const boss = rng.pick(employees.filter((e) => e.deptCode === team && e.level >= 4 && !e.joinedOn));
  const e = makeEmployee({ dept: team, level: rng.weighted([[1, 50], [2, 35], [3, 15]]), managerKey: boss.key, city: boss.city, hireDate: date, role: 'Employee' });
  e.joinedOn = date;
  events.push({ date, type: 'JOIN', key: e.key });
}
// exits: 12 ICs, last working day mid-month
const exitDates = ['2026-10-09', '2026-10-23', '2026-10-30', '2026-11-13', '2026-11-20', '2026-11-27', '2026-12-04', '2026-12-11'];
const exitPool = rng.shuffle(employees.filter((e) => e.level <= 3 && !e.joinedOn));
for (let i = 0; i < 12; i++) {
  const e = exitPool[i];
  e.lastWorkingDay = exitDates[i % exitDates.length];
  events.push({ date: e.lastWorkingDay, type: 'EXIT', key: e.key });
}
// department moves: 10
const movePool = rng.shuffle(employees.filter((e) => e.level <= 3 && !e.lastWorkingDay && !e.joinedOn && e.deptCode.startsWith('ENG')));
for (let i = 0; i < 10; i++) {
  const e = movePool[i];
  const to = rng.pick(['ENG-PLAT', 'ENG-PROD', 'ENG-DATA', 'ENG-SRE'].filter((c) => c !== e.deptCode));
  const newBoss = rng.pick(employees.filter((x) => x.deptCode === to && x.level === 4));
  events.push({ date: rng.pick(['2026-10-16', '2026-11-02', '2026-11-18', '2026-12-02']), type: 'MOVE', key: e.key, toDept: to, toManagerKey: newBoss.key });
}
// salary revisions: 12 promotions from 1 Nov, 3 mid-month from 16 Nov
const revPool = rng.shuffle(employees.filter((e) => e.level <= 4 && !e.lastWorkingDay && !e.joinedOn));
for (let i = 0; i < 15; i++) {
  const e = revPool[i];
  const pct = i < 12 ? 0.12 : 0.08;
  events.push({ date: i < 12 ? '2026-11-01' : '2026-11-16', type: 'REVISION', key: e.key, newAnnualCtc: Math.round(e.salary.annualCtc * (1 + pct) / 12000) * 12000 });
}

// leave requests and unplanned absences, per employee
const isOnRoll = (e, d) => d >= (e.joinedOn || e.hireDate) && (!e.lastWorkingDay || d <= e.lastWorkingDay);
const leavePlans = [];
const absences = [];
for (const e of employees) {
  const myDays = workingDays.filter((d) => isOnRoll(e, d));
  const busy = new Set();
  const nLeaves = Math.round(myDays.length / 22 * (0.8 + rng.next() * 0.9));
  for (let i = 0; i < nLeaves; i++) {
    const type = rng.weighted([['CL', 45], ['SL', 30], ['EL', 25]]);
    const len = type === 'CL' ? rng.int(1, 2) : type === 'SL' ? rng.int(1, 3) : rng.int(2, 5);
    const startIdx = rng.int(0, Math.max(0, myDays.length - len));
    const start = myDays[startIdx];
    if (!start) continue;
    // a leave covers `len` working days, so the end date can jump over a weekend
    const span = myDays.slice(startIdx, startIdx + len);
    if (span.some((d) => busy.has(d))) continue;
    span.forEach((d) => busy.add(d));
    const half = len === 1 && type !== 'EL' && rng.chance(0.15);
    let fate = rng.weighted([['APPROVE', 82], ['REJECT', 8], ['CANCEL_AFTER_APPROVAL', 5], ['LEAVE_PENDING', 5]]);
    if (fate === 'LEAVE_PENDING' && start < '2026-12-01') fate = 'APPROVE'; // only recent requests are still waiting
    const applyOn = type === 'SL' ? start : addDays(start, -rng.int(3, 15));
    leavePlans.push({ key: e.key, type, start, end: span[span.length - 1], workingDays: half ? 0.5 : span.length, calendarDays: Math.round((Date.parse(span[span.length - 1]) - Date.parse(start)) / 864e5) + 1, isHalfDay: half, fate, applyOn: applyOn < SIM_START ? SIM_START : applyOn });
  }
  // unplanned absences without any leave (counted as loss of pay)
  for (const d of myDays) if (!busy.has(d) && rng.chance(0.006)) { absences.push({ key: e.key, date: d }); busy.add(d); }
  e._busy = busy;
}

// opening balances carried over from the old system (Jan-Sep 2026 usage), in working days
const openingBalances = [];
for (const e of employees) {
  const startOfYear = e.hireDate > '2026-01-01' ? e.hireDate : '2026-01-01';
  const monthsLeft = 12 - (parseInt(startOfYear.slice(5, 7), 10) - 1);
  for (const lt of leaveTypes) {
    if (lt.applicableGender && lt.applicableGender !== e.gender) continue;
    const allocated = lt.code === 'ML' || lt.code === 'PTL' ? lt.defaultDays : Math.round(lt.defaultDays * monthsLeft / 12 * 2) / 2;
    const ytdUsed = e.joinedOn || lt.code === 'ML' || lt.code === 'PTL' ? 0 : Math.floor(rng.next() * allocated * 0.35);
    openingBalances.push({ key: e.key, type: lt.code, year: 2026, allocated, used: ytdUsed });
  }
}

// daily attendance: every on-roll employee, every working day, not on leave / absent
const attendance = [];
const leaveDayStatus = new Map(); // key|date -> fate (for approved / cancelled leaves)
for (const lp of leavePlans) for (const d of eachDay(lp.start, lp.end)) if (!isWeekend(d)) leaveDayStatus.set(`${lp.key}|${d}`, lp);
for (const e of employees) {
  for (const d of workingDays) {
    if (!isOnRoll(e, d)) continue;
    if (d === SIM_END) continue; // today's attendance happens live, by clock-in
    const lp = leaveDayStatus.get(`${e.key}|${d}`);
    if (lp && !lp.isHalfDay && (lp.fate === 'APPROVE' || lp.fate === 'LEAVE_PENDING')) continue; // away (pending ones too: they took the day)
    if (absences.some((a) => a.key === e.key && a.date === d)) continue;
    const wfh = rng.chance(0.12);
    const inH = rng.weighted([[9, 55], [10, 40], [11, 5]]);
    const inM = rng.int(0, 59);
    const late = inH >= 10 && inM > 30;
    const hours = 8 + rng.next() * 2 - (lp?.isHalfDay ? 4 : 0);
    const outMs = Date.parse(istToUtcIso(d, inH, inM)) + hours * 3600e3;
    attendance.push({
      key: e.key, date: d,
      status: lp?.isHalfDay ? 'HALF_DAY' : wfh ? 'WORK_FROM_HOME' : late ? 'LATE' : 'PRESENT',
      clockIn: istToUtcIso(d, inH, inM), clockOut: new Date(outMs).toISOString(),
      workHours: Math.round(hours * 100) / 100,
      overtime: hours > 9 ? Math.round((hours - 9) * 100) / 100 : 0,
    });
  }
}

// quarterly reviews for Jul-Sep: created 5 Oct, manager submits 6-30 Oct
const reviews = employees.filter((e) => e.managerKey && e.hireDate < '2026-07-01').map((e) => ({
  key: e.key, reviewerKey: e.managerKey, period: '2026-Q3', rating: rng.weighted([[2, 8], [3, 47], [4, 35], [5, 10]]),
  submitOn: addDays('2026-10-06', rng.int(0, 24)), acknowledge: rng.chance(0.8),
}));

for (const e of employees) delete e._busy;
const out = {
  meta: {
    company: 'Supermology Pvt Ltd', domain: DOMAIN, slug: 'supermology', size: initialCount,
    simStart: SIM_START, simEnd: SIM_END, generatedWith: { seed: rng.seed ?? 'default', size: SIZE },
    why: 'Mid-market Indian tech services company near the middle of the 200-2,000 employee target range: large enough to need pagination, concurrency and multi-level approvals, small enough to run on a laptop.',
  },
  departments, leaveTypes, holidays, employees, events, leavePlans, openingBalances, absences, attendance, reviews,
  payrollMonths: [{ year: 2026, month: 10, runOn: '2026-10-28' }, { year: 2026, month: 11, runOn: '2026-11-27' }],
};
mkdirSync(join(HERE, 'data'), { recursive: true });
writeFileSync(join(HERE, 'data', 'supermology.json'), JSON.stringify(out, null, 1));
console.log(`Supermology Pvt Ltd: ${initialCount} employees on 1 Oct (+${events.filter((e) => e.type === 'JOIN').length} joiners, -${events.filter((e) => e.type === 'EXIT').length} exits), ${departments.length} departments, ${leavePlans.length} leave requests, ${absences.length} unplanned absences, ${attendance.length} attendance rows, ${reviews.length} reviews`);
