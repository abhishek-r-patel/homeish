import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

test('switches flats and completes the atomic import stepper accessibly', async ({
  page,
}) => {
  await page.goto('/fixtures/place-switch-csv-import');
  await page.locator('summary[aria-label^="Choose place:"]').click();
  await page.getByRole('button', { name: 'B-202 · My home' }).click();
  await expect(page.getByText('Showing B-202 · My home')).toBeVisible();

  await page.getByLabel('Vehicles CSV file').setInputFiles({
    name: 'vehicles.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      'block,unit,email,vehicle_type,registration_number,tag_number\n',
    ),
  });
  await page.getByRole('button', { name: 'Check Rows' }).click();
  await expect(page.getByText('1 rows checked · 0 issues')).toBeVisible();
  await page.getByRole('button', { name: 'Save All' }).click();
  const dialog = page.getByRole('dialog', { name: 'Confirm CSV Import' });
  await dialog.getByRole('button', { name: 'Save All Rows' }).click();
  await expect(page.getByText('1 rows were saved together.')).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
