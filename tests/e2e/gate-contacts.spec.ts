// Verify admin gate-number edits and role-safe dialler controls with synthetic data.
import { expect, test } from './fixtures';

test('rejects a number that cannot be dialled and saves a valid list', async ({
  page,
}) => {
  await page.goto('/fixtures/gate-contacts');
  await page.getByLabel('Phone number').first().fill('--');
  await page.getByRole('button', { name: 'Save gate numbers' }).click();
  await expect(
    page.getByText('Enter a phone number with 3 to 15 digits.'),
  ).toBeVisible();

  await page.getByLabel('Phone number').first().fill('+91 98765 43210');
  await page.getByRole('button', { name: 'Save gate numbers' }).click();
  await expect(page.getByText('Gate numbers updated.')).toBeVisible();
  await expect(page.getByLabel('Saved gate contacts')).toContainText(
    'Main gate: +91 98765 43210',
  );
});

test('dials one gate directly on resident home', async ({ page }) => {
  await page.goto('/fixtures/home?state=gate');
  await expect(
    page.getByRole('link', { name: 'Call gate · Main gate' }),
  ).toHaveAttribute('href', 'tel:+919876543210');
});

test('shows a named choice list for two gate numbers', async ({ page }) => {
  await page.goto('/fixtures/admin-home?state=gate');
  await page.locator('summary').filter({ hasText: 'Call gate' }).click();
  await expect(page.getByRole('link', { name: /Main gate/ })).toHaveAttribute(
    'href',
    'tel:100',
  );
  await expect(page.getByRole('link', { name: /Back gate/ })).toHaveAttribute(
    'href',
    'tel:101',
  );
});

test('offers the gate list beside visitor passes', async ({ page }) => {
  await page.goto('/fixtures/visitor-pass');
  await page.locator('summary').filter({ hasText: 'Call gate' }).click();
  await expect(page.getByRole('link', { name: /Main gate/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Back gate/ })).toBeVisible();
});

test('adds Call gate to housekeeping home only when configured', async ({
  page,
}) => {
  await page.goto('/fixtures/app-shell?role=housekeeping');
  await expect(
    page.getByRole('link', { name: 'Call gate · Main gate' }),
  ).toHaveAttribute('href', 'tel:+919876543210');
});
