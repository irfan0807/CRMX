import { test, expect } from '@playwright/test';
import { watch, loginViaUi } from './helpers';

const PAGES = [
  'dashboard', 'employees', 'departments', 'attendance', 'leaves', 'payroll', 'performance',
  'documents', 'assets', 'announcements', 'import', 'integrations', 'analytics', 'ai',
  'audit', 'profile', 'settings',
];

test('reloading a dashboard page keeps the user signed in', async ({ page }) => {
  await loginViaUi(page);
  await page.reload();
  await page.waitForTimeout(2500);
  await expect(page).toHaveURL(/\/dashboard/);
});

/** Client-side navigation (like clicking the sidebar), so the test isn't blocked by the reload bug above. */
async function softNavigate(page: import('@playwright/test').Page, path: string) {
  const link = page.locator(`a[href="${path}"]`).first();
  if (await link.count()) {
    await link.click();
  } else {
    // Profile lives in the user menu at the bottom of the sidebar.
    await page.locator('aside button').last().click();
    await page.locator(`a[href="${path}"]`).first().click();
  }
  await page.waitForURL(new RegExp(path + '$'), { timeout: 10_000 });
}

for (const p of PAGES) {
  test(`page /${p} loads without API or runtime errors`, async ({ page }) => {
    await loginViaUi(page);
    const problems = watch(page);
    await softNavigate(page, `/${p}`);
    await page.waitForTimeout(3000);
    const body = await page.locator('main').innerText().catch(() => '');
    console.log(`RESULT /${p} chars=${body.length} problems=${JSON.stringify(problems)}`);
    expect(body.length, 'page body should render').toBeGreaterThan(50);
    expect(problems.filter((x) => x.kind.startsWith('HTTP') || x.kind === 'network' || x.kind === 'pageerror')).toEqual([]);
  });
}
