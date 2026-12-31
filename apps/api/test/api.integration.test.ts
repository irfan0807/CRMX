/**
 * Integration tests for the MongoDB/Mongoose API.
 *
 * Runs against a real MongoDB. The database named in MONGODB_URI_TEST is DROPPED
 * before the run, so its name must end in "_test".
 *
 *   MONGODB_URI_TEST=mongodb://127.0.0.1:27017/crmx_test pnpm --filter @super-crm/api test
 */
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = process.env.MONGODB_URI_TEST || 'mongodb://127.0.0.1:27017/crmx_test';
process.env.JWT_SECRET = 'test-only-jwt-secret';
process.env.ENCRYPTION_KEY = 'test-only-encryption-key-32chars!';

import request from 'supertest';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';

// Loaded in beforeAll, after the environment above is in place.
let app: any;
let db: typeof import('@super-crm/database');

type Seeded = {
  tenantId: string;
  userId: string;
  departmentId: string;
  employeeId: string;
  assetId: string;
  token: string;
};

const PASSWORD = 'Passw0rd!long';

async function seedTenant(label: string): Promise<Omit<Seeded, 'token'>> {
  const tenant = await db.Tenant.create({ name: `Tenant ${label}`, slug: `tenant-${label}` });
  const role = await db.Role.create({ tenantId: tenant._id, name: 'Admin', permissions: ['*'], isSystem: true });
  const department = await db.Department.create({ tenantId: tenant._id, name: `Eng ${label}`, code: `ENG-${label}` });
  const employee = await db.Employee.create({
    tenantId: tenant._id,
    employeeNumber: `E-${label}-1`,
    firstName: `Ada${label}`,
    lastName: 'Lovelace',
    email: `ada.${label}@example.com`,
    departmentId: department._id,
    hireDate: new Date('2024-01-15'),
    gender: 'FEMALE',
    dateOfBirth: new Date('1990-05-01'),
  });
  const user = await db.User.create({
    tenantId: tenant._id,
    email: `admin.${label}@example.com`,
    passwordHash: await bcrypt.hash(PASSWORD, 4),
    firstName: 'Admin',
    lastName: label,
    roleId: role._id,
    employeeId: employee._id,
  });
  const category = await db.AssetCategory.create({ tenantId: tenant._id, name: 'Laptops', code: 'LAP' });
  const asset = await db.Asset.create({ tenantId: tenant._id, categoryId: category._id, name: 'MacBook', assetTag: `AT-${label}-1` });

  return {
    tenantId: String(tenant._id),
    userId: String(user._id),
    departmentId: String(department._id),
    employeeId: String(employee._id),
    assetId: String(asset._id),
  };
}

async function login(label: string, tenantId: string): Promise<string> {
  const res = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: `admin.${label}@example.com`, password: PASSWORD, tenantId });
  expect(res.status).toBe(200);
  return res.body.accessToken;
}

let A: Seeded;
let B: Seeded;
const asA = (method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string) =>
  (request(app) as any)[method](path).set('Authorization', `Bearer ${A.token}`);

beforeAll(async () => {
  const dbName = new URL(process.env.MONGODB_URI!).pathname.replace('/', '');
  if (!dbName.endsWith('_test')) {
    throw new Error(`Refusing to run: database "${dbName}" does not end in _test and would be dropped`);
  }

  // Loaded late: the settings above have to be in place first.
  db = await import('@super-crm/database');
  app = (await import('../src/app')).default;

  await mongoose.connect(process.env.MONGODB_URI!);
  await mongoose.connection.dropDatabase();
  await Promise.all(mongoose.modelNames().map((n) => mongoose.model(n).syncIndexes()));

  const a = await seedTenant('a');
  const b = await seedTenant('b');
  A = { ...a, token: await login('a', a.tenantId) };
  B = { ...b, token: await login('b', b.tenantId) };
});

afterAll(async () => {
  await mongoose.disconnect();
});

