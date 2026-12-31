/**
 * Who may see and change what, and the rules that keep records straight.
 *
 * Runs against a real MongoDB. The database is DROPPED at the start, so its name has to end in _test.
 */
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = process.env.MONGODB_URI_TEST || 'mongodb://127.0.0.1:27017/crmx_test';
process.env.JWT_SECRET = 'test-only-jwt-secret';
process.env.ENCRYPTION_KEY = 'test-only-encryption-key-32chars!';

import { existsSync, mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import request from 'supertest';
import mongoose from 'mongoose';

const UPLOADS = mkdtempSync(path.join(tmpdir(), 'crmx-test-'));
process.env.UPLOAD_DIR = path.join(UPLOADS, 'not-there-yet');

let app: any;
let db: typeof import('@super-crm/database');

const PASSWORD = 'Passw0rd!long';
const REVIEW = { reviewType: 'ANNUAL', reviewPeriod: '2026', dueDate: '2027-01-15' };
const PDF = Buffer.from('%PDF-1.4 test');
const bankOf = (n: number) => `00011122${n}`;

type Person = { token: string; refresh: string; email: string; userId: string; employeeId: string };
type Company = { id: string; admin: Person; hr: Person; manager: Person; one: Person; two: Person; roles: Record<string, string>; departmentId: string };

const as = (who: Person | null, method: 'get' | 'post' | 'put' | 'patch' | 'delete', url: string) => {
  const r = (request(app) as any)[method](`/api/v1${url}`);
  return who ? r.set('Authorization', `Bearer ${who.token}`) : r;
};
const ok = (res: any) => {
  if (res.status >= 300) throw new Error(`${res.request.method} ${res.request.url} -> ${res.status} ${res.text}`);
  return res.body;
};
const signIn = async (email: string) => {
  const body = ok(await as(null, 'post', '/auth/login').send({ email, password: PASSWORD }));
  return { token: body.accessToken as string, refresh: body.refreshToken as string };
};
const isoDay = (offset: number) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10);

/** A company made the way the platform owner makes one, with an admin, HR, a manager and two people reporting to them. */
async function company(owner: Person, name: string): Promise<Company> {
  const slug = name.toLowerCase();
  const domain = `${slug}.test`;
  const tenant = ok(await as(owner, 'post', '/tenants').send({
    name, slug, domain, maxEmployees: 50, firstAdmin: { email: `admin@${domain}`, firstName: 'Ada', lastName: name, password: PASSWORD },
  }));
  const adminEmail = `admin@${domain}`;
  const admin: Person = { ...(await signIn(adminEmail)), email: adminEmail, userId: '', employeeId: '' };
  admin.userId = ok(await as(admin, 'get', '/auth/me')).id;
  const roleList = ok(await as(admin, 'get', '/tenants/current/roles'));
  const roles = Object.fromEntries(roleList.map((r: any) => [r.name, r._id]));
  const department = ok(await as(admin, 'post', '/departments').send({ name: 'Engineering', code: 'ENG' }));

  let n = 0;
  const person = async (first: string, role: string, managerId?: string): Promise<Person> => {
    n += 1;
    const email = `${first.toLowerCase()}@${domain}`;
    const employee = ok(await as(admin, 'post', '/employees').send({
      employeeNumber: `E${n}`, firstName: first, lastName: name, email, departmentId: department._id, hireDate: '2024-01-10',
      bankAccountNumber: bankOf(n), taxId: `TESTPAN${n}`, ...(managerId && { managerId }),
    }));
    const user = ok(await as(admin, 'post', '/users').send({ email, password: PASSWORD, firstName: first, lastName: name, roleId: roles[role], employeeId: employee._id }));
    return { ...(await signIn(email)), email, userId: user._id, employeeId: employee._id };
  };
  const hr = await person('Hina', 'HR Manager');
  const manager = await person('Mina', 'Manager');
  const one = await person('Evan', 'Employee', manager.employeeId);
  const two = await person('Tara', 'Employee');
  return { id: tenant._id, admin, hr, manager, one, two, roles, departmentId: department._id };
}

let owner: Person;
let A: Company;
let B: Company;

