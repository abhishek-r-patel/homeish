// Compose, plan or edit a notice with its audience, expiry, posting day and optional attachment.
'use client';

import { useUiTranslator } from '@/components/ui/language';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  createNoticeAction,
  saveNoticeDraftAction,
  updateNoticeAction,
} from '@/app/(admin)/admin/notices/actions';
import {
  DatePicker,
  TimePicker,
  type TimeParts,
} from '@/components/ui/date-time-inputs';
import type {
  Notice,
  NoticeAudience,
} from '@/modules/notices/schemas/validation';
import { localTimeToIso } from '@/lib/local-time';
import { validateNoticeSchedule } from '@/modules/notices/schemas/validation';
import { ValidationError } from '@/core/errors';
import { NoticeActionForm, type NoticeFormAction } from './action-form';
import { NoticeAttachmentUpload } from './attachment-upload';
import { NoticeReach, type NoticeReachAction } from './notice-reach';

type Block = { id: string; name: string };
type PostMode = 'now' | 'draft' | 'schedule';

const fieldClass =
  'min-h-12 w-full min-w-0 rounded-md border border-rule-strong bg-surface px-space-3 text-body focus-visible:outline-2 focus-visible:outline-focus';
const STORAGE_KEY = 'homeish:notice:create';
const IST_DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Returns the Asia/Kolkata calendar date (YYYY-MM-DD) of an instant. */
function noticeExpiryDate(value: string | null) {
  return value ? IST_DATE.format(new Date(value)) : '';
}

/** A notice chosen to expire on a date stays visible until that day ends in India. */
function noticeExpiryInstant(date: string) {
  return date ? `${date}T23:59:59+05:30` : null;
}

