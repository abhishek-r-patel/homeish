// Render Community moderation decisions, reports and author mute controls.
'use client';

import { useUiTranslator } from '@/components/ui/language';
import { Card } from '@/components/ui/record-display';
import { formatLocalizedNumber } from '@/core/i18n/format';
import type { CommunityAdminItem } from '@/modules/community/schemas/read-validation';
import type { CommunityTargetType } from '@/modules/community/schemas/validation-common';
import {
  COMMUNITY_REPORT_REASON_LABELS,
  COMMUNITY_TARGET_LABELS,
} from '@/modules/community/server/presentation';
import type { CommunityAdminActions } from './admin';
import { CommunityMuteForm, ModerateForm, UnmuteForm } from './admin-forms';
import { formatCommunityDateTime, muteEndsText } from './shared';

export function CommunityAdminItemPanels({
  detail,
  targetType,
  actions,
}: {
  detail: CommunityAdminItem;
  targetType: CommunityTargetType;
  actions: CommunityAdminActions;
}) {
  const { locale, translate: t } = useUiTranslator();
  const { item, reports } = detail;
  const noun = t(COMMUNITY_TARGET_LABELS[targetType].toLowerCase());
  const actionNoun = t(COMMUNITY_TARGET_LABELS[targetType]);
  const removable = ['approved', 'hidden', 'visible'].includes(item.status);
  const openReports = reports.filter((report) => report.status === 'open');
  return (
    <>
      <Card
        title={t('Decision')}
        description={t('The author is notified of every decision.')}
      >
        <div className="grid min-w-0 gap-space-4">
          {item.status === 'pending' ? (
            <>
              <ModerateForm
                targetType={targetType}
                targetId={item.id}
                action={actions.moderate}
                decision="approve"
                submitLabel={t('Approve {item}', { item: actionNoun })}
              />
              <ModerateForm
                targetType={targetType}
                targetId={item.id}
                action={actions.moderate}
                decision="reject"
                submitLabel={t('Reject {item}', { item: actionNoun })}
                reasonLabel={t('Why is it not approved?')}
              />
            </>
          ) : null}
          {item.status === 'hidden' ? (
            <ModerateForm
              targetType={targetType}
              targetId={item.id}
              action={actions.moderate}
              decision="restore"
              submitLabel={t('Restore {item}', { item: actionNoun })}
              confirmMessage={t(
                'Restore this {item}? Open reports are dismissed and residents can see it again.',
                { item: noun },
              )}
              confirmVariant="primary"
            />
          ) : null}
          {removable ? (
            <ModerateForm
              targetType={targetType}
              targetId={item.id}
              action={actions.moderate}
              decision="remove"
              submitLabel={t('Remove {item}', { item: actionNoun })}
              confirmMessage={t(
                'Remove this {item}? Residents will no longer see it, and it is erased after 30 days.',
                { item: noun },
              )}
              reasonLabel={t('Why is it being removed?')}
            />
          ) : null}
          {!removable && item.status !== 'pending' ? (
            <p className="text-body text-ink-muted">
              {t('No decision is needed for this {item} now.', { item: noun })}
            </p>
          ) : null}
        </div>
      </Card>
      <section
        aria-labelledby="item-reports"
        className="grid min-w-0 gap-space-3"
      >
        <h2 id="item-reports" className="text-heading">
          {t('Reports ({count} Open)', {
            count: formatLocalizedNumber(openReports.length, locale ?? 'en'),
          })}
        </h2>
        {reports.length === 0 ? (
          <p className="text-body text-ink-muted">
            {t('No one has reported it.')}
          </p>
        ) : (
          <ul className="grid gap-space-2">
            {reports.map((report, index) => (
              <li
                key={`${report.createdAt}-${index}`}
                className="grid min-w-0 gap-space-1 border-t border-rule pt-space-2"
              >
                <p className="text-body-strong">
                  {t(COMMUNITY_REPORT_REASON_LABELS[report.reason])}
                  {report.status !== 'open' ? ` (${t(report.status)})` : ''}
                </p>
                <p className="text-caption text-ink-muted">
                  {report.reporterUnitLabel
                    ? t('Flat {label}', { label: report.reporterUnitLabel })
                    : t('Flat not recorded')}{' '}
                  · {formatCommunityDateTime(report.createdAt, locale)} IST
                </p>
                {report.note ? (
                  <p className="text-body break-words">{report.note}</p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
      {item.authorMembershipId ? (
        <Card
          title={t('Mute {name}', { name: item.authorName })}
          description={t(
            'A muted resident can read but cannot post, list or reply.',
          )}
        >
          {detail.authorMute ? (
            <div className="grid min-w-0 gap-space-3">
              <p className="text-body">
                {t('Muted {until}.', {
                  until: muteEndsText(detail.authorMute, locale),
                })}
                {detail.authorMute.reason
                  ? ` ${t('Reason: {reason}', { reason: detail.authorMute.reason })}`
                  : ''}
              </p>
              <UnmuteForm
                membershipId={item.authorMembershipId}
                name={item.authorName}
                action={actions.unmute}
              />
            </div>
          ) : (
            <CommunityMuteForm
              membershipId={item.authorMembershipId}
              name={item.authorName}
              action={actions.mute}
            />
          )}
        </Card>
      ) : null}
    </>
  );
}
