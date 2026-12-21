// Exercise reviewed resource diary, atomic CSV preview, seasonal work and field scope.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

test('P83 separates operational resources, review and forecasts from billing', async ({
  page,
}) => {
  await page.goto('/fixtures/metering');
  await page.getByLabel('Fixture role').selectOption('admin');
  await expect(
    page.getByRole('heading', { name: 'Operational Resource Diary' }),
  ).toBeVisible();
  await expect(page.getByLabel('Forecast horizon')).toBeVisible();
  await expect(page.getByText('Dated supply scenario')).toBeVisible();
  await page.getByLabel('Scenario supply quantity').fill('200');
  await page.getByLabel('Scenario supply date').fill('2026-12-23');
  await expect(
    page.getByText('Projected stock at 2027-01-17', { exact: false }),
  ).toBeVisible();
  await expect(page.getByText('This is not current stock.')).toBeVisible();
  await expect(
    page.getByText(
      'Reviewed common-resource records are separate from individual utility bills.',
    ),
  ).toBeVisible();

  const csv = page.getByRole('textbox', { name: 'Resource CSV' });
  await csv.fill(
    [
      'source,local_date_time,kind,quantity,unit,reference',
      'Main tank,2026-12-19 09:00,level,600,litre,shift-check',
    ].join('\n'),
  );
  await page.getByRole('button', { name: 'Preview and recheck' }).click();
  await expect(page.getByText('1 ready · 0 errors · 0 saved')).toBeVisible();
  await page.getByRole('button', { name: 'Confirm 1 Rows' }).click();
  await expect(
    page.getByText('Resource import saved. (synthetic, nothing saved)'),
  ).toBeVisible();

  await csv.fill(
    [
      'source,local_date_time,kind,quantity,unit,reference',
      'Main tank,2026-12-19 09:00,level,600,wrong-unit,shift-check',
    ].join('\n'),
  );
  await page.getByRole('button', { name: 'Preview and recheck' }).click();
  await expect(page.getByText('0 ready · 1 errors · 0 saved')).toBeVisible();
  await expect(
    page.getByText(
      'Correct every listed row and preview again. Nothing was saved.',
    ),
  ).toBeVisible();
});

test('P83 field and seasonal views stay keyboard-accessible at phone and desktop sizes', async ({
  page,
}) => {
  await page.goto('/fixtures/metering');
  await page.getByLabel('Fixture role').selectOption('guard');
  await expect(
    page.getByRole('heading', { name: 'Operational Resource Diary' }),
  ).toBeVisible();
  await expect(page.getByText('Edit source or assignment')).not.toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Save Resource Record' }),
  ).toBeVisible();

  await page.getByLabel('Fixture role').selectOption('admin');
  await expect(
    page.getByRole('heading', { name: 'Seasonal Plan' }),
  ).toBeVisible();
  await expect(
    page.locator('p.font-semibold').filter({ hasText: 'Tank clean' }),
  ).toBeVisible();

  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
});
