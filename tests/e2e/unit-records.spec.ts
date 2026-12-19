// Verify Unit 360 measured areas and placing a unit on a building layout spot.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from './fixtures';

const unitId = 'c0d55fc3-0751-4b79-86c1-5b3e25942392';

async function blockServerActions(page: Page) {
  await page.route('**/*', async (route) => {
    const request = route.request();
    if (
      request.headers()['next-action'] ||
      new URL(request.url()).hostname !== '127.0.0.1'
    ) {
      await route.abort();
      return;
    }
    await route.continue();
  });
}

test('measured-area fields share a row on desktop and stack on a narrow screen', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/fixtures/unit-records');
  await page.evaluate(() => document.fonts.ready);
  const area = page.getByRole('region', { name: 'Measured Area' });
  const carpet = area.getByRole('textbox', { name: 'Carpet Area (Sq Ft)' });
  const builtUp = area.getByRole('textbox', { name: 'Built-up Area (Sq Ft)' });
  const outdoor = area.getByRole('textbox', {
    name: 'Balcony or Terrace (Sq Ft)',
  });

  const fieldPositions = () =>
    Promise.all(
      [carpet, builtUp, outdoor].map((field) =>
        field.locator('..').boundingBox(),
      ),
    );
  const [first, second, third] = await fieldPositions();
  expect(first!.x).toBeLessThan(second!.x);
  expect(second!.x).toBeLessThan(third!.x);
  expect(Math.abs(first!.y - second!.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(second!.y - third!.y)).toBeLessThanOrEqual(1);
  const balconyLabel = area.locator('label[for="unit-area-outdoor"]');
  expect(
    await balconyLabel.evaluate((label) => {
      const text = label.ownerDocument.createRange();
      text.selectNodeContents(label);
      return text.getClientRects().length;
    }),
  ).toBe(1);

  await page.setViewportSize({ width: 320, height: 900 });
  const [top, middle, bottom] = await fieldPositions();
  expect(Math.abs(top!.x - middle!.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(middle!.x - bottom!.x)).toBeLessThanOrEqual(1);
  expect(top!.y).toBeLessThan(middle!.y);
  expect(middle!.y).toBeLessThan(bottom!.y);
});

test('Unit 360 keeps record-only transfer facts separate from Core owners', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/fixtures/unit-records');
  await expect(
    page.getByRole('region', { name: 'Ownership Transfer Record' }),
  ).toContainText('Synthetic Owner, Unaffected Co-owner');
  await expect(
    page.getByText('Active tenants retained: 1', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('The expected buyer has no verified membership link.', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByText(/never changes Core ownership/)).toBeVisible();
});

test('an admin places the unit on a free spot and only free spots can be chosen', async ({
  page,
}) => {
  await blockServerActions(page);
  await page.goto('/fixtures/unit-records');
  const card = page.getByRole('region', { name: 'Place in Building Layout' });
  await expect(
    card.getByText('Current spot: Tower A, Floor 1, spot 1'),
  ).toBeVisible();
  await expect(
    card.getByRole('button', {
      name: 'Current spot: Floor 1, spot 1: Unit 101',
    }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(
    card.getByRole('button', { name: 'Floor 3, spot 2: Unit 302' }),
  ).toBeDisabled();
  await expect(
    card.getByRole('button', { name: 'Floor 2, spot 3: Gym' }),
  ).toBeDisabled();
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }

  await card
    .getByRole('button', {
      name: 'Place here: Floor 3, spot 1: Free unit spot',
    })
    .click();
  const confirm = page.getByRole('dialog', { name: 'Place Unit Here?' });
  await expect(confirm).toContainText('Tower A, Floor 3: Free unit spot');
  const submitted = page.waitForRequest((request) =>
    Boolean(request.headers()['next-action']),
  );
  await confirm.getByRole('button', { name: 'Place Unit' }).click();
  expect((await submitted).postDataJSON()).toEqual([
    unitId,
    expect.any(String),
    {
      blockId: 'a1000000-0000-4000-8000-000000000001',
      spaceId: 'b2000000-0000-4000-8000-000000000004',
      version: '123456789012345678901234567890ab',
    },
  ]);

  await page.goto('/fixtures/unit-records?readOnly=1');
  await expect(
    card.getByText('Current spot: Tower A, Floor 1, spot 1'),
  ).toBeVisible();
  await expect(card.getByRole('button')).toHaveCount(0);
});

test('unit handover checklist stays usable and accessible on phones', async ({
  page,
}) => {
  await page.goto('/fixtures/unit-records');
  const handovers = page.getByRole('region', { name: 'Unit Handovers' });
  await handovers.getByRole('button', { name: 'Start Handover' }).click();
  const handoverType = handovers.getByLabel('Handover Type');
  await handoverType.selectOption('tenant_move_in');
  const move = handovers.getByLabel('Linked Tenancy Move');
  await move.selectOption({ label: 'Move-in · 2026-11-23' });
  await expect(move).toHaveValue('00000000-0000-4000-8000-000000000205');
  await handoverType.selectOption('standalone');
  await handovers.getByRole('checkbox', { name: /Synthetic Resident/ }).check();
  await handovers
    .getByRole('button', { name: 'Start Handover', exact: true })
    .last()
    .click();
  await expect(
    handovers.getByRole('status').filter({ hasText: 'Unit handover created' }),
  ).toContainText('Unit handover created');

  const answers = handovers
    .locator('details')
    .filter({ hasText: 'Checklist Answers' });
  await answers.getByText('Checklist Answers').click();
  await answers.getByLabel('Keys').selectOption('yes');
  await answers.getByRole('button', { name: 'Save Answers' }).click();
  await expect(answers.getByRole('status')).toContainText(
    'Handover checklist saved',
  );

  const meterForm = handovers.locator('details').filter({
    has: page.locator('summary', { hasText: 'Link Meter Reading' }),
  });
  await meterForm.locator('summary').click();
  const reading = handovers.getByLabel('Approved Meter Reading');
  await reading.selectOption({ label: 'Water · 2026-11-20 · 1500' });
  await expect(reading).toHaveValue('00000000-0000-4000-8000-000000000204');
  await meterForm
    .locator('form')
    .getByRole('button', { name: 'Link Meter Reading' })
    .click();
  await expect(
    handovers.getByRole('status').filter({ hasText: 'Meter reading linked' }),
  ).toContainText('Meter reading linked');

  for (const width of [320, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
});
