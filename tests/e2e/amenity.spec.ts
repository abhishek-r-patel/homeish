// Verify rules acknowledgement, immutable fee snapshots and full-credit cancellation controls.
import AxeBuilder from '@axe-core/playwright';
import { confirmDialogAction, expect, test } from './fixtures';
test('amenity bookings retain accepted rules and fees when an administrator changes the schedule', async ({
  page,
}) => {
  await page.goto('/fixtures/amenity');
  const definition = page.getByRole('region', { name: 'Amenity definition' });
  await definition.getByLabel('Amenity Name').fill('Hall');
  await definition.getByLabel('Maximum Guests per Booking').fill('4');
  await definition.getByLabel('Fee per booking').fill('123.45');
  await definition
    .getByLabel('Refundable Deposit in Rupees (0 to Turn Off)')
    .fill('500');
  await definition
    .getByLabel('Require the Full Deposit Before Confirmation')
    .check();
  await definition
    .getByLabel('Amenity Rules', { exact: true })
    .fill('No shoes');
  await definition
    .getByRole('button', { name: 'Add Amenity', exact: true })
    .click();
  const resident = page.getByRole('region', { name: 'Resident booking' });
  await resident.getByLabel('Guest Count').fill('2');
  await resident
    .getByRole('button', { name: 'Confirm Exclusive Booking' })
    .click();
  await expect(
    page.getByText('Ledger entries: 0', { exact: true }),
  ).toBeVisible();
  await resident.getByLabel('I Acknowledge the Current Amenity Rules').check();
  await resident
    .getByRole('button', { name: 'Confirm Exclusive Booking' })
    .click();
  await expect(
    page.getByText('Status: confirmed', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('Ledger balance: Rs. 123.45', { exact: true }),
  ).toBeVisible();
  await definition.getByLabel('Fee per booking').fill('0');
  await definition
    .getByLabel('Amenity Rules', { exact: true })
    .fill('New rules');
  await definition.getByLabel('Slot End (Society Local Time)').fill('11:00');
  await definition
    .getByRole('button', { name: 'Save Amenity', exact: true })
    .click();
  await expect(
    page.getByText('Snapshot fee: Rs. 123.45', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('Accepted rules: No shoes', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('Snapshot time: 09:00 to 10:00', { exact: true }),
  ).toBeVisible();
  const adminCancel = page.getByRole('region', {
    name: 'Administrator cancellation',
  });
  await adminCancel
    .getByRole('button', { name: 'Cancel Booking', exact: true })
    .click();
  await confirmDialogAction(page, 'Cancel Booking', {
    label: 'Administrator cancellation reason (required)',
    value: 'Maintenance closure',
  });
  await expect(
    page.getByText('Status: cancelled', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('Ledger entries: 2', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('Ledger balance: Rs. 0.00', { exact: true }),
  ).toBeVisible();
  await expect(
    resident.getByLabel('I Acknowledge the Current Amenity Rules'),
  ).not.toBeChecked();
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
});

test('P52 calendar and facility controls preserve privacy and source boundaries', async ({
  page,
}) => {
  await page.goto('/fixtures/amenity');

  await expect(
    page.getByText('Synthetic Resident', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('Occupied; identity is not available in this calendar.'),
  ).toBeVisible();
  await expect(
    page.getByText(
      'Data-integrity warning: this booking overlaps another confirmed booking. Existing booking rules were not changed.',
    ),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Previous Month' }),
  ).toHaveAttribute('href', '/fixtures/amenity?month=2026-10');

  await page
    .getByLabel('Resident Calendar Identity')
    .selectOption('booker_name_and_unit');
  await page
    .getByRole('button', { name: 'Save Amenity Calendar Visibility' })
    .click();
  await expect(page.getByText(/Calendar visibility saved:/)).toBeVisible();
  await page
    .getByLabel('Booking Confirmation When a Deposit Is Configured')
    .selectOption('immediate');
  await page
    .getByRole('button', { name: 'Save Deposit Confirmation Policy' })
    .click();
  await expect(
    page.getByText('Amenity deposit confirmation policy saved.'),
  ).toBeVisible();

  await page
    .getByLabel('Existing Source')
    .selectOption(`asset:${'9a696d6f-774c-41d1-ae47-6254d4a8f4cf'}`);
  await page.getByLabel('Activity').selectOption('issue');
  await page.getByLabel('Event Time').fill('2026-11-22T10:00');
  await page.getByRole('button', { name: 'Record Facility Activity' }).click();
  await expect(page.getByText('Facility activity recorded.')).toBeVisible();

  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
});

test('P82 shared capacity, repeat, watch and operations controls stay usable on phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/fixtures/amenity');
  await expect(page.getByText('Shared Capacity and Access')).toBeVisible();
  await expect(page.getByText('Repeated Facility Dates')).toBeVisible();
  await expect(page.getByText('Requests and Availability')).toBeVisible();
  await expect(page.getByText('Equipment and Condition')).toBeVisible();
  const replacement = page.getByRole('region', {
    name: 'Equipment replacement work',
  });
  await replacement
    .getByLabel('Equivalent equipment')
    .selectOption({ label: 'Folding chairs' });
  await replacement
    .getByRole('button', { name: 'Offer Equivalent Equipment' })
    .click();
  await expect(
    page.getByText('Equivalent equipment offered in the synthetic fixture.'),
  ).toBeVisible();
  await page.getByLabel('Equipment replacement role').selectOption('resident');
  await replacement.getByRole('button', { name: 'Accept Replacement' }).click();
  await expect(
    page.getByText('Equivalent equipment accepted in the synthetic fixture.'),
  ).toBeVisible();
  await expect(
    page.getByLabel('One date per line, or separated by commas'),
  ).toBeVisible();
  await page.getByText('Hall · shared', { exact: true }).click();
  await expect(page.getByLabel('Whole-space parent')).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
