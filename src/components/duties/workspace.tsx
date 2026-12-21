// Render management and own-work Duty queues without exposing another role's rows.
import Link from 'next/link';
import type { ReactNode } from 'react';
import { DutySettings } from './settings';
import { DutyEditor } from './editor';
import { DutyConnections } from './connections';
import { Card } from '@/components/ui/record-display';
import { Banner, EmptyState } from '@/components/ui/feedback';
import { translateMessage } from '@/core/i18n/messages';
import type {
  DutyPerson,
  DutyQueueItem,
  DutySourceRuleInput,
  DutySettings as DutySettingsValue,
} from '@/core/duties/schemas';

const QUEUES = [
  ['today', 'Today'],
  ['my_shift', 'My Shift'],
  ['upcoming', 'Upcoming'],
  ['review', 'Needs Review'],
  ['exceptions', 'Exceptions'],
  ['history', 'History'],
] as const;

export function DutyWorkspace({
  settings,
  items,
  people,
  canManage,
  canReview,
  locale,
  queue,
  basePath,
  sourceAvailability,
  sourceRules = [],
  sharedGuard,
  children,
}: {
  settings: DutySettingsValue;
  items: DutyQueueItem[];
  people: DutyPerson[];
  canManage: boolean;
  canReview: boolean;
  locale: 'en' | 'hi';
  queue: string;
  basePath: string;
  sourceAvailability?: Readonly<
    Record<'inspection' | 'contract' | 'inventory', boolean>
  >;
  sourceRules?: Omit<DutySourceRuleInput, 'clientRequestId'>[];
  sharedGuard?: { id: string; name: string } | null;
  children?: ReactNode;
}) {
  const t = (source: string) => translateMessage(locale, source);
  const visibleQueues = canReview
    ? QUEUES
    : QUEUES.filter(([value]) => value !== 'review' && value !== 'exceptions');
  return (
    <section className="grid min-w-0 gap-space-5">
      <header className="grid gap-space-2">
        <h1 className="text-title font-semibold">{t('Duties')}</h1>
        <p className="text-body text-ink-muted">
          {t(
            'See what is due, who is covering it and whether the result was accepted.',
          )}
        </p>
      </header>
      {children}
      {!settings.enabled ? (
        <Banner tone={canManage ? 'info' : 'warning'}>
          {t(
            canManage
              ? 'Duties is off. Saving the switch below creates the first society setting.'
              : 'Duties has not been enabled for this society.',
          )}
        </Banner>
      ) : null}
      <div className="flex flex-wrap gap-space-2">
        {visibleQueues.map(([value, label]) => (
          <Link
            aria-current={queue === value ? 'page' : undefined}
            className={`min-h-12 rounded-md border px-space-4 py-space-3 text-body ${
              queue === value
                ? 'border-brand bg-brand-soft text-brand'
                : 'border-rule bg-surface text-ink'
            }`}
            href={`${basePath}?queue=${value}`}
            key={value}
          >
            {t(label)}
          </Link>
        ))}
      </div>
      {!settings.enabled && !canManage ? null : items.length === 0 ? (
        <EmptyState
          title={t('No Duties in This View')}
          description={t(
            sharedGuard
              ? `Unlocked for ${sharedGuard.name}. Refresh after a new assignment.`
              : 'Choose a different queue or add a Duty.',
          )}
        />
      ) : (
        <div className="grid gap-space-3">
          {items.map((item) => (
            <Link
              className="grid min-h-12 gap-space-2 rounded-md border border-rule bg-surface p-space-4 shadow-level-1"
              href={`${basePath}?queue=${queue}&duty=${item.id}`}
              key={item.id}
            >
              <div className="flex flex-wrap items-start justify-between gap-space-2">
                <h2 className="text-body-strong">{item.title}</h2>
                <span className="rounded-full border border-rule px-space-2 py-space-1 text-caption">
                  {t(item.state)}
                </span>
              </div>
              <p className="text-caption text-ink-muted">
                {item.nominal_date} · {item.due_at}
                {item.overdue ? ` · ${t('Overdue')}` : ''}
              </p>
              {item.location ? (
                <p className="text-caption text-ink-muted">{item.location}</p>
              ) : null}
              {item.worker_name && canReview ? (
                <p className="text-caption text-ink-muted">
                  {t('Worker')}: {item.worker_name}
                </p>
              ) : null}
            </Link>
          ))}
        </div>
      )}
      {canManage ? (
        <div className="grid gap-space-5">
          <Card title={t('Society Settings')} description={t('Off by default')}>
            <DutySettings settings={settings} canManage />
          </Card>
          {settings.enabled ? (
            <>
              <DutyEditor people={people} />
              {sourceAvailability ? (
                <Card
                  title={t('Optional Connections')}
                  description={t(
                    'Each source starts off and keeps its own permissions.',
                  )}
                >
                  <DutyConnections
                    availability={sourceAvailability}
                    people={people}
                    rules={sourceRules}
                  />
                </Card>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
