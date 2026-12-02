// Verify the shared Holo frame, frosted mobile tabs and developer accent.
import { expect, test } from './fixtures';

test('frosts the resident top bar and phone tabs without losing destinations', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/fixtures/app-shell');

  const header = page.getByRole('banner');
  await expect(header).toHaveCSS('backdrop-filter', /blur/);
  await expect(
    page.getByRole('navigation', { name: 'Primary navigation' }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Visitors' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Bills' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'New' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'More' })).toBeVisible();
});

for (const theme of ['light', 'dark'] as const) {
  test(`keeps the developer frame distinct in the ${theme} theme`, async ({
    page,
  }) => {
    await page.addInitScript((savedTheme) => {
      document.cookie = `homeish-theme=${savedTheme}; Path=/`;
    }, theme);
    await page.goto('/fixtures/app-shell?role=developer');

    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect(
      page.getByText('Developer Console', { exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('banner')).toHaveCSS('border-top-width', '4px');
    await expect(
      page.getByRole('heading', { name: 'Developer frame' }),
    ).toBeVisible();
  });
}

for (const role of ['guard', 'housekeeping'] as const) {
  test(`keeps ${role} work free of holo cards`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/fixtures/app-shell?role=${role}`);
    await expect(page.locator('.holo-surface')).toHaveCount(0);
    await expect(page.locator('.holo-surface-teal')).toHaveCount(0);
    await expect(
      page.locator('main').getByRole('heading').first(),
    ).toBeVisible();
  });
}
