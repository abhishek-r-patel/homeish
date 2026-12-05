// Create and edit one meeting through details, agenda and invitee controls.
'use client';
import { RadioGroup } from '@/components/ui/choice-controls';
import { EmptyState } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import {
  meetingCreateInputSchema,
  meetingInputSchema,
  meetingUpdateInputSchema,
} from '@/modules/meeting/schemas/input-validation';
import { meetingWriteResultSchema } from '@/modules/meeting/schemas/result-validation';
import type { MeetingAgendaTemplate } from '@/modules/meeting/schemas/template-validation';
import {
  MEETING_DESCRIPTION_MAX,
  MEETING_ONLINE_URL_MAX,
  MEETING_TITLE_MAX,
  MEETING_TYPES,
  MEETING_VENUE_MAX,
  isUnitMeeting,
  type MeetingAdminDetail,
  type MeetingInviteeOptions,
  type MeetingSettings,
  type MeetingType,
} from '@/modules/meeting/schemas/validation';
import { noticeCheck } from '@/modules/meeting/server/quorum';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import {
  AgendaEditor,
  TemplatePicker,
  type AgendaDraft,
} from './editor-agenda';
import { MeetingDateTimePicker, requiredNoticeDays } from './editor-date-time';
import { MemberInviteePicker, UnitInviteePicker } from './editor-invitees';
import { AgendaTemplateManager } from './editor-templates';
import {
  MEETING_LINK_CLASS,
  MEETING_TYPE_NAMES,
  NoticeWarning,
} from './shared';
export function MeetingEditor({
  detail,
  options,
  settings,
  templates,
  templateSaveAction,
  templateArchiveAction,
  action,
  now,
}: {
  detail: MeetingAdminDetail | null;
  options: MeetingInviteeOptions;
  settings: MeetingSettings;
  templates: MeetingAgendaTemplate[];
  templateSaveAction: ModuleFormAction;
  templateArchiveAction: ModuleFormAction;
  action: ModuleFormAction;
  now: string;
}) {
  const { translate: t } = useUiTranslator();
  const router = useRouter();
  const id = useId();
  const meeting = detail?.meeting ?? null;
  const editable =
    !meeting || meeting.status === 'draft' || meeting.status === 'scheduled';
  const [meetingType, setMeetingType] = useState<MeetingType>(
    meeting?.meetingType ?? 'agm',
  );
  const [title, setTitle] = useState(meeting?.title ?? '');
  const [description, setDescription] = useState(meeting?.description ?? '');
  const [startsAt, setStartsAt] = useState<string | null>(
    meeting?.startsAt ?? null,
  );
  const [endsAt, setEndsAt] = useState<string | null>(meeting?.endsAt ?? null);
  const [venue, setVenue] = useState(meeting?.venue ?? '');
  const [onlineUrl, setOnlineUrl] = useState(meeting?.onlineUrl ?? '');
  const [agenda, setAgenda] = useState<AgendaDraft[]>(
    (detail?.agenda ?? []).map((item) => ({
      key: item.id,
      title: item.title,
      description: item.description ?? '',
      durationMinutes:
        item.durationMinutes === undefined || item.durationMinutes === null
          ? ''
          : String(item.durationMinutes),
    })),
  );
  const [scope, setScope] = useState<'default' | 'custom'>(
    detail?.invitees.scope ?? 'default',
  );
  const [unitIds, setUnitIds] = useState(
    () => new Set(detail?.invitees.unitIds ?? []),
  );
  const [membershipIds, setMembershipIds] = useState(
    () => new Set(detail?.invitees.membershipIds ?? []),
  );
  const unitMeeting = isUnitMeeting(meetingType);
  const typeLocked = meeting !== null && meeting.status !== 'draft';
  const notice =
    startsAt && (!meeting || meeting.status !== 'held')
      ? noticeCheck(now, startsAt, requiredNoticeDays(settings, meetingType))
      : null;

  function buildMeeting() {
    return meetingInputSchema.parse({
      meetingType,
      title,
      description: description || null,
      startsAt,
      endsAt,
      venue: venue || null,
      onlineUrl: onlineUrl || null,
      agenda: agenda.map((item) => ({
        title: item.title,
        description: item.description || null,
        durationMinutes:
          item.durationMinutes === '' ? null : Number(item.durationMinutes),
      })),
      invitees:
        scope === 'default'
          ? { scope }
          : unitMeeting
            ? { scope, unitIds: [...unitIds] }
            : { scope, membershipIds: [...membershipIds] },
    });
  }

  if (!editable) {
    return (
      <EmptyState
        title={t('This Meeting Can No Longer Be Edited')}
        description={t(
          'Held and cancelled meetings keep their details as recorded.',
        )}
        action={
          meeting ? (
            <Link
              className={MEETING_LINK_CLASS}
              href={`/admin/meetings/${meeting.id}`}
            >
              {t('Back to the Meeting')}
            </Link>
          ) : undefined
        }
      />
    );
  }

  return (
    <section className="grid min-w-0 gap-space-4">
      <Link
        className={MEETING_LINK_CLASS}
        href={meeting ? `/admin/meetings/${meeting.id}` : '/admin/meetings'}
      >
        {t(meeting ? 'Back to the Meeting' : 'Back to Meetings')}
      </Link>
      <h1 className="text-title font-semibold">
        {t(meeting ? 'Edit Meeting' : 'New Meeting')}
      </h1>
      {meeting?.status === 'scheduled' ? (
        <p className="text-body text-ink-muted">
          {t(
            'This meeting is scheduled. Changing the time, venue or online link notifies invitees again.',
          )}
        </p>
      ) : (
        <p className="text-body text-ink-muted">
          {t(
            'Save a draft now and finish it later. Invitees are only notified when you schedule it.',
          )}
        </p>
      )}
      <ModuleActionForm
        action={action}
        submitLabel={t(meeting ? 'Save Changes' : 'Save Draft')}
        idempotent={!meeting}
        input={(_form, clientRequestId) =>
          meeting
            ? meetingUpdateInputSchema.parse({
                meetingId: meeting.id,
                expectedVersion: meeting.version,
                meeting: buildMeeting(),
              })
            : meetingCreateInputSchema.parse({
                clientRequestId,
                meeting: buildMeeting(),
              })
        }
        onSaved={(result) => {
          const parsed = meetingWriteResultSchema.safeParse(result);
          if (parsed.success)
            router.push(`/admin/meetings/${parsed.data.meetingId}`);
        }}
      >
        <Card title={t('Details')}>
          <div className="grid min-w-0 gap-space-4">
            <SelectInput
              id={`${id}-type`}
              label={t('Meeting Type')}
              value={meetingType}
              disabled={typeLocked}
              helpText={
                typeLocked
                  ? t('The type is fixed once the meeting is scheduled.')
                  : undefined
              }
              options={MEETING_TYPES.map((value) => ({
                value,
                label: t(MEETING_TYPE_NAMES[value]),
              }))}
              onChange={(event) => {
                const next = MEETING_TYPES.find(
                  (value) => value === event.currentTarget.value,
                );
                if (next) setMeetingType(next);
              }}
            />
            <TextInput
              id={`${id}-title`}
              label={t('Meeting Title')}
              value={title}
              maxLength={MEETING_TITLE_MAX}
              required
              onChange={(event) => setTitle(event.currentTarget.value)}
            />
            <TextAreaInput
              id={`${id}-description`}
              label={t('Description (Optional)')}
              value={description}
              maxLength={MEETING_DESCRIPTION_MAX}
              rows={4}
              onChange={(event) => setDescription(event.currentTarget.value)}
            />
          </div>
        </Card>
        <Card
          title={t('When and Where')}
          description={t('All times are India time (IST).')}
        >
          <div className="grid min-w-0 gap-space-4">
            <MeetingDateTimePicker
              id={`${id}-starts`}
              label={t('Starts')}
              value={startsAt}
              onChange={setStartsAt}
            />
            <MeetingDateTimePicker
              id={`${id}-ends`}
              label={t('Ends')}
              value={endsAt}
              onChange={setEndsAt}
            />
            {notice ? (
              <NoticeWarning
                requiredDays={notice.requiredDays}
                givenDays={notice.givenDays}
              />
            ) : null}
            <TextInput
              id={`${id}-venue`}
              label={t('Venue (Optional)')}
              value={venue}
              maxLength={MEETING_VENUE_MAX}
              onChange={(event) => setVenue(event.currentTarget.value)}
            />
            <TextInput
              id={`${id}-online`}
              label={t('Online Meeting Link (Optional)')}
              type="url"
              inputMode="url"
              value={onlineUrl}
              maxLength={MEETING_ONLINE_URL_MAX}
              helpText={t('Use a secure link that starts with https://.')}
              onChange={(event) => setOnlineUrl(event.currentTarget.value)}
            />
          </div>
        </Card>
        <Card title={t('Agenda')}>
          <div className="grid min-w-0 gap-space-4">
            <TemplatePicker
              agenda={agenda}
              meetingType={meetingType}
              templates={templates}
              onApply={setAgenda}
            />
            <AgendaEditor
              items={agenda}
              onChange={setAgenda}
              startsAt={startsAt}
            />
            <p className="text-caption text-ink-muted">
              {t(
                'Agenda times are planning estimates only. They do not change the meeting time or establish legal or statutory validity.',
              )}
            </p>
          </div>
        </Card>
        <Card
          title={t('Invitees')}
          description={t(
            unitMeeting
              ? 'By default every active unit is invited.'
              : 'By default every committee member is invited.',
          )}
        >
          <div className="grid min-w-0 gap-space-4">
            <RadioGroup
              id={`${id}-scope`}
              label={t('Who Is Invited')}
              name={`${id}-scope`}
              value={scope}
              onChange={(value) =>
                setScope(value === 'custom' ? 'custom' : 'default')
              }
              options={[
                {
                  value: 'default',
                  label: t(
                    unitMeeting
                      ? 'Every Active Unit'
                      : 'Every Committee Member',
                  ),
                },
                {
                  value: 'custom',
                  label: t(
                    unitMeeting ? 'Chosen Units' : 'Chosen Committee Members',
                  ),
                },
              ]}
            />
            {scope === 'custom' ? (
              unitMeeting ? (
                <UnitInviteePicker
                  units={options.units}
                  selected={unitIds}
                  onChange={setUnitIds}
                />
              ) : (
                <MemberInviteePicker
                  members={options.members}
                  selected={membershipIds}
                  onChange={setMembershipIds}
                />
              )
            ) : null}
          </div>
        </Card>
      </ModuleActionForm>
      <AgendaTemplateManager
        templates={templates}
        saveAction={templateSaveAction}
        archiveAction={templateArchiveAction}
      />
    </section>
  );
}