beforeAll(async () => {
  const dbName = new URL(process.env.MONGODB_URI!).pathname.replace('/', '');
  if (!dbName.endsWith('_test')) throw new Error(`Refusing to run: database "${dbName}" does not end in _test and would be dropped`);
  db = await import('@super-crm/database');
  app = (await import('../src/app')).default;
  await mongoose.connect(process.env.MONGODB_URI!);
  await mongoose.connection.dropDatabase();
  await Promise.all(mongoose.modelNames().map((m) => mongoose.model(m).syncIndexes()));

  const bcrypt = await import('bcryptjs');
  const platform = await db.Tenant.create({ name: 'Platform', slug: 'platform' });
  const role = await db.Role.create({ tenantId: platform._id, name: 'Super Admin', permissions: ['*', 'tenants:manage'], isSystem: true });
  const user = await db.User.create({ tenantId: platform._id, email: 'owner@platform.test', passwordHash: await bcrypt.hash(PASSWORD, 4), firstName: 'Olga', lastName: 'Owner', roleId: role._id });
  owner = { ...(await signIn('owner@platform.test')), email: 'owner@platform.test', userId: String(user._id), employeeId: '' };
  A = await company(owner, 'Alpha');
  B = await company(owner, 'Beta');
}, 60000);

afterAll(async () => {
  await mongoose.disconnect();
  rmSync(UPLOADS, { recursive: true, force: true });
});

describe('approval workflows', () => {
  const start = (who: Person, body: any) => as(who, 'post', '/workflows').send({ title: 'Request', ...body });
  /** Starts a request and approves it as the same person, wherever the API lets them get to. */
  const tryAlone = async (who: Person, body: any) => {
    const made = await start(who, { ...body, approvers: [{ userId: who.userId }] });
    if (made.status < 300) await as(who, 'post', `/workflows/${made.body._id}/approve`).send({});
  };
  const pay = async (c: Company, employeeId: string, basicSalary: number) =>
    ok(await as(c.admin, 'post', '/payroll/salary-records').send({ employeeId, basicSalary, effectiveFrom: '2025-01-01' }));
  const activePay = async (employeeId: string) =>
    (await db.SalaryRecord.find({ employeeId, status: 'ACTIVE' }).lean()).map((s: any) => s.basicSalary);

  it('leaves pay alone unless someone allowed to change pay decides', async () => {
    await pay(A, A.one.employeeId, 60000);
    await pay(B, B.one.employeeId, 40000);
    await tryAlone(A.one, { type: 'SALARY_CHANGE', data: { employeeId: A.one.employeeId, newSalary: 999999 } });
    await tryAlone(A.one, { type: 'SALARY_CHANGE', data: { employeeId: B.one.employeeId, newSalary: 1 } });
    expect(await activePay(A.one.employeeId)).toEqual([60000]);
    expect(await activePay(B.one.employeeId)).toEqual([40000]);
  });

  it('leaves requests and equipment to the people who look after them', async () => {
    const leave = async (c: Company, who: Person, offset: number) => {
      const type = await db.LeaveType.findOneAndUpdate({ tenantId: c.id, code: 'CL' }, { name: 'Casual', defaultDays: 20 }, { upsert: true, new: true });
      const day = new Date(Date.now() + offset * 864e5);
      while ([0, 6].includes(day.getUTCDay())) day.setUTCDate(day.getUTCDate() + 1);
      const date = day.toISOString().slice(0, 10);
      return ok(await as(who, 'post', '/leaves').send({ leaveTypeId: type!._id, startDate: date, endDate: date, reason: 'Trip' }));
    };
    const own = await leave(A, A.two, 20);
    const theirs = await leave(B, B.two, 20);
    await tryAlone(A.two, { type: 'LEAVE_REQUEST', entityId: own._id });
    await tryAlone(A.two, { type: 'LEAVE_REQUEST', entityId: theirs._id });
    expect((await db.LeaveRequest.findById(own._id))!.status).toBe('PENDING');
    expect((await db.LeaveRequest.findById(theirs._id))!.status).toBe('PENDING');

    const category = ok(await as(A.admin, 'post', '/assets/categories').send({ name: 'Laptops', code: 'LAP' }));
    const spare = ok(await as(A.admin, 'post', '/assets').send({ name: 'Spare', assetTag: 'LT-9', categoryId: category._id }));
    await tryAlone(A.two, { type: 'ASSET_REQUEST', data: { assetId: spare._id, employeeId: A.two.employeeId } });
    expect((await db.Asset.findById(spare._id))!.status).toBe('AVAILABLE');
  });

  it('shows a request only to the people in it and takes approvers from the same company', async () => {
    const made = ok(await start(A.one, { type: 'CUSTOM', approvers: [{ userId: A.manager.userId }] }));
    expect((await as(A.one, 'get', `/workflows/${made._id}`)).status).toBe(200);
    expect((await as(A.manager, 'get', `/workflows/${made._id}`)).status).toBe(200);
    expect([403, 404]).toContain((await as(A.two, 'get', `/workflows/${made._id}`)).status);
    expect((await start(A.one, { type: 'CUSTOM', approvers: [{ userId: B.manager.userId }] })).status).toBeGreaterThanOrEqual(400);
  });
});

