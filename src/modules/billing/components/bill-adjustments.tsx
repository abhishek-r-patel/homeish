// Adjust published bills through audited waiver and cancellation flows.
'use client';

import { waiveBillingBillAction } from '@/app/(admin)/admin/billing/actions';
import { Button } from '@/components/ui/button';
import { ConfirmDialog, Dialog } from '@/components/ui/dialog';
import { useUiTranslator } from '@/components/ui/language';
import { Card } from '@/components/ui/record-display';
import { AmountInput, TextAreaInput } from '@/components/ui/specialized-inputs';
import type { BillingBillDetails } from '@/modules/billing/schemas/validation';
import { useState } from 'react';
import {
  ActionResult,
  useBillingAction,
  useBillingFieldError,
} from './action-state';
import { billingMoney } from './presentation';
export function BillAdminActions({ bill }: { bill: BillingBillDetails }) {
  const { locale, translate: t, translateFeedback } = useUiTranslator();
  const fieldError = useBillingFieldError();
  const waive = useBillingAction(waiveBillingBillAction);
  const cancel = useBillingAction(waiveBillingBillAction);
  const [waiveOpen, setWaiveOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const open = bill.status === 'due' || bill.status === 'partially_paid';
  if (!open) return null;
  const canCancel = bill.status === 'due' && bill.paid_paise === 0;

  return (
    <Card title={t('Adjust Bill')}>
      <div className="grid gap-space-4">
        <p className="text-body text-ink-muted">
          {t(
            'Waive part or all of the outstanding balance, or cancel a bill that has no payments. A reason is required and recorded in the audit log.',
          )}
        </p>
        <ActionResult result={waive.result ?? cancel.result} />
        <div className="flex flex-wrap gap-space-3">
          <Button
            onClick={() => {
              waive.reset();
              setWaiveOpen(true);
            }}
            variant="secondary"
          >
            {t('Waive Amount')}
          </Button>
          {canCancel ? (
            <Button
              onClick={() => {
                cancel.reset();
                setCancelOpen(true);
              }}
              variant="destructive"
            >
              {t('Cancel Bill')}
            </Button>
          ) : null}
        </div>
      </div>
      <Dialog
        closeDisabled={waive.pending}
        id="billing-waive"
        onOpenChange={setWaiveOpen}
        open={waiveOpen}
        title={t('Waive Bill Amount')}
      >
        <form
          className="grid gap-space-4"
          onSubmit={(event) => {
            event.preventDefault();
            waive.run(
              {
                billId: bill.id,
                amountRupees: amount,
                reason,
                cancel: 'false',
                expectedOutstandingPaise: String(bill.outstanding_paise),
                clientRequestId: requestId,
              },
              () => {
                setWaiveOpen(false);
                setAmount('');
                setReason('');
                setRequestId(crypto.randomUUID());
              },
            );
          }}
        >
          <p className="text-body">
            {t('Outstanding: {amount}', {
              amount: billingMoney(bill.outstanding_paise, locale),
            })}
          </p>
          <AmountInput
            error={fieldError(waive.result, 'amountRupees', 'amount_paise')}
            helpText={t('Leave blank to waive the full outstanding amount.')}
            id="billing-waive-amount"
            label={t('Amount to Waive')}
            onChange={(event) => setAmount(event.currentTarget.value)}
            value={amount}
          />
          <TextAreaInput
            error={fieldError(waive.result, 'reason')}
            id="billing-waive-reason"
            label={t('Reason')}
            maxLength={500}
            onChange={(event) => setReason(event.currentTarget.value)}
            required
            value={reason}
          />
          {waive.result && !waive.result.ok ? (
            <ActionResult result={waive.result} />
          ) : null}
          <div className="flex justify-end gap-space-3">
            <Button
              disabled={waive.pending}
              onClick={() => setWaiveOpen(false)}
              variant="secondary"
            >
              {t('Close')}
            </Button>
            <Button loading={waive.pending} type="submit">
              {t('Apply Waiver')}
            </Button>
          </div>
        </form>
      </Dialog>
      <ConfirmDialog
        actionLabel={t('Cancel Bill')}
        description={t(
          'Cancel {title} for {unitLabel} {unit}? The bill total is reversed in the ledger.',
          {
            title: bill.title,
            unitLabel: bill.unit_label,
            unit: bill.unit_number,
          },
        )}
        error={
          cancel.result && !cancel.result.ok
            ? translateFeedback(cancel.result.message)
            : undefined
        }
        id="billing-cancel"
        loading={cancel.pending}
        onConfirm={(value) =>
          cancel.run(
            {
              billId: bill.id,
              amountRupees: '',
              reason: value ?? '',
              cancel: 'true',
              expectedOutstandingPaise: String(bill.outstanding_paise),
              clientRequestId: requestId,
            },
            () => {
              setCancelOpen(false);
              setRequestId(crypto.randomUUID());
            },
          )
        }
        onOpenChange={setCancelOpen}
        open={cancelOpen}
        requiresReason
        title={t('Cancel Bill')}
      />
    </Card>
  );
}
