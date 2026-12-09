// Verify help search, role filtering and module-aware articles on the synthetic help fixture.
import { expect, test } from './fixtures';

test('help search narrows articles and can be cleared', async ({ page }) => {
  await page.goto('/fixtures/help');
  await expect(page.getByRole('link', { name: 'Help Centre' })).toHaveAttribute(
    'href',
    '/help-centre',
  );
  const articles = page.getByRole('region', { name: 'Help articles' });
  const bills = articles.getByRole('heading', {
    name: 'How do I create maintenance bills?',
  });
  const notices = articles.getByRole('heading', {
    name: 'How do I publish a notice?',
  });
  await expect(bills).toBeVisible();
  await expect(notices).toBeVisible();

  await page.getByLabel('Search Help').fill('maintenance bills');
  await expect(bills).toBeVisible();
  await expect(notices).toHaveCount(0);

  await page.getByLabel('Search Help').fill('zzznomatch');
  await expect(page.getByText('No Matching Articles')).toBeVisible();
  await page.getByRole('button', { name: 'Clear Filters' }).click();
  await expect(bills).toBeVisible();
  await expect(notices).toBeVisible();
});

test('help follows the role and turned-off modules', async ({ page }) => {
  await page.goto('/fixtures/help');
  await page.getByLabel('Fixture role').selectOption('guard');
  const articles = page.getByRole('region', { name: 'Help articles' });
  const visitors = articles.getByRole('heading', {
    name: 'How do I log a visitor at the gate?',
  });
  await expect(visitors).toBeVisible();
  await expect(
    articles.getByRole('heading', {
      name: 'How do I create maintenance bills?',
    }),
  ).toHaveCount(0);

  await page.getByLabel('Fixture modules').selectOption('core');
  await expect(visitors).toHaveCount(0);
  await expect(
    articles.getByRole('heading', { name: 'How do I update my profile?' }),
  ).toBeVisible();
});

test('guard help directs support requests through society leadership', async ({
  page,
}) => {
  await page.goto('/fixtures/help');
  await page.getByLabel('Fixture role').selectOption('guard');
  await expect(
    page.getByText(
      'Need help with the app? Ask your society admin or committee member to raise a support ticket for you.',
    ),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Contact support' })).toHaveCount(
    0,
  );
  await expect(page.getByText('Request or session ID:')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy' })).toBeVisible();
});
