// Render P42.5 budget-change cancellation and display settings.
'use client';

import { useId } from 'react';
import {
  saveExpenseBudgetSettingsAction,
  voidExpenseBudgetChangeAction,
} from '@/modules/expense/actions/budget-actions';
import { useUiTranslator } from '@/components/ui/language';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { SelectInput } from '@/components/ui/select-input';
import { ExpenseBudget } from '@/modules/expense/schemas/budget-read-validation';

export function ExpenseBudgetChangeVoidForm({
  workspace,
  changeId,
  action = voidExpenseBudgetChangeAction,
}: {
  workspace: ExpenseBudget;
  changeId: string;
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const budget = workspace.budget;
  if (!budget || budget.status !== 'approved') return null;
  return (
    <ModuleActionForm
      action={action}
      idempotent
      submitLabel={t('Cancel Change')}
      confirmMessage={t(
        'Cancel this change? It stays in history. Both halves of a move are cancelled together.',
      )}
      confirmReason={{
        field: 'reason',
        label: t('Reason'),
        maxLength: 500,
      }}
      input={(data) => ({
        changeId,
        reason: data.get('reason'),
        expectedVersion: budget.version,
      })}
    >
      {null}
    </ModuleActionForm>
  );
}

export function ExpenseBudgetSettingsForm({
  workspace,
  action = saveExpenseBudgetSettingsAction,
}: {
  workspace: ExpenseBudget & {
    settingsAccess?: Readonly<Record<string, boolean>>;
  };
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const settingsAccess = workspace.settingsAccess ?? {
    budget_forecast_method: true,
    budget_resident_summary: true,
  };
  return (
    <ModuleActionForm
      action={action}
      submitLabel={t('Save Budget Settings')}
      input={(data) => ({
        forecastMethod: data.get('forecastMethod'),
        watchPercent: workspace.settings.budget_watch_percent,
        residentSummary: data.get('residentSummary') === 'on',
        expectedUpdatedAt: workspace.settings.updated_at,
      })}
    >
      {settingsAccess.budget_forecast_method ? (
        <SelectInput
          id={`${id}-forecast`}
          name="forecastMethod"
          label={t('Cash-flow Forecast')}
          defaultValue={workspace.settings.budget_forecast_method}
          options={[
            { value: 'budget', label: t('Budget') },
            { value: 'average_3_months', label: t('Average of Last 3 Months') },
            { value: 'none', label: t('No Forecast') },
          ]}
        />
      ) : (
        <input
          name="forecastMethod"
          type="hidden"
          value={workspace.settings.budget_forecast_method}
        />
      )}
      {settingsAccess.budget_resident_summary ? (
        <label className="flex min-h-12 items-center gap-space-3">
          <input
            type="checkbox"
            name="residentSummary"
            defaultChecked={workspace.settings.budget_resident_summary}
          />
          {t('Share Budget Summary with Residents')}
        </label>
      ) : workspace.settings.budget_resident_summary ? (
        <input name="residentSummary" type="hidden" value="on" />
      ) : null}
    </ModuleActionForm>
  );
}
