// Cover P72 notice follow-up, poll response and emergency readiness surfaces with synthetic fixtures.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

test('resident can preview bilingual notice follow-up and send a private suggestion', async ({
  page,
}) => {
  await page.goto('/fixtures/notices');
  await page.setViewportSize({ width: 390, height: 900 });
  await page
    .getByRole('textbox', { name: 'Title', exact: true })
    .fill('Water supply change');
  await page
    .getByLabel('Notice', { exact: true })
    .fill('The supply will pause from 2 pm to 4 pm.');
  await page.getByLabel('Hindi title').fill('पानी की आपूर्ति');
  await page
    .getByLabel('Hindi notice')
    .fill('दोपहर दो से चार बजे तक आपूर्ति बंद रहेगी।');
  await page.getByLabel('Ask residents to acknowledge').check();
  await expect(
    page.getByRole('region', { name: 'New Notice' }).getByText('पानी की आपूर्ति'),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'I acknowledge this notice version' })
    .click();
  await expect(page.getByText('Acknowledgement saved.')).toBeVisible();
  await page
    .getByLabel('Suggestion', { exact: true })
    .fill('Please add a bicycle lock near the parking rack.');
  await page.getByRole('button', { name: 'Send private suggestion' }).click();
  await expect(
    page.getByText('Please add a bicycle lock near the parking rack.'),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('aggregate dashboard, advisory poll response and SOS readiness remain separate', async ({
  page,
}) => {
  await page.goto('/fixtures/communication');
  await expect(page.getByText('Acknowledged', { exact: true })).toBeVisible();
  await expect(
    page.getByText('Acknowledgements Outstanding', { exact: true }),
  ).toBeVisible();

  await page.goto('/fixtures/poll');
  await page.getByLabel('Fixture role').selectOption('admin');
  await page.getByLabel('Fixture screen').selectOption('completed-tie');
  await expect(
    page.getByRole('heading', { name: 'Non-binding advisory response' }),
  ).toBeVisible();
  await expect(
    page.getByText('This is separate from poll results.'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Save advisory draft' }).click();
  await expect(
    page.getByText('Synthetic action complete. Nothing was saved.'),
  ).toBeVisible();

  await page.goto('/fixtures/sos');
  await page.getByLabel('Fixture role').selectOption('admin');
  await expect(
    page.getByRole('button', { name: 'Record contact check' }).first(),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Record contact check' })
    .first()
    .click();
  await expect(page.getByText('Readiness check saved.')).toBeVisible();
});
