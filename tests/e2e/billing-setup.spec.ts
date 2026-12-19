// Check synthetic billing setup interactions, role visibility and phone accessibility.
import AxeBuilder from '@axe-core/playwright';
import { confirmDialogAction, expect, test } from './fixtures';

test('billing setup fits phones and remains accessible through charge editing', async ({
  page,
}) => {
  await page.goto('/fixtures/billing');
  await expect(
    page.getByRole('heading', { name: 'Billing Setup', exact: true }),
  ).toBeVisible();
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
  await page
    .getByRole('button', { name: 'Add Charge Type', exact: true })
    .click();
  const dialog = page.getByRole('dialog', {
    name: 'Add Charge Type',
    exact: true,
  });
  await page.getByLabel('Charge Name').fill('Area maintenance');
  await page.getByLabel('Calculation Method').selectOption('per_sqft');
  await page.getByLabel('Rate per Square Foot (INR)').fill('1.25');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await dialog
    .getByRole('button', { name: 'Create Charge Type', exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await expect(
    page.getByText('Per Square Foot - INR 1.25', { exact: true }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Edit Area maintenance', exact: true })
    .click();
  await page.getByLabel('Active for Future Bill Generation').uncheck();
  await page
    .getByRole('button', { name: 'Save Charge Type', exact: true })
    .click();
  await expect(page.getByText('Inactive', { exact: true })).toBeVisible();
});

test('configure a tenant-only percentage charge from an active base', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/fixtures/billing');
  const add = page.getByRole('button', {
    name: 'Add Charge Type',
    exact: true,
  });

  const save = page.getByRole('button', {
    name: 'Create Charge Type',
    exact: true,
  });
  await add.click();
  await page.getByLabel('Charge Name').fill('Maintenance');
  await page.getByLabel('Amount per Unit (INR)').fill('2500');
  await save.click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await add.click();
  await page.getByLabel('Charge Name').fill('Tenant surcharge');
  await page.getByLabel('Calculation Method').selectOption('percent_of_charge');
  await page.getByLabel('Apply To').selectOption('tenant');
  await page.getByLabel('Base Charge').selectOption({ label: 'Maintenance' });
  await page.getByLabel('Percentage Rate (%)').fill('12.5');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await save.click();
  const charge = page
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: 'Tenant surcharge' }) });
  await expect(
    charge.getByText('Percentage of Maintenance (12.50%)'),
  ).toBeVisible();
  await expect(charge.getByText('Tenant-occupied')).toBeVisible();
});

test('P77 communication is separate from approved future-rate preparation', async ({
  page,
}) => {
  await page.goto('/fixtures/billing?view=schedule');
  await expect(page.getByText('Future Maintenance Rates')).toBeVisible();
  await expect(
    page.getByText('Preparing rates never creates a bill'),
  ).toBeVisible();
  await page.getByLabel('Communication Method').selectOption('external');
  await page.getByLabel('Actual Communication Date').fill('2026-12-19');
  await page
    .getByLabel('Short Reference (required outside)')
    .fill('Notice N-12');
  await page.getByRole('button', { name: 'Inform Households' }).click();
  await confirmDialogAction(page, 'Inform Households');
  await expect(page.getByRole('status')).toContainText(
    'Full household communication coverage recorded',
  );
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
});

test('interest starts behind an explicit non-advice acknowledgement', async ({
  page,
}) => {
  await page.goto('/fixtures/billing');
  await expect(
    page.getByRole('heading', { name: 'Interest on Overdue Bills' }),
  ).toBeVisible();
  await expect(
    page.getByText(
      'Interest is not legal, tax or accounting advice. Review the rate and treatment with an accountant before live use.',
    ),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Acknowledge Interest Warning' }),
  ).toBeVisible();
  await expect(page.getByLabel('Yearly Interest Rate (%)')).toHaveCount(0);
});

