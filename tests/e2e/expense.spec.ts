// Verify account setup, threshold approval, reversals, vouchers, bank reconciliation,
// petty-cash counts, mobile layout and accessibility.
import AxeBuilder from '@axe-core/playwright';
import { confirmDialogAction, expect, test } from './fixtures';

test('expenses above the threshold wait for approval and posted entries reverse', async ({
  page,
}) => {
  await page.goto('/fixtures/expense');
  const setup = page.getByRole('region', { name: 'Add Account' });
  await setup.getByLabel('Account Name').fill('Main bank');
  await setup.getByLabel('Opening Balance').fill('12.345');
  await setup.getByRole('button', { name: 'Add Account' }).click();
  await expect(setup.getByRole('alert')).toContainText('two decimal places');
  await setup.getByLabel('Opening Balance').fill('100000');
  await setup.getByRole('button', { name: 'Add Account' }).click();
  const balances = page.getByRole('region', { name: 'Balances' });
  await expect(balances).toContainText('Main bank balance: Rs. 100000.00');

  const record = page.getByRole('region', { name: 'Record Expense' });
  await record.getByLabel('Paid To').fill('Lift vendor');
  await record.getByLabel('Amount', { exact: false }).first().fill('60000');
  await record.getByLabel('Payment Mode').selectOption('cash');
  await record.getByRole('button', { name: 'Record Expense' }).click();
  await expect(record.getByRole('alert')).toContainText('cash account');
  await record.getByLabel('Payment Mode').selectOption('bank');
  await record.getByRole('button', { name: 'Record Expense' }).click();
  await expect(
    record.getByRole('status').filter({ hasText: 'Expense' }),
  ).toContainText('committee approval');
  const pending = page.getByRole('region', { name: 'Pending Approval' });
  await expect(pending).toContainText('Pending: Lift vendor');
  await expect(balances).toContainText('Rs. 100000.00');
  await pending.getByRole('button', { name: 'Approve and Post' }).click();
  await confirmDialogAction(page, 'Approve and Post');
  await expect(balances).toContainText('Main bank balance: Rs. 40000.00');

  const book = page.getByRole('region', { name: 'Book' });
  await book.getByRole('button', { name: 'Record Reversal' }).click();
  await confirmDialogAction(page, 'Record Reversal', {
    label: 'Reason (required)',
    value: 'Duplicate bill',
  });
  await expect(book).toContainText('Entry: Reversal of Paid Lift vendor');
  await expect(balances).toContainText('Main bank balance: Rs. 100000.00');

  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
});

