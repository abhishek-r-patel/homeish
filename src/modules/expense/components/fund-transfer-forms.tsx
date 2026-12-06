// Render fund transfer rules, transfers and reversals.
'use client';

import { useId } from 'react';
import {
  recordExpenseFundTransferAction,
  reverseExpenseFundTransferAction,
  saveExpenseFundTransferRuleAction,
} from '@/modules/expense/actions/fund-actions';
import { ExpenseFund } from '@/modules/expense/schemas/fund-activity-validation';
import {
  ExpenseFundTransfer,
  ExpenseFundTransferRule,
} from '@/modules/expense/schemas/fund-transfer-validation';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { TextInput } from '@/components/ui/text-input';
import { CheckboxInput } from '@/components/ui/choice-controls';
import { AmountInput, TextAreaInput } from '@/components/ui/specialized-inputs';
import { useUiTranslator } from '@/components/ui/language';
import { SelectInput } from '@/components/ui/select-input';

export function ExpenseFundTransferRuleForm({
  funds,
  rule,
  action = saveExpenseFundTransferRuleAction,
}: {
  funds: readonly ExpenseFund[];
  rule?: ExpenseFundTransferRule;
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={action}
      submitLabel={rule ? t('Save Transfer Pair') : t('Add Transfer Pair')}
      input={(data) => ({
        ruleId: rule?.id ?? null,
        fromFundId: rule?.from_fund_id ?? data.get('fromFundId'),
        toFundId: rule?.to_fund_id ?? data.get('toFundId'),
        active: data.get('active') === 'on',
        expectedUpdatedAt: rule?.updated_at ?? null,
      })}
    >
      {rule ? (
        <p>
          {rule.from_fund_name} → {rule.to_fund_name}
        </p>
      ) : (
        <div className="grid gap-space-3 medium:grid-cols-2">
          <SelectInput
            id={`${id}-from`}
            label={t('Source Fund')}
            name="fromFundId"
            required
            options={funds
              .filter((fund) => fund.active)
              .map((fund) => ({ value: fund.id, label: fund.name }))}
          />
          <SelectInput
            id={`${id}-to`}
            label={t('Target Fund')}
            name="toFundId"
            required
            options={funds
              .filter((fund) => fund.active)
              .map((fund) => ({ value: fund.id, label: fund.name }))}
          />
        </div>
      )}
      <CheckboxInput
        id={`${id}-active`}
        label={t('Active Pair')}
        name="active"
        defaultChecked={rule?.active ?? true}
      />
    </ModuleActionForm>
  );
}

export function ExpenseFundTransferForm({
  rules,
  today,
  action = recordExpenseFundTransferAction,
}: {
  rules: readonly ExpenseFundTransferRule[];
  today: string;
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const activeRules = rules.filter((rule) => rule.active);
  return (
    <ModuleActionForm
      action={action}
      idempotent
      submitLabel={t('Transfer Allocation')}
      input={(data) => {
        const rule = activeRules.find(
          (candidate) => candidate.id === data.get('ruleId'),
        );
        if (!rule) throw new Error('Choose an active transfer pair.');
        return {
          fromFundId: rule.from_fund_id,
          toFundId: rule.to_fund_id,
          transferOn: data.get('transferOn'),
          amountRupees: data.get('amountRupees'),
          reason: data.get('reason'),
          decisionReference: data.get('decisionReference'),
        };
      }}
    >
      <SelectInput
        id={`${id}-rule`}
        label={t('Fund Pair')}
        name="ruleId"
        required
        options={activeRules.map((rule) => ({
          value: rule.id,
          label: `${rule.from_fund_name} → ${rule.to_fund_name}`,
        }))}
      />
      <TextInput
        id={`${id}-date`}
        label={t('Transfer Date')}
        name="transferOn"
        type="date"
        required
        max={today}
        defaultValue={today}
      />
      <AmountInput
        id={`${id}-amount`}
        label={t('Amount')}
        name="amountRupees"
        required
      />
      <TextAreaInput
        id={`${id}-reason`}
        label={t('Reason')}
        name="reason"
        required
        maxLength={1000}
      />
      <TextInput
        id={`${id}-reference`}
        label={t('Decision Reference')}
        name="decisionReference"
        required
        maxLength={120}
      />
    </ModuleActionForm>
  );
}

export function ExpenseFundTransferReverseForm({
  transfer,
  today,
  action = reverseExpenseFundTransferAction,
}: {
  transfer: ExpenseFundTransfer;
  today: string;
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={action}
      idempotent
      submitLabel={t('Reverse Allocation Transfer')}
      input={(data) => ({
        transferId: transfer.id,
        reverseOn: data.get('reverseOn'),
        reason: data.get('reason'),
      })}
    >
      <TextInput
        id={`${id}-date`}
        label={t('Reversal Date')}
        name="reverseOn"
        type="date"
        required
        max={today}
        min={transfer.transfer_on}
        defaultValue={today}
      />
      <TextAreaInput
        id={`${id}-reason`}
        label={t('Reason')}
        name="reason"
        required
        maxLength={1000}
      />
    </ModuleActionForm>
  );
}
