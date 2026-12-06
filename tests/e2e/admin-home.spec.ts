// Verify admin-home sections, role differences, unavailable states and Hindi copy with synthetic data.
import { expect, test } from './fixtures';

test('shows four figures, quick actions, Coming up and both activity lists', async ({
  page,
}) => {
  await page.goto('/fixtures/admin-home');
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await expect(
    page.getByText('Getting started', { exact: true }),
  ).toBeVisible();
  const today = page.getByRole('region', { name: 'Today' });
  await expect(today.getByRole('listitem')).toHaveCount(4);
  await expect(today.getByRole('link', { name: /Outstanding/ })).toContainText(
    '₹12,500.00',
  );
  await expect(
    page.getByRole('region', { name: 'Quick Actions' }),
  ).toContainText('Post a Notice');
  await expect(
    page
      .getByRole('region', { name: 'Coming Up' })
      .getByRole('link', { name: /Annual general meeting/ }),
  ).toHaveAttribute('href', /\/admin\/meetings\/b1d55fc3/);
  const attention = page.getByRole('region', { name: 'Needs Attention' });
  await expect(
    attention.getByRole('link', { name: /AMC Contracts Ending Soon/ }),
  ).toHaveAttribute('href', '/admin/amc?status=urgent');
  await expect(
    attention.getByRole('link', { name: /Payments to Confirm/ }),
  ).toHaveAttribute('href', '/admin/billing?tab=payments');
  await expect(attention).toContainText('1 out of stock');
  const activity = page.getByRole('region', { name: 'Society Activity' });
  await expect(activity.getByRole('listitem')).toHaveCount(3);
  await expect(
    activity.getByRole('link', { name: /New Registration/ }),
  ).toHaveAttribute('href', '/admin/members');
  const actions = page.getByRole('region', { name: 'Admin Actions' });
  await expect(actions.getByRole('listitem')).toHaveCount(2);
  await expect(actions).toContainText('Payment Confirmed');
  await expect(actions).toContainText('Committee');
  await expect(
    page.getByRole('img', { name: 'Collection Trend' }),
  ).toBeVisible();
  await expect(page.getByRole('img', { name: /Collected %: / })).toBeVisible();
});

test('keeps dashboard currency amounts on one line across screen widths', async ({
  page,
}) => {
  await page.goto('/fixtures/admin-home');
  const today = page.getByRole('region', { name: 'Today' });
  const amounts = [
    today.locator('a.holo-surface .text-display'),
    today.getByRole('link', { name: /Outstanding/ }).locator('.text-display'),
  ];

  for (const width of [320, 360, 600, 1024, 1280, 1536]) {
    await page.setViewportSize({ width, height: 900 });
    for (const amount of amounts) {
      await expect
        .poll(() =>
          amount.evaluate((element) => {
            const range = document.createRange();
            range.selectNodeContents(element);
            return new Set(
              [...range.getClientRects()].map((rect) => Math.round(rect.top)),
            ).size;
          }),
        )
        .toBe(1);
    }
  }
});

test('shows the collections holo card and module icons in the admin frame', async ({
  page,
}) => {
  await page.goto('/fixtures/admin-home');
  const today = page.getByRole('region', { name: 'Today' });
  await expect(today.locator('a.holo-surface')).toContainText(
    'Collected This Month',
  );
  await expect(today.locator('svg').first()).toBeVisible();
  await expect(
    page
      .getByRole('region', { name: 'Needs Attention' })
      .locator('svg')
      .first(),
  ).toBeVisible();

  await page.goto('/fixtures/admin-home?state=group');
  const billingCard = page.getByRole('link', {
    name: /Billing 2 waiting/,
  });
  await expect(billingCard).toContainText('2 waiting');
  await expect(billingCard.locator('svg')).toHaveCount(2);
});

test('hides the admin actions feed from committee members', async ({
  page,
}) => {
  await page.goto('/fixtures/admin-home?state=committee');
  await expect(
    page.getByRole('region', { name: 'Society Activity' }),
  ).toBeVisible();
  await expect(page.getByRole('region', { name: 'Admin Actions' })).toHaveCount(
    0,
  );
});