test('book entries carry vouchers, statement items match or cancel and petty cash counts show differences', async ({
  page,
}) => {
  await page.goto('/fixtures/expense');
  const setup = page.getByRole('region', { name: 'Add Account' });
  await setup.getByLabel('Account Name').fill('Main bank');
  await setup.getByLabel('Opening Balance').fill('100000');
  await setup.getByRole('button', { name: 'Add Account' }).click();
  const record = page.getByRole('region', { name: 'Record Expense' });
  await record.getByLabel('Paid To').fill('Plumber');
  await record.getByLabel('Amount', { exact: false }).first().fill('1000');
  await record.getByLabel('Payment Mode').selectOption('bank');
  await record.getByRole('button', { name: 'Record Expense' }).click();
  const book = page.getByRole('region', { name: 'Book' });
  await expect(book.getByText(/^Voucher PV\/\d{4}-\d{2}\/1$/)).toBeVisible();

  const reconciliation = page.getByRole('region', { name: 'Reconciliation' });
  await reconciliation.getByLabel('Money').selectOption('out');
  await reconciliation.getByLabel('Amount', { exact: false }).fill('1000');
  await reconciliation.getByLabel('Reference').fill('UTR-1');
  await reconciliation
    .getByRole('button', { name: 'Add Statement Item' })
    .click();
  const items = reconciliation.getByRole('listitem');
  await expect(items.first()).toContainText('Rs. 1000.00: unmatched');
  await items.first().getByRole('button', { name: 'Match' }).click();
  await expect(items.first()).toContainText(/Matched to PV\/\d{4}-\d{2}\/1/);

  await reconciliation.getByLabel('Money').selectOption('in');
  await reconciliation.getByLabel('Amount', { exact: false }).fill('500');
  await reconciliation
    .getByRole('button', { name: 'Add Statement Item' })
    .click();
  await expect(items.nth(1)).toContainText('Rs. 500.00: unmatched');
  await expect(items.nth(1).getByRole('button', { name: 'Match' })).toHaveCount(
    0,
  );
  await items.nth(1).getByRole('button', { name: 'Cancel Item' }).click();
  await confirmDialogAction(page, 'Cancel Item', {
    label: 'Reason for cancelling (required)',
    value: 'Bank error',
  });
  await expect(items.nth(1)).toContainText('Cancelled: Bank error');

  const petty = page.getByRole('region', { name: 'Petty Cash' });
  await petty
    .getByLabel('Custodian')
    .selectOption({ label: 'Synthetic Guard' });
  await petty.getByRole('button', { name: 'Set Custodian' }).click();
  await expect(petty).toContainText('Custodian: Synthetic Guard');
  await petty.getByLabel('Cash Counted').fill('4880');
  await petty.getByRole('button', { name: 'Record Count' }).click();
  await expect(petty.getByRole('listitem').first()).toHaveText(
    'Count (routine): Rs. 120.00 short',
  );
  await petty
    .getByLabel('Custodian')
    .selectOption({ label: 'Synthetic Resident' });
  await petty.getByLabel('Handover Count').fill('5000');
  await petty.getByRole('button', { name: 'Change Custodian' }).click();
  await expect(petty).toContainText('Custodian: Synthetic Resident');
  await expect(petty.getByRole('listitem').first()).toHaveText(
    'Count (handover): Matches the book',
  );

  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
});

test('P41 audit warning and AGM draft forms stay usable on phones', async ({
  page,
}) => {
  await page.goto('/fixtures/expense');
  const p41 = page.getByRole('region', { name: 'P41 Audit and AGM' });
  await p41.getByRole('checkbox', { name: /I Understand the Warning/ }).check();
  await p41.getByRole('button', { name: 'Acknowledge and Continue' }).click();
  await expect(p41.getByRole('status')).toContainText('Warning acknowledged.');

  await p41.getByText('Audit Year', { exact: true }).click();
  const auditYear = p41
    .locator('details')
    .filter({ hasText: 'Audit Year' })
    .first();
  await auditYear.getByLabel('Auditor Name').fill('Synthetic Auditor');
  await auditYear.getByLabel('Firm').fill('Synthetic Firm');
  await auditYear.getByLabel('Appointment Date').fill('2026-04-20');
  await auditYear
    .getByLabel('Appointment Decision Reference')
    .fill('AGM/2026/1');
  await auditYear.getByRole('button', { name: 'Start Audit Year' }).click();
  await expect(auditYear.getByRole('status')).toContainText('Audit year saved');

  await p41.getByRole('button', { name: /Add written section/ }).click();
  await p41.getByLabel('Title (required)').fill('Treasurer note');
  await p41.getByLabel('Text (required)').fill('Synthetic AGM draft text.');
  await p41.getByRole('button', { name: 'Create AGM Draft' }).click();
  await expect(
    p41.getByRole('status').filter({ hasText: 'AGM Draft' }),
  ).toContainText('AGM draft saved');

  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
});

test('P77 maintenance comparison stays exact and read-only before approval', async ({
  page,
}) => {
  await page.goto('/fixtures/expense-categories');
  const comparison = page.getByRole('region', {
    name: 'Save a Maintenance Comparison',
  });
  await comparison.getByLabel('Comparison Name').fill('Equal test');
  await comparison.getByRole('checkbox', { name: 'January' }).check();
  await comparison.getByRole('checkbox', { name: 'Maintenance' }).check();
  await comparison.getByLabel('Total charge pool').fill('1200');
  await expect(
    comparison.getByRole('button', { name: 'Save Comparison' }),
  ).toBeEnabled();
  await expect(comparison).toContainText(
    'Fixed custom and percentage inputs are never silently changed',
  );
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
});

