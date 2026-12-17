#!/usr/bin/env node
// Smoke test: one short pass through CRMX as a brand-new customer would use it, end to end.
// Needs the API (and the AI mock) running, as run-local.sh starts them.
// Usage: CRMX_PLATFORM_EMAIL=... CRMX_PLATFORM_PASSWORD=... node simulation/smoke.mjs
// (the platform owner's sign-in; for a local seeded database, the seed's platform admin)
import { randomBytes } from 'node:crypto';
import { Api, Metrics } from './lib/client.mjs';

const API = process.env.CRMX_API || 'http://127.0.0.1:4000/api/v1';
const AI = process.env.AI_SERVICE_URL || 'http://127.0.0.1:8001';
const api = new Api(API, new Metrics());
const results = [];
const check = (id, ok, detail) => { results.push({ id, ok }); console.log(ok ? 'ok  ' : 'FAIL', id, detail); };
const PLATFORM_EMAIL = process.env.CRMX_PLATFORM_EMAIL;
const PLATFORM_PASSWORD = process.env.CRMX_PLATFORM_PASSWORD;
if (!PLATFORM_EMAIL || !PLATFORM_PASSWORD) {
  console.error('Set CRMX_PLATFORM_EMAIL and CRMX_PLATFORM_PASSWORD to the platform owner sign-in.');
  process.exit(2);
}
// A fresh password for the throwaway smoke-test users on every run.
const PW = `Sm0ke!${randomBytes(9).toString('base64url')}`;
const run = Date.now().toString(36);

// Old-regime tax, worked out here without CRMX code, for the payslip check.
function oldRegimeTax(taxable) {
  const i = Math.round(taxable / 10) * 10;
  let t = 0;
  if (i > 250000) t += (Math.min(i, 500000) - 250000) * 0.05;
  if (i > 500000) t += (Math.min(i, 1000000) - 500000) * 0.2;
  if (i > 1000000) t += (i - 1000000) * 0.3;
  if (i <= 500000) t = Math.max(0, t - 12500);
  return Math.round(t * 1.04); // under 50L, no surcharge
}

// 1. Product owner onboards a new customer and its first admin.
const p = await api.post('/auth/login', { body: { email: PLATFORM_EMAIL, password: PLATFORM_PASSWORD } });
check('platform-sign-in', p.ok, `platform owner sign-in -> ${p.status}`);
const P = p.data.accessToken;
const t = await api.post('/tenants', { token: P, body: { name: `Smoke Test ${run} Pvt Ltd`, slug: `smoke-${run}`, domain: `smoke-${run}.in`, subscriptionTier: 'ENTERPRISE', maxEmployees: 500 } });
check('tenant-created', t.ok, `new customer -> ${t.status}`);
const tenantId = t.data._id;
const adminEmail = `hr@smoke-${run}.in`;
const adm = await api.post(`/tenants/${tenantId}/admins`, { token: P, body: { email: adminEmail, password: PW, firstName: 'Asha', lastName: 'Rao' } });
check('first-admin', adm.ok, `first admin through the API -> ${adm.status}`);
const al = await api.post('/auth/login', { body: { email: adminEmail, password: PW } });
check('admin-sign-in', al.ok, `new admin signs in -> ${al.status}`);
const A = al.data.accessToken;

// 2. Admin sets up payroll, a department, one employee with a login and a salary.
const roles = await api.get('/tenants/current/roles', { token: A });
const roleId = (n) => roles.data.find((r) => r.name === n)?._id;
const pc = await api.put('/payroll/config', { token: A, body: { currency: 'INR', country: 'IN', payDay: 30 } });
check('payroll-config', pc.ok && pc.data.currency === 'INR', `India payroll in INR -> ${pc.status}`);
const dep = await api.post('/departments', { token: A, body: { name: 'Engineering', code: 'ENG' } });
const empEmail = `ravi@smoke-${run}.in`;
const emp = await api.post('/employees', { token: A, body: {
  employeeNumber: `SMK-${run}`, firstName: 'Ravi', lastName: 'Kumar', email: empEmail, gender: 'MALE', dateOfBirth: '1990-05-10',
  departmentId: dep.data._id, employmentType: 'FULL_TIME', hireDate: '2025-01-01', locationId: 'Bengaluru',
  currentAddress: { city: 'Bengaluru', country: 'India' }, bankName: 'Axis Bank', bankAccountNumber: '123456789012', taxId: 'ABCPK1234F',
  taxRegime: 'OLD', taxDeclarations: { section80C: 150000, rentPaidAnnual: 432000, rentCity: 'Bengaluru' },
} });
check('employee-created', emp.ok, `employee -> ${emp.status} ${emp.ok ? '' : JSON.stringify(emp.data).slice(0, 120)}`);
const E_ID = emp.data._id;
if (emp.ok && emp.data.taxRegime !== 'OLD') {
  await api.put(`/employees/${E_ID}`, { token: A, body: { taxRegime: 'OLD', taxDeclarations: { section80C: 150000, rentPaidAnnual: 432000, rentCity: 'Bengaluru' } } });
}
const u = await api.post('/users', { token: A, body: { email: empEmail, password: PW, firstName: 'Ravi', lastName: 'Kumar', roleId: roleId('Employee'), employeeId: E_ID } });
check('employee-login-created', u.ok, `login for the employee -> ${u.status}`);
const sal = await api.post('/payroll/salary-records', { token: A, body: { employeeId: E_ID, basicSalary: 80000, effectiveFrom: '2026-04-01',
  components: [{ name: 'HRA', type: 'ALLOWANCE', amount: 32000 }, { name: 'Special Allowance', type: 'ALLOWANCE', amount: 88000 }] } });
