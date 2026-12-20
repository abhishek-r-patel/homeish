// Filter one authorised gate-history view without client-side source access.
'use client';
import { SelectInput } from '@/components/ui/select-input';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/record-display';
import { useUiTranslator } from '@/components/ui/language';

export function GateActivityFilters({
  unitOptions,
  selectedUnit,
  days,
  sourceKind,
}: {
  unitOptions: readonly { id: string; number: string }[];
  selectedUnit: string | null;
  days: number;
  sourceKind: string | null;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <Card title={t('Gate Activity Filters')}>
      <form method="get" className="grid gap-space-3 medium:grid-cols-3">
        {unitOptions.length ? (
          <SelectInput
            id="gate-unit"
            name="unit"
            label={t('Flat')}
            defaultValue={selectedUnit ?? ''}
            options={unitOptions.map((unit) => ({
              value: unit.id,
              label: unit.number,
            }))}
          />
        ) : null}
        <SelectInput
          id="gate-days"
          name="days"
          label={t('Local window')}
          defaultValue={String(days)}
          options={[
            { value: '7', label: t('7 days') },
            { value: '30', label: t('30 days') },
            { value: '90', label: t('90 days') },
          ]}
        />
        <SelectInput
          id="gate-source"
          name="source"
          label={t('Category')}
          defaultValue={sourceKind ?? ''}
          options={[
            { value: '', label: t('All sources') },
            { value: 'visitor', label: t('Visitors') },
            { value: 'delivery', label: t('Deliveries') },
            { value: 'staff', label: t('Staff') },
            { value: 'helper', label: t('Helpers') },
          ]}
        />
        <Button type="submit">{t('Apply Filters')}</Button>
      </form>
    </Card>
  );
}
