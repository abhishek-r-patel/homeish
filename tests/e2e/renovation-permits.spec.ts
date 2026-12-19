// Verify permit, worker pass, inspection and settlement boundaries at phone and desktop.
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

for (const width of [390, 1280]) {
  test(`permit views keep access, work and external money separate at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/fixtures/tenancy');
    await page.getByLabel('Fixture scenario').selectOption('renovation');

    await expect(
      page.getByRole('heading', { name: 'Renovation Permits' }),
    ).toBeVisible();
    await expect(page.getByText('Synthetic Worker · Tiler')).toBeVisible();
    await expect(page.getByText('482901').first()).toBeVisible();
    await expect(
      page.getByText(/Homeish never moves or refunds money/),
    ).toBeVisible();
    await expect(page.getByText(/External amount held/)).toBeVisible();

    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });
}