check('salary-record', sal.ok, `salary 2,00,000 a month -> ${sal.status}`);
const op = await api.post('/payroll/tax-openings', { token: A, body: { openings: [{ employeeId: E_ID, financialYear: '2026-27',
  grossSalary: 1200000, incomeTaxDeducted: 200000, professionalTax: 1200, employeePf: 10800, basicSalary: 480000, hraReceived: 192000 }] } });
check('tax-opening', op.ok && op.data.saved === 1, `April-September pay and tax loaded -> ${op.status}`);

// 3. Employee's day: sign in, clock in, see own details, ask the AI.
const el = await api.post('/auth/login', { body: { email: empEmail, password: PW } });
check('employee-sign-in', el.ok, `employee signs in -> ${el.status}`);
const E = el.data.accessToken;
const ci = await api.post('/attendance/clock-in', { token: E, body: {} });
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
check('clock-in', ci.ok && String(ci.data.date).slice(0, 10) === today, `clock-in -> ${ci.status}, stored for ${String(ci.data?.date).slice(0, 10)}, India date ${today}`);
const me = await api.get(`/employees/${E_ID}`, { token: E });
check('own-bank-details', me.ok && me.data.bankAccountNumber === '123456789012', `employee sees own bank account -> ${me.status}`);
const chat = await api.post('/ai/chat', { token: E, body: { message: 'What is the total payroll of the company?' } });
check('ai-no-company-payroll', chat.ok && !(chat.data.sources || []).includes('payroll'), `employee asks AI about company payroll -> ${chat.status}, data read: ${JSON.stringify(chat.data?.sources)}`);
const direct = await fetch(`${AI}/api/insights/ask?question=payroll&tenant_id=${tenantId}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
check('ai-service-locked', direct.status === 401, `calling the AI service directly without the key -> ${direct.status}`);

// 4. October payroll with a Diwali bonus, old regime with rent and 80C.
const ps = await api.post('/payroll/payslips', { token: A, body: { employeeId: E_ID, payPeriodStart: '2026-10-01', payPeriodEnd: '2026-10-31', oneTimeEarnings: [{ name: 'Diwali Bonus', amount: 100000 }] } });
check('payslip-created', ps.ok, `October payslip with bonus -> ${ps.status} ${ps.ok ? '' : JSON.stringify(ps.data).slice(0, 160)}`);
if (ps.ok) {
  const gross = 300000;
  const ded = Object.fromEntries((ps.data.deductions || []).map((d) => [d.name, d.amount]));
  const pt = ded['Professional Tax'] || 0; const pf = ded['Provident Fund (employee)'] || 0;
  // whole year: opening + October + 5 more months at 2,00,000
  const year = 1200000 + 200000 + 5 * 200000;
  const ptYear = 1200 + pt + 5 * pt; const pfYear = 10800 + pf + 5 * pf;
  const basicYear = 480000 + 6 * 80000; const hraYear = 192000 + 6 * 32000;
  const hra = Math.min(hraYear, 432000 - 0.1 * basicYear, 0.5 * basicYear);
  const taxable = (g) => g - 50000 - ptYear - Math.min(150000, pfYear + 150000) - hra;
  const regular = (oldRegimeTax(taxable(year)) - 200000) / 6;
  const bonus = oldRegimeTax(taxable(year + 100000)) - oldRegimeTax(taxable(year));
  const want = Math.round(regular + bonus);
  check('payslip-gross', ps.data.grossSalary === gross, `gross ${ps.data.grossSalary}, expected ${gross} (salary plus bonus)`);
  check('payslip-statutory', pf === 1800 && pt === 200 && !ded['ESI (employee)'], `PF ${pf}, professional tax ${pt}, ESI ${ded['ESI (employee)'] || 0}`);
  check('payslip-tds', Math.abs((ps.data.incomeTax || 0) - want) <= 1, `income tax ${ps.data.incomeTax}, expected ${want} (HRA exempt ${hra}, bonus tax ${bonus} taken this month)`);
  check('payslip-net', ps.data.netSalary === gross - pf - pt - ps.data.incomeTax, `take-home ${ps.data.netSalary}`);
  const ap = await api.post(`/payroll/payslips/${ps.data._id}/approve`, { token: A });
  const paid = ap.ok ? await api.post(`/payroll/payslips/${ps.data._id}/pay`, { token: A, body: { paymentReference: 'NEFT-SMOKE' } }) : ap;
  check('payslip-approved-and-paid', ap.ok && paid.ok, `approve -> ${ap.status}, pay -> ${paid.status}`);
  const my = await api.get('/payroll/payslips/my', { token: E });
  const mine = (my.data?.data || my.data || []);
  check('employee-sees-payslip', my.ok && mine.length === 1, `employee's payslips -> ${my.status}, ${mine.length} found`);
}

// 5. Dashboard counts the new customer's own people only.
const dash = await api.get('/employees/stats/overview', { token: A });
check('dashboard', dash.ok, `dashboard -> ${dash.status} ${JSON.stringify(dash.data).slice(0, 100)}`);

// 6. The employee leaves: access ends.
const ex = await api.put(`/employees/${E_ID}`, { token: A, body: { status: 'TERMINATED', terminationDate: '2026-11-30', lastWorkingDay: '2026-11-30' } });
const after = await api.post('/auth/login', { body: { email: empEmail, password: PW } });
check('leaver-blocked', ex.ok && after.status === 401, `after exit, sign-in -> ${after.status}`);
const stale = await api.get('/auth/me', { token: E });
check('leaver-session-ended', stale.status === 401, `old sign-in still works? -> ${stale.status}`);

const failed = results.filter((r) => !r.ok);
console.log(`\nSmoke test: ${results.length - failed.length} of ${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
