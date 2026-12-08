// Browser checks for marketing, synthetic interactions and host boundaries.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

test('explains homepage availability and links only the demo CTA to the demo host', async ({
  page,
}) => {
  await page.goto('/');

  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'A clearer day for your committee. A calmer day for everyone.',
    }),
  ).toBeVisible();
  const demoActions = page.getByRole('link', {
    name: 'Try Demo',
    exact: true,
  });
  await expect(demoActions).toHaveCount(2);
  for (const action of await demoActions.all()) {
    await expect(action).toHaveAttribute('href', 'http://demo.localhost:3000');
  }
  for (const label of ['Try as resident', 'Try as guard', 'Try as admin']) {
    await expect(page.getByRole('link', { name: label })).toHaveCount(0);
  }

  const testing = page.getByRole('region', {
    name: 'Features Grouped Around Everyday Society Work.',
  });
  await expect(testing).toContainText('Go-live checks are separate');
  await expect(
    testing.getByText('Maintenance, Fines & Payments', { exact: true }),
  ).toBeVisible();
  await expect(testing).not.toContainText('Core Platform');
  await expect(testing).not.toContainText('Released for Testing');
  await expect(
    testing.getByRole('heading', { name: 'Today', exact: true }),
  ).toHaveCount(0);
  await expect(page.getByText('What Comes Next')).toHaveCount(0);
  await expect(page.getByRole('main')).not.toContainText('Homeish developer');

  const accessibility = await new AxeBuilder({ page }).analyze();
  expect(accessibility.violations).toEqual([]);
});

test('loads fictional-data screenshots and resolves every homepage section link', async ({
  page,
}) => {
  await page.goto('/');
  const gallery = page.getByRole('region', {
    name: 'One App. The Right View for Every Person.',
  });
  await expect(gallery).toContainText('not a connected demo');
  const previews = page.getByRole('main').getByRole('img');
  await expect(previews).toHaveCount(6);
  for (const preview of await previews.all()) {
    await preview.scrollIntoViewIfNeeded();
    await expect(preview).not.toHaveAttribute('alt', /synthetic/i);
    await expect(preview).toHaveAttribute('alt', /\S/);
    await expect(preview).toHaveJSProperty('complete', true);
    expect(
      await preview.evaluate((image: HTMLImageElement) => image.naturalWidth),
    ).toBeGreaterThan(0);
  }

  for (const link of await page
    .getByRole('navigation')
    .locator('a[href^="#"]')
    .all()) {
    const target = await link.getAttribute('href');
    if (!target) throw new Error('The section link has no destination.');
    await link.click();
    await expect(page.locator(target)).toBeInViewport();
  }
  await expect(
    page.getByRole('navigation', { name: 'Society Access' }).getByRole('link', {
      name: 'Sign In',
      exact: true,
    }),
  ).toHaveAttribute('href', '/login');
});

test('supports the skip link and keyboard FAQ use with reduced motion', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.keyboard.press('Tab');
  const skipLink = page.getByRole('link', { name: 'Skip to content' });
  await expect(skipLink).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();

  const question = page.getByText('What can I try in the demo?', {
    exact: true,
  });
  const summary = question.locator('..');
  const disclosure = question.locator('xpath=../..');
  await summary.focus();
  await page.keyboard.press('Enter');
  await expect(disclosure).toHaveAttribute('open', '');
  await expect(disclosure).toContainText('any of six roles');
  await page.keyboard.press('Space');
  await expect(disclosure).not.toHaveAttribute('open', '');
  await expect(page.locator('.holo-surface')).toHaveCount(1);
  await expect(page.locator('.holo-surface')).toHaveCSS(
    'animation-name',
    'none',
  );
  expect(
    await page.evaluate(
      () => getComputedStyle(document.documentElement).scrollBehavior,
    ),
  ).toBe('auto');
});

