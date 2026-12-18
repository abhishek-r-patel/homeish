// Verify P78 local import, evidence matching and close review at phone and desktop sizes.
import AxeBuilder from '@axe-core/playwright';
import { confirmDialogAction, expect, test } from './fixtures';

test('reviews a local CSV, confirms exact evidence and shows close exceptions', async ({
  page,
}) => {
  await page.goto('/fixtures/statement-import');
  const importRegion = page.getByRole('region', {
    name: 'P78 Statement Import',
  });
  await importRegion.getByLabel('Statement File').setInputFiles({
    name: 'synthetic-bank.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      [
        'Date,Reference,Narration,Debit,Credit,Balance',
        '01/11/2026,UTR-1,Synthetic resident,,10000.00,110000.00',
        '02/11/2026,UTR-2,Synthetic vendor,4000.00,,106000.00',
      ].join('\n'),
    ),
  });
  await expect(importRegion).toContainText('2 selected in, 0 excluded');
  await expect(importRegion).toContainText('UTR-1');
  await importRegion
    .getByRole('button', { name: 'Add Selected Rows to Statement' })
    .click();
  await confirmDialogAction(page, 'Add Selected Rows to Statement');
  await expect(importRegion.getByRole('status')).toContainText(
    'Synthetic P78 action saved',
  );

  await importRegion.getByLabel('File Format').selectOption('pdf');
  await importRegion.getByLabel('Amount Columns').selectOption('signed');
  await importRegion
    .getByLabel('Statement File')
    .setInputFiles('tests/fixtures/p78-encrypted-statement.pdf');
  await expect(importRegion).toContainText(
    'This statement is password-protected. Enter its password locally.',
  );
  await importRegion.getByLabel('PDF Password (Local Only)').fill('wrong');
  await importRegion.getByRole('button', { name: 'Try Password' }).click();
  await expect(importRegion).toContainText(
    'That password did not open the statement. Try again or cancel.',
  );
  await importRegion
    .getByLabel('PDF Password (Local Only)')
    .fill('synthetic-password');
  await importRegion.getByRole('button', { name: 'Try Password' }).click();
  await expect(importRegion).toContainText('1 selected in, 0 excluded');
  await expect(
    importRegion.getByRole('textbox', { name: /PDF Password/ }),
  ).toHaveCount(0);
  await importRegion
    .getByLabel('Statement File')
    .setInputFiles('tests/fixtures/p78-scan-only.pdf');
  await expect(importRegion).toContainText(
    'The selectable text in this PDF could not be read. Use CSV or enter the rows manually.',
  );

  const matching = page.getByRole('region', { name: 'P78 Statement Matching' });
  await expect(matching).toContainText('Suggested exact candidate');
  await matching.getByRole('button', { name: 'Add Allocation' }).click();
  await matching
    .getByLabel('Statement Item')
    .selectOption('22222222-2222-4222-8222-222222222222');
  await matching
    .getByLabel('Book Entry')
    .selectOption('33333333-3333-4333-8333-333333333333');
  await matching.getByLabel('Allocated Amount').fill('10000');
  await matching
    .getByRole('button', { name: 'Confirm Selected Evidence Links' })
    .click();
  await confirmDialogAction(page, 'Confirm Selected Evidence Links');
  await expect(
    matching.getByRole('status').filter({ hasText: 'Synthetic P78' }),
  ).toContainText('Synthetic P78 action saved');

  const close = page.getByRole('region', { name: 'P78 Close Review' });
  await expect(close).toContainText('Account difference: Synthetic Bank');
  await expect(close).toContainText('Review is not a certification');
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
});
