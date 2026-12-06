// Edit the option list and selection mode for a public poll draft.
'use client';
import type { Dispatch, SetStateAction } from 'react';
import { Button } from '@/components/ui/button';
import { useUiTranslator } from '@/components/ui/language';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import { formatLocalizedNumber } from '@/core/i18n/format';
import type { PollAdminVote } from '@/modules/poll/schemas/validation';

export function PollPublicOptionsEditor({
  vote,
  id,
  optionRows,
  setOptionRows,
  selectionMode,
  setSelectionMode,
}: {
  vote: PollAdminVote['vote'];
  id: string;
  optionRows: string[];
  setOptionRows: Dispatch<SetStateAction<string[]>>;
  selectionMode: 'single' | 'multiple';
  setSelectionMode: Dispatch<SetStateAction<'single' | 'multiple'>>;
}) {
  const { locale, translate: t } = useUiTranslator();
  const number = (value: number) =>
    formatLocalizedNumber(value, locale ?? 'en');
  return (
    <>
      <SelectInput
        id={`${id}-selection-mode`}
        name="selectionMode"
        label={t('How Residents Can Vote')}
        value={selectionMode}
        onChange={(event) => {
          const value = event.currentTarget.value;
          if (value === 'single' || value === 'multiple')
            setSelectionMode(value);
        }}
        options={[
          { value: 'single', label: t('Choose One Option') },
          { value: 'multiple', label: t('Choose Multiple Options') },
        ]}
      />
      {selectionMode === 'multiple' ? (
        <TextInput
          id={`${id}-selection-limit`}
          name="selectionLimit"
          label={t('Maximum Selections (Optional)')}
          inputMode="numeric"
          type="number"
          min={2}
          max={100}
          defaultValue={
            vote.selectionMode === 'multiple' ? (vote.selectionLimit ?? '') : ''
          }
        />
      ) : (
        <input type="hidden" name="selectionLimit" value="1" />
      )}
      <fieldset className="grid gap-space-2 border-0 p-0">
        <legend className="text-body-strong">{t('Poll Options')}</legend>
        {optionRows.map((label, index) => (
          <div
            className="flex min-w-0 items-end gap-space-2"
            key={`option-${index}`}
          >
            <TextInput
              id={`${id}-option-${index}`}
              name="option"
              label={t('Option {number}', {
                number: number(index + 1),
              })}
              value={label}
              onChange={(event) =>
                setOptionRows((current) =>
                  current.map((item, itemIndex) =>
                    itemIndex === index ? event.currentTarget.value : item,
                  ),
                )
              }
              maxLength={200}
            />
            {optionRows.length > 2 ? (
              <Button
                aria-label={t('Remove option {number}', {
                  number: number(index + 1),
                })}
                onClick={() =>
                  setOptionRows((current) =>
                    current.filter((_, optionIndex) => optionIndex !== index),
                  )
                }
                type="button"
                variant="tertiary"
              >
                {t('Remove')}
              </Button>
            ) : null}
          </div>
        ))}
        {optionRows.length < 100 ? (
          <Button
            onClick={() => setOptionRows((current) => [...current, ''])}
            type="button"
            variant="secondary"
          >
            {t('Add Option')}
          </Button>
        ) : null}
      </fieldset>
    </>
  );
}
