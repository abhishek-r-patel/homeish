// Verify role shells render their responsive structure and route content.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  usePathname: () => '/home',
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock('../../src/components/language-provider', () => ({
  useLanguage: () => ({
    changeLocale: vi.fn(),
    locale: 'en',
    pending: false,
    translate: (source: string) => source,
  }),
}));
vi.mock('../../src/app/workspace-actions', () => ({
  searchWorkspaceAction: vi.fn(),
}));
vi.mock('../../src/app/(auth)/actions', () => ({
  signOutAction: vi.fn(),
}));
vi.mock('../../src/core/config/public-env', () => ({
  publicEnvironment: {
    NEXT_PUBLIC_APP_ENV: 'local',
    NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
    NEXT_PUBLIC_SUPABASE_URL: 'http://localhost:54321',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'fixture-anon-key',
    NEXT_PUBLIC_VAPID_PUBLIC_KEY: 'fixture-vapid-key',
    NEXT_PUBLIC_SENTRY_DSN: undefined,
  },
}));

import {
  AdminShell,
  AuthShell,
  DeveloperShell,
  GuardShell,
  ResidentShell,
} from '../../src/components/shell-views';
import {
  DEVELOPER_NAVIGATION,
  NavigationIcon,
  isActivePath,
  normalizeRoleNavigation,
} from '../../src/components/app-shells';
import { SideNavigation } from '../../src/components/shell-navigation';
import { TopBar } from '../../src/components/shell-topbar';
import { getRoleNavigation, MODULE_KEYS } from '../../src/core/modules';

describe('sidebar group headers', () => {
  for (const role of ['admin', 'committee'] as const) {
    it(`gives ${role} groups one linked heading and a separate toggle`, () => {
      const items = normalizeRoleNavigation(
        getRoleNavigation([role], MODULE_KEYS),
        role,
        (source) => source,
      );
      const markup = renderToStaticMarkup(
        <SideNavigation
          items={items}
          pathname="/admin/billing"
          translate={(source, values) =>
            source.replace('{section}', String(values?.section))
          }
        />,
      );
      expect(markup).toContain('href="/admin/groups/today"');
      expect(markup).not.toContain('Open Today');
      expect(markup).toContain('aria-label="Collapse Today"');
      expect(markup).toContain('aria-controls=');
      const headers = markup.match(/<h2[^>]*>[\s\S]*?<\/h2>/g) ?? [];
      expect(headers.find((header) => header.includes('Money'))).toContain(
        'aria-current="location"',
      );
      expect(headers.find((header) => header.includes('Today'))).not.toContain(
        'aria-current',
      );
    });
  }

  it('keeps group URLs independent of translated headings', () => {
    const items = normalizeRoleNavigation(
      getRoleNavigation(['admin'], ['core']),
      'admin',
      (source) => `translated ${source}`,
    );
    const markup = renderToStaticMarkup(
      <SideNavigation
        items={items}
        pathname="/admin"
        translate={(source) => source}
      />,
    );
    expect(markup).toContain('translated Today');
    expect(markup).toContain('href="/admin/groups/today"');
    expect(markup).not.toContain('/admin/groups/translated');
  });

  it('does not mark role home pages active for sibling destinations', () => {
    expect(isActivePath('/admin/billing', '/admin')).toBe(false);
    expect(isActivePath('/developer/errors', '/developer')).toBe(false);
    expect(isActivePath('/housekeeping/rounds', '/housekeeping')).toBe(false);
    expect(isActivePath('/admin', '/admin')).toBe(true);
    expect(isActivePath('/admin/billing/example', '/admin/billing')).toBe(true);
    expect(isActivePath('/admin/billing-settings', '/admin/billing')).toBe(
      false,
    );
  });
});

describe('navigation icons', () => {
  for (const role of [
    'admin',
    'committee',
    'resident',
    'guard',
    'hk_supervisor',
  ] as const) {
    it(`gives every ${role} destination a distinct decorative line icon`, () => {
      const items = normalizeRoleNavigation(
        [
          ...getRoleNavigation([role], MODULE_KEYS),
          { href: '/petty-cash', label: 'Petty Cash', moduleKey: 'expense' },
        ],
        role,
        (source) => source,
      );
      const icons = items.map((item) =>
        renderToStaticMarkup(<NavigationIcon item={item} />),
      );

      for (const icon of icons) {
        expect(icon).toContain('<svg');
        expect(icon).toContain('aria-hidden="true"');
        expect(icon).toContain('size-6');
      }
      expect(new Set(icons).size).toBe(items.length);
    });
  }

  it('keeps developer destinations distinct', () => {
    const icons = DEVELOPER_NAVIGATION.map((item) =>
      renderToStaticMarkup(<NavigationIcon item={item} />),
    );
    expect(new Set(icons).size).toBe(DEVELOPER_NAVIGATION.length);
  });

  it('uses the same icon for a shared destination across roles and languages', () => {
    const icons = (['admin', 'committee'] as const).map((role) => {
      const item = normalizeRoleNavigation(
        getRoleNavigation([role], MODULE_KEYS),
        role,
        (source) => (role === 'admin' ? source : `translated ${source}`),
      ).find((item) => item.href === '/admin/calendar');
      expect(item).toBeDefined();
      return item ? renderToStaticMarkup(<NavigationIcon item={item} />) : '';
    });
    expect(icons[0]).toBe(icons[1]);
  });
});

