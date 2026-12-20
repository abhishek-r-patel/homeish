// Shared Utility Metering route states, actions, private photo upload, signed photo links and reading form.
'use client';
import {
  confirmMeteringResourceImportAction,
  previewMeteringResourceImportAction,
  recordMeteringReadingAction,
  reviewMeteringFindingAction,
  reviewMeteringResourceLogAction,
  reviewMeteringReadingAction,
  runMeteringBillingAction,
  saveMeteringMeterAction,
  saveMeteringResourceAction,
  saveMeteringResourceAssignmentAction,
  saveMeteringResourceLogAction,
  saveMeteringSeasonalCheckAction,
  saveMeteringSeasonalTemplateAction,
  setMeteringRateAction,
  submitMeteringFindingAction,
  submitMeteringReadingAction,
} from '@/app/(resident)/metering/actions';
import type { ServerActionResult } from '@/core/actions/server-action';
import { ErrorPanel, Skeleton } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import { type ModuleFormAction } from '@/components/ui/module-action-form';
import { createComponentTranslator } from '@/core/i18n/catalogs/hi-components';
import {
  formatLocalizedCurrency,
  formatLocalizedDate,
  formatLocalizedDateTime,
  formatLocalizedNumber,
} from '@/core/i18n/format';
import type { Locale } from '@/core/i18n/locale';
import { ModuleDisabledPage } from '@/core/modules/module-disabled-page';
import { type MeteringMeter } from '@/modules/metering/schemas/validation';
import type { MeteringResourceImportPreview } from '@/modules/metering/server/resource-imports';
import {
  METERING_TIME_ZONE,
  METERING_UNIT_LABELS,
  formatMeterValue,
  formatMeteringPaise,
  formatRatePaise,
} from '@/modules/metering/server/presentation';

export type MeteringActions = {
  saveMeter: ModuleFormAction;
  setRate: ModuleFormAction;
  record: ModuleFormAction;
  submit: ModuleFormAction;
  review: ModuleFormAction;
  runBilling: ModuleFormAction;
  saveResource: ModuleFormAction;
  assignResource: ModuleFormAction;
  saveResourceLog: ModuleFormAction;
  reviewResourceLog: ModuleFormAction;
  confirmResourceImport: ModuleFormAction;
  saveSeasonalTemplate: ModuleFormAction;
  saveSeasonalCheck: ModuleFormAction;
  submitFinding: ModuleFormAction;
  reviewFinding: ModuleFormAction;
  previewResourceImport: (
    input: unknown,
  ) => Promise<
    ServerActionResult<MeteringResourceImportPreview & { previewedAt: string }>
  >;
};

export const METERING_ACTIONS: MeteringActions = {
  saveMeter: saveMeteringMeterAction,
  setRate: setMeteringRateAction,
  record: recordMeteringReadingAction,
  submit: submitMeteringReadingAction,
  review: reviewMeteringReadingAction,
  runBilling: runMeteringBillingAction,
  saveResource: saveMeteringResourceAction,
  assignResource: saveMeteringResourceAssignmentAction,
  saveResourceLog: saveMeteringResourceLogAction,
  reviewResourceLog: reviewMeteringResourceLogAction,
  confirmResourceImport: confirmMeteringResourceImportAction,
  saveSeasonalTemplate: saveMeteringSeasonalTemplateAction,
  saveSeasonalCheck: saveMeteringSeasonalCheckAction,
  submitFinding: submitMeteringFindingAction,
  reviewFinding: reviewMeteringFindingAction,
  previewResourceImport: previewMeteringResourceImportAction,
};

export function useMeteringCopy() {
  const {
    locale: activeLocale,
    translate,
    translateFeedback,
  } = useUiTranslator();
  const locale = activeLocale ?? 'en';
  return {
    locale,
    t: createComponentTranslator(locale, translate),
    translateFeedback,
  };
}

export function meteringDisplayValue(value: string, locale: Locale) {
  const negative = value.startsWith('-');
  const normalized = Number(
    formatMeterValue(negative ? value.slice(1) : value),
  );
  return formatLocalizedNumber(negative ? -normalized : normalized, locale, {
    maximumFractionDigits: 3,
  });
}

export function meteringDisplayDate(value: string, locale: Locale) {
  return formatLocalizedDate(
    new Date(`${value.slice(0, 10)}T00:00:00.000Z`),
    locale,
    {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    },
  );
}

export function meteringDisplayMonth(value: string, locale: Locale) {
  return formatLocalizedDate(
    new Date(`${value.slice(0, 7)}-01T00:00:00.000Z`),
    locale,
    { month: 'short', year: 'numeric', timeZone: 'UTC' },
  );
}

export function meteringDisplayTime(
  value: string,
  locale: Locale,
  timeZone = METERING_TIME_ZONE,
) {
  return formatLocalizedDateTime(new Date(value), locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone,
  });
}

export function meteringDisplayPaise(paise: number, locale: Locale) {
  return locale === 'hi'
    ? formatLocalizedCurrency(paise, locale)
    : formatMeteringPaise(paise);
}

export function meteringDisplayRate(
  paise: number,
  meterType: MeteringMeter['meter_type'],
  locale: Locale,
) {
  return locale === 'hi'
    ? `${meteringDisplayPaise(paise, locale)} प्रति ${METERING_UNIT_LABELS[meterType]}`
    : formatRatePaise(paise, meterType);
}

export type MeteringRouteStateKind =
  'loading' | 'error' | 'disabled' | 'denied';

export function MeteringRouteState({
  kind,
  title = 'Meters',
  returnHref = '/',
  retryHref,
  referenceId,
  message,
}: {
  kind: MeteringRouteStateKind;
  title?: string;
  returnHref?: string;
  retryHref?: string;
  referenceId?: string;
  message?: string;
}) {
  const { t, translateFeedback } = useMeteringCopy();
  if (kind === 'disabled')
    return (
      <ModuleDisabledPage
        embedded
        moduleKey="metering"
        returnHref={returnHref}
      />
    );
  const copy = {
    loading: { title: 'Loading meters', message: 'Loading meters.' },
    denied: {
      title: 'Metering access is restricted',
      message:
        'You do not have access to this view. Return to your workspace or ask an administrator to review your access.',
    },
    error: {
      title: 'Could not load meters',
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
          message={translateFeedback(message ?? copy.message)}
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
                {t('Back to Your Workspace')}
              </a>
            </div>
          }
        />
      )}
    </section>
  );
}
