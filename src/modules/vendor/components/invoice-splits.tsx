// Preview and save complete invoice allocations, keeping payment matching unchanged.
'use client';
import { Banner } from '@/components/ui/feedback';
import { Button } from '@/components/ui/button';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { SelectInput } from '@/components/ui/select-input';
import { AmountInput, TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import {
  vendorInvoiceDifferenceResolveInputSchema,
  vendorInvoiceSplitPreviewInputSchema,
  vendorInvoiceSplitResultSchema,
  vendorInvoiceSplitSaveInputSchema,
  type VendorInvoiceReview,
} from '@/modules/vendor/schemas/invoice-match';
import type {
  VendorBill,
  VendorWorkOrder,
} from '@/modules/vendor/schemas/register-read-models';
import {
  paiseToRupeesInput,
  rupeesToPaise,
} from '@/modules/vendor/server/presentation';
import { useId, useState } from 'react';
import { useVendorPresentation } from './presentation';
import { MoreForm, text } from './register-shared';
import type { VendorActions } from './shared';

type AllocationDraft = {
  kind: 'order_line' | 'non_order';
  lineId: string;
  description: string;
  quantity: string;
  amount: string;
};

function draft(): AllocationDraft {
  return {
    kind: 'order_line',
    lineId: '',
    description: '',
    quantity: '',
    amount: '',
  };
}

function InvoiceSplitForm({
  bill,
  workOrders,
  review,
  actions,
}: {
  bill: VendorBill;
  workOrders: VendorWorkOrder[];
  review: VendorInvoiceReview;
  actions: VendorActions;
}) {
  const { t } = useVendorPresentation();
  const id = useId();
  const availableLines = workOrders.flatMap((order) =>
    order.itemisation_state === 'confirmed' &&
    order.vendor_id === bill.vendor_id
      ? order.order_lines.map((line) => ({ order, line }))
      : [],
  );
  const currentSplit = review.splits.find(
    (split) => split.bill_id === bill.id && split.is_current,
  );
  const [allocations, setAllocations] = useState<AllocationDraft[]>(
    currentSplit
      ? currentSplit.allocations.map((allocation) => ({
          kind: allocation.kind,
          lineId: allocation.line_id ?? '',
          description: allocation.description,
          quantity: allocation.quantity_thousandths?.toString() ?? '',
          amount: paiseToRupeesInput(allocation.amount_paise),
        }))
      : [draft()],
  );
  const [preview, setPreview] = useState<ReturnType<
    typeof vendorInvoiceSplitResultSchema.parse
  > | null>(null);
  const [previewedSignature, setPreviewedSignature] = useState('');
  const signature = JSON.stringify(allocations);
  const setAllocation = (index: number, patch: Partial<AllocationDraft>) =>
    setAllocations((current) =>
      current.map((allocation, itemIndex) =>
        itemIndex === index ? { ...allocation, ...patch } : allocation,
      ),
    );
  const payload = () => {
    return vendorInvoiceSplitPreviewInputSchema.parse({
      billId: bill.id,
      expectedBillVersion: bill.version,
      allocations: allocations.map((allocation) => {
        const amount = rupeesToPaise(allocation.amount);
        if (allocation.kind === 'non_order') {
          return {
            kind: 'non_order' as const,
            description: allocation.description,
            amountPaise: amount,
          };
        }
        const source = availableLines.find(
          ({ line }) => line.id === allocation.lineId,
        );
        if (!source) throw new Error('Choose an order line.');
        return {
          kind: 'order_line' as const,
          lineId: allocation.lineId,
          quantityThousandths: Number(allocation.quantity),
          amountPaise: amount,
          expectedOrderVersion: source.order.version,
          expectedLineRevision: source.order.line_set_revision,
        };
      }),
    });
  };
  return (
    <div className="grid gap-space-4">
      <ModuleActionForm
        action={actions.previewInvoiceSplit}
        refresh={false}
        submitLabel={t('Preview Complete Split')}
        input={payload}
        onSaved={(data) => {
          setPreview(vendorInvoiceSplitResultSchema.parse(data));
          setPreviewedSignature(signature);
        }}
      >
        {allocations.map((allocation, index) => (
          <div
            className="grid gap-space-3 rounded-md border border-rule p-space-3"
            key={index}
          >
            <SelectInput
              id={`${id}-${index}-kind`}
              name={`kind-${index}`}
              label={t('Allocation Type')}
              options={[
                { value: 'order_line', label: t('Order Line') },
                { value: 'non_order', label: t('Non-order Amount') },
              ]}
              value={allocation.kind}
              onChange={(event) =>
                setAllocation(index, {
                  kind: event.currentTarget.value as AllocationDraft['kind'],
                })
              }
            />
            {allocation.kind === 'order_line' ? (
              <>
                <SelectInput
                  id={`${id}-${index}-line`}
                  name={`line-${index}`}
                  label={t('Confirmed Order Line')}
                  options={[
                    { value: '', label: t('Choose an Order Line') },
                    ...availableLines.map(({ order, line }) => ({
                      value: line.id,
                      label: `${order.number} · ${line.description}`,
                    })),
                  ]}
                  value={allocation.lineId}
                  onChange={(event) =>
                    setAllocation(index, { lineId: event.currentTarget.value })
                  }
                  required
                />
                <TextInput
                  id={`${id}-${index}-quantity`}
                  name={`quantity-${index}`}
                  label={t('Billed Quantity (thousandths)')}
                  inputMode="numeric"
                  value={allocation.quantity}
                  onChange={(event) =>
                    setAllocation(index, {
                      quantity: event.currentTarget.value,
                    })
                  }
                  required
                />
              </>
            ) : (
              <TextAreaInput
                id={`${id}-${index}-description`}
                name={`description-${index}`}
                label={t('What the Non-order Portion Covers')}
                maxLength={500}
                value={allocation.description}
                onChange={(event) =>
                  setAllocation(index, {
                    description: event.currentTarget.value,
                  })
                }
                required
              />
            )}
            <AmountInput
              id={`${id}-${index}-amount`}
              name={`amount-${index}`}
              label={t('Allocated Amount')}
              value={allocation.amount}
              onChange={(event) =>
                setAllocation(index, { amount: event.currentTarget.value })
              }
              required
            />
          </div>
        ))}
        <div className="flex flex-wrap gap-space-2">
          <Button
            type="button"
            variant="secondary"
            disabled={allocations.length >= 100}
            onClick={() => setAllocations((current) => [...current, draft()])}
          >
            {t('Add Allocation')}
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={allocations.length <= 1}
            onClick={() => setAllocations((current) => current.slice(0, -1))}
          >
            {t('Remove Last Allocation')}
          </Button>
        </div>
      </ModuleActionForm>
      {preview ? (
        <Banner
          title={
            preview.has_differences
              ? t('Split Has Differences')
              : t('Split Matches Current Evidence')
          }
          tone={preview.has_differences ? 'warning' : 'info'}
        >
          <p>
            {t('{allocated} allocated of {bill}', {
              allocated: paiseToRupeesInput(preview.allocated_paise),
              bill: paiseToRupeesInput(preview.bill_amount_paise),
            })}
          </p>
          <ul className="list-disc pl-space-5">
            {preview.bill_flags.map((flag) => (
              <li key={flag}>{t(flag)}</li>
            ))}
            {preview.allocations.flatMap((allocation, index) =>
              allocation.flags.map((flag) => (
                <li key={`${index}-${flag}`}>
                  {allocation.description}: {t(flag)}
                </li>
              )),
            )}
          </ul>
        </Banner>
      ) : null}
      <ModuleActionForm
        action={actions.saveInvoiceSplit}
        submitDisabled={!preview || previewedSignature !== signature}
        submitLabel={t('Save Previewed Split')}
        idempotent
        input={(_, clientRequestId) =>
          vendorInvoiceSplitSaveInputSchema.parse({
            ...payload(),
            replacesSetId: currentSplit?.id ?? null,
            clientRequestId,
          })
        }
      >
        <p className="text-caption text-ink-muted">
          {t('Save is enabled only for the current unchanged preview.')}
        </p>
      </ModuleActionForm>
    </div>
  );
}

export function VendorInvoiceSplits({
  bill,
  workOrders,
  review,
  actions,
}: {
  bill: VendorBill;
  workOrders: VendorWorkOrder[];
  review: VendorInvoiceReview;
  actions: VendorActions;
}) {
  const { t, money } = useVendorPresentation();
  const current = review.splits.find(
    (split) => split.bill_id === bill.id && split.is_current,
  );
  const latestReview = current
    ? [...review.reviews]
        .filter((item) => item.split_set_id === current.id)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
    : undefined;
  const openDifference =
    current?.has_differences && latestReview?.is_current !== true;
  return (
    <div className="grid gap-space-3 border-t border-rule pt-space-3">
      <strong>{t('Order-to-Invoice Check')}</strong>
      {current ? (
        <div className="rounded-md bg-surface-sunken p-space-3">
          <p>
            {t('Revision {revision} · {amount}', {
              revision: current.revision,
              amount: money(current.total_paise),
            })}
          </p>
          <ul className="mt-space-2 grid gap-space-1 text-caption">
            {current.allocations.map((allocation) => (
              <li key={allocation.id}>
                {allocation.description} · {money(allocation.amount_paise)}
              </li>
            ))}
          </ul>
          {openDifference ? (
            <Banner title={t('Difference Remains Open')} tone="warning">
              {t(
                'Payment can still be linked. Explain this difference separately with evidence.',
              )}
            </Banner>
          ) : null}
          {openDifference && review.can_manage ? (
            <ModuleActionForm
              action={actions.resolveInvoiceDifference}
              idempotent
              submitLabel={t('Document Difference Resolution')}
              input={(form, clientRequestId) =>
                vendorInvoiceDifferenceResolveInputSchema.parse({
                  billId: bill.id,
                  splitSetId: current.id,
                  reason: text(form, 'reason'),
                  evidenceReference: text(form, 'evidence'),
                  clientRequestId,
                })
              }
            >
              <TextAreaInput
                id={`review-reason-${bill.id}`}
                name="reason"
                label={t('Resolution Reason')}
                minLength={5}
                maxLength={1000}
                required
              />
              <TextInput
                id={`review-evidence-${bill.id}`}
                name="evidence"
                label={t('Evidence Reference')}
                maxLength={200}
                required
              />
            </ModuleActionForm>
          ) : null}
        </div>
      ) : (
        <p className="text-caption text-ink-muted">
          {t('This bill has no allocation yet. Payment matching is unchanged.')}
        </p>
      )}
      {review.can_manage && bill.cancelled_at === null ? (
        <MoreForm
          label={t(current ? 'Revise Invoice Split' : 'Allocate Invoice')}
        >
          <InvoiceSplitForm
            bill={bill}
            workOrders={workOrders}
            review={review}
            actions={actions}
          />
        </MoreForm>
      ) : null}
    </div>
  );
}
