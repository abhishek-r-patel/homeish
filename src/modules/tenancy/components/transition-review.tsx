// Show live, privacy-scoped move checks and reasoned follow-up work.
'use client';

import {
  acknowledgeTransitionItemAction,
  assignTransitionFollowupAction,
  resolveTransitionFollowupAction,
} from '@/app/(resident)/tenancy/actions';
import { Banner } from '@/components/ui/feedback';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import {
  transitionAcknowledgeInputSchema,
  transitionFollowupAssignInputSchema,
  transitionFollowupResolveInputSchema,
  type TransitionFollowup,
  type TransitionReview,
} from '@/modules/tenancy/schemas/moves/transition-validation';
import { useId, useState } from 'react';
import { useTenancyPresentation } from './presentation';

const SOURCE_LABELS = {
  future_invitations: 'Future Invitations',
  parcels: 'Parcels',
  helper_links: 'Helper Links',
  vehicles: 'Vehicles',
  parking: 'Parking',
  bookings: 'Bookings',
  requests: 'Open Requests',
  unit_handover_item: 'Handover Items',
} as const;

function AssignForm({
  review,
  source,
  moveId,
  caseId,
}: {
  review: TransitionReview;
  source: TransitionReview['sources'][number];
  moveId: string | null;
  caseId: string | null;
}) {
  const { t } = useTenancyPresentation();
  const id = useId();
  const [adminId, setAdminId] = useState(review.admins[0]?.id ?? '');
  const [sourceId, setSourceId] = useState(source.items?.[0]?.id ?? '');
  if (!review.can_manage || !source.items?.length || !review.admins.length) {
    return null;
  }
  return (
    <ModuleActionForm
      action={assignTransitionFollowupAction}
      idempotent
      submitLabel={t('Assign Follow-up')}
      input={(form, clientRequestId) =>
        transitionFollowupAssignInputSchema.parse({
          moveId,
          caseId,
          sourceType: source.key,
          sourceId,
          assignedMembershipId: adminId,
          reason: form.get('reason'),
          dueOn: form.get('dueOn'),
          actionId: null,
          expectedVersion: null,
          clientRequestId,
        })
      }
    >
      <SelectInput
        id={`${id}-source`}
        label={t('Selected Item')}
        value={sourceId}
        options={source.items.map((item) => ({
          value: item.id,
          label: item.label,
        }))}
        onChange={(event) => setSourceId(event.currentTarget.value)}
      />
      <SelectInput
        id={`${id}-admin`}
        label={t('Responsible Administrator')}
        value={adminId}
        options={review.admins.map((admin) => ({
          value: admin.id,
          label: admin.name,
        }))}
        onChange={(event) => setAdminId(event.currentTarget.value)}
      />
      <TextInput
        id={`${id}-reason`}
        name="reason"
        label={t('Reason to Continue with This Item Open')}
        maxLength={500}
        required
      />
      <TextInput
        id={`${id}-due`}
        name="dueOn"
        label={t('Follow-up Date')}
        type="date"
        required
      />
      <p className="text-caption text-ink-muted">
        {t(
          'The item remains with its original source. This is a warning, not a new move blocker.',
        )}
      </p>
    </ModuleActionForm>
  );
}

