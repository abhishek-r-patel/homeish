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
    page.getByRole('region', { name: 'Quick actions' }),
  ).toContainText('Post a notice');
  await expect(
    page
      .getByRole('region', { name: 'Coming up' })
      .getByRole('link', { name: /Annual general meeting/ }),
  ).toHaveAttribute('href', /\/admin\/meetings\/b1d55fc3/);
  const attention = page.getByRole('region', { name: 'Needs attention' });
  await expect(
    attention.getByRole('link', { name: /AMC contracts ending soon/ }),
  ).toHaveAttribute('href', '/admin/amc?status=urgent');
  await expect(
    attention.getByRole('link', { name: /Payments to confirm/ }),
  ).toHaveAttribute('href', '/admin/billing?tab=payments');
  await expect(attention).toContainText('1 out of stock');
  const activity = page.getByRole('region', { name: 'Society activity' });
  await expect(activity.getByRole('listitem')).toHaveCount(3);
  await expect(
    activity.getByRole('link', { name: /New registration/ }),
  ).toHaveAttribute('href', '/admin/members');
  const actions = page.getByRole('region', { name: 'Admin actions' });
  await expect(actions.getByRole('listitem')).toHaveCount(2);
  await expect(actions).toContainText('Payment confirmed');
  await expect(actions).toContainText('Committee');
  await expect(
    page.getByRole('img', { name: 'Collection trend' }),
  ).toBeVisible();
  await expect(page.getByRole('img', { name: /Collected %: / })).toBeVisible();
});

test('shows the collections holo card and module icons in the admin frame', async ({
  page,
}) => {
  await page.goto('/fixtures/admin-home');
  const today = page.getByRole('region', { name: 'Today' });
  await expect(today.locator('a.holo-surface')).toContainText(
    'Collected this month',
  );
  await expect(today.locator('svg').first()).toBeVisible();
  await expect(
    page
      .getByRole('region', { name: 'Needs attention' })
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
    page.getByRole('region', { name: 'Society activity' }),
  ).toBeVisible();
  await expect(page.getByRole('region', { name: 'Admin actions' })).toHaveCount(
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
  const searchDialog = page.getByRole('dialog', { name: 'Quick jump' });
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
    searchDialog.getByRole('link', { name: 'Post a notice' }),
  ).toHaveAttribute('aria-current', 'true');
  await searchDialog.getByRole('searchbox').press('ArrowUp');
  await searchDialog.getByRole('searchbox').press('Enter');
  await expect(page).toHaveURL(/fixtures\/admin-home\?jump=billing/);

  await page.goto('/fixtures/admin-home');
  await page.getByRole('button', { name: 'Quick create' }).click();
  const createDialog = page.getByRole('dialog', { name: 'Quick create' });
  await expect(
    createDialog.getByRole('link', { name: 'Post a notice' }),
  ).toBeVisible();
  await createDialog.getByRole('button', { name: 'Close dialog' }).click();

  await page.getByRole('button', { name: 'Edit actions' }).click();
  const editDialog = page.getByRole('dialog', { name: 'Edit quick actions' });
  await expect(editDialog.getByText('Generate monthly bills')).toBeVisible();
  await editDialog.getByRole('button', { name: 'Save actions' }).click();
  await expect(editDialog).not.toBeVisible();
});

test('marks failed sections unavailable with a retry instead of showing zero', async ({
  page,
}) => {
  await page.goto('/fixtures/admin-home?state=unavailable');
  const today = page.getByRole('region', { name: 'Today' });
  await expect(
    today.getByRole('link', { name: /Open requests.*Unavailable/ }),
  ).toHaveAttribute('href', '/admin');
  await expect(
    today.getByRole('link', { name: /Visitors today/ }),
  ).toContainText('12');
  for (const name of ['Society activity', 'Admin actions']) {
    await expect(
      page.getByRole('region', { name }).getByRole('link', { name: 'Retry' }),
    ).toBeVisible();
  }
  await expect(
    page
      .getByRole('region', { name: 'Needs attention' })
      .getByRole('link', { name: 'Retry' }),
  ).toHaveCount(3);
});

test('explains empty, suspended and loading states', async ({ page }) => {
  await page.goto('/fixtures/admin-home?state=empty');
  await expect(page.getByText('Your week is clear')).toBeVisible();
  await expect(page.getByText('No recent activity')).toBeVisible();
  await expect(page.getByText('No admin actions this week')).toBeVisible();
  await expect(page.getByRole('link', { name: /Visitors today/ })).toHaveCount(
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
