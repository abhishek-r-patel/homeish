// Render sanctioned-work and work-link forms.
'use client';

import { useId } from 'react';
import {
  linkExpenseFundWorkAction,
  saveExpenseFundWorkAction,
} from '@/modules/expense/actions/fund-actions';
import { ExpenseFund } from '@/modules/expense/schemas/fund-activity-validation';
import { ExpenseFundWork } from '@/modules/expense/schemas/fund-work-validation';
import { rupeesFromPaise } from '@/modules/billing/schemas/validation';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { TextInput } from '@/components/ui/text-input';
import { AmountInput } from '@/components/ui/specialized-inputs';
import { useUiTranslator } from '@/components/ui/language';
import { SelectInput } from '@/components/ui/select-input';

export function ExpenseFundWorkForm({
  funds,
  resolutions,
  today,
  work,
  action = saveExpenseFundWorkAction,
}: {
  funds: readonly ExpenseFund[];
  resolutions: readonly {
    id: string;
    title: string;
    version: number;
    outcome: 'passed';
  }[];
  today: string;
  work?: ExpenseFundWork;
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={action}
      submitLabel={work ? t('Save sanctioned work') : t('Add sanctioned work')}
      input={(data) => ({
        workId: work?.id ?? null,
        fundId: data.get('fundId'),
        title: data.get('title'),
        sanctionedAmountRupees: data.get('sanctionedAmountRupees'),
        sanctionedOn: data.get('sanctionedOn'),
        validUntil: data.get('validUntil') || null,
        meetingResolutionId:
          data.get('authority') === 'resolution'
            ? data.get('meetingResolutionId')
            : null,
        externalReference:
          data.get('authority') === 'external'
            ? data.get('externalReference') || null
            : null,
        expectedUpdatedAt: work?.updated_at ?? null,
      })}
    >
      <SelectInput
        id={`${id}-fund`}
        label={t('Fund')}
        name="fundId"
        required
        defaultValue={work?.fund_id ?? ''}
        options={funds
          .filter((fund) => fund.active)
          .map((fund) => ({ value: fund.id, label: fund.name }))}
      />
      <TextInput
        id={`${id}-title`}
        label={t('Sanctioned work')}
        name="title"
        required
        maxLength={200}
        defaultValue={work?.title ?? ''}
      />
      <AmountInput
        id={`${id}-amount`}
        label={t('Sanctioned amount')}
        name="sanctionedAmountRupees"
        required
        defaultValue={work ? rupeesFromPaise(work.sanctioned_amount_paise) : ''}
      />
      <TextInput
        id={`${id}-sanctioned-on`}
        label={t('Sanctioned on')}
        name="sanctionedOn"
        type="date"
        required
        max={today}
        defaultValue={work?.sanctioned_on ?? today}
      />
      <TextInput
        id={`${id}-valid-until`}
        label={t('Valid until, optional')}
        name="validUntil"
        type="date"
        defaultValue={work?.valid_until ?? ''}
      />
      <SelectInput
        id={`${id}-authority`}
        label={t('Authority source')}
        name="authority"
        required
        defaultValue={
          work?.external_reference
            ? 'external'
            : work?.meeting_resolution_id
              ? 'resolution'
              : resolutions.length
                ? 'resolution'
                : 'external'
        }
        options={[
          { value: 'resolution', label: t('Passed Homeish resolution') },
          { value: 'external', label: t('External decision reference') },
        ]}
      />
      <SelectInput
        id={`${id}-resolution`}
        label={t('Homeish resolution')}
        name="meetingResolutionId"
        defaultValue={work?.meeting_resolution_id ?? ''}
        options={[
          { value: '', label: t('No resolution') },
          ...resolutions.map((resolution) => ({
            value: resolution.id,
            label: resolution.title,
          })),
        ]}
      />
      <TextInput
        id={`${id}-external`}
        label={t('External decision reference')}
        name="externalReference"
        maxLength={120}
        defaultValue={work?.external_reference ?? ''}
        helpText={t(
          'A reference records the decision; it does not itself prove authority.',
        )}
      />
    </ModuleActionForm>
  );
}

export function ExpenseFundWorkLinkForm({
  work,
  expenses,
  action = linkExpenseFundWorkAction,
}: {
  work: ExpenseFundWork;
  expenses: readonly {
    entry_id: string;
    fund_id: string;
    voucher_no: string;
    entry_date: string;
    payee: string;
    amount_paise: number;
  }[];
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const matching = expenses.filter(
    (expense) => expense.fund_id === work.fund_id && expense.amount_paise > 0,
  );
  return (
    <ModuleActionForm
      action={action}
      idempotent
      submitLabel={t('Link Accounts expense')}
      submitDisabled={!matching.length}
      input={(data) => ({
        workId: work.id,
        entryId: data.get('entryId'),
        amountRupees: data.get('amountRupees'),
      })}
    >
      <SelectInput
        id={`${id}-expense`}
        label={t('Accounts expense')}
        name="entryId"
        required
        options={matching.map((expense) => ({
          value: expense.entry_id,
          label: `${expense.voucher_no} · ${expense.payee}`,
        }))}
      />
      <AmountInput
        id={`${id}-amount`}
        label={t('Amount to link')}
        name="amountRupees"
        required
      />
    </ModuleActionForm>
  );
}
