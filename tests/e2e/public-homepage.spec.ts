// Verify P57 homepage evidence, contact options and enquiry form states.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

test('shows the refreshed homepage and saves a public enquiry accessibly', async ({
  page,
}) => {
  await page.goto('/fixtures/public-homepage');
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'A clearer day for your committee. A calmer day for everyone.',
    }),
  ).toBeVisible();
  await expect(
    page.getByText('26 society features to choose from'),
  ).toBeVisible();
  await expect(
    page
      .getByRole('main')
      .getByRole('link', { name: 'Talk to Us', exact: true }),
  ).toHaveAttribute('href', 'mailto:hello@example.test');
  await expect(
    page.getByRole('region', {
      name: 'One App. the Right View for Every Person.',
    }),
  ).toBeVisible();
  await expect(page.getByRole('main').getByRole('img')).toHaveCount(14);

  await page.getByLabel('Your Name (Required)').fill('Synthetic Sender');
  await page
    .getByLabel('Society Name', { exact: true })
    .fill('Synthetic Society');
  await page.getByLabel('Email', { exact: true }).fill('sender@example.test');
  await page
    .getByLabel('What Would You Like to Discuss?')
    .fill('Please contact our committee.');
  await page.getByRole('button', { name: 'Send Enquiry' }).click();
  await expect(
    page.getByText('Thanks. Your enquiry was saved for the Homeish team.'),
  ).toBeVisible();
  await expect(page.getByLabel('Your Name (Required)')).toHaveValue('');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('uses one Holo facts card, the shared Beta chip and matching themed previews', async ({
  page,
}) => {
  await page.goto('/fixtures/public-homepage?surface=beta');
  await expect(page.locator('.holo-surface')).toHaveCount(1);
  await expect(page.getByText('Beta', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Switch to dark theme' }),
  ).toBeVisible();
  await expect(page.locator('img[data-preview-theme="light"]')).toHaveCount(14);
  await expect(page.locator('img[data-preview-theme="dark"]')).toHaveCount(0);

  await page.getByRole('button', { name: 'Switch to dark theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByText('Dark theme selected.')).toBeVisible();
  await expect(page.locator('img[data-preview-theme="dark"]')).toHaveCount(14);
  await expect(
    page.getByRole('button', { name: 'Switch to light theme' }),
  ).toBeVisible();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('img[data-preview-theme="dark"]')).toHaveCount(14);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('lets the developer configure the website and manage private enquiries', async ({
  page,
}) => {
  await page.goto('/fixtures/developer-website-settings');
  await page.getByLabel('Enquiries per Network per Hour').fill('8');
  await page.getByRole('button', { name: 'Save Website Settings' }).click();
  await expect(page.getByText('Website settings saved.')).toBeVisible();

  await page.getByRole('button', { name: 'Mark Handled' }).click();
  await expect(page.getByText('Handled', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Delete' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete Enquiry' });
  await dialog.getByRole('button', { name: 'Delete Enquiry' }).click();
  await expect(page.getByText('No website enquiries.')).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('hides an unset contact link and retains input when the limit is reached', async ({
  page,
}) => {
  await page.goto('/fixtures/public-homepage?contact=none&state=limit');
  await expect(
    page.getByText('No public email is set; use the enquiry form below.'),
  ).toBeVisible();
  await expect(page.locator('a[href^="mailto:"]')).toHaveCount(0);
  await page.getByLabel('Your Name (Required)').fill('Synthetic Sender');
  await page.getByLabel('Email', { exact: true }).fill('sender@example.test');
  await page.getByRole('button', { name: 'Send Enquiry' }).click();
  await expect(
    page.getByText('Please wait before sending another enquiry.'),
  ).toBeVisible();
  await expect(page.getByLabel('Your Name (Required)')).toHaveValue(
    'Synthetic Sender',
  );
  await expect(page.getByText('Retry after 180 seconds.')).toBeVisible();
});
