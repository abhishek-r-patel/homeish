// List one enabled, permitted admin topic and its actionable counts.
import { AdminGroupCards } from '@/components/home/admin-group-cards';
import { createRequestId } from '@/core/errors';
import { getAdminHome } from '@/core/home/admin-operations';
import { getAdminGroupStatus } from '@/core/home/group-status';
import { getModuleDefinition, getRoleNavigationGroups } from '@/core/modules';
import { ADMIN_NAVIGATION_TOPICS } from '@/core/modules/registry-shared';
import { buildRequestContext } from '@/core/tenancy/request-context';
import { notFound } from 'next/navigation';

export const metadata = {
  title: 'Workspace section | Homeish',
  robots: { index: false, follow: false },
};

function groupSlug(value: string) {
  return value.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-');
}

export default async function AdminGroupPage({
  params,
}: {
  params: Promise<{ group: string }>;
}) {
  const { group: requestedGroup } = await params;
  const context = await buildRequestContext(createRequestId());
  const role = context.roles.includes('admin') ? 'admin' : 'committee';
  const topic = ADMIN_NAVIGATION_TOPICS.find(
    (candidate) => groupSlug(candidate) === requestedGroup,
  );
  if (!topic) notFound();

  const items =
    getRoleNavigationGroups([role], [...context.enabledModules]).find(
      (group) => group.topic === topic,
    )?.items ?? [];
  const snapshot = (await getAdminHome()).snapshot;
  const waitingCount = (href: string) => {
    if (href === '/admin/requests' && snapshot.requests?.status === 'ok') {
      return snapshot.requests.open;
    }
    if (href === '/admin/billing' && snapshot.billing?.status === 'ok') {
      return snapshot.billing.pending_payments;
    }
    if (href === '/admin/members' && snapshot.registrations?.status === 'ok') {
      return snapshot.registrations.pending;
    }
    if (href === '/admin/tenancy' && snapshot.tenancy?.status === 'ok') {
      return snapshot.tenancy.pending;
    }
    if (href === '/admin/amc' && snapshot.amc?.status === 'ok') {
      return snapshot.amc.urgent;
    }
    if (href === '/admin/housekeeping' && snapshot.stock?.status === 'ok') {
      return snapshot.stock.low;
    }
    return null;
  };

  return (
    <section className="grid gap-space-5">
      <header className="grid gap-space-2">
        <p className="text-micro font-semibold uppercase tracking-wide text-brand">
          Workspace
        </p>
        <h1 className="text-heading font-semibold">{topic}</h1>
        <p className="max-w-prose text-body text-ink-muted">
          Choose an available destination for this part of society work.
        </p>
      </header>
      <AdminGroupCards
        items={items.map((item) => {
          const count = waitingCount(item.href);
          const status = getAdminGroupStatus(item.href, snapshot);
          return {
            count,
            href: item.href,
            label: item.label,
            moduleKey: item.moduleKey,
            moduleName: getModuleDefinition(item.moduleKey).name,
            status,
          };
        })}
      />
    </section>
  );
}