test('bill details offer accessible native and fallback sharing', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/fixtures/billing?view=bill');
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  await expect(
    page.getByRole('link', { name: 'WhatsApp', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Email', exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Adopted Maintenance Explanation')).toBeVisible();
  await expect(page.getByText('AGM 11/26 · 2026-10-31')).toBeVisible();
  await expect(page.getByText('Other flats are never shown')).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('payment changes require confirmation and retain a visible success outcome', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/fixtures/billing?tab=payment-settings');
  await page.getByLabel('Society UPI ID').fill('homeish-updated@example');
  await page.getByLabel('Payee Name').fill('Updated Synthetic Society');
  await page
    .getByRole('button', { name: 'Review Payment Details', exact: true })
    .click();
  const confirmation = page.getByRole('dialog', {
    name: 'Change Society Payment Details?',
  });
  await expect(confirmation).toBeVisible();
  await expect(
    confirmation.getByRole('button', { name: 'Cancel', exact: true }),
  ).toBeFocused();
  await expect(
    confirmation.getByText('homeish-updated@example', { exact: true }),
  ).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await confirmation
    .getByRole('button', { name: 'Save Payment Details', exact: true })
    .click();
  await expect(confirmation).not.toBeVisible();
  await expect(
    page.getByText(
      'Synthetic payment details saved and the society team notified.',
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    page.getByText('homeish-updated@example', { exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});

test('society admins can set per-society due day and rounding preferences', async ({
  page,
}) => {
  await page.goto('/fixtures/billing');
  const dueDate = page.getByLabel('Monthly Due Date');
  await dueDate.selectOption({ label: '1st of Each Month' });
  await expect(dueDate).toHaveValue('1');
  await dueDate.selectOption({ label: 'Last Day of Each Month' });
  await page.getByLabel('Per-square-foot Rounding').selectOption('paise');
  await page.getByLabel('Email bill PDF when published').uncheck();
  await page
    .getByRole('button', { name: 'Save Society Preferences', exact: true })
    .click();
  await expect(
    page.getByText('Synthetic society billing preferences saved.', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByLabel('Monthly Due Date')).toHaveValue('last_day');
  await expect(page.getByLabel('Per-square-foot Rounding')).toHaveValue(
    'paise',
  );
  await expect(
    page.getByLabel('Email bill PDF when published'),
  ).not.toBeChecked();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('failed saves preserve input and unsaved tab changes require explicit discard', async ({
  page,
}) => {
  await page.goto('/fixtures/billing?tab=payment-settings&fail=payment');
  await page.getByLabel('Society UPI ID').fill('homeish-retry@example');
  await page
    .getByRole('button', { name: 'Review Payment Details', exact: true })
    .click();
  await page
    .getByRole('button', { name: 'Save Payment Details', exact: true })
    .click();
  await expect(
    page.getByText('fixture-reference', { exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel('Society UPI ID')).toHaveValue(
    'homeish-retry@example',
  );
  await page.getByRole('tab', { name: 'Charge Types', exact: true }).click();
  const leave = page.getByRole('dialog', { name: 'Leave Without Saving?' });
  await expect(leave).toBeVisible();
  await leave.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByLabel('Society UPI ID')).toHaveValue(
    'homeish-retry@example',
  );
  await page.getByRole('tab', { name: 'Charge Types', exact: true }).click();
  await page
    .getByRole('button', { name: 'Leave Without Saving', exact: true })
    .click();
  await expect(
    page.getByRole('tab', { name: 'Charge Types', exact: true }),
  ).toHaveAttribute('aria-selected', 'true');
});

test('committee setup stays read-only across both tabs', async ({ page }) => {
  await page.goto('/fixtures/billing?role=committee');
  await expect(
    page.getByText(
      'Read-only access. Only administrators can change billing setup.',
    ),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Add Charge Type', exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole('tab', { name: 'Payment Settings', exact: true })
    .click();
  await expect(page.getByLabel('Society UPI ID')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Review Payment Details', exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByText('homeish-fixture@example', { exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel('Monthly Due Date')).toHaveCount(0);
  await expect(page.getByLabel('Per-square-foot Rounding')).toHaveCount(0);
  await expect(
    page.getByText('Day 10 of each month', { exact: true }),
  ).toBeVisible();
});

test('failed QR uploads are explicit and cannot be silently saved', async ({
  page,
}) => {
  await page.route('**/api/files/upload-url', (route) =>
    route.fulfill({
      status: 500,
      json: { ok: false, error: { code: 'INTEGRATION_FAILED' } },
    }),
  );
  await page.goto('/fixtures/billing?tab=payment-settings');
  const qrInput = page.locator('input[type="file"]').first();
  await expect(qrInput).toBeEnabled();
  await qrInput.setInputFiles({
    name: 'synthetic-qr.png',
    mimeType: 'image/png',
    buffer: Buffer.from('synthetic image content'),
  });
  await expect(
    page
      .getByText(
        'The QR image upload link could not be issued. Remove any unused upload and retry.',
        { exact: true },
      )
      .last(),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Review Payment Details', exact: true }),
  ).toBeDisabled();
});
