// Verify P69 queue, setup, guard lock, English/Hindi and responsive states.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('shows the admin setup, review queue and detail without leaking proof', async ({
  page,
}) => {
  await page.goto('/fixtures/duties');
  await expect(
    page.getByRole('heading', { name: 'Duties', exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Check the water pump').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Accept' })).toBeVisible();
  await expect(
    page.getByText('Motor is on and pressure is normal.'),
  ).toBeVisible();
  await expect(
    page.getByText('Society Settings', { exact: true }),
  ).toBeVisible();
  const result = await new AxeBuilder({ page }).analyze();
  expect(result.violations).toEqual([]);
});

test('shows an off state and keeps the guard page locked', async ({ page }) => {
  await page.goto('/fixtures/duties?state=off&role=guard');
  await expect(
    page.getByText('Duties has not been enabled for this society.'),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Unlock Duties' }),
  ).toBeVisible();
  await expect(page.getByLabel('Personal PIN')).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Duties for Ravi' }),
  ).toBeVisible();
});

test('supports Hindi and a 320px phone layout', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto('/fixtures/duties?locale=hi');
  await expect(
    page.getByRole('heading', { name: 'दैनिक ज़िम्मेदारियां', exact: true }),
  ).toBeVisible();
  await expect(page.getByText('अगली पांच तारीखें देखें')).toBeVisible();
  const width = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(width).toBeLessThanOrEqual(1);
});