describe('personal details', () => {
  it('keeps bank and tax numbers out of the org chart for everyone but HR', async () => {
    for (const who of [A.manager, A.one]) {
      const res = await as(who, 'get', `/employees/${A.one.employeeId}/org-chart`);
      expect(res.text).not.toMatch(/00011122|TESTPAN/);
    }
  });

  it('keeps bank and tax numbers out of the audit log', async () => {
    ok(await as(A.admin, 'put', `/employees/${A.two.employeeId}`).send({ bankAccountNumber: '765432109876', taxId: 'NEWPAN0001' }));
    const log = await as(A.admin, 'get', '/audit?limit=100');
    expect(log.status).toBe(200);
    expect(log.text).not.toMatch(/765432109876|NEWPAN0001/);
    expect(JSON.stringify(await db.AuditLog.find().lean())).not.toMatch(/765432109876|NEWPAN0001/);
  });

  it('keeps colleagues\' attendance and leave reasons from staff', async () => {
    await db.AttendanceRecord.create({ tenantId: A.id, employeeId: A.two.employeeId, date: new Date(isoDay(0)), status: 'PRESENT', notes: 'PRIVATE-NOTE' });
    // Also when the role may read attendance and leave: without a team that means their own.
    const role = ok(await as(A.admin, 'post', '/tenants/current/roles').send({ name: 'Reader', permissions: ['read:self', 'attendance:read', 'leaves:read'] }));
    ok(await as(A.admin, 'put', `/users/${A.one.userId}`).send({ roleId: role._id }));
    const list = await as(A.one, 'get', '/attendance');
    expect(list.status).toBe(200);
    expect(list.text).not.toContain('PRIVATE-NOTE');
    const calendar = await as(A.one, 'get', `/leaves/calendar/view?startDate=${isoDay(0)}&endDate=${isoDay(60)}`);
    expect(calendar.text).not.toContain('"reason":"Trip"');
    ok(await as(A.admin, 'put', `/users/${A.one.userId}`).send({ roleId: A.roles.Employee }));
  });
});

describe('signing in and out', () => {
  it('ends the session at log out', async () => {
    const s = { ...A.two, ...(await signIn(A.two.email)) };
    ok(await as(s, 'post', '/auth/logout').send({}));
    expect((await as(s, 'get', '/auth/me')).status).toBe(401);
    expect((await as(null, 'post', '/auth/refresh').send({ refreshToken: s.refresh })).status).toBe(401);
    // The person's other sessions go on.
    expect((await as(A.two, 'get', '/auth/me')).status).toBe(200);
  });

  it('answers a malformed body with 400', async () => {
    const res = await request(app).post('/api/v1/auth/login').set('Content-Type', 'application/json').send('{"email":');
    expect(res.status).toBe(400);
  });

  it('lets a removed person\'s email be used again', async () => {
    const body = { email: 'back@alpha.test', password: PASSWORD, firstName: 'Bea', lastName: 'Back', roleId: A.roles.Employee };
    const first = ok(await as(A.admin, 'post', '/users').send(body));
    ok(await as(A.admin, 'delete', `/users/${first._id}`));
    expect((await as(A.admin, 'post', '/users').send(body)).status).toBe(201);
  });
});

