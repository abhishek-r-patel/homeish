// Show partial shortages and record leave, rest, cover and relief.
'use client';

import {
  confirmStaffCoverAction,
  proposeStaffCoverAction,
  recordStaffReliefAction,
  recordStaffRestAction,
  saveStaffCoverageRuleAction,
  saveStaffTimeOffAction,
} from '@/app/(admin)/admin/staff/actions';
import { useUiTranslator } from '@/components/ui/language';
import { Card } from '@/components/ui/record-display';
import type {
  staffCoverageSchema,
  staffCoverWorkspaceSchema,
  staffWeekPreviewSchema,
} from '@/modules/staff/schemas/cover';
import type { z } from 'zod';
import { localTimeToIso } from '@/lib/local-time';
import { StaffActionForm } from './action-form';

type Coverage = z.infer<typeof staffCoverageSchema>;
type Workspace = z.infer<typeof staffCoverWorkspaceSchema>;
type Preview = z.infer<typeof staffWeekPreviewSchema>;

export function CoverageWorkspace({
  coverage,
  preview,
  workspace,
  timeZone,
}: {
  coverage: Coverage;
  preview: Preview;
  workspace: Workspace;
  timeZone: string;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <Card
      description={t(
        'Planned, confirmed and unknown coverage stay separate. A warning never invents attendance.',
      )}
      title={t('Coverage and Replacement')}
    >
      <div className="grid gap-space-5">
        {coverage.segments.length ? (
          <ul className="grid gap-space-2">
            {coverage.segments.map((segment) => (
              <li
                className="rounded-md border border-warning bg-warning-tint/30 p-space-3"
                key={`${segment.team_id}-${segment.starts_at}`}
              >
                <p className="text-body-strong">
                  {t('{missing} people short', {
                    missing: segment.missing_people,
                  })}
                </p>
                <p className="text-caption text-ink-muted">
                  {segment.starts_at} → {segment.ends_at} ·{' '}
                  {segment.planned_people} {t('planned')} ·{' '}
                  {segment.confirmed_people} {t('confirmed')}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-caption text-ink-muted">
            {t('No configured interval has a current shortage.')}
          </p>
        )}

        {workspace.can_plan ? (
          <details className="rounded-md border border-rule p-space-4">
            <summary className="min-h-12 cursor-pointer content-center text-body-strong">
              {t('Leave, rest and replacement')}
            </summary>
            <div className="mt-space-3 grid gap-space-4">
              <StaffActionForm
                action={saveStaffTimeOffAction}
                className="grid gap-space-3 medium:grid-cols-2"
                input={(form) => ({
                  staffId: form.get('staffId'),
                  startsOn: form.get('startsOn'),
                  endsOn: form.get('endsOn'),
                  kind: form.get('kind'),
                  state: form.get('state'),
                  reason: form.get('reason') || null,
                })}
                submitLabel={t('Save Leave or Absence')}
              >
                <label className="grid gap-space-1 text-caption">
                  {t('Staff member')}
                  <select
                    className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
                    name="staffId"
                    required
                  >
                    {workspace.staff.map((staff) => (
                      <option key={staff.id} value={staff.id}>
                        {staff.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-space-1 text-caption">
                  {t('Kind')}
                  <select
                    className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
                    name="kind"
                  >
                    <option value="leave">{t('Leave')}</option>
                    <option value="rest">{t('Weekly Rest')}</option>
                    <option value="absence">{t('Absent')}</option>
                  </select>
                </label>
                <label className="grid gap-space-1 text-caption">
                  {t('From')}
                  <input
                    className="min-h-12 rounded-md border border-rule px-space-3"
                    name="startsOn"
                    required
                    type="date"
                  />
                </label>
                <label className="grid gap-space-1 text-caption">
                  {t('Through')}
                  <input
                    className="min-h-12 rounded-md border border-rule px-space-3"
                    name="endsOn"
                    required
                    type="date"
                  />
                </label>
                <label className="grid gap-space-1 text-caption">
                  {t('State')}
                  <select
                    className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
                    name="state"
                  >
                    <option value="proposed">{t('Proposed')}</option>
                    <option value="confirmed">{t('Confirmed')}</option>
                  </select>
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

              <StaffActionForm
                action={recordStaffRestAction}
                className="grid gap-space-3 medium:grid-cols-[1fr_auto_auto]"
                input={(form) => ({
                  staffId: form.get('staffId'),
                  restDate: form.get('restDate'),
                })}
                submitLabel={t('Record Actual Weekly Rest')}
                submitVariant="secondary"
              >
                <label className="grid gap-space-1 text-caption">
                  {t('Staff member')}
                  <select
                    className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
                    name="staffId"
                    required
                  >
                    {workspace.staff.map((staff) => (
                      <option key={staff.id} value={staff.id}>
                        {staff.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-space-1 text-caption">
                  {t('Rest date')}
                  <input
                    className="min-h-12 rounded-md border border-rule px-space-3"
                    name="restDate"
                    required
                    type="date"
                  />
                </label>
              </StaffActionForm>

              <StaffActionForm
                action={proposeStaffCoverAction}
                className="grid gap-space-3 medium:grid-cols-2"
                input={(form) => ({
                  shiftId: form.get('shiftId'),
                  replacementStaffId: form.get('replacementStaffId'),
                  startsAt: localTimeToIso(
                    String(form.get('startsAt')),
                    timeZone,
                  ),
                  endsAt: localTimeToIso(String(form.get('endsAt')), timeZone),
                  reason: form.get('reason'),
                })}
                submitLabel={t('Propose Replacement')}
                submitVariant="secondary"
              >
                <label className="grid gap-space-1 text-caption">
                  {t('Original shift')}
                  <select
                    className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
                    name="shiftId"
                    required
                  >
                    {preview.shifts.map((shift) => (
                      <option key={shift.id} value={shift.id}>
                        {shift.staff_name} · {shift.starts_at}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-space-1 text-caption">
                  {t('Replacement')}
                  <select
                    className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
                    name="replacementStaffId"
                    required
                  >
                    {workspace.staff.map((staff) => (
                      <option key={staff.id} value={staff.id}>
                        {staff.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-space-1 text-caption">
                  {t('Cover starts')}
                  <input
                    className="min-h-12 rounded-md border border-rule px-space-3"
                    name="startsAt"
                    required
                    type="datetime-local"
                  />
                </label>
                <label className="grid gap-space-1 text-caption">
                  {t('Cover ends')}
                  <input
                    className="min-h-12 rounded-md border border-rule px-space-3"
                    name="endsAt"
                    required
                    type="datetime-local"
                  />
                </label>
                <label className="grid gap-space-1 text-caption medium:col-span-2">
                  {t('Reason')}
                  <input
                    className="min-h-12 rounded-md border border-rule px-space-3"
                    maxLength={500}
                    name="reason"
                    required
                  />
                </label>
              </StaffActionForm>

              <StaffActionForm
                action={recordStaffReliefAction}
                className="grid gap-space-3 medium:grid-cols-2"
                input={(form) => ({
                  staffId: form.get('staffId'),
                  teamId: form.get('teamId'),
                  areaId: null,
                  startsAt: localTimeToIso(
                    String(form.get('startsAt')),
                    timeZone,
                  ),
                  endsAt: localTimeToIso(String(form.get('endsAt')), timeZone),
                  reason: form.get('reason'),
                })}
                submitLabel={t('Record Unplanned Relief')}
              >
                <label className="grid gap-space-1 text-caption">
                  {t('Relief worker')}
                  <select
                    className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
                    name="staffId"
                    required
                  >
                    {workspace.staff.map((staff) => (
                      <option key={staff.id} value={staff.id}>
                        {staff.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-space-1 text-caption">
                  {t('Team')}
                  <select
                    className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
                    name="teamId"
                    required
                  >
                    {workspace.teams.map((team) => (
                      <option key={team.id} value={team.id}>
                        {team.name}
                      </option>
                    ))}
                  </select>
                </label>
                <input
                  aria-label={t('Relief start')}
                  className="min-h-12 rounded-md border border-rule px-space-3"
                  name="startsAt"
                  required
                  type="datetime-local"
                />
                <input
                  aria-label={t('Relief end')}
                  className="min-h-12 rounded-md border border-rule px-space-3"
                  name="endsAt"
                  required
                  type="datetime-local"
                />
                <label className="grid gap-space-1 text-caption medium:col-span-2">
                  {t('Reason')}
                  <input
                    className="min-h-12 rounded-md border border-rule px-space-3"
                    maxLength={500}
                    name="reason"
                    required
                  />
                </label>
              </StaffActionForm>
            </div>
          </details>
        ) : null}
        {workspace.cover_proposals.length ? (
          <section className="grid gap-space-3">
            <h3 className="text-body-strong">{t('Replacement proposals')}</h3>
            {workspace.cover_proposals.map((proposal) => (
              <StaffActionForm
                action={confirmStaffCoverAction}
                className="grid gap-space-2 rounded-md border border-rule p-space-3 medium:grid-cols-[1fr_auto]"
                confirmMessage={t(
                  'Confirm {name} for this exact replacement interval?',
                  {
                    name: proposal.replacement_name,
                  },
                )}
                input={() => ({ coverId: proposal.id })}
                key={proposal.id}
                submitLabel={t('Confirm Replacement')}
              >
                <div>
                  <p className="text-body-strong">
                    {proposal.replacement_name}
                  </p>
                  <p className="text-caption text-ink-muted">
                    {proposal.starts_at} → {proposal.ends_at}
                  </p>
                  <p className="text-caption text-ink-muted">
                    {proposal.reason}
                  </p>
                </div>
              </StaffActionForm>
            ))}
          </section>
        ) : null}

        {workspace.can_manage ? (
          <StaffActionForm
            action={saveStaffCoverageRuleAction}
            className="grid gap-space-3 medium:grid-cols-2"
            input={(form) => ({
              ruleId: null,
              teamId: form.get('teamId'),
              areaId: null,
              weekdays: form.getAll('weekday').map(Number),
              startsAt: form.get('startsAt'),
              endsAt: form.get('endsAt'),
              minimumPeople: Number(form.get('minimumPeople')),
              active: true,
            })}
            submitLabel={t('Add Minimum Coverage')}
            submitVariant="secondary"
          >
            <label className="grid gap-space-1 text-caption">
              {t('Team')}
              <select
                className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
                name="teamId"
                required
              >
                {workspace.teams.map((team) => (
                  <option key={team.id} value={team.id}>
                    {team.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-space-1 text-caption">
              {t('Minimum people')}
              <input
                className="min-h-12 rounded-md border border-rule px-space-3"
                min={1}
                name="minimumPeople"
                required
                type="number"
              />
            </label>
            <input
              aria-label={t('Coverage starts')}
              className="min-h-12 rounded-md border border-rule px-space-3"
              name="startsAt"
              required
              type="time"
            />
            <input
              aria-label={t('Coverage ends')}
              className="min-h-12 rounded-md border border-rule px-space-3"
              name="endsAt"
              required
              type="time"
            />
            <fieldset className="grid gap-space-2 medium:col-span-2">
              <legend className="text-caption font-semibold">
                {t('Coverage days')}
              </legend>
              <div className="flex flex-wrap gap-space-3">
                {['1', '2', '3', '4', '5', '6', '7'].map((day) => (
                  <label
                    className="flex min-h-11 items-center gap-space-2 text-caption"
                    key={day}
                  >
                    <input
                      defaultChecked
                      name="weekday"
                      type="checkbox"
                      value={day}
                    />
                    {day}
                  </label>
                ))}
              </div>
            </fieldset>
          </StaffActionForm>
        ) : null}
      </div>
    </Card>
  );
}
