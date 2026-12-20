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
      page.getByRole('button', { name: 'Publish Document' }),
    ).toBeVisible();
    await expect(page.getByLabel('Folder Name')).toHaveCount(0);
    await expect(page.getByLabel('Publish To')).toHaveCount(0);

    await page.getByRole('button', { name: 'Publish Document' }).click();
    const publishDialog = page.getByRole('dialog');
    await expect(publishDialog.getByLabel('Publish To')).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await publishDialog.getByRole('button', { name: 'Close dialog' }).click();
    await expect(publishDialog).toHaveCount(0);

    await page.getByRole('button', { name: 'Edit Bylaws' }).click();
    const editFolderDialog = page.getByRole('dialog');
    await editFolderDialog.getByLabel('Folder Name').fill('Society bylaws');
    await editFolderDialog
      .getByRole('button', { name: 'Close dialog' })
      .click();
    await expect(
      editFolderDialog.getByRole('heading', { name: 'Leave Without Saving?' }),
    ).toBeVisible();
    await editFolderDialog
      .getByRole('button', { name: 'Cancel', exact: true })
      .click();
    await expect(editFolderDialog.getByLabel('Folder Name')).toHaveValue(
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
    await expect(page.getByLabel('New Version File')).toHaveCount(0);
    await expect(versionHistory.getByLabel('Title')).toHaveCount(0);
    await page.getByRole('button', { name: 'Publish a New Version' }).click();
    await expect(
      page
        .getByRole('dialog')
        .getByRole('button', { name: 'New Version File' }),
    ).toBeVisible();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Close dialog' })
      .click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.getByRole('button', { name: 'Edit Details' }).click();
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
  await page.getByRole('button', { name: 'Add Folder' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Folder Name').fill('Insurance');
  await dialog.getByRole('button', { name: 'Add Folder' }).click();

  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Folder saved.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Insurance' })).toBeVisible();
});

test('shared action forms protect unsaved values before route changes', async ({
  page,
}) => {
  await page.goto('/fixtures/document');
  const title = page.getByLabel('Record Title');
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
    prompt.getByRole('heading', { name: 'Leave Without Saving?' }),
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
    page.getByRole('heading', { name: 'Official Correspondence and Cases' }),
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
    page.getByRole('heading', { name: 'Document Governance Records' }),
  ).toBeVisible();
  await page.getByLabel('Record Title').fill('Synthetic validity record');
  await page.getByLabel('Issuing Authority (Optional)').fill('Registrar');
  await page.getByLabel('Reference (Optional)').fill('REG-TEST');
  await page
    .getByLabel('Document version evidence (optional for drafts)')
    .selectOption('f2d55fc3-0751-4b79-86c1-5b3e25942392');
  await page.getByRole('button', { name: 'Add Record' }).click();
  await expect(page.getByText('Governance record saved.')).toBeVisible();
});

test('publishes, versions and archives a document without deleting it', async ({
  page,
}) => {
  await page.goto('/fixtures/document');
  await page.getByRole('button', { name: 'Publish Document' }).click();
  const publish = page.getByRole('dialog');
  await publish.getByLabel('Title').fill('Synthetic admin memo');
  await publish.getByRole('button', { name: 'Document File' }).setInputFiles({
    name: 'admin-memo.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('synthetic document'),
  });
  await expect(
    publish.getByRole('button', { name: 'Publish Document' }),
  ).toBeEnabled();
  await publish.getByRole('button', { name: 'Publish Document' }).click();
  await expect(page.getByText('Document published.')).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Synthetic admin memo' }),
  ).toBeVisible();

  await page.goto(
    '/fixtures/document?document=e1d55fc3-0751-4b79-86c1-5b3e25942392',
  );
  await page.getByRole('button', { name: 'Publish a New Version' }).click();
  const version = page.getByRole('dialog');
  await version
    .getByRole('button', { name: 'New Version File' })
    .setInputFiles({
      name: 'admin-memo-v2.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('synthetic version two'),
    });
  await version.getByLabel('What Changed (Optional)').fill('Corrected wording');
  await version.getByRole('button', { name: 'Publish New Version' }).click();
  await expect(page.getByText('New version published.')).toBeVisible();
  await expect(page.getByText('Version 3 (current)')).toBeVisible();

  await page.getByRole('button', { name: 'Archive Document' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', {
      name: 'Archive Document',
    })
    .click();
  await expect(page.getByText('Document updated.')).toBeVisible();
  await page.getByRole('button', { name: 'Restore Document' }).click();
  await expect(page.getByText('Version 3 (current)')).toBeVisible();
});

test('hides unavailable audiences and retries a missing private file', async ({
  page,
}) => {
  await page.goto('/fixtures/document?downloadFailure=once');
  await page.getByLabel('Viewer', { exact: true }).selectOption('resident');
  await expect(page.getByRole('heading', { name: 'NOCs' })).toHaveCount(0);

  const download = page.getByRole('button', {
    name: 'Get Society bylaws 2026',
  });
  await download.click();
  await expect(
    page.getByText('The private file is unavailable. Nothing changed; retry.'),
  ).toBeVisible();
  await download.click();
  await expect(
    page.getByRole('link', {
      name: 'Download Society bylaws 2026 (Private Link, Valid for Five Minutes)',
    }),
  ).toHaveAttribute('href', /document-files/);
});

test('keeps house-rule publication locked and committee controls read-only', async ({
  page,
}) => {
  await page.goto(
    '/fixtures/document?governanceKind=house_rule&governanceSourceKind=document_version',
  );
  await expect(
    page.getByRole('heading', { name: 'Add Governance Record' }),
  ).toBeVisible();
  await expect(
    page.getByText('Publishing Is Locked', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/Qualified legal review/)).toBeVisible();

  await page.getByLabel('Viewer', { exact: true }).selectOption('committee');
  await expect(
    page.getByRole('heading', { name: 'Add Governance Record' }),
  ).toHaveCount(0);
  await expect(page.getByText('Read-only View')).toBeVisible();
});
