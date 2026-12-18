// Show and record the resident's acknowledgement for one notice version.
'use client';

import { acknowledgeNoticeAction } from '@/app/(resident)/notices/actions';
import { useUiTranslator } from '@/components/ui/language';
import { formatLocalizedDateTime } from '@/core/i18n/format';
import { NoticeActionForm } from './action-form';
import type { NoticeFormAction } from './action-form';

export function NoticeAcknowledgement({
  acknowledgedAt,
  action = acknowledgeNoticeAction,
  noticeId,
  status,
  versionId,
}: {
  acknowledgedAt: string | null;
  action?: NoticeFormAction;
  noticeId: string;
  status:
    | 'not_applicable'
    | 'not_requested'
    | 'outstanding'
    | 'acknowledged'
    | 'not_required';
  versionId: string | null;
}) {
  const { locale, translate: t } = useUiTranslator();
  if (status === 'not_applicable' || status === 'not_requested') return null;
  if (status === 'acknowledged') {
    return (
      <div className="rounded-md border border-rule bg-surface p-space-3">
        <p className="text-body-strong">{t('Acknowledged')}</p>
        <p className="text-caption text-ink-muted">
          {acknowledgedAt
            ? t('Saved for this version on {date}', {
                date: formatLocalizedDateTime(
                  new Date(acknowledgedAt),
                  locale ?? 'en',
                  {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                    timeZone: 'Asia/Kolkata',
                  },
                ),
              })
            : t('Your acknowledgement is saved for this version.')}
        </p>
      </div>
    );
  }
  if (status === 'not_required' || !versionId) {
    return (
      <p className="text-body text-ink-muted">
        {t(
          'No acknowledgement is requested from your current household access.',
        )}
      </p>
    );
  }
  return (
    <NoticeActionForm
      action={action}
      className="grid gap-space-2"
      input={() => ({ noticeId, versionId })}
      submitLabel={t('I acknowledge this notice version')}
    >
      <p className="text-caption text-ink-muted">
        {t(
          'This confirms you saw this version. It is not agreement or consent.',
        )}
      </p>
      <p className="text-caption text-ink-muted">
        {t('Refresh the notice and use the version shown on screen.')}
      </p>
    </NoticeActionForm>
  );
}
