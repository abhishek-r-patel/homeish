// Review resident-submitted payments before issuing confirmed receipts.
'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { StatusChip } from '@/components/ui/data-display';
import { ConfirmDialog, Dialog } from '@/components/ui/dialog';
import { AmountInput } from '@/components/ui/specialized-inputs';
import { useUiTranslator } from '@/components/ui/language';
import {
  confirmBillingPaymentAction,
  rejectBillingPaymentAction,
} from '@/app/(admin)/admin/billing/actions';
import { billingDate, billingMoney } from './presentation';
import type { BillingPayment } from '@/modules/billing/schemas/payment-validation';
import {
  ActionResult,
  type BillingFormAction,
  useBillingFieldError,
  useBillingAction,
} from './action-state';
import { textLinkClass } from './styles';
function daysSince(timestamp: string, today: string) {
  const start = Date.parse(timestamp.slice(0, 10));
  const end = Date.parse(today);
  return Math.max(0, Math.floor((end - start) / 86_400_000));
}

function ProofLink({ path }: { path: string }) {
  const { translate: t } = useUiTranslator();
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  return (
    <span className="inline-flex items-center gap-space-2">
      <button
        className={textLinkClass}
        disabled={state === 'loading'}
        onClick={() => {
          setState('loading');
          const popup = window.open('', '_blank');
          if (popup) popup.opener = null;
          void fetch('/api/files/url', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ bucket: 'payment-proofs', path }),
          })
            .then(
              (response) =>
                response.json() as Promise<{
                  ok?: boolean;
                  data?: { signedUrl?: string };
                }>,
            )
            .then((result) => {
              const url = result.data?.signedUrl;
              if (!result.ok || !url) throw new Error('No URL');
              if (popup) popup.location.href = url;
              else window.location.assign(url);
              setState('idle');
            })
            .catch(() => {
              popup?.close();
              setState('error');
            });
        }}
        type="button"
      >
        {t(state === 'loading' ? 'Opening…' : 'View Screenshot')}
      </button>
      {state === 'error' ? (
        <span className="text-caption text-danger" role="alert">
          {t('Could not open the screenshot.')}
        </span>
      ) : null}
    </span>
  );
}

type ReviewActions = {
  confirmAction?: BillingFormAction<unknown>;
  rejectAction?: BillingFormAction<unknown>;
};

