// Render P16 account, category and category-detail setup forms.
'use client';

import { useUiTranslator } from '@/components/ui/language';
import { useId } from 'react';
import { TextInput } from '@/components/ui/text-input';
import { SelectInput } from '@/components/ui/select-input';
import { CheckboxInput } from '@/components/ui/choice-controls';
import { AmountInput, TextAreaInput } from '@/components/ui/specialized-inputs';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import {
  saveExpenseAccountAction,
  saveExpenseCategoryAction,
  saveExpenseCategoryDetailsAction,
} from '@/modules/expense/actions/account-actions';
import {
  ExpenseAccount,
  ExpenseCategory,
  ExpenseWorkspace,
} from '@/modules/expense/schemas/book-read-validation';
import { expenseSignedRupees } from './control-options';

export function ExpenseAccountForm({
  account,
  today,
  action = saveExpenseAccountAction,
}: {
  account?: ExpenseAccount;
  today: string;
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const openingLocked = account?.has_entries ?? false;
  return (
    <ModuleActionForm
      action={action}
      submitLabel={account ? t('Save account') : t('Add account')}
      input={(data) => ({
        accountId: account?.id ?? null,
        expectedUpdatedAt: account?.updated_at ?? null,
        name: data.get('name'),
        accountType: account?.account_type ?? data.get('accountType'),
        openingBalanceRupees: data.get('openingBalanceRupees'),
        openingOn: data.get('openingOn'),
        active: data.get('active') === 'on',
      })}
    >
      <TextInput
        id={`${id}-name`}
        label={t('Account name')}
        name="name"
        required
        maxLength={120}
        defaultValue={account?.name ?? ''}
      />
      {account ? (
        <p>
          {t('Type: {type}', {
            type: t(
              account.account_type === 'cash'
                ? 'Cash'
                : account.account_type === 'deposit'
                  ? 'Fixed-deposit account'
                  : 'Bank account',
            ),
          })}
        </p>
      ) : (
        <SelectInput
          id={`${id}-type`}
          label={t('Account type')}
          name="accountType"
          required
          options={[
            { value: 'bank', label: t('Bank account') },
            { value: 'cash', label: t('Cash') },
            { value: 'deposit', label: t('Fixed-deposit account') },
          ]}
        />
      )}
      <AmountInput
        id={`${id}-opening`}
        label={t('Opening balance')}
        name="openingBalanceRupees"
        required
        readOnly={openingLocked}
        defaultValue={
          account ? expenseSignedRupees(account.opening_balance_paise) : '0'
        }
        helpText={
          openingLocked
            ? t('The opening balance is fixed once the account has entries.')
            : t('Use a minus sign for an overdrawn opening balance.')
        }
      />
      <TextInput
        id={`${id}-opening-on`}
        label={t('Opening date')}
        name="openingOn"
        type="date"
        required
        readOnly={openingLocked}
        max={today}
        defaultValue={account?.opening_on ?? today}
      />
      <CheckboxInput
        id={`${id}-active`}
        label={t('Active')}
        name="active"
        defaultChecked={account?.active ?? true}
      />
    </ModuleActionForm>
  );
}

export function ExpenseCategoryForm({
  category,
  action = saveExpenseCategoryAction,
}: {
  category?: ExpenseCategory;
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={action}
      submitLabel={category ? t('Save category') : t('Add category')}
      input={(data) => ({
        categoryId: category?.id ?? null,
        expectedUpdatedAt: category?.updated_at ?? null,
        name: data.get('name'),
        active: data.get('active') === 'on',
      })}
    >
      <TextInput
        id={`${id}-name`}
        label={t('Category name')}
        name="name"
        required
        maxLength={120}
        defaultValue={category?.name ?? ''}
      />
      <CheckboxInput
        id={`${id}-active`}
        label={t('Active')}
        name="active"
        defaultChecked={category?.active ?? true}
      />
    </ModuleActionForm>
  );
}

export function ExpenseCategoryDetailsForm({
  category,
  groupSuggestions,
  staff,
  action = saveExpenseCategoryDetailsAction,
}: {
  category: ExpenseCategory;
  groupSuggestions: readonly string[];
  staff: ExpenseWorkspace['staff'];
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <div className="mt-space-3 border-t border-rule pt-space-3">
      <p className="mb-space-3 text-caption text-ink-muted">
        {t(
          'Optional reporting details. They never change the category, its history or the books.',
        )}
      </p>
      <ModuleActionForm
        action={action}
        idempotent
        submitLabel={t('Save reporting details')}
        input={(data) => ({
          categoryId: category.id,
          detailGroup: data.get('detailGroup') ?? '',
          costNature: data.get('costNature') || null,
          ownerUserId: data.get('ownerUserId') || null,
          detailDescription: data.get('detailDescription') ?? '',
          expectedVersion: category.detail_version,
        })}
      >
        <TextInput
          id={`${id}-group`}
          label={t('Reporting group')}
          name="detailGroup"
          list={`${id}-groups`}
          maxLength={60}
          defaultValue={category.detail_group ?? ''}
        />
        <datalist id={`${id}-groups`}>
          {groupSuggestions.map((group) => (
            <option key={group} value={group} />
          ))}
        </datalist>
        <SelectInput
          id={`${id}-nature`}
          label={t('Cost nature')}
          name="costNature"
          defaultValue={category.cost_nature ?? ''}
          options={[
            { value: '', label: t('Not set') },
            { value: 'fixed', label: t('Fixed') },
            { value: 'variable', label: t('Variable') },
            { value: 'periodic', label: t('Periodic') },
          ]}
        />
        <SelectInput
          id={`${id}-owner`}
          label={t('Owner')}
          name="ownerUserId"
          defaultValue={category.owner_user_id ?? ''}
          options={[
            { value: '', label: t('Not set') },
            ...staff.map((member) => ({
              value: member.user_id,
              label:
                member.full_name +
                (member.user_id === category.owner_user_id &&
                !category.owner_is_current
                  ? ` ${t('(no longer an admin or committee member)')}`
                  : ''),
            })),
          ]}
        />
        {category.owner_user_id && !category.owner_is_current ? (
          <p className="text-caption text-ink-muted">
            {t(
              '{name} is no longer an admin or committee member. This reference stays in history until an admin changes it.',
              { name: category.owner_name ?? t('The former owner') },
            )}
          </p>
        ) : null}
        <TextAreaInput
          id={`${id}-description`}
          label={t('Description')}
          name="detailDescription"
          maxLength={500}
          defaultValue={category.detail_description ?? ''}
        />
        {category.detail_revisions.length ? (
          <p className="text-caption text-ink-muted">
            {t('{count} earlier detail change(s) kept.', {
              count: category.detail_revisions.length,
            })}
          </p>
        ) : null}
      </ModuleActionForm>
    </div>
  );
}
