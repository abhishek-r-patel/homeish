// Raise, follow and respond to emergency SOS alerts, with tap-to-call contacts for every role.
'use client';
import {
  acknowledgeSosAction,
  addSosUpdateAction,
  archiveSosContactAction,
  cancelSosAction,
  closeSosAction,
  raiseSosAction,
  recordSosContactCheckAction,
  saveSosContactAction,
  saveSosSettingsAction,
} from '@/app/(resident)/sos/actions';
import {
  Banner,
  EmptyState,
  ErrorPanel,
  Skeleton,
} from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import type { ModuleFormAction } from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { Pagination, type PageSize } from '@/components/ui/table-controls';
import { ModuleDisabledPage } from '@/core/modules/module-disabled-page';
import {
  type SosContact,
  type SosWorkspace,
} from '@/modules/sos/schemas/validation';
import {
  SOS_EMERGENCY_NOTICE,
  sosTelHref,
} from '@/modules/sos/server/presentation';
import { useRouter } from 'next/navigation';
import { useId, useTransition, type ReactNode } from 'react';
import { z } from 'zod';
import { SosAlertCard } from './alert-card';
import { SosRaiseForm } from './raise-form';
import { SosContactManager, SosSettingsForm } from './settings';

export type SosAudience = 'resident' | 'management' | 'guard';
export type SosRouteStateKind =
  'loading' | 'disabled' | 'denied' | 'invalid_filters' | 'error';

export type SosActions = {
  raise: ModuleFormAction;
  cancel: ModuleFormAction;
  acknowledge: ModuleFormAction;
  update: ModuleFormAction;
  close: ModuleFormAction;
  settings: ModuleFormAction;
  saveContact: ModuleFormAction;
  archiveContact: ModuleFormAction;
  recordContactCheck: ModuleFormAction;
};

export const DEFAULT_SOS_ACTIONS: SosActions = {
  raise: raiseSosAction,
  cancel: cancelSosAction,
  acknowledge: acknowledgeSosAction,
  update: addSosUpdateAction,
  close: closeSosAction,
  settings: saveSosSettingsAction,
  saveContact: saveSosContactAction,
  archiveContact: archiveSosContactAction,
  recordContactCheck: recordSosContactCheckAction,
};

const PAGE_SIZE = z.union([
  z.literal(10),
  z.literal(25),
  z.literal(50),
  z.literal(100),
]);

export function SosRouteState({
  kind,
  returnHref = '/',
  retryHref,
  referenceId,
  message,
}: {
  kind: SosRouteStateKind;
  returnHref?: string;
  retryHref?: string;
  referenceId?: string;
  message?: string;
}) {
  const { translate: t, translateFeedback } = useUiTranslator();
  if (kind === 'disabled')
    return (
      <ModuleDisabledPage embedded moduleKey="sos" returnHref={returnHref} />
    );
  const copy = {
    loading: {
      title: 'Loading emergency alerts',
      message: 'Loading open alerts and emergency contacts.',
    },
    denied: {
      title: 'Emergency access is restricted',
      message:
        'You do not have access to this view. In an emergency, call 112 directly.',
    },
    invalid_filters: {
      title: 'Check the history page',
      message:
        'Choose a valid page and 10, 25, 50 or 100 rows per page. Clear the filters to continue.',
    },
    error: {
      title: 'Could not load emergency alerts',
      message:
        'Alert status could not be confirmed. Retry, and in an emergency call 112 directly.',
    },
  }[kind];
  return (
    <section className="grid min-w-0 gap-space-4">
      <h1 className="text-title font-semibold">{t('Emergency SOS')}</h1>
      {kind === 'loading' ? (
        <Skeleton label={t(copy.title)} rows={5} />
      ) : (
        <ErrorPanel
          title={t(copy.title)}
          message={message ? translateFeedback(message) : t(copy.message)}
          referenceId={referenceId}
          action={
            <div className="flex flex-wrap gap-space-3">
              <a
                href="tel:112"
                className="inline-flex min-h-14 items-center font-semibold text-danger underline"
              >
                {t('Call 112')}
              </a>
              {retryHref ? (
                <a
                  href={retryHref}
                  className="inline-flex min-h-12 items-center text-brand underline"
                >
                  {t('Retry')}
                </a>
              ) : null}
              <a
                href={returnHref}
                className="inline-flex min-h-12 items-center text-brand underline"
              >
                {kind === 'invalid_filters'
                  ? t('Clear Filters')
                  : t('Back to Workspace')}
              </a>
            </div>
          }
        />
      )}
    </section>
  );
}

