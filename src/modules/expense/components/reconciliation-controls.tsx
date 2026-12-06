// Render P39 bank reconciliation, petty-cash custodian and cash-count forms.
'use client';
import { useId } from 'react';
import { useUiTranslator } from '@/components/ui/language';
import { TextInput } from '@/components/ui/text-input';
import { SelectInput } from '@/components/ui/select-input';
import { AmountInput, TextAreaInput } from '@/components/ui/specialized-inputs';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import {
  assignPettyCashAction,
  cancelStatementItemAction,
  matchStatementItemAction,
  recordCashCountAction,
  recordStatementItemAction,
} from '@/modules/expense/actions/period-actions';

export function StatementItemForm({
  accountId,
  today,
  action = recordStatementItemAction,
}: {
  accountId: string;
  today: string;
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={action}
      idempotent
      submitLabel={t('Add Statement Item')}
      input={(data) => ({
        accountId,
        statementDate: data.get('statementDate'),
        reference: data.get('reference') ?? '',
        party: data.get('party') ?? '',
        direction: data.get('direction'),
        amountRupees: data.get('amountRupees'),
      })}
    >
      <TextInput
        id={`${id}-date`}
        label={t('Statement Date')}
        name="statementDate"
        type="date"
        required
        max={today}
        defaultValue={today}
      />
      <SelectInput
        id={`${id}-direction`}
        label={t('Money')}
        name="direction"
        required
        options={[
          { value: 'in', label: t('In (Credit)') },
          { value: 'out', label: t('Out (Debit)') },
        ]}
      />
      <AmountInput
        id={`${id}-amount`}
        label={t('Amount')}
        name="amountRupees"
        required
      />
      <TextInput
        id={`${id}-reference`}
        label={t('Reference')}
        name="reference"
        maxLength={80}
      />
      <TextInput
        id={`${id}-party`}
        label={t('Party')}
        name="party"
        maxLength={120}
      />
    </ModuleActionForm>
  );
}

export function StatementMatchForm({
  itemId,
  candidates,
  action = matchStatementItemAction,
}: {
  itemId: string;
  candidates: readonly { id: string; label: string }[];
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={action}
      submitLabel={t('Match')}
      input={(data) => ({ itemId, entryId: data.get('entryId') })}
    >
      <SelectInput
        id={`${id}-entry`}
        label={t('Book Entry with the Same Amount and Direction')}
        name="entryId"
        required
        options={candidates.map((entry) => ({
          value: entry.id,
          label: entry.label,
        }))}
      />
    </ModuleActionForm>
  );
}

export function StatementCancelForm({
  itemId,
  action = cancelStatementItemAction,
}: {
  itemId: string;
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <ModuleActionForm
      action={action}
      submitLabel={t('Cancel Item')}
      confirmMessage={t(
        'Cancel this statement item? It stays on record with your reason.',
      )}
      confirmReason={{
        field: 'reason',
        label: t('Reason for Cancelling'),
        maxLength: 1000,
      }}
      input={(data) => ({ itemId, reason: data.get('reason') })}
    >
      {null}
    </ModuleActionForm>
  );
}

export function PettyCashAssignForm({
  accountId,
  members,
  currentCustodianId,
  action = assignPettyCashAction,
}: {
  accountId: string;
  members: readonly { user_id: string; full_name: string }[];
  currentCustodianId: string | null;
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const changing = currentCustodianId !== null;
  return (
    <ModuleActionForm
      action={action}
      idempotent
      submitLabel={changing ? t('Change Custodian') : t('Set Custodian')}
      input={(data) => ({
        accountId,
        custodianUserId: data.get('custodianUserId'),
        handoverCountRupees: data.get('handoverCountRupees') || null,
        handoverNote: data.get('handoverNote') ?? '',
      })}
    >
      <SelectInput
        id={`${id}-custodian`}
        label={t('Custodian')}
        name="custodianUserId"
        required
        defaultValue={currentCustodianId ?? ''}
        options={members.map((member) => ({
          value: member.user_id,
          label: member.full_name,
        }))}
      />
      {changing ? (
        <>
          <AmountInput
            id={`${id}-handover`}
            label={t('Handover Count')}
            name="handoverCountRupees"
            required
            helpText={t(
              'Count the cash with the outgoing custodian before handing over.',
            )}
          />
          <TextAreaInput
            id={`${id}-note`}
            label={t('Handover Note')}
            name="handoverNote"
            maxLength={500}
          />
        </>
      ) : null}
    </ModuleActionForm>
  );
}

export function CashCountForm({
  today,
  openingOn,
  action = recordCashCountAction,
}: {
  today: string;
  openingOn: string;
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={action}
      idempotent
      submitLabel={t('Record Count')}
      input={(data) => ({
        countDate: data.get('countDate'),
        countedRupees: data.get('countedRupees'),
        note: data.get('note') ?? '',
      })}
    >
      <TextInput
        id={`${id}-date`}
        label={t('Count Date')}
        name="countDate"
        type="date"
        required
        min={openingOn}
        max={today}
        defaultValue={today}
      />
      <AmountInput
        id={`${id}-counted`}
        label={t('Cash Counted')}
        name="countedRupees"
        required
      />
      <TextAreaInput
        id={`${id}-note`}
        label={t('Note')}
        name="note"
        maxLength={500}
      />
    </ModuleActionForm>
  );
}
