// Track non-ledger payment plans without changing bill balances.
'use client';

import {
  cancelBillingPaymentPlanAction,
  saveBillingPaymentPlanAction,
} from '@/app/(admin)/admin/billing/actions';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-time-inputs';
import { ConfirmDialog } from '@/components/ui/dialog';
import { useUiTranslator } from '@/components/ui/language';
import { Card } from '@/components/ui/record-display';
import { SelectInput, type SelectOption } from '@/components/ui/select-input';
import { AmountInput, TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import { rupeesFromPaise } from '@/lib/money';
import type {
  BillingPaymentPlan,
  BillingPaymentPlanBillOption,
} from '@/modules/billing/schemas/recovery-validation';
import { useState, type FormEvent } from 'react';
import { ActionResult, useBillingAction } from './action-state';
import { billingDate, billingMoney } from './presentation';
function paymentPlanInput(
  plan: BillingPaymentPlan,
  fields: {
    downPaymentRupees: string;
    installmentCount: string;
    firstDueDate: string;
    remarks: string;
  },
) {
  return {
    id: plan.id,
    billIds: plan.bills.map((bill) => bill.bill_id),
    ...fields,
  };
}

function PaymentPlanRow({
  canManage,
  plan,
}: {
  canManage: boolean;
  plan: BillingPaymentPlan;
}) {
  const { locale, translate: t, translateFeedback } = useUiTranslator();
  const save = useBillingAction(saveBillingPaymentPlanAction);
  const cancel = useBillingAction(cancelBillingPaymentPlanAction);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [downPaymentRupees, setDownPaymentRupees] = useState(
    rupeesFromPaise(plan.down_payment_paise),
  );
  const [installmentCount, setInstallmentCount] = useState(
    String(plan.installment_count),
  );
  const [firstDueDate, setFirstDueDate] = useState(plan.first_due_date);
  const [remarks, setRemarks] = useState(plan.remarks ?? '');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save.run({
      id: plan.id,
      input: JSON.stringify(
        paymentPlanInput(plan, {
          downPaymentRupees,
          installmentCount,
          firstDueDate,
          remarks,
        }),
      ),
    });
  }

  return (
    <Card
      description={t('Plan date: {date}', {
        date: billingDate(plan.plan_date, locale),
      })}
      title={`${plan.unit_number} · ${t('Payment plan')}`}
    >
      <div className="grid gap-space-4">
        <p className="text-body">
          {t('Plan balance snapshot: {amount}', {
            amount: billingMoney(plan.total_paise, locale),
          })}
        </p>
        <p className="text-body">
          {t('Confirmed payments since plan date: {amount}', {
            amount: billingMoney(plan.progress_paise, locale),
          })}
        </p>
        <p className="text-body text-ink-muted">
          {t('Down payment: {amount} · confirmed: {paid}', {
            amount: billingMoney(plan.down_payment_paise, locale),
            paid: billingMoney(plan.down_payment_paid_paise, locale),
          })}
        </p>
        <p className="text-body text-ink-muted">
          {t('Monthly installment: {amount} · final: {finalAmount}', {
            amount: billingMoney(plan.installment_paise, locale),
            finalAmount: billingMoney(plan.final_installment_paise, locale),
          })}
        </p>
        <p className="text-body text-ink-muted">
          {t('Confirmed toward installments: {amount}', {
            amount: billingMoney(plan.installments_paid_paise, locale),
          })}
        </p>
        <ul className="grid gap-space-2">
          {plan.bills.map((bill) => (
            <li
              className="flex flex-wrap justify-between gap-space-2 border-b border-rule py-space-2 text-body"
              key={bill.bill_id}
            >
              <span>
                {bill.title} · {billingDate(bill.due_date, locale)}
              </span>
              <span className="tabular-nums">
                {billingMoney(bill.snapshot_remaining_paise, locale)}
              </span>
            </li>
          ))}
        </ul>
        {plan.status === 'cancelled' ? (
          <div className="grid gap-space-1">
            <p className="text-body-strong">{t('Cancelled')}</p>
            <p className="text-body text-ink-muted">
              {t('Cancellation reason: {reason}', {
                reason: plan.cancel_reason ?? '',
              })}
            </p>
          </div>
        ) : null}
        {canManage && plan.status === 'active' ? (
          <>
            <form className="grid gap-space-4" onSubmit={submit}>
              <AmountInput
                id={`plan-${plan.id}-down-payment`}
                label={t('Down payment')}
                onChange={(event) =>
                  setDownPaymentRupees(event.currentTarget.value)
                }
                required
                value={downPaymentRupees}
              />
              <TextInput
                id={`plan-${plan.id}-installments`}
                label={t('Number of installments')}
                min={1}
                onChange={(event) =>
                  setInstallmentCount(event.currentTarget.value)
                }
                required
                type="number"
                value={installmentCount}
              />
              <DatePicker
                id={`plan-${plan.id}-first-due`}
                label={t('First installment date')}
                min={plan.plan_date}
                onChange={setFirstDueDate}
                required
                value={firstDueDate}
              />
              <TextAreaInput
                id={`plan-${plan.id}-remarks`}
                label={t('Remarks (optional)')}
                maxLength={500}
                onChange={(event) => setRemarks(event.currentTarget.value)}
                value={remarks}
              />
              <ActionResult result={save.result} />
              <Button loading={save.pending} type="submit">
                {t('Save payment-plan terms')}
              </Button>
            </form>
            <Button
              onClick={() => {
                cancel.reset();
                setCancelOpen(true);
              }}
              variant="destructive"
            >
              {t('Cancel payment plan')}
            </Button>
            <ConfirmDialog
              actionLabel={t('Cancel payment plan')}
              description={t(
                'This keeps the plan history and releases its bills for a replacement plan.',
              )}
              error={
                cancel.result && !cancel.result.ok
                  ? translateFeedback(cancel.result.message)
                  : undefined
              }
              id={`plan-${plan.id}-cancel`}
              loading={cancel.pending}
              onConfirm={(reason) =>
                cancel.run(
                  {
                    id: plan.id,
                    input: JSON.stringify({
                      planId: plan.id,
                      reason: reason ?? '',
                    }),
                  },
                  () => setCancelOpen(false),
                )
              }
              onOpenChange={setCancelOpen}
              open={cancelOpen}
              requiresReason
              title={t('Cancel payment plan')}
            />
            {cancel.result?.ok ? <ActionResult result={cancel.result} /> : null}
          </>
        ) : null}
      </div>
    </Card>
  );
}

