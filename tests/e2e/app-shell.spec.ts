// Verify the shared Holo frame, frosted mobile tabs and developer accent.
import { expect, test } from './fixtures';

for (const [role, path] of [
  ['admin', '/fixtures/admin-home'],
  ['committee', '/fixtures/admin-home?state=committee'],
  ['resident', '/fixtures/app-shell'],
  ['housekeeping', '/fixtures/app-shell?role=housekeeping'],
  ['developer', '/fixtures/app-shell?role=developer'],
] as const) {
  test(`shows distinct destination icons in the ${role} sidebar`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(path);
    const icons = page.locator('aside nav ul a > svg');
    await expect(icons.first()).toBeVisible();
    const glyphs = await icons.evaluateAll((elements) =>
      elements.map((element) => element.innerHTML),
    );
    expect(new Set(glyphs).size).toBe(glyphs.length);
    for (const icon of await icons.all()) {
      await expect(icon).toHaveAttribute('aria-hidden', 'true');
      await expect(icon).toHaveCSS('width', '24px');
      await expect(icon).toHaveCSS('height', '24px');
    }

    if (role === 'admin') {
      const calendar = page.locator('aside a[href="/admin/calendar"] > svg');
      const glyph = await calendar.innerHTML();
      await page.setViewportSize({ width: 360, height: 900 });
      await page.getByRole('button', { name: /^More/ }).click();
      const moreCalendar = page
        .getByRole('dialog', { name: 'More', exact: true })
        .locator('a[href="/admin/calendar"] > svg');
      await expect(moreCalendar).toBeVisible();
      expect(await moreCalendar.innerHTML()).toBe(glyph);
    }
  });
}

test('frosts the resident top bar and phone tabs without losing destinations', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/fixtures/app-shell');

  const header = page.getByRole('banner');
  await expect(header).toHaveCSS('backdrop-filter', /blur/);
  await expect(
    page.getByRole('navigation', { name: 'Primary navigation' }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Visitors' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Bills' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'New' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'More' })).toBeVisible();
});

test('shows society contact and support links in the wide app footer', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/fixtures/app-shell');

  const footer = page.getByRole('contentinfo');
  await expect(footer).toBeVisible();
  await expect(footer).toContainText('Green Meadows');
  await expect(footer).toContainText('12 Lake View Road, Bengaluru');
  await expect(
    footer.getByRole('link', { name: '+91 90000 00000' }),
  ).toHaveAttribute('href', 'tel:+919000000000');
  await expect(
    footer.getByRole('link', { name: 'office@example.test' }),
  ).toHaveAttribute('href', 'mailto:office@example.test');
  await expect(footer.getByRole('link', { name: 'Help' })).toHaveAttribute(
    'href',
    '/help',
  );
  await expect(
    footer.getByRole('link', { name: 'Privacy policy' }),
  ).toHaveAttribute('href', '/privacy');
  await expect(footer).toContainText('Homeish by Abhishek Patel');
});

test('puts the society contact block at the end of More without repeating Help', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/fixtures/app-shell');
  await page.getByRole('button', { name: 'More' }).click();

  const dialog = page.getByRole('dialog', { name: 'More' });
  await expect(
    dialog.getByText('Green Meadows', { exact: true }),
  ).toBeVisible();
  await expect(
    dialog.getByRole('link', { name: 'Help', exact: true }),
  ).toHaveCount(1);
  await expect(
    dialog.getByRole('link', { name: 'Privacy policy', exact: true }),
  ).toHaveCount(1);
  await expect(dialog).toContainText('Homeish by Abhishek Patel');
});

test('keeps footer links when society contact fails to load', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/fixtures/app-shell?contact=missing');
  const footer = page.getByRole('contentinfo');
  await expect(footer).not.toContainText('Green Meadows');
  await expect(footer.getByRole('link', { name: 'Help' })).toBeVisible();
  await expect(
    footer.getByRole('link', { name: 'Privacy policy' }),
  ).toBeVisible();
  await expect(footer).toContainText('Homeish by Abhishek Patel');
});

test('excludes the app footer from guard and developer shells', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/fixtures/app-shell?role=guard');
  await expect(page.getByRole('contentinfo')).toHaveCount(0);
  await page.goto('/fixtures/app-shell?role=developer');
  await expect(page.getByRole('contentinfo')).toHaveCount(0);
});

for (const theme of ['light', 'dark'] as const) {
  test(`keeps the developer frame distinct in the ${theme} theme`, async ({
    page,
  }) => {
    await page.addInitScript((savedTheme) => {
      document.cookie = `homeish-theme=${savedTheme}; Path=/`;
    }, theme);
    await page.goto('/fixtures/app-shell?role=developer');

    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect(
      page.getByText('Developer Console', { exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('banner')).toHaveCSS('border-top-width', '4px');
    await expect(
      page.getByRole('heading', { name: 'Developer frame' }),
    ).toBeVisible();
  });
}

for (const role of ['guard', 'housekeeping'] as const) {
  test(`keeps ${role} work free of holo cards`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/fixtures/app-shell?role=${role}`);
    await expect(page.locator('.holo-surface')).toHaveCount(0);
    await expect(page.locator('.holo-surface-teal')).toHaveCount(0);
    await expect(
      page.locator('main').getByRole('heading').first(),
    ).toBeVisible();
  });
}
