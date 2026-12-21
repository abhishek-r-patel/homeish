// P10.2 accessibility sweep: WCAG 2.2 AA (axe), 200% zoom and 320px reflow and visible keyboard focus on every reachable screen.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from './fixtures';

const screens = [
  '/',
  '/login',
  '/developer/login',
  '/privacy',
  '/fixtures/foundation',
  '/fixtures/home',
  '/fixtures/billing',
  '/fixtures/billing?tab=payment-settings',
  '/fixtures/billing-payments',
  '/fixtures/service-requests',
  '/fixtures/service-requests-admin',
  '/fixtures/notices',
  '/fixtures/tenancy',
  '/fixtures/document',
  '/fixtures/parking',
  '/fixtures/sos',
  '/fixtures/patrol',
  '/fixtures/vendor',
  '/fixtures/metering',
  '/fixtures/asset',
  '/fixtures/home-services',
  '/fixtures/poll',
  '/fixtures/meeting',
  '/fixtures/duties',
  '/fixtures/inspections',
  '/fixtures/analytics',
  '/fixtures/event',
  '/fixtures/community',
  '/fixtures/communication',
  '/fixtures/visitor-pass',
  '/fixtures/theme',
  '/fixtures/app-shell',
  '/fixtures/app-shell?view=navigation',
  '/fixtures/app-shell?view=navigation&locale=hi',
  '/fixtures/app-shell?role=developer',
  '/fixtures/app-shell?role=guard',
  '/fixtures/app-shell?role=housekeeping',
  '/fixtures/admin-home',
  '/fixtures/admin-home?state=group',
  '/fixtures/bills',
  '/fixtures/gate-contacts',
];

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
// 640px is a 1280px window at 200% zoom; 320px is the WCAG reflow width (DESIGN.md Section 14).
const REFLOW_WIDTHS = [640, 320];
const MAX_TAB_STOPS = 40;

async function expectNoViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(WCAG_TAGS)
    .analyze();
  expect(
    violations.map(
      (violation) =>
        `${violation.id}: ${violation.help} ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`,
    ),
  ).toEqual([]);
}

for (const path of screens) {
  test.describe(path, () => {
    test('meets WCAG 2.2 AA, including colour contrast', async ({ page }) => {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      await expectNoViolations(page);
    });

    for (const width of REFLOW_WIDTHS) {
      test(`reflows at ${width}px without horizontal scrolling`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 400 });
        await page.goto(path);
        await page.waitForLoadState('networkidle');
        const overflow = await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        );
        const overflowTargets =
          overflow > 0
            ? await page.evaluate(() =>
                [...document.querySelectorAll<HTMLElement>('body *')]
                  .filter(
                    (element) =>
                      element.getBoundingClientRect().right >
                      document.documentElement.clientWidth + 0.5,
                  )
                  .slice(0, 8)
                  .map(
                    (element) =>
                      `${element.tagName.toLowerCase()}.${element.className}`,
                  ),
              )
            : [];
        expect(overflow, overflowTargets.join('\n')).toBeLessThanOrEqual(0);
        await expectNoViolations(page);
      });
    }

    test('shows a visible focus indicator on every keyboard stop', async ({
      page,
    }) => {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      const unfocusable: string[] = [];
      let stops = 0;
      for (; stops < MAX_TAB_STOPS; stops += 1) {
        await page.keyboard.press('Tab');
        const focus = await page.evaluate(() => {
          const element = document.activeElement as HTMLElement | null;
          if (!element || element === document.body) return null;
          const style = getComputedStyle(element);
          const outline =
            style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0;
          const ring = style.boxShadow !== 'none' && style.boxShadow !== '';
          const box = element.getBoundingClientRect();
          return {
            label:
              element.getAttribute('aria-label') ??
              element.textContent?.trim().slice(0, 40) ??
              element.tagName,
            tag: element.tagName,
            visible: outline || ring,
            onScreen: box.width > 0 && box.height > 0,
          };
        });
        if (!focus) break;
        // The Next.js dev-tools overlay only exists in development builds.
        if (focus.tag === 'NEXTJS-PORTAL') continue;
        if (!focus.visible || !focus.onScreen) {
          unfocusable.push(`${focus.tag} "${focus.label}"`);
        }
      }
      expect(stops, 'the page has at least one keyboard stop').toBeGreaterThan(
        0,
      );
      expect(unfocusable).toEqual([]);
    });
  });
}

test('SOS emergency call link has a 48px touch target', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/fixtures/sos');
  const call112 = page.getByRole('link', { name: 'Call 112', exact: true });
  const bounds = await call112.boundingBox();

  expect(bounds?.height).toBeGreaterThanOrEqual(48);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});
