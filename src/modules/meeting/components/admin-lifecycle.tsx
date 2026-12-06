// Render administrator lifecycle controls for draft and scheduled meetings.
'use client';
import { useUiTranslator } from '@/components/ui/language';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import {
  meetingCancelInputSchema,
  meetingCheckinSetInputSchema,
  meetingVersionInputSchema,
} from '@/modules/meeting/schemas/input-validation';
import {
  MEETING_REASON_MAX,
  isUnitMeeting,
} from '@/modules/meeting/schemas/validation';
import Link from 'next/link';
import type { MeetingAdminActions, MeetingAdminDetailModel } from './admin';
import { MEETING_LINK_CLASS } from './shared';

function formText(form: FormData, key: string) {
  return String(form.get(key) ?? '');
}
function VersionAction({
  action,
  meetingId,
  version,
  label,
  confirmMessage,
  confirmVariant = 'destructive',
  note,
}: {
  action: ModuleFormAction;
  meetingId: string;
  version: number;
  label: string;
  confirmMessage: string;
  confirmVariant?: 'primary' | 'destructive';
  note: string;
}) {
  return (
    <ModuleActionForm
      action={action}
      submitLabel={label}
      confirmMessage={confirmMessage}
      confirmVariant={confirmVariant}
      input={() =>
        meetingVersionInputSchema.parse({ meetingId, expectedVersion: version })
      }
    >
      <p className="text-caption text-ink-muted">{note}</p>
    </ModuleActionForm>
  );
}

function CancelAction({
  action,
  meetingId,
  version,
}: {
  action: ModuleFormAction;
  meetingId: string;
  version: number;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <ModuleActionForm
      action={action}
      submitLabel={t('Cancel Meeting')}
      confirmMessage={t('Cancel this meeting? Invitees will be notified.')}
      confirmReason={{
        field: 'reason',
        label: t('Reason for Cancelling'),
        maxLength: MEETING_REASON_MAX,
      }}
      input={(form) =>
        meetingCancelInputSchema.parse({
          meetingId,
          expectedVersion: version,
          reason: formText(form, 'reason'),
        })
      }
    >
      {null}
    </ModuleActionForm>
  );
}

export function MeetingLifecycle({
  detail,
  actions,
}: {
  detail: MeetingAdminDetailModel;
  actions: MeetingAdminActions;
}) {
  const { translate: t } = useUiTranslator();
  const { meeting } = detail;
  if (!detail.canManage) return null;
  if (meeting.status === 'draft') {
    return (
      <Card title={t('Draft Actions')}>
        <div className="grid gap-space-4">
          <Link
            className={MEETING_LINK_CLASS}
            href={`/admin/meetings/${meeting.id}/edit`}
          >
            {t('Edit Draft')}
          </Link>
          <VersionAction
            action={actions.schedule}
            meetingId={meeting.id}
            version={meeting.version}
            label={t('Schedule and Notify')}
            confirmMessage={t(
              'Schedule this meeting? Every invitee will be notified.',
            )}
            confirmVariant="primary"
            note={t(
              'Scheduling fixes the invitee list, notice period and quorum rule, and notifies invitees.',
            )}
          />
          <VersionAction
            action={actions.deleteDraft}
            meetingId={meeting.id}
            version={meeting.version}
            label={t('Delete Draft')}
            confirmMessage={t('Delete this draft? This cannot be undone.')}
            note={t('Only a draft can be deleted.')}
          />
        </div>
      </Card>
    );
  }
  if (meeting.status === 'scheduled') {
    return (
      <Card title={t('Meeting Actions')}>
        <div className="grid gap-space-4">
          <Link
            className={MEETING_LINK_CLASS}
            href={`/admin/meetings/${meeting.id}/edit`}
          >
            {t('Edit Meeting')}
          </Link>
          {isUnitMeeting(meeting.meetingType) ? (
            <ModuleActionForm
              action={actions.setCheckin}
              submitLabel={t(
                meeting.checkinOpen
                  ? 'Close Self Check-in'
                  : 'Open Self Check-in',
              )}
              input={() =>
                meetingCheckinSetInputSchema.parse({
                  meetingId: meeting.id,
                  open: !meeting.checkinOpen,
                })
              }
            >
              <p className="text-caption text-ink-muted">
                {t(
                  meeting.checkinOpen
                    ? 'Owners and tenants can check their homes in now.'
                    : 'Check-in can open from one hour before the start until the meeting ends.',
                )}
              </p>
            </ModuleActionForm>
          ) : null}
          <VersionAction
            action={actions.markHeld}
            meetingId={meeting.id}
            version={meeting.version}
            label={t('Mark as Held')}
            confirmMessage={t(
              'Mark this meeting as held? Invitees and details will be frozen and check-in will close.',
            )}
            confirmVariant="primary"
            note={t(
              'After this you can record outcomes and write the minutes.',
            )}
          />
          <CancelAction
            action={actions.cancel}
            meetingId={meeting.id}
            version={meeting.version}
          />
        </div>
      </Card>
    );
  }
  return null;
}
