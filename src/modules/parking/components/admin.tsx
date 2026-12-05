// Let administrators manage slots, allocations, waitlists, reports and photo retention; committee members read only.
'use client';
import { Banner } from '@/components/ui/feedback';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import { formatLocalizedNumber } from '@/core/i18n/format';
import {
  PARKING_PHOTO_RETENTION_MAX_DAYS,
  PARKING_PHOTO_RETENTION_MIN_DAYS,
  PARKING_REQUEST_SLOT_TYPES,
  parkingReportResolveInputSchema,
  parkingSettingsInputSchema,
  type ParkingAdminWorkspace,
  type ParkingSummary,
} from '@/modules/parking/schemas/validation';
import {
  PARKING_PASS_STATE_LABELS,
  PARKING_SLOT_TYPE_LABELS,
  parkingPassState,
  parkingQueueText,
} from '@/modules/parking/server/presentation';
import { useId, useState } from 'react';
import { SlotForm, SlotItem } from './admin-controls';
import { ParkingReportItem } from './resident-items';
import {
  PARKING_ACTIONS,
  parkingDisplayTime,
  useParkingCopy,
  type ParkingActions,
} from './shared';

export function ParkingAdminView({
  workspace,
  summary,
  actions = PARKING_ACTIONS,
  fileRequest,
  now: fixedNow,
}: {
  workspace: ParkingAdminWorkspace & { can_edit_settings?: boolean };
  summary?: ParkingSummary;
  actions?: ParkingActions;
  fileRequest?: typeof fetch;
  now?: number;
}) {
  const { locale, t } = useParkingCopy();
  const id = useId();
  const [now] = useState(() => fixedNow ?? Date.now());
  const active = workspace.slots.filter((slot) => !slot.archived_at);
  const archived = workspace.slots.filter((slot) => slot.archived_at);
  const openReports = workspace.reports.filter(
    (report) => report.status === 'open',
  );
  const closedReports = workspace.reports.filter(
    (report) => report.status === 'resolved',
  );

  return (
    <section className="grid min-w-0 gap-space-5">
      <h1 className="text-title font-semibold">{t('Society parking')}</h1>
      {workspace.can_manage ? null : (
        <Banner tone="neutral" title={t('View only')}>
          {t('Only administrators can change slots, allocations and settings.')}
        </Banner>
      )}

      {summary ? (
        <Card title={t('Parking summary')}>
          <dl className="grid gap-space-3 medium:grid-cols-3">
            {[
              ['Active slots', summary.slots_total],
              ['Available condition', summary.condition_counts.available],
              ['Vacant slots', summary.vacant_slots],
              ['Needs attention', summary.condition_counts.needs_attention],
              ['Out of service', summary.condition_counts.out_of_service],
              ['Linked vehicles', summary.vehicle_count],
            ].map(([label, count]) => (
              <div key={String(label)}>
                <dt className="text-caption text-ink-muted">
                  {t(String(label))}
                </dt>
                <dd className="text-title-small font-semibold">
                  {formatLocalizedNumber(Number(count), locale)}
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-space-3 text-caption text-ink-muted">
            {t(
              'This summary shows counts only. Vehicle numbers and resident details are not included.',
            )}
          </p>
        </Card>
      ) : null}

      <Card
        title={t('Slots')}
        description={t('{active} active slots, {allocated} allocated.', {
          active: formatLocalizedNumber(active.length, locale),
          allocated: formatLocalizedNumber(
            active.filter((slot) => slot.allocation).length,
            locale,
          ),
        })}
      >
        <div className="grid gap-space-4">
          {active.length === 0 ? (
            <p className="text-body text-ink-muted">{t('No slots yet.')}</p>
          ) : (
            <ul className="grid gap-space-3">
              {active.map((slot) => (
                <SlotItem
                  key={slot.id}
                  slot={slot}
                  workspace={workspace}
                  actions={actions}
                />
              ))}
            </ul>
          )}
          {workspace.can_manage && workspace.can_edit_settings !== false ? (
            <details className="grid gap-space-2">
              <summary className="min-h-12 cursor-pointer content-center text-brand underline">
                {t('Add a slot')}
              </summary>
              <SlotForm slot={null} actions={actions} />
            </details>
          ) : null}
          {archived.length > 0 ? (
            <details className="grid gap-space-2">
              <summary className="min-h-12 cursor-pointer content-center text-brand underline">
                {t('Archived slots ({count})', {
                  count: formatLocalizedNumber(archived.length, locale),
                })}
              </summary>
              <ul className="grid gap-space-3">
                {archived.map((slot) => (
                  <SlotItem
                    key={slot.id}
                    slot={slot}
                    workspace={workspace}
                    actions={actions}
                  />
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      </Card>

      <Card
        title={t('Waitlists')}
        description={t(
          'One queue per slot type, served in order. Allocate from a slot above.',
        )}
      >
        <div className="grid gap-space-4 medium:grid-cols-3">
          {PARKING_REQUEST_SLOT_TYPES.map((type) => {
            const queue = workspace.queues.filter(
              (request) => request.slot_type === type,
            );
            return (
              <section key={type} className="grid content-start gap-space-2">
                <h3 className="text-body-strong">
                  {t(PARKING_SLOT_TYPE_LABELS[type])} (
                  {formatLocalizedNumber(queue.length, locale)})
                </h3>
                {queue.length === 0 ? (
                  <p className="text-caption text-ink-muted">
                    {t('Nobody waiting.')}
                  </p>
                ) : (
                  <ol className="grid gap-space-2">
                    {queue.map((request) => (
                      <li key={request.id} className="text-caption">
                        <span className="text-body-strong">
                          {t('Unit {unit}', { unit: request.unit_number })}
                        </span>{' '}
                        · {t(parkingQueueText(request.queue_position) ?? '')} ·{' '}
                        {t('since')}{' '}
                        {request.created_at
                          ? parkingDisplayTime(request.created_at, locale)
                          : t('Not available')}
                        {request.note ? ` · ${request.note}` : ''}
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            );
          })}
        </div>
      </Card>

      <Card title={t('Visitor passes')}>
        {!workspace.visitor_enabled ? (
          <p className="text-body text-ink-muted">
            {t('Visitor passes need the Visitors module, which is turned off.')}
          </p>
        ) : workspace.passes.length === 0 ? (
          <p className="text-body text-ink-muted">
            {t('No current visitor passes.')}
          </p>
        ) : (
          <ul className="grid gap-space-2">
            {workspace.passes.map((pass) => (
              <li key={pass.id} className="text-caption">
                <span className="text-body-strong">
                  {t('Slot {label} · {name}', {
                    label: pass.slot_label,
                    name: pass.visitor_name,
                  })}
                </span>{' '}
                · {t('Unit {unit}', { unit: pass.unit_number })} ·{' '}
                {t(PARKING_PASS_STATE_LABELS[parkingPassState(pass, now)])} ·{' '}
                {parkingDisplayTime(pass.starts_at, locale)} –{' '}
                {parkingDisplayTime(pass.ends_at, locale)}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card
        title={t('Wrong-parking reports')}
        description={t('{count} open.', {
          count: formatLocalizedNumber(openReports.length, locale),
        })}
      >
        {workspace.reports.length === 0 ? (
          <p className="text-body text-ink-muted">{t('No reports.')}</p>
        ) : (
          <ul className="grid gap-space-3">
            {[...openReports, ...closedReports].map((report) => (
              <ParkingReportItem
                key={report.id}
                report={report}
                request={fileRequest}
              >
                {workspace.can_manage && report.status === 'open' ? (
                  <ModuleActionForm
                    action={actions.resolveReport}
                    submitLabel={t('Mark resolved')}
                    input={(form) =>
                      parkingReportResolveInputSchema.parse({
                        reportId: report.id,
                        resolutionNote: String(
                          form.get('resolutionNote') ?? '',
                        ),
                      })
                    }
                  >
                    <TextAreaInput
                      id={`${id}-resolve-${report.id}`}
                      name="resolutionNote"
                      label={t('Resolution note (optional)')}
                      maxLength={500}
                    />
                  </ModuleActionForm>
                ) : null}
              </ParkingReportItem>
            ))}
          </ul>
        )}
      </Card>

      <Card
        title={t('Photo retention')}
        description={t(
          'Wrong-parking photos are deleted automatically after this many days.',
        )}
      >
        {workspace.can_manage ? (
          <ModuleActionForm
            action={actions.saveSettings}
            submitLabel={t('Save retention')}
            successFeedback="toast"
            input={(form) =>
              parkingSettingsInputSchema.parse({
                photoRetentionDays: Number(form.get('photoRetentionDays')),
              })
            }
          >
            <TextInput
              id={`${id}-retention`}
              name="photoRetentionDays"
              type="number"
              inputMode="numeric"
              label={t('Keep photos for (days)')}
              helpText={t('{min} to {max} days.', {
                min: formatLocalizedNumber(
                  PARKING_PHOTO_RETENTION_MIN_DAYS,
                  locale,
                ),
                max: formatLocalizedNumber(
                  PARKING_PHOTO_RETENTION_MAX_DAYS,
                  locale,
                ),
              })}
              min={PARKING_PHOTO_RETENTION_MIN_DAYS}
              max={PARKING_PHOTO_RETENTION_MAX_DAYS}
              required
              defaultValue={workspace.settings.photo_retention_days}
            />
          </ModuleActionForm>
        ) : (
          <p className="text-body">
            {t('Photos are kept for {count} days.', {
              count: formatLocalizedNumber(
                workspace.settings.photo_retention_days,
                locale,
              ),
            })}
          </p>
        )}
      </Card>
    </section>
  );
}
