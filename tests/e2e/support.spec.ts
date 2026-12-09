// Verify P65 support entry controls and ticket states on a synthetic fixture.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

test('support form follows role permissions and sends one persistent result', async ({
  page,
}) => {
  await page.goto('/fixtures/support');
  await expect(page.getByRole('link', { name: 'Help Centre' })).toHaveAttribute(
    'href',
    '/help-centre',
  );
  await expect(page.getByLabel('Raise for')).toBeVisible();
  await expect(page.getByLabel('Raised for a guard')).toBeVisible();

  await page.getByLabel('Fixture role').selectOption('resident');
  await expect(page.getByLabel('Raise for')).toHaveCount(0);

  await page.getByLabel('Category').selectOption('bug');
  await page.getByLabel('Subject').fill('Screen does not continue');
  await page
    .getByLabel('Describe the problem or question')
    .fill('After I select a record, the next screen stays blank.');
  await page.getByRole('button', { name: 'Send support ticket' }).click();
  await expect(
    page.getByText('Support ticket 1042 was created.'),
  ).toBeVisible();
});

test('support list communicates open and failure states', async ({ page }) => {
  await page.goto('/fixtures/support');
  const states = page.getByRole('region', { name: 'Ticket states' });
  await expect(states.getByText('Open', { exact: false })).toBeVisible();
  await expect(
    states.getByText('Not sent yet', { exact: false }),
  ).toBeVisible();
  await expect(
    states.getByText("Couldn't send", { exact: false }),
  ).toBeVisible();
});

test('support pages ask signed-out visitors to sign in', async ({ page }) => {
  for (const [path, message] of [
    ['/help', 'Sign in to read help for your society.'],
    ['/support', 'Sign in to contact Homeish support.'],
    ['/support/tickets', 'Sign in to view your support tickets.'],
    [
      '/support/00000000-0000-4000-8000-000000000000',
      'Sign in to view your support tickets.',
    ],
  ]) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(200);
    await expect(page.getByText(message)).toBeVisible();
    if (path === '/help' || path === '/support') {
      await expect(
        page.getByRole('link', { name: 'Help Centre' }),
      ).toHaveAttribute('href', '/help-centre');
    }
  }
});

test('support fixture is accessible at phone and desktop widths', async ({
  page,
}) => {
  await page.goto('/fixtures/support');
  for (const viewport of [
    { width: 360, height: 800 },
    { width: 1280, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    await expect(
      page.getByRole('heading', { name: 'Contact Support' }),
    ).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
});