function Followup({
  item,
  review,
  moveId,
  caseId,
}: {
  item: TransitionFollowup;
  review: TransitionReview;
  moveId: string | null;
  caseId: string | null;
}) {
  const { t, date } = useTenancyPresentation();
  const [adminId, setAdminId] = useState(review.admins[0]?.id ?? '');
  const id = useId();
  return (
    <li className="grid gap-space-3 rounded-md border border-rule p-space-3">
      <div>
        <p className="text-body-strong">{t(item.safe_label)}</p>
        <p className="text-caption text-ink-muted">
          {t(item.status.replaceAll('_', ' '))} ·{' '}
          {item.assigned_name ?? t('Unavailable')} · {date(item.due_on)}
        </p>
        <p className="text-body">{item.reason}</p>
        {item.outcome ? <p className="text-body">{item.outcome}</p> : null}
      </div>
      {review.can_manage && item.status !== 'done' ? (
        <ModuleActionForm
          action={resolveTransitionFollowupAction}
          confirmReason={{
            field: 'outcome',
            label: t('Follow-up Outcome'),
            maxLength: 500,
          }}
          submitLabel={t('Mark Follow-up Done')}
          input={(form) =>
            transitionFollowupResolveInputSchema.parse({
              actionId: item.id,
              expectedVersion: item.version,
              outcome: form.get('outcome'),
            })
          }
        >
          {null}
        </ModuleActionForm>
      ) : null}
      {review.can_manage && item.status === 'needs_reassignment' ? (
        <ModuleActionForm
          action={assignTransitionFollowupAction}
          idempotent
          submitLabel={t('Reassign Follow-up')}
          input={(form, clientRequestId) =>
            transitionFollowupAssignInputSchema.parse({
              moveId,
              caseId,
              sourceType: item.source_type,
              sourceId: item.source_id,
              assignedMembershipId: adminId,
              reason: form.get('reason'),
              dueOn: form.get('dueOn'),
              actionId: item.id,
              expectedVersion: item.version,
              clientRequestId,
            })
          }
        >
          <SelectInput
            id={`${id}-reassign`}
            label={t('New Responsible Administrator')}
            onChange={(event) => setAdminId(event.currentTarget.value)}
            options={review.admins.map((admin) => ({
              value: admin.id,
              label: admin.name,
            }))}
            value={adminId}
          />
          <TextInput
            id={`${id}-reason`}
            label={t('Reassignment Reason')}
            maxLength={500}
            name="reason"
            required
          />
          <TextInput
            id={`${id}-date`}
            label={t('New Follow-up Date')}
            name="dueOn"
            required
            type="date"
          />
        </ModuleActionForm>
      ) : null}
      {!review.can_manage &&
      item.source_type === 'unit_handover_item' &&
      item.status !== 'done' ? (
        <ModuleActionForm
          action={acknowledgeTransitionItemAction}
          submitLabel={t('Acknowledge This Version')}
          input={() =>
            transitionAcknowledgeInputSchema.parse({
              actionId: item.id,
              expectedVersion: item.version,
              membershipId: null,
              outsideReference: null,
            })
          }
        >
          <p className="text-caption text-ink-muted">
            {t(
              'This confirms only the selected flat-related handover item. It does not transfer money or ownership.',
            )}
          </p>
        </ModuleActionForm>
      ) : null}
      {review.can_manage &&
      item.source_type === 'unit_handover_item' &&
      item.status !== 'done' ? (
        <ModuleActionForm
          action={acknowledgeTransitionItemAction}
          submitLabel={t('Record Outside Acknowledgement')}
          input={(form) =>
            transitionAcknowledgeInputSchema.parse({
              actionId: item.id,
              expectedVersion: item.version,
              membershipId: null,
              outsideReference: form.get('outsideReference'),
            })
          }
        >
          <TextInput
            id={`outside-${item.id}`}
            label={t('Outside Dated Acknowledgement Reference')}
            maxLength={160}
            name="outsideReference"
            required
          />
        </ModuleActionForm>
      ) : null}
      {item.acknowledgements.length ? (
        <p className="text-caption text-ink-muted">
          {t('{count} party acknowledgement(s) for this exact version.', {
            count: item.acknowledgements.length,
          })}
        </p>
      ) : null}
    </li>
  );
}

export function TransitionReview({
  review,
  followups,
  moveId,
  caseId,
}: {
  review: TransitionReview;
  followups: TransitionFollowup[];
  moveId: string | null;
  caseId: string | null;
}) {
  const { t } = useTenancyPresentation();
  const warnings = review.sources.filter(
    (source) => source.state === 'action_needed',
  );
  return (
    <Card
      title={t('Household Transition Review')}
      description={t(
        'Live checks stay with their authorised source. Prior household content is never copied into a new occupancy.',
      )}
    >
      <div className="grid gap-space-4">
        <div className="grid gap-space-2">
          {review.checks.map((check) => (
            <Banner
              key={check.key}
              tone={
                check.state === 'failed' || check.state === 'owed'
                  ? 'danger'
                  : check.state === 'cleared' || check.state === 'closed'
                    ? 'success'
                    : 'warning'
              }
            >
              <strong>{t(check.key.replaceAll('_', ' '))}:</strong>{' '}
              {t(check.state.replaceAll('_', ' '))}
            </Banner>
          ))}
        </div>
        {review.sources.length ? (
          <div className="grid gap-space-3">
            {review.sources.map((source) => (
              <Card key={source.key} title={t(SOURCE_LABELS[source.key])}>
                <p className="text-body">
                  {source.state === 'not_checked'
                    ? t('Disabled or unavailable: Not checked.')
                    : source.count
                      ? t('{count} item(s) need or retain a named follow-up.', {
                          count: source.count,
                        })
                      : t('No open items at the current check.')}
                </p>
                <AssignForm
                  caseId={caseId}
                  moveId={moveId}
                  review={review}
                  source={source}
                />
              </Card>
            ))}
          </div>
        ) : (
          <p className="text-body text-ink-muted">
            {t('No optional transition sources are available.')}
          </p>
        )}
        {warnings.length && followups.length === 0 ? (
          <Banner tone="warning">
            {t(
              'Operational items remain open. Record a reason, named administrator and date before continuing; this does not cancel the move.',
            )}
          </Banner>
        ) : null}
        <div>
          <p className="text-body-strong">{t('Named Follow-ups')}</p>
          {followups.length ? (
            <ul className="mt-space-3 grid gap-space-3">
              {followups.map((item) => (
                <Followup
                  caseId={caseId}
                  item={item}
                  key={item.id}
                  moveId={moveId}
                  review={review}
                />
              ))}
            </ul>
          ) : (
            <p className="text-body text-ink-muted">
              {t('No named follow-ups have been recorded.')}
            </p>
          )}
        </div>
      </div>
    </Card>
  );
}
