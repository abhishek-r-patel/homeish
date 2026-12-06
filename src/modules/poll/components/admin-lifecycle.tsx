// Render regular poll draft, schedule and active-voting administrator actions.
'use client';
import { useUiTranslator } from '@/components/ui/language';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import {
  pollDeadlineExtendInputSchema,
  pollReasonInputSchema,
  pollScheduleInputSchema,
  pollVoteInputSchema,
} from '@/modules/poll/schemas/poll-inputs';
import type { PollAdminVote } from '@/modules/poll/schemas/validation';
import Link from 'next/link';
import { z } from 'zod';
import { PollDateTimePicker } from './admin-date-time';

function formText(form: FormData, key: string) {
  return String(form.get(key) ?? '');
}

function ReasonAction({
  action,
  voteId,
  label,
  confirmMessage,
}: {
  action: ModuleFormAction;
  voteId: string;
  label: string;
  confirmMessage: string;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <ModuleActionForm
      action={action}
      submitLabel={label}
      confirmMessage={confirmMessage}
      confirmReason={{
        field: 'reason',
        label: t('Reason'),
        maxLength: 500,
      }}
      input={(form) =>
        pollReasonInputSchema.parse({
          voteId,
          reason: formText(form, 'reason'),
        })
      }
    >
      {null}
    </ModuleActionForm>
  );
}

export type PollAdminActions = {
  activate: ModuleFormAction;
  schedule: ModuleFormAction;
  withdraw: ModuleFormAction;
  extendDeadline: ModuleFormAction;
  completeEarly: ModuleFormAction;
  cancel: ModuleFormAction;
  deleteDraft: ModuleFormAction;
};

export function PollLifecycle({
  detail,
  actions,
}: {
  detail: PollAdminVote;
  actions: PollAdminActions;
}) {
  const { translate: t } = useUiTranslator();
  const { vote } = detail;
  if (!detail.canManage) return null;
  if (vote.status === 'draft') {
    return (
      <Card title={t('Draft Actions')}>
        <div className="grid gap-space-3">
          <Link
            className="text-brand underline focus-visible:outline-2 focus-visible:outline-focus"
            href={`/admin/polls/${vote.id}/edit`}
          >
            {t('Edit Draft')}
          </Link>
          <ModuleActionForm
            action={actions.activate}
            submitLabel={t('Open Voting Now')}
            submitDisabled={!detail.readiness.ready}
            confirmMessage={t(
              'Open this poll now? Its voter list will be frozen.',
            )}
            confirmVariant="primary"
            input={() =>
              pollVoteInputSchema
                .extend({
                  expectedRevision: z.number().int().min(1),
                })
                .parse({
                  voteId: vote.id,
                  expectedRevision: vote.revision,
                })
            }
          >
            <p className="text-caption text-ink-muted">
              {t(
                'Opening freezes eligible units, representatives and tenant voting.',
              )}
            </p>
          </ModuleActionForm>
          <ModuleActionForm
            action={actions.schedule}
            submitLabel={t('Schedule Opening')}
            submitDisabled={!detail.readiness.ready}
            input={(form) => ({
              ...pollScheduleInputSchema.parse({
                voteId: vote.id,
                expectedRevision: vote.revision,
                opensAt: formText(form, 'opensAt'),
              }),
            })}
          >
            <PollDateTimePicker
              id={`schedule-${vote.id}`}
              label={t('Open Voting')}
              value={vote.opensAt}
              fieldName="opensAt"
              required
            />
          </ModuleActionForm>
          <ModuleActionForm
            action={actions.deleteDraft}
            submitLabel={t('Delete Draft')}
            confirmMessage={t(
              'Delete this draft and its setup? This cannot be undone.',
            )}
            input={() =>
              pollVoteInputSchema
                .extend({
                  expectedRevision: z.number().int().min(1),
                })
                .parse({
                  voteId: vote.id,
                  expectedRevision: vote.revision,
                })
            }
          >
            <p className="text-caption text-ink-muted">
              {t('Only a draft can be deleted.')}
            </p>
          </ModuleActionForm>
        </div>
      </Card>
    );
  }
  if (vote.status === 'scheduled') {
    return (
      <Card title={t('Scheduled Poll Actions')}>
        <div className="grid gap-space-3">
          <ReasonAction
            action={actions.withdraw}
            voteId={vote.id}
            label={t('Withdraw Schedule')}
            confirmMessage={t(
              'Return this poll to draft? The frozen voter list will be cleared.',
            )}
          />
          <ReasonAction
            action={actions.cancel}
            voteId={vote.id}
            label={t('Cancel Poll')}
            confirmMessage={t(
              'Cancel this scheduled poll? Frozen representatives will be notified.',
            )}
          />
        </div>
      </Card>
    );
  }
  if (vote.status === 'active') {
    return (
      <Card title={t('Open Poll Actions')}>
        <div className="grid gap-space-3">
          <ModuleActionForm
            action={actions.extendDeadline}
            submitLabel={t('Extend Deadline')}
            input={(form) =>
              pollDeadlineExtendInputSchema.parse({
                voteId: vote.id,
                closesAt: formText(form, 'closesAt'),
                reason: formText(form, 'reason'),
              })
            }
          >
            <PollDateTimePicker
              id={`deadline-${vote.id}`}
              label={t('New Closing Time')}
              value={vote.closesAt}
              fieldName="closesAt"
              required
            />
            <TextAreaInput
              id={`deadline-reason-${vote.id}`}
              name="reason"
              label={t('Reason for Extension')}
              maxLength={500}
              required
            />
          </ModuleActionForm>
          <ReasonAction
            action={actions.completeEarly}
            voteId={vote.id}
            label={t('Complete Voting Early')}
            confirmMessage={t(
              'Complete voting now? No more ballots can be submitted.',
            )}
          />
          <ReasonAction
            action={actions.cancel}
            voteId={vote.id}
            label={t('Cancel Poll')}
            confirmMessage={t(
              'Cancel this poll? Frozen representatives will be notified.',
            )}
          />
        </div>
      </Card>
    );
  }
  return null;
}
