import { test, expect, request as pwRequest } from '@playwright/test';
import { watch, loginViaUi, API } from './helpers';
import { ADMIN } from './helpers';

async function apiLogin(email: string, password = ADMIN.password) {
  const ctx = await pwRequest.newContext({ baseURL: `${API}/api/v1/` });
  const r = await ctx.post('auth/login', { data: { email, password } });
  expect(r.ok(), `login ${email}`).toBeTruthy();
  const { accessToken } = await r.json();
  return pwRequest.newContext({ baseURL: `${API}/api/v1/`, extraHTTPHeaders: { Authorization: `Bearer ${accessToken}` } });
}

/** A random weekday 1-6 months ahead, so repeated runs don't overlap earlier requests. */
function futureWeekday(): string {
  const d = new Date(Date.now() + (30 + Math.floor(Math.random() * 150)) * 864e5);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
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
    const statuses: number[] = [];
    page.on('response', (r) => { if (r.url().endsWith('/api/v1/employees') && r.request().method() === 'POST') statuses.push(r.status()); });
    await page.locator('a[href="/employees"]').first().click();
    await page.getByRole('button', { name: /add employee/i }).first().click();
    const stamp = Date.now() % 100000;
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('First Name').fill('Nina');
    await dialog.getByLabel('Last Name').fill(`Patel${stamp}`);
    await dialog.getByLabel('Email').fill(`nina.${stamp}@demo.crmx.com`);
    await dialog.getByLabel('Employee Number').fill(`QA${stamp}`);
    await dialog.getByLabel('Department').click();
    await page.getByRole('option').first().click();
    await dialog.getByRole('button', { name: /add employee/i }).click();
    await expect(page.getByText('Employee added')).toBeVisible({ timeout: 10_000 });
    expect(statuses, 'Add Employee should save through POST /employees').toEqual([201]);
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
    const statuses: number[] = [];
    page.on('response', (r) => { if (r.url().endsWith('/api/v1/leaves') && r.request().method() === 'POST') statuses.push(r.status()); });
    await page.locator('a[href="/leaves"]').first().click();
    await page.getByRole('button', { name: /apply/i }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Leave Type').click();
    await page.getByRole('option').first().click();
    const day = futureWeekday();
    await dialog.getByLabel('Start Date').fill(day);
    await dialog.getByLabel('End Date').fill(day);
    await dialog.getByLabel('Reason').fill('E2E apply test');
    await dialog.getByRole('button', { name: /submit request/i }).click();
    await expect(page.getByText('Leave request submitted')).toBeVisible({ timeout: 10_000 });
    expect(statuses, 'Submit should save through POST /leaves').toEqual([201]);
  });

  test('manager approves a pending leave request', async ({ page }) => {
    // Employee files a request through the API, then the manager approves it in the UI.
    const emp = await apiLogin('john.doe@demo.crmx.com');
    const types = await (await emp.get('leaves/types')).json();
    const typeId = (types.data ?? types)[0]?._id ?? (types.data ?? types)[0]?.id;
    const day = futureWeekday();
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
    const download = page.waitForEvent('download', { timeout: 15_000 });
    await page.getByRole('button', { name: /download a blank template/i }).click();
    expect((await download).suggestedFilename()).toMatch(/\.(csv|xlsx)$/);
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
      const body: Record<string, unknown> = { question: 'Summarise headcount', message: 'hello', reportType: 'hr_summary', texts: ['great team'] };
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