test('P42 category, mapping and savings controls stay usable on phones', async ({
  page,
}) => {
  await page.goto('/fixtures/expense-categories');
  const category = page.getByRole('region', {
    name: 'Category reporting details',
  });
  await category.getByLabel('Reporting Group').fill('Maintenance');
  await category.getByLabel('Owner').selectOption({
    label: 'Synthetic Committee',
  });
  await category
    .getByRole('button', { name: 'Save Reporting Details' })
    .click();
  await expect(category.getByRole('status')).toContainText(
    'Category details saved',
  );

  const mapping = page.getByRole('region', { name: 'Vendor mapping' });
  await mapping.getByRole('button', { name: 'Confirm Mapping' }).click();
  await expect(mapping.getByRole('status')).toContainText(
    'Payee mapped to vendor',
  );

  const savings = page.getByRole('region', { name: 'Savings controls' });
  await savings.getByRole('button', { name: 'Save Initiative' }).click();
  await expect(
    savings.getByRole('status').filter({ hasText: 'Savings initiative' }),
  ).toContainText('Savings initiative saved');
  await savings.getByLabel('Status').selectOption('approved');
  await savings.getByRole('button', { name: 'Change Status' }).click();
  await expect(
    savings.getByRole('status').filter({ hasText: 'Savings status' }),
  ).toContainText('Savings status changed');
  await savings.getByLabel('Realised Saving').fill('250');
  await savings.getByLabel('Evidence Note').fill('Synthetic invoice saving');
  await savings
    .getByLabel('Source Record (Optional)')
    .selectOption('entry:00000000-0000-4000-8000-000000000106');
  await savings.getByRole('button', { name: 'Add Evidence' }).click();
  await expect(
    savings.getByRole('status').filter({ hasText: 'Savings evidence' }),
  ).toContainText('Savings evidence added');

  const budget = page.getByRole('region', { name: 'Budget controls' });
  await budget.getByRole('button', { name: 'Save Draft' }).click();
  await expect(
    budget.getByRole('status').filter({ hasText: 'Budget draft' }),
  ).toContainText('Budget draft saved');
  const approvalForm = budget
    .getByRole('button', { name: 'Approve Budget' })
    .locator('xpath=ancestor::form');
  await approvalForm.getByRole('button', { name: 'Approve Budget' }).click();
  await confirmDialogAction(page, 'Approve Budget');
  await expect(
    approvalForm.getByRole('status').filter({ hasText: 'Budget approved' }),
  ).toContainText('Budget approved');
  const changeForm = budget
    .getByRole('button', { name: 'Record Change' })
    .locator('xpath=ancestor::form');
  await changeForm.getByLabel('Amount').fill('2500');
  await changeForm.getByLabel('Reason').fill('Approved repair allocation');
  await changeForm.getByRole('button', { name: 'Record Change' }).click();
  await expect(
    changeForm.getByRole('status').filter({ hasText: 'Budget change' }),
  ).toContainText('Budget change recorded');
  const settingsForm = budget
    .getByRole('button', { name: 'Save Budget Settings' })
    .locator('xpath=ancestor::form');
  await settingsForm
    .getByLabel('Cash-flow Forecast')
    .selectOption('average_3_months');
  await settingsForm
    .getByRole('button', { name: 'Save Budget Settings' })
    .click();
  await expect(
    settingsForm.getByRole('status').filter({ hasText: 'Budget Settings' }),
  ).toContainText('Budget settings saved');
  const warnings = budget.getByRole('region', {
    name: 'Budget warning summary',
  });
  await expect(warnings).toContainText('Watch');
  await expect(warnings).toContainText('Over Plan');
  await expect(warnings).toContainText('Estimate');
  await expect(warnings).toContainText('Projected overrun');

  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
});

