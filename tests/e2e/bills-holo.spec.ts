// Verify the resident Bills total keeps its exact amount and payment link.
import { expect, test } from './fixtures';

test('shows one Bills holo card with the exact due amount', async ({
  page,
}) => {
  await page.goto('/fixtures/bills');

  await expect(page.locator('.holo-surface')).toHaveCount(1);
  await expect(page.getByRole('region', { name: 'Amount due' })).toContainText(
    '₹12,500.00',
  );
  await expect(page.getByText('Overdue since 10 Nov 2026')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Pay Now' })).toHaveAttribute(
    'href',
    '/bills/pay',
  );
});
