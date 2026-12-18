// Create editable P69 duties from a starter or blank definition.
'use client';
import { useState } from 'react';
import {
  saveDutySeriesAction,
  previewDutyScheduleAction,
} from '@/app/duties/actions';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { SelectInput } from '@/components/ui/select-input';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import { Card } from '@/components/ui/record-display';
import { useUiTranslator } from '@/components/ui/language';
import { DUTY_STARTERS } from '@/core/duties/templates';
import {
  dutyScheduleSchema,
  dutySeriesInputSchema,
  type DutyPerson,
  type DutySchedule,
} from '@/core/duties/schemas';
import { DutyScheduleFields } from './schedule-fields';

function personValue(
  person: DutyPerson | undefined,
): { kind: 'membership' | 'roster'; id: string } | null {
  if (!person) return null;
  return { kind: person.kind, id: person.id };
}

export function DutyEditor({ people }: { people: DutyPerson[] }) {
  const { translate: t } = useUiTranslator();
  const firstDate = new Date().toISOString().slice(0, 10);
  const initialSchedule: DutySchedule = {
    kind: 'weekdays',
    startDate: firstDate,
    endDate: null,
    weekdays: [1, 2, 3, 4, 5, 6],
    dueTime: '17:00',
    holiday: 'keep',
  };
  const [starter, setStarter] = useState('');
  const [title, setTitle] = useState('');
  const [location, setLocation] = useState('');
  const [instructions, setInstructions] = useState('');
  const [schedule, setSchedule] = useState<DutySchedule>(initialSchedule);
  const [preview, setPreview] = useState<
    Array<{ nominalDate: string; effectiveDate: string; dueTime: string }>
  >([]);
  const [worker, setWorker] = useState('');
  const [backup, setBackup] = useState('');
  const [reviewer, setReviewer] = useState('');
  const [reviewMode, setReviewMode] = useState<'review' | 'simple'>('review');
  const [coverMode, setCoverMode] = useState<'manual' | 'automatic'>('manual');
  const [proofRule, setProofRule] = useState<'none' | 'optional' | 'required'>(
    'none',
  );

  const person = (value: string) =>
    personValue(
      people.find((candidate) => `${candidate.kind}:${candidate.id}` === value),
    );
  const reviewers = people.filter(
    (candidate) => candidate.kind === 'membership',
  );

  function buildInput(clientRequestId: string | null) {
    return dutySeriesInputSchema.parse({
      id: null,
      title,
      location: location || null,
      instructions,
      schedule,
      worker: person(worker),
      backup: person(backup),
      reviewerMembershipId: reviewMode === 'simple' ? null : reviewer || null,
      coverMode,
      proofRule,
      reviewMode,
      expectedRevision: 0,
      clientRequestId,
    });
  }

  return (
    <Card
      title={t('New Duty')}
      description={t(
        'Choose a starter or define a blank Duty. Nothing is added until you save.',
      )}
    >
      <div className="grid gap-space-5">
        <SelectInput
          id="duty-starter"
          label={t('Starter')}
          value={starter}
          onChange={(event) => {
            const next = event.target.value;
            setStarter(next);
            if (next === '') return;
            const selected = DUTY_STARTERS[Number(next)]!;
            setTitle(selected.title);
            setLocation(selected.location ?? '');
            setInstructions(selected.instructions);
            setSchedule({
              ...selected.schedule,
              startDate: firstDate,
              endDate: null,
            } as DutySchedule);
          }}
          options={[
            { value: '', label: t('Blank Duty') },
            ...DUTY_STARTERS.map((item, index) => ({
              value: String(index),
              label: item.title,
            })),
          ]}
        />
        <TextInput
          id="duty-title"
          label={t('Duty Name')}
          required
          maxLength={120}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
        <TextInput
          id="duty-location"
          label={t('Location (optional)')}
          maxLength={120}
          value={location}
          onChange={(event) => setLocation(event.target.value)}
        />
        <TextAreaInput
          id="duty-instructions"
          label={t('Instructions')}
          required
          maxLength={1000}
          value={instructions}
          onChange={(event) => setInstructions(event.target.value)}
        />
        <DutyScheduleFields schedule={schedule} onChange={setSchedule} />
        <div className="grid gap-space-3 large:grid-cols-2">
          <SelectInput
            id="duty-worker"
            label={t('Worker')}
            value={worker}
            onChange={(event) => setWorker(event.target.value)}
            options={[
              { value: '', label: t('Choose a worker') },
              ...people.map((personItem) => ({
                value: `${personItem.kind}:${personItem.id}`,
                label: personItem.name,
              })),
            ]}
          />
          <SelectInput
            id="duty-backup"
            label={t('Backup (optional)')}
            value={backup}
            onChange={(event) => setBackup(event.target.value)}
            options={[
              { value: '', label: t('No backup') },
              ...people.map((personItem) => ({
                value: `${personItem.kind}:${personItem.id}`,
                label: personItem.name,
              })),
            ]}
          />
          <SelectInput
            id="duty-review-mode"
            label={t('Who checks it?')}
            value={reviewMode}
            onChange={(event) =>
              setReviewMode(event.target.value as 'review' | 'simple')
            }
            options={[
              { value: 'review', label: t('Named independent reviewer') },
              { value: 'simple', label: t('Close on valid submission') },
            ]}
          />
          {reviewMode === 'review' ? (
            <SelectInput
              id="duty-reviewer"
              label={t('Reviewer')}
              value={reviewer}
              onChange={(event) => setReviewer(event.target.value)}
              options={[
                { value: '', label: t('Choose a reviewer') },
                ...reviewers.map((personItem) => ({
                  value: personItem.id,
                  label: personItem.name,
                })),
              ]}
            />
          ) : null}
          <SelectInput
            id="duty-cover"
            label={t('Cover')}
            value={coverMode}
            onChange={(event) =>
              setCoverMode(event.target.value as 'manual' | 'automatic')
            }
            options={[
              { value: 'manual', label: t('Admin arranges cover') },
              { value: 'automatic', label: t('Use the named backup once') },
            ]}
          />
          <SelectInput
            id="duty-proof"
            label={t('Is a file needed?')}
            value={proofRule}
            onChange={(event) =>
              setProofRule(
                event.target.value as 'none' | 'optional' | 'required',
              )
            }
            options={[
              { value: 'none', label: t('No files') },
              { value: 'optional', label: t('Optional files') },
              { value: 'required', label: t('At least one file') },
            ]}
          />
        </div>
        <ModuleActionForm
          action={previewDutyScheduleAction}
          submitLabel={t('Preview Next Five Dates')}
          onSaved={(value) => setPreview(value as typeof preview)}
          input={() => dutyScheduleSchema.parse(schedule)}
        >
          <span />
        </ModuleActionForm>
        {preview.length ? (
          <ul className="grid gap-space-2 text-body">
            {preview.map((date) => (
              <li key={`${date.nominalDate}:${date.dueTime}`}>
                {date.nominalDate === date.effectiveDate
                  ? `${date.effectiveDate}, ${date.dueTime}`
                  : `${date.nominalDate} → ${date.effectiveDate}, ${date.dueTime}`}
              </li>
            ))}
          </ul>
        ) : null}
        <ModuleActionForm
          action={saveDutySeriesAction}
          submitLabel={t('Save Duty')}
          idempotent
          input={(_, clientRequestId) => buildInput(clientRequestId)}
        >
          <span />
        </ModuleActionForm>
      </div>
    </Card>
  );
}
