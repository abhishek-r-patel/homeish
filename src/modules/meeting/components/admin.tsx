// Compose meeting list, detail and settings screens and their injected actions.
'use client';
import { Banner, EmptyState } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { Card, ListItem } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import { formatLocalizedNumber } from '@/core/i18n/format';
import {
  MEETING_STATUSES,
  isUnitMeeting,
  meetingSettingsInputSchema,
  type MeetingAdminDetail,
  type MeetingAdminList,
  type MeetingSettings,
  type MeetingStatus,
} from '@/modules/meeting/schemas/validation';
import Link from 'next/link';
import { useId } from 'react';
import { z } from 'zod';
import { ActionItems } from './admin-actions';
import { AttendanceBoard } from './admin-attendance';
import { MeetingLifecycle } from './admin-lifecycle';
import { Minutes } from './admin-minutes';
import { Resolutions } from './admin-resolutions';
import {
  MEETING_LINK_CLASS,
  MEETING_PRIMARY_LINK_CLASS,
  MEETING_STATUS_LABELS,
  MEETING_TYPE_NAMES,
  MeetingStatusChip,
  NoticeWarning,
  formatMeetingDateTime,
} from './shared';

export type MeetingAdminWorkspace = MeetingAdminList & { canManage: boolean };

export type MeetingAdminDetailModel = MeetingAdminDetail & {
  settings: MeetingSettings;
  canManage: boolean;
  canWriteMinutes: boolean;
  pollEnabled: boolean;
  documentEnabled: boolean;
};

export type MeetingDocumentFolders = {
  folders: { id: string; name: string }[];
  defaultFolderId: string | null;
};

export type MeetingAdminActions = {
  schedule: ModuleFormAction;
  cancel: ModuleFormAction;
  deleteDraft: ModuleFormAction;
  markHeld: ModuleFormAction;
  setCheckin: ModuleFormAction;
  setAttendance: ModuleFormAction;
  removeAttendance: ModuleFormAction;
  saveResolution: ModuleFormAction;
  deleteResolution: ModuleFormAction;
  setOutcome: ModuleFormAction;
  linkPoll: ModuleFormAction;
  createPoll: ModuleFormAction;
  saveMinutes: ModuleFormAction;
  publishMinutes: ModuleFormAction;
  retryCopy: ModuleFormAction;
  saveAction: ModuleFormAction;
  setActionStatus: ModuleFormAction;
  searchOwners: ModuleFormAction;
};
export function MeetingAdminListView({
  workspace,
  status,
}: {
  workspace: MeetingAdminWorkspace;
  status: MeetingStatus | null;
}) {
  const { locale, translate: t } = useUiTranslator();
  return (
    <section className="grid min-w-0 gap-space-4">
      <div className="flex flex-wrap items-start justify-between gap-space-3">
        <div className="grid gap-space-1">
          <h1 className="text-title font-semibold">{t('Meetings')}</h1>
          <p className="text-body text-ink-muted">
            {t(
              'Plan AGMs, SGMs and committee meetings, record attendance and publish minutes.',
            )}
            {workspace.canManage
              ? ''
              : ` ${t('Committee members can review and draft minutes only.')}`}
          </p>
        </div>
        {workspace.canManage ? (
          <Link
            className={MEETING_PRIMARY_LINK_CLASS}
            href="/admin/meetings/new"
          >
            {t('New Meeting')}
          </Link>
        ) : null}
      </div>
      <nav
        aria-label={t('Meeting pages')}
        className="flex flex-wrap gap-space-4"
      >
        <Link className={MEETING_LINK_CLASS} href="/admin/meetings/actions">
          {t('My Action Items')}
        </Link>
        <Link className={MEETING_LINK_CLASS} href="/admin/meetings/summary">
          {t('Meeting Summary')}
        </Link>
        <Link className={MEETING_LINK_CLASS} href="/admin/meetings/settings">
          {t('Meeting Settings')}
        </Link>
      </nav>
      <nav
        aria-label={t('Filter meetings')}
        className="flex flex-wrap gap-space-3"
      >
        <Link
          className={MEETING_LINK_CLASS}
          href="/admin/meetings"
          aria-current={status === null ? 'page' : undefined}
        >
          {t('All')}
        </Link>
        {MEETING_STATUSES.map((value) => (
          <Link
            key={value}
            className={MEETING_LINK_CLASS}
            href={`/admin/meetings?status=${value}`}
            aria-current={status === value ? 'page' : undefined}
          >
            {t(MEETING_STATUS_LABELS[value])}
          </Link>
        ))}
      </nav>
      {workspace.items.length === 0 ? (
        <EmptyState
          title={t(
            status ? 'No Meetings Match This Filter' : 'No Meetings Yet',
          )}
          description={t(
            workspace.canManage
              ? 'Create a meeting draft, then schedule it to notify invitees.'
              : 'Your society has not planned a meeting yet.',
          )}
          action={
            workspace.canManage ? (
              <Link className={MEETING_LINK_CLASS} href="/admin/meetings/new">
                {t('Create a Meeting')}
              </Link>
            ) : undefined
          }
        />
      ) : (
        <ul className="grid gap-space-2">
          {workspace.items.map((meeting) => (
            <li key={meeting.id}>
              <ListItem
                href={`/admin/meetings/${meeting.id}`}
                title={
                  <span className="break-words">
                    {meeting.title || t('Untitled Draft')}
                  </span>
                }
                secondary={`${t(meeting.meetingType.toUpperCase())} · ${formatMeetingDateTime(meeting.startsAt, locale)} IST`}
                status={`meeting.${meeting.status}`}
                trailing={
                  meeting.status === 'draft'
                    ? undefined
                    : `${formatLocalizedNumber(meeting.presentCount, locale ?? 'en')}/${formatLocalizedNumber(meeting.invitedCount, locale ?? 'en')}`
                }
              />
            </li>
          ))}
        </ul>
      )}
      {workspace.total > workspace.items.length ? (
        <p className="text-caption text-ink-muted">
          {t('Showing the newest {count} of {total} meetings.', {
            count: formatLocalizedNumber(
              workspace.items.length,
              locale ?? 'en',
            ),
            total: formatLocalizedNumber(workspace.total, locale ?? 'en'),
          })}
        </p>
      ) : null}
    </section>
  );
}

