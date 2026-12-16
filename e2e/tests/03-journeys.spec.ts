import { test, expect, request as pwRequest } from '@playwright/test';
import { watch, loginViaUi, API } from './helpers';

async function apiLogin(email: string, password = 'Admin@123') {
  const ctx = await pwRequest.newContext({ baseURL: `${API}/api/v1/` });
  const r = await ctx.post('auth/login', { data: { email, password } });
  expect(r.ok(), `login ${email}`).toBeTruthy();
  const { accessToken } = await r.json();
  return pwRequest.newContext({ baseURL: `${API}/api/v1/`, extraHTTPHeaders: { Authorization: `Bearer ${accessToken}` } });
}

test.describe('departments', () => {
  test('create a department from the Add dialog and see it listed', async ({ page }) => {
    await loginViaUi(page);
    const problems = watch(page);
    await page.locator('a[href="/departments"]').first().click();
    await page.getByRole('button', { name: /add department/i }).click();
    await expect(page.getByLabel('Department Name'), 'Add Department dialog should open without crashing the page').toBeVisible({ timeout: 5_000 });
    const name = `QA Dept ${Date.now() % 100000}`;
    await page.getByLabel('Department Name').fill(name);
    await page.getByLabel('Department Code').fill(`QA${Date.now() % 10000}`);
    await page.getByRole('dialog').getByRole('button', { name: /create|add|save/i }).last().click();
    await expect(page.getByText(name).first()).toBeVisible({ timeout: 10_000 });
    expect(problems.filter((p) => p.kind.startsWith('HTTP'))).toEqual([]);
  });
});

test.describe('employees', () => {
  test('employee list shows seeded employees', async ({ page }) => {
    await loginViaUi(page);
    await page.locator('a[href="/employees"]').first().click();
    await expect(page.getByText(/john|jane|mike|sarah/i).first()).toBeVisible({ timeout: 10_000 });
  });

  test('Add Employee dialog saves a new employee', async ({ page }) => {
    await loginViaUi(page);
    const calls: string[] = [];
    page.on('request', (r) => { if (r.url().startsWith(API) && r.method() === 'POST') calls.push(r.url()); });
    await page.locator('a[href="/employees"]').first().click();
    await page.getByRole('button', { name: /add employee/i }).first().click();
    await page.getByLabel('First Name').fill('Nina');
    await page.getByLabel('Last Name').fill('Patel');
    await page.getByLabel('Email').fill(`nina.${Date.now()}@demo.crmx.com`);
    await page.getByRole('dialog').getByRole('button', { name: /add employee/i }).click();
    await page.waitForTimeout(1500);
    expect(calls.filter((u) => u.includes('/employees')), 'Add Employee should POST /employees').not.toEqual([]);
  });
});

test.describe('attendance', () => {
  test('clock in then clock out', async ({ page }) => {
    await loginViaUi(page);
    const problems = watch(page);
    await page.locator('a[href="/attendance"]').first().click();
    await page.getByRole('button', { name: /^clock in$/i }).click();
    await expect(page.getByText(/clocked in successfully/i)).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: /^clock out$/i }).click();
    await expect(page.getByText(/clocked out successfully/i)).toBeVisible({ timeout: 10_000 });
    expect(problems.filter((p) => p.kind.startsWith('HTTP'))).toEqual([]);
  });
});

test.describe('leaves', () => {
  test('Apply for Leave dialog submits a request', async ({ page }) => {
    await loginViaUi(page);
    const calls: string[] = [];
    page.on('request', (r) => { if (r.url().startsWith(API) && r.method() === 'POST') calls.push(r.url()); });
    await page.locator('a[href="/leaves"]').first().click();
    await page.getByRole('button', { name: /apply/i }).first().click();
    await page.getByRole('button', { name: /submit request/i }).click();
    await page.waitForTimeout(1500);
    expect(calls.filter((u) => u.includes('/leaves')), 'Submit should POST a leave request').not.toEqual([]);
  });

  test('manager approves a pending leave request', async ({ page }) => {
    // Employee files a request through the API (the form above doesn't send one).
    const emp = await apiLogin('john.doe@demo.crmx.com');
    const types = await (await emp.get('leaves/types')).json();
    const typeId = (types.data ?? types)[0]?._id ?? (types.data ?? types)[0]?.id;
    const day = new Date(Date.now() + 20 * 864e5 + Math.floor(Math.random() * 60) * 864e5).toISOString().slice(0, 10);
    const created = await emp.post('leaves', { data: { leaveTypeId: typeId, startDate: day, endDate: day, reason: 'E2E' } });
    console.log('CREATE LEAVE', created.status(), (await created.text()).slice(0, 200));
    expect(created.ok()).toBeTruthy();

    await loginViaUi(page);
    const problems = watch(page);
    await page.locator('a[href="/leaves"]').first().click();
    await page.waitForTimeout(2000);
    // The manager should see the employee's pending request in the list.
    const approve = page.getByRole('button', { name: /approve/i }).first();
    await expect(approve, 'pending request from John should be listed with an Approve button').toBeVisible({ timeout: 10_000 });
    await approve.click();
    await page.waitForTimeout(1500);
    console.log('APPROVE PROBLEMS', JSON.stringify(problems));
    expect(problems.filter((p) => p.kind.startsWith('HTTP'))).toEqual([]);
  });
});

test.describe('import', () => {
  test('download an import template', async ({ page }) => {
    await loginViaUi(page);
    const problems = watch(page);
    await page.locator('a[href="/import"]').first().click();
    await page.getByRole('tab', { name: 'Templates' }).click();
    const btn = page.getByRole('button', { name: /download template/i }).first();
    await btn.click();
    await page.waitForTimeout(1500);
    console.log('IMPORT PROBLEMS', JSON.stringify(problems));
    expect(problems.filter((p) => p.kind.startsWith('HTTP'))).toEqual([]);
  });
});

test.describe('AI insights', () => {
  test('AI assistant answers a chat message', async ({ page }) => {
    await loginViaUi(page);
    const problems = watch(page);
    await page.locator('a[href="/ai"]').first().click();
    await page.getByPlaceholder(/ask anything/i).fill('How many employees do we have?');
    await page.getByPlaceholder(/ask anything/i).press('Enter');
    await page.waitForTimeout(4000);
    console.log('AI CHAT PROBLEMS', JSON.stringify(problems));
    expect(problems.filter((p) => p.kind.startsWith('HTTP'))).toEqual([]);
  });

  for (const path of ['analyze/hr', 'analyze/payroll', 'analyze/performance', 'predict/attrition', 'predict/hiring-needs', 'chat', 'generate/report', 'sentiment/analyze']) {
    test(`API /ai/${path} reaches the AI service`, async () => {
      const admin = await apiLogin('admin@demo.crmx.com');
      const body: Record<string, unknown> = { question: 'Summarise headcount', message: 'hello', reportType: 'headcount', texts: ['great team'] };
      const r = await admin.post(`ai/${path}`, { data: body });
      console.log(`AI ${path}`, r.status(), (await r.text()).slice(0, 160));
      expect(r.status()).toBeLessThan(400);
    });
  }
});

test('sign out returns to the login page', async ({ page }) => {
  await loginViaUi(page);
  await page.locator('aside button').last().click();
  await page.getByRole('menuitem', { name: /log ?out|sign ?out/i }).click();
  await expect(page).toHaveURL(/\/login|\/$/, { timeout: 10_000 });
});
