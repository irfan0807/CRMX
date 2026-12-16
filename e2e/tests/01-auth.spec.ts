import { test, expect } from '@playwright/test';
import { watch, loginViaUi, ADMIN } from './helpers';

test('landing page renders with sign-in and get-started links', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('One Platform');
  await expect(page.getByRole('link', { name: /sign in/i }).first()).toBeVisible();
  expect(problems.filter((p) => p.kind === 'pageerror')).toEqual([]);
});

test('admin can log in through the login form', async ({ page }) => {
  const problems = watch(page);
  await loginViaUi(page);
  await expect(page.getByText(/dashboard/i).first()).toBeVisible();
  console.log('PROBLEMS', JSON.stringify(problems));
});

test('wrong password shows an error and stays on login', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel(/email/i).fill(ADMIN.email);
  await page.getByLabel(/^password/i).fill('Wrong@1234');
  await page.getByRole('button', { name: /sign in|log in|login/i }).click();
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByText(/invalid|incorrect|failed/i).first()).toBeVisible({ timeout: 10_000 });
});

test('dashboard redirects to login when signed out', async ({ page }) => {
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login/, { timeout: 10_000 });
});

test('a new user can register through the sign-up form', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/register');
  const stamp = Date.now();
  await page.getByLabel(/first name/i).fill('Eve');
  await page.getByLabel(/last name/i).fill('Tester');
  await page.getByLabel(/email/i).fill(`eve.${stamp}@demo.crmx.com`);
  await page.getByLabel(/^password/i).fill('Tester@1234');
  await page.getByLabel(/confirm/i).fill('Tester@1234');
  const terms = page.getByRole('checkbox');
  if (await terms.count()) await terms.first().check();
  await page.getByRole('button', { name: /create|sign up|register/i }).click();
  await page.waitForTimeout(3000);
  console.log('REGISTER URL', page.url(), 'PROBLEMS', JSON.stringify(problems));
  await expect(page).not.toHaveURL(/\/register/);
});