describe('application shells', () => {
  it('renders resident bottom navigation and the expanded left rail', () => {
    const markup = renderToStaticMarkup(
      <ResidentShell>
        <h1>Resident content</h1>
      </ResidentShell>,
    );

    expect(markup).toContain('Resident content');
    expect(markup).toContain('aria-label="Primary navigation"');
    expect(markup).toContain('expanded:flex');
    expect(markup).toContain('expanded:hidden');
    expect(markup).toContain('aria-current="page"');
  });

  it('renders the admin collapsible rail and compact tab bar', () => {
    const markup = renderToStaticMarkup(
      <AdminShell>
        <h1>Admin content</h1>
      </AdminShell>,
    );

    expect(markup).toContain('Admin content');
    expect(markup).toContain('Expand navigation');
    expect(markup).toContain('medium:w-16');
    expect(markup).toContain('Dashboard');
    expect(markup).toContain('Structure');
    expect(markup).toContain('Jobs');
    expect(markup).toContain('Today');
  });

  it('keeps three compact destinations plus New and More', () => {
    const markup = renderToStaticMarkup(
      <ResidentShell
        enabledModules={['visitor', 'billing', 'service_request', 'delivery']}
        permissionMaps={{
          billing: { 'bill:list': ['resident'] },
          delivery: { 'delivery:list': ['resident'] },
          service_request: { 'request:list': ['resident'] },
          visitor: { 'visitor:list': ['resident'] },
        }}
        unreadNotifications={101}
      >
        <h1>Resident content</h1>
      </ResidentShell>,
    );

    expect(markup).toContain('More');
    expect(markup).toContain('aria-label="New"');
    expect(markup).toContain('New</span>');
    expect(markup).toContain('Deliveries');
    expect(markup).toContain('aria-label="Notifications, 101 unread"');
    expect(markup).toContain('99+');
  });

  it('keeps the guard frame focused on its action home without tabs', () => {
    const markup = renderToStaticMarkup(
      <GuardShell>
        <h1>Gate actions</h1>
      </GuardShell>,
    );

    expect(markup).toContain('Gate actions');
    expect(markup).toContain('max-w-content-narrow');
    expect(markup).not.toContain('aria-label="Primary navigation"');
  });

  it('renders the distinct teal developer shell and menu', () => {
    const markup = renderToStaticMarkup(
      <DeveloperShell>
        <h1>Developer content</h1>
      </DeveloperShell>,
    );

    expect(markup).toContain('Developer content');
    expect(markup).toContain('data-surface="developer"');
    expect(markup).toContain('border-t-accent-teal');
    expect(markup).toContain('Developer Console');
    expect(markup).toContain('Open developer navigation');
    expect(markup).toContain('Societies');
  });

  it('centers authentication content without adding a fake user session', () => {
    const markup = renderToStaticMarkup(
      <AuthShell>
        <h1>Sign In</h1>
      </AuthShell>,
    );

    expect(markup).toContain('Sign In');
    expect(markup).toContain('Homeish');
    expect(markup).toContain('max-w-content-narrow');
  });

  it('puts the top bar back button before the Homeish lockup', () => {
    const markup = renderToStaticMarkup(
      <TopBar
        homeHref="/admin"
        pathname="/admin/billing/bills"
        role="admin"
        translate={(source, values) =>
          source.replace('{label}', String(values?.label))
        }
      />,
    );

    const back = markup.indexOf('aria-label="Back to Billing"');
    const brand = markup.indexOf('href="/admin"');
    expect(back).toBeGreaterThan(-1);
    expect(brand).toBeGreaterThan(back);
  });

  it('returns housekeeping request logging to the housekeeping home', () => {
    const markup = renderToStaticMarkup(
      <TopBar
        homeHref="/housekeeping"
        pathname="/housekeeping/requests/new"
        role="hk_supervisor"
        translate={(source, values) =>
          source.replace('{label}', String(values?.label))
        }
      />,
    );

    expect(markup).toContain('aria-label="Back to Housekeeping"');
    expect(markup).toContain('href="/housekeeping"');
    expect(markup).not.toContain('href="/housekeeping/requests"');
  });

  it('signs out with a real action instead of a link to the sign-in page', () => {
    const markup = renderToStaticMarkup(
      <TopBar
        homeHref="/home"
        pathname="/home"
        role="resident"
        translate={(source) => source}
      />,
    );

    expect(markup).not.toContain('href="/login"');
    expect(markup).toMatch(/<button[^>]*type="button"[^>]*>Sign Out<\/button>/);
  });
});
