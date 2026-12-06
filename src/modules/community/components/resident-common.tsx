// Share resident Community action, moderation, reply and report controls.
'use client';
import { RadioGroup } from '@/components/ui/choice-controls';
import { Banner } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import { formatLocalizedNumber } from '@/core/i18n/format';
import {
  communityGroupIdInputSchema,
  communityReplyCreateInputSchema,
  communityReplyIdInputSchema,
  communityReportInputSchema,
} from '@/modules/community/schemas/input-validation';
import {
  type CommunityHomeGroup,
  type CommunityMute,
  type CommunityMyMute,
  type CommunityReply,
} from '@/modules/community/schemas/read-validation';
import {
  COMMUNITY_REPLY_BODY_MAX,
  COMMUNITY_REPORT_NOTE_MAX,
  COMMUNITY_REPORT_REASONS,
  type CommunityReplyTargetType,
  type CommunityTargetType,
} from '@/modules/community/schemas/validation-common';
import { COMMUNITY_REPORT_REASON_LABELS } from '@/modules/community/server/presentation';
import { useId, useState } from 'react';
import {
  CommunityStatusChip,
  authorLine,
  formatCommunityDateTime,
  muteEndsText,
} from './shared';

export type CommunityResidentActions = {
  prepareUpload: ModuleFormAction;
  joinGroup: ModuleFormAction;
  leaveGroup: ModuleFormAction;
  setPreferences: ModuleFormAction;
  createPost: ModuleFormAction;
  updatePost: ModuleFormAction;
  withdrawPost: ModuleFormAction;
  createListing: ModuleFormAction;
  updateListing: ModuleFormAction;
  withdrawListing: ModuleFormAction;
  closeListing: ModuleFormAction;
  renewListing: ModuleFormAction;
  createReply: ModuleFormAction;
  deleteReply: ModuleFormAction;
  report: ModuleFormAction;
};

export type PhotoRequest = { request?: typeof fetch };

export function text(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
}

export function MuteBanner({ mute }: { mute: CommunityMute | null }) {
  const { locale, translate: t } = useUiTranslator();
  if (!mute) return null;
  return (
    <Banner title={t('Your Posting Is Paused')} tone="warning">
      {t(
        mute.reason
          ? 'An administrator has paused your posts, listings and replies {until}. Reason: {reason} You can still read everything.'
          : 'An administrator has paused your posts, listings and replies {until}. You can still read everything.',
        { until: muteEndsText(mute, locale), reason: mute.reason ?? '' },
      )}
    </Banner>
  );
}

// Stands in for a control the society's mute settings do not allow.
export function MutedNote({
  mute,
  action,
}: {
  mute: CommunityMute;
  action: string;
}) {
  const { locale, translate: t } = useUiTranslator();
  return (
    <p className="text-caption text-ink-muted">
      {t('You are muted {until}. You cannot {action} while muted.', {
        until: muteEndsText(mute, locale),
        action: t(action),
      })}
    </p>
  );
}

export function ModerationNote({
  status,
  reason,
}: {
  status: string;
  reason: string | null;
}) {
  const { translate: t } = useUiTranslator();
  if (status === 'pending') {
    return (
      <Banner title={t('Waiting for an Administrator')} tone="info">
        {t(
          'Only you and the administrators can see this until it is approved.',
        )}
      </Banner>
    );
  }
  if (status === 'rejected' || status === 'removed' || status === 'hidden') {
    const title =
      status === 'rejected'
        ? 'Not approved'
        : status === 'removed'
          ? 'Removed by an administrator'
          : 'Hidden while an administrator reviews reports';
    return (
      <Banner title={t(title)} tone="warning">
        {reason
          ? t('Reason: {reason}', { reason })
          : t('Other residents cannot see this.')}
      </Banner>
    );
  }
  return null;
}

export function Byline({
  name,
  unitLabel,
  at,
}: {
  name: string;
  unitLabel: string | null;
  at: string;
}) {
  const { locale } = useUiTranslator();
  return (
    <p className="text-caption text-ink-muted break-words">
      {authorLine(name, unitLabel, locale)} ·{' '}
      {formatCommunityDateTime(at, locale)} IST
    </p>
  );
}

// Home

export function GroupMembershipForm({
  group,
  actions,
}: {
  group: CommunityHomeGroup;
  actions: CommunityResidentActions;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <ModuleActionForm
      action={group.joined ? actions.leaveGroup : actions.joinGroup}
      submitLabel={t(group.joined ? 'Leave {name}' : 'Join {name}', {
        name: group.name,
      })}
      confirmMessage={
        group.joined
          ? t('Leave {name}? You will stop seeing its posts.', {
              name: group.name,
            })
          : undefined
      }
      input={() => communityGroupIdInputSchema.parse({ groupId: group.id })}
    >
      {null}
    </ModuleActionForm>
  );
}

