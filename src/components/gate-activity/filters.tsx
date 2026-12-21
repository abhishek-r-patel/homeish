// Filter one authorised gate-history view without client-side source access.
'use client';
import { SelectInput } from '@/components/ui/select-input';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/record-display';
import { useUiTranslator } from '@/components/ui/language';
import Link from 'next/link';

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

export function GateActivityPagination({
  offset,
  hasNext,
  selectedUnit,
  days,
  sourceKind,
}: {
  offset: number;
  hasNext: boolean;
  selectedUnit: string | null;
  days: number;
  sourceKind: string | null;
}) {
  const { translate: t } = useUiTranslator();
  const query = (nextOffset: number) => {
    const params = new URLSearchParams({
      days: String(days),
      offset: String(nextOffset),
    });
    if (selectedUnit) params.set('unit', selectedUnit);
    if (sourceKind) params.set('source', sourceKind);
    return `?${params.toString()}`;
  };
  return (
    <nav aria-label={t('Gate activity pages')} className="flex gap-space-3">
      {offset > 0 ? (
        <Link
          className="min-h-12 content-center text-brand underline"
          href={query(Math.max(0, offset - 100))}
        >
          {t('Previous 100')}
        </Link>
      ) : null}
      {hasNext ? (
        <Link
          className="min-h-12 content-center text-brand underline"
          href={query(offset + 100)}
        >
          {t('Next 100')}
        </Link>
      ) : null}
    </nav>
  );
}
