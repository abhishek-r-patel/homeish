// Record goods receipt corrections and independently reviewed service evidence.
'use client';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { SelectInput } from '@/components/ui/select-input';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import { vendorReceiptInputSchema } from '@/modules/vendor/schemas/receipt-evidence';
import {
  vendorServiceReceiptReviewInputSchema,
  vendorServiceReceiptSubmitInputSchema,
} from '@/modules/vendor/schemas/service-receipts';
import type { VendorWorkOrder } from '@/modules/vendor/schemas/register-read-models';
import { useId } from 'react';
import { useVendorPresentation } from './presentation';
import { MoreForm, text } from './register-shared';
import type { VendorActions } from './shared';

type ReceiptEvent = {
  id: string;
  status?: string;
  event_kind?: string;
  summary?: string;
  evidence_reference?: string | null;
  reason?: string | null;
  recorded_at?: string;
  submitted_at?: string;
};

function eventsFor(line: VendorWorkOrder['order_lines'][number]) {
  return line.receipt_events as ReceiptEvent[];
}

export function VendorReceiptHistory({
  order,
  canManage,
  actions,
}: {
  order: VendorWorkOrder;
  canManage: boolean;
  actions: VendorActions;
}) {
  const { t } = useVendorPresentation();
  const id = useId();
  if (order.itemisation_state !== 'confirmed') return null;
  return (
    <div className="grid gap-space-3 border-t border-rule pt-space-3">
      <h3 className="text-body-strong">{t('Receipt History')}</h3>
      {order.order_lines.map((line) => {
        const events = eventsFor(line);
        return (
          <div className="grid gap-space-2" key={line.id}>
            <strong>{line.description}</strong>
            {events.length ? (
              <ul className="grid gap-space-2">
                {events.map((event) => (
                  <li
                    className="rounded-md border border-rule p-space-3 text-caption"
                    key={event.id}
                  >
                    <strong>
                      {t(
                        event.event_kind ??
                          (event.status === 'pending'
                            ? 'Service evidence pending'
                            : `Service evidence ${event.status}`),
                      )}
                    </strong>
                    {event.summary ? <p>{event.summary}</p> : null}
                    {event.reason ? <p>{event.reason}</p> : null}
                    {event.evidence_reference ? (
                      <p>{event.evidence_reference}</p>
                    ) : null}
                    {canManage &&
                    line.kind === 'service' &&
                    event.status === 'pending' ? (
                      <ModuleActionForm
                        action={actions.reviewServiceReceipt}
                        submitLabel={t('Review Service Evidence')}
                        input={(form) =>
                          vendorServiceReceiptReviewInputSchema.parse({
                            eventId: event.id,
                            decision: text(form, 'decision'),
                            reason: text(form, 'reason'),
                          })
                        }
                      >
                        <SelectInput
                          id={`${id}-${event.id}-decision`}
                          name="decision"
                          label={t('Decision')}
                          options={[
                            { value: 'accepted', label: t('Accept') },
                            { value: 'rejected', label: t('Reject') },
                          ]}
                          required
                        />
                        <TextAreaInput
                          id={`${id}-${event.id}-reason`}
                          name="reason"
                          label={t('Rejection Reason (Optional for Accept)')}
                          maxLength={500}
                        />
                      </ModuleActionForm>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-caption text-ink-muted">
                {t('No receipt evidence has been recorded.')}
              </p>
            )}
            {canManage ? (
              line.kind === 'goods' ? (
                <div className="grid gap-space-2">
                  <MoreForm label={t('Record Goods Receipt')}>
                    <ModuleActionForm
                      action={actions.recordReceipt}
                      idempotent
                      submitLabel={t('Record Delivery')}
                      input={(form, clientRequestId) => {
                        const accepted = Number(text(form, 'accepted'));
                        const rejected = Number(text(form, 'rejected'));
                        return vendorReceiptInputSchema.parse({
                          lineId: line.id,
                          eventKind: 'goods_delivery',
                          parentEventId: null,
                          reversalOfEventId: null,
                          deliveredThousandths: accepted + rejected,
                          acceptedThousandths: accepted,
                          rejectedThousandths: rejected,
                          returnedThousandths: 0,
                          reason: text(form, 'reason'),
                          evidenceReference: text(form, 'evidence'),
                          clientRequestId,
                        });
                      }}
                    >
                      <TextInput
                        id={`${id}-${line.id}-accepted`}
                        name="accepted"
                        label={t('Accepted Quantity (thousandths)')}
                        inputMode="numeric"
                        required
                      />
                      <TextInput
                        id={`${id}-${line.id}-rejected`}
                        name="rejected"
                        label={t('Rejected Quantity (thousandths)')}
                        inputMode="numeric"
                        required
                      />
                      <TextAreaInput
                        id={`${id}-${line.id}-reason`}
                        name="reason"
                        label={t('Reason (Required for Rejects)')}
                        maxLength={500}
                      />
                      <TextInput
                        id={`${id}-${line.id}-evidence`}
                        name="evidence"
                        label={t('Evidence Reference')}
                        maxLength={200}
                      />
                    </ModuleActionForm>
                  </MoreForm>
                  {events.some(
                    (event) => event.event_kind === 'goods_delivery',
                  ) ? (
                    <MoreForm label={t('Record Goods Return')}>
                      <ModuleActionForm
                        action={actions.recordReceipt}
                        idempotent
                        submitLabel={t('Record Return')}
                        input={(form, clientRequestId) =>
                          vendorReceiptInputSchema.parse({
                            lineId: line.id,
                            eventKind: 'goods_return',
                            parentEventId: text(form, 'parentEventId'),
                            reversalOfEventId: null,
                            deliveredThousandths: 0,
                            acceptedThousandths: 0,
                            rejectedThousandths: 0,
                            returnedThousandths: Number(text(form, 'returned')),
                            reason: text(form, 'reason'),
                            evidenceReference: text(form, 'evidence'),
                            clientRequestId,
                          })
                        }
                      >
                        <SelectInput
                          id={`${id}-${line.id}-return-source`}
                          name="parentEventId"
                          label={t('Accepted Delivery')}
                          options={events
                            .filter(
                              (event) => event.event_kind === 'goods_delivery',
                            )
                            .map((event) => ({
                              value: event.id,
                              label: event.evidence_reference ?? event.id,
                            }))}
                          required
                        />
                        <TextInput
                          id={`${id}-${line.id}-returned`}
                          name="returned"
                          label={t('Returned Quantity (thousandths)')}
                          inputMode="numeric"
                          required
                        />
                        <TextAreaInput
                          id={`${id}-${line.id}-return-reason`}
                          name="reason"
                          label={t('Return Reason')}
                          minLength={5}
                          maxLength={500}
                          required
                        />
                        <TextInput
                          id={`${id}-${line.id}-return-evidence`}
                          name="evidence"
                          label={t('Return Evidence Reference')}
                          maxLength={200}
                          required
                        />
                      </ModuleActionForm>
                    </MoreForm>
                  ) : null}
                  {events.some((event) => event.event_kind !== 'reversal') ? (
                    <MoreForm label={t('Correct a Receipt Entry')}>
                      <ModuleActionForm
                        action={actions.recordReceipt}
                        idempotent
                        submitLabel={t('Append Reversal')}
                        input={(form, clientRequestId) =>
                          vendorReceiptInputSchema.parse({
                            lineId: line.id,
                            eventKind: 'reversal',
                            parentEventId: null,
                            reversalOfEventId: text(form, 'eventId'),
                            deliveredThousandths: 0,
                            acceptedThousandths: 0,
                            rejectedThousandths: 0,
                            returnedThousandths: 0,
                            reason: text(form, 'reason'),
                            evidenceReference: null,
                            clientRequestId,
                          })
                        }
                      >
                        <SelectInput
                          id={`${id}-${line.id}-reversal-event`}
                          name="eventId"
                          label={t('Receipt Entry to Reverse')}
                          options={events
                            .filter((event) => event.event_kind !== 'reversal')
                            .map((event) => ({
                              value: event.id,
                              label: event.event_kind ?? event.id,
                            }))}
                          required
                        />
                        <TextAreaInput
                          id={`${id}-${line.id}-reversal-reason`}
                          name="reason"
                          label={t('Correction Reason')}
                          minLength={5}
                          maxLength={500}
                          required
                        />
                      </ModuleActionForm>
                    </MoreForm>
                  ) : null}
                </div>
              ) : (
                <MoreForm label={t('Submit Service Evidence')}>
                  <ModuleActionForm
                    action={actions.submitServiceReceipt}
                    idempotent
                    submitLabel={t('Submit for Independent Review')}
                    input={(form, clientRequestId) =>
                      vendorServiceReceiptSubmitInputSchema.parse({
                        lineId: line.id,
                        submittedThousandths: Number(text(form, 'quantity')),
                        evidenceReference: text(form, 'evidence'),
                        summary: text(form, 'summary'),
                        clientRequestId,
                      })
                    }
                  >
                    <TextInput
                      id={`${id}-${line.id}-quantity`}
                      name="quantity"
                      label={t('Accepted Milestone Quantity (thousandths)')}
                      inputMode="numeric"
                      required
                    />
                    <TextInput
                      id={`${id}-${line.id}-evidence`}
                      name="evidence"
                      label={t('Evidence Reference')}
                      maxLength={200}
                      required
                    />
                    <TextAreaInput
                      id={`${id}-${line.id}-summary`}
                      name="summary"
                      label={t('Milestone Summary')}
                      maxLength={1000}
                      required
                    />
                  </ModuleActionForm>
                </MoreForm>
              )
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
