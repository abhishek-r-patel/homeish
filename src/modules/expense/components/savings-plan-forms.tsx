// Render P42 savings initiatives and status changes.
'use client';

import { useId } from 'react';
import {
  changeExpenseSavingsStatusAction,
  saveExpenseSavingsAction,
} from '@/modules/expense/actions/reporting-actions';
import { useUiTranslator } from '@/components/ui/language';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { SelectInput } from '@/components/ui/select-input';
import { AmountInput, TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import { rupeesFromPaise } from '@/modules/billing/schemas/validation';
import {
  ExpenseSavings,
  ExpenseSavingsDetail,
} from '@/modules/expense/schemas/vendor-savings-validation';

const KINDS = [
  ['renegotiation', 'Renegotiation'],
  ['energy_saving', 'Energy saving'],
  ['reduced_consumption', 'Reduced consumption'],
  ['vendor_change', 'Vendor change'],
  ['process_change', 'Process change'],
  ['other', 'Other'],
] as const;
const STATUSES = [
  ['idea', 'Idea'],
  ['approved', 'Approved'],
  ['implementing', 'Implementing'],
  ['realised', 'Realised'],
  ['dropped', 'Dropped'],
] as const;

export function ExpenseSavingsForm({
  workspace,
  initiative,
  action = saveExpenseSavingsAction,
}: {
  workspace: ExpenseSavings;
  initiative?: ExpenseSavings['initiatives'][number];
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={action}
      idempotent
      submitLabel={
        initiative ? t('Save Initiative') : t('Add Savings Initiative')
      }
      input={(data) => ({
        initiativeId: initiative?.id ?? null,
        title: data.get('title'),
        description: data.get('description'),
        kind: data.get('kind'),
        ownerUserId: data.get('ownerUserId') || null,
        categoryId: data.get('categoryId') || null,
        vendorId: data.get('vendorId') || null,
        baselineAnnualRupees: data.get('baselineAnnualRupees'),
        expectedAnnualRupees: data.get('expectedAnnualRupees'),
        expectedVersion: initiative?.version ?? null,
      })}
    >
      <TextInput
        id={`${id}-title`}
        name="title"
        label={t('Initiative Title')}
        maxLength={120}
        required
        defaultValue={initiative?.title}
      />
      <TextAreaInput
        id={`${id}-description`}
        name="description"
        label={t('Description')}
        maxLength={4000}
        required
        defaultValue={initiative?.description}
      />
      <SelectInput
        id={`${id}-kind`}
        name="kind"
        label={t('Saving Type')}
        required
        defaultValue={initiative?.kind ?? 'renegotiation'}
        options={KINDS.map(([value, label]) => ({
          value,
          label: t(label),
        }))}
      />
      <SelectInput
        id={`${id}-owner`}
        name="ownerUserId"
        label={t('Owner')}
        defaultValue={initiative?.owner_user_id ?? ''}
        options={[
          { value: '', label: t('Not Set') },
          ...workspace.staff.map((member) => ({
            value: member.user_id,
            label: member.full_name,
          })),
        ]}
      />
      <SelectInput
        id={`${id}-category`}
        name="categoryId"
        label={t('Expense Category')}
        defaultValue={initiative?.category_id ?? ''}
        options={[
          { value: '', label: t('Not Set') },
          ...workspace.categories.map((category) => ({
            value: category.id,
            label: category.name,
          })),
        ]}
      />
      {workspace.vendor_enabled ? (
        <SelectInput
          id={`${id}-vendor`}
          name="vendorId"
          label={t('Vendor')}
          defaultValue={initiative?.vendor_id ?? ''}
          options={[
            { value: '', label: t('Not Set') },
            ...workspace.vendors.map((vendor) => ({
              value: vendor.id,
              label: vendor.name,
            })),
          ]}
        />
      ) : null}
      <AmountInput
        id={`${id}-baseline`}
        name="baselineAnnualRupees"
        label={t('Baseline Annual Cost')}
        required
        defaultValue={rupeesFromPaise(initiative?.baseline_annual_paise ?? 0)}
      />
      <AmountInput
        id={`${id}-expected`}
        name="expectedAnnualRupees"
        label={t('Expected Annual Saving')}
        required
        defaultValue={rupeesFromPaise(initiative?.expected_annual_paise ?? 0)}
      />
      <p className="text-caption text-ink-muted">
        {t(
          'These figures are estimates. They do not change expenses, budgets, contracts or Accounts entries.',
        )}
      </p>
    </ModuleActionForm>
  );
}

export function ExpenseSavingsStatusForm({
  initiative,
  action = changeExpenseSavingsStatusAction,
}: {
  initiative: ExpenseSavingsDetail;
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={action}
      idempotent
      submitLabel={t('Change Status')}
      input={(data) => ({
        initiativeId: initiative.id,
        status: data.get('status'),
        reason: data.get('reason') ?? '',
        expectedVersion: initiative.version,
      })}
    >
      <SelectInput
        id={`${id}-status`}
        name="status"
        label={t('Status')}
        defaultValue={initiative.status}
        options={STATUSES.map(([value, label]) => ({
          value,
          label: t(label),
        }))}
      />
      <TextAreaInput
        id={`${id}-reason`}
        name="reason"
        label={t('Reason (Required When Dropping or Restoring)')}
        maxLength={500}
      />
    </ModuleActionForm>
  );
}
