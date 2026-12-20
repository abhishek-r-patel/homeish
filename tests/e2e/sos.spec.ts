// Verify persistent SOS banners, duplicate prevention and responder lifecycle.
import { expect, test } from './fixtures';

test('resident can cancel before acknowledgement but cannot duplicate an open SOS', async ({
  page,
}) => {
  await page.goto('/fixtures/sos');
  await expect(
    page.getByRole('button', { name: 'Acknowledge — I Am Responding' }),
  ).toHaveCount(0);

  const raise = page.getByRole('region', { name: 'Raise an SOS' });
  await raise.getByRole('radio', { name: 'Medical' }).check();
  await raise.getByLabel('Flat (required)', { exact: true }).selectOption({
    label: 'A-101',
  });
  await raise.getByRole('button', { name: 'Send SOS' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Send SOS' })
    .click();
  await expect(
    page.getByText('An SOS is already open for this flat.'),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Medical · A-101' }),
  ).toHaveCount(1);

  await page
    .getByRole('button', { name: 'Cancel — Raised by Mistake' })
    .click();
  const cancel = page.getByRole('dialog');
  await expect(
    cancel.getByRole('heading', { name: 'Cancel This SOS?' }),
  ).toBeVisible();
  await cancel.getByRole('button', { name: 'Cancel SOS' }).click();
  await expect(
    page.getByText('SOS cancelled as raised by mistake.'),
  ).toBeVisible();
  await expect(page.getByText('Emergency SOS open')).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: 'No Open SOS' }),
  ).toBeVisible();
});

test('guard banner persists until response, then update and close end it', async ({
  page,
}) => {
  await page.goto('/fixtures/sos');
  await page.getByLabel('Fixture role').selectOption('guard');
  const banner = page.getByRole('region', { name: 'Emergency alerts' });
  await expect(banner.getByText('Emergency SOS open')).toBeVisible();
  await banner
    .getByRole('button', { name: 'Dismiss Medical SOS from unit A-101' })
    .click();
  await expect(banner).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: 'Medical · A-101' }),
  ).toBeVisible();

  await page.reload();
  await page.getByLabel('Fixture role').selectOption('guard');
  await expect(
    page.getByRole('region', { name: 'Emergency alerts' }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Acknowledge — I Am Responding' })
    .click();
  await expect(page.getByText('SOS acknowledged.')).toBeVisible();
  await expect(page.getByText('A responder is on it')).toBeVisible();

  await page.getByLabel('Update for the Raiser').fill('Guard is on the way.');
  await page.getByRole('button', { name: 'Post Update' }).click();
  await expect(page.getByText('Update added.')).toBeVisible();
  await expect(page.getByText('Guard is on the way.')).toBeVisible();

  await page.getByRole('button', { name: 'Close SOS' }).click();
  await expect(page.getByText('SOS closed.')).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Emergency alerts' }),
  ).toHaveCount(0);
  const history = page.getByRole('region', { name: 'History' });
  await expect(
    history.getByRole('heading', { name: 'Medical · A-101' }),
  ).toBeVisible();
  await expect(history.getByText('Resolved', { exact: true })).toBeVisible();
});
