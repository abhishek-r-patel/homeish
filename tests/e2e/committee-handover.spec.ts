// Exercise the P81 committee continuity fixture at phone and desktop widths.
import { expect, test } from '@playwright/test';

test('shows the committee register and scoped handover on phone and desktop', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/fixtures/toolkit');
  await page.getByLabel('Fixture screen').selectOption('committee');
  await expect(
    page.getByRole('heading', { name: 'Committee Continuity' }),
  ).toBeVisible();
  await expect(
    page.getByText('Treasurer handover', { exact: true }).first(),
  ).toBeVisible();
  await expect(
    page.getByText('Books and money', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Independent Handover Review')).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);

  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(
    page.getByRole('button', { name: 'Preview Change' }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test('hides admin controls from committee and supplies safe route states', async ({
  page,
}) => {
  await page.goto('/fixtures/toolkit');
  await page.getByLabel('Fixture screen').selectOption('committee');
  await page.getByLabel('Fixture role').selectOption('committee');
  await expect(
    page.getByRole('heading', { name: 'Add Committee Term' }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Preview Change' }),
  ).toHaveCount(0);
  await page.getByLabel('Fixture scenario').selectOption('denied');
  await expect(
    page.getByRole('heading', { name: 'Committee Continuity' }),
  ).toBeVisible();
  await expect(
    page.getByText('You do not have access to this view'),
  ).toBeVisible();
});

test('edits dated terms and posts and reassigns an open gap', async ({
  page,
}) => {
  await page.goto('/fixtures/toolkit');
  await page.getByLabel('Fixture screen').selectOption('committee');

  const term = page.getByRole('region', { name: '2026-27 Committee' });
  await term.getByText('Edit term', { exact: true }).click();
  const termEditor = term.locator('details').filter({ hasText: 'Edit term' });
  await expect(termEditor.getByLabel('Term name')).toHaveValue(
    '2026-27 Committee',
  );
  await termEditor.getByRole('button', { name: 'Save Term' }).click();
  await expect(
    page.getByText(
      'Committee term a1111111-1111-4111-8111-111111111111 v1 updated.',
    ),
  ).toBeVisible();

  await term.getByText('Edit Treasurer', { exact: true }).click();
  const postEditor = term.locator('details').filter({
    hasText: 'Edit Treasurer',
  });
  await expect(
    postEditor.getByLabel('Post (required)', { exact: true }),
  ).toHaveValue('Treasurer');
  await postEditor.getByLabel('State').selectOption('vacant');
  await postEditor.getByLabel('Appointment authority').selectOption('vacancy');
  await postEditor.getByRole('button', { name: 'Save Post' }).click();
  await expect(
    page.getByText(
      'Committee appointment a2222222-2222-4222-8222-222222222222 v1 updated.',
    ),
  ).toBeVisible();

  const gap = page.getByRole('region', {
    name: 'Recover the signed contract reference',
  });
  await gap.getByText('Reassign gap', { exact: true }).click();
  await gap
    .getByLabel('New gap owner')
    .selectOption({ label: 'Ravi Shah · A-204' });
  await gap
    .getByLabel('Reason and evidence reference')
    .fill('Contract custodian changed by the documented appointment.');
  await gap.getByRole('button', { name: 'Reassign Gap' }).click();
  await expect(
    page.getByText(
      'Committee gap a7777777-7777-4777-8777-777777777777 reassigned.',
    ),
  ).toBeVisible();
});
