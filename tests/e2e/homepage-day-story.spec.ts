// Verify P58 homepage additions and refresh-safe completion screens accessibly.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

test('shows the approved P58 homepage additions accessibly', async ({
  page,
}) => {
  await page.goto('/fixtures/public-homepage');
  const problems = page.getByRole('region', {
    name: 'Problems Homeish Solves.',
  });
  await expect(problems).toBeVisible();
  const comparisons = problems.getByRole('slider');
  await expect(comparisons).toHaveCount(5);
  await expect(problems.getByRole('button')).toHaveCount(0);
  await expect(problems.getByText('Paper visitor registers')).toBeVisible();
  await expect(problems.getByText('Chasing dues on WhatsApp')).toBeVisible();
  const first = problems.getByRole('slider', {
    name: 'Compare Before and With Homeish: 1 of 5',
  });
  await expect(first).toHaveValue('50');
  await first.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(first).toHaveValue('45');
  await expect(comparisons.nth(1)).toHaveValue('50');
  const day = page.getByRole('region', {
    name: 'One Day In Your Society.',
  });
  await expect(day).toBeVisible();
  await expect(day.getByRole('listitem')).toHaveCount(5);
  await expect(day.getByRole('img')).toHaveCount(0);
  await expect(
    page.getByText('Can our society change how a feature works?'),
  ).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

for (const scenario of [
  { kind: 'notice', title: 'Notice scheduled', button: 'View Notice' },
  { kind: 'billing', title: 'Bills Generated', button: 'View Bills' },
] as const) {
  test(`${scenario.title} result stays safe to refresh and moves focus`, async ({
    page,
  }) => {
    await page.goto(
      `/fixtures/notice-billing-completion?kind=${scenario.kind}`,
    );
    const heading = page.getByRole('heading', {
      level: 1,
      name: scenario.title,
    });
    await expect(heading).toBeVisible();
    await expect(heading).toBeFocused();
    await expect(
      page.getByRole('navigation', { name: 'Next steps' }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: scenario.button }),
    ).toBeVisible();
    await page.reload();
    await expect(heading).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });
}
