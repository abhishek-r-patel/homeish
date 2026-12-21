// Review future edits and the flat-wide return before committing either change.
'use client';

import { useMemo, useState } from 'react';
import { Banner } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import type { AwaySchedule, AwayScheduleReview } from '@/core/away/schemas';
import {
  awayFlatReturnInputSchema,
  awayFlatReturnReviewSchema,
  awayScheduleEditInputSchema,
  awayScheduleReviewSchema,
} from '@/core/away/schemas';
import { localTimeToIso } from '@/lib/local-time';

export function AwayScheduleReviewControls({
  unitId,
  timeZone,
  schedules,
  reviewEditAction,
  saveEditAction,
  reviewReturnAction,
  returnAction,
}: {
  unitId: string;
  timeZone: string;
  schedules: readonly AwaySchedule[];
  reviewEditAction: ModuleFormAction;
  saveEditAction: ModuleFormAction;
  reviewReturnAction: ModuleFormAction;
  returnAction: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const [scheduleId, setScheduleId] = useState(
    schedules.find((schedule) =>
      schedule.periods.some((period) => period.status === 'scheduled'),
    )?.id ?? '',
  );
  const [scope, setScope] = useState<'one' | 'all'>('one');
  const [periodId, setPeriodId] = useState('');
  const [editReview, setEditReview] = useState<AwayScheduleReview | null>(null);
  const [returnReview, setReturnReview] = useState<ReturnType<
    typeof awayFlatReturnReviewSchema.parse
  > | null>(null);
  const selectedSchedule = schedules.find(
    (schedule) => schedule.id === scheduleId,
  );
  const futurePeriods = useMemo(
    () =>
      selectedSchedule?.periods.filter(
        (period) => period.status === 'scheduled',
      ) ?? [],
    [selectedSchedule],
  );
  const selectedPeriod =
    futurePeriods.find((period) => period.id === periodId) ?? futurePeriods[0];
  const selectedPeriodIds =
    scope === 'all'
      ? futurePeriods.map((period) => period.id)
      : selectedPeriod
        ? [selectedPeriod.id]
        : [];
  return (
    <section className="grid gap-space-5">
      <Card
        title={t('Review Future Away Edits')}
        description={t(
          'Past evidence stays unchanged. Every replacement set is reviewed before it can replace one or all future occurrences.',
        )}
      >
        {selectedSchedule && selectedPeriod ? (
          <>
            <div className="grid gap-space-3 medium:grid-cols-2">
              <SelectInput
                id="away-edit-schedule"
                label={t('Away schedule')}
                onChange={(event) => {
                  setScheduleId(event.currentTarget.value);
                  setPeriodId('');
                  setEditReview(null);
                }}
                options={schedules
                  .filter((schedule) =>
                    schedule.periods.some(
                      (period) => period.status === 'scheduled',
                    ),
                  )
                  .map((schedule) => ({
                    value: schedule.id,
                    label: `${t(schedule.repeatKind)} · ${schedule.periods.length}`,
                  }))}
                value={scheduleId}
              />
              <SelectInput
                id="away-edit-scope"
                label={t('Occurrences to edit')}
                onChange={(event) => {
                  setScope(event.currentTarget.value as 'one' | 'all');
                  setEditReview(null);
                }}
                options={[
                  { value: 'one', label: t('One future occurrence') },
                  { value: 'all', label: t('All future occurrences') },
                ]}
                value={scope}
              />
              {scope === 'one' ? (
                <SelectInput
                  id="away-edit-period"
                  label={t('Future occurrence')}
                  onChange={(event) => {
                    setPeriodId(event.currentTarget.value);
                    setEditReview(null);
                  }}
                  options={futurePeriods.map((period) => ({
                    value: period.id,
                    label: `${period.startsAt} → ${period.endsAt}`,
                  }))}
                  value={selectedPeriod.id}
                />
              ) : null}
            </div>
            <ModuleActionForm
              action={reviewEditAction}
              onSaved={(data) =>
                setEditReview(awayScheduleReviewSchema.parse(data))
              }
              submitLabel={t('Review Edited Away Occurrences')}
              input={(form) => {
                const shiftMinutes =
                  scope === 'all' ? Number(form.get('shiftMinutes') ?? 0) : 0;
                const replacementPeriods =
                  scope === 'all'
                    ? futurePeriods.map((period) => ({
                        startsAt: new Date(
                          Date.parse(period.startsAt) + shiftMinutes * 60_000,
                        ).toISOString(),
                        endsAt: new Date(
                          Date.parse(period.endsAt) + shiftMinutes * 60_000,
                        ).toISOString(),
                      }))
                    : [
                        {
                          startsAt: localTimeToIso(
                            String(form.get('startsAt') ?? ''),
                            timeZone,
                          ),
                          endsAt: localTimeToIso(
                            String(form.get('endsAt') ?? ''),
                            timeZone,
                          ),
                        },
                      ];
                return {
                  scheduleId,
                  periodIds: selectedPeriodIds,
                  periods: replacementPeriods,
                };
              }}
            >
              {scope === 'one' ? (
                <div className="grid gap-space-3 medium:grid-cols-2">
                  <TextInput
                    id="away-edit-start"
                    label={t('Replacement start')}
                    name="startsAt"
                    required
                    type="datetime-local"
                  />
                  <TextInput
                    id="away-edit-end"
                    label={t('Replacement end')}
                    name="endsAt"
                    required
                    type="datetime-local"
                  />
                </div>
              ) : (
                <TextInput
                  id="away-edit-shift"
                  label={t('Shift every future occurrence by minutes')}
                  min={-720}
                  max={720}
                  name="shiftMinutes"
                  required
                  type="number"
                />
              )}
            </ModuleActionForm>
            {editReview ? (
              <ModuleActionForm
                action={saveEditAction}
                idempotent
                submitLabel={t('Confirm Edited Away Occurrences')}
                input={(_, clientRequestId) =>
                  awayScheduleEditInputSchema.parse({
                    scheduleId,
                    periodIds: selectedPeriodIds,
                    periods: editReview.periods,
                    previewFingerprint: editReview.fingerprint,
                    expectedVersion: selectedSchedule.version,
                    clientRequestId,
                  })
                }
              >
                <Banner title={t('Reviewed replacement set')} tone="info">
                  {t(
                    '{days} continuous days; stale coverage and linked decisions were rechecked.',
                    { days: editReview.continuousDays },
                  )}
                </Banner>
              </ModuleActionForm>
            ) : null}
          </>
        ) : (
          <p className="text-body text-ink-muted">
            {t('No future Away occurrence is available to edit.')}
          </p>
        )}
      </Card>

      <Card
        title={t('Return From All Active Away Plans')}
        description={t(
          'Review every active occurrence for this flat first. Checkout and emergency paths remain available.',
        )}
      >
        <ModuleActionForm
          action={reviewReturnAction}
          onSaved={(data) =>
            setReturnReview(awayFlatReturnReviewSchema.parse(data))
          }
          submitLabel={t('Review Flat-Wide Return')}
          input={() => ({ unitId })}
        >
          <input name="unitId" type="hidden" value={unitId} />
        </ModuleActionForm>
        {returnReview ? (
          <ModuleActionForm
            action={returnAction}
            submitLabel={t('Confirm Return Now')}
            input={(form) =>
              awayFlatReturnInputSchema.parse({
                unitId,
                skipFuture: form.get('skipFuture') === 'on',
                previewFingerprint: returnReview.fingerprint,
              })
            }
          >
            <p className="text-caption text-ink-muted">
              {returnReview.currentPeriods.length
                ? t(
                    '{count} active occurrence(s) will end now. Next start: {date}.',
                    {
                      count: returnReview.currentPeriods.length,
                      date: returnReview.nextStart ?? t('None'),
                    },
                  )
                : t('No Away occurrence is active now.')}
            </p>
            <label className="flex min-h-12 items-center gap-space-2">
              <input name="skipFuture" type="checkbox" />
              {t('Also skip all future repeats')}
            </label>
          </ModuleActionForm>
        ) : null}
      </Card>
    </section>
  );
}
