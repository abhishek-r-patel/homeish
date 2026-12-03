// Render meeting quorum and administrator attendance controls.
'use client';
import { useUiTranslator } from '@/components/ui/language';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import { formatLocalizedNumber } from '@/core/i18n/format';
import {
  meetingAttendanceRemoveInputSchema,
  meetingAttendanceSetInputSchema,
} from '@/modules/meeting/schemas/input-validation';
import {
  MEETING_ADMIN_MODES,
  MEETING_PROXY_NAME_MAX,
  isUnitMeeting,
  type MeetingAdminDetail,
} from '@/modules/meeting/schemas/validation';
import { useId, useState } from 'react';
import type { MeetingAdminActions, MeetingAdminDetailModel } from './admin';
import {
  MEETING_MODE_LABELS,
  QuorumIndicator,
  formatMeetingDateTime,
} from './shared';

const ATTENDANCE_PAGE_SIZE = 100;

function formText(form: FormData, key: string) {
  return String(form.get(key) ?? '');
}
function AttendanceRow({
  meetingId,
  attendeeId,
  label,
  record,
  canManage,
  actions,
}: {
  meetingId: string;
  attendeeId: string;
  label: string;
  record: MeetingAdminDetail['attendance'][number] | undefined;
  canManage: boolean;
  actions: MeetingAdminActions;
}) {
  const { locale, translate: t } = useUiTranslator();
  const id = useId();
  const [mode, setMode] = useState<string>(
    record && record.mode !== 'self' ? record.mode : 'in_person',
  );
  const summary = record
    ? `${t('Present')} · ${t(MEETING_MODE_LABELS[record.mode])}${record.proxyName ? ` (${record.proxyName})` : ''}`
    : t('Not marked');
  return (
    <li className="grid min-w-0 gap-space-2 rounded-md border border-rule p-space-3">
      <div className="flex flex-wrap items-baseline justify-between gap-space-2">
        <p className="text-body-strong break-words">{label}</p>
        <p
          className={`text-caption ${record ? 'text-success' : 'text-ink-muted'}`}
        >
          {summary}
        </p>
      </div>
      {canManage ? (
        <div className="grid min-w-0 gap-space-2 medium:grid-cols-2">
          <ModuleActionForm
            action={actions.setAttendance}
            submitLabel={t('Save attendance for {label}', { label })}
            input={(form) =>
              meetingAttendanceSetInputSchema.parse({
                meetingId,
                attendeeId,
                mode,
                proxyName:
                  mode === 'proxy' ? formText(form, 'proxyName') || null : null,
              })
            }
          >
            <SelectInput
              id={`${id}-mode`}
              label={t('Attendance for {label}', { label })}
              value={mode}
              options={MEETING_ADMIN_MODES.map((value) => ({
                value,
                label: t(MEETING_MODE_LABELS[value]),
              }))}
              onChange={(event) => setMode(event.currentTarget.value)}
            />
            {mode === 'proxy' ? (
              <TextInput
                id={`${id}-proxy`}
                name="proxyName"
                label={t('Proxy name for {label}', { label })}
                maxLength={MEETING_PROXY_NAME_MAX}
                defaultValue={record?.proxyName ?? ''}
                required
              />
            ) : null}
          </ModuleActionForm>
          {record ? (
            <ModuleActionForm
              action={actions.removeAttendance}
              submitLabel={t('Remove mark for {label}', { label })}
              confirmMessage={t('Remove the attendance mark for {label}?', {
                label,
              })}
              input={() =>
                meetingAttendanceRemoveInputSchema.parse({
                  meetingId,
                  attendeeId,
                })
              }
            >
              <p className="text-caption text-ink-muted">
                {t(
                  record.recordedByName
                    ? 'Recorded {date} IST by {name}.'
                    : 'Recorded {date} IST.',
                  {
                    date: formatMeetingDateTime(record.recordedAt, locale),
                    name: record.recordedByName ?? '',
                  },
                )}
              </p>
            </ModuleActionForm>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

export function AttendanceBoard({
  detail,
  actions,
}: {
  detail: MeetingAdminDetailModel;
  actions: MeetingAdminActions;
}) {
  const { locale, translate: t } = useUiTranslator();
  const id = useId();
  const [filter, setFilter] = useState('');
  const { meeting } = detail;
  if (meeting.status === 'draft') return null;
  const byAttendee = new Map(
    detail.attendance.map((record) => [record.attendeeId, record]),
  );
  const canMark =
    detail.canManage &&
    (meeting.status === 'scheduled' || meeting.status === 'held');
  const query = filter.trim().toLowerCase();
  const matches = detail.invited.filter((invitee) =>
    invitee.label.toLowerCase().includes(query),
  );
  const shown = matches.slice(0, ATTENDANCE_PAGE_SIZE);
  return (
    <Card
      title={t('Attendance')}
      description={t(
        isUnitMeeting(meeting.meetingType)
          ? 'One mark per invited unit. A proxy counts as present.'
          : 'One mark per invited committee member.',
      )}
    >
      <div className="grid min-w-0 gap-space-4">
        <QuorumIndicator
          invited={detail.quorum.invited}
          present={detail.quorum.present}
          percent={detail.quorum.percent}
          meetingType={meeting.meetingType}
        />
        {detail.invited.length === 0 ? (
          <p className="text-body text-ink-muted">
            {t('Nobody is invited yet.')}
          </p>
        ) : (
          <>
            {detail.invited.length > 10 ? (
              <TextInput
                id={`${id}-filter`}
                label={t('Find an invitee')}
                type="search"
                value={filter}
                onChange={(event) => setFilter(event.currentTarget.value)}
              />
            ) : null}
            <p role="status" className="text-caption text-ink-muted">
              {t('Showing {count} of {total} invitees.', {
                count: formatLocalizedNumber(shown.length, locale ?? 'en'),
                total: formatLocalizedNumber(matches.length, locale ?? 'en'),
              })}
            </p>
            <ul className="grid gap-space-3">
              {shown.map((invitee) => (
                <AttendanceRow
                  key={invitee.attendeeId}
                  meetingId={meeting.id}
                  attendeeId={invitee.attendeeId}
                  label={invitee.label}
                  record={byAttendee.get(invitee.attendeeId)}
                  canManage={canMark}
                  actions={actions}
                />
              ))}
            </ul>
          </>
        )}
      </div>
    </Card>
  );
}
