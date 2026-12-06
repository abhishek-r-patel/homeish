// Exercise the representative ballot and read-only committee journeys with synthetic actions.
import AxeBuilder from '@axe-core/playwright';
import { confirmDialogAction, expect, test, type Page } from './fixtures';

async function expectNoViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(
    violations.map((violation) => `${violation.id}: ${violation.help}`),
  ).toEqual([]);
}

test('resident reviews and submits a private ballot without exposing its choice', async ({
  page,
}) => {
  await page.goto('/fixtures/poll');
  await page.getByLabel('Fixture screen').selectOption('private-ballot');
  await expect(
    page.getByRole('heading', { name: 'Committee chair election' }),
  ).toBeVisible();

  const candidate = page.getByRole('radio', {
    name: 'Synthetic Candidate A',
  });
  await page.getByText('Synthetic Candidate A', { exact: true }).click();
  await expect(candidate).toBeChecked();
  await page.getByRole('button', { name: 'Review Ballot' }).click();
  await expect(
    page.getByRole('heading', { name: 'Review private ballot for unit A-101' }),
  ).toBeVisible();
  await expect(page.getByRole('list')).toContainText('Synthetic Candidate A');
  await expectNoViolations(page);

  await page.getByRole('button', { name: 'Confirm and Submit Ballot' }).click();
  await expect(page.getByRole('dialog')).toContainText(
    'Submit this private ballot? You cannot change it after submission.',
  );
  await confirmDialogAction(page, 'Confirm and Submit Ballot');

  const acknowledgement = page.getByText(
    'Synthetic action complete. Nothing was saved.',
    { exact: true },
  );
  await expect(acknowledgement).toBeVisible();
  await expect(acknowledgement).not.toContainText('Synthetic Candidate A');
});

test('administrator edits a poll draft and committee members cannot manage it', async ({
  page,
}) => {
  await page.goto('/fixtures/poll');
  await page.getByLabel('Fixture role').selectOption('admin');
  await page.getByLabel('Fixture screen').selectOption('admin-editor');
  await expect(
    page.getByRole('heading', { name: 'Edit Poll Draft' }),
  ).toBeVisible();
  await expectNoViolations(page);

  await page.getByLabel('Poll Title').fill('Updated synthetic election');
  await page.getByRole('button', { name: 'Save Draft' }).click();
  await expect(
    page.getByText('Synthetic action complete. Nothing was saved.', {
      exact: true,
    }),
  ).toBeVisible();

  await page.getByLabel('Fixture role').selectOption('committee');
  await page.getByLabel('Fixture screen').selectOption('admin-readiness');
  await expect(
    page.getByRole('heading', { name: 'Committee View' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Open Voting Now' }),
  ).toHaveCount(0);
  await expectNoViolations(page);
});

test('P46 settings, nomination and secret ballot controls stay usable on phones', async ({
  page,
}) => {
  await page.goto('/fixtures/poll-election');
  const setting = page.getByRole('region', {
    name: 'Official voting setting',
  });
  await setting
    .getByRole('checkbox', {
      name: 'Our registered rules allow online voting for committee elections and I am authorised to switch this on.',
    })
    .check();
  await setting
    .getByRole('button', { name: 'Save Official Voting Setting' })
    .click();
  await expect(setting.getByRole('status')).toContainText(
    'Official voting setting saved',
  );

  const editor = page.getByRole('region', { name: 'Election editor' });
  await editor
    .getByLabel('Election Title')
    .fill('Synthetic committee election');
  await editor.getByLabel('Post Name').fill('Treasurer');
  await editor
    .getByRole('button', { name: 'Create Official Election' })
    .click();
  await expect(editor.getByRole('status')).toContainText(
    'Official election saved',
  );

  const nomination = page.getByRole('region', { name: 'Owner nomination' });
  await nomination.getByRole('checkbox', { name: /Treasurer/ }).check();
  await nomination.getByRole('button', { name: 'Nominate Yourself' }).click();
  await expect(nomination.getByRole('status')).toContainText(
    'Nomination submitted',
  );

  const ballot = page.getByRole('region', { name: 'Secret Ballot' });
  await ballot.getByRole('checkbox', { name: 'Synthetic Candidate' }).check();
  await ballot.getByRole('button', { name: 'Submit Secret Ballot' }).click();
  await confirmDialogAction(page, 'Submit Secret Ballot');
  await expect(ballot.getByRole('status')).toContainText('Ballot submitted');

  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await expectNoViolations(page);
  }
});
