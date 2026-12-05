// Render draft, publish and Documents-copy controls for meeting minutes.
'use client';
import { Banner } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import {
  meetingDocumentCopyInputSchema,
  meetingMinutesPublishInputSchema,
  meetingMinutesSaveInputSchema,
} from '@/modules/meeting/schemas/input-validation';
import { MEETING_MINUTES_MAX } from '@/modules/meeting/schemas/validation';
import Link from 'next/link';
import { useId } from 'react';
import type {
  MeetingAdminActions,
  MeetingAdminDetailModel,
  MeetingDocumentFolders,
} from './admin';
import { MEETING_LINK_CLASS, formatMeetingDateTime } from './shared';

function formText(form: FormData, key: string) {
  return String(form.get(key) ?? '');
}
function FolderSelect({
  id,
  folders,
}: {
  id: string;
  folders: MeetingDocumentFolders;
}) {
  const { translate: t } = useUiTranslator();
  if (folders.folders.length === 0) {
    return (
      <p className="text-caption text-ink-muted">
        {t(
          'No suitable Documents folder was found, so the minutes will not be copied to Documents.',
        )}
      </p>
    );
  }
  return (
    <SelectInput
      id={id}
      name="folderId"
      label={t('Save a PDF copy in Documents folder')}
      defaultValue={folders.defaultFolderId ?? folders.folders[0]?.id}
      options={folders.folders.map((folder) => ({
        value: folder.id,
        label: folder.name,
      }))}
    />
  );
}

export function Minutes({
  detail,
  actions,
  folders,
}: {
  detail: MeetingAdminDetailModel;
  actions: MeetingAdminActions;
  folders: MeetingDocumentFolders;
}) {
  const { locale, translate: t } = useUiTranslator();
  const id = useId();
  const { meeting, minutes } = detail;
  if (meeting.status !== 'held') return null;
  if (minutes?.status === 'published') {
    const copyFailed = detail.documentEnabled && minutes.documentId === null;
    return (
      <Card
        title={t('Minutes')}
        description={t('Published {date} IST', {
          date: formatMeetingDateTime(minutes.publishedAt, locale),
        })}
      >
        <div className="grid min-w-0 gap-space-4">
          {copyFailed && detail.canManage ? (
            <Banner
              title={t(
                'Minutes published; copying to Documents failed — Retry',
              )}
              tone="warning"
            >
              <ModuleActionForm
                action={actions.retryCopy}
                submitLabel={t('Retry copy to Documents')}
                input={(form) =>
                  meetingDocumentCopyInputSchema.parse({
                    meetingId: meeting.id,
                    folderId: formText(form, 'folderId') || null,
                  })
                }
              >
                <FolderSelect id={`${id}-retry-folder`} folders={folders} />
              </ModuleActionForm>
            </Banner>
          ) : null}
          {minutes.documentId ? (
            <p className="text-body">
              {t('A PDF copy is saved in')}{' '}
              <Link className={MEETING_LINK_CLASS} href="/admin/documents">
                {t('Documents')}
              </Link>
              .
            </p>
          ) : null}
          {detail.documentEnabled ? (
            <p className="text-caption text-ink-muted">
              {t(
                'The PDF copy is in English. Your written minutes are not translated.',
              )}
            </p>
          ) : null}
          <p className="break-words whitespace-pre-line text-body">
            {minutes.body}
          </p>
        </div>
      </Card>
    );
  }
  return (
    <Card
      title={t('Minutes')}
      description={
        minutes
          ? t(
              minutes.updatedByName
                ? 'Draft last saved {date} IST by {name}'
                : 'Draft last saved {date} IST',
              {
                date: formatMeetingDateTime(minutes.updatedAt, locale),
                name: minutes.updatedByName ?? '',
              },
            )
          : t('No minutes yet.')
      }
    >
      <div className="grid min-w-0 gap-space-4">
        {detail.canWriteMinutes ? (
          <ModuleActionForm
            action={actions.saveMinutes}
            submitLabel={t('Save minutes draft')}
            input={(form) =>
              meetingMinutesSaveInputSchema.parse({
                meetingId: meeting.id,
                expectedVersion: minutes?.version ?? null,
                body: formText(form, 'body'),
              })
            }
          >
            <TextAreaInput
              id={`${id}-body`}
              name="body"
              label={t('Minutes')}
              maxLength={MEETING_MINUTES_MAX}
              defaultValue={minutes?.body ?? ''}
              rows={12}
              required
              helpText={t(
                'Administrators and committee members can edit the draft. Published minutes cannot be changed.',
              )}
            />
          </ModuleActionForm>
        ) : minutes ? (
          <p className="break-words whitespace-pre-line text-body">
            {minutes.body}
          </p>
        ) : null}
        {detail.canManage && minutes ? (
          <ModuleActionForm
            action={actions.publishMinutes}
            submitLabel={t('Publish minutes')}
            confirmMessage={t(
              'Publish these minutes? They cannot be changed afterwards and invitees will be notified.',
            )}
            confirmVariant="primary"
            input={(form) =>
              meetingMinutesPublishInputSchema.parse({
                meetingId: meeting.id,
                expectedVersion: minutes.version,
                folderId: formText(form, 'folderId') || null,
              })
            }
          >
            <p className="text-caption text-ink-muted">
              {t(
                'Save your latest changes first. Publishing shares the saved draft.',
              )}
            </p>
            {detail.documentEnabled ? (
              <>
                <FolderSelect id={`${id}-folder`} folders={folders} />
                <p className="text-caption text-ink-muted">
                  {t(
                    'The PDF copy is in English. Your written minutes are not translated.',
                  )}
                </p>
              </>
            ) : null}
          </ModuleActionForm>
        ) : null}
      </div>
    </Card>
  );
}
