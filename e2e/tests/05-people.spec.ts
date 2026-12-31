import { test, expect, request as pwRequest, Page } from '@playwright/test';
import { watch, loginViaUi, ADMIN, API } from './helpers';

/** The demo company's HR manager and an employee. The seed gives everyone the same password. */
const HR = { email: 'jane.smith@demo.crmx.com', password: ADMIN.password };
const EMPLOYEE = { email: 'john.doe@demo.crmx.com', password: ADMIN.password };

async function api(user = ADMIN) {
  const ctx = await pwRequest.newContext({ baseURL: `${API}/api/v1/` });
  const login = await ctx.post('auth/login', { data: user });
  expect(login.ok(), `sign in as ${user.email}`).toBeTruthy();
  return pwRequest.newContext({ baseURL: `${API}/api/v1/`, extraHTTPHeaders: { Authorization: `Bearer ${(await login.json()).accessToken}` } });
}

const failures = (problems: ReturnType<typeof watch>) =>
  problems.filter((p) => (p.kind.startsWith('HTTP') || p.kind === 'pageerror') && !p.detail.includes('ERR_ABORTED'));

async function settle(page: Page) {
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.waitForTimeout(600);
}

for (const [who, user] of [['HR manager', HR], ['employee', EMPLOYEE]] as const) {
  test(`every screen in the ${who}'s menu opens without errors`, async ({ page }) => {
    test.setTimeout(180_000);
    await loginViaUi(page, user);
    await settle(page);
    const menu = await page.locator('aside nav a').evaluateAll((links) => links.map((a) => a.getAttribute('href') || ''));
    expect(menu.length).toBeGreaterThan(4);
    for (const path of [...new Set([...menu, '/profile'])]) {
      const problems = watch(page);
      await page.goto(path);
      await settle(page);
      await page.screenshot({ path: `screenshots/${who.replace(' ', '-')}${path}.png`, fullPage: true });
      expect((await page.locator('main').innerText()).length, `${path} shows content`).toBeGreaterThan(40);
      expect(failures(problems), `${path} for the ${who}`).toEqual([]);
    }
  });
}

test('a screen outside the role says so and asks the server for nothing it would refuse', async ({ page }) => {
  await loginViaUi(page, EMPLOYEE);
  const problems = watch(page);
  for (const path of ['/employees', '/analytics', '/import', '/integrations', '/audit']) {
    await page.goto(path);
    await expect(page.getByText(/your role does not include this page/i), path).toBeVisible({ timeout: 10_000 });
  }
  expect(failures(problems)).toEqual([]);
});

test('open an employee, change the phone number and see it saved', async ({ page }) => {
  await loginViaUi(page);
  await page.goto('/employees');
  await page.getByRole('button', { name: 'Actions for Mike Johnson' }).click();
  await page.getByRole('menuitem', { name: 'View Profile' }).click();
  await expect(page).toHaveURL(/\/employees\/[a-f0-9]{24}$/, { timeout: 10_000 });
  await page.getByRole('link', { name: 'Edit' }).click();
  const phone = `98${String(Date.now()).slice(-8)}`;
  await page.getByLabel('Phone').fill(phone);
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Employee saved')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(phone).first()).toBeVisible({ timeout: 10_000 });
});

test('reject a leave request with a reason, which the employee then sees', async ({ page }) => {
  const employee = await api(EMPLOYEE);
  const types = await (await employee.get('leaves/types')).json();
  const day = new Date(Date.now() + (200 + Math.floor(Math.random() * 60)) * 864e5);
  while ([0, 6].includes(day.getUTCDay())) day.setUTCDate(day.getUTCDate() + 1);
  const date = day.toISOString().slice(0, 10);
  const made = await employee.post('leaves', { data: { leaveTypeId: (types.data ?? types)[0]._id, startDate: date, endDate: date, reason: 'E2E reject' } });
  expect(made.ok()).toBeTruthy();

  await loginViaUi(page, HR);
  await page.goto('/leaves');
  await page.getByRole('row').filter({ hasText: 'E2E reject' }).first().getByRole('button', { name: 'Reject' }).click();
  await page.getByLabel('Reason').fill('Audit week');
  await page.getByRole('button', { name: 'Reject request' }).click();
  await expect(page.getByText('Leave request rejected')).toBeVisible({ timeout: 10_000 });
  const mine = await (await employee.get(`leaves/${(await made.json())._id}`)).json();
  expect(mine.status).toBe('REJECTED');
});

test('add a goal and see it in the list', async ({ page }) => {
  await loginViaUi(page, EMPLOYEE);
  await page.goto('/performance');
  await page.getByRole('tab', { name: /goals/i }).click();
  await page.getByRole('button', { name: /add goal/i }).click();
  const title = `Learn first aid ${Date.now() % 10000}`;
  await page.getByLabel('Goal Title').fill(title);
  await page.getByLabel('Due Date').fill(new Date(Date.now() + 90 * 864e5).toISOString().slice(0, 10));
  await page.getByRole('button', { name: 'Create Goal' }).click();
  await expect(page.getByText(title).first()).toBeVisible({ timeout: 10_000 });
});

test('the public pages open from the sign-in and landing pages', async ({ page }) => {
  for (const path of ['terms', 'privacy', 'security', 'contact', 'help']) {
    const problems = watch(page);
    const response = await page.goto(`/${path}`);
    expect(response?.status(), `/${path}`).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(failures(problems)).toEqual([]);
  }
});