function ReviewCard({
  canManage,
  confirmAction,
  payment,
  rejectAction,
  staleDays,
  today,
}: ReviewActions & {
  canManage: boolean;
  payment: BillingPayment;
  staleDays: number;
  today: string;
}) {
  const { locale, translate: t, translateFeedback } = useUiTranslator();
  const fieldError = useBillingFieldError();
  const confirm = useBillingAction<unknown>(
    confirmAction ?? confirmBillingPaymentAction,
  );
  const reject = useBillingAction<unknown>(
    rejectAction ?? rejectBillingPaymentAction,
  );
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [corrected, setCorrected] = useState('');
  const age = daysSince(payment.created_at, today);
  const stale = age >= staleDays;

  return (
    <li className="grid gap-space-3 rounded-md border border-rule bg-surface p-space-4">
      <div className="flex flex-wrap items-start justify-between gap-space-3">
        <div className="grid gap-space-1">
          <p className="text-body-strong">
            {payment.unit_number ?? t('Unit')} ·{' '}
            {billingMoney(payment.amount_paise, locale)}
          </p>
          <p className="text-caption text-ink-muted">
            {t('UPI ref. {reference} · paid {date}', {
              reference: payment.reference ?? '—',
              date: billingDate(payment.paid_on, locale),
            })}
            {payment.submitted_by_name
              ? t(' · by {name}', { name: payment.submitted_by_name })
              : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-space-2">
          {stale ? (
            <span className="rounded-sm border border-warning bg-warning-tint px-space-2 text-caption text-warning">
              {t(age === 1 ? 'Waiting {count} day' : 'Waiting {count} days', {
                count: age,
              })}
            </span>
          ) : null}
          <StatusChip status="payment.awaiting_confirmation" />
        </div>
      </div>
      {payment.proof_path ? <ProofLink path={payment.proof_path} /> : null}
      <ActionResult result={confirm.result ?? reject.result} />
      {canManage ? (
        <div className="flex flex-wrap gap-space-3">
          <Button
            onClick={() => {
              confirm.reset();
              setConfirmOpen(true);
            }}
            variant="success"
          >
            {t('Confirm')}
          </Button>
          <Button
            onClick={() => {
              reject.reset();
              setRejectOpen(true);
            }}
            variant="secondary"
          >
            {t('Reject')}
          </Button>
        </div>
      ) : null}
      <Dialog
        closeDisabled={confirm.pending}
        id={`billing-confirm-${payment.id}`}
        onOpenChange={setConfirmOpen}
        open={confirmOpen}
        title={t('Confirm payment')}
      >
        <form
          className="grid gap-space-4"
          onSubmit={(event) => {
            event.preventDefault();
            confirm.run(
              {
                input: JSON.stringify({
                  paymentId: payment.id,
                  correctedAmountRupees: corrected.trim() || null,
                }),
              },
              () => setConfirmOpen(false),
            );
          }}
        >
          <p className="text-body">
            {t(
              'Confirm {amount} from {unit} after checking the bank or UPI statement. A receipt is issued and the oldest bills are settled first.',
              {
                amount: billingMoney(payment.amount_paise, locale),
                unit: payment.unit_number ?? t('this unit'),
              },
            )}
          </p>
          <AmountInput
            error={fieldError(confirm.result, 'correctedAmountRupees')}
            helpText={t(
              'Only if the amount received differs from the submitted amount.',
            )}
            id={`billing-confirm-amount-${payment.id}`}
            label={t('Corrected amount (optional)')}
            onChange={(event) => setCorrected(event.currentTarget.value)}
            value={corrected}
          />
          {confirm.result && !confirm.result.ok ? (
            <ActionResult result={confirm.result} />
          ) : null}
          <div className="flex justify-end gap-space-3">
            <Button
              disabled={confirm.pending}
              onClick={() => setConfirmOpen(false)}
              variant="secondary"
            >
              {t('Close')}
            </Button>
            <Button loading={confirm.pending} type="submit" variant="success">
              {t('Confirm Payment')}
            </Button>
          </div>
        </form>
      </Dialog>
      <ConfirmDialog
        actionLabel={t('Reject Payment')}
        description={t(
          'The resident sees this reason and can resubmit with corrected details.',
        )}
        error={
          reject.result && !reject.result.ok
            ? translateFeedback(reject.result.message)
            : undefined
        }
        id={`billing-reject-${payment.id}`}
        loading={reject.pending}
        onConfirm={(reason) =>
          reject.run(
            {
              input: JSON.stringify({
                paymentId: payment.id,
                reason: reason ?? '',
              }),
            },
            () => setRejectOpen(false),
          )
        }
        onOpenChange={setRejectOpen}
        open={rejectOpen}
        requiresReason
        title={t('Reject payment')}
      />
    </li>
  );
}

export function PaymentReviewQueue({
  canManage,
  confirmAction,
  payments,
  rejectAction,
  staleDays,
  today,
}: ReviewActions & {
  canManage: boolean;
  payments: readonly BillingPayment[];
  staleDays: number;
  today: string;
}) {
  const { translate: t } = useUiTranslator();
  if (payments.length === 0) {
    return (
      <p className="text-body text-ink-muted" role="status">
        {t('No payments are waiting for confirmation.')}
      </p>
    );
  }
  return (
    <ul
      aria-label={t('Payments awaiting confirmation')}
      className="grid gap-space-3"
    >
      {payments.map((payment) => (
        <ReviewCard
          canManage={canManage}
          confirmAction={confirmAction}
          key={payment.id}
          payment={payment}
          rejectAction={rejectAction}
          staleDays={staleDays}
          today={today}
        />
      ))}
    </ul>
  );
}
