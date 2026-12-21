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
