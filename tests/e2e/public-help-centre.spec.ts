// Verify that public Help Centre links work without signing in or opening tickets.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

const firstArticle = '/help-centre/01-getting-started/01-what-is-homeish';

test('opens the Help Centre and follows a public article and enquiry link', async ({
  page,
}) => {
  await page.goto('/');
  await page
    .getByRole('contentinfo')
    .getByRole('link', { name: 'Help Centre' })
    .click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Help Centre' }),
  ).toBeVisible();
  const sectionLinks = page.getByRole('navigation', {
    name: 'Browse sections',
  });
  await expect(sectionLinks.getByRole('link')).toHaveCount(6);
  await expect(page.getByRole('searchbox')).toHaveCount(0);
  await page
    .getByRole('link', { name: 'What is Homeish and who uses it', exact: true })
    .click();
  await expect(page).toHaveURL(firstArticle);
  const article = page.getByRole('article');
  await expect(
    article.getByRole('heading', { name: 'What is Homeish?' }),
  ).toBeVisible();
  await expect(
    article.getByRole('columnheader', { name: 'Role', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Contact Support' })).toHaveCount(
    0,
  );
  await expect(page.locator('form')).toHaveCount(0);
  await page.getByRole('link', { name: 'Send an Enquiry' }).click();
  await expect(page).toHaveURL('/#your-society');
  await expect(
    page.getByRole('button', { name: 'Send Enquiry' }),
  ).toBeVisible();
});

test('renders a direct article URL and returns 404 for an unknown article', async ({
  page,
}) => {
  await page.goto(
    '/help-centre/04-admins-setup/04-society-profile-features-adoption',
  );
  await expect(
    page
      .getByRole('article')
      .getByText('Everything in Pro, plus', { exact: false }),
  ).toBeVisible();
  const response = await page.goto(
    '/help-centre/01-getting-started/no-such-article',
  );
  expect(response?.status()).toBe(404);
  await expect(
    page.getByRole('heading', { name: 'We Cannot Find That Page' }),
  ).toBeVisible();
});

test('keeps the article readable and keyboard accessible on a phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/help-centre');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Homeish home' })).toBeFocused();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await page.goto(firstArticle);
  const canScrollInsidePage = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(canScrollInsidePage).toBe(false);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('serves the demo Help Centre without indexing it and preserves disabled hosts', async ({
  page,
}) => {
  const demo = await page.goto('http://demo.localhost:3000/help-centre');
  expect(demo?.status()).toBe(200);
  expect(demo?.headers()['x-robots-tag']).toBe('noindex, nofollow');
  await expect(
    page.getByRole('link', { name: 'Send an Enquiry' }),
  ).toHaveAttribute('href', 'http://localhost:3000/#your-society');

  const disabled = await page.goto(
    'http://maplewood.localhost:3000/help-centre',
  );
  expect(disabled?.status()).toBe(404);
  await page.goto('http://maplewood.localhost:3000/');
  await expect(page.getByRole('link', { name: 'Help Centre' })).toHaveAttribute(
    'href',
    'http://localhost:3000/help-centre',
  );
});
