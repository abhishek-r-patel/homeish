// Verify P71A household, workforce, statement and Hindi alert surfaces with axe.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

test('P71A staff cover surfaces fit phone and desktop without axe violations', async ({
  page,
}) => {
  await page.goto('/fixtures/staff');
  await expect(
    page.getByRole('heading', { name: 'P71A workforce', exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Monthly Staff Statement')).toBeVisible();
  await expect(page.getByText('Household Helper History')).toHaveCount(0);
  await expect(page.getByText('Download own-flat CSV')).toBeVisible();
  await expect(page.getByText('स्टाफ़ और निरीक्षण अलर्ट · केवल पुश')).toBeVisible();
  await expect(
    page.getByLabel('Household helper gate entry and exit'),
  ).toHaveCount(0);
  await expect(page.getByLabel('घरेलू सहायक का गेट प्रवेश और निकास')).toBeChecked();

  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
});
