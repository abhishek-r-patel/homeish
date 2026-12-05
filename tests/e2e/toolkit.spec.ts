// Verify the P35 society profile checklist, adoption tracker, action-plan workspace and "My tasks" with synthetic fixtures.
import { expect, test, type Page } from './fixtures';

async function openScreen(page: Page, screen: string, role = 'admin') {
  await page.goto('/fixtures/toolkit');
  await page.getByLabel('Fixture role').selectOption(role);
  await page.getByLabel('Fixture screen').selectOption(screen);
}

function tile(page: Page, label: string) {
  return page.getByText(label, { exact: true }).locator('..');
}

test('society profile shows the advisory checklist and hides restricted fields from committee', async ({
  page,
}) => {
  await openScreen(page, 'profile');
  await expect(
    page.getByText('10 of 11 required fields filled', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(
      'Advisory only. Missing details never block anything in Homeish.',
    ),
  ).toBeVisible();
  await expect(page.getByText('ABCDE1234F', { exact: true })).toBeVisible();
  await expect(page.getByText('Not added').first()).toBeVisible();

  await page.getByRole('button', { name: 'Edit Profile' }).click();
  await page.getByLabel('PIN Code').fill('0123');
  await page.getByRole('button', { name: 'Save Profile' }).click();
  await expect(page.getByText('Enter a 6-digit PIN code.')).toBeVisible();
  await page.getByLabel('PIN Code').fill('400002');
  await page.getByRole('button', { name: 'Save Profile' }).click();
  await expect(
    page.getByText('Society profile saved. (synthetic, nothing saved)'),
  ).toBeVisible();

  await page.getByLabel('Fixture role').selectOption('committee');
  await expect(page.getByText('ABCDE1234F', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Edit Profile' })).toHaveCount(
    0,
  );
  await expect(
    page.getByText(
      'Society PAN, bank details and office-bearer mobile numbers are shown to admins only.',
    ),
  ).toBeVisible();
});

test('adoption tracker summarises modules and saves an admin edit without toggling modules', async ({
  page,
}) => {
  await openScreen(page, 'adoption');
  await expect(tile(page, 'In Use or Mastered')).toContainText('1');
  await expect(tile(page, 'Review Due')).toContainText('1');
  await expect(tile(page, 'High Priority, Not Started')).toContainText('1');
  const amenity = page.getByRole('listitem', { name: 'Amenity Booking' });
  await expect(amenity.getByText('Module is off')).toBeVisible();

  await amenity.getByRole('button', { name: 'Edit' }).click();
  await amenity.getByLabel('Status').selectOption('exploring');
  await amenity
    .getByLabel('Owner')
    .selectOption({ label: 'Ravi Shah · A-204' });
  await expect(
    amenity.getByLabel('Owner').locator('option', { hasText: 'Meera Iyer' }),
  ).toHaveCount(0);
  await amenity.getByRole('button', { name: 'Save Adoption' }).click();
  await expect(
    amenity.getByText('Adoption saved. (synthetic, nothing saved)'),
  ).toBeVisible();

  await page.getByLabel('Fixture role').selectOption('committee');
  await expect(page.getByRole('button', { name: 'Edit' })).toHaveCount(0);
});

test('action plans show summaries, a weekly timeline and protect linked meeting actions', async ({
  page,
}) => {
  await openScreen(page, 'plans');
  await expect(tile(page, 'Overdue')).toContainText('1');
  await expect(tile(page, 'Overall Progress')).toContainText('45%');
  await expect(tile(page, 'Due in Next 7 Days')).toContainText('1');

  const linked = page.getByRole('listitem', {
    name: 'Check fire-safety equipment and emergency contacts',
  });
  await expect(linked).toContainText('Upcoming');
  await linked
    .getByRole('button', {
      name: 'Actions for Check fire-safety equipment and emergency contacts',
    })
    .click();
  await page.getByRole('menuitem', { name: 'Edit Task' }).click();
  await expect(
    linked.getByLabel('Status').locator('option[value="done"]'),
  ).toBeDisabled();
  await linked.getByLabel('Linked Meeting Action').selectOption('');
  await expect(
    linked.getByLabel('Status').locator('option[value="done"]'),
  ).toBeEnabled();

  await page.getByRole('button', { name: 'Weekly Timeline' }).click();
  await expect(
    page.getByText('Week 2', { exact: false }).first(),
  ).toBeVisible();
  await expect(page.getByText('Week 13', { exact: false })).toBeVisible();

  await page.getByRole('button', { name: 'Add Task' }).click();
  const form = page.locator('form').filter({ hasText: 'Start Day' }).last();
  await form.getByLabel('Title').fill('Collect insurance quotes');
  await form.getByLabel('Start Day').fill('20');
  await form.getByLabel('End Day').fill('10');
  await form.getByRole('button', { name: 'Add Task' }).click();
  await expect(
    form.getByText('The end day must be on or after the start day.'),
  ).toBeVisible();
  await form.getByLabel('End Day').fill('30');
  await form.getByRole('button', { name: 'Add Task' }).click();
  await expect(form).toHaveCount(0);
  await expect(
    page.getByRole('status').filter({ hasText: 'Task saved.' }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'New Plan' }).click();
  await page.getByRole('button', { name: 'Create from Sample' }).click();
  await expect(
    page.getByRole('button', { name: 'Create from Sample' }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('status').filter({ hasText: 'Plan created.' }),
  ).toBeVisible();
});

test('admin removes a task with a reason and confirmation; committee cannot remove it', async ({
  page,
}) => {
  await openScreen(page, 'plans', 'committee');
  await expect(
    page.getByRole('button', { name: 'Remove Task', exact: true }),
  ).toHaveCount(0);
  await page.getByLabel('Fixture role').selectOption('admin');
  const task = page.getByRole('listitem', {
    name: 'Check fire-safety equipment and emergency contacts',
  });
  await task
    .getByRole('button', {
      name: 'Actions for Check fire-safety equipment and emergency contacts',
    })
    .click();
  await page.getByRole('menuitem', { name: 'Remove Task' }).click();
  let dialog = page.getByRole('dialog');
  await dialog
    .getByLabel('Reason for removal (required)')
    .fill('Duplicate planning task');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(task).toBeVisible();

  await task
    .getByRole('button', {
      name: 'Actions for Check fire-safety equipment and emergency contacts',
    })
    .click();
  await page.getByRole('menuitem', { name: 'Remove Task' }).click();
  dialog = page.getByRole('dialog');
  await dialog
    .getByLabel('Reason for removal (required)')
    .fill('Duplicate planning task');
  await dialog.getByRole('button', { name: 'Remove Task' }).click();
  await expect(task).toHaveCount(0);
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: 'Task removed. Its history is retained.' }),
  ).toBeVisible();
});

test('my tasks is read-only and lists only the member’s own tasks', async ({
  page,
}) => {
  await openScreen(page, 'my_tasks', 'resident');
  await expect(page.getByRole('heading', { name: 'My Tasks' })).toBeVisible();
  await expect(
    page.getByText('Check fire-safety equipment and emergency contacts'),
  ).toBeVisible();
  await expect(
    page.getByText('Review maintenance charge heads and due dates'),
  ).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Edit Task' })).toHaveCount(0);

  await page.getByLabel('Fixture scenario').selectOption('empty');
  await expect(page.getByText('No Tasks Assigned to You')).toBeVisible();
});
