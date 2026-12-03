// Review, edit and confirm status changes for structure records.
'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import type { FormEvent } from 'react';
import {
  setBlockActiveAction,
  setUnitActiveAction,
  updateBlockAction,
  updateUnitAction,
} from '@/app/(admin)/admin/structure/actions';
import type { ServerActionResult } from '@/core/actions/server-action';
import type { getStructure } from '@/modules/structure/server/operations';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/feedback';
import { TextInput } from '@/components/ui/text-input';
import { useUiTranslator } from '@/components/ui/language';
import { formatLocalizedNumber } from '@/core/i18n/format';
import { StructureActionMessage } from './structure-action-message';

type Structure = Awaited<ReturnType<typeof getStructure>>;
type Block = Structure['blocks'][number];
type Unit = Structure['units'][number];

function BlockEditForm({ block }: { block: Block }) {
  const { translate: t } = useUiTranslator();
  const router = useRouter();
  const [state, setState] = useState<ServerActionResult | null>(null);
  const [pending, startTransition] = useTransition();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await updateBlockAction(formData);
      setState(result);
      if (result.ok) router.refresh();
    });
  }
  return (
    <form className="grid gap-space-2" onSubmit={submit}>
      <input name="blockId" type="hidden" value={block.id} />
      <TextInput
        defaultValue={block.name}
        id={`block-name-${block.id}`}
        label={t('Block name')}
        maxLength={60}
        minLength={1}
        name="name"
        required
      />
      <StructureActionMessage state={state} />
      <Button disabled={pending} loading={pending} type="submit">
        {t('Save Block')}
      </Button>
    </form>
  );
}

function UnitEditForm({
  unit,
  blocks,
}: {
  unit: Unit;
  blocks: readonly Block[];
}) {
  const { translate: t } = useUiTranslator();
  const router = useRouter();
  const [state, setState] = useState<ServerActionResult | null>(null);
  const [pending, startTransition] = useTransition();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await updateUnitAction(formData);
      setState(result);
      if (result.ok) router.refresh();
    });
  }
  return (
    <form
      className="grid gap-space-3 rounded-md border border-rule p-space-3 medium:grid-cols-2 expanded:grid-cols-3"
      onSubmit={submit}
    >
      <input name="unitId" type="hidden" value={unit.id} />
      <label
        className="grid gap-space-1 text-body-strong"
        htmlFor={`unit-block-${unit.id}`}
      >
        {t('Block')}
        <select
          className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3 text-body text-ink focus-visible:outline-2 focus-visible:outline-focus"
          defaultValue={unit.block_id ?? ''}
          id={`unit-block-${unit.id}`}
          name="blockId"
        >
          <option value="">{t('No block')}</option>
          {blocks.map((block) => (
            <option key={block.id} value={block.id}>
              {block.name}
              {block.active ? '' : t(' (Inactive)')}
            </option>
          ))}
        </select>
      </label>
      <TextInput
        defaultValue={unit.number}
        id={`unit-number-${unit.id}`}
        label={t('Unit number')}
        maxLength={20}
        minLength={1}
        name="number"
        required
      />
      <TextInput
        defaultValue={unit.floor?.toString() ?? ''}
        id={`unit-floor-${unit.id}`}
        label={t('Floor')}
        name="floor"
        type="number"
      />
      <TextInput
        defaultValue={unit.unit_type ?? ''}
        id={`unit-type-${unit.id}`}
        label={t('Unit type')}
        maxLength={30}
        name="unitType"
      />
      <TextInput
        defaultValue={unit.area_sqft?.toString() ?? ''}
        id={`unit-area-${unit.id}`}
        label={t('Area (sq ft)')}
        min="0.01"
        name="areaSqft"
        step="0.01"
        type="number"
      />
      <div className="flex items-end">
        <Button disabled={pending} loading={pending} type="submit">
          {t('Save Unit')}
        </Button>
      </div>
      <div className="medium:col-span-2 expanded:col-span-3">
        <StructureActionMessage state={state} />
      </div>
    </form>
  );
}

