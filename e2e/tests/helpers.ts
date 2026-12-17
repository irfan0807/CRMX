import { Page, expect } from '@playwright/test';
export const API = process.env.API_URL || 'http://localhost:4000';
// The demo seed's admin. CI sets E2E_ADMIN_PASSWORD to the same value it seeds with.
export const ADMIN = { email: process.env.E2E_ADMIN_EMAIL || 'admin@demo.crmx.com', password: process.env.E2E_ADMIN_PASSWORD || '' };

export type Problem = { kind: string; detail: string };

/** Records failing API calls (>=400 or network/CORS failure) and console errors. */
export function watch(page: Page) {
  const problems: Problem[] = [];
  page.on('response', (r) => {
    const u = r.url();
    if (!u.startsWith(API) && r.status() === 404) problems.push({ kind: 'web 404', detail: u });
    if (u.startsWith(API) && r.status() >= 400 && r.request().method() !== 'OPTIONS') {
      problems.push({ kind: `HTTP ${r.status()}`, detail: `${r.request().method()} ${u.replace(API, '')}` });
    }
  });
  page.on('requestfailed', (r) => {
    if (r.url().startsWith(API)) problems.push({ kind: 'network', detail: `${r.method()} ${r.url().replace(API, '')} ${r.failure()?.errorText}` });
  });
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push({ kind: 'console', detail: m.text().slice(0, 300) });
  });
  page.on('pageerror', (e) => problems.push({ kind: 'pageerror', detail: e.message.slice(0, 300) }));
  return problems;
}

export async function loginViaUi(page: Page, user = ADMIN) {
  await page.goto('/login');
  await page.getByLabel(/email/i).fill(user.email);
  await page.getByLabel(/^password/i).fill(user.password);
  await page.getByRole('button', { name: /sign in|log in|login/i }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 });
}
