// Shared Parking route states, private photo upload and signed photo links.
'use client';
import {
  allocateParkingSlotAction,
  archiveParkingSlotAction,
  cancelParkingPassAction,
  cancelParkingRequestAction,
  createParkingPassAction,
  createParkingReportAction,
  createParkingRequestAction,
  endParkingAllocationAction,
  resolveParkingReportAction,
  saveParkingSettingsAction,
  saveParkingSlotAction,
  setParkingConditionAction,
  setParkingVehicleLinkAction,
} from '@/app/(resident)/parking/actions';
import { ErrorPanel, Skeleton } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { createComponentTranslator } from '@/core/i18n/catalogs/hi-components';
import { formatLocalizedDateTime } from '@/core/i18n/format';
import { ModuleDisabledPage } from '@/core/modules/module-disabled-page';
import { PARKING_TIME_ZONE } from '@/modules/parking/server/presentation';

export function useParkingCopy() {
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

export function parkingDisplayTime(value: string, locale: 'en' | 'hi') {
  return formatLocalizedDateTime(new Date(value), locale, {
    timeZone: PARKING_TIME_ZONE,
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export type ParkingActions = {
  saveSettings: ModuleFormAction;
  saveSlot: ModuleFormAction;
  archiveSlot: ModuleFormAction;
  setCondition: ModuleFormAction;
  allocate: ModuleFormAction;
  endAllocation: ModuleFormAction;
  resolveReport: ModuleFormAction;
  createRequest: ModuleFormAction;
  cancelRequest: ModuleFormAction;
  setVehicleLink: ModuleFormAction;
  createPass: ModuleFormAction;
  cancelPass: ModuleFormAction;
  createReport: ModuleFormAction;
};

export const PARKING_ACTIONS: ParkingActions = {
  saveSettings: saveParkingSettingsAction,
  saveSlot: saveParkingSlotAction,
  archiveSlot: archiveParkingSlotAction,
  setCondition: setParkingConditionAction,
  allocate: allocateParkingSlotAction,
  endAllocation: endParkingAllocationAction,
  resolveReport: resolveParkingReportAction,
  createRequest: createParkingRequestAction,
  cancelRequest: cancelParkingRequestAction,
  setVehicleLink: setParkingVehicleLinkAction,
  createPass: createParkingPassAction,
  cancelPass: cancelParkingPassAction,
  createReport: createParkingReportAction,
};

export type ParkingRouteStateKind = 'loading' | 'error' | 'disabled' | 'denied';

export function ParkingRouteState({
  kind,
  title = 'Parking',
  returnHref = '/',
  retryHref,
  referenceId,
  message,
}: {
  kind: ParkingRouteStateKind;
  title?: string;
  returnHref?: string;
  retryHref?: string;
  referenceId?: string;
  message?: string;
}) {
  const { t, translateFeedback } = useParkingCopy();
  if (kind === 'disabled')
    return (
      <ModuleDisabledPage
        embedded
        moduleKey="parking"
        returnHref={returnHref}
      />
    );
  const copy = {
    loading: { title: 'Loading parking', message: 'Loading parking.' },
    denied: {
      title: 'Parking access is restricted',
      message:
        'You do not have access to this view. Return to your workspace or ask an administrator to review your access.',
    },
    error: {
      title: 'Could not load parking',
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
                {t('Back to your workspace')}
              </a>
            </div>
          }
        />
      )}
    </section>
  );
}

/** Keep a small one-button action, such as cancel or end, consistent everywhere. */
export function ParkingQuickAction({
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
