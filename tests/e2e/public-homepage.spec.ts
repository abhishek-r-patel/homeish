// Verify P57 homepage evidence, contact options and enquiry form states.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

test('shows the refreshed homepage and saves a public enquiry accessibly', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/fixtures/public-homepage');
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'A clearer day for your committee. A calmer day for everyone.',
    }),
  ).toBeVisible();
  await expect(page.getByText('26 feature areas')).toBeVisible();
  await expect(
    page.getByText(
      'Homeish is currently in beta. New societies join through guided setup while testing and go-live checks continue.',
      { exact: true },
    ),
  ).toHaveCount(0);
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
  await expect(page.getByRole('main').getByRole('img')).toHaveCount(6);
  await expect(
    page.getByRole('contentinfo').getByRole('link', { name: 'Help Centre' }),
  ).toHaveAttribute('href', '/help-centre');
  const hero = page.getByRole('region', {
    name: 'A clearer day for your committee. A calmer day for everyone.',
  });
  const heroColumns = await hero.evaluate((section) => {
    const text = section.children[0];
    const preview = section.children[1];
    if (!text || !preview) {
      throw new Error('The homepage hero must have text and preview columns.');
    }
    return {
      textHeight: text.getBoundingClientRect().height,
      previewHeight: preview.getBoundingClientRect().height,
    };
  });
  expect(
    Math.abs(heroColumns.textHeight - heroColumns.previewHeight),
  ).toBeLessThanOrEqual(1);
  await expect(hero.getByRole('img')).toHaveCount(2);
  for (const screen of ['Admin Dashboard', 'Resident Home']) {
    await expect(
      hero.getByRole('button', { name: `Enlarge ${screen}` }),
    ).toBeVisible();
  }

  const plans = page.getByRole('region', {
    name: 'Plans That Grow With Your Society.',
  });
  for (const plan of ['Basic', 'Standard', 'Plus', 'Pro', 'Ultra']) {
    await expect(
      plans.getByRole('heading', { level: 3, name: plan, exact: true }),
    ).toBeVisible();
  }
  await expect(plans.getByText('Everything in Pro, plus')).toBeVisible();
  await expect(
    plans.getByText('The committee runs governance in the app.'),
  ).toBeVisible();
  await plans.getByText('Compare Plans Feature by Feature').click();
  const billingRow = plans.getByRole('row', {
    name: /Maintenance, Fines & Payments/,
  });
  await expect(billingRow.getByText('Not included')).toHaveCount(1);
  await expect(billingRow.getByText('Included', { exact: true })).toHaveCount(
    4,
  );
  await expect(plans.getByText('₹')).toHaveCount(0);
  await expect(
    page.getByRole('link', { name: 'Plans', exact: true }),
  ).toHaveAttribute('href', '#plans');
  await page
    .getByLabel('Plan You’re Interested In')
    .selectOption({ label: 'Plus' });

  await page
    .getByLabel('Your Name (required)', { exact: true })
    .fill('Synthetic Sender');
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
  await expect(page.getByLabel('Your Name (required)')).toHaveValue('');
  await expect(page.getByLabel('Plan You’re Interested In')).toHaveValue('');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('opens feature details by keyboard and distinguishes optional settings from plans', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/fixtures/public-homepage');
  await page.getByRole('link', { name: 'Features', exact: true }).click();
  const catalogue = page.locator('#features');
  await expect(catalogue.getByRole('heading', { level: 2 })).toBeInViewport();
  await expect(catalogue).toContainText('With Away Mode enabled');
  const delivery = catalogue
    .locator('details')
    .filter({ hasText: 'Delivery Management' });
  const summary = delivery.locator('summary');
  await expect(summary).toContainText(
    'Follow a parcel from arrival to collection.',
  );
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(summary).toBeFocused();
  const focusFits = await summary.evaluate((element) => {
    const style = getComputedStyle(element);
    return (
      parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth) <= 0
    );
  });
  expect(focusFits, 'The disclosure clips any outline outside its border').toBe(
    true,
  );
  await page.keyboard.press('Enter');
  await expect(delivery.getByText(/switch on parcel custody/)).toBeVisible();
  await expect(delivery.getByText('Included from: Basic')).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await page.keyboard.press('Space');
  await expect(delivery.getByText('Included from: Basic')).toBeHidden();
  await expect(summary).toBeFocused();
});

test('decodes each role’s fictional screens in both themes', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/fixtures/public-homepage');
  const gallery = page.getByRole('region', { name: 'Homeish Screens' });
  const sources = new Set<string>();
  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') {
      await page.getByRole('button', { name: 'Switch to dark theme' }).click();
    }
    for (const role of [
      'Residents',
      'Admins',
      'Guards',
      'Committee',
      'Housekeeping',
    ]) {
      await gallery.getByRole('button', { name: role, exact: true }).click();
      const previews = gallery.getByRole('img');
      await expect(previews).toHaveCount(
        ['Residents', 'Admins'].includes(role) ? 4 : 1,
      );
      for (const preview of await previews.all()) {
        await preview.scrollIntoViewIfNeeded();
        await expect(preview).toHaveAttribute('data-preview-theme', theme);
        await expect(preview).toHaveAttribute('alt', /\S/);
        sources.add(
          await preview.evaluate(async (image: HTMLImageElement) => {
            await image.decode();
            return image.currentSrc;
          }),
        );
      }
    }
  }
  expect(sources.size).toBe(22);
});

