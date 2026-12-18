// Preview and publish five-week P71A staff plans without drag-only controls.
'use client';

import {
  publishStaffRotaAction,
  saveStaffPatternAction,
  confirmNoStaffShiftsAction,
} from '@/app/(admin)/admin/staff/actions';
import { useUiTranslator } from '@/components/ui/language';
import { Card } from '@/components/ui/record-display';
import type {
  staffCoverWorkspaceSchema,
  staffWeekPreviewSchema,
} from '@/modules/staff/schemas/cover';
import type { z } from 'zod';
import { StaffActionForm } from './action-form';

type Workspace = z.infer<typeof staffCoverWorkspaceSchema>;
type Preview = z.infer<typeof staffWeekPreviewSchema>;

export function WeeklyRota({
  preview,
  workspace,
}: {
  preview: Preview;
  workspace: Workspace;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <Card
      description={t(
        'Automatic per-shift attendance starts on {date}. The current week and next four stay in view.',
        { date: preview.cutover_date },
      )}
      title={t('Weekly Rota')}
    >
      <div className="grid gap-space-5">
        {workspace.can_plan ? (
          <details className="rounded-md border border-rule p-space-4">
            <summary className="min-h-12 cursor-pointer content-center text-body-strong">
              {t('Usual Shift Setup')}
            </summary>
            <StaffActionForm
              action={saveStaffPatternAction}
              className="mt-space-3 grid gap-space-3 medium:grid-cols-2"
              input={(form) => ({
                patternId: null,
                staffId: form.get('staffId'),
                teamId: form.get('teamId'),
                areaId: form.get('areaId') || null,
                vendorContractId: form.get('vendorContractId') || null,
                mode: form.get('mode'),
                weekdays: form.getAll('weekday').map(Number),
                startsAt: form.get('startsAt') || null,
                endsAt: form.get('endsAt') || null,
                fixedWeeklyOff:
                  form.get('flexibleOff') === 'on'
                    ? null
                    : Number(form.get('fixedWeeklyOff')),
                flexibleWeeklyOff: form.get('flexibleOff') === 'on',
                effectiveFrom: form.get('effectiveFrom'),
                effectiveThrough: form.get('effectiveThrough') || null,
              })}
              submitLabel={t('Save Shift Pattern')}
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
                {t('Work area (Optional)')}
                <select
                  className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
                  defaultValue=""
                  name="areaId"
                >
                  <option value="">{t('General')}</option>
                  {workspace.areas.map((area) => (
                    <option key={area.id} value={area.id}>
                      {area.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-space-1 text-caption">
                {t('Schedule mode')}
                <select
                  className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
                  defaultValue="usual"
                  name="mode"
                >
                  <option value="usual">{t('Usual Shifts')}</option>
                  <option value="relief_only">{t('Relief Only')}</option>
                </select>
              </label>
              <label className="grid gap-space-1 text-caption">
                {t('Start time')}
                <input
                  className="min-h-12 rounded-md border border-rule px-space-3"
                  name="startsAt"
                  type="time"
                />
              </label>
              <label className="grid gap-space-1 text-caption">
                {t('End time')}
                <input
                  className="min-h-12 rounded-md border border-rule px-space-3"
                  name="endsAt"
                  type="time"
                />
              </label>
              <fieldset className="grid gap-space-2 medium:col-span-2">
                <legend className="text-caption font-semibold">
                  {t('Working days')}
                </legend>
                <div className="flex flex-wrap gap-space-3">
                  {[
                    ['1', 'Monday'],
                    ['2', 'Tuesday'],
                    ['3', 'Wednesday'],
                    ['4', 'Thursday'],
                    ['5', 'Friday'],
                    ['6', 'Saturday'],
                    ['7', 'Sunday'],
                  ].map(([value, label]) => (
                    <label
                      className="flex min-h-11 items-center gap-space-2 text-caption"
                      key={value}
                    >
                      <input name="weekday" type="checkbox" value={value} />
                      {t(label!)}
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className="grid gap-space-1 text-caption">
                {t('Fixed weekly off')}
                <select
                  className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
                  defaultValue="7"
                  name="fixedWeeklyOff"
                >
                  {[
                    ['1', 'Monday'],
                    ['2', 'Tuesday'],
                    ['3', 'Wednesday'],
                    ['4', 'Thursday'],
                    ['5', 'Friday'],
                    ['6', 'Saturday'],
                    ['7', 'Sunday'],
                  ].map(([value, label]) => (
                    <option key={value} value={value}>
                      {t(label!)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex min-h-12 items-center gap-space-2 text-body">
                <input name="flexibleOff" type="checkbox" />
                {t('Flexible weekly off')}
              </label>
              <label className="grid gap-space-1 text-caption">
                {t('Effective from')}
                <input
                  className="min-h-12 rounded-md border border-rule px-space-3"
                  name="effectiveFrom"
                  required
                  type="date"
                />
              </label>
              <label className="grid gap-space-1 text-caption">
                {t('Effective through (Optional)')}
                <input
                  className="min-h-12 rounded-md border border-rule px-space-3"
                  name="effectiveThrough"
                  type="date"
                />
              </label>
              <label className="grid gap-space-1 text-caption medium:col-span-2">
                {t('Agency contract ID (Optional)')}
                <input
                  className="min-h-12 rounded-md border border-rule px-space-3 font-mono text-caption"
                  name="vendorContractId"
                  pattern="[0-9a-fA-F-]{36}"
                  placeholder={t('Choose from the agency register when needed')}
                />
              </label>
            </StaffActionForm>
          </details>
        ) : null}

        <div className="grid gap-space-3">
          <div className="flex flex-wrap items-center justify-between gap-space-3">
            <h3 className="text-body-strong">
              {t('Week starting {date}', { date: preview.week_start })}
            </h3>
            {workspace.teams.map((team) => (
              <StaffActionForm
                action={publishStaffRotaAction}
                className="grid gap-space-2"
                input={(form) => ({
                  teamId: team.id,
                  weekStart: preview.week_start,
                  shortageReason: form.get('shortageReason') || null,
                })}
                key={team.id}
                submitLabel={t('Publish {team}', { team: team.name })}
                submitVariant="secondary"
              >
                <label
                  className="grid gap-space-1 text-caption"
                  htmlFor={`shortage-${team.id}`}
                >
                  {t('Shortage reason for {team}', { team: team.name })}
                  <input
                    aria-label={t('Shortage reason for {team}', {
                      team: team.name,
                    })}
                    className="min-h-12 rounded-md border border-rule px-space-3"
                    id={`shortage-${team.id}`}
                    maxLength={500}
                    name="shortageReason"
                  />
                </label>
              </StaffActionForm>
            ))}
          </div>
          {preview.shifts.length ? (
            <ul className="grid gap-space-2">
              {preview.shifts.map((shift) => (
                <li
                  className="grid gap-space-1 rounded-md border border-rule p-space-3"
                  key={shift.id}
                >
                  <p className="text-body-strong">
                    {shift.staff_name} · {shift.team_name}
                  </p>
                  <p className="text-caption text-ink-muted">
                    {shift.area ?? t('General')} · {shift.original_date} ·{' '}
                    {shift.starts_at} → {shift.ends_at}
                  </p>
                  <p className="text-caption text-ink-muted">
                    {t(shift.source)} · {t(shift.state)}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-body text-ink-muted">
              {t('No shifts are planned for this week yet.')}
            </p>
          )}
          {workspace.teams.map((team) => (
            <StaffActionForm
              action={confirmNoStaffShiftsAction}
              className="grid gap-space-3 rounded-md border border-rule p-space-3"
              confirmMessage={t(
                'Confirm No Shifts for only the selected dates in {team}?',
                { team: team.name },
              )}
              input={(form) => ({
                teamId: team.id,
                weekStart: preview.week_start,
                dates: form.getAll('noShiftDate'),
              })}
              key={`no-shifts-${team.id}`}
              submitLabel={t('Confirm No Shifts')}
              submitVariant="secondary"
            >
              {Array.from({ length: 7 }, (_, index) => {
                const date = new Date(`${preview.week_start}T00:00:00Z`);
                date.setUTCDate(date.getUTCDate() + index);
                const value = date.toISOString().slice(0, 10);
                return (
                  <label
                    className="flex min-h-11 items-center gap-space-2 text-caption"
                    key={value}
                  >
                    <input name="noShiftDate" type="checkbox" value={value} />
                    {value}
                  </label>
                );
              })}
            </StaffActionForm>
          ))}
        </div>
      </div>
    </Card>
  );
}
