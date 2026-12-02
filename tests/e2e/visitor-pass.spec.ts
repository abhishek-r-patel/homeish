// Verify native, clipboard and fallback guest-pass sharing with synthetic data.
import { expect, test } from './fixtures';

test('copies the complete guest-pass message and records the channel', async ({
  context,
  page,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/fixtures/visitor-pass');
  await page.getByRole('button', { name: 'Copy' }).click();

  await expect(page.getByText('Copied', { exact: true }).first()).toBeVisible();
  await expect(page.getByLabel('Recorded share channels')).toHaveText('copy');
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain(
    'Guest pass for Aarav Mehta at Green Meadows Residency.',
  );
  expect(copied).toContain('Valid from: 2 Dec 2026, 10:00 am');
  expect(copied).toContain('Valid until: 2 Dec 2026, 9:00 pm');
  expect(copied).toContain('Single-use entry code: 123456');
});

test('uses the native share sheet with a QR file where supported', async ({
  page,
}) => {
  await page.addInitScript(() => {
    type CapturedShare = {
      files: number;
      text: string;
      title: string;
      type: string | undefined;
    };
    const state = window as typeof window & {
      capturedGuestShare?: CapturedShare;
    };
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: () => true,
    });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data: ShareData) => {
        state.capturedGuestShare = {
          files: data.files?.length ?? 0,
          text: data.text ?? '',
          title: data.title ?? '',
          type: data.files?.[0]?.type,
        };
      },
    });
  });
  await page.goto('/fixtures/visitor-pass');
  await page.getByRole('button', { name: 'Share', exact: true }).click();

  await expect(page.getByText('Share opened.')).toBeVisible();
  await expect(page.getByLabel('Recorded share channels')).toHaveText(
    'share_sheet',
  );
  const captured = await page.evaluate(
    () =>
      (
        window as typeof window & {
          capturedGuestShare?: {
            files: number;
            text: string;
            title: string;
            type?: string;
          };
        }
      ).capturedGuestShare,
  );
  expect(captured).toMatchObject({
    files: 1,
    title: 'Guest pass for Aarav Mehta',
    type: 'image/png',
  });
  expect(captured?.text).toContain('Green Meadows Residency');
  expect(captured?.text).toContain('123456');
});

test('shows audited WhatsApp and email fallbacks without a share sheet', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: undefined,
    });
  });
  await page.goto('/fixtures/visitor-pass');
  await page.getByRole('button', { name: 'Share', exact: true }).click();

  await expect(page.getByRole('link', { name: 'WhatsApp' })).toHaveAttribute(
    'href',
    /^https:\/\/wa\.me\/\?text=/,
  );
  await expect(page.getByRole('link', { name: 'Email' })).toHaveAttribute(
    'href',
    /^mailto:\?subject=/,
  );
  await expect(page.getByLabel('Recorded share channels')).toBeEmpty();
});

test('localizes the guest-pass labels and validity window', async ({
  page,
}) => {
  await page.goto('/fixtures/visitor-pass?locale=hi');

  await expect(page.getByText('Aarav Mehta का प्रवेश कोड')).toBeVisible();
  await expect(page.getByText('एक बार इस्तेमाल के लिए')).toBeVisible();
});