export function MeetingAdminDetailView({
  detail,
  actions,
  folders,
}: {
  detail: MeetingAdminDetailModel;
  actions: MeetingAdminActions;
  folders: MeetingDocumentFolders;
}) {
  const { locale, translate: t } = useUiTranslator();
  const { meeting } = detail;
  return (
    <section className="grid min-w-0 gap-space-4">
      <Link className={MEETING_LINK_CLASS} href="/admin/meetings">
        {t('Back to Meetings')}
      </Link>
      <div className="grid gap-space-2">
        <div className="flex flex-wrap items-center gap-space-2">
          <h1 className="text-title font-semibold break-words">
            {meeting.title || t('Untitled Draft')}
          </h1>
          <MeetingStatusChip status={meeting.status} />
        </div>
        <p className="text-body text-ink-muted">
          {t(MEETING_TYPE_NAMES[meeting.meetingType])}
        </p>
      </div>
      {!detail.canManage ? (
        <Card title={t('Committee View')}>
          <p className="text-body text-ink-muted">
            {t(
              meeting.status === 'held'
                ? 'You can review this meeting and edit the minutes draft. Only administrators can change anything else.'
                : 'You can review this meeting. Only administrators can change anything else.',
            )}
          </p>
        </Card>
      ) : null}
      {meeting.status === 'cancelled' ? (
        <Banner title={t('This Meeting Was Cancelled')} tone="warning">
          {meeting.cancellationReason ?? t('No reason was recorded.')}
        </Banner>
      ) : null}
      {meeting.status === 'scheduled' ? (
        <NoticeWarning
          requiredDays={meeting.noticeRequiredDays}
          givenDays={meeting.noticeGivenDays}
        />
      ) : null}
      <Card title={t('When and Where')}>
        <dl className="grid gap-space-2 text-body">
          <div>
            <dt className="text-caption text-ink-muted">{t('Starts (IST)')}</dt>
            <dd>{formatMeetingDateTime(meeting.startsAt, locale)}</dd>
          </div>
          <div>
            <dt className="text-caption text-ink-muted">{t('Ends (IST)')}</dt>
            <dd>{formatMeetingDateTime(meeting.endsAt, locale)}</dd>
          </div>
          <div>
            <dt className="text-caption text-ink-muted">{t('Venue')}</dt>
            <dd className="break-words">{meeting.venue ?? t('Not set')}</dd>
          </div>
          <div>
            <dt className="text-caption text-ink-muted">{t('Online Link')}</dt>
            <dd className="break-all">{meeting.onlineUrl ?? t('Not set')}</dd>
          </div>
          <div>
            <dt className="text-caption text-ink-muted">{t('Invitees')}</dt>
            <dd>
              {t(
                detail.invitees.scope === 'default'
                  ? isUnitMeeting(meeting.meetingType)
                    ? 'Every active unit'
                    : 'Every committee member'
                  : 'A chosen list',
              )}
              {meeting.status === 'draft'
                ? ''
                : ` · ${t('{count} invited', { count: formatLocalizedNumber(detail.invited.length, locale ?? 'en') })}`}
            </dd>
          </div>
        </dl>
        {meeting.description ? (
          <p className="mt-space-3 break-words whitespace-pre-line text-body">
            {meeting.description}
          </p>
        ) : null}
      </Card>
      <Card title={t('Agenda')}>
        {detail.agenda.length === 0 ? (
          <p className="text-body text-ink-muted">
            {t('No agenda items yet.')}
          </p>
        ) : (
          <ol className="grid list-decimal gap-space-2 pl-space-5 text-body">
            {detail.agenda.map((item) => (
              <li key={item.id} className="break-words">
                <span className="text-body-strong">{item.title}</span>
                {item.description ? (
                  <span className="block whitespace-pre-line text-ink-muted">
                    {item.description}
                  </span>
                ) : null}
              </li>
            ))}
          </ol>
        )}
      </Card>
      <MeetingLifecycle detail={detail} actions={actions} />
      <AttendanceBoard detail={detail} actions={actions} />
      {meeting.status !== 'draft' ? (
        <Resolutions detail={detail} actions={actions} />
      ) : null}
      <Minutes detail={detail} actions={actions} folders={folders} />
      {meeting.status !== 'draft' ? (
        <ActionItems detail={detail} actions={actions} />
      ) : null}
    </section>
  );
}