describe('tenant isolation', () => {
  it('lists only the caller tenant employees', async () => {
    const res = await asA('get', '/api/v1/employees');
    expect(res.status).toBe(200);
    const ids = res.body.data.map((e: any) => String(e._id));
    expect(ids).toContain(A.employeeId);
    expect(ids).not.toContain(B.employeeId);
  });

  it('returns populated relations in responses', async () => {
    const list = await asA('get', '/api/v1/employees');
    expect(list.body.data[0].department?.name).toBe('Eng a');

    const user = await asA('get', `/api/v1/users/${A.userId}`);
    expect(user.body.role?.name).toBe('Admin');
    expect(user.body.employee?.department?.name).toBe('Eng a');
    expect(user.body.id).toBe(A.userId);
  });

  it.each([
    ['employee', () => `/api/v1/employees/${B.employeeId}`],
    ['department', () => `/api/v1/departments/${B.departmentId}`],
    ['asset', () => `/api/v1/assets/${B.assetId}`],
    ['user', () => `/api/v1/users/${B.userId}`],
  ])('cannot read another tenant %s', async (_name, path) => {
    const res = await asA('get', path());
    expect(res.status).toBe(404);
  });

  it('cannot update or delete another tenant records', async () => {
    const put = await asA('put', `/api/v1/employees/${B.employeeId}`).send({ firstName: 'Hacked' });
    expect(put.status).toBe(404);
    const del = await asA('delete', `/api/v1/departments/${B.departmentId}`);
    expect(del.status).toBe(404);

    const stillThere = await db.Employee.findById(B.employeeId).lean();
    expect(stillThere?.firstName).toBe('Adab');
    expect(await db.Department.countDocuments({ _id: B.departmentId })).toBe(1);
  });

  it('cannot change its own tenant plan or limits', async () => {
    const res = await asA('put', `/api/v1/tenants/${A.tenantId}`)
      .send({ name: 'Renamed A', subscriptionTier: 'UNLIMITED', maxEmployees: 100000 });
    // Plan and limits belong to the platform owner, so the whole change is refused and nothing moves.
    expect(res.status).toBe(403);
    let tenant = await db.Tenant.findById(A.tenantId).lean();
    expect(tenant?.subscriptionTier).toBe('STARTER');
    expect(tenant?.maxEmployees).toBe(50);
    // The company's own details can still be changed.
    const rename = await asA('put', `/api/v1/tenants/${A.tenantId}`).send({ name: 'Renamed A' });
    expect(rename.status).toBe(200);
    tenant = await db.Tenant.findById(A.tenantId).lean();
    expect(tenant?.name).toBe('Renamed A');
    expect(tenant?.subscriptionTier).toBe('STARTER');
  });
});

describe('users', () => {
  it('never returns password material', async () => {
    const list = await asA('get', '/api/v1/users');
    expect(list.status).toBe(200);
    const one = await asA('get', `/api/v1/users/${A.userId}`);
    expect(one.status).toBe(200);
    for (const body of [JSON.stringify(list.body), JSON.stringify(one.body)]) {
      expect(body).not.toContain('passwordHash');
      expect(body).not.toContain('mfaSecret');
    }
  });

  it('ignores tenantId and passwordHash in an update body', async () => {
    const res = await asA('put', `/api/v1/users/${A.userId}`)
      .send({ firstName: 'Renamed', tenantId: B.tenantId, passwordHash: 'x', deletedAt: new Date() });
    expect(res.status).toBe(200);
    const user = await db.User.findById(A.userId).lean();
    expect(String(user?.tenantId)).toBe(A.tenantId);
    expect(user?.passwordHash).not.toBe('x');
    expect(user?.deletedAt).toBeUndefined();
    expect(user?.firstName).toBe('Renamed');
  });
});

describe('error mapping', () => {
  it('returns 400 for a malformed id', async () => {
    const res = await asA('get', '/api/v1/employees/not-an-id');
    expect(res.status).toBe(400);
  });

  it('returns 401 without a token', async () => {
    const res = await request(app).get('/api/v1/employees');
    expect(res.status).toBe(401);
  });
});

