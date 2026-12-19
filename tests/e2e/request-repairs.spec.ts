// Verify the privacy-scoped repair timeline beside the ordinary request journey.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

test('resident sees a verified repair without losing the ordinary request flow', async ({
  page,
}) => {
  await page.goto('/fixtures/service-requests');
  await page.getByLabel('Category').selectOption({ label: 'Plumbing' });
  await page.getByLabel('My Unit').check();
  await page.locator('#request-unit').selectOption({ label: 'A · A-101' });
  await page
    .getByLabel('Describe the Issue')
    .fill('The kitchen tap needs a verified repair.');
  await page.getByRole('button', { name: 'Submit Request' }).click();

  await expect(
    page.getByRole('heading', { name: 'Repair Timeline' }),
  ).toBeVisible();
  await expect(
    page.getByText('Replace the leaking kitchen valve.'),
  ).not.toBeVisible();
  await expect(
    page.getByText('A new invitation starts at the invite event.'),
  ).not.toBeVisible();
  await expect(page.getByText('Promised Work and Checks')).toBeVisible();
  await expect(page.getByText('Final check')).toBeVisible();

  for (const width of [320, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }

  await page.getByRole('button', { name: 'Mark Resolved' }).click();
  await expect(page.getByRole('region', { name: 'Plumbing' })).toContainText(
    'Resolved',
  );
});
