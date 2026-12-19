// Verify private application states and the absence of public certificate lookup.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (
      request.headers()['next-action'] ||
      !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
    ) {
      await route.abort('blockedbyclient');
    } else {
      await route.continue();
    }
  });
});

test('resident can see private application review and committee cannot see evidence', async ({
  page,
}) => {
  await page.goto('/fixtures/tenancy');
  await page.getByLabel('Fixture scenario').selectOption('applications');
  await expect(
    page.getByRole('heading', { name: 'Certificate Applications' }),
  ).toBeVisible();
  await expect(page.getByText('No public search is available.')).toHaveCount(0);
  await expect(page.getByText('NOC/2026-27/0001').first()).toBeVisible();

  await page.getByLabel('Fixture role').selectOption('committee');
  await expect(page.getByText('Private applicant')).toBeVisible();
  await expect(
    page.getByRole('button', { name: /View NOC\/2026-27\/0001/ }),
  ).toHaveCount(0);
});

test('application screens reflow and pass automated accessibility', async ({
  page,
}) => {
  await page.goto('/fixtures/tenancy');
  await page.getByLabel('Fixture scenario').selectOption('applications');
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
});