describe('migrated routes run against MongoDB', () => {
  it.each([
    '/api/v1/employees/stats/overview',
    '/api/v1/departments',
    '/api/v1/departments/tree',
    '/api/v1/assets/categories',
    '/api/v1/assets/reports/stats',
    '/api/v1/documents/reports/stats',
    '/api/v1/audit',
    '/api/v1/audit/reports/summary',
    '/api/v1/audit/reports/security',
    '/api/v1/audit/notifications/unread-count',
    '/api/v1/tenants/current',
    '/api/v1/tenants/current/roles',
    '/api/v1/integrations',
    '/api/v1/announcements',
    '/api/v1/announcements/policies',
    '/api/v1/announcements/calendar/holidays',
    '/api/v1/performance/reviews',
    '/api/v1/performance/stats',
    '/api/v1/workflows',
    '/api/v1/workflows/pending',
  ])('GET %s', async (path) => {
    const res = await asA('get', path);
    expect(res.status).toBe(200);
  });

  it('employee stats count only the caller tenant', async () => {
    const res = await asA('get', '/api/v1/employees/stats/overview');
    expect(res.body.totalEmployees).toBe(1);
    expect(res.body.byDepartment).toEqual([{ departmentId: A.departmentId, _count: 1 }]);
  });

  it('runs a performance review through its lifecycle', async () => {
    const created = await asA('post', '/api/v1/performance/reviews').send({
      employeeId: A.employeeId,
      reviewerId: A.employeeId,
      reviewType: 'ANNUAL',
      reviewPeriod: '2026',
      dueDate: '2026-12-31',
    });
    expect(created.status).toBe(201);
    const id = created.body._id;

    expect((await asA('post', `/api/v1/performance/reviews/${id}/submit`).send({ overallRating: 4.5 })).status).toBe(200);
    expect((await asA('post', `/api/v1/performance/reviews/${id}/acknowledge`).send({})).status).toBe(200);
    const done = await asA('post', `/api/v1/performance/reviews/${id}/finalize`);
    expect(done.status).toBe(200);
    expect(done.body.status).toBe('COMPLETED');

    const stats = await asA('get', '/api/v1/performance/stats');
    expect(stats.body.totalReviews).toBe(1);
    expect(stats.body.averageRating).toBe('4.50');
  });

  it('runs a two-step sequential workflow to approval', async () => {
    const created = await asA('post', '/api/v1/workflows').send({
      type: 'CUSTOM',
      title: 'Laptop upgrade',
      approvers: [{ userId: A.userId }, { userId: A.userId }],
    });
    expect(created.status).toBe(201);
    expect(created.body.approvals.map((a: any) => a.status)).toEqual(['PENDING', 'WAITING']);

    const id = created.body._id;
    const step1 = await asA('post', `/api/v1/workflows/${id}/approve`).send({});
    expect(step1.status).toBe(200);
    const step2 = await asA('post', `/api/v1/workflows/${id}/approve`).send({});
    expect(step2.status).toBe(200);
    expect(step2.body.status).toBe('APPROVED');
  });

  it('assigns and unassigns an asset', async () => {
    const assigned = await asA('post', `/api/v1/assets/${A.assetId}/assign`).send({ employeeId: A.employeeId });
    expect(assigned.status).toBe(200);
    expect(assigned.body.status).toBe('ASSIGNED');
    expect(assigned.body.assignmentHistory).toHaveLength(1);

    const unassigned = await asA('post', `/api/v1/assets/${A.assetId}/unassign`).send({ reason: 'returned' });
    expect(unassigned.status).toBe(200);
    expect(unassigned.body.status).toBe('AVAILABLE');
    expect(unassigned.body.assignmentHistory[0].returnReason).toBe('returned');
  });

  it('creates and lists an announcement', async () => {
    const created = await asA('post', '/api/v1/announcements').send({ title: 'Hello', content: 'World', type: 'GENERAL' });
    expect(created.status).toBe(201);
    const list = await asA('get', '/api/v1/announcements');
    expect(list.body.data.map((a: any) => a.title)).toContain('Hello');
  });

  it('records audit entries that the summary aggregates', async () => {
    const res = await asA('get', '/api/v1/audit/reports/summary');
    expect(res.body.total).toBeGreaterThan(0);
    expect(res.body.dailyActivity.length).toBeGreaterThan(0);
  });
});

