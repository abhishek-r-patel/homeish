// Record actual shift outcomes and scoped private discrepancies.
'use client';

import {
  markStaffShiftActualAction,
  raiseStaffDisputeAction,
  correctStaffShiftAction,
} from '@/app/(admin)/admin/staff/actions';
import { useUiTranslator } from '@/components/ui/language';
import { Card } from '@/components/ui/record-display';
import type { staffShiftRegisterSchema } from '@/modules/staff/schemas/cover';
import type { z } from 'zod';
import { localTimeToIso } from '@/lib/local-time';
import { StaffActionForm } from './action-form';

type Register = z.infer<typeof staffShiftRegisterSchema>;

export function ShiftRegister({
  shifts,
  timeZone,
  canCorrect,
}: {
  shifts: Register;
  timeZone: string;
  canCorrect: boolean;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <Card
      description={t(
        'Actual times are optional and must be entered as a pair. Missing hours stay Unknown.',
      )}
      title={t('Shift Attendance')}
    >
      {shifts.length ? (
        <ul className="grid gap-space-3">
          {shifts.map((shift) => (
            <li
              className="grid gap-space-3 rounded-md border border-rule p-space-4"
              key={shift.shift_id}
            >
              <div>
                <p className="text-body-strong">
                  {shift.staff_name} · {shift.team_name}
                </p>
                <p className="text-caption text-ink-muted">
                  {shift.area ?? t('General')} · {shift.original_date} ·{' '}
                  {shift.starts_at} → {shift.ends_at}
                </p>
                <p
                  className={`text-caption ${shift.dispute_state === 'open' ? 'text-warning' : 'text-ink-muted'}`}
                >
                  {shift.status ? t(shift.status) : t('Unknown')}
                  {shift.self_correction
                    ? ` · ${t('Known self-correction')}`
                    : ''}
                  {shift.dispute_state === 'open'
                    ? ` · ${t('Dispute open')}`
                    : ''}
                </p>
              </div>
              {!shift.mark_id ? (
                <StaffActionForm
                  action={markStaffShiftActualAction}
                  className="grid min-w-0 gap-space-3 large:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)_auto]"
                  input={(form) => ({
                    shiftId: shift.shift_id,
                    status: form.get('status'),
                    actualStartedAt: form.get('actualStartedAt')
                      ? localTimeToIso(
                          String(form.get('actualStartedAt')),
                          timeZone,
                        )
                      : null,
                    actualFinishedAt: form.get('actualFinishedAt')
                      ? localTimeToIso(
                          String(form.get('actualFinishedAt')),
                          timeZone,
                        )
                      : null,
                    reason: form.get('reason') || null,
                  })}
                  submitLabel={t('Record Actual')}
                >
                  <label className="grid gap-space-1 text-caption">
                    {t('Status')}
                    <select
                      className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
                      name="status"
                    >
                      <option value="present">{t('Present')}</option>
                      <option value="absent">{t('Absent')}</option>
                      <option value="leave">{t('Leave')}</option>
                    </select>
                  </label>
                  <label className="grid gap-space-1 text-caption">
                    {t('Actual start (Optional)')}
                    <input
                      className="min-h-12 rounded-md border border-rule px-space-3"
                      name="actualStartedAt"
                      type="datetime-local"
                    />
                  </label>
                  <label className="grid gap-space-1 text-caption">
                    {t('Actual finish (Optional)')}
                    <input
                      className="min-h-12 rounded-md border border-rule px-space-3"
                      name="actualFinishedAt"
                      type="datetime-local"
                    />
                  </label>
                  <label className="grid gap-space-1 text-caption">
                    {t('Reason (Optional)')}
                    <input
                      className="min-h-12 rounded-md border border-rule px-space-3"
                      maxLength={500}
                      name="reason"
                    />
                  </label>
                </StaffActionForm>
              ) : (
                <div className="grid gap-space-3">
                  <StaffActionForm
                    action={raiseStaffDisputeAction}
                    className="grid gap-space-3 medium:grid-cols-[1fr_auto]"
                    input={(form) => ({
                      shiftMarkId: shift.mark_id,
                      reason: form.get('reason'),
                    })}
                    submitLabel={t('Raise Discrepancy')}
                    submitVariant="secondary"
                  >
                    <label className="grid gap-space-1 text-caption">
                      {t('Why does this actual need review?')}
                      <input
                        className="min-h-12 rounded-md border border-rule px-space-3"
                        maxLength={500}
                        name="reason"
                        required
                      />
                    </label>
                  </StaffActionForm>
                  {canCorrect ? (
                    <StaffActionForm
                      action={correctStaffShiftAction}
                      className="grid gap-space-3 medium:grid-cols-2"
                      input={(form) => ({
                        shiftMarkId: shift.mark_id,
                        status: form.get('correctedStatus'),
                        actualStartedAt: form.get('correctedStart')
                          ? localTimeToIso(
                              String(form.get('correctedStart')),
                              timeZone,
                            )
                          : null,
                        actualFinishedAt: form.get('correctedFinish')
                          ? localTimeToIso(
                              String(form.get('correctedFinish')),
                              timeZone,
                            )
                          : null,
                        reason: form.get('correctionReason'),
                      })}
                      submitLabel={t('Correct Original Actual')}
                      submitVariant="secondary"
                    >
                      <select
                        aria-label={t('Corrected status')}
                        className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
                        name="correctedStatus"
                      >
                        <option value="present">{t('Present')}</option>
                        <option value="absent">{t('Absent')}</option>
                        <option value="leave">{t('Leave')}</option>
                      </select>
                      <input
                        aria-label={t('Corrected actual start')}
                        className="min-h-12 rounded-md border border-rule px-space-3"
                        name="correctedStart"
                        type="datetime-local"
                      />
                      <input
                        aria-label={t('Corrected actual finish')}
                        className="min-h-12 rounded-md border border-rule px-space-3"
                        name="correctedFinish"
                        type="datetime-local"
                      />
                      <input
                        aria-label={t('Correction reason')}
                        className="min-h-12 rounded-md border border-rule px-space-3"
                        maxLength={500}
                        name="correctionReason"
                        required
                      />
                    </StaffActionForm>
                  ) : null}
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-body text-ink-muted">
          {t('No shifts are available for this week.')}
        </p>
      )}
    </Card>
  );
}
