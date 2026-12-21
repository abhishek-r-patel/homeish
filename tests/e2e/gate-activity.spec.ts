// Verify resident/admin gate history at narrow and desktop widths.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('resident gate facts keep decisions and movements separate', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto('/fixtures/gate-activity');
  await expect(page.getByText('Gate Activity Timeline')).toBeVisible();
  await expect(page.getByText(/visitor · entered · entered/)).toBeVisible();
  await expect(page.getByText('Share Earlier Flat Activity')).toBeVisible();
  await expect(
    page.getByText('Delegated Gate History for B-202'),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Next 100' })).toBeVisible();
  const results = await new AxeBuilder({ page })
    .disableRules(['color-contrast'])
    .analyze();
  expect(results.violations).toEqual([]);
});

test('admin correction, report and residence controls are accessible', async ({
  page,
}) => {
  await page.goto('/fixtures/gate-activity');
  await page.getByLabel('Fixture role').selectOption('admin');
  await expect(page.getByText('Gate Fact Corrections')).toBeVisible();
  await expect(page.getByText('Audited Gate Event CSV')).toBeVisible();
  await expect(page.getByText('Owner Residence Review')).toBeVisible();
  const results = await new AxeBuilder({ page })
    .disableRules(['color-contrast'])
    .analyze();
  expect(results.violations).toEqual([]);
});
