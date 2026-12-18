// Show a minimal gate home and the signed-in guard identity.
import { ComingUp } from '@/components/home/dashboard-graphs';
import { QuickActionTiles } from '@/components/home/dashboard-sections';
import { Banner } from '@/components/ui/feedback';
import { ModuleIconTile } from '@/components/ui/module-icon';
import { AppError, createRequestId } from '@/core/errors';
import { getComingUp } from '@/core/home/dashboard-reads';
import {
  getAllowedQuickActions,
  getConfiguredQuickActions,
} from '@/core/home/workspace-operations';
import { translateMessage, type MessageValues } from '@/core/i18n/messages';
import { getRequestLocale } from '@/core/i18n/request-locale';
import { getRoleNavigation } from '@/core/modules';
import { buildRequestContext } from '@/core/tenancy/request-context';
import { isPettyCashCustodian } from '@/modules/expense/server/reconciliation-operations';
import { requireIdentifiedGuard } from '@/modules/guards/server/operations';
import Link from 'next/link';
import { getDutyWorkspace } from '@/core/duties/operations';
import { getGateShiftBriefing } from '@/core/home/gate-briefing';
import { GateBriefing } from '@/components/home/gate-briefing';

export default async function GuardHomePage() {
  const locale = await getRequestLocale();
  const t = (source: string, values?: MessageValues) =>
    translateMessage(locale, source, values);
  const context = await buildRequestContext(createRequestId());
  let guard: { id: string; name: string } | null = null;
  try {
    guard = await requireIdentifiedGuard();
  } catch (error) {
    if (!(error instanceof AppError) || error.code !== 'GUARD_NOT_IDENTIFIED') {
      throw error;
    }
  }
  const gateLinks = getRoleNavigation(context.roles, [
    ...context.enabledModules,
  ]).filter(
    (item) =>
      item.moduleKey === 'visitor' ||
      item.moduleKey === 'delivery' ||
      item.moduleKey === 'patrol' ||
      item.moduleKey === 'tenancy' ||
      item.moduleKey === 'service_request',
  );
  const showPettyCash = await isPettyCashCustodian(context);
  const [quickActions, allQuickActions, comingUp] = await Promise.all([
    getConfiguredQuickActions(context, 'guard'),
    getAllowedQuickActions(context, 'guard'),
    getComingUp(context),
  ]);
  const dutyWorkspace = await getDutyWorkspace('my_shift');
  let briefing: Awaited<ReturnType<typeof getGateShiftBriefing>> = null;
  let briefingUnavailable = false;
  if (guard && context.enabledModules.has('delivery')) {
    try {
      briefing = await getGateShiftBriefing();
    } catch {
      briefingUnavailable = true;
    }
  }
  return (
    <section className="grid gap-space-4">
      <header className="flex items-center gap-space-4 rounded-lg border border-rule bg-surface p-space-5 shadow-card">
        <ModuleIconTile moduleKey="core" />
        <div className="grid gap-space-1">
          <p className="text-caption font-semibold uppercase tracking-wide text-brand">
            {t('Gate')}
          </p>
          <h1 className="text-heading font-semibold">
            {guard ? t('Hello {name}', { name: guard.name }) : t('Gate Home')}
          </h1>
        </div>
      </header>
      {guard ? (
        <Banner tone="success">
          <p>
            {t('Ready to record gate activity as {name}.', {
              name: guard.name,
            })}
          </p>
        </Banner>
      ) : (
        <Banner tone="warning">
          <p>
            {t('Identify the guard on duty before recording gate activity.')}
          </p>
        </Banner>
      )}
      {briefing ? <GateBriefing briefing={briefing} locale={locale} /> : null}
      {briefingUnavailable ? (
        <Banner tone="warning">
          <p>
            {t(
              'Shift briefing is unavailable. Other gate actions still work; refresh to retry.',
            )}
          </p>
        </Banner>
      ) : null}
      {gateLinks.length ? (
        <nav aria-label={t('Gate activity')} className="grid gap-space-3">
          {gateLinks.map((item) => (
            <Link
              className="flex min-h-16 items-center gap-space-3 rounded-lg border border-rule bg-surface px-space-4 text-body-strong shadow-card focus-visible:outline-2 focus-visible:outline-focus"
              href={item.href}
              key={item.href}
            >
              <ModuleIconTile moduleKey={item.moduleKey} size="sm" />
              {t(item.label)}
            </Link>
          ))}
        </nav>
      ) : (
        <p className="text-body text-ink-muted">
          {t(
            'Gate activity tools will appear here as society modules are enabled.',
          )}
        </p>
      )}
      {showPettyCash ? (
        <Link
          className="flex min-h-16 items-center gap-space-3 rounded-lg border border-rule bg-surface px-space-4 text-body-strong shadow-card focus-visible:outline-2 focus-visible:outline-focus"
          href="/petty-cash"
        >
          <ModuleIconTile moduleKey="expense" size="sm" />
          {t('Petty Cash')}
        </Link>
      ) : null}
      {dutyWorkspace.settings.enabled ? (
        <Link
          className="flex min-h-16 items-center gap-space-3 rounded-lg border border-rule bg-surface px-space-4 text-body-strong shadow-card focus-visible:outline-2 focus-visible:outline-focus"
          href="/guard/duties"
        >
          <ModuleIconTile moduleKey="core" size="sm" />
          {t('Duties')}
        </Link>
      ) : null}
      <QuickActionTiles
        actions={quickActions.filter(
          (action) => !gateLinks.some((item) => item.href === action.href),
        )}
        availableActions={allQuickActions.filter(
          (action) => !gateLinks.some((item) => item.href === action.href),
        )}
      />
      <ComingUp items={comingUp} timezone="Asia/Kolkata" />
    </section>
  );
}