function stableRequestId() {
  try {
    const existing = sessionStorage.getItem(STORAGE_KEY);
    const id = existing ?? crypto.randomUUID();
    sessionStorage.setItem(STORAGE_KEY, id);
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

export function NoticeForm({
  action,
  blocks,
  notice,
  onSaved,
  reachAction,
}: {
  /** Overrides the server action; fixtures pass an in-memory action. */
  action?: NoticeFormAction;
  blocks: Block[];
  notice?: Notice;
  /** Replaces the default navigation to the saved notice. */
  onSaved?: (data: unknown) => void;
  reachAction?: NoticeReachAction;
}) {
  const { translate: t } = useUiTranslator();
  const router = useRouter();
  const [audience, setAudience] = useState<NoticeAudience>(
    notice?.audience ?? 'all',
  );
  const [expiresOn, setExpiresOn] = useState(
    noticeExpiryDate(notice?.expires_at ?? null),
  );
  const [selectedBlockIds, setSelectedBlockIds] = useState(
    notice?.blocks.map(({ id }) => id) ?? [],
  );
  const [previewTitle, setPreviewTitle] = useState(notice?.title ?? '');
  const [previewBody, setPreviewBody] = useState(notice?.body ?? '');
  const [previewTitleHi, setPreviewTitleHi] = useState(notice?.title_hi ?? '');
  const [previewBodyHi, setPreviewBodyHi] = useState(notice?.body_hi ?? '');
  const today = IST_DATE.format(new Date());
  const published = notice?.status === 'published';
  const [postMode, setPostMode] = useState<PostMode>(
    notice?.status === 'scheduled' ? 'schedule' : notice ? 'draft' : 'now',
  );
  const [scheduledOn, setScheduledOn] = useState(
    noticeExpiryDate(notice?.scheduled_for ?? null),
  );
  const [scheduledTime, setScheduledTime] = useState<TimeParts>(() => {
    if (!notice?.scheduled_for)
      return { hour: '12', minute: '00', period: 'AM' };
    const parts = new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Asia/Kolkata',
    }).formatToParts(new Date(notice.scheduled_for));
    const values = Object.fromEntries(
      parts.map(({ type, value }) => [type, value]),
    );
    return {
      hour: values.hour,
      minute: values.minute,
      period: values.dayPeriod === 'PM' ? 'PM' : 'AM',
    };
  });
  const [scheduleError, setScheduleError] = useState<string | undefined>();
  const planned = !published && postMode !== 'now';
  const submitLabel = published
    ? t('Save changes')
    : postMode === 'now'
      ? t('Publish notice')
      : postMode === 'schedule'
        ? t('Schedule notice')
        : t('Save draft');

  return (
    <NoticeActionForm
      noValidate={postMode === 'schedule'}
      action={
        action ??
        (published
          ? updateNoticeAction
          : planned
            ? saveNoticeDraftAction
            : createNoticeAction)
      }
      input={(formData) => {
        const content = {
          title: String(formData.get('title') ?? ''),
          body: String(formData.get('body') ?? ''),
          titleHi: String(formData.get('titleHi') ?? '').trim() || null,
          bodyHi: String(formData.get('bodyHi') ?? '').trim() || null,
          acknowledgementRequested:
            formData.get('acknowledgementRequested') === 'on',
          audience,
          blockIds:
            audience === 'blocks'
              ? formData.getAll('blockIds').map(String)
              : [],
          expiresAt: noticeExpiryInstant(expiresOn),
          attachmentPath: String(formData.get('attachmentPath') ?? '') || null,
        };
        if (published && notice) {
          return {
            ...content,
            noticeId: notice.id,
            expectedUpdatedAt: notice.updated_at,
          };
        }
        if (planned) {
          if (postMode === 'schedule' && !scheduledOn) {
            setScheduleError(t('Choose a posting date and time.'));
            throw new ValidationError({
              scheduledFor: 'Choose a posting date and time.',
            });
          }
          setScheduleError(undefined);
          const scheduledFor =
            postMode === 'schedule'
              ? localTimeToIso(
                  `${scheduledOn}T${String((Number(scheduledTime.hour) % 12) + (scheduledTime.period === 'PM' ? 12 : 0)).padStart(2, '0')}:${scheduledTime.minute}`,
                  'Asia/Kolkata',
                )
              : null;
          validateNoticeSchedule(scheduledFor, content.expiresAt);
          return {
            ...content,
            pinned: formData.get('pinned') === 'on',
            scheduledFor,
            postMode,
            noticeId: notice?.id ?? null,
            expectedUpdatedAt: notice?.updated_at ?? null,
            clientRequestId: notice ? null : stableRequestId(),
          };
        }
        return {
          ...content,
          pinned: formData.get('pinned') === 'on',
          clientRequestId: stableRequestId(),
        };
      }}
      onSuccess={(data) => {
        if (!notice) {
          try {
            sessionStorage.removeItem(STORAGE_KEY);
          } catch {
            // Storage can be unavailable in private browsing; nothing to clear.
          }
        }
        if (onSaved) {
          onSaved(data);
          return;
        }
        const id =
          typeof data === 'object' && data !== null && 'id' in data
            ? String(data.id)
            : notice?.id;
        const status =
          typeof data === 'object' && data !== null && 'status' in data
            ? String(data.status)
            : null;
        if (id) {
          router.push(
            !published && (status === 'published' || status === 'scheduled')
              ? `/admin/notices/${id}/done`
              : `/admin/notices/${id}`,
          );
        }
      }}
      refresh={false}
      submitLabel={submitLabel}
    >
      <label
        className="grid min-w-0 gap-space-1 text-body-strong"
        htmlFor="notice-title"
      >
        {t('Title')}
        <input
          className={fieldClass}
          id="notice-title"
          maxLength={120}
          name="title"
          onChange={(event) => setPreviewTitle(event.currentTarget.value)}
          required
          value={previewTitle}
        />
      </label>
      <label
        className="grid min-w-0 gap-space-1 text-body-strong"
        htmlFor="notice-body"
      >
        {t('Notice')}
        <textarea
          className="min-h-40 rounded-md border border-rule-strong bg-surface p-space-3 text-body focus-visible:outline-2 focus-visible:outline-focus"
          id="notice-body"
          maxLength={5000}
          name="body"
          onChange={(event) => setPreviewBody(event.currentTarget.value)}
          required
          value={previewBody}
        />
      </label>
      <fieldset className="grid min-w-0 gap-space-2 rounded-md border border-rule p-space-3">
        <legend className="px-space-1 text-body-strong">
          {t('Hindi copy (Optional)')}
        </legend>
        <p className="text-caption text-ink-muted">
          {t('Add both fields to let residents read the notice in Hindi.')}
        </p>
        <label
          className="grid min-w-0 gap-space-1 text-body-strong"
          htmlFor="notice-title-hi"
        >
          {t('Hindi title')}
          <input
            className={fieldClass}
            id="notice-title-hi"
            maxLength={120}
            name="titleHi"
            onChange={(event) => setPreviewTitleHi(event.currentTarget.value)}
            value={previewTitleHi}
          />
        </label>
        <label
          className="grid min-w-0 gap-space-1 text-body-strong"
          htmlFor="notice-body-hi"
        >
          {t('Hindi notice')}
          <textarea
            className="min-h-32 rounded-md border border-rule-strong bg-surface p-space-3 text-body focus-visible:outline-2 focus-visible:outline-focus"
            id="notice-body-hi"
            maxLength={5000}
            name="bodyHi"
            onChange={(event) => setPreviewBodyHi(event.currentTarget.value)}
            value={previewBodyHi}
          />
        </label>
      </fieldset>
      <div className="grid gap-space-3 rounded-md border border-rule bg-surface-sunken p-space-3">
        <p className="text-body-strong">{t('Notice preview')}</p>
        <div className="grid gap-space-2 rounded-md bg-surface p-space-3">
          <p className="text-caption text-ink-muted">{t('English')}</p>
          <p className="break-words text-title font-semibold">
            {previewTitle || t('Add a title to preview it here.')}
          </p>
          <p className="whitespace-pre-wrap break-words text-body">
            {previewBody || t('Add the notice text to preview it here.')}
          </p>
        </div>
        {previewTitleHi || previewBodyHi ? (
          <div className="grid gap-space-2 rounded-md bg-surface p-space-3">
            <p className="text-caption text-ink-muted">{t('Hindi')}</p>
            <p className="break-words text-title font-semibold">
              {previewTitleHi || t('Add a Hindi title.')}
            </p>
            <p className="whitespace-pre-wrap break-words text-body">
              {previewBodyHi || t('Add the Hindi notice text.')}
            </p>
          </div>
        ) : (
          <p className="text-caption text-ink-muted">
            {t('No Hindi copy supplied. Residents will see English.')}
          </p>
        )}
      </div>
      <fieldset className="grid min-w-0 gap-space-2 border-0 p-0">
        <legend className="text-body-strong">{t('Who Should See It?')}</legend>
        {(
          [
            ['all', 'All residents'],
            ['blocks', 'Residents of chosen blocks'],
            ['owners', 'Owners only'],
          ] as const
        ).map(([value, text]) => (
          <label className="flex min-h-12 items-center gap-space-2" key={value}>
            <input
              checked={audience === value}
              name="audience"
              onChange={() => setAudience(value)}
              type="radio"
              value={value}
            />
            {t(text)}
          </label>
        ))}
      </fieldset>
      {audience === 'blocks' ? (
        <fieldset className="grid min-w-0 gap-space-2 border-0 p-0">
          <legend className="text-body-strong">{t('Blocks')}</legend>
          {blocks.length === 0 ? (
            <p className="text-caption text-ink-muted">
              {t('This society has no active blocks.')}
            </p>
          ) : (
            blocks.map((block) => (
              <label
                className="flex min-h-12 items-center gap-space-2"
                key={block.id}
              >
                <input
                  checked={selectedBlockIds.includes(block.id)}
                  name="blockIds"
                  onChange={(event) => {
                    const checked = event.currentTarget.checked;
                    setSelectedBlockIds((current) =>
                      checked
                        ? [...current, block.id]
                        : current.filter((id) => id !== block.id),
                    );
                  }}
                  type="checkbox"
                  value={block.id}
                />
                {block.name}
              </label>
            ))
          )}
        </fieldset>
      ) : null}
      <NoticeReach
        action={reachAction}
        audience={audience}
        blockIds={selectedBlockIds}
        scheduled={postMode === 'schedule'}
      />
      <label className="flex min-h-12 items-start gap-space-2 text-body-strong">
        <input
          className="mt-space-1"
          defaultChecked={notice?.acknowledgement_requested ?? false}
          name="acknowledgementRequested"
          type="checkbox"
        />
        <span className="grid gap-space-1">
          <span>{t('Ask residents to acknowledge')}</span>
          <span className="text-caption font-normal text-ink-muted">
            {t('Acknowledging confirms this version was seen, not agreed to.')}
          </span>
        </span>
      </label>
      <div className="grid min-w-0 gap-space-1">
        <DatePicker
          helpText={t('Residents stop seeing the notice after this day ends.')}
          id="notice-expires"
          label={t('Expires on (Optional)')}
          min={notice ? undefined : today}
          onChange={setExpiresOn}
          value={expiresOn}
        />
        {expiresOn ? (
          <button
            className="min-h-12 justify-self-start rounded-md px-space-2 text-body text-brand underline focus-visible:outline-2 focus-visible:outline-focus"
            onClick={() => setExpiresOn('')}
            type="button"
          >
            {t('Remove Expiry')}
          </button>
        ) : null}
      </div>
      {published ? null : (
        <label className="flex min-h-12 items-center gap-space-2 text-body-strong">
          <input
            defaultChecked={notice?.pinned ?? false}
            name="pinned"
            type="checkbox"
          />
          {t('Pin to the Top as Important')}
        </label>
      )}
      <NoticeAttachmentUpload initialPath={notice?.attachment_path ?? null} />
      {published ? null : (
        <fieldset className="grid min-w-0 gap-space-2 border-0 p-0">
          <legend className="text-body-strong">{t('When to Post')}</legend>
          {(
            [
              ...(notice ? [] : ([['now', 'Publish now']] as const)),
              ['draft', 'Save as a draft'],
              ['schedule', 'Schedule for a date and time'],
            ] as const
          ).map(([value, text]) => (
            <label
              className="flex min-h-12 items-center gap-space-2"
              key={value}
            >
              <input
                checked={postMode === value}
                name="postMode"
                onChange={() => setPostMode(value)}
                type="radio"
                value={value}
              />
              {t(text)}
            </label>
          ))}
          {postMode === 'schedule' ? (
            <div className="grid gap-space-3">
              <DatePicker
                error={scheduleError}
                helpText={t(
                  'The notice posts automatically at this India time when accessed. The daily job catches up and sends alerts, which may be delayed.',
                )}
                id="notice-scheduled-for"
                label={t('Posting Day')}
                min={today}
                onChange={setScheduledOn}
                required
                value={scheduledOn}
              />
              <TimePicker
                id="notice-scheduled-time"
                label={t('Posting Time')}
                required
                timeZone="Asia/Kolkata (IST)"
                value={scheduledTime}
                onChange={setScheduledTime}
              />
            </div>
          ) : null}
        </fieldset>
      )}
      {published ? (
        <p className="text-caption text-ink-muted">
          {t(
            'Residents see an “Edited” label. Saving changes does not send a new notification.',
          )}
        </p>
      ) : postMode === 'now' ? (
        <p className="text-caption text-ink-muted">
          {t(
            'Publishing sends in-app alerts and available push notifications to this audience.',
          )}
        </p>
      ) : (
        <p className="text-caption text-ink-muted">
          {t('Residents do not see the notice until it is posted.')}
        </p>
      )}
    </NoticeActionForm>
  );
}
