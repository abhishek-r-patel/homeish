// Preview and configure the three optional P69 source connections.
'use client';
import { useState } from 'react';
import {
  previewDutySourceMatchesAction,
  saveDutyConnectionAction,
} from '@/app/duties/actions';
import { Banner } from '@/components/ui/feedback';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import { useUiTranslator } from '@/components/ui/language';
import {
  dutySourcePreviewInputSchema,
  dutySourceRuleInputSchema,
  type DutyPerson,
  type DutySourceRuleInput,
} from '@/core/duties/schemas';

const SOURCES = [
  ['inspection', 'Inspection issues'],
  ['contract', 'Maintenance contracts'],
  ['inventory', 'Low inventory'],
] as const;

export function DutyConnections({
  people,
  availability,
  rules,
}: {
  people: DutyPerson[];
  availability: Readonly<Record<(typeof SOURCES)[number][0], boolean>>;
  rules: Omit<DutySourceRuleInput, 'clientRequestId'>[];
}) {
  return (
    <div className="grid gap-space-4 large:grid-cols-3">
      {SOURCES.map(([sourceKind, label]) => (
        <ConnectionCard
          availability={availability[sourceKind]}
          key={sourceKind}
          label={label}
          people={people}
          rule={rules.find((row) => row.sourceKind === sourceKind)}
          sourceKind={sourceKind}
        />
      ))}
    </div>
  );
}