export function StructureRows({
  blocks,
  units,
}: {
  blocks: readonly Block[];
  units: readonly Unit[];
}) {
  const { locale, translate: t } = useUiTranslator();
  const number = (value: number) =>
    formatLocalizedNumber(value, locale ?? 'en');
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [state, setState] = useState<ServerActionResult | null>(null);
  const [blockToChange, setBlockToChange] = useState<Block | null>(null);
  const [unitToChange, setUnitToChange] = useState<Unit | null>(null);
  const blockNames = new Map(blocks.map(({ id, name }) => [id, name]));

  function changeBlock() {
    if (!blockToChange) return;
    const formData = new FormData();
    formData.set('blockId', blockToChange.id);
    formData.set('active', String(!blockToChange.active));
    startTransition(async () => {
      const result = await setBlockActiveAction(formData);
      setState(result);
      if (result.ok) {
        setBlockToChange(null);
        router.refresh();
      }
    });
  }
  function changeUnit() {
    if (!unitToChange) return;
    const formData = new FormData();
    formData.set('unitId', unitToChange.id);
    formData.set('active', String(!unitToChange.active));
    startTransition(async () => {
      const result = await setUnitActiveAction(formData);
      setState(result);
      if (result.ok) {
        setUnitToChange(null);
        router.refresh();
      }
    });
  }
  return (
    <div className="grid gap-space-4">
      <StructureActionMessage state={state} />
      <div>
        <h3 className="mb-space-2 text-subheading">{t('Blocks')}</h3>
        {blocks.length === 0 ? (
          <EmptyState
            description={t(
              'Add blocks if this society groups homes by building.',
            )}
            title={t('No blocks')}
          />
        ) : (
          <ul className="divide-y divide-rule">
            {blocks.map((block) => (
              <li
                className="flex flex-wrap items-center justify-between gap-space-3 py-space-3"
                key={block.id}
              >
                <span className="text-body-strong">
                  {block.name}{' '}
                  <span className="text-caption text-ink-muted">
                    · {t(block.active ? 'Active' : 'Inactive')}
                  </span>
                </span>
                <Button
                  disabled={pending}
                  onClick={() => setBlockToChange(block)}
                  variant="secondary"
                >
                  {t(block.active ? 'Deactivate' : 'Reactivate')}
                </Button>
                <details className="w-full">
                  <summary className="min-h-10 cursor-pointer text-body text-brand underline">
                    {t('Edit block')}
                  </summary>
                  <div className="mt-space-2 max-w-content-narrow">
                    <BlockEditForm block={block} />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <h3 className="mb-space-2 text-subheading">{t('Units')}</h3>
        {units.length === 0 ? (
          <EmptyState
            description={t('Add units here or import them from a CSV file.')}
            title={t('No units')}
          />
        ) : (
          <ul className="divide-y divide-rule">
            {units.map((unit) => (
              <li
                className="flex flex-wrap items-center justify-between gap-space-3 py-space-3"
                key={unit.id}
              >
                <span className="grid">
                  <span className="text-body-strong">
                    {blockNames.get(unit.block_id ?? '') ?? t('No block')} ·{' '}
                    <Link
                      className="text-brand underline"
                      href={`/admin/structure/units/${unit.id}`}
                    >
                      {unit.number}
                    </Link>
                  </span>
                  <span className="text-caption text-ink-muted">
                    {[
                      unit.floor === null
                        ? null
                        : t('Floor {floor}', { floor: number(unit.floor) }),
                      unit.unit_type,
                    ]
                      .filter(Boolean)
                      .join(' · ') || t('No details')}
                    {unit.area_sqft === null
                      ? ''
                      : ` · ${t('{area} sq ft', { area: number(Number(unit.area_sqft)) })}`}
                    {` · ${t(unit.active ? 'Active' : 'Inactive')}`}
                  </span>
                </span>
                <Button
                  disabled={pending}
                  onClick={() => setUnitToChange(unit)}
                  variant="secondary"
                >
                  {t(unit.active ? 'Deactivate' : 'Reactivate')}
                </Button>
                <details className="w-full">
                  <summary className="min-h-10 cursor-pointer text-body text-brand underline">
                    {t('Edit unit')}
                  </summary>
                  <div className="mt-space-2">
                    <UnitEditForm blocks={blocks} unit={unit} />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </div>
      <ConfirmDialog
        actionLabel={t(blockToChange?.active ? 'Deactivate' : 'Reactivate')}
        description={t(
          blockToChange?.active
            ? 'The block will stay in the records but will no longer be offered for new units.'
            : 'The block will be available for new units again.',
        )}
        id="block-status-confirmation"
        loading={pending}
        onConfirm={changeBlock}
        onOpenChange={(open) => {
          if (!open) setBlockToChange(null);
        }}
        open={blockToChange !== null}
        title={t('Change block status?')}
        variant={blockToChange?.active ? 'destructive' : 'primary'}
      />
      <ConfirmDialog
        actionLabel={t(unitToChange?.active ? 'Deactivate' : 'Reactivate')}
        description={t(
          unitToChange?.active
            ? 'The unit will stay in the records and cannot be selected for new assignments.'
            : 'The unit will be available for new assignments again.',
        )}
        id="unit-status-confirmation"
        loading={pending}
        onConfirm={changeUnit}
        onOpenChange={(open) => {
          if (!open) setUnitToChange(null);
        }}
        open={unitToChange !== null}
        title={t('Change unit status?')}
        variant={unitToChange?.active ? 'destructive' : 'primary'}
      />
    </div>
  );
}
