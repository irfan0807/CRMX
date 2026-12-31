import { test, expect, Page } from '@playwright/test';
import { watch, loginViaUi } from './helpers';

/**
 * Click-through of every screen at a phone size and a laptop size.
 * Saves a full-page picture of each screen under screenshots/, and fails when a screen
 * shows an error, calls the API and gets an error, or is wider than the screen.
 */
const PAGES = [
  'dashboard', 'employees', 'departments', 'attendance', 'leaves', 'payroll', 'performance',
  'documents', 'assets', 'announcements', 'companies', 'import', 'integrations', 'analytics',
  'ai', 'audit', 'profile', 'settings',
];

const SIZES = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'laptop', width: 1366, height: 768 },
];

async function check(page: Page, size: string, path: string) {
  const problems = watch(page);
  await page.goto(`/${path}`);
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.waitForTimeout(1200);
  const body = await page.locator('main').innerText().catch(() => '');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 1) {
    const wide = await page.evaluate(() => {
      const w = window.innerWidth + 1;
      const out: string[] = [];
      for (const el of Array.from(document.querySelectorAll('body *'))) {
        const r = el.getBoundingClientRect();
        const pr = el.parentElement?.getBoundingClientRect();
        let scrolled = false;
        for (let a = el.parentElement; a; a = a.parentElement) {
          if (['auto', 'scroll', 'hidden'].includes(getComputedStyle(a).overflowX)) { scrolled = true; break; }
        }
        if (!scrolled && r.width > 0 && r.right > w && (!pr || pr.right <= w)) {
          out.push(`${el.tagName.toLowerCase()}.${String((el as HTMLElement).className).slice(0, 90)} right=${Math.round(r.right)} "${(el.textContent || '').trim().slice(0, 30)}"`);
        }
        if (out.length >= 6) break;
      }
      return out;
    });
    console.log(`WIDE ${size} /${path}\n  ${wide.join('\n  ')}`);
  }
  await page.screenshot({ path: `screenshots/${size}/${path}.png`, fullPage: true });
  // A request cut short because the test moved on to the next page (ERR_ABORTED) is not a fault.
  const serious = problems.filter(
    (p) => (p.kind.startsWith('HTTP') || p.kind === 'network' || p.kind === 'pageerror') && !p.detail.includes('ERR_ABORTED'),
  );
  console.log(`SCREEN ${size} /${path} chars=${body.length} overflow=${overflow} problems=${JSON.stringify(serious)}`);
  expect(body.length, 'the screen shows content').toBeGreaterThan(50);
  expect(serious, 'no errors on the screen').toEqual([]);
  expect(overflow, 'nothing wider than the screen').toBeLessThanOrEqual(1);
}

for (const size of SIZES) {
  test.describe(`${size.name} ${size.width}x${size.height}`, () => {
    test.use({ viewport: { width: size.width, height: size.height } });

    test('sign-in, forgot password and reset password pages fit', async ({ page }) => {
      for (const path of ['login', 'forgot-password', 'reset-password', 'register']) {
        await page.goto(`/${path}`);
        await page.waitForTimeout(500);
        await page.screenshot({ path: `screenshots/${size.name}/${path}.png`, fullPage: true });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, `/${path} fits the screen`).toBeLessThanOrEqual(1);
      }
      await expect(page.locator('body')).not.toContainText('Demo Credentials');
    });

    for (const path of PAGES) {
      test(`/${path}`, async ({ page }) => {
        await loginViaUi(page);
        await check(page, size.name, path);
      });
    }

    if (size.name === 'phone') {
      test('the menu opens as a drawer and moves between screens', async ({ page }) => {
        await loginViaUi(page);
        await page.getByRole('button', { name: 'Open menu' }).first().click();
        const link = page.locator('aside a[href="/leaves"]').first();
        await expect(link).toBeVisible();
        await page.screenshot({ path: `screenshots/phone/menu-open.png` });
        await link.click();
        await expect(page).toHaveURL(/\/leaves$/);
        await expect(link).not.toBeInViewport();
      });
    }
  });
}
