// Exercise P44's synthetic create, locked publication and committee read-only journeys.
import { expect, test } from './fixtures';
import AxeBuilder from '@axe-core/playwright';

test('shared confirmation keeps focus and submits only after confirmation', async ({
  page,
}) => {
  await page.goto('/fixtures/document');
  const archive = page.getByRole('button', { name: 'Archive Bylaws' });
  await archive.click();

  const dialog = page.getByRole('dialog');
  await expect(
    dialog.getByRole('heading', { name: 'Archive Bylaws' }),
  ).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(archive).toBeVisible();
  await expect(page.getByText('Folder archived.')).toHaveCount(0);

  await archive.click();
  await dialog.getByRole('button', { name: 'Archive Bylaws' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Folder archived.')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Restore Bylaws' }),
  ).toBeVisible();
});

test('document short forms open on demand and protect dirty edits', async ({
  page,
}) => {
  const documentId = 'e1d55fc3-0751-4b79-86c1-5b3e25942392';

  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/fixtures/document');
    await expect(
      page.getByRole('button', { name: 'Publish document' }),
    ).toBeVisible();
    await expect(page.getByLabel('Folder name')).toHaveCount(0);
    await expect(page.getByLabel('Publish to')).toHaveCount(0);

    await page.getByRole('button', { name: 'Publish document' }).click();
    const publishDialog = page.getByRole('dialog');
    await expect(publishDialog.getByLabel('Publish to')).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await publishDialog.getByRole('button', { name: 'Close dialog' }).click();
    await expect(publishDialog).toHaveCount(0);

    await page.getByRole('button', { name: 'Edit Bylaws' }).click();
    const editFolderDialog = page.getByRole('dialog');
    await editFolderDialog.getByLabel('Folder name').fill('Society bylaws');
    await editFolderDialog
      .getByRole('button', { name: 'Close dialog' })
      .click();
    await expect(
      editFolderDialog.getByRole('heading', { name: 'Leave without saving?' }),
    ).toBeVisible();
    await editFolderDialog
      .getByRole('button', { name: 'Cancel', exact: true })
      .click();
    await expect(editFolderDialog.getByLabel('Folder name')).toHaveValue(
      'Society bylaws',
    );
    await editFolderDialog
      .getByRole('button', { name: 'Close dialog' })
      .click();
    await editFolderDialog.getByRole('button', { name: 'Leave' }).click();
    await expect(editFolderDialog).toHaveCount(0);

    await page.goto(`/fixtures/document?document=${documentId}`);
    const versionHistory = page.getByRole('region', {
      name: /Version history: Society bylaws 2026/,
    });
    await expect(page.getByLabel('New version file')).toHaveCount(0);
    await expect(versionHistory.getByLabel('Title')).toHaveCount(0);
    await page.getByRole('button', { name: 'Publish a new version' }).click();
    await expect(
      page
        .getByRole('dialog')
        .getByRole('button', { name: 'New version file' }),
    ).toBeVisible();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Close dialog' })
      .click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.getByRole('button', { name: 'Edit details' }).click();
    await expect(page.getByRole('dialog').getByLabel('Title')).toBeVisible();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Close dialog' })
      .click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
});

test('add-folder dialog closes after a successful save', async ({ page }) => {
  await page.goto('/fixtures/document');
  await page.getByRole('button', { name: 'Add folder' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Folder name').fill('Insurance');
  await dialog.getByRole('button', { name: 'Add folder' }).click();

  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Folder saved.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Insurance' })).toBeVisible();
});

test('shared action forms protect unsaved values before route changes', async ({
  page,
}) => {
  await page.goto('/fixtures/document');
  const title = page.getByLabel('Record title');
  await title.fill('Unsaved governance draft');
  await page.evaluate(() => {
    const link = document.createElement('a');
    link.href = '/fixtures/vendor';
    link.id = 'fixture-navigation-check';
    link.textContent = 'Open vendor fixture';
    document.body.append(link);
  });

  await page.locator('#fixture-navigation-check').click();
  const prompt = page.getByRole('dialog');
  await expect(
    prompt.getByRole('heading', { name: 'Leave without saving?' }),
  ).toBeVisible();
  await prompt.getByRole('button', { name: 'Cancel' }).click();
  await expect(title).toHaveValue('Unsaved governance draft');

  await page.locator('#fixture-navigation-check').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Leave' }).click();
  await expect(page).toHaveURL(/\/fixtures\/vendor$/);
});

test('official case log stays admin-only and accessible on phones', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/fixtures/document');
  await expect(
    page.getByRole('heading', { name: 'Official correspondence and cases' }),
  ).toBeVisible();
  await expect(
    page.getByText('These records are not legal advice or certification.'),
  ).toBeVisible();
  await expect(
    page.getByText('Official correspondence', { exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('creates a factual governance record from paginated local sources', async ({
  page,
}) => {
  await page.goto('/fixtures/document?governanceKind=validity');
  await expect(
    page.getByRole('heading', { name: 'Document governance records' }),
  ).toBeVisible();
  await page.getByLabel('Record title').fill('Synthetic validity record');
  await page.getByLabel('Issuing authority (optional)').fill('Registrar');
  await page.getByLabel('Reference (optional)').fill('REG-TEST');
  await page
    .getByLabel('Document version evidence (optional for drafts)')
    .selectOption('f2d55fc3-0751-4b79-86c1-5b3e25942392');
  await page.getByRole('button', { name: 'Add record' }).click();
  await expect(page.getByText('Governance record saved.')).toBeVisible();
});

test('keeps house-rule publication locked and committee controls read-only', async ({
  page,
}) => {
  await page.goto(
    '/fixtures/document?governanceKind=house_rule&governanceSourceKind=document_version',
  );
  await expect(
    page.getByRole('heading', { name: 'Add governance record' }),
  ).toBeVisible();
  await expect(
    page.getByText('Publishing is locked', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/Qualified legal review/)).toBeVisible();

  await page.getByLabel('Viewer', { exact: true }).selectOption('committee');
  await expect(
    page.getByRole('heading', { name: 'Add governance record' }),
  ).toHaveCount(0);
  await expect(page.getByText('Read-only view')).toBeVisible();
});
