// Verify P52 parking condition controls and aggregate-only manager summaries.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

test('parking summaries remain aggregate-only and conditions are versioned', async ({
  page,
}) => {
  await page.goto('/fixtures/parking');
  await page.getByLabel('Fixture role').selectOption('admin');

  await expect(
    page.getByRole('heading', { name: 'Parking Summary' }),
  ).toBeVisible();
  await expect(
    page.getByRole('term').filter({ hasText: 'Needs Attention' }),
  ).toBeVisible();
  await expect(
    page.getByText(
      'This summary shows counts only. Vehicle numbers and resident details are not included.',
    ),
  ).toBeVisible();

  const conditionDetails = page
    .locator('details')
    .filter({ hasText: 'Set condition for slot B1-14' })
    .first();
  await conditionDetails.getByText('Set condition for slot B1-14').click();
  const condition = conditionDetails.getByLabel('Slot Condition');
  await condition.selectOption('out_of_service');
  await page
    .getByRole('button', { name: 'Save condition for slot B1-14' })
    .click();
  await expect(page.getByText('Slot condition saved.')).toBeVisible();

  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    // Next.js can stream the document title after the fixture body.
    await expect(page).toHaveTitle('Homeish');
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
});

test('resident controls hide Directory vehicles and Visitor passes independently', async ({
  page,
}) => {
  await page.goto('/fixtures/parking');
  const mySlots = page.getByRole('region', { name: 'My Slots' });
  await expect(
    mySlots.getByText('MH01AB1234 · Car · uses this slot', { exact: true }),
  ).toBeVisible();

  await page.getByLabel('Fixture scenario').selectOption('directory_off');
  await expect(mySlots.getByText('MH01AB1234')).toHaveCount(0);
  await expect(
    mySlots.getByRole('button', { name: 'Stop Using Slot for MH01AB1234' }),
  ).toHaveCount(0);

  await page.getByLabel('Fixture scenario').selectOption('visitor_off');
  await expect(
    page.getByText('Visitor Passes Are Not Available', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Create Visitor Pass' }),
  ).toHaveCount(0);
  await expect(
    mySlots.getByText('MH01AB1234 · Car · uses this slot', { exact: true }),
  ).toBeVisible();
});

test('admin can explain a FIFO skip and release an allocation', async ({
  page,
}) => {
  await page.goto('/fixtures/parking');
  await page.getByLabel('Fixture role').selectOption('admin');
  const slot = page.locator('li').filter({
    hasText: 'Slot B1-15 · EV (Electric Car)',
  });
  await slot
    .locator('summary')
    .filter({ hasText: 'Allocate Slot B1-15' })
    .click();
  await slot
    .getByLabel('Reason for Skipping the Waitlist (Only If Not the Next Unit)')
    .fill('Temporary EV need confirmed by the admin.');
  await slot.getByLabel('Unit (required)', { exact: true }).selectOption({
    label: 'Unit A-101',
  });
  await slot.getByRole('button', { name: 'Allocate Slot B1-15' }).click();
  await expect(
    page.getByText('Slot allocated. (synthetic, nothing saved)'),
  ).toBeVisible();

  await page
    .getByRole('button', { name: 'End Allocation of Slot B1-14' })
    .click();
  const dialog = page.getByRole('dialog');
  await expect(
    dialog.getByText("End unit A-101's allocation of slot B1-14?"),
  ).toBeVisible();
  await dialog
    .getByRole('button', { name: 'End Allocation of Slot B1-14' })
    .click();
  await expect(
    page.getByText('Allocation ended. (synthetic, nothing saved)'),
  ).toBeVisible();
});

test('guard search works while Visitor-linked passes are disabled', async ({
  page,
}) => {
  await page.goto('/fixtures/parking');
  await page.getByLabel('Fixture role').selectOption('guard');
  await page.getByLabel('Slot or Vehicle Number').fill('MH01AB1234');
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(page.getByText('Unit A-101 · Slot B1-14 (Car)')).toBeVisible();

  await page.getByLabel('Fixture scenario').selectOption('visitor_off');
  await expect(
    page.getByText('The Visitors module is turned off for this society.'),
  ).toBeVisible();
  await expect(page.getByText('Ravi Kumar')).toHaveCount(0);
});
