// Edit the offices and candidate rows for a private election draft.
'use client';
import type { Dispatch, SetStateAction } from 'react';
import { Button } from '@/components/ui/button';
import { useUiTranslator } from '@/components/ui/language';
import { TextInput } from '@/components/ui/text-input';
import { formatLocalizedNumber } from '@/core/i18n/format';

export type OfficeDraft = { name: string; candidates: string[] };

export function PollPrivateOfficesEditor({
  id,
  offices,
  setOffices,
}: {
  id: string;
  offices: OfficeDraft[];
  setOffices: Dispatch<SetStateAction<OfficeDraft[]>>;
}) {
  const { locale, translate: t } = useUiTranslator();
  const number = (value: number) =>
    formatLocalizedNumber(value, locale ?? 'en');
  return (
    <div className="grid gap-space-3">
      <p className="text-caption text-ink-muted">
        {t(
          'Private elections are single-select and include None of the above for every office.',
        )}
      </p>
      {offices.map((office, officeIndex) => (
        <fieldset
          className="grid gap-space-2 rounded-md border border-rule p-space-3"
          key={`office-${officeIndex}`}
        >
          <legend className="px-space-1 text-body-strong">
            {t('Office {number}', { number: number(officeIndex + 1) })}
          </legend>
          <TextInput
            id={`${id}-office-${officeIndex}`}
            name={`office-${officeIndex}`}
            label={t('Office name')}
            value={office.name}
            onChange={(event) =>
              setOffices((current) =>
                current.map((item, index) =>
                  index === officeIndex
                    ? { ...item, name: event.currentTarget.value }
                    : item,
                ),
              )
            }
            maxLength={120}
          />
          {office.candidates.map((candidate, candidateIndex) => (
            <div
              className="flex min-w-0 items-end gap-space-2"
              key={`candidate-${candidateIndex}`}
            >
              <TextInput
                id={`${id}-candidate-${officeIndex}-${candidateIndex}`}
                name={`candidate-${officeIndex}`}
                label={t('Candidate {number}', {
                  number: number(candidateIndex + 1),
                })}
                value={candidate}
                onChange={(event) =>
                  setOffices((current) =>
                    current.map((item, index) =>
                      index === officeIndex
                        ? {
                            ...item,
                            candidates: item.candidates.map(
                              (candidateName, itemIndex) =>
                                itemIndex === candidateIndex
                                  ? event.currentTarget.value
                                  : candidateName,
                            ),
                          }
                        : item,
                    ),
                  )
                }
                maxLength={120}
              />
              {office.candidates.length > 1 ? (
                <Button
                  aria-label={t('Remove candidate {number}', {
                    number: number(candidateIndex + 1),
                  })}
                  onClick={() =>
                    setOffices((current) =>
                      current.map((item, index) =>
                        index === officeIndex
                          ? {
                              ...item,
                              candidates: item.candidates.filter(
                                (_, candidateIndexToRemove) =>
                                  candidateIndexToRemove !== candidateIndex,
                              ),
                            }
                          : item,
                      ),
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
          {office.candidates.length < 50 ? (
            <Button
              onClick={() =>
                setOffices((current) =>
                  current.map((item, index) =>
                    index === officeIndex
                      ? {
                          ...item,
                          candidates: [...item.candidates, ''],
                        }
                      : item,
                  ),
                )
              }
              type="button"
              variant="secondary"
            >
              {t('Add candidate')}
            </Button>
          ) : null}
          {offices.length > 1 ? (
            <Button
              onClick={() =>
                setOffices((current) =>
                  current.filter((_, index) => index !== officeIndex),
                )
              }
              type="button"
              variant="tertiary"
            >
              {t('Remove office')}
            </Button>
          ) : null}
        </fieldset>
      ))}
      {offices.length < 20 ? (
        <Button
          onClick={() =>
            setOffices((current) => [
              ...current,
              { name: '', candidates: [''] },
            ])
          }
          type="button"
          variant="secondary"
        >
          {t('Add office')}
        </Button>
      ) : null}
    </div>
  );
}
