// Exercise private requester scope, aggregate storage holds and bounded exit authority.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

test('resident privacy request stays private and explains non-deletion', async ({
  page,
}) => {
  await page.goto('/fixtures/privacy-exit');
  await expect(
    page.getByRole('heading', { name: 'Privacy Requests' }),
  ).toBeVisible();
  await page.getByText('Open Privacy Request', { exact: true }).click();
  await page.getByLabel('Request type').selectOption('directory_protection');
  await page.getByRole('button', { name: 'Send Private Request' }).click();
  await expect(
    page.getByText(
      'Opening a request never deletes data or closes an account.',
    ),
  ).toBeVisible();
  await expect(page.getByText('Private contact reference')).not.toBeVisible();
});

test('admin storage, holds and exit controls remain private and accessible', async ({
  page,
}) => {
  await page.goto('/fixtures/privacy-exit');
  await page.getByLabel('Privacy fixture role').selectOption('admin');
  await expect(
    page.getByRole('heading', { name: 'Data Cleanup and Preservation' }),
  ).toBeVisible();
  await expect(page.getByText('No preservation holds.')).not.toBeVisible();
  await expect(
    page.getByText(
      'Warnings never delete, block uploads or expose file names.',
      { exact: false },
    ),
  ).toBeVisible();
  await page.getByLabel('New inclusive hold end date').fill('2027-03-18');
  await page
    .getByLabel('Reason for hold extension')
    .fill('Documented extension within the cumulative limit.');
  await page
    .getByRole('button', { name: 'Extend This Preservation Hold' })
    .click();
  await expect(
    page.getByText(
      'Synthetic privacy action saved. Nothing left this fixture.',
    ),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Society Records and Exit' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Release Seven-day Copy' }).click();
  await expect(page.getByText('ZIP is not encryption.')).toBeVisible();

  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
});
