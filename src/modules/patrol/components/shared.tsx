// Shared Guard Patrol route states, actions, private incident photo upload and signed photo links.
'use client';
import {
  addPatrolIncidentNoteAction,
  closePatrolIncidentAction,
  savePatrolCheckpointAction,
  savePatrolScheduleAction,
  savePatrolSettingsAction,
  setPatrolCheckpointActiveAction,
  setPatrolScheduleActiveAction,
} from '@/app/(admin)/admin/patrol/actions';
import {
  acknowledgePatrolHandoverAction,
  createPatrolHandoverAction,
  createPatrolIncidentAction,
  recordPatrolScanAction,
} from '@/app/(guard)/guard/patrol/actions';
import { ErrorPanel, Skeleton } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import {
  formatLocalizedDateTime,
  formatLocalizedNumber,
  formatLocalizedTime,
} from '@/core/i18n/format';
import type { Locale } from '@/core/i18n/locale';
import { translateMessage } from '@/core/i18n/messages';
import { ModuleDisabledPage } from '@/core/modules/module-disabled-page';
import { type PatrolSeverity } from '@/modules/patrol/schemas/validation';
import {
  PATROL_SEVERITY_LABELS,
  formatClockTime as formatEnglishClockTime,
  formatInterval as formatEnglishInterval,
  formatPatrolClock as formatEnglishPatrolClock,
  formatPatrolTime as formatEnglishPatrolTime,
} from '@/modules/patrol/server/presentation';

export type PatrolActions = {
  saveSettings: ModuleFormAction;
  saveCheckpoint: ModuleFormAction;
  setCheckpointActive: ModuleFormAction;
  saveSchedule: ModuleFormAction;
  setScheduleActive: ModuleFormAction;
  addIncidentNote: ModuleFormAction;
  closeIncident: ModuleFormAction;
  scan: ModuleFormAction;
  createIncident: ModuleFormAction;
  createHandover: ModuleFormAction;
  acknowledgeHandover: ModuleFormAction;
};

export const PATROL_ACTIONS: PatrolActions = {
  saveSettings: savePatrolSettingsAction,
  saveCheckpoint: savePatrolCheckpointAction,
  setCheckpointActive: setPatrolCheckpointActiveAction,
  saveSchedule: savePatrolScheduleAction,
  setScheduleActive: setPatrolScheduleActiveAction,
  addIncidentNote: addPatrolIncidentNoteAction,
  closeIncident: closePatrolIncidentAction,
  scan: recordPatrolScanAction,
  createIncident: createPatrolIncidentAction,
  createHandover: createPatrolHandoverAction,
  acknowledgeHandover: acknowledgePatrolHandoverAction,
};

export type PatrolRouteStateKind = 'loading' | 'error' | 'disabled' | 'denied';

export function formatPatrolTime(
  value: Date | string,
  timeZone: string,
  locale: Locale | null = null,
) {
  return locale
    ? formatLocalizedDateTime(
        typeof value === 'string' ? new Date(value) : value,
        locale,
        {
          timeZone,
          day: 'numeric',
          month: 'short',
          hour: 'numeric',
          minute: '2-digit',
        },
      )
    : formatEnglishPatrolTime(value, timeZone);
}

export function formatPatrolClock(
  value: Date | string,
  timeZone: string,
  locale: Locale | null = null,
) {
  return locale
    ? formatLocalizedTime(
        typeof value === 'string' ? new Date(value) : value,
        locale,
        { timeZone },
      )
    : formatEnglishPatrolClock(value, timeZone);
}

export function formatClockTime(value: string, locale: Locale | null = null) {
  return locale
    ? formatLocalizedTime(
        new Date(`2000-01-01T${value.slice(0, 5)}:00Z`),
        locale,
        { timeZone: 'UTC' },
      )
    : formatEnglishClockTime(value);
}

export function formatInterval(minutes: number, locale: Locale | null = null) {
  if (!locale) return formatEnglishInterval(minutes);
  if (minutes === 60) return translateMessage(locale, 'every hour');
  return translateMessage(
    locale,
    minutes % 60 === 0 ? 'every {count} hours' : 'every {count} minutes',
    {
      count: formatLocalizedNumber(
        minutes % 60 === 0 ? minutes / 60 : minutes,
        locale,
      ),
    },
  );
}

export function PatrolRouteState({
  kind,
  title = 'Patrol',
  returnHref = '/',
  retryHref,
  referenceId,
  message,
}: {
  kind: PatrolRouteStateKind;
  title?: string;
  returnHref?: string;
  retryHref?: string;
  referenceId?: string;
  message?: string;
}) {
  const { translate: t, translateFeedback } = useUiTranslator();
  if (kind === 'disabled')
    return (
      <ModuleDisabledPage embedded moduleKey="patrol" returnHref={returnHref} />
    );
  const copy = {
    loading: { title: 'Loading patrol', message: 'Loading patrol.' },
    denied: {
      title: 'Patrol access is restricted',
      message:
        'You do not have access to this view. Return to your workspace or ask an administrator to review your access.',
    },
    error: {
      title: 'Could not load patrol',
      message: 'Nothing has changed. Retry in a moment.',
    },
  }[kind];
  return (
    <section className="grid min-w-0 gap-space-4">
      <h1 className="text-title font-semibold">{t(title)}</h1>
      {kind === 'loading' ? (
        <Skeleton label={t(copy.title)} rows={5} />
      ) : (
        <ErrorPanel
          title={t(copy.title)}
          message={message ? translateFeedback(message) : t(copy.message)}
          referenceId={referenceId}
          action={
            <div className="flex flex-wrap gap-space-3">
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
                {t('Back to your workspace')}
              </a>
            </div>
          }
        />
      )}
    </section>
  );
}

/** A one-button action such as activate, deactivate or acknowledge. */
export function PatrolQuickAction({
  action,
  input,
  label,
  confirmMessage,
}: {
  action: ModuleFormAction;
  input: unknown;
  label: string;
  confirmMessage?: string;
}) {
  return (
    <ModuleActionForm
      action={action}
      input={() => input}
      submitLabel={label}
      confirmMessage={confirmMessage}
    >
      {null}
    </ModuleActionForm>
  );
}

const SEVERITY_CLASSES: Record<PatrolSeverity, string> = {
  low: 'bg-neutral-tint text-neutral',
  medium: 'bg-info-tint text-info',
  high: 'bg-warning-tint text-warning',
  critical: 'bg-danger-tint text-danger',
};

export function PatrolSeverityChip({ severity }: { severity: PatrolSeverity }) {
  const { translate: t } = useUiTranslator();
  return (
    <span
      className={`inline-flex min-h-6 items-center rounded-sm px-space-2 text-micro ${SEVERITY_CLASSES[severity]}`}
    >
      {t('{severity} severity', {
        severity: t(PATROL_SEVERITY_LABELS[severity]),
      })}
    </span>
  );
}
