// Switch between moving schedules and transfer cases in the admin workspace.
'use client';

import Link from 'next/link';
import { useTenancyPresentation } from './presentation';

export function TenancyAdminTabs({
  selected,
}: {
  selected: 'moves' | 'transfers';
}) {
  const { t } = useTenancyPresentation();
  return (
    <nav
      aria-label={t('Tenancy views')}
      className="flex border-b border-rule"
      role="tablist"
    >
      <Link
        aria-selected={selected === 'moves'}
        className={`inline-flex min-h-12 items-center border-b-2 px-space-4 ${selected === 'moves' ? 'border-brand font-semibold text-brand' : 'border-transparent text-ink-muted'}`}
        href="/admin/tenancy?tab=moves"
        role="tab"
      >
        {t('Moves')}
      </Link>
      <Link
        aria-selected={selected === 'transfers'}
        className={`inline-flex min-h-12 items-center border-b-2 px-space-4 ${selected === 'transfers' ? 'border-brand font-semibold text-brand' : 'border-transparent text-ink-muted'}`}
        href="/admin/tenancy?tab=transfers"
        role="tab"
      >
        {t('Transfers')}
      </Link>
    </nav>
  );
}
