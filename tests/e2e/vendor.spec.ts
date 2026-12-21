// Verify vendor PAN privacy, warning-only blacklist behavior and the P47 registers.
import { expect, test } from './fixtures';

const blacklistedVendorId = 'fad55fc3-0751-4b79-86c1-5b3e25942392';

test('vendor PAN is visible only to an administrator', async ({ page }) => {
  await page.goto('/fixtures/vendor');
  await page.getByLabel('Fixture screen').selectOption('vendor');
  await expect(page.getByText('ABCDE1234F', { exact: true })).toBeVisible();

  await page.getByLabel('Fixture role').selectOption('committee');
  await expect(page.getByText('ABCDE1234F', { exact: true })).toHaveCount(0);
});

test('vendor registers show contracts, checks, work orders and bills owed', async ({
  page,
}) => {
  await page.goto('/fixtures/vendor');
  const summary = page.getByRole('region', { name: 'Vendor Summary' });
  await expect(summary.getByText('Bills Owed', { exact: true })).toBeVisible();
  await expect(
    summary.getByRole('link', { name: /Renewals Due/ }),
  ).toHaveAttribute('href', '#contracts');

  const contracts = page.locator('#contracts');
  await expect(
    contracts.getByRole('paragraph').filter({
      hasText: /^Security staff, 4 guards$/,
    }),
  ).toBeVisible();
  await expect(contracts.getByText(/Urgent$/)).toBeVisible();
  await expect(
    page.getByText(
      'Monthly staff-day checks. Record only; creates no bill or payment.',
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    page.locator('#work-orders').getByText(/Delay: —$/),
  ).toBeVisible();

  const bills = page.locator('#bills');
  await expect(bills.getByText(/Partly Paid$/).first()).toBeVisible();
  await expect(bills.getByText(/Overdue$/).first()).toBeVisible();
  await expect(
    bills.getByText('Unlinked – not counted: Linked to the wrong bill.', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    bills.getByText('Reversed – not counted', { exact: true }),
  ).toBeVisible();

  await contracts.getByText('Add a Contract', { exact: true }).click();
  const addForm = contracts.locator('details[open]');
  await addForm.getByLabel('Vendor').selectOption({ index: 1 });
  await addForm.getByLabel('Scope').fill('Garden upkeep');
  await addForm.getByLabel('End Date').fill('2027-11-19');
  await addForm.getByLabel('Annual Value').fill('60000');
  await addForm.getByLabel('Payment Frequency').selectOption('monthly');
  await addForm.getByRole('button', { name: 'Add Contract' }).click();
  await expect(
    page.getByText('Contract saved. (synthetic, nothing saved)', {
      exact: true,
    }),
  ).toBeVisible();
});

test('order evidence, invoice review and supplier review stay separate', async ({
  page,
}) => {
  await page.goto('/fixtures/vendor');
  const workOrders = page.locator('#work-orders');
  await expect(
    workOrders.getByText('No draft lines have been saved yet.', {
      exact: true,
    }),
  ).toBeVisible();
  await workOrders
    .getByText('Edit and Confirm Order Lines', { exact: true })
    .click();
  await expect(workOrders.getByLabel(/Quantity \(thousandths\)/)).toBeVisible();

  const bills = page.locator('#bills');
  await expect(bills.getByText('Order-to-Invoice Check').first()).toBeVisible();
  await bills.getByText('Allocate Invoice', { exact: true }).first().click();
  await expect(
    bills.getByRole('button', { name: 'Preview Complete Split' }).first(),
  ).toBeVisible();
  await expect(
    page.getByText('Supplier Review', { exact: true }),
  ).toBeVisible();

  await page.getByLabel('Fixture role').selectOption('committee');
  await expect(
    page.getByText('Edit and Confirm Order Lines', { exact: true }),
  ).toHaveCount(0);
  await expect(page.getByText('Allocate Invoice', { exact: true })).toHaveCount(
    0,
  );
});

test('committee members read vendor registers without write controls', async ({
  page,
}) => {
  await page.goto('/fixtures/vendor');
  await page.getByLabel('Fixture role').selectOption('committee');
  await expect(
    page
      .locator('#contracts')
      .getByRole('paragraph')
      .filter({ hasText: /^Security staff, 4 guards$/ }),
  ).toBeVisible();
  for (const label of [
    'Add a Contract',
    'Add an Agency Check',
    'Issue a Work Order',
    'Add a Bill',
  ])
    await expect(page.getByText(label, { exact: true })).toHaveCount(0);
});

test('a failed register load shows a retry panel and keeps the other views', async ({
  page,
}) => {
  await page.goto('/fixtures/vendor');
  await page.getByLabel('Fixture scenario').selectOption('register_error');
  const contracts = page.locator('#contracts');
  await expect(contracts.getByRole('link', { name: 'Retry' })).toBeVisible();
  await expect(
    page.locator('#bills').getByText('INV-1042', { exact: false }).first(),
  ).toBeVisible();
});

test('a blacklisted vendor can still be quoted after its warning', async ({
  page,
}) => {
  await page.goto('/fixtures/vendor');
  await page.getByLabel('Fixture screen').selectOption('request');
  await page.getByLabel('Fixture scenario').selectOption('draft_rule_unmet');
  await page.getByLabel('Vendor').selectOption(blacklistedVendorId);

  await expect(
    page.getByText(
      'This quote can still be added, but review the blacklist reason before continuing.',
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    page.getByText('Repeated missed appointments.', { exact: true }),
  ).toBeVisible();

  const addQuote = page.getByRole('button', { name: 'Add Quote' });
  await expect(addQuote).toBeEnabled();
  await page.getByLabel('Quoted Amount').fill('1400');
  await addQuote.click();
  await expect(
    page.getByText('Quote added. (synthetic, nothing saved)', { exact: true }),
  ).toBeVisible();
});

test('required rejection reason lives in the confirmation dialog', async ({
  page,
}) => {
  await page.goto('/fixtures/vendor');
  await page.getByLabel('Fixture screen').selectOption('request');
  await page.getByRole('button', { name: 'Reject', exact: true }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Reject' })).toBeVisible();
  await expect(
    dialog.getByLabel('Reason for rejecting (required)'),
  ).toBeVisible();
  const confirm = dialog.getByRole('button', { name: 'Reject', exact: true });
  await expect(confirm).toBeDisabled();
  await dialog
    .getByLabel('Reason for rejecting (required)')
    .fill('Missing one quoted comparison.');
  await expect(confirm).toBeEnabled();
  await confirm.click();

  await expect(page.getByText(/Request rejected\./)).toBeVisible();
});

test('purchase approval uses a primary confirmation action', async ({
  page,
}) => {
  await page.goto('/fixtures/vendor');
  await page.getByLabel('Fixture role').selectOption('committee');
  await page.getByLabel('Fixture screen').selectOption('request');
  await page.getByRole('button', { name: 'Approve', exact: true }).click();

  const dialog = page.getByRole('dialog');
  const confirm = dialog.getByRole('button', { name: 'Approve', exact: true });
  await expect(confirm).toHaveClass(/bg-brand/);
  await expect(confirm).not.toHaveClass(/bg-danger/);
  await confirm.click();
  await expect(page.getByText(/Approval recorded\./)).toBeVisible();
});

test('quote and document actions use row menus', async ({ page }) => {
  await page.goto('/fixtures/vendor');
  await page.getByLabel('Fixture screen').selectOption('request');
  await page.getByLabel('Fixture scenario').selectOption('draft_rule_unmet');
  await page
    .getByRole('button', { name: 'Actions for Volt Electricals' })
    .click();
  await page.getByRole('menuitem', { name: 'Select Volt Electricals' }).click();
  await expect(page.getByText(/Quote selected\./)).toBeVisible();

  await page.getByLabel('Fixture screen').selectOption('vendor');
  await page.getByRole('button', { name: 'Actions for Trade licence' }).click();
  await page.getByRole('menuitem', { name: 'Archive Trade licence' }).click();
  const confirmDialog = page.getByRole('dialog');
  await confirmDialog
    .getByRole('button', { name: 'Archive Trade licence' })
    .click();
  await expect(page.getByText(/Document archived\./)).toBeVisible();
});