const settingsFormSchema = z.object({
  notice_days_agm: z.coerce.number(),
  notice_days_sgm: z.coerce.number(),
  notice_days_committee: z.coerce.number(),
  quorum_percent_units: z.coerce.number(),
  quorum_percent_committee: z.coerce.number(),
  action_owner_scope: z.string(),
});

export function MeetingSettingsView({
  settings,
  canManage,
  action,
}: {
  settings: MeetingSettings;
  canManage: boolean;
  action: ModuleFormAction | null;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const numberField = (
    name: Exclude<keyof MeetingSettings, 'action_owner_scope'>,
    label: string,
    helpText: string,
    max: number,
  ) => (
    <TextInput
      id={`${id}-${name}`}
      name={name}
      label={t(label)}
      helpText={t(helpText)}
      type="number"
      inputMode="numeric"
      min={name.startsWith('quorum') ? 1 : 0}
      max={max}
      defaultValue={settings[name]}
      disabled={!canManage}
      required
    />
  );
  const fields = (
    <>
      {numberField(
        'notice_days_agm',
        'AGM notice (days)',
        'Whole days of notice expected before an AGM.',
        90,
      )}
      {numberField(
        'notice_days_sgm',
        'SGM notice (days)',
        'Whole days of notice expected before an SGM.',
        90,
      )}
      {numberField(
        'notice_days_committee',
        'Committee meeting notice (days)',
        'Whole days of notice expected before a committee meeting.',
        90,
      )}
      {numberField(
        'quorum_percent_units',
        'AGM and SGM quorum (% of invited units)',
        'Shown as a guide; it never blocks a meeting.',
        100,
      )}
      {numberField(
        'quorum_percent_committee',
        'Committee quorum (% of invited members)',
        'Shown as a guide; it never blocks a meeting.',
        100,
      )}
      <SelectInput
        id={`${id}-owner-scope`}
        name="action_owner_scope"
        label={t('Who Can Own Action Items')}
        defaultValue={settings.action_owner_scope}
        disabled={!canManage}
        options={[
          {
            value: 'any_member',
            label: t('Any Resident, Committee Member or Admin'),
          },
          {
            value: 'management',
            label: t('Committee Members and Admins Only'),
          },
        ]}
      />
    </>
  );
  return (
    <section className="grid min-w-0 gap-space-4">
      <Link className={MEETING_LINK_CLASS} href="/admin/meetings">
        {t('Back to Meetings')}
      </Link>
      <div className="grid gap-space-1">
        <h1 className="text-title font-semibold">{t('Meeting Settings')}</h1>
        <p className="text-body text-ink-muted">
          {t(
            'Notice and quorum rules are warnings only. They are fixed on each meeting when it is scheduled.',
          )}
        </p>
      </div>
      <Card title={t('Rules')}>
        {canManage && action ? (
          <ModuleActionForm
            action={action}
            submitLabel={t('Save Settings')}
            successFeedback="toast"
            input={(form) => {
              const values = settingsFormSchema.parse(
                Object.fromEntries(form.entries()),
              );
              return meetingSettingsInputSchema.parse(values);
            }}
          >
            {fields}
          </ModuleActionForm>
        ) : (
          <div className="grid gap-space-3">
            {fields}
            <p className="text-caption text-ink-muted">
              {t('Only administrators can change these settings.')}
            </p>
          </div>
        )}
      </Card>
    </section>
  );
}
