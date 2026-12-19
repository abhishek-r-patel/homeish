// Render P42.5 budget approval, discard and change forms.
'use client';

import { useId, useState } from 'react';
import {
  approveExpenseBudgetAction,
  discardExpenseBudgetAction,
  recordExpenseBudgetChangeAction,
  recordMaintenanceScenarioApprovalAction,
} from '@/modules/expense/actions/budget-actions';
import { useUiTranslator } from '@/components/ui/language';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { SelectInput } from '@/components/ui/select-input';
import { AmountInput, TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import { EXPENSE_BUDGET_MONTHS } from '@/modules/expense/schemas/budget-common-validation';
import { ExpenseBudget } from '@/modules/expense/schemas/budget-read-validation';
import { incomeSourceLabel } from '@/modules/expense/server/export-format';

function approvalLink(value: string) {
  const [kind, id] = value.split(':');
  return {
    approvalMeetingId: kind === 'meeting' ? id : null,
    approvalDocumentId: kind === 'document' ? id : null,
  };
}

function headKey(head: {
  category_id: string | null;
  income_type: string | null;
}) {
  return head.category_id
    ? `category:${head.category_id}`
    : `income:${head.income_type}`;
}

function headIds(value: string) {
  const [kind, id] = value.split(':');
  return {
    categoryId: kind === 'category' ? id : null,
    incomeType: kind === 'income' ? id : null,
  };
}

function ApprovalFields({
  id,
  today,
  choices,
}: {
  id: string;
  today: string;
  choices: ExpenseBudget['approval_choices'];
}) {
  const { translate: t } = useUiTranslator();
  return (
    <>
      <SelectInput
        id={`${id}-body`}
        name="approvedBody"
        label={t('Approved By')}
        required
        defaultValue="committee"
        options={[
          { value: 'committee', label: t('Committee') },
          { value: 'general_body', label: t('General Body') },
        ]}
      />
      <TextInput
        id={`${id}-date`}
        name="approvedOn"
        label={t('Approval Date')}
        type="date"
        max={today}
        required
        defaultValue={today}
      />
      <SelectInput
        id={`${id}-source`}
        name="approvalSource"
        label={t('Meeting or Document (Optional)')}
        options={[
          { value: '', label: t('No Linked Approval Record') },
          ...choices.meetings.map((meeting) => ({
            value: `meeting:${meeting.id}`,
            label: `${t('Meeting')}: ${meeting.label}`,
          })),
          ...choices.documents.map((document) => ({
            value: `document:${document.id}`,
            label: `${t('Document')}: ${document.label}`,
          })),
        ]}
      />
      <TextAreaInput
        id={`${id}-note`}
        name="approvalNote"
        label={t('Approval Note (Optional)')}
        maxLength={500}
      />
    </>
  );
}

export function ExpenseBudgetApprovalForm({
  workspace,
  action = approveExpenseBudgetAction,
}: {
  workspace: ExpenseBudget;
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const budget = workspace.budget;
  if (!budget || budget.status !== 'draft') return null;
  return (
    <ModuleActionForm
      action={action}
      idempotent
      confirmMessage={t(
        'Approve this budget? The original figures will be locked and later corrections must be recorded as changes.',
      )}
      submitLabel={t('Approve Budget')}
      confirmVariant="primary"
      input={(data) => ({
        budgetId: budget.id,
        approvedBody: data.get('approvedBody'),
        approvedOn: data.get('approvedOn'),
        ...approvalLink(String(data.get('approvalSource') ?? '')),
        approvalNote: data.get('approvalNote') ?? '',
        expectedVersion: budget.version,
      })}
    >
      <p className="text-caption text-ink-muted">
        {t(
          'Homeish records the approval details. It does not verify the approval or approve spending.',
        )}
      </p>
      <ApprovalFields
        id={id}
        today={workspace.today}
        choices={workspace.approval_choices}
      />
    </ModuleActionForm>
  );
}

export function MaintenanceScenarioApprovalForm({
  versionId,
  today,
  action = recordMaintenanceScenarioApprovalAction,
}: {
  versionId: string;
  today: string;
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={action}
      idempotent
      confirmMessage={t(
        'Record this outside approval? This freezes the comparison but does not transfer rates or create bills.',
      )}
      confirmVariant="primary"
      input={(data) => ({
        versionId,
        approvedOn: data.get('approvedOn'),
        reference: data.get('reference'),
      })}
      submitLabel={t('Record Approval')}
    >
      <TextInput
        id={`${id}-approval-date`}
        name="approvedOn"
        label={t('Actual Approval Date')}
        type="date"
        max={today}
        required
        defaultValue={today}
      />
      <TextInput
        id={`${id}-approval-reference`}
        name="reference"
        label={t('Outside Approval Reference')}
        maxLength={200}
        required
      />
    </ModuleActionForm>
  );
}

export function ExpenseBudgetDiscardForm({
  workspace,
  action = discardExpenseBudgetAction,
}: {
  workspace: ExpenseBudget;
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const budget = workspace.budget;
  if (!budget || budget.status !== 'draft') return null;
  return (
    <ModuleActionForm
      action={action}
      idempotent
      submitLabel={t('Discard Draft')}
      confirmMessage={t(
        'Discard this draft? The record and reason stay in history.',
      )}
      confirmReason={{
        field: 'reason',
        label: t('Reason'),
        maxLength: 500,
      }}
      input={(data) => ({
        budgetId: budget.id,
        reason: data.get('reason'),
        expectedVersion: budget.version,
      })}
    >
      {null}
    </ModuleActionForm>
  );
}

export function ExpenseBudgetChangeForm({
  workspace,
  action = recordExpenseBudgetChangeAction,
}: {
  workspace: ExpenseBudget;
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const [kind, setKind] = useState('increase');
  const budget = workspace.budget;
  if (!budget || budget.status !== 'approved') return null;
  const heads = workspace.current_plan.map((head) => ({
    value: headKey(head),
    label: head.income_type
      ? t(incomeSourceLabel(head.income_type))
      : head.name,
  }));
  return (
    <ModuleActionForm
      action={action}
      idempotent
      submitLabel={t('Record Change')}
      input={(data) => {
        const source = headIds(String(data.get('head')));
        const destination = headIds(String(data.get('toHead') ?? ''));
        return {
          budgetId: budget.id,
          changeKind: data.get('changeKind'),
          ...source,
          toCategoryId: destination.categoryId,
          toIncomeType: destination.incomeType,
          amountRupees: data.get('amountRupees'),
          effectiveMonth: data.get('effectiveMonth'),
          reason: data.get('reason'),
          approvedBody: data.get('approvedBody'),
          approvedOn: data.get('approvedOn'),
          ...approvalLink(String(data.get('approvalSource') ?? '')),
          approvalNote: data.get('approvalNote') ?? '',
          expectedVersion: budget.version,
        };
      }}
    >
      <SelectInput
        id={`${id}-kind`}
        name="changeKind"
        label={t('Change')}
        value={kind}
        onChange={(event) => setKind(event.currentTarget.value)}
        options={[
          { value: 'increase', label: t('Increase') },
          { value: 'decrease', label: t('Decrease') },
          { value: 'move', label: t('Move Between Heads') },
        ]}
      />
      <SelectInput
        id={`${id}-head`}
        name="head"
        label={t('Budget Head')}
        required
        options={heads}
      />
      {kind === 'move' ? (
        <SelectInput
          id={`${id}-to-head`}
          name="toHead"
          label={t('Move To')}
          required
          options={heads}
        />
      ) : null}
      <AmountInput
        id={`${id}-amount`}
        name="amountRupees"
        label={t('Amount')}
        required
      />
      <SelectInput
        id={`${id}-month`}
        name="effectiveMonth"
        label={t('Starts In')}
        required
        defaultValue="1"
        options={EXPENSE_BUDGET_MONTHS.map((month, index) => ({
          value: String(index + 1),
          label: t(month),
        }))}
      />
      <TextAreaInput
        id={`${id}-reason`}
        name="reason"
        label={t('Reason')}
        required
        maxLength={500}
      />
      <ApprovalFields
        id={id}
        today={workspace.today}
        choices={workspace.approval_choices}
      />
    </ModuleActionForm>
  );
}
