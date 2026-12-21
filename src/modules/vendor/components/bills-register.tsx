// Record vendor bills and link or unlink cash-book payments.
'use client';
import { StatusChip } from '@/components/ui/data-display';
import { EmptyState } from '@/components/ui/feedback';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { AmountInput, TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import {
  vendorBillCancelInputSchema,
  vendorBillInputSchema,
  vendorBillPaymentLinkInputSchema,
  vendorBillPaymentUnlinkInputSchema,
} from '@/modules/vendor/schemas/register-inputs';
import type {
  VendorBill,
  VendorBills,
  VendorWorkOrders,
} from '@/modules/vendor/schemas/register-read-models';
import { paiseToRupeesInput } from '@/modules/vendor/server/presentation';
import { useId } from 'react';
import { useVendorPresentation } from './presentation';
import {
  MoreForm,
  RegisterError,
  Row,
  Section,
  VENDOR_REGISTER_ANCHORS,
  text,
  type RegisterLoad,
  type VendorOption,
} from './register-shared';
import type { VendorActions } from './shared';
import { readRupees } from './workspace-forms';
import { VendorInvoiceSplits } from './invoice-splits';
import type { VendorWorkOrder } from '@/modules/vendor/schemas/register-read-models';
import type { VendorInvoiceReview } from '@/modules/vendor/schemas/invoice-match';

function BillForm({
  bill,
  vendors,
  vendorId,
  today,
  actions,
}: {
  bill?: VendorBill;
  vendors?: VendorOption[];
  vendorId?: string;
  today: string;
  actions: VendorActions;
}) {
  const { t } = useVendorPresentation();
  const id = useId();
  const pickVendor = !bill && !vendorId;
  return (
    <ModuleActionForm
      action={actions.saveBill}
      idempotent={!bill}
      submitLabel={t(bill ? 'Save Bill' : 'Add Bill')}
      input={(form, clientRequestId) =>
        vendorBillInputSchema.parse({
          billId: bill?.id ?? null,
          vendorId: bill?.vendor_id ?? vendorId ?? text(form, 'vendorId'),
          invoiceNumber: text(form, 'invoiceNumber'),
          invoiceDate: text(form, 'invoiceDate'),
          amountPaise: readRupees(form, 'amount', 'amountPaise'),
          expectedVersion: bill?.version ?? null,
          clientRequestId,
        })
      }
    >
      {pickVendor ? (
        <SelectInput
          id={`${id}-vendor`}
          name="vendorId"
          label={t('Vendor')}
          required
          defaultValue=""
          options={[
            { value: '', label: t('Choose a Vendor') },
            ...(vendors ?? []).map((vendor) => ({
              value: vendor.id,
              label: vendor.name,
            })),
          ]}
        />
      ) : null}
      <TextInput
        id={`${id}-number`}
        name="invoiceNumber"
        label={t('Invoice Number')}
        required
        maxLength={60}
        defaultValue={bill?.invoice_number ?? ''}
        autoComplete="off"
      />
      <TextInput
        id={`${id}-date`}
        name="invoiceDate"
        type="date"
        label={t('Invoice Date')}
        required
        defaultValue={bill?.invoice_date ?? today}
      />
      <AmountInput
        id={`${id}-amount`}
        name="amount"
        label={t('Amount')}
        required
        defaultValue={bill ? paiseToRupeesInput(bill.amount_paise) : ''}
      />
    </ModuleActionForm>
  );
}

function BillLinkForm({
  bill,
  entries,
  actions,
}: {
  bill: VendorBill;
  entries: VendorBills['linkable_entries'];
  actions: VendorActions;
}) {
  const { t, money, date } = useVendorPresentation();
  const id = useId();
  return (
    <ModuleActionForm
      action={actions.linkBillPayment}
      idempotent
      submitLabel={t('Link Payment')}
      input={(form, clientRequestId) =>
        vendorBillPaymentLinkInputSchema.parse({
          billId: bill.id,
          entryId: text(form, 'entryId'),
          amountPaise: readRupees(form, 'amount', 'amountPaise'),
          clientRequestId,
        })
      }
    >
      <SelectInput
        id={`${id}-entry`}
        name="entryId"
        label={t('Cash-book Payment')}
        required
        options={entries.map((entry) => ({
          value: entry.id,
          label: `${date(entry.entry_date)} · ${entry.payee ?? t('No Payee')} · ${t('{amount} Not Yet Linked', { amount: money(entry.unlinked_paise) })}`,
        }))}
      />
      <AmountInput
        id={`${id}-amount`}
        name="amount"
        label={t('Amount to Link')}
        helpText={t('Up to the bill balance and the unlinked amount.')}
        required
        defaultValue={paiseToRupeesInput(bill.outstanding_paise)}
      />
    </ModuleActionForm>
  );
}

function BillItem({
  bill,
  data,
  scoped,
  actions,
  workOrders,
  invoiceReview,
}: {
  bill: VendorBill;
  data: VendorBills;
  scoped: boolean;
  actions: VendorActions;
  workOrders: VendorWorkOrder[];
  invoiceReview: VendorInvoiceReview;
}) {
  const { t, money, date } = useVendorPresentation();
  const id = useId();
  const cancelled = bill.cancelled_at !== null;
  const editable = data.can_manage && !cancelled && bill.paid_paise === 0;
  return (
    <Row>
      <div className="flex flex-wrap items-center gap-space-2">
        <p className="text-body-strong">
          {scoped ? null : `${bill.vendor_name} · `}
          {bill.invoice_number}
        </p>
        {cancelled ? (
          <StatusChip status="vendor_bill.cancelled" />
        ) : (
          <>
            <StatusChip status={`vendor_bill.${bill.payment_status}`} />
            {bill.due_state ? (
              <StatusChip status={`vendor_bill.${bill.due_state}`} />
            ) : null}
          </>
        )}
      </div>
      <p className="text-body">
        {t('{amount} · invoice {date} · due {due}', {
          amount: money(bill.amount_paise),
          date: date(bill.invoice_date),
          due: date(bill.due_date),
        })}
      </p>
      {cancelled ? (
        <p className="text-caption text-ink-muted">
          {t('Cancelled: {reason}', { reason: bill.cancel_reason ?? '' })}
        </p>
      ) : (
        <p className="text-caption">
          {t('Paid {paid} · Outstanding {outstanding}', {
            paid: money(bill.paid_paise),
            outstanding: money(bill.outstanding_paise),
          })}
        </p>
      )}
      {bill.payments.length > 0 ? (
        <ul className="grid gap-space-2">
          {bill.payments.map((payment) => (
            <li
              key={payment.id}
              className="grid gap-space-1 border-l-2 border-rule pl-space-3 text-caption"
            >
              <span>
                {date(payment.entry_date)} · {payment.payee ?? t('No payee')} ·{' '}
                {money(payment.amount_paise)}
                {payment.reference ? ` · ${payment.reference}` : ''}
              </span>
              {payment.unlinked_at ? (
                <span className="text-ink-muted">
                  {t('Unlinked – not counted')}
                  {payment.unlink_reason ? `: ${payment.unlink_reason}` : ''}
                </span>
              ) : !payment.counting ? (
                <span className="text-ink-muted">
                  {t('Reversed – not counted')}
                </span>
              ) : data.can_manage ? (
                <MoreForm label={t('Unlink Payment')}>
                  <ModuleActionForm
                    action={actions.unlinkBillPayment}
                    submitLabel={t('Unlink Payment')}
                    input={(form) =>
                      vendorBillPaymentUnlinkInputSchema.parse({
                        paymentId: payment.id,
                        reason: text(form, 'reason'),
                      })
                    }
                  >
                    <TextAreaInput
                      id={`${id}-${payment.id}-reason`}
                      name="reason"
                      label={t('Reason for Unlinking')}
                      helpText={t('This reason is recorded in the audit log.')}
                      required
                      maxLength={500}
                    />
                  </ModuleActionForm>
                </MoreForm>
              ) : null}
              <VendorInvoiceSplits
                bill={bill}
                workOrders={workOrders}
                review={invoiceReview}
                actions={actions}
              />
            </li>
          ))}
        </ul>
      ) : null}
      {data.can_manage && !cancelled && bill.outstanding_paise > 0 ? (
        data.linkable_entries.length > 0 ? (
          <MoreForm label={t('Link a Payment')}>
            <BillLinkForm
              bill={bill}
              entries={data.linkable_entries}
              actions={actions}
            />
          </MoreForm>
        ) : (
          <p className="text-caption text-ink-muted">
            {t('No unlinked cash-book payments to link.')}
          </p>
        )
      ) : null}
      {editable ? (
        <>
          <MoreForm label={t('Edit Bill')}>
            <BillForm bill={bill} today={data.today} actions={actions} />
          </MoreForm>
          <MoreForm label={t('Cancel Bill')}>
            <ModuleActionForm
              action={actions.cancelBill}
              submitLabel={t('Cancel Bill')}
              confirmMessage={t(
                'Cancel this bill? It stays in the register with the reason.',
              )}
              confirmReason={{
                field: 'reason',
                helpText: t('This reason is recorded in the audit log.'),
                label: t('Reason for Cancelling'),
                maxLength: 500,
              }}
              input={(form) =>
                vendorBillCancelInputSchema.parse({
                  billId: bill.id,
                  reason: text(form, 'reason'),
                  expectedVersion: bill.version,
                })
              }
            >
              {null}
            </ModuleActionForm>
          </MoreForm>
        </>
      ) : null}
    </Row>
  );
}

export function BillsView({
  load,
  vendors,
  vendorId,
  actions,
  workOrders,
  invoiceReview,
}: {
  load: RegisterLoad<VendorBills>;
  vendors?: VendorOption[];
  vendorId?: string;
  actions: VendorActions;
  workOrders: RegisterLoad<VendorWorkOrders>;
  invoiceReview: RegisterLoad<VendorInvoiceReview>;
}) {
  const { t } = useVendorPresentation();
  const title = t('Bills owed');
  return (
    <Section id={VENDOR_REGISTER_ANCHORS.bills}>
      {!load.ok ? (
        <RegisterError title={title} load={load} />
      ) : (
        <Card
          title={title}
          description={t(
            'Paid status comes only from linked cash-book payments.',
          )}
        >
          <div className="grid gap-space-4">
            {load.data.bills.length === 0 ? (
              <EmptyState
                title={t('No Bills Recorded')}
                description={t(
                  load.data.can_manage
                    ? 'Add a vendor bill below to track what is owed.'
                    : 'An admin records vendor bills.',
                )}
              />
            ) : (
              <ul className="grid gap-space-3">
                {load.data.bills.map((bill) => (
                  <BillItem
                    key={bill.id}
                    bill={bill}
                    data={load.data}
                    scoped={Boolean(vendorId)}
                    actions={actions}
                    workOrders={
                      workOrders.ok ? workOrders.data.work_orders : []
                    }
                    invoiceReview={
                      invoiceReview.ok
                        ? invoiceReview.data
                        : { can_manage: false, splits: [], reviews: [] }
                    }
                  />
                ))}
              </ul>
            )}
            {load.data.can_manage ? (
              <MoreForm label={t('Add a Bill')}>
                <BillForm
                  vendors={vendors}
                  vendorId={vendorId}
                  today={load.data.today}
                  actions={actions}
                />
              </MoreForm>
            ) : null}
          </div>
        </Card>
      )}
    </Section>
  );
}

/** Groups the register reads a page needs so pages pass one prop. */