export function ReportForm({
  targetType,
  targetId,
  action,
  noun,
}: {
  targetType: CommunityTargetType;
  targetId: string;
  action: ModuleFormAction;
  noun: string;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const [reason, setReason] = useState<string>('spam');
  return (
    <details className="min-w-0 rounded-md border border-rule p-space-3">
      <summary className="min-h-12 cursor-pointer content-center text-body-strong focus-visible:outline-2 focus-visible:outline-focus">
        {t('Report This {item}', { item: t(noun) })}
      </summary>
      <div className="mt-space-3">
        <ModuleActionForm
          action={action}
          submitLabel={t('Send Report')}
          input={(form) =>
            communityReportInputSchema.parse({
              targetType,
              targetId,
              reason,
              note: text(form, 'note'),
            })
          }
        >
          <p className="text-caption text-ink-muted">
            {t(
              'The administrators see which flat reported it, but the author does not. When three different flats report something, it is hidden until an administrator checks it.',
            )}
          </p>
          <RadioGroup
            id={`${id}-reason`}
            name={`${id}-reason`}
            label={t('Why Are You Reporting It?')}
            value={reason}
            onChange={setReason}
            options={COMMUNITY_REPORT_REASONS.map((value) => ({
              value,
              label: t(COMMUNITY_REPORT_REASON_LABELS[value]),
            }))}
          />
          <TextAreaInput
            id={`${id}-note`}
            name="note"
            label={t(
              'Anything Else the Administrators Should Know? (Optional)',
            )}
            maxLength={COMMUNITY_REPORT_NOTE_MAX}
          />
        </ModuleActionForm>
      </div>
    </details>
  );
}

function ReplyForm({
  targetType,
  targetId,
  action,
}: {
  targetType: CommunityReplyTargetType;
  targetId: string;
  action: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const [body, setBody] = useState('');
  return (
    <ModuleActionForm
      action={action}
      idempotent
      submitLabel={t('Send Reply')}
      onSaved={() => setBody('')}
      input={(_form, clientRequestId) =>
        communityReplyCreateInputSchema.parse({
          clientRequestId,
          targetType,
          targetId,
          body,
        })
      }
    >
      <TextAreaInput
        id={`${id}-reply`}
        label={t('Your Reply')}
        required
        maxLength={COMMUNITY_REPLY_BODY_MAX}
        value={body}
        helpText={t(
          'Replies appear straight away. Your name and flat are shown.',
        )}
        onChange={(event) => setBody(event.currentTarget.value)}
      />
    </ModuleActionForm>
  );
}

function ReplyItem({
  reply,
  actions,
  reportBlocked,
}: {
  reply: CommunityReply;
  actions: CommunityResidentActions;
  reportBlocked: boolean;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <li className="grid min-w-0 gap-space-2 border-t border-rule pt-space-3">
      <div className="flex flex-wrap items-center gap-space-2">
        <Byline
          name={reply.authorName}
          unitLabel={reply.authorUnitLabel}
          at={reply.createdAt}
        />
        {reply.status !== 'visible' ? (
          <CommunityStatusChip status={reply.status} />
        ) : null}
      </div>
      <p className="text-body break-words whitespace-pre-wrap">{reply.body}</p>
      {reply.mine && reply.status === 'visible' ? (
        <ModuleActionForm
          action={actions.deleteReply}
          submitLabel={t('Delete My Reply')}
          confirmMessage={t('Delete your reply? This cannot be undone.')}
          input={() => communityReplyIdInputSchema.parse({ replyId: reply.id })}
        >
          {null}
        </ModuleActionForm>
      ) : null}
      {replyReportable(reply) && !reportBlocked ? (
        <ReportForm
          targetType="reply"
          targetId={reply.id}
          action={actions.report}
          noun="Reply"
        />
      ) : null}
    </li>
  );
}

function replyReportable(reply: CommunityReply) {
  return !reply.mine && reply.status === 'visible' && !reply.reportedByMe;
}

export function RepliesSection({
  targetType,
  targetId,
  replies,
  canReply,
  closedText,
  actions,
  myMute,
}: {
  targetType: CommunityReplyTargetType;
  targetId: string;
  replies: readonly CommunityReply[];
  canReply: boolean;
  closedText: string;
  actions: CommunityResidentActions;
  myMute: CommunityMyMute | null;
}) {
  const { locale, translate: t } = useUiTranslator();
  const headingId = useId();
  const reportBlocked = Boolean(myMute && !myMute.canReport);
  return (
    <section aria-labelledby={headingId} className="grid min-w-0 gap-space-3">
      <h2 id={headingId} className="text-heading">
        {t('Replies ({count})', {
          count: formatLocalizedNumber(replies.length, locale ?? 'en'),
        })}
      </h2>
      {replies.length === 0 ? (
        <p className="text-body text-ink-muted">{t('No replies yet.')}</p>
      ) : (
        <ul className="grid gap-space-3">
          {replies.map((reply) => (
            <ReplyItem
              key={reply.id}
              reply={reply}
              actions={actions}
              reportBlocked={reportBlocked}
            />
          ))}
        </ul>
      )}
      {myMute && reportBlocked && replies.some(replyReportable) ? (
        <MutedNote mute={myMute} action="report replies" />
      ) : null}
      {canReply ? (
        <ReplyForm
          targetType={targetType}
          targetId={targetId}
          action={actions.createReply}
        />
      ) : (
        <p className="text-caption text-ink-muted">{t(closedText)}</p>
      )}
    </section>
  );
}

// Post detail
