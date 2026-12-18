// Display pending forgiveness and allow only an independent committee decision.
'use client';

import {
  reviewBillingWaiverAction,
  withdrawBillingWaiverAction,
} from '@/app/(admin)/admin/billing/actions';
import { Button } from '@/components/ui/button';
import { Banner, EmptyState } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import { Card } from '@/components/ui/record-display';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import { useState } from 'react';
import { ActionResult, useBillingAction } from './action-state';
import { billingMoney } from './presentation';

type Waiver = {
  id: string;
  kind: 'waiver' | 'cancel';
  amount_paise: number;
  reason: string;
  state: 'pending' | 'approved' | 'rejected' | 'withdrawn';
  proposer_name: string | null;
  decision_reason: string | null;
};

export function WaiverReview({
  canReview,
  canWithdraw = false,
  requests,
}: {
  canReview: boolean;
  canWithdraw?: boolean;
  requests: readonly Waiver[];
}) {
  const { translate: t } = useUiTranslator();
  if (requests.length === 0) {
    return (
      <EmptyState
        description={t(
          'Direct waivers remain the default unless independent committee approval is enabled.',
        )}
        title={t('No Waiver Reviews')}
      />
    );
  }
  return (
    <div className="grid gap-space-3">
      {requests.map((request) => (
        <WaiverItem
          canReview={canReview}
          canWithdraw={canWithdraw}
          key={request.id}
          request={request}
        />
      ))}
      <p className="text-caption text-ink-muted">
        {t(
          'A waiver forgives debt. It does not reverse a payment or replace a correction.',
        )}
      </p>
    </div>
  );
}

function WaiverItem({
  canReview,
  canWithdraw,
  request,
}: {
  canReview: boolean;
  canWithdraw: boolean;
  request: Waiver;
}) {
  const { locale, translate: t } = useUiTranslator();
  const review = useBillingAction(reviewBillingWaiverAction);
  const withdraw = useBillingAction(withdrawBillingWaiverAction);
  const [reason, setReason] = useState('');
  const [requestId] = useState(() => crypto.randomUUID());
  return (
    <Card
      title={`${t(request.kind === 'cancel' ? 'Bill Cancellation' : 'Bill Waiver')} · ${billingMoney(request.amount_paise, locale)}`}
    >
      <div className="grid gap-space-3">
        <Banner tone={request.state === 'pending' ? 'warning' : 'info'}>
          {t(request.state)}
        </Banner>
        <p>{request.reason}</p>
        {request.proposer_name ? (
          <p className="text-caption text-ink-muted">
            {t('Requested by {name}', { name: request.proposer_name })}
          </p>
        ) : null}
        {request.decision_reason ? <p>{request.decision_reason}</p> : null}
        <ActionResult result={review.result} />
        <ActionResult result={withdraw.result} />
        {canReview && request.state === 'pending' ? (
          <div className="grid gap-space-3">
            <TextAreaInput
              id={`waiver-review-reason-${request.id}`}
              label={t('Decision Reason (Required to Reject)')}
              onChange={(event) => setReason(event.currentTarget.value)}
              value={reason}
            />
            <div className="flex gap-space-3">
              <Button
                loading={review.pending}
                onClick={() =>
                  review.run({
                    input: JSON.stringify({
                      requestId: request.id,
                      decision: 'approve',
                      reason,
                      clientRequestId: requestId,
                    }),
                  })
                }
              >
                {t('Approve Waiver')}
              </Button>
              <Button
                disabled={reason.trim().length < 2}
                loading={review.pending}
                onClick={() =>
                  review.run({
                    input: JSON.stringify({
                      requestId: request.id,
                      decision: 'reject',
                      reason,
                      clientRequestId: requestId,
                    }),
                  })
                }
                variant="secondary"
              >
                {t('Reject Waiver')}
              </Button>
            </div>
          </div>
        ) : null}
        {canWithdraw && request.state === 'pending' ? (
          <Button
            loading={withdraw.pending}
            onClick={() =>
              withdraw.run({
                input: JSON.stringify({
                  requestId: request.id,
                  reason: reason.trim() || 'Withdrawn by requesting admin.',
                }),
              })
            }
            variant="secondary"
          >
            {t('Withdraw Request')}
          </Button>
        ) : null}
      </div>
    </Card>
  );
}