function PaymentPlanCreateForm({
  bills,
  today,
}: {
  bills: BillingPaymentPlanBillOption[];
  today: string;
}) {
  const { locale, translate: t } = useUiTranslator();
  const save = useBillingAction(saveBillingPaymentPlanAction);
  const units = Array.from(
    new Map(
      bills.map((bill) => [
        bill.unit_id,
        { id: bill.unit_id, number: bill.unit_number },
      ]),
    ).values(),
  );
  const [unitId, setUnitId] = useState(units[0]?.id ?? '');
  const [selectedBillIds, setSelectedBillIds] = useState<string[]>([]);
  const [downPaymentRupees, setDownPaymentRupees] = useState('0');
  const [installmentCount, setInstallmentCount] = useState('12');
  const [firstDueDate, setFirstDueDate] = useState(today);
  const [remarks, setRemarks] = useState('');
  const currentUnitId = units.some((unit) => unit.id === unitId)
    ? unitId
    : (units[0]?.id ?? '');
  const unitBills = bills.filter((bill) => bill.unit_id === currentUnitId);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save.run(
      {
        id: '',
        input: JSON.stringify({
          id: null,
          billIds: selectedBillIds,
          downPaymentRupees,
          installmentCount,
          firstDueDate,
          remarks,
        }),
      },
      () => {
        setSelectedBillIds([]);
        setRemarks('');
      },
    );
  }

  if (bills.length === 0) {
    return (
      <Card title={t('Create payment plan')}>
        <p className="text-body text-ink-muted">
          {t('There are no open bills available to add to a new plan.')}
        </p>
      </Card>
    );
  }

  const unitOptions: SelectOption[] = units.map((unit) => ({
    value: unit.id,
    label: unit.number,
  }));

  return (
    <Card
      description={t(
        'Plans track selected open bills and do not change the ledger.',
      )}
      title={t('Create payment plan')}
    >
      <form className="grid gap-space-4" onSubmit={submit}>
        <SelectInput
          id="plan-unit"
          label={t('Unit')}
          onChange={(event) => {
            setUnitId(event.currentTarget.value);
            setSelectedBillIds([]);
          }}
          options={unitOptions}
          required
          value={currentUnitId}
        />
        <fieldset className="grid gap-space-2">
          <legend className="text-body-strong">{t('Open bills')}</legend>
          <p className="text-caption text-ink-muted">
            {t('Select one or more bills from this unit.')}
          </p>
          {unitBills.map((bill) => (
            <label
              className="flex min-h-12 items-center gap-space-3 border-b border-rule py-space-2 text-body"
              key={bill.id}
            >
              <input
                checked={selectedBillIds.includes(bill.id)}
                className="size-5 accent-brand"
                onChange={(event) => {
                  const checked = event.currentTarget.checked;
                  setSelectedBillIds((current) =>
                    checked
                      ? [...current, bill.id]
                      : current.filter((id) => id !== bill.id),
                  );
                }}
                type="checkbox"
              />
              <span className="flex-1">
                {bill.title} · {billingDate(bill.due_date, locale)}
              </span>
              <span className="tabular-nums">
                {billingMoney(bill.outstanding_paise, locale)}
              </span>
            </label>
          ))}
        </fieldset>
        <AmountInput
          id="plan-create-down-payment"
          label={t('Down payment')}
          onChange={(event) => setDownPaymentRupees(event.currentTarget.value)}
          required
          value={downPaymentRupees}
        />
        <TextInput
          id="plan-create-installments"
          label={t('Number of installments')}
          min={1}
          onChange={(event) => setInstallmentCount(event.currentTarget.value)}
          required
          type="number"
          value={installmentCount}
        />
        <DatePicker
          id="plan-create-first-due"
          label={t('First installment date')}
          min={today}
          onChange={setFirstDueDate}
          required
          value={firstDueDate}
        />
        <TextAreaInput
          id="plan-create-remarks"
          label={t('Remarks (optional)')}
          maxLength={500}
          onChange={(event) => setRemarks(event.currentTarget.value)}
          value={remarks}
        />
        <ActionResult result={save.result} />
        <Button
          disabled={selectedBillIds.length === 0}
          loading={save.pending}
          type="submit"
        >
          {t('Create payment plan')}
        </Button>
      </form>
    </Card>
  );
}

export function PaymentPlansPanel({
  bills,
  canManage,
  plans,
  today,
}: {
  bills: BillingPaymentPlanBillOption[];
  canManage: boolean;
  plans: BillingPaymentPlan[];
  today: string;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <div className="grid gap-space-5">
      {canManage ? <PaymentPlanCreateForm bills={bills} today={today} /> : null}
      <Card
        description={t(
          'Progress counts confirmed payments dated on or after the plan date. Current ledger due remains authoritative.',
        )}
        title={t('Payment plans')}
      >
        {plans.length ? (
          <div className="grid gap-space-4">
            {plans.map((plan) => (
              <PaymentPlanRow canManage={canManage} key={plan.id} plan={plan} />
            ))}
          </div>
        ) : (
          <p className="text-body text-ink-muted">
            {t('No payment plans have been created.')}
          </p>
        )}
      </Card>
    </div>
  );
}
