// Manage confirmed payee-to-vendor mappings from the P42 report.
'use client';

import { useId } from 'react';
import {
  removeExpensePayeeMappingAction,
  saveExpensePayeeMappingAction,
} from '@/modules/expense/actions/reporting-actions';
import { useUiTranslator } from '@/components/ui/language';
import { SelectInput } from '@/components/ui/select-input';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import type { ModuleFormAction } from '@/components/ui/module-action-form';
import { ExpenseVendorSpend } from '@/modules/expense/schemas/vendor-savings-validation';

export function ExpensePayeeMappingForm({
  payee,
  vendors,
  suggestedVendorId,
  action = saveExpensePayeeMappingAction,
}: {
  payee: string;
  vendors: ExpenseVendorSpend['vendors'];
  suggestedVendorId?: string;
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={action}
      idempotent
      submitLabel={t('Confirm Mapping')}
      input={(data) => ({
        payee,
        vendorId: data.get('vendorId'),
      })}
    >
      <SelectInput
        id={`${id}-vendor`}
        label={t('Map "{payee}" To', { payee })}
        name="vendorId"
        required
        defaultValue={suggestedVendorId ?? ''}
        options={vendors.map((vendor) => ({
          value: vendor.id,
          label: vendor.name,
        }))}
      />
    </ModuleActionForm>
  );
}

export function ExpensePayeeMappingRemoveForm({
  mapping,
  action = removeExpensePayeeMappingAction,
}: {
  mapping: ExpenseVendorSpend['mappings'][number];
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <ModuleActionForm
      action={action}
      idempotent
      submitLabel={t('Remove Mapping')}
      confirmMessage={t(
        'Remove this payee mapping? Past report history stays unchanged.',
      )}
      confirmReason={{
        field: 'reason',
        label: t('Reason'),
        maxLength: 500,
      }}
      input={(data) => ({
        mappingId: mapping.id,
        reason: data.get('reason'),
      })}
    >
      {null}
    </ModuleActionForm>
  );
}
