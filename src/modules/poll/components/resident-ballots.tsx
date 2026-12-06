// Render public and private unit ballots without exposing private choices.
'use client';
import { CheckboxInput, RadioInput } from '@/components/ui/choice-controls';
import { useUiTranslator } from '@/components/ui/language';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import {
  pollPrivateBallotInputSchema,
  pollPublicBallotInputSchema,
} from '@/modules/poll/schemas/poll-inputs';
import type { PollMemberVote } from '@/modules/poll/schemas/validation';
import { useId, useState } from 'react';

function ballotActionInput(form: FormData, name: string) {
  return form.getAll(name).map((value) => String(value));
}

function UnitPublicBallot({
  vote,
  options,
  unit,
  action,
}: {
  vote: PollMemberVote['vote'];
  options: NonNullable<PollMemberVote['options']>;
  unit: PollMemberVote['units'][number];
  action: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const selectedOptionIds = unit.myOptionIds ?? [];
  return (
    <Card
      title={t('Vote for Unit {unit}', { unit: unit.unitLabel })}
      description={t(
        'Your unit’s ballot can be changed until the poll closes.',
      )}
    >
      <ModuleActionForm
        action={action}
        submitLabel={t(unit.submitted ? 'Update Ballot' : 'Submit Ballot')}
        input={(form) =>
          pollPublicBallotInputSchema.parse({
            voteId: vote.id,
            unitId: unit.unitId,
            optionIds: ballotActionInput(form, 'optionId'),
          })
        }
      >
        <fieldset className="grid gap-space-2 border-0 p-0">
          <legend className="text-body-strong">
            {t(
              vote.selectionMode === 'single'
                ? 'Choose One Option'
                : 'Choose One or More Options',
            )}
          </legend>
          {vote.selectionMode === 'single'
            ? options.map((option, index) => (
                <RadioInput
                  key={option.id}
                  id={`${id}-option-${index}`}
                  name="optionId"
                  value={option.id}
                  defaultChecked={selectedOptionIds.includes(option.id)}
                  label={option.label}
                  required={index === 0}
                />
              ))
            : options.map((option, index) => (
                <CheckboxInput
                  key={option.id}
                  id={`${id}-option-${index}`}
                  name="optionId"
                  value={option.id}
                  defaultChecked={selectedOptionIds.includes(option.id)}
                  label={option.label}
                />
              ))}
        </fieldset>
      </ModuleActionForm>
    </Card>
  );
}

function PrivateBallot({
  vote,
  offices,
  unit,
  action,
}: {
  vote: PollMemberVote['vote'];
  offices: NonNullable<PollMemberVote['offices']>;
  unit: PollMemberVote['units'][number];
  action: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const [review, setReview] = useState(false);
  const [choices, setChoices] = useState<Record<string, string>>({});
  if (review) {
    return (
      <Card
        title={t('Review Private Ballot for Unit {unit}', {
          unit: unit.unitLabel,
        })}
      >
        <p className="text-body text-ink-muted">
          {t(
            'Check each choice. After you confirm, you cannot submit another private ballot.',
          )}
        </p>
        <ul className="grid gap-space-1">
          {offices.map((office) => (
            <li className="text-body" key={office.id}>
              {office.name}:{' '}
              {office.candidates.find(
                (candidate) => candidate.id === choices[office.id],
              )?.name ?? t('None of the Above')}
            </li>
          ))}
        </ul>
        <ModuleActionForm
          action={action}
          submitLabel={t('Confirm and Submit Ballot')}
          confirmMessage={t(
            'Submit this private ballot? You cannot change it after submission.',
          )}
          input={(form) => {
            const officeIds = ballotActionInput(form, 'officeId');
            const candidateIds = ballotActionInput(form, 'candidateId');
            return pollPrivateBallotInputSchema.parse({
              voteId: vote.id,
              unitId: unit.unitId,
              choices: officeIds.map((officeId, index) => ({
                officeId,
                candidateId: candidateIds[index] || null,
              })),
            });
          }}
        >
          {offices.map((office) => (
            <div key={office.id}>
              <input type="hidden" name="officeId" value={office.id} />
              <input
                type="hidden"
                name="candidateId"
                value={
                  choices[office.id] === 'nota'
                    ? ''
                    : (choices[office.id] ?? '')
                }
              />
            </div>
          ))}
          <p className="text-caption text-ink-muted">
            {t(
              'After submission, this page will only confirm that your ballot was received.',
            )}
          </p>
        </ModuleActionForm>
        <button
          className="min-h-12 rounded-md px-space-3 text-brand underline focus-visible:outline-2 focus-visible:outline-focus"
          onClick={() => setReview(false)}
          type="button"
        >
          {t('Return to Ballot')}
        </button>
      </Card>
    );
  }
  return (
    <Card
      title={t('Private Ballot for Unit {unit}', { unit: unit.unitLabel })}
      description={t(
        'Your choices are not linked to your unit in the stored results. You can submit once.',
      )}
    >
      <p className="mb-space-3 text-body text-ink-muted">
        {t(
          'You are voting for unit {unit}. Choose one candidate or None of the above for each office, then review your ballot.',
          { unit: unit.unitLabel },
        )}
      </p>
      {offices.map((office, officeIndex) => (
        <fieldset
          className="mb-space-4 grid gap-space-2 border-0 p-0"
          key={office.id}
        >
          <legend className="text-body-strong">{office.name}</legend>
          {office.candidates.map((candidate, candidateIndex) => (
            <RadioInput
              key={candidate.id}
              id={`${id}-${officeIndex}-${candidateIndex}`}
              name={office.id}
              value={candidate.id}
              checked={choices[office.id] === candidate.id}
              onChange={() =>
                setChoices((current) => ({
                  ...current,
                  [office.id]: candidate.id,
                }))
              }
              label={candidate.name}
            />
          ))}
          <RadioInput
            id={`${id}-${officeIndex}-nota`}
            name={office.id}
            value="nota"
            checked={choices[office.id] === 'nota'}
            onChange={() =>
              setChoices((current) => ({ ...current, [office.id]: 'nota' }))
            }
            label={t('None of the Above')}
          />
        </fieldset>
      ))}
      <button
        className="inline-flex min-h-12 items-center justify-center rounded-md bg-brand px-space-4 text-body-strong text-on-brand outline-none hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-60"
        disabled={
          offices.length === 0 ||
          offices.some((office) => choices[office.id] === undefined)
        }
        onClick={() => setReview(true)}
        type="button"
      >
        {t('Review Ballot')}
      </button>
    </Card>
  );
}

export function ResidentPollBallots({
  detail,
  publicAction,
  privateAction,
}: {
  detail: PollMemberVote;
  publicAction: ModuleFormAction;
  privateAction: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const representatives = detail.units.filter((unit) => unit.isRepresentative);
  return detail.vote.votingType === 'public'
    ? representatives.map((unit) => (
        <UnitPublicBallot
          key={unit.unitId}
          vote={detail.vote}
          options={detail.options ?? []}
          unit={unit}
          action={publicAction}
        />
      ))
    : representatives.map((unit) =>
        unit.submitted ? (
          <Card
            key={unit.unitId}
            title={t('Ballot Received for Unit {unit}', {
              unit: unit.unitLabel,
            })}
          >
            <p className="text-body text-ink-muted">
              {t(
                'Your private ballot was received. Your choices are not displayed here.',
              )}
            </p>
          </Card>
        ) : (
          <PrivateBallot
            key={unit.unitId}
            vote={detail.vote}
            offices={detail.offices ?? []}
            unit={unit}
            action={privateAction}
          />
        ),
      );
}