describe('payroll figures and payslip PDFs', () => {
  const binary = (res: any, cb: (err: Error | null, body: Buffer) => void) => {
    const chunks: Buffer[] = [];
    res.on('data', (c: Buffer) => chunks.push(c));
    res.on('end', () => cb(null, Buffer.concat(chunks)));
  };
  let slipA: string;
  let slipB: string;

  beforeAll(async () => {
    const make = (s: Omit<Seeded, 'token'> | Seeded) =>
      db.Payslip.create({
        tenantId: s.tenantId,
        employeeId: s.employeeId,
        payPeriodStart: new Date('2026-11-01'),
        payPeriodEnd: new Date('2026-11-30'),
        basicSalary: 50000,
        grossSalary: 80000,
        totalDeductions: 9800,
        netSalary: 70200,
        earnings: [{ name: 'Basic', amount: 50000 }, { name: 'HRA', amount: 30000 }],
        deductions: [{ name: 'Provident Fund (employee)', amount: 1800 }, { name: 'Income tax (TDS)', amount: 8000 }],
        status: 'PAID',
        paidAt: new Date('2026-11-30'),
        currency: 'INR',
      });
    slipA = String((await make(A))._id);
    slipB = String((await make(B))._id);
  });

  it('downloads the caller company payslip as a PDF', async () => {
    const res = await asA('get', `/api/v1/payroll/payslips/${slipA}/pdf`).buffer(true).parse(binary);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/pdf');
    expect(res.headers['content-disposition']).toContain('payslip-E-a-1-2026-11.pdf');
    expect((res.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
  });

  it('does not hand out another company payslip', async () => {
    const res = await asA('get', `/api/v1/payroll/payslips/${slipB}/pdf`);
    expect(res.status).toBe(404);
  });

  it('sums one month from the stored payslips', async () => {
    const res = await asA('get', '/api/v1/payroll/month-summary?month=2026-11');
    expect(res.status).toBe(200);
    expect(res.body.month).toBe('2026-11');
    expect(res.body.payslipCount).toBe(1);
    expect(res.body.totals).toMatchObject({ gross: 80000, deductions: 9800, net: 70200 });
    expect(res.body.deductions).toEqual(expect.arrayContaining([{ name: 'Income tax (TDS)', amount: 8000 }]));
    expect(res.body.departments[0]).toMatchObject({ name: 'Eng a', employees: 1, net: 70200 });
    expect(res.body.months).toContain('2026-11');
  });
});

describe('payroll run for a month', () => {
  it('makes one draft payslip per person on the roll and skips them on a second run', async () => {
    await db.SalaryRecord.create({ tenantId: A.tenantId, employeeId: A.employeeId, basicSalary: 40000, effectiveFrom: new Date('2024-01-15'), status: 'ACTIVE' });
    const first = await asA('post', '/api/v1/payroll/runs').send({ month: '2026-10' });
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({ created: 1, failedCount: 0 });
    const again = await asA('post', '/api/v1/payroll/runs').send({ month: '2026-10' });
    expect(again.body).toMatchObject({ created: 0, alreadyDone: 1 });
    const other = await db.Payslip.countDocuments({ tenantId: B.tenantId, payPeriodStart: new Date('2026-10-01') });
    expect(other).toBe(0);
  });

  it('refuses a malformed month', async () => {
    const res = await asA('post', '/api/v1/payroll/runs').send({ month: '2026-13' });
    expect(res.status).toBe(422);
  });
});

describe('company settings and own profile', () => {
  it('saves only allowed settings and keeps the ones not sent', async () => {
    const first = await asA('put', '/api/v1/tenants/current/settings').send({ gstin: '29ABCDE1234F1Z5', timezone: 'Asia/Kolkata', plan: 'UNLIMITED' });
    expect(first.status).toBe(200);
    const second = await asA('put', '/api/v1/tenants/current/settings').send({ address: { city: 'Bengaluru' }, dateFormat: 'DD-MM-YYYY' });
    expect(second.body.settings).toMatchObject({ gstin: '29ABCDE1234F1Z5', timezone: 'Asia/Kolkata', dateFormat: 'DD-MM-YYYY', address: { city: 'Bengaluru' } });
    expect(second.body.settings.plan).toBeUndefined();
    const tenant = await db.Tenant.findById(A.tenantId).lean();
    expect((tenant as any).subscriptionTier).not.toBe('UNLIMITED');
  });

  it('refuses an unknown time zone', async () => {
    const res = await asA('put', '/api/v1/tenants/current/settings').send({ timezone: 'Mars/Olympus' });
    expect(res.status).toBe(400);
  });

  it('lets a person update their own contact details only', async () => {
    const res = await asA('patch', '/api/v1/auth/profile').send({
      phone: '9876543210',
      address: { city: 'Pune', state: 'Maharashtra' },
      emergencyContact: { name: 'Ravi', phone: '9000000000', relation: 'Brother' },
      bankAccountNumber: '1234',
    });
    expect(res.status).toBe(200);
    const employee = await db.Employee.findById(A.employeeId).lean();
    expect(employee).toMatchObject({ mobilePhone: '9876543210', currentAddress: { city: 'Pune', state: 'Maharashtra' }, emergencyContact: { name: 'Ravi' } });
    expect((employee as any).bankAccountNumber).toBeUndefined();
    const me = await asA('get', '/api/v1/auth/me');
    expect(me.body.employee).toMatchObject({ mobilePhone: '9876543210', currentAddress: { city: 'Pune' } });
  });
});

describe('dashboard figures and documents', () => {
  it('counts the company\'s own people on the dashboard', async () => {
    const res = await asA('get', '/api/v1/analytics/dashboard');
    expect(res.status).toBe(200);
    const active = await db.Employee.countDocuments({ tenantId: A.tenantId, status: 'ACTIVE', deletedAt: null });
    expect(active).toBeGreaterThan(0);
    expect(res.body.employees.active).toBe(active);
  });

  it('downloads only this company\'s files and hides another company\'s', async () => {
    const fs = await import('fs');
    const path = await import('path');
    const dir = path.resolve(process.env.UPLOAD_DIR || 'uploads');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `jest-${Date.now()}.txt`);
    fs.writeFileSync(file, 'offer letter');
    const base = { fileName: 'offer.txt', fileType: 'text/plain', filePath: file, fileUrl: '/uploads/x' };
    const mine = await db.DocumentModel.create({ ...base, tenantId: A.tenantId, employeeId: A.employeeId, name: 'Offer letter' });
    const theirs = await db.DocumentModel.create({ ...base, tenantId: B.tenantId, employeeId: A.employeeId, name: 'Not yours' });

    const ok = await asA('get', `/api/v1/documents/${mine._id}/file`);
    expect(ok.status).toBe(200);
    expect(ok.text || ok.body.toString()).toContain('offer letter');
    expect((await asA('get', `/api/v1/documents/${theirs._id}/file`)).status).toBe(404);

    const my = await asA('get', '/api/v1/documents/my');
    const names = JSON.stringify(my.body);
    expect(names).toContain('Offer letter');
    expect(names).not.toContain('Not yours');
    fs.rmSync(file, { force: true });
  });
});

describe('notifications', () => {
  it('lists a person\'s own notifications and their unread count', async () => {
    await db.Notification.create({ tenantId: A.tenantId, userId: A.userId, type: 'INFO', title: 'Hello', message: 'Welcome' });
    const list = await asA('get', '/api/v1/audit/notifications');
    expect(list.status).toBe(200);
    expect(list.body.data.map((n: any) => n.title)).toContain('Hello');
    const count = await asA('get', '/api/v1/audit/notifications/unread-count');
    expect(count.body.count).toBeGreaterThan(0);
  });
});

describe('forgot and reset password', () => {
  it('emails a link, sets the new password and signs out old sessions', async () => {
    const c = await seedTenant('c');
    const oldToken = await login('c', c.tenantId);
    const { emailService } = await import('../src/services/email.service');
    let sentToken = '';
    const spy = jest
      .spyOn(emailService, 'sendPasswordResetEmail')
      .mockImplementation(async (...args: any[]) => { sentToken = args[2]; });

    const ask = await request(app).post('/api/v1/auth/forgot-password').send({ email: 'admin.c@example.com' });
    expect(ask.status).toBe(200);
    expect(sentToken).toHaveLength(32);
    const stored = await db.User.findById(c.userId).lean();
    expect((stored as any).resetToken).not.toBe(sentToken); // only a hash is kept

    const unknown = await request(app).post('/api/v1/auth/forgot-password').send({ email: 'nobody@example.com' });
    expect(unknown.status).toBe(200);
    expect(spy).toHaveBeenCalledTimes(1);

    await new Promise((r) => setTimeout(r, 1100)); // tokens carry whole seconds
    const NEW = 'N3w!passwordX';
    expect((await request(app).post('/api/v1/auth/reset-password').send({ token: sentToken, password: NEW })).status).toBe(200);
    expect((await request(app).post('/api/v1/auth/reset-password').send({ token: sentToken, password: NEW })).status).toBe(400);

    const oldUse = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${oldToken}`);
    expect(oldUse.status).toBe(401);
    const fresh = await request(app).post('/api/v1/auth/login').send({ email: 'admin.c@example.com', password: NEW, tenantId: c.tenantId });
    expect(fresh.status).toBe(200);
    spy.mockRestore();
  });

  it('gives fresh tokens on a password change and ends the old ones', async () => {
    const d = await seedTenant('d');
    const oldToken = await login('d', d.tenantId);
    await new Promise((r) => setTimeout(r, 1100));
    const res = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${oldToken}`)
      .send({ currentPassword: PASSWORD, newPassword: 'An0ther!pass' });
    expect(res.status).toBe(200);
    expect(res.body.accessToken).toBeTruthy();
    expect((await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${oldToken}`)).status).toBe(401);
    expect((await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${res.body.accessToken}`)).status).toBe(200);
  });
});