export function SosContactsCard({
  contacts,
  dense = false,
}: {
  contacts: readonly SosContact[];
  dense?: boolean;
}) {
  const { translate: t } = useUiTranslator();
  const active = contacts.filter((contact) => !contact.archived);
  return (
    <Card
      title={t('Emergency Contacts')}
      description={t('Tap a number to call from this device.')}
    >
      <div className="grid gap-space-3">
        <p className="text-caption text-ink-muted">{t(SOS_EMERGENCY_NOTICE)}</p>
        {active.length === 0 ? (
          <p className="text-body">
            {t('No society contacts are listed. Call')}{' '}
            <a className="font-semibold text-danger underline" href="tel:112">
              112
            </a>{' '}
            {t('in an emergency.')}
          </p>
        ) : (
          <ul
            className={`grid gap-space-2 ${dense ? '' : 'medium:grid-cols-2'}`}
          >
            {active.map((contact) => (
              <li key={contact.id}>
                <a
                  href={sosTelHref(contact.phone)}
                  className="flex min-h-12 items-center justify-between gap-space-3 rounded-md border border-rule-strong px-space-4 py-space-2 hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  <span className="text-body-strong">{contact.label}</span>
                  <span className="grid justify-items-end">
                    <span className="text-body text-danger">
                      <span className="sr-only">{t('Call ')}</span>
                      {contact.phone}
                    </span>
                    <span className="text-caption text-ink-muted">
                      {contact.readiness === 'never_checked'
                        ? t('Never checked')
                        : contact.readiness === 'stale'
                          ? t('Check is stale')
                          : contact.readiness === 'passed'
                            ? t('Checked')
                            : t('Needs attention')}
                    </span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid min-w-0 gap-space-3">
      <div className="grid gap-space-1">
        <h2 id={id} className="text-heading font-semibold">
          {title}
        </h2>
        {description ? (
          <p className="text-caption text-ink-muted">{description}</p>
        ) : null}
      </div>
      {children}
    </section>
  );
}

export function SosWorkspaceView({
  workspace,
  audience,
  baseHref,
  actions = DEFAULT_SOS_ACTIONS,
  onPageChange,
}: {
  workspace: SosWorkspace & { can_edit_settings?: boolean };
  audience: SosAudience;
  baseHref: string;
  actions?: SosActions;
  onPageChange?: (offset: number, size: PageSize) => void;
}) {
  const { translate: t } = useUiTranslator();
  const router = useRouter();
  const [, startTransition] = useTransition();
  const size = PAGE_SIZE.catch(25).parse(workspace.history.limit);
  const showRaise =
    audience !== 'management' && workspace.can_raise && workspace.can_write;
  const responder = workspace.can_respond && audience !== 'resident';
  const openTitle = responder
    ? 'Open alerts'
    : audience === 'resident'
      ? "Your household's open SOS"
      : 'Your open SOS';
  function paginate(offset: number, limit: PageSize) {
    if (onPageChange) return onPageChange(offset, limit);
    const query = new URLSearchParams({ limit: String(limit) });
    if (offset > 0) query.set('offset', String(offset));
    startTransition(() => router.push(`${baseHref}?${query}`));
  }
  const open = responder
    ? workspace.open
    : workspace.open.filter(
        (alert) =>
          alert.is_mine ||
          workspace.my_units.some((unit) => unit.id === alert.unit_id),
      );
  return (
    <section className="grid min-w-0 gap-space-5 [overflow-wrap:anywhere]">
      <header className="grid gap-space-2">
        <h1 className="text-title font-semibold">
          {audience === 'management' ? t('SOS Alerts') : t('Emergency SOS')}
        </h1>
        <Banner
          action={
            <a
              className="inline-flex min-h-14 items-center rounded-md px-space-2 font-semibold underline focus-visible:outline-2 focus-visible:outline-focus"
              href="tel:112"
            >
              {t('Call 112')}
            </a>
          }
          tone="warning"
          title={t('Not a Replacement for Emergency Services')}
        >
          {t(SOS_EMERGENCY_NOTICE)}
        </Banner>
        {!workspace.can_write ? (
          <Banner tone="neutral">
            {t(
              'This society is read-only. SOS alerts cannot be raised or changed here; call an emergency number instead.',
            )}
          </Banner>
        ) : null}
      </header>
      {showRaise ? (
        <SosRaiseForm
          workspace={workspace}
          audience={audience}
          action={actions.raise}
        />
      ) : audience === 'resident' && !workspace.can_raise ? (
        <Banner tone="info">
          {t(
            'Your account is not linked to an active {unit}, so you cannot raise an SOS here. Use the emergency contacts below.',
            { unit: workspace.unit_label.toLowerCase() },
          )}
        </Banner>
      ) : null}
      <Section
        title={t(openTitle)}
        description={
          responder
            ? t(
                'Acknowledge to tell the raiser help is coming, post updates, then close with a reason.',
              )
            : t('You can cancel only until a responder acknowledges it.')
        }
      >
        {open.length === 0 ? (
          <EmptyState
            title={t('No Open SOS')}
            description={
              responder
                ? t('New alerts appear here and in a banner on every screen.')
                : t('Nothing is open right now.')
            }
          />
        ) : (
          <div className="grid gap-space-3">
            {open.map((alert) => (
              <SosAlertCard
                key={alert.id}
                alert={alert}
                workspace={workspace}
                actions={actions}
                audience={audience}
              />
            ))}
          </div>
        )}
      </Section>
      <SosContactsCard contacts={workspace.contacts} />
      {audience === 'management' &&
      !workspace.can_manage &&
      workspace.readiness_history.length > 0 ? (
        <Card title={t('Readiness check history')}>
          <ul className="grid gap-space-2">
            {workspace.readiness_history.map((check) => (
              <li className="text-body" key={check.id}>
                {check.contact_label} · {check.checked_on} ·{' '}
                {t(check.result === 'passed' ? 'Passed' : 'Needs attention')}
                {check.checked_by_name ? ` · ${check.checked_by_name}` : null}
                {check.private_note ? (
                  <p className="text-caption text-ink-muted">
                    {check.private_note}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      {audience === 'management' &&
      workspace.can_manage &&
      workspace.can_edit_settings !== false ? (
        <div className="grid gap-space-5 expanded:grid-cols-2">
          <SosSettingsForm workspace={workspace} action={actions.settings} />
          <SosContactManager
            actions={actions}
            contacts={workspace.contacts}
            fallback={workspace.fallback_readiness}
            history={workspace.readiness_history}
          />
        </div>
      ) : null}
      <Section
        title={t('History')}
        description={t('Closed and cancelled alerts.')}
      >
        {workspace.history.items.length === 0 ? (
          <EmptyState
            title={t('No Past Alerts')}
            description={t('Closed and cancelled alerts will be listed here.')}
          />
        ) : (
          <div className="grid gap-space-3">
            {workspace.history.items.map((alert) => (
              <SosAlertCard
                key={alert.id}
                alert={alert}
                workspace={workspace}
                actions={actions}
                audience={audience}
              />
            ))}
          </div>
        )}
        {workspace.history.total > size ? (
          <Pagination
            page={Math.floor(workspace.history.offset / size) + 1}
            pageSize={size}
            total={workspace.history.total}
            onPageChange={(page) => paginate((page - 1) * size, size)}
            onPageSizeChange={(next) => paginate(0, next)}
          />
        ) : null}
      </Section>
    </section>
  );
}