test('fund opening requires acknowledgement and stays within the Accounts total', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto('/fixtures/expense');
  const funds = page.getByRole('region', { name: 'Funds' });
  await funds.getByLabel('Fund Name').fill('Major Repairs');
  await funds.getByRole('button', { name: 'Add Fund' }).click();
  const activate = funds.getByRole('button', {
    name: 'Activate Fund Tracking',
  });
  await expect(activate).toBeDisabled();
  await funds.getByLabel('Major Repairs').fill('100000.01');
  const acknowledgement = funds.getByRole('checkbox', {
    name: /Fund tracking allocates the existing Accounts total/,
  });
  await acknowledgement.locator('..').click();
  await expect(acknowledgement).toBeChecked();
  await expect(activate).toBeDisabled();
  await funds.getByLabel('Major Repairs').fill('40000');
  await expect(activate).toBeEnabled();
  await activate.click();
  await expect(funds).toContainText('Fund tracking is active.');
  const reconciliation = funds.getByRole('region', {
    name: 'Fund Reconciliation Controls',
  });
  await reconciliation.getByLabel('Target Amount (Optional)').fill('200000');
  await reconciliation.getByLabel('Target Date (Optional)').fill('2027-03-31');
  await reconciliation.getByRole('button', { name: 'Save Target' }).click();
  await expect(reconciliation.getByRole('status')).toContainText(
    'Fund target saved',
  );
  await reconciliation.getByLabel('Statement Closing Balance').fill('100000');
  await reconciliation
    .getByRole('button', { name: 'Save Statement Balance' })
    .click();
  await expect(
    reconciliation.getByRole('status').filter({
      hasText: 'Statement balance',
    }),
  ).toContainText('Statement balance saved');
  const suggestion = funds.getByRole('checkbox', { name: /RV\// });
  await suggestion.locator('..').click();
  await expect(suggestion).toBeChecked();
  await funds
    .getByRole('button', { name: 'Confirm Selected Suggestions' })
    .click();
  await expect(funds).toContainText('Confirmed allocation: Major Repairs');
  const allocationCorrection = funds.getByRole('region', {
    name: 'Allocation Correction',
  });
  await allocationCorrection.getByLabel('Major Repairs').fill('30000');
  await allocationCorrection
    .getByLabel('Reason')
    .fill('Bank reconciliation corrected');
  await allocationCorrection
    .getByRole('button', { name: 'Save Correction' })
    .click();
  await expect(allocationCorrection.getByRole('status')).toContainText(
    'Fund allocation corrected.',
  );
  await funds.getByRole('button', { name: 'Simulate Opening Review' }).click();
  const openingReview = funds.getByRole('region', { name: 'Opening Review' });
  await expect(openingReview).toContainText('Opening Needs Review');
  await openingReview.getByLabel('Major Repairs').fill('45000');
  await openingReview.getByLabel('Reason').fill('Opening reviewed after entry');
  await openingReview
    .getByRole('button', { name: 'Re-confirm Opening' })
    .click();
  await expect(openingReview).toHaveCount(0);

  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
});

test('own-account transfers pair and reverse without becoming income or expense', async ({
  page,
}) => {
  await page.goto('/fixtures/expense');
  const setup = page.getByRole('region', { name: 'Add Account' });
  await setup.getByLabel('Account Name').fill('Main bank');
  await setup.getByLabel('Opening Balance').fill('100000');
  await setup.getByRole('button', { name: 'Add Account' }).click();
  await setup.getByLabel('Account Name').fill('Fixed deposit');
  await setup.getByLabel('Account Type').selectOption('deposit');
  await setup.getByLabel('Opening Balance').fill('0');
  await setup.getByRole('button', { name: 'Add Account' }).click();

  const transfer = page.getByRole('region', { name: 'Transfer' });
  await transfer
    .getByLabel('From Account')
    .selectOption({ label: 'Main bank (Bank)' });
  await transfer
    .getByLabel('To Account')
    .selectOption({ label: 'Fixed deposit (Deposit)' });
  await transfer.getByLabel('Amount', { exact: false }).fill('25000');
  await transfer.getByRole('button', { name: 'Record Transfer' }).click();
  await expect(transfer).toContainText('Main bank to Fixed deposit');

  const balances = page.getByRole('region', { name: 'Balances' });
  await expect(balances).toContainText('Main bank balance: Rs. 75000.00');
  await expect(balances).toContainText('Fixed deposit balance: Rs. 25000.00');
  await transfer.getByLabel('Reason').fill('Deposit cancelled');
  await transfer
    .getByRole('button', { name: 'Reverse Both Transfer Entries' })
    .click();
  await expect(balances).toContainText('Main bank balance: Rs. 100000.00');
  await expect(balances).toContainText('Fixed deposit balance: Rs. 0.00');

  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
});
