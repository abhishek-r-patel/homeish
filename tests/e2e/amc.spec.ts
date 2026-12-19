// Verify AMC contract validation, preserved renewals, visit corrections and accessibility.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';
test('administrators configure ordered AMC expiry windows', async ({
  page,
}) => {
  await page.goto('/fixtures/amc');
  const settings = page.getByRole('region', { name: 'AMC expiry settings' });
  const dueSoon = settings.getByLabel('Due Soon Window (Days)');
  const urgent = settings.getByLabel('Urgent Window (Days)');
  await expect(dueSoon).toHaveValue('60');
  await expect(urgent).toHaveValue('30');
  await dueSoon.fill('30');
  await urgent.fill('30');
  await settings.getByRole('button', { name: 'Save Settings' }).click();
  await expect(settings.getByRole('alert')).toContainText(
    'Urgent must be shorter than Due Soon.',
  );
  await dueSoon.fill('60');
  await urgent.fill('15');
  await settings.getByRole('button', { name: 'Save Settings' }).click();
  await expect(settings.getByRole('status')).toContainText(
    'AMC expiry windows saved.',
  );
});

test('administrators schedule AMC services from the last visit', async ({
  page,
}) => {
  await page.goto('/fixtures/amc');
  const form = page.getByRole('region', { name: 'New contract' });
  await form.getByLabel('Asset / Service Label').fill('Pump');
  await form.getByLabel('Vendor Name').fill('Fixture vendor');
  await form.getByLabel('Vendor Contact').fill('Fixture contact');
  await form.getByLabel('Service Visit Frequency').fill('Quarterly');
  await form.getByLabel('Contract End').fill('2099-01-01');
  await form.getByRole('button', { name: 'Add AMC Contract' }).click();
  const contract = page.getByRole('region', { name: 'Original history' });
  await expect(contract).toContainText('Next service: Unscheduled');

  await contract.getByLabel('AMC Type').selectOption('comprehensive');
  await contract.getByLabel('Asset Type').selectOption({ label: 'Pump' });
  await contract.getByLabel('Services per Year (Optional)').fill('4');
  await contract.getByRole('button', { name: 'Save Service Schedule' }).click();
  await expect(contract).toContainText('Services per year: 4');
  await expect(contract).toContainText('Next service: Unscheduled');

  await contract.getByLabel('Visit Summary').fill('Inspection');
  await contract.getByLabel('Technician Name').fill('Fixture technician');
  await contract.getByRole('button', { name: 'Add Service Visit' }).click();
  await expect(contract).toContainText(/Next service: \d{4}-\d{2}-\d{2}/);
});

test('administrators renew AMC contracts without losing original visits', async ({
  page,
}) => {
  await page.goto('/fixtures/amc');
  const form = page.getByRole('region', { name: 'New contract' });
  await form.getByLabel('Asset / Service Label').fill('Lift');
  await form.getByLabel('Vendor Name').fill('Fixture vendor');
  await form.getByLabel('Vendor Contact').fill('Fixture contact');
  await form.getByLabel('Service Visit Frequency').fill('Quarterly');
  await form.getByLabel('Contract End').fill('2000-01-01');
  await form.getByRole('button', { name: 'Add AMC Contract' }).click();
  await expect(form.getByRole('alert')).toContainText('must not precede');
  await form.getByLabel('Contract End').fill('2099-01-01');
  await form.getByRole('button', { name: 'Add AMC Contract' }).click();
  const old = page.getByRole('region', { name: 'Original history' });
  await old.getByLabel('Visit Summary').fill('Inspection');
  await old.getByLabel('Technician Name').fill('Fixture technician');
  await old.getByRole('button', { name: 'Add Service Visit' }).click();
  await expect(
    old.getByText('Visit: Inspection', { exact: true }),
  ).toBeVisible();
  await old.getByLabel('Visit Summary').first().fill('Corrected inspection');
  await old.getByRole('button', { name: 'Save Visit Correction' }).click();
  await expect(
    old.getByText('Visit: Corrected inspection', { exact: true }),
  ).toBeVisible();
  await old.getByLabel('Contract End').fill('2100-01-01');
  await old.getByRole('button', { name: 'Create Successor Contract' }).click();
  await expect(
    page.getByText('Contract history count: 2', { exact: true }),
  ).toBeVisible();
  await expect(
    old.getByText('Visit: Corrected inspection', { exact: true }),
  ).toBeVisible();
  await expect(
    old.getByText('Contract ending 2099-01-01', { exact: true }),
  ).toBeVisible();
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    // Next.js streams the title after the body, so a dev-server refresh can briefly leave none.
    await expect(page).toHaveTitle(/\S/);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
});

test('administrators preview and confirm fixed multi-asset service dates', async ({
  page,
}) => {
  await page.goto('/fixtures/amc');
  await page.setViewportSize({ width: 390, height: 900 });
  const form = page.getByRole('region', { name: 'New contract' });
  await form.getByLabel('Asset / Service Label').fill('Lift A');
  await form.getByLabel('Vendor Name').fill('Fixture vendor');
  await form.getByLabel('Vendor Contact').fill('Fixture contact');
  await form.getByLabel('Service Visit Frequency').fill('Monthly');
  await form.getByLabel('Contract End').fill('2099-01-01');
  await form.getByRole('button', { name: 'Add AMC Contract' }).click();
  const contract = page.getByRole('region', { name: 'Original history' });
  await contract.getByLabel('First service due').fill('2027-01-15');
  await contract.getByLabel('Services per year', { exact: true }).fill('4');
  await contract.getByLabel('Notice days').fill('30');
  await contract.getByRole('button', { name: 'Preview fixed dates' }).click();
  await expect(contract.getByText('Proposed fixed dates')).toBeVisible();
  await contract.getByText('Synthetic Lift', { exact: true }).click();
  await contract.getByRole('button', { name: 'Confirm fixed plan' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Confirm fixed plan' })
    .click();
  await expect(
    contract.getByText('This contract uses confirmed fixed service dates.'),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
