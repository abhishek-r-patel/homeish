// Verify the monthly collection report, the dues follow-up list and the meeting summary with synthetic data.
import { expect, test } from './fixtures';

test('shows monthly collection with totals, a blank percent for unbilled months and an admin-only CSV', async ({
  page,
}) => {
  await page.goto('/fixtures/admin-reports?view=collection');
  const report = page.getByRole('region', { name: 'Monthly Collection' });
  await expect(report.getByText('Rs. 95000.00').first()).toBeVisible();
  await expect(report.getByText('94.7%').first()).toBeVisible();
  await expect(
    report.getByRole('img', {
      name: 'Amount Billed vs Collected Each Month.',
    }),
  ).toBeVisible();
  const table = report.getByRole('table', { name: 'Monthly Collection' });
  await expect(table.getByRole('row')).toHaveCount(3);
  await expect(table.getByRole('row').last()).toContainText('—');
  await expect(
    report.getByRole('link', { name: 'This Financial Year' }),
  ).toHaveAttribute('href', /period=fy/);
  await expect(
    report.getByRole('link', { name: 'Last 12 Months' }),
  ).toHaveAttribute('aria-current', 'true');
  await expect(
    report.getByRole('link', { name: 'Download Monthly Collection CSV' }),
  ).toHaveAttribute('href', '/api/billing/monthly-collection?period=12m');

  await page.goto('/fixtures/admin-reports?view=collection&state=committee');
  await expect(
    page.getByRole('link', { name: 'Download Monthly Collection CSV' }),
  ).toHaveCount(0);
});

test('large collection figures wrap at digit-group boundaries without page overflow', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/fixtures/admin-reports?view=collection&state=large');
  const amount = page
    .getByRole('region', { name: 'Monthly Collection' })
    .locator('.text-display')
    .first();
  await expect(amount).toBeVisible();
  await expect(amount).toHaveText('Rs. 9876543210987.00');
  await expect(amount).toHaveClass(/break-normal/);
  await expect(amount.locator('wbr')).toHaveCount(5);

  for (const width of [320, 360, 600, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    if (width === 320) {
      const lines = await amount.evaluate((element) => {
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        const lineText = new Map<number, string>();
        while (walker.nextNode()) {
          const node = walker.currentNode;
          if (node.nodeType !== Node.TEXT_NODE) continue;
          const text = node as Text;
          for (let index = 0; index < text.length; index += 1) {
            const range = document.createRange();
            range.setStart(text, index);
            range.setEnd(text, index + 1);
            const top = Math.round(range.getBoundingClientRect().top);
            lineText.set(top, `${lineText.get(top) ?? ''}${text.data[index]}`);
          }
        }
        return [...lineText.values()].map((line) => line.trim());
      });
      expect(lines.length).toBeGreaterThan(1);
      expect(
        lines
          .slice(0, -1)
          .every((line) => line.replace(/\D/g, '').length % 2 === 0),
      ).toBe(true);
    }
  }
});

test('lists units with unpaid dues and asks before downloading contact details', async ({
  page,
}) => {
  await page.goto('/fixtures/admin-reports?view=follow-up');
  await expect(
    page.getByText('Purpose: dues follow-up by the admin.', { exact: false }),
  ).toBeVisible();
  const table = page.getByRole('table', { name: 'Dues Follow-up' });
  await expect(table.getByRole('row')).toHaveCount(3);
  await expect(table.getByRole('link', { name: 'A-101' })).toHaveAttribute(
    'href',
    /\/admin\/billing\/units\/4b1f6a0e/,
  );
  await expect(table).toContainText('A payment is awaiting confirmation');
  await expect(table).toContainText('No active owner or tenant');

  await page
    .getByRole('button', { name: 'Download Follow-up List CSV' })
    .click();
  const dialog = page.getByRole('dialog', {
    name: 'Download Contact Details?',
  });
  await expect(dialog).toContainText('Keep it private');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);

  await page.route('**/api/billing/dues-follow-up', (route) =>
    route.fulfill({
      body: 'Unit\r\nA-101\r\n',
      headers: {
        'content-disposition': 'attachment; filename="dues-follow-up.csv"',
        'content-type': 'text/csv; charset=utf-8',
      },
    }),
  );
  await page
    .getByRole('button', { name: 'Download Follow-up List CSV' })
    .click();
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Download CSV' }).click();
  expect((await download).suggestedFilename()).toBe('dues-follow-up.csv');

  await page.goto('/fixtures/admin-reports?view=follow-up&state=empty');
  await expect(page.getByText('No Unpaid Dues')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Download Follow-up List CSV' }),
  ).toHaveCount(0);
});

test('summarises meetings and lists open action items by person without ranking', async ({
  page,
}) => {
  await page.goto('/fixtures/admin-reports?view=meeting');
  await expect(
    page.getByRole('heading', { name: 'Meeting Summary' }),
  ).toBeVisible();
  await expect(page.getByText('62.5%')).toBeVisible();
  const owners = page.getByRole('table', {
    name: 'Open Action Items by Person',
  });
  await expect(owners.getByRole('row')).toHaveCount(3);
  await expect(owners.getByRole('row').nth(1)).toContainText('Ravi Shah');

  await page.goto('/fixtures/admin-reports?view=meeting&state=empty');
  await expect(page.getByText('No Open Action Items')).toBeVisible();
  await expect(page.getByText('Not available')).toBeVisible();
});

test('translates the new reports into Hindi', async ({ page }) => {
  await page.goto('/fixtures/admin-reports?view=meeting&locale=hi');
  await expect(page.getByRole('heading', { name: 'बैठक सारांश' })).toBeVisible();
  await page.goto('/fixtures/admin-reports?view=collection&locale=hi');
  await expect(page.getByRole('heading', { name: 'मासिक वसूली' })).toBeVisible();
});
