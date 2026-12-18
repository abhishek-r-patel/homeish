// Exercise P70 pickup, leading zeroes, share feedback and accessibility.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.describe('delivery custody fixture', () => {
  test('verifies and records exactly one visible handoff on a phone', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 760 });
    await page.goto('/fixtures/delivery');
    await expect(
      page.getByRole('heading', { name: 'Parcel Custody' }),
    ).toBeVisible();
    await expect(page.getByLabel('Six-Digit Pickup Number')).toHaveValue(
      '001204',
    );
    await page.getByRole('button', { name: 'Verify Package' }).click();
    await expect(page.getByText('Physical Reference: REF-101')).toBeVisible();
    await page
      .getByLabel('I checked the physical reference on this package')
      .check();
    await page.getByLabel('Synthetic Resident').check();
    await page.getByRole('button', { name: 'Confirm One Handoff' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Hand over now' }),
    ).toBeVisible();
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });

  test('shows grouped household numbers and deliberate sharing feedback', async ({
    page,
  }) => {
    await page.goto('/fixtures/delivery');
    await expect(page.getByText('001 204')).toBeVisible();
    await page.getByRole('button', { name: 'Share Pickup Number' }).click();
    await expect(page.getByText('Pickup details copied.')).toBeVisible();
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });

  test('supports Hindi at 320px', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 760 });
    await page.goto('/fixtures/delivery?locale=hi');
    await expect(
      page.getByRole('heading', { name: 'पार्सल हिरासत' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'पार्सल जाँचें' })).toBeVisible();
    const width = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(width).toBeLessThanOrEqual(1);
  });
});
