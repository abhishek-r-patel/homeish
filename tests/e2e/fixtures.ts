// Shared Playwright test that fails whenever the browser reports a Content Security Policy violation.
import { expect, test as base } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

export * from '@playwright/test';

export const test = base.extend<{ cspGuard: void }>({
  cspGuard: [
    async ({ page }, use) => {
      const violations: string[] = [];
      page.on('console', (message) => {
        if (/Content Security Policy/i.test(message.text())) {
          violations.push(message.text());
        }
      });
      await use();
      expect(violations, 'Content Security Policy violations').toEqual([]);
    },
    { auto: true },
  ],
});

export async function confirmDialogAction(
  page: Page,
  actionLabel: string,
  reason?: { label: string; value: string },
) {
  const dialog = page.getByRole('dialog');
  if (reason) await dialog.getByLabel(reason.label).fill(reason.value);
  await dialog.getByRole('button', { name: actionLabel, exact: true }).click();
}

export async function openDialog(
  page: Page,
  trigger: Locator,
): Promise<Locator> {
  await trigger.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  return dialog;
}