describe('ids that belong to another company', () => {
  it('are refused for roles, employees, managers, categories and reviewers', async () => {
    const user = { email: 'new@alpha.test', password: PASSWORD, firstName: 'New', lastName: 'Person' };
    const category = ok(await as(B.admin, 'post', '/assets/categories').send({ name: 'Phones', code: 'PH' }));
    const tries = [
      as(A.admin, 'put', `/users/${A.two.userId}`).send({ roleId: B.roles.Admin }),
      as(A.admin, 'post', '/users').send({ ...user, roleId: B.roles.Employee }),
      as(A.admin, 'post', '/users').send({ ...user, roleId: A.roles.Employee, employeeId: B.one.employeeId }),
      as(A.admin, 'post', '/employees').send({ employeeNumber: 'X1', firstName: 'X', lastName: 'Y', email: 'x1@alpha.test', departmentId: A.departmentId, hireDate: '2025-01-01', managerId: B.manager.employeeId }),
      as(A.admin, 'post', '/assets').send({ name: 'Phone', assetTag: 'PH-1', categoryId: category._id }),
      as(A.hr, 'post', '/performance/reviews').send({ employeeId: A.one.employeeId, reviewerId: B.manager.employeeId, ...REVIEW }),
    ];
    for (const attempt of tries) {
      const res = await attempt;
      expect([400, 403, 404]).toContain(res.status);
      expect(res.text).not.toContain('Validation failed');
    }
  });
});

describe('documents', () => {
  const upload = (who: Person, fields: Record<string, string>) => {
    let r = as(who, 'post', '/documents').attach('file', PDF, { filename: 'a.pdf', contentType: 'application/pdf' });
    for (const [k, v] of Object.entries({ name: 'Paper', category: 'OTHER', ...fields })) r = r.field(k, v);
    return r;
  };

  it('are stored in a folder that is made when missing, and can be downloaded by their owner', async () => {
    const doc = ok(await upload(A.one, { name: 'ID proof' }));
    expect(existsSync(process.env.UPLOAD_DIR!)).toBe(true);
    const file = await as(A.one, 'get', `/documents/${doc._id}/file`);
    expect(file.status).toBe(200);
    expect(Buffer.from(file.body).toString()).toContain('%PDF');
  });

  it('are open to HR and the admin, and closed to colleagues and other companies', async () => {
    const doc = ok(await upload(A.hr, { name: 'Medical', employeeId: A.one.employeeId, isConfidential: 'true' }));
    expect((await as(A.admin, 'get', `/documents/${doc._id}`)).status).toBe(200);
    expect((await as(A.admin, 'put', `/documents/${doc._id}`).send({ name: 'Medical note' })).status).toBe(200);
    for (const who of [A.two, B.admin]) {
      expect([400, 403, 404]).toContain((await as(who, 'get', `/documents/${doc._id}`)).status);
      expect([400, 403, 404]).toContain((await as(who, 'get', `/documents/${doc._id}/file`)).status);
    }
    ok(await as(A.admin, 'delete', `/documents/${doc._id}`));
    const list = ok(await as(A.admin, 'get', '/documents?limit=100'));
    expect(list.data.map((d: any) => d._id)).not.toContain(doc._id);
  });

  it('can be added for others only by HR, also many at once', async () => {
    const many = (who: Person, employeeId: string) =>
      as(who, 'post', '/documents/bulk').attach('files', PDF, { filename: 'b.pdf', contentType: 'application/pdf' }).field('category', 'OTHER').field('employeeId', employeeId);
    expect((await many(A.hr, A.two.employeeId)).status).toBe(201);
    expect([400, 403, 404]).toContain((await many(A.two, A.one.employeeId)).status);
    expect([400, 403, 404]).toContain((await many(A.hr, B.one.employeeId)).status);
  });
});