test('links the marketing footer to an accessible privacy policy', async ({
  page,
}) => {
  await page.goto('/');
  await page
    .getByRole('contentinfo')
    .getByRole('link', { name: 'Privacy Policy' })
    .click();
  // The dev server compiles /privacy on first visit, which can exceed 5s under parallel load.
  await expect(page).toHaveURL('/privacy', { timeout: 20_000 });
  await expect(
    page.getByRole('heading', { level: 1, name: 'Privacy Policy' }),
  ).toBeVisible();
  const googleSection = page.getByRole('region', { name: 'Google user data' });
  await expect(googleSection).toContainText('drive.file');
  await expect(googleSection).toContainText('Limited Use requirements');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('shares the public footer without leaking sign-in onto unavailable hosts', async ({
  page,
}) => {
  await page.goto('/');
  const footer = page.getByRole('contentinfo');
  await expect(page.getByRole('banner')).toContainText(
    'A little more like home.',
  );
  await expect(footer).not.toContainText('A little more like home.');
  await expect(footer.getByRole('img')).toHaveCount(0);
  await expect(footer).toContainText('Homeish by Abhishek Patel');
  await expect(
    footer.getByRole('link', { name: 'Privacy Policy' }),
  ).toHaveAttribute('href', '/privacy');
  await expect(footer.getByRole('link', { name: 'Contact' })).toHaveAttribute(
    'href',
    '/#your-society',
  );
  await expect(footer.getByRole('link', { name: 'Sign In' })).toHaveAttribute(
    'href',
    '/login',
  );
  await expect(footer.getByRole('link', { name: 'Demo' })).toHaveAttribute(
    'href',
    'http://demo.localhost:3000',
  );
  await expect(page.getByText('Not open for live society use.')).toHaveCount(0);

  await page.goto('/privacy');
  await expect(
    page.getByRole('contentinfo').getByRole('link', { name: 'Sign In' }),
  ).toBeVisible();

  await page.goto('http://maplewood.localhost:3000/');
  const unavailableFooter = page.getByRole('contentinfo');
  await expect(
    unavailableFooter.getByRole('link', { name: 'Sign In' }),
  ).toHaveCount(0);
  await expect(
    unavailableFooter.getByRole('link', { name: 'Privacy Policy' }),
  ).toHaveAttribute('href', 'http://localhost:3000/privacy');

  await page.goto('http://demo.localhost:3000/');
  const demoFooter = page.getByRole('contentinfo');
  await expect(
    demoFooter.getByRole('link', { name: 'Contact' }),
  ).toHaveAttribute('href', 'http://localhost:3000/#your-society');
  await expect(demoFooter.getByRole('link', { name: 'Sign In' })).toHaveCount(
    0,
  );
});

test('renders the email-code sign-in screen accessibly', async ({ page }) => {
  await page.goto('/login');
  await expect(
    page.getByRole('heading', { name: 'Welcome to Homeish' }),
  ).toBeVisible();
  await expect(page.getByLabel('Email Address')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send Code' })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('renders the isolated developer password and MFA screen accessibly', async ({
  page,
}) => {
  await page.goto('/developer/login');
  await expect(
    page.getByRole('heading', { name: 'Developer Sign In' }),
  ).toBeVisible();
  await expect(page.getByLabel('Developer Email')).toBeVisible();
  await expect(page.getByLabel('Password')).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('returns an unauthenticated session to sign-in without an open redirect', async ({
  page,
}) => {
  await page.goto('/session');
  await expect(page).toHaveURL(/\/session-expired\?returnTo=%2Fsession$/);
  await expect(
    page.getByRole('heading', { name: 'Your Session Has Ended' }),
  ).toBeVisible();

  await page.goto('/session-expired?returnTo=https%3A%2F%2Fattacker.test');
  await expect(page.getByRole('link', { name: 'Sign In' })).toHaveAttribute(
    'href',
    '/login?returnTo=%2Fsession',
  );
});

for (const width of [390, 1280]) {
  test(`returns signed-out Notifications to sign-in at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/notifications');
    await expect(page).toHaveURL('/login');
    await expect(
      page.getByRole('heading', { name: 'Welcome to Homeish' }),
    ).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });
}

test('marketing reflows from phone to desktop and society-address errors stay explicit', async ({
  page,
}) => {
  for (const theme of ['light', 'dark'] as const) {
    await page.context().addCookies([
      {
        name: 'homeish-theme',
        value: theme,
        domain: '127.0.0.1',
        path: '/',
      },
    ]);
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    for (const width of [320, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    }
  }
  await page.setViewportSize({ width: 390, height: 900 });
  await page
    .getByLabel('Society Address Name', { exact: true })
    .fill('https://bad.test');
  await page.getByRole('button', { name: 'Open Society' }).click();
  await expect(page.locator('#society-error')).toContainText(
    'not a full website URL',
  );
  await page
    .getByLabel('Society Address Name', { exact: true })
    .fill('maplewood');
  await page.getByRole('button', { name: 'Open Society' }).click();
  await expect(page).toHaveURL('http://maplewood.localhost:3000/');
  await expect(
    page.getByRole('heading', { name: 'Maplewood is not open yet' }),
  ).toBeVisible();
  const societyPage = page.getByRole('main');
  await expect(societyPage.getByRole('button')).toHaveCount(0);
  await expect(societyPage.getByRole('textbox')).toHaveCount(0);
});

test('demo picker lists both societies and all six Try as roles', async ({
  page,
}) => {
  const response = await page.goto('http://demo.localhost:3000');
  expect(response?.headers()['x-robots-tag']).toBe('noindex, nofollow');
  await expect(
    page.getByRole('heading', {
      name: 'Explore Homeish with Made-up Data',
    }),
  ).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(2);
  await expect(page.getByRole('button', { name: /^Try as / })).toHaveCount(6);
  await page.getByRole('tab', { name: /Gulmohar Apartments/ }).click();
  await expect(
    page.getByRole('button', {
      name: /Try as Housekeeping supervisor/,
    }),
  ).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('rejects unconfigured hosts and beta on the shared deployment', async ({
  request,
}) => {
  for (const host of [
    'unknown.homeish.vercel.app',
    'beta.homeish.vercel.app',
    'demo.homeish.vercel.app',
  ]) {
    const response = await request.get('/', { headers: { Host: host } });
    expect(response.status()).toBe(404);
    expect(response.headers()['x-robots-tag']).toBe('noindex, nofollow');
  }
  const maplewood = await request.get('/', {
    headers: { Host: 'maplewood-homeish.vercel.app' },
  });
  expect(maplewood.status()).toBe(200);
  expect(maplewood.headers()['x-robots-tag']).toBe('noindex, nofollow');
  expect(await maplewood.text()).toContain('Maplewood is not open yet');
  const demo = await request.get('/', {
    headers: {
      Host: 'demo.localhost',
      'x-homeish-surface': 'maplewood',
    },
  });
  expect(await demo.text()).toContain('Explore Homeish with Made-up Data');
  expect(await demo.text()).not.toContain('Maplewood is not open yet');
  const blockedLogin = await request.get('/login', {
    headers: { Host: 'maplewood-homeish.vercel.app' },
  });
  expect(blockedLogin.status()).toBe(404);
});
