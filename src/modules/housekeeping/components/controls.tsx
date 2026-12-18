// Render inventory definition and append-only stock transaction forms.
'use client';
import { useUiTranslator } from '@/components/ui/language';
import { useId, useState } from 'react';
import { TextInput } from '@/components/ui/text-input';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import type { InventoryItem } from '@/modules/housekeeping/schemas/validation';
import {
  recordRepairStockAction,
  recordStockAction,
  saveInventoryItemAction,
} from '@/app/(housekeeping)/housekeeping/actions';
import type { RepairStockChoice } from '@/modules/housekeeping/schemas/validation';

const controlClass =
  'min-h-12 w-full min-w-0 rounded-md border border-rule bg-surface px-space-3 focus-visible:outline-2 focus-visible:outline-focus';

export function InventoryItemForm({
  item,
  action = saveInventoryItemAction,
}: {
  item?: InventoryItem;
  action?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const prefix = useId();
  return (
    <ModuleActionForm
      action={action}
      submitLabel={item ? t('Save Inventory Item') : t('Add Inventory Item')}
      input={(data) => ({
        itemId: item?.id ?? null,
        expectedUpdatedAt: item?.updated_at ?? null,
        name: data.get('name'),
        unitOfMeasure: data.get('unitOfMeasure'),
        category: data.get('category'),
        minimumStock: data.get('minimumStock'),
        active: data.get('active') === 'on',
      })}
    >
      <TextInput
        id={`${prefix}-name`}
        label={t('Item Name')}
        name="name"
        required
        maxLength={120}
        defaultValue={item?.name ?? ''}
      />
      <TextInput
        id={`${prefix}-unit`}
        label={t('Unit of Measure (for Example, Litres)')}
        name="unitOfMeasure"
        required
        maxLength={30}
        defaultValue={item?.unit_of_measure ?? ''}
      />
      <label
        className="grid gap-space-1 text-body-strong"
        htmlFor={`${prefix}-category`}
      >
        {t('Category')}
        <select
          className={controlClass}
          id={`${prefix}-category`}
          name="category"
          defaultValue={item?.category ?? 'cleaning'}
        >
          <option value="cleaning">{t('Cleaning')}</option>
          <option value="tools">{t('Tools')}</option>
          <option value="consumables">{t('Consumables')}</option>
          <option value="other">{t('Other')}</option>
        </select>
      </label>
      <TextInput
        id={`${prefix}-minimum`}
        label={t('Minimum Stock Level')}
        name="minimumStock"
        inputMode="decimal"
        required
        defaultValue={item?.minimum_stock ?? '0'}
      />
      <label className="flex min-h-12 items-center gap-space-2">
        <input
          name="active"
          type="checkbox"
          defaultChecked={item?.active ?? true}
        />
        {t('Active Inventory Item')}
      </label>
    </ModuleActionForm>
  );
}

export function StockTransactionForm({
  item,
  today,
  action = recordStockAction,
  repairChoices = [],
  repairAction = recordRepairStockAction,
}: {
  item: InventoryItem;
  today: string;
  action?: ModuleFormAction;
  repairChoices?: RepairStockChoice[];
  repairAction?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const prefix = useId();
  const [kind, setKind] = useState('in');
  const [repairId, setRepairId] = useState('');
  const repair = repairChoices.find((choice) => choice.repair_id === repairId);
  return (
    <ModuleActionForm
      action={repair ? repairAction : action}
      idempotent
      submitLabel={t('Record Stock Transaction')}
      input={(data) =>
        repair
          ? {
              repairId: repair.repair_id,
              itemId: item.id,
              kind: data.get('kind'),
              quantity: Number(data.get('quantity')),
              effectiveDate: data.get('effectiveDate'),
              vendor: data.get('vendor') || null,
              purpose: data.get('purpose') || null,
              costPaise:
                String(data.get('costRupees') ?? '').trim() === ''
                  ? null
                  : Math.round(Number(data.get('costRupees')) * 100),
              originalIssueTransactionId:
                data.get('originalIssueTransactionId') || null,
              expectedVersion: repair.version,
            }
          : {
              itemId: item.id,
              kind: data.get('kind'),
              quantity: data.get('quantity'),
              effectiveDate: data.get('effectiveDate'),
              vendor: data.get('vendor') || null,
              purpose: data.get('purpose') || null,
              costRupees: data.get('costRupees') || '',
            }
      }
    >
      {repairChoices.length ? (
        <label
          className="grid gap-space-1 text-body-strong"
          htmlFor={`${prefix}-repair`}
        >
          {t('Link to Society-funded Repair (Optional)')}
          <select
            className={controlClass}
            id={`${prefix}-repair`}
            name="repairId"
            onChange={(event) => setRepairId(event.currentTarget.value)}
            value={repairId}
          >
            <option value="">{t('Ordinary Stock Transaction')}</option>
            {repairChoices.map((choice) => (
              <option key={choice.repair_id} value={choice.repair_id}>
                {choice.summary}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <label
        className="grid gap-space-1 text-body-strong"
        htmlFor={`${prefix}-kind`}
      >
        {t('Transaction Type')}
        <select
          className={controlClass}
          id={`${prefix}-kind`}
          name="kind"
          value={kind}
          onChange={(event) => setKind(event.target.value)}
        >
          <option value="in">{t('Stock In / Opening Stock')}</option>
          <option value="out">{t('Stock Out / Usage')}</option>
          <option value="adjustment">{t('Adjustment with Reason')}</option>
        </select>
      </label>
      <TextInput
        id={`${prefix}-quantity`}
        label={
          kind === 'adjustment'
            ? t('Signed Adjustment Quantity')
            : t('Quantity')
        }
        name="quantity"
        required
        inputMode="decimal"
      />
      <TextInput
        id={`${prefix}-date`}
        label={t('Transaction Date')}
        name="effectiveDate"
        type="date"
        required
        defaultValue={today}
        max={today}
      />
      {kind === 'in' ? (
        <>
          <TextInput
            id={`${prefix}-vendor`}
            label={t('Vendor (Optional)')}
            name="vendor"
            maxLength={120}
          />
          <TextInput
            id={`${prefix}-cost`}
            label={t('Purchase Cost in Rupees (Optional)')}
            name="costRupees"
            inputMode="decimal"
          />
        </>
      ) : null}
      {repair && kind === 'in' ? (
        <TextInput
          id={`${prefix}-original`}
          label={t('Original Repair Issue Transaction ID')}
          name="originalIssueTransactionId"
          required
        />
      ) : null}
      <TextInput
        id={`${prefix}-purpose`}
        label={
          kind === 'adjustment'
            ? t('Adjustment Reason')
            : t('Issued to / Purpose')
        }
        name="purpose"
        required={kind !== 'in'}
        maxLength={500}
      />
      <p className="text-caption text-ink-muted">
        {t(
          'Transactions cannot be edited. Correct a mistake using a signed adjustment with a reason. Backdated entries must leave every historical stock balance nonnegative.',
        )}
      </p>
    </ModuleActionForm>
  );
}