test('uses one Holo facts card, the shared Beta chip and matching themed previews', async ({
  page,
  request,
}) => {
  await page.goto('/fixtures/public-homepage?surface=beta');
  await expect(page.locator('.holo-surface')).toHaveCount(1);
  await expect(page.getByText('Beta', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Switch to dark theme' }),
  ).toBeVisible();
  await expect(page.locator('img[data-preview-theme="light"]')).toHaveCount(6);
  await expect(page.locator('img[data-preview-theme="dark"]')).toHaveCount(0);
  const residentPreview = page
    .getByRole('region', {
      name: 'A clearer day for your committee. A calmer day for everyone.',
    })
    .getByRole('img', { name: /Resident Home screen/ });
  const lightImage = await request.get(
    await residentPreview.evaluate((image: HTMLImageElement) => image.src),
  );
  expect(lightImage.ok()).toBe(true);

  await page.getByRole('button', { name: 'Switch to dark theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByText('Dark theme selected.')).toBeVisible();
  await expect(page.locator('img[data-preview-theme="dark"]')).toHaveCount(6);
  const darkImage = await request.get(
    await residentPreview.evaluate((image: HTMLImageElement) => image.src),
  );
  expect(darkImage.ok()).toBe(true);
  expect((await darkImage.body()).equals(await lightImage.body())).toBe(false);
  await expect(
    page.getByRole('button', { name: 'Switch to light theme' }),
  ).toBeVisible();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('img[data-preview-theme="dark"]')).toHaveCount(6);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('lets visitors browse each person’s screens and enlarge one', async ({
  page,
}) => {
  await page.goto('/fixtures/public-homepage');
  const gallery = page.getByRole('region', { name: 'Homeish Screens' });
  await gallery.scrollIntoViewIfNeeded();
  await expect(
    gallery.getByRole('button', { name: 'Pause Slideshow' }),
  ).toBeVisible();
  await expect(gallery.getByText('1 of 4', { exact: true })).toBeVisible();

  await gallery.getByRole('button', { name: 'Next Screen' }).click();
  await expect(gallery.getByText('2 of 4', { exact: true })).toBeVisible();
  await expect(
    gallery.getByRole('button', { name: 'Show Screen 2 of 4' }),
  ).toHaveAttribute('aria-current', 'true');
  await gallery.getByRole('button', { name: 'Show Screen 4 of 4' }).click();
  await expect(gallery.getByText('4 of 4', { exact: true })).toBeVisible();
  await expect(
    gallery.getByRole('button', { name: 'Play Slideshow' }),
  ).toBeVisible();

  await gallery.getByRole('button', { name: 'Admins' }).click();
  await expect(gallery.getByRole('button', { name: 'Admins' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(gallery.getByText('1 of 4', { exact: true })).toBeVisible();
  await gallery
    .getByRole('button', { name: 'Enlarge Admin Dashboard' })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Admin Dashboard' });
  await expect(dialog.getByRole('img')).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  await gallery.getByRole('button', { name: 'Guards' }).click();
  await expect(gallery).toContainText('Keep gate actions first');
  await expect(
    gallery.getByRole('button', { name: 'Enlarge Gate Desk' }),
  ).toBeVisible();
  await expect(
    gallery.getByRole('button', { name: 'Next Screen' }),
  ).toHaveCount(0);
  await expect(
    gallery.getByRole('button', { name: /^Show Screen/ }),
  ).toHaveCount(0);
});

test('does not start the screen slideshow when motion is reduced', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/fixtures/public-homepage');
  const gallery = page.getByRole('region', { name: 'Homeish Screens' });
  await gallery.scrollIntoViewIfNeeded();
  await expect(
    gallery.getByRole('button', { name: 'Play Slideshow' }),
  ).toBeVisible();
  await expect(gallery.getByText('1 of 4', { exact: true })).toBeVisible();
});

test('lets the developer configure the website and manage private enquiries', async ({
  page,
}) => {
  await page.goto('/fixtures/developer-website-settings');
  await page.getByLabel('Enquiries per Network per Hour').fill('8');
  await page.getByRole('button', { name: 'Save Website Settings' }).click();
  await expect(page.getByText('Website settings saved.')).toBeVisible();

  await expect(page.getByText('Plan:', { exact: true })).toBeVisible();
  await expect(page.getByText('Plus', { exact: true })).toBeVisible();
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
    page.getByRole('main').getByRole('link', { name: 'Send an Enquiry' }),
  ).toBeVisible();
  await expect(page.locator('a[href^="mailto:"]')).toHaveCount(0);
  await page.getByLabel('Your Name (required)').fill('Synthetic Sender');
  await page.getByLabel('Email', { exact: true }).fill('sender@example.test');
  await page.getByRole('button', { name: 'Send Enquiry' }).click();
  await expect(
    page.getByText('Please wait before sending another enquiry.'),
  ).toBeVisible();
  await expect(page.getByLabel('Your Name (required)')).toHaveValue(
    'Synthetic Sender',
  );
  await expect(page.getByText('Retry after 180 seconds.')).toBeVisible();
});
