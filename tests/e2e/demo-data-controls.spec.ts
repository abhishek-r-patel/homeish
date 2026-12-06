// Verify the P61 schedule controls, confirmation and reset result state.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

test('developer demo data controls save weekdays and confirm Reset now', async ({
  page,
}) => {
  await page.goto('/fixtures/developer-demo');
  await expect(
    page.getByRole('heading', { name: 'Beta demo data' }),
  ).toBeVisible();
  const friday = page.getByLabel('Friday');
  await friday.check();
  await page.getByRole('button', { name: 'Save Schedule' }).click();
  await expect(
    page.getByText('Demo reset schedule saved.', { exact: true }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Reset Now' }).click();
  await expect(
    page.getByRole('dialog', { name: 'Reset beta demo data now?' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Reset Demo Data' }).click();
  await expect(
    page.getByText('Demo data and files were reset.', { exact: true }),
  ).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