function ConnectionCard({
  sourceKind,
  label,
  people,
  availability,
  rule,
}: {
  sourceKind: DutySourceRuleInput['sourceKind'];
  label: string;
  people: DutyPerson[];
  availability: boolean;
  rule?: Omit<DutySourceRuleInput, 'clientRequestId'>;
}) {
  const { translate: t } = useUiTranslator();
  const [enabled, setEnabled] = useState(rule?.enabled ?? false);
  const [worker, setWorker] = useState(
    rule ? `${rule.worker.kind}:${rule.worker.id}` : '',
  );
  const [backup, setBackup] = useState(
    rule?.backup ? `${rule.backup.kind}:${rule.backup.id}` : '',
  );
  const [reviewer, setReviewer] = useState(rule?.reviewerMembershipId ?? '');
  const [preview, setPreview] = useState<number | null>(null);
  const person = (value: string) => {
    const selected = people.find((item) => `${item.kind}:${item.id}` === value);
    return selected
      ? { kind: selected.kind, id: selected.id }
      : { kind: 'membership' as const, id: '' };
  };
  const reviewers = people.filter((item) => item.kind === 'membership');
  return (
    <Card title={t(label)}>
      {!availability ? (
        <Banner tone="info">
          {t('Unavailable while the source module is off.')}
        </Banner>
      ) : (
        <div className="grid gap-space-3">
          <ModuleActionForm
            action={saveDutyConnectionAction}
            submitLabel={enabled ? t('Save Connection') : t('Save Off State')}
            idempotent
            input={(form, clientRequestId) =>
              dutySourceRuleInputSchema.parse({
                sourceKind,
                enabled,
                includeExisting: form.get('includeExisting') === 'true',
                leadDays: Number(form.get('leadDays')),
                deadlineDays: Number(form.get('deadlineDays')),
                workingDays: Number(form.get('workingDays')),
                worker: person(worker),
                backup: backup ? person(backup) : null,
                reviewerMembershipId: reviewer || null,
                coverMode: form.get('coverMode'),
                proofRule: form.get('proofRule'),
                reviewMode: form.get('reviewMode'),
                expectedVersion: Number(form.get('expectedVersion')),
                clientRequestId,
              })
            }
          >
            <input
              name="expectedVersion"
              type="hidden"
              value={rule?.expectedVersion ?? 0}
            />
            <label className="inline-flex min-h-12 items-center gap-space-2">
              <input
                checked={enabled}
                type="checkbox"
                onChange={(event) => setEnabled(event.target.checked)}
              />
              {t('Enable this connection')}
            </label>
            <SelectInput
              id={`${sourceKind}-worker`}
              label={t('Worker')}
              value={worker}
              onChange={(event) => setWorker(event.target.value)}
              options={[
                { value: '', label: t('Choose a worker') },
                ...people.map((item) => ({
                  value: `${item.kind}:${item.id}`,
                  label: item.name,
                })),
              ]}
            />
            <SelectInput
              id={`${sourceKind}-backup`}
              label={t('Backup (optional)')}
              value={backup}
              onChange={(event) => setBackup(event.target.value)}
              options={[
                { value: '', label: t('No backup') },
                ...people.map((item) => ({
                  value: `${item.kind}:${item.id}`,
                  label: item.name,
                })),
              ]}
            />
            <SelectInput
              id={`${sourceKind}-reviewer`}
              label={t('Reviewer')}
              value={reviewer}
              onChange={(event) => setReviewer(event.target.value)}
              options={[
                { value: '', label: t('Choose a reviewer') },
                ...reviewers.map((item) => ({
                  value: item.id,
                  label: item.name,
                })),
              ]}
            />
            <SelectInput
              id={`${sourceKind}-include`}
              name="includeExisting"
              label={t('Existing matches')}
              defaultValue={rule?.includeExisting ? 'true' : 'false'}
              options={[
                { value: 'false', label: t('Start with new events only') },
                { value: 'true', label: t('Include existing matches') },
              ]}
            />
            {sourceKind === 'contract' ? (
              <div className="grid gap-space-3 large:grid-cols-2">
                <TextInput
                  id={`${sourceKind}-lead`}
                  name="leadDays"
                  type="number"
                  min={1}
                  max={365}
                  defaultValue={rule?.leadDays ?? 30}
                  label={t('Lead Days')}
                />
                <TextInput
                  id={`${sourceKind}-deadline`}
                  name="deadlineDays"
                  type="number"
                  min={0}
                  max={365}
                  defaultValue={rule?.deadlineDays ?? 7}
                  label={t('Days Before Expiry')}
                />
              </div>
            ) : (
              <>
                <input name="leadDays" type="hidden" value="30" />
                <input name="deadlineDays" type="hidden" value="7" />
              </>
            )}
            <TextInput
              id={`${sourceKind}-working-days`}
              name="workingDays"
              type="number"
              min={1}
              max={30}
              defaultValue={rule?.workingDays ?? 1}
              label={t('Working Days Until Due')}
            />
            <SelectInput
              id={`${sourceKind}-cover`}
              name="coverMode"
              label={t('Cover')}
              defaultValue={rule?.coverMode ?? 'manual'}
              options={[
                { value: 'manual', label: t('Manual') },
                { value: 'automatic', label: t('Automatic once') },
              ]}
            />
            <SelectInput
              id={`${sourceKind}-proof`}
              name="proofRule"
              label={t('Proof')}
              defaultValue={rule?.proofRule ?? 'none'}
              options={[
                { value: 'none', label: t('No files') },
                { value: 'optional', label: t('Optional') },
                { value: 'required', label: t('Required') },
              ]}
            />
            <SelectInput
              id={`${sourceKind}-review`}
              name="reviewMode"
              label={t('Completion')}
              defaultValue={rule?.reviewMode ?? 'review'}
              options={[
                { value: 'review', label: t('Independent review') },
                { value: 'simple', label: t('Simple finish') },
              ]}
            />
          </ModuleActionForm>
          <ModuleActionForm
            action={previewDutySourceMatchesAction}
            submitLabel={t('Preview Matches')}
            onSaved={(value) =>
              setPreview(
                (value as { matches: number } | undefined)?.matches ?? 0,
              )
            }
            input={(form) =>
              dutySourcePreviewInputSchema.parse({
                sourceKind,
                includeExisting: form.get('includeExisting') === 'true',
                baselineAt: new Date().toISOString(),
              })
            }
          >
            <input name="includeExisting" type="hidden" value="true" />
          </ModuleActionForm>
          {preview !== null ? (
            <p className="text-caption text-ink-muted">
              {t('{count} existing source matches', { count: preview })}
            </p>
          ) : null}
        </div>
      )}
    </Card>
  );
}
