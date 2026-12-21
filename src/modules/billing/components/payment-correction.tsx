// Preview and confirm one append-only correction without editing the receipt.
'use client';

import {
  correctBillingPaymentAction,
  previewBillingPaymentCorrectionAction,
} from '@/app/(admin)/admin/billing/actions';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-time-inputs';
import { Banner } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import { SelectInput } from '@/components/ui/select-input';
import { AmountInput, TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import type { BillingPaymentCorrectionPreview } from '@/modules/billing/schemas/payment-validation';
import type { PaymentTrace } from '@/modules/billing/server/payment-trace';
import { useState } from 'react';
import {
  ActionResult,
  useBillingAction,
  useBillingFieldError,
} from './action-state';
import { billingMoney } from './presentation';

type Unit = { id: string; number: string };

export function PaymentCorrection({
  today,
  trace,
  units,
}: {
  today: string;
  trace: PaymentTrace;
  units: readonly Unit[];
}) {
  const { locale, translate: t } = useUiTranslator();
  const fieldError = useBillingFieldError();
  const previewAction = useBillingAction<BillingPaymentCorrectionPreview>(
    previewBillingPaymentCorrectionAction,
  );
  const correction = useBillingAction(correctBillingPaymentAction);
  const [unitId, setUnitId] = useState(trace.unit_id);
  const [amount, setAmount] = useState(
    (trace.payment.amount_paise / 100).toFixed(2),
  );
  const [effectiveOn, setEffectiveOn] = useState(today);
  const [reason, setReason] = useState('');
  const [evidenceReference, setEvidenceReference] = useState('');
  const [requestId] = useState(() => crypto.randomUUID());
  const preview = previewAction.result?.ok
    ? previewAction.result.data
    : undefined;
  const disabled = trace.payment.status !== 'confirmed';
  return (
    <div className="grid gap-space-4">
      <p className="text-caption text-ink-muted">
        {t(
          'The original receipt and proof stay unchanged. A fresh preview must be clear before the linked reversal and replacement can be saved.',
        )}
      </p>
      <div className="grid gap-space-3 sm:grid-cols-3">
        <SelectInput
          id={`correction-unit-${trace.payment_id}`}
          label={t('Correct Unit')}
          onChange={(event) => {
            setUnitId(event.currentTarget.value);
            previewAction.reset();
          }}
          options={units.map((unit) => ({
            label: unit.number,
            value: unit.id,
          }))}
          value={unitId}
        />
        <AmountInput
          error={fieldError(previewAction.result, 'replacementAmountRupees')}
          id={`correction-amount-${trace.payment_id}`}
          label={t('Correct Amount')}
          onChange={(event) => {
            setAmount(event.currentTarget.value);
            previewAction.reset();
          }}
          value={amount}
        />
        <DatePicker
          id={`correction-date-${trace.payment_id}`}
          label={t('Effective Date')}
          max={today}
          onChange={(value) => {
            setEffectiveOn(value);
            previewAction.reset();
          }}
          value={effectiveOn}
        />
      </div>
      <Button
        disabled={disabled || previewAction.pending}
        loading={previewAction.pending}
        onClick={() =>
          previewAction.run({
            input: JSON.stringify({
              paymentId: trace.payment_id,
              replacementUnitId: unitId,
              replacementAmountRupees: amount,
              effectiveOn,
              clientRequestId: requestId,
            }),
          })
        }
        variant="secondary"
      >
        {t('Preview Correction')}
      </Button>
      <ActionResult result={previewAction.result} />
      {preview ? (
        <div className="grid gap-space-3">
          {preview.blockers.length ? (
            <Banner title={t('Correction Blocked')} tone="warning">
              {preview.blockers.map((blocker) => t(blocker)).join(' · ')}
            </Banner>
          ) : (
            <>
              <dl className="grid gap-space-2 sm:grid-cols-3">
                <div>
                  <dt className="text-caption text-ink-muted">
                    {t('Original Receipt')}
                  </dt>
                  <dd>{billingMoney(preview.original_amount_paise, locale)}</dd>
                </div>
                <div>
                  <dt className="text-caption text-ink-muted">
                    {t('Reverse Allocations')}
                  </dt>
                  <dd>{billingMoney(preview.allocated_paise, locale)}</dd>
                </div>
                <div>
                  <dt className="text-caption text-ink-muted">
                    {t('Replacement Receipt')}
                  </dt>
                  <dd>
                    {billingMoney(preview.replacement_amount_paise, locale)}
                  </dd>
                </div>
              </dl>
              <TextAreaInput
                error={fieldError(correction.result, 'reason')}
                id={`correction-reason-${trace.payment_id}`}
                label={t('Reason')}
                maxLength={1000}
                onChange={(event) => setReason(event.currentTarget.value)}
                required
                value={reason}
              />
              <TextInput
                error={fieldError(correction.result, 'evidenceReference')}
                id={`correction-evidence-${trace.payment_id}`}
                label={t('Private Evidence Reference')}
                maxLength={200}
                onChange={(event) =>
                  setEvidenceReference(event.currentTarget.value)
                }
                required
                value={evidenceReference}
              />
              <Button
                loading={correction.pending}
                onClick={() =>
                  correction.run({
                    input: JSON.stringify({
                      paymentId: trace.payment_id,
                      replacementUnitId: unitId,
                      replacementAmountRupees: amount,
                      effectiveOn,
                      reason,
                      evidenceReference,
                      previewHash: preview.preview_hash,
                      clientRequestId: requestId,
                    }),
                  })
                }
              >
                {t('Confirm Payment Correction')}
              </Button>
              <ActionResult result={correction.result} />
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
