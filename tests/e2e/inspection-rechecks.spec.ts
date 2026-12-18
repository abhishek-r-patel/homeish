// Verify P71B Daily Checks and rechecks on phones and with axe.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('shows missed times, repeat issue identity and recheck history accessibly', async ({
  page,
}) => {
  await page.goto('/fixtures/inspections');
  await expect(
    page.getByRole('heading', { name: 'Daily Checks', exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Missed Check Time')).toBeVisible();
  await page.getByRole('button', { name: 'Issue', exact: true }).click();
  await expect(page.getByText('Same Unresolved Issue')).toBeVisible();
  await expect(
    page.getByRole('combobox', { name: /Unresolved Issue/ }),
  ).toBeVisible();

  for (const width of [320, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }

  await page
    .getByLabel('Pass Reason')
    .fill('The lamps stayed on after repair.');
  const passForm = page
    .getByRole('button', { name: 'Pass Recheck' })
    .locator('xpath=ancestor::form');
  await passForm.getByLabel('I did not perform this repair').check();
  await passForm.getByRole('button', { name: 'Pass Recheck' }).click();
  await expect(page.getByText('Fixture change saved.')).toBeVisible();
  await expect(page.getByText(/1 · fail/)).toBeVisible();
});

test('holds an inspection-linked Duty for recheck', async ({ page }) => {
  await page.goto('/fixtures/duties?inspection=waiting');
  await expect(page.getByText('Awaiting Recheck').first()).toBeVisible();
  await expect(
    page.getByText('Completion is waiting for an inspection recheck.'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Accept' })).toHaveCount(0);
  await expect(
    page.getByRole('link', {
      name: 'Record a linked staff absence separately',
    }),
  ).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
