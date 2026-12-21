// Exercise class scheduling, seats, private agreements and deposit boundaries.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

test('venue programmes show live seats and resident guardian controls', async ({
  page,
}) => {
  await page.goto('/fixtures/amenity');
  await expect(
    page.getByRole('heading', { name: 'Classes and Venue Hire' }),
  ).toBeVisible();
  await expect(page.getByText('4 / 12 seats remaining')).toBeVisible();
  await page.getByLabel('Guardian-confirmed dependant seats').fill('1');
  await page
    .getByLabel('I confirm guardianship for each dependant seat')
    .check();
  await page.getByRole('button', { name: 'Enrol Seats' }).click();
  await expect(
    page.getByText('Facility action saved in the synthetic fixture.'),
  ).toBeVisible();
});

test('venue agreements and organiser money stay separate and accessible', async ({
  page,
}) => {
  await page.goto('/fixtures/amenity');
  await page.getByLabel('Venue fixture role').selectOption('admin');
  await expect(
    page.getByText('December batch', { exact: true }).first(),
  ).toBeVisible();
  await page.getByText('Add Hire Agreement', { exact: true }).click();
  await page.getByLabel('Agreement title').fill('Monthly dance class');
  await page.getByLabel('Starts on').fill('2026-12-01');
  await page.getByLabel('Ends on').fill('2026-12-31');
  await page.getByLabel('Rate in paise').fill('50000');
  await page.getByLabel('Agreement terms').fill('Documented dance hire terms.');
  await page.getByRole('button', { name: 'Save Hire Agreement' }).click();
  await expect(
    page.getByText('Facility action saved in the synthetic fixture.'),
  ).toBeVisible();
  await expect(page.getByText('Venue Statements and Money')).toBeVisible();
  await expect(page.getByText('External deposit')).toHaveCount(1);
  await page.getByText('Change session', { exact: true }).click();
  await page.getByLabel('Change (required)').selectOption('delivered');
  await page.getByLabel('Delivered minutes (for delivered)').fill('90');
  await page.getByRole('button', { name: 'Save Session Change' }).click();
  await expect(
    page.getByText('Facility action saved in the synthetic fixture.').last(),
  ).toBeVisible();
  const previewForm = page
    .getByRole('button', { name: 'Preview Venue Statement' })
    .locator('xpath=ancestor::form');
  await previewForm.getByLabel('Agreement (required)').selectOption({
    label: 'Evening yoga hire',
  });
  await previewForm.getByLabel('Month starting (required)').fill('2099-12-01');
  await previewForm
    .getByRole('button', { name: 'Preview Venue Statement' })
    .click();
  await expect(page.getByText('Amount due: 50000 paise')).toBeVisible();
  await page.getByText('Statement disputes', { exact: true }).click();
  await expect(page.getByLabel('Disputed amount in paise')).toBeVisible();
  await expect(page.getByLabel('Decision')).toBeVisible();

  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
});
