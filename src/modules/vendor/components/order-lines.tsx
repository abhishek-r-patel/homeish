// Edit fixed line sets, confirm them and keep receipt evidence beside each line.
'use client';
import { Button } from '@/components/ui/button';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { SelectInput } from '@/components/ui/select-input';
import { AmountInput, TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import {
  vendorOrderLinesConfirmInputSchema,
  vendorOrderLinesSaveInputSchema,
} from '@/modules/vendor/schemas/order-evidence';
import type { VendorWorkOrder } from '@/modules/vendor/schemas/register-read-models';
import { useId, useState } from 'react';
import { useVendorPresentation } from './presentation';
import { MoreForm, text } from './register-shared';
import type { VendorActions } from './shared';
import { readRupees } from './workspace-forms';

type DraftLine = {
  kind: 'goods' | 'service';
  description: string;
  unit: string;
  quantity: string;
  amount: string;
};

function blankLine(): DraftLine {
  return { kind: 'goods', description: '', unit: '', quantity: '', amount: '' };
}

function OrderLineEditor({
  order,
  actions,
}: {
  order: VendorWorkOrder;
  actions: VendorActions;
}) {
  const { t } = useVendorPresentation();
  const id = useId();
  const [lines, setLines] = useState<DraftLine[]>(
    order.order_lines.length
      ? order.order_lines.map((line) => ({
          kind: line.kind,
          description: line.description,
          unit: line.unit,
          quantity: String(line.quantity_thousandths),
          amount: (line.amount_paise / 100).toFixed(2),
        }))
      : [blankLine()],
  );
  const setLine = (index: number, patch: Partial<DraftLine>) =>
    setLines((current) =>
      current.map((line, itemIndex) =>
        itemIndex === index ? { ...line, ...patch } : line,
      ),
    );
  return (
    <ModuleActionForm
      action={actions.saveOrderLines}
      idempotent
      submitLabel={t('Save Order Lines')}
      input={(form, clientRequestId) =>
        vendorOrderLinesSaveInputSchema.parse({
          workOrderId: order.id,
          lineSetId: order.line_set_id,
          orderValuePaise: order.value_paise,
          expectedOrderVersion: order.version,
          expectedLineRevision: order.line_set_revision,
          reason: text(form, 'reason'),
          clientRequestId,
          lines: lines.map((line, index) => ({
            kind: line.kind,
            description: text(form, `line-${index}-description`),
            unit: text(form, `line-${index}-unit`),
            quantityThousandths: Number(text(form, `line-${index}-quantity`)),
            amountPaise: readRupees(
              form,
              `line-${index}-amount`,
              `lines.${index}.amountPaise`,
            ),
          })),
        })
      }
    >
      {lines.map((line, index) => (
        <div
          className="grid gap-space-3 rounded-md border border-rule p-space-3"
          key={index}
        >
          <SelectInput
            id={`${id}-${index}-kind`}
            name={`line-${index}-kind`}
            label={t('Line Type')}
            options={[
              { value: 'goods', label: t('Goods') },
              { value: 'service', label: t('Service') },
            ]}
            value={line.kind}
            onChange={(event) =>
              setLine(index, {
                kind: event.currentTarget.value as DraftLine['kind'],
              })
            }
          />
          <TextInput
            id={`${id}-${index}-description`}
            name={`line-${index}-description`}
            label={t('Description')}
            required
            value={line.description}
            onChange={(event) =>
              setLine(index, { description: event.currentTarget.value })
            }
          />
          <TextInput
            id={`${id}-${index}-unit`}
            name={`line-${index}-unit`}
            label={t('Unit')}
            required
            value={line.unit}
            onChange={(event) =>
              setLine(index, { unit: event.currentTarget.value })
            }
          />
          <TextInput
            id={`${id}-${index}-quantity`}
            name={`line-${index}-quantity`}
            label={t('Quantity (thousandths)')}
            inputMode="numeric"
            required
            value={line.quantity}
            onChange={(event) =>
              setLine(index, { quantity: event.currentTarget.value })
            }
          />
          <AmountInput
            id={`${id}-${index}-amount`}
            name={`line-${index}-amount`}
            label={t('Inclusive Amount')}
            required
            value={line.amount}
            onChange={(event) =>
              setLine(index, { amount: event.currentTarget.value })
            }
          />
        </div>
      ))}
      <div className="flex flex-wrap gap-space-2">
        <Button
          disabled={lines.length >= 200}
          onClick={() => setLines((current) => [...current, blankLine()])}
          type="button"
          variant="secondary"
        >
          {t('Add Line')}
        </Button>
        <Button
          disabled={lines.length <= 1}
          onClick={() => setLines((current) => current.slice(0, -1))}
          type="button"
          variant="secondary"
        >
          {t('Remove Last Line')}
        </Button>
      </div>
      <TextAreaInput
        id={`${id}-reason`}
        name="reason"
        label={t('Reason for This Breakdown (Optional)')}
        maxLength={500}
      />
    </ModuleActionForm>
  );
}

export function VendorOrderLines({
  order,
  canManage,
  actions,
}: {
  order: VendorWorkOrder;
  canManage: boolean;
  actions: VendorActions;
}) {
  const { t, money } = useVendorPresentation();
  return (
    <div className="grid gap-space-2 border-t border-rule pt-space-3">
      <div className="flex flex-wrap justify-between gap-space-2">
        <strong>{t('Order Evidence')}</strong>
        <span className="text-caption text-ink-muted">
          {t(
            order.itemisation_state === 'legacy_unitemised'
              ? 'Legacy evidence unavailable'
              : order.itemisation_state === 'draft'
                ? 'Draft line set'
                : 'Confirmed line set',
          )}
        </span>
      </div>
      {order.order_lines.length ? (
        <ul className="grid gap-space-2">
          {order.order_lines.map((line) => (
            <li
              className="rounded-md bg-surface-sunken p-space-3"
              key={line.id}
            >
              <strong>
                {line.description} · {money(line.amount_paise)}
              </strong>
              <p className="text-caption text-ink-muted">
                {line.kind === 'goods' ? t('Goods') : t('Service')} ·{' '}
                {line.quantity_thousandths / 1000} {line.unit} ·{' '}
                {t(
                  'Accepted {accepted}, rejected {rejected}, pending {pending}',
                  {
                    accepted: line.accepted_thousandths / 1000,
                    rejected: line.rejected_thousandths / 1000,
                    pending: line.pending_thousandths / 1000,
                  },
                )}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-caption text-ink-muted">
          {t(
            order.itemisation_state === 'legacy_unitemised'
              ? 'This old order has not been itemised. Receipt is unknown.'
              : 'No draft lines have been saved yet.',
          )}
        </p>
      )}
      {canManage && order.itemisation_state !== 'confirmed' ? (
        <MoreForm label={t('Edit and Confirm Order Lines')}>
          <OrderLineEditor order={order} actions={actions} />
          {order.itemisation_state === 'draft' ? (
            <div className="mt-space-3">
              <ModuleActionForm
                action={actions.confirmOrderLines}
                submitLabel={t('Confirm Fixed Lines')}
                input={() =>
                  vendorOrderLinesConfirmInputSchema.parse({
                    lineSetId: order.line_set_id,
                    expectedOrderVersion: order.version,
                    expectedLineRevision: order.line_set_revision,
                  })
                }
              >
                {null}
              </ModuleActionForm>
            </div>
          ) : null}
        </MoreForm>
      ) : null}
    </div>
  );
}
