// Exercise private pledges, proof review and audience-safe campaign totals.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

test('campaign pledges and references never appear as collected before review', async ({
  page,
}) => {
  await page.goto('/fixtures/event');
  await expect(
    page.getByRole('heading', { name: 'Dinner support fund' }),
  ).toBeVisible();
  await expect(
    page.getByText(
      'A pledge is unpaid intent, not debt, arrears or a financial entry.',
    ),
  ).toBeHidden();
  await page.getByText('Pledge privately', { exact: true }).click();
  await expect(
    page.getByText(
      'A pledge is unpaid intent, not debt, arrears or a financial entry.',
    ),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Withdraw Future Recognition' })
    .click();
  await expect(
    page.getByText('Synthetic action complete. Nothing was saved.').last(),
  ).toBeVisible();
  await page
    .getByText('Report Payment or In-kind Support', { exact: true })
    .click();
  await page.getByLabel('Amount in paise (zero for in-kind)').fill('300000');
  await page
    .getByLabel('External reference (required for cash)')
    .fill('bank-1');
  await page.getByLabel('Description').fill('Synthetic resident donation.');
  await page.getByRole('button', { name: 'Send for Review' }).click();
  await expect(
    page.getByText('Awaiting verification is not a confirmed collection.'),
  ).toBeVisible();
});

test('campaign admin and committee controls stay private and accessible', async ({
  page,
}) => {
  await page.goto('/fixtures/event');
  await page.getByLabel('Fixture role').selectOption('admin');
  await expect(
    page.getByRole('region', { name: 'Campaigns and Voluntary Funds' }),
  ).toBeVisible();
  await page.getByText('Review Contributions', { exact: false }).click();
  await page.getByLabel('Verified allocation in paise').fill('300000');
  await page
    .getByLabel('Existing Accounts receipt (optional)')
    .selectOption('f0000000-0000-4000-8000-000000000077');
  await page.getByRole('button', { name: 'Confirm Contribution' }).click();
  await expect(
    page.getByText(
      'Confirmed collections, commitments, spent, refunds and restricted amounts stay separate. Donor names and proof remain private.',
    ),
  ).toBeVisible();
  await page.getByText('Campaign operations').click();
  await page.getByLabel('Sponsor (required)').fill('Synthetic sponsor');
  await page.getByLabel('Sponsorship amount in paise').fill('1000000');
  await page.getByLabel('External sponsorship reference').fill('sponsor-ref-2');
  await page
    .getByLabel('Sponsorship description')
    .fill('External sponsor for the documented dinner.');
  await page
    .getByRole('button', { name: 'Record External Sponsorship' })
    .click();
  await expect(
    page.getByText('Synthetic action complete. Nothing was saved.').last(),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Withdraw Sponsor Recognition' })
    .click();

  await page.getByLabel('Fixture role').selectOption('committee');
  await expect(
    page.getByText('Publish Campaign', { exact: true }),
  ).not.toBeVisible();
  await expect(page.getByText('Publish Interim Statement')).not.toBeVisible();

  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
});
