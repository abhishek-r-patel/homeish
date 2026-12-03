// Render enabled destinations for one admin workspace topic.
import Link from 'next/link';
import { RiArrowRightLine } from '@remixicon/react';
import { ModuleIconTile } from '@/components/ui/module-icon';
import type { ModuleKey } from '@/core/modules';

type AdminGroupCard = {
  count: number | null;
  href: string;
  label: string;
  moduleKey: ModuleKey;
  moduleName: string;
  status: string | null;
};

export function AdminGroupCards({
  items,
}: {
  items: readonly AdminGroupCard[];
}) {
  if (!items.length) {
    return (
      <div className="rounded-lg border border-dashed border-rule bg-surface p-space-6 text-body text-ink-muted">
        No destinations in this section are enabled for the active society.
      </div>
    );
  }
  return (
    <ul className="grid gap-space-3 medium:grid-cols-2 expanded:grid-cols-3">
      {items.map((item) => (
        <li key={item.href}>
          <Link
            className="group flex min-h-32 flex-col justify-between gap-space-3 rounded-lg border border-rule bg-surface p-space-5 shadow-card outline-none transition duration-motion-base ease-out hover:-translate-y-0.5 hover:border-brand/40 focus-visible:outline-2 focus-visible:outline-focus active:scale-[0.98]"
            href={item.href}
          >
            <span className="flex items-start justify-between gap-space-3">
              <span className="flex min-w-0 items-center gap-space-3">
                <ModuleIconTile moduleKey={item.moduleKey} />
                <span className="text-title font-semibold">{item.label}</span>
              </span>
              {item.count !== null && item.count > 0 ? (
                <span className="rounded-full bg-brand-tint px-space-2 py-space-1 text-micro font-semibold text-brand">
                  {item.count} waiting
                </span>
              ) : null}
            </span>
            <span className="grid gap-space-1">
              <span className="text-caption text-ink-muted">
                {item.moduleName}
              </span>
              {item.status ? (
                <span className="text-caption text-ink-muted">
                  {item.status}
                </span>
              ) : null}
            </span>
            <span className="flex items-center gap-space-2 text-body-strong text-brand">
              Open
              <RiArrowRightLine
                aria-hidden="true"
                className="size-5 transition-transform group-hover:translate-x-1"
              />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