test('searches and opens quick-create and personal action editing', async ({
  page,
}) => {
  await page.goto('/fixtures/admin-home');
  const searchButton = page.getByRole('button', { name: 'Search Homeish' });
  await searchButton.focus();
  await searchButton.press('Control+k');
  const searchDialog = page.getByRole('dialog', { name: 'Quick Jump' });
  await searchDialog.getByRole('searchbox').fill('billing');
  await expect(
    searchDialog.getByRole('link', { name: /Billing/ }),
  ).toBeVisible();
  await expect(searchDialog.getByRole('link', { name: /A-101/ })).toBeVisible();
  await expect(
    searchDialog.getByRole('link', { name: /Synthetic Resident/ }),
  ).toBeVisible();
  await searchDialog.getByRole('searchbox').press('ArrowDown');
  await expect(
    searchDialog.getByRole('link', { name: 'Post a Notice' }),
  ).toHaveAttribute('aria-current', 'true');
  await searchDialog.getByRole('searchbox').press('ArrowUp');
  await searchDialog.getByRole('searchbox').press('Enter');
  await expect(page).toHaveURL(/fixtures\/admin-home\?jump=billing/);

  await page.goto('/fixtures/admin-home');
  await page.getByRole('button', { name: 'Quick Create' }).click();
  const createDialog = page.getByRole('dialog', { name: 'Quick Create' });
  await expect(
    createDialog.getByRole('link', { name: 'Post a Notice' }),
  ).toBeVisible();
  await createDialog.getByRole('button', { name: 'Close dialog' }).click();

  await page.getByRole('button', { name: 'Edit Actions' }).click();
  const editDialog = page.getByRole('dialog', { name: 'Edit Quick Actions' });
  await expect(editDialog.getByText('Generate Monthly Bills')).toBeVisible();
  await editDialog.getByRole('button', { name: 'Save Actions' }).click();
  await expect(editDialog).not.toBeVisible();
});

test('marks failed sections unavailable with a retry instead of showing zero', async ({
  page,
}) => {
  await page.goto('/fixtures/admin-home?state=unavailable');
  const today = page.getByRole('region', { name: 'Today' });
  await expect(
    today.getByRole('link', { name: /Open Requests.*Unavailable/ }),
  ).toHaveAttribute('href', '/admin');
  await expect(
    today.getByRole('link', { name: /Visitors Today/ }),
  ).toContainText('12');
  for (const name of ['Society Activity', 'Admin Actions']) {
    await expect(
      page.getByRole('region', { name }).getByRole('link', { name: 'Retry' }),
    ).toBeVisible();
  }
  await expect(
    page
      .getByRole('region', { name: 'Needs Attention' })
      .getByRole('link', { name: 'Retry' }),
  ).toHaveCount(3);
});

test('explains empty, suspended and loading states', async ({ page }) => {
  await page.goto('/fixtures/admin-home?state=empty');
  await expect(page.getByText('Your Week Is Clear')).toBeVisible();
  await expect(page.getByText('No Recent Activity')).toBeVisible();
  await expect(page.getByText('No Admin Actions This Week')).toBeVisible();
  await expect(page.getByRole('link', { name: /Visitors Today/ })).toHaveCount(
    0,
  );
  await page.goto('/fixtures/admin-home?state=suspended');
  await expect(
    page.getByText('This society is suspended. The dashboard is read-only.'),
  ).toBeVisible();
  await page.goto('/fixtures/admin-home?state=loading');
  await expect(
    page.getByRole('status', { name: 'Loading dashboard' }),
  ).toBeVisible();
});

test('translates the dashboard into Hindi', async ({ page }) => {
  await page.goto('/fixtures/admin-home?locale=hi');
  await expect(page.getByRole('heading', { name: 'डैशबोर्ड' })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'ध्यान देने योग्य' }),
  ).toBeVisible();
  await expect(page.getByText('भुगतान की पुष्टि हुई')).toBeVisible();
});
