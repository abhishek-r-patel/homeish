// Create active blocks and units with the shared structure permissions.
'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import type { FormEvent } from 'react';
import {
  createBlockAction,
  createUnitAction,
} from '@/app/(admin)/admin/structure/actions';
import type { ServerActionResult } from '@/core/actions/server-action';
import type { getStructure } from '@/modules/structure/server/operations';
import { Button } from '@/components/ui/button';
import { TextInput } from '@/components/ui/text-input';
import { useUiTranslator } from '@/components/ui/language';
import { StructureActionMessage } from './structure-action-message';

type Structure = Awaited<ReturnType<typeof getStructure>>;
type Block = Structure['blocks'][number];

export function CreateBlockForm() {
  const { translate: t } = useUiTranslator();
  const router = useRouter();
  const [state, setState] = useState<ServerActionResult | null>(null);
  const [pending, startTransition] = useTransition();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    startTransition(async () => {
      const result = await createBlockAction(formData);
      setState(result);
      if (result.ok) {
        form.reset();
        router.refresh();
      }
    });
  }
  return (
    <form
      className="grid gap-space-3 medium:grid-cols-[minmax(0,1fr)_auto] medium:items-end"
      onSubmit={submit}
    >
      <TextInput
        id="block-name"
        label={t('Block name')}
        maxLength={60}
        minLength={1}
        name="name"
        required
      />
      <Button disabled={pending} loading={pending} type="submit">
        {t('Add Block')}
      </Button>
      <div className="medium:col-span-2">
        <StructureActionMessage state={state} />
      </div>
    </form>
  );
}

export function CreateUnitForm({ blocks }: { blocks: readonly Block[] }) {
  const { translate: t } = useUiTranslator();
  const router = useRouter();
  const [state, setState] = useState<ServerActionResult | null>(null);
  const [pending, startTransition] = useTransition();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    startTransition(async () => {
      const result = await createUnitAction(formData);
      setState(result);
      if (result.ok) {
        form.reset();
        router.refresh();
      }
    });
  }
  return (
    <form
      className="grid gap-space-3 medium:grid-cols-2 expanded:grid-cols-3"
      onSubmit={submit}
    >
      <label className="grid gap-space-1 text-body-strong" htmlFor="unit-block">
        {t('Block')}
        <select
          className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3 text-body text-ink focus-visible:outline-2 focus-visible:outline-focus"
          id="unit-block"
          name="blockId"
        >
          <option value="">{t('No block')}</option>
          {blocks
            .filter(({ active }) => active)
            .map((block) => (
              <option key={block.id} value={block.id}>
                {block.name}
              </option>
            ))}
        </select>
      </label>
      <TextInput
        id="unit-number"
        label={t('Unit number')}
        maxLength={20}
        minLength={1}
        name="number"
        required
      />
      <TextInput
        id="unit-floor"
        label={t('Floor')}
        name="floor"
        type="number"
      />
      <TextInput
        id="unit-type"
        label={t('Unit type')}
        maxLength={30}
        name="unitType"
      />
      <TextInput
        id="unit-area"
        label={t('Area (sq ft)')}
        min="0.01"
        name="areaSqft"
        step="0.01"
        type="number"
      />
      <div className="flex items-end">
        <Button disabled={pending} loading={pending} type="submit">
          {t('Add Unit')}
        </Button>
      </div>
      <div className="medium:col-span-2 expanded:col-span-3">
        <StructureActionMessage state={state} />
      </div>
    </form>
  );
}