describe('records that have to stay consistent', () => {
  it('pays a day only once', async () => {
    await db.PayrollConfig.create({ tenantId: A.id, payFrequency: 'MONTHLY', payDay: 28, currency: 'INR', effectiveFrom: new Date('2025-01-01') });
    const slip = (from: string, to: string) => as(A.admin, 'post', '/payroll/payslips').send({ employeeId: A.one.employeeId, payPeriodStart: from, payPeriodEnd: to });
    const first = ok(await slip('2026-11-01', '2026-11-30'));
    expect([400, 409]).toContain((await slip('2026-11-02', '2026-11-29')).status);
    // A draft is not the employee's to see yet.
    expect([403, 404]).toContain((await as(A.one, 'get', `/payroll/payslips/${first._id}`)).status);
  });

  it('refuses loops of departments and of managers', async () => {
    const child = ok(await as(A.admin, 'post', '/departments').send({ name: 'QA', code: 'QA', parentId: A.departmentId }));
    expect((await as(A.admin, 'put', `/departments/${A.departmentId}`).send({ parentId: child._id })).status).toBe(400);
    expect((await as(A.admin, 'put', `/employees/${A.manager.employeeId}`).send({ managerId: A.one.employeeId })).status).toBe(400);
  });

  it('hands out only equipment that is in use', async () => {
    const category = await db.AssetCategory.findOne({ tenantId: A.id, code: 'LAP' });
    const asset = ok(await as(A.admin, 'post', '/assets').send({ name: 'Old one', assetTag: 'LT-1', categoryId: category!._id }));
    const assign = () => as(A.admin, 'post', `/assets/${asset._id}/assign`).send({ employeeId: A.two.employeeId });
    ok(await as(A.admin, 'post', `/assets/${asset._id}/maintenance`).send({ type: 'REPAIR', description: 'Keyboard' }));
    expect([400, 409]).toContain((await assign()).status);
    ok(await as(A.admin, 'put', `/assets/${asset._id}`).send({ status: 'AVAILABLE' }));
    ok(await as(A.admin, 'post', `/assets/${asset._id}/retire`).send({ reason: 'Worn out' }));
    expect([400, 409]).toContain((await assign()).status);
  });

  it('keeps a finished review as it was', async () => {
    const review = ok(await as(A.hr, 'post', '/performance/reviews').send({ employeeId: A.one.employeeId, reviewerId: A.manager.employeeId, ...REVIEW }));
    ok(await as(A.manager, 'put', `/performance/reviews/${review._id}`).send({ overallRating: 4, strengths: 'Careful' }));
    await db.PerformanceReview.updateOne({ _id: review._id }, { status: 'COMPLETED' });
    expect((await as(A.manager, 'put', `/performance/reviews/${review._id}`).send({ overallRating: 1 })).status).toBeGreaterThanOrEqual(400);
    const after: any = await db.PerformanceReview.findById(review._id).lean();
    expect(after.status).toBe('COMPLETED');
    expect(after.overallRating).toBe(4);
  });

  it('stores only attendance statuses it knows', async () => {
    const res = await as(A.hr, 'post', '/attendance/bulk').send({ records: [{ employeeId: A.one.employeeId, date: isoDay(-30), status: 'NAPPING' }] });
    if (res.status === 200) expect(res.body).toMatchObject({ success: 0, failed: 1 });
    expect(await db.AttendanceRecord.countDocuments({ status: 'NAPPING' as any })).toBe(0);
  });

  it('refuses an email address as a company\'s domain', async () => {
    expect((await as(owner, 'post', '/tenants').send({ name: 'Gamma', slug: 'gamma', domain: 'someone@gamma.test' })).status).toBeGreaterThanOrEqual(400);
  });
});

describe('screens with their own figures', () => {
  it('lists each person\'s notifications', async () => {
    for (const who of [A.admin, A.manager, A.one]) expect((await as(who, 'get', '/audit/notifications')).status).toBe(200);
  });

  it('keeps analytics snapshots', async () => {
    expect((await as(A.admin, 'post', '/analytics/snapshots').send({})).status).toBe(201);
    expect(ok(await as(A.admin, 'get', '/analytics/snapshots')).data).toHaveLength(1);
    expect(ok(await as(B.admin, 'get', '/analytics/snapshots')).data).toHaveLength(0);
  });

  it('answers a question about the company in words', async () => {
    const res = ok(await as(A.admin, 'post', '/analytics/ai/query').send({ query: 'How many employees do we have?' }));
    expect(res.answer).toMatch(/4 employees/);
  });

  it('keeps goals between the person, their manager and HR', async () => {
    const goal = ok(await as(A.one, 'post', '/performance/goals').send({ title: 'Learn first aid', dueDate: isoDay(60) }));
    const sees = async (who: Person) => ok(await as(who, 'get', '/performance/goals')).data.some((g: any) => g._id === goal._id);
    expect(await sees(A.one)).toBe(true);
    expect(await sees(A.manager)).toBe(true);
    expect(await sees(A.two)).toBe(false);
    expect([400, 403, 404]).toContain((await as(A.two, 'delete', `/performance/goals/${goal._id}`)).status);
  });
});
