// Verify Away schedule, replies, settings and mobile accessibility.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

test('resident can review exact Away periods and caretaker prompts', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto('/fixtures/away');
  await expect(page.getByText('Plan Away')).toBeVisible();
  await expect(page.getByText('Away Replies Needed')).toBeVisible();
  await expect(page.getByText('Arrange One Away Visit')).toBeVisible();
  const results = await new AxeBuilder({ page })
    .disableRules(['color-contrast'])
    .analyze();
  expect(results.violations).toEqual([]);
});

test('admin can review the off-by-default society setting', async ({
  page,
}) => {
  await page.goto('/fixtures/away');
  await page.getByLabel('Fixture role').selectOption('admin');
  await expect(page.getByRole('heading', { name: 'Away Mode' })).toBeVisible();
  const results = await new AxeBuilder({ page })
    .disableRules(['color-contrast'])
    .analyze();
  expect(results.violations).toEqual([]);
});

test('resident privately reconfirms an affected neighbour visit', async ({
  page,
}) => {
  await page.goto('/fixtures/away');
  await expect(
    page.getByRole('button', {
      name: 'Confirm Private Neighbour',
      exact: true,
    }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Confirm Private Neighbour', exact: true })
    .click();
  await expect(
    page.getByRole('status').filter({
      hasText: 'Synthetic Away action saved. Nothing left this fixture.',
    }),
  ).toBeVisible();
});

test('resident reviews exact coverage, source choices and a private invitation', async ({
  page,
}) => {
  await page.goto('/fixtures/away');
  const plan = page.getByRole('region', { name: 'Plan Away', exact: true });
  await plan.getByLabel('Start time').fill('09:00');
  await plan.getByLabel('End time').fill('18:00');
  await plan.getByLabel('First date').fill('2027-01-20');
  await plan.getByLabel('Last date').fill('2027-01-22');
  await plan
    .getByRole('button', { name: 'Review Exact Away Coverage', exact: true })
    .click();
  await expect(plan).toContainText('Exact Away coverage reviewed');
  await expect(plan.getByLabel(/Visitor pass: Synthetic guest/)).toBeVisible();
  await expect(
    plan.getByLabel(/Pending delivery: Synthetic courier/),
  ).toBeVisible();
  await plan.getByLabel('Nobody will be home for these exact periods').check();
  await plan
    .getByRole('button', { name: 'Confirm Away Schedule', exact: true })
    .click();
  await expect(
    plan.getByRole('status').filter({
      hasText: 'Synthetic Away action saved. Nothing left this fixture.',
    }),
  ).toBeVisible();

  const invitation = page.getByRole('region', {
    name: 'Private Neighbour Invitation',
    exact: true,
  });
  await invitation.getByLabel('Exact Away occurrence').selectOption({
    label: '2027-01-20T09:00:00+05:30 → 2027-01-22T18:00:00+05:30',
  });
  await invitation.getByLabel('Selected visit start').fill('2027-01-21T10:00');
  await invitation.getByLabel('Selected visit end').fill('2027-01-21T11:00');
  await invitation
    .getByRole('button', {
      name: 'Create Private Neighbour Invitation',
      exact: true,
    })
    .click();
  await expect(invitation).toContainText('synthetic-neighbour-secret');
});
