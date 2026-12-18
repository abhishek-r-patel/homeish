// Render expense settings and closed-period forms.
'use client';

import { useUiTranslator } from '@/components/ui/language';
import { useId } from 'react';
import { SelectInput } from '@/components/ui/select-input';
import { AmountInput, TextAreaInput } from '@/components/ui/specialized-inputs';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { saveExpenseSettingsAction } from '@/modules/expense/actions/account-actions';
import {
  closeExpenseMonthAction,
  reopenExpenseMonthAction,
} from '@/modules/expense/actions/period-actions';
import { ExpenseWorkspace } from '@/modules/expense/schemas/book-read-validation';
import { rupeesFromPaise } from '@/modules/billing/schemas/validation';

export function ExpenseSettingsForm({
  workspace,
  action = saveExpenseSettingsAction,
}: {
  workspace: Pick<
    ExpenseWorkspace,
    'settings' | 'accounts' | 'billing_enabled'
  > & {
    settingsAccess?: Readonly<Record<string, boolean>>;
  };
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const { settings } = workspace;
  const settingsAccess = workspace.settingsAccess ?? {
    approval_threshold_paise: true,
    billing_income_account_id: true,
  };
  return (
    <ModuleActionForm
      action={action}
      submitLabel={t('Save Account Settings')}
      input={(data) => ({
        thresholdRupees: data.get('thresholdRupees'),
        billingIncomeAccountId: data.get('billingIncomeAccountId') || null,
        expectedUpdatedAt: settings.updated_at,
      })}
    >
      {settingsAccess.approval_threshold_paise ? (
        <AmountInput
          id={`${id}-threshold`}
          label={t('Approval Threshold')}
          name="thresholdRupees"
          required
          defaultValue={rupeesFromPaise(settings.approval_threshold_paise)}
          helpText={t(
            'Expenses above this amount need approval from a committee member who did not record them.',
          )}
        />
      ) : (
        <input
          name="thresholdRupees"
          type="hidden"
          value={rupeesFromPaise(settings.approval_threshold_paise)}
        />
      )}
      {settingsAccess.billing_income_account_id ? (
        <SelectInput
          id={`${id}-billing`}
          label={t('Account for Billing Collections')}
          name="billingIncomeAccountId"
          defaultValue={settings.billing_income_account_id ?? ''}
          options={[
            { value: '', label: t('Do Not Post Billing Collections') },
            ...workspace.accounts
              .filter((account) => account.active)
              .map((account) => ({ value: account.id, label: account.name })),
          ]}
          helpText={
            workspace.billing_enabled
              ? t('Confirmed billing payments from now on post here as income.')
              : t('Billing is not enabled for this society.')
          }
        />
      ) : (
        <input
          name="billingIncomeAccountId"
          type="hidden"
          value={settings.billing_income_account_id ?? ''}
        />
      )}
    </ModuleActionForm>
  );
}

export function ExpenseMonthCloseForm({
  month,
  action = closeExpenseMonthAction,
}: {
  month: string;
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={action}
      idempotent
      submitLabel={t('Close Month')}
      confirmMessage={t(
        'Close this month? No entries can be added or reversed in it until an administrator reopens it.',
      )}
      confirmVariant="primary"
      input={(data) => ({
        month,
        explanation: data.get('explanation') ?? '',
      })}
    >
      <TextAreaInput
        label={t('Explanation for Unresolved Differences (if any)')}
        name="explanation"
        maxLength={1000}
        id={`${id}-explanation`}
      />
    </ModuleActionForm>
  );
}

export function ExpenseMonthReopenForm({
  month,
  action = reopenExpenseMonthAction,
}: {
  month: string;
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={action}
      submitLabel={t('Reopen Month')}
      input={(data) => ({ month, reason: data.get('reason') })}
    >
      <TextAreaInput
        id={`${id}-reason`}
        label={t('Reason for Reopening')}
        name="reason"
        required
        maxLength={1000}
      />
    </ModuleActionForm>
  );
}
