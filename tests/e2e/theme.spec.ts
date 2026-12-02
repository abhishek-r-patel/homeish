// Verify saved, phone-driven and profile-controlled colour themes.
import { expect, test } from './fixtures';

test('applies a saved dark choice before the page is visible', async ({
  page,
}) => {
  await page.addInitScript(() => {
    document.cookie = 'homeish-theme=dark; Path=/';
    requestAnimationFrame(() => {
      (window as typeof window & { firstPaintTheme?: string }).firstPaintTheme =
        document.documentElement.dataset.theme;
    });
  });
  await page.goto('/fixtures/theme');

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByLabel('Colour theme')).toHaveValue('dark');
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as typeof window & { firstPaintTheme?: string })
            .firstPaintTheme,
      ),
    )
    .toBe('dark');
});

test('follows phone colour changes until the person saves a theme', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(() => {
    if (!document.cookie.includes('homeish-theme=')) {
      document.cookie = 'homeish-theme=system; Path=/';
    }
  });
  await page.goto('/fixtures/theme');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

  await page.getByLabel('Colour theme').selectOption('dark');
  await expect(page.getByText('Theme changed for this device.')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect
    .poll(() =>
      page.evaluate(
        () => document.cookie.match(/(?:^|; )homeish-theme=([^;]*)/)?.[1],
      ),
    )
    .toBe('dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByLabel('Colour theme')).toHaveValue('dark');
});

test('reports a storage failure without pretending the choice was saved', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(Document.prototype, 'cookie', {
      configurable: true,
      get: () => '',
      set: () => {
        throw new DOMException('Cookies disabled', 'SecurityError');
      },
    });
  });
  await page.goto('/fixtures/theme');
  await page.getByLabel('Colour theme').selectOption('dark');

  await expect(
    page.getByText(
      'This browser cannot save the theme choice. Check its storage setting.',
    ),
  ).toBeVisible();
  await expect(page.getByLabel('Colour theme')).toHaveValue('system');
});

test('translates the device-only explanation in Hindi', async ({ page }) => {
  await page.goto('/fixtures/theme?locale=hi');
  await expect(page.getByLabel('रंग वाली थीम')).toBeVisible();
  await expect(
    page.getByText(
      'इस डिवाइस पर सहेजा गया। इससे आपका होमिश खाता या कोई दूसरी डिवाइस नहीं बदलती।',
    ),
  ).toBeVisible();
});
