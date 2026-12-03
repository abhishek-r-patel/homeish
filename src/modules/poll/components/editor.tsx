// Let administrators edit all mutable draft settings and ballot configuration.
'use client';
import { CheckboxInput } from '@/components/ui/choice-controls';
import { useUiTranslator } from '@/components/ui/language';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import {
  pollDraftInputSchema,
  pollDraftSaveInputSchema,
} from '@/modules/poll/schemas/poll-inputs';
import type { PollAdminVote } from '@/modules/poll/schemas/validation';
import Link from 'next/link';
import { useId, useState } from 'react';
import { PollDateTimePicker } from './admin-date-time';
import {
  PollPrivateOfficesEditor,
  type OfficeDraft,
} from './editor-private-offices';
import { PollPublicOptionsEditor } from './editor-public-options';

function ballotDraftFormValue(form: FormData, offices: readonly OfficeDraft[]) {
  const opensAt = String(form.get('opensAt') ?? '');
  const closesAt = String(form.get('closesAt') ?? '');
  const override = form.get('tenantVotingOverride');
  const selectionMode = form.get('selectionMode') ?? 'single';
  const rawLimit = String(form.get('selectionLimit') ?? '');
  return pollDraftInputSchema.parse({
    title: String(form.get('title') ?? ''),
    instructions: String(form.get('instructions') ?? '') || null,
    opensAt: opensAt || null,
    closesAt: closesAt || null,
    selectionMode,
    selectionLimit:
      selectionMode === 'single'
        ? 1
        : rawLimit === ''
          ? null
          : Number(rawLimit),
    tenantVotingOverride: override === 'default' ? null : override === 'true',
    blockIds: form.getAll('blockId').map(String),
    options: form
      .getAll('option')
      .map((label) => String(label).trim())
      .filter(Boolean)
      .map((label) => ({ label })),
    offices: offices
      .map((office, index) => ({
        name: String(form.get(`office-${index}`) ?? ''),
        candidates: form
          .getAll(`candidate-${index}`)
          .map((name) => String(name).trim())
          .filter(Boolean)
          .map((name) => ({ name })),
      }))
      .filter((office) => office.name || office.candidates.length > 0),
  });
}

export function PollDraftEditor({
  detail,
  blocks,
  action,
}: {
  detail: PollAdminVote;
  blocks: readonly { id: string; name: string }[];
  action: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const { vote } = detail;
  const id = useId();
  const [optionRows, setOptionRows] = useState(
    vote.votingType === 'public'
      ? detail.options.map(({ label }) => label)
      : ['', ''],
  );
  const [offices, setOffices] = useState<OfficeDraft[]>(
    vote.votingType === 'private'
      ? detail.offices.map((office) => ({
          name: office.name,
          candidates: office.candidates.map(({ name }) => name),
        }))
      : [{ name: '', candidates: [''] }],
  );
  const [selectionMode, setSelectionMode] = useState(vote.selectionMode);
  const [tenantOverride, setTenantOverride] = useState(
    vote.tenantVotingOverride === null
      ? 'default'
      : String(vote.tenantVotingOverride),
  );
  return (
    <section className="grid gap-space-4">
      <Link
        className="text-brand underline focus-visible:outline-2 focus-visible:outline-focus"
        href={`/admin/polls/${vote.id}`}
      >
        {t('Back to poll details')}
      </Link>
      <Card
        title={t('Edit poll draft')}
        description={t(
          'A draft can be changed until it is scheduled or opened. The voter list is frozen when voting is scheduled or opened.',
        )}
      >
        <ModuleActionForm
          action={action}
          submitLabel={t('Save draft')}
          input={(form) =>
            pollDraftSaveInputSchema.parse({
              voteId: vote.id,
              expectedRevision: vote.revision,
              draft: ballotDraftFormValue(form, offices),
            })
          }
        >
          <TextInput
            id={`${id}-title`}
            name="title"
            label={t('Poll title')}
            defaultValue={vote.title}
            maxLength={150}
          />
          <TextAreaInput
            id={`${id}-instructions`}
            name="instructions"
            label={t(
              vote.votingType === 'private'
                ? 'Instructions (required before opening)'
                : 'Instructions (optional)',
            )}
            defaultValue={vote.instructions ?? ''}
            maxLength={2000}
          />
          <PollDateTimePicker
            key={`open-${vote.opensAt ?? ''}`}
            id={`${id}-opens`}
            label={t('Planned opening')}
            value={vote.opensAt}
            fieldName="opensAt"
          />
          <PollDateTimePicker
            key={`close-${vote.closesAt ?? ''}`}
            id={`${id}-closes`}
            label={t('Closing')}
            value={vote.closesAt}
            fieldName="closesAt"
          />
          <SelectInput
            id={`${id}-tenant`}
            name="tenantVotingOverride"
            label={t('Tenant voting for this poll')}
            value={tenantOverride}
            onChange={(event) => setTenantOverride(event.currentTarget.value)}
            options={[
              { value: 'default', label: t('Use society default') },
              { value: 'false', label: t('Owners only') },
              { value: 'true', label: t('Owners and tenants') },
            ]}
          />
          {vote.votingType === 'public' ? (
            <PollPublicOptionsEditor
              vote={vote}
              id={id}
              optionRows={optionRows}
              setOptionRows={setOptionRows}
              selectionMode={selectionMode}
              setSelectionMode={setSelectionMode}
            />
          ) : (
            <PollPrivateOfficesEditor
              id={id}
              offices={offices}
              setOffices={setOffices}
            />
          )}
          {blocks.length ? (
            <fieldset className="grid gap-space-2 border-0 p-0">
              <legend className="text-body-strong">{t('Voting area')}</legend>
              <p className="text-caption text-ink-muted">
                {t('Leave all blocks unchecked to include the whole society.')}
              </p>
              {blocks.map((block, index) => (
                <CheckboxInput
                  key={block.id}
                  id={`${id}-block-${index}`}
                  name="blockId"
                  value={block.id}
                  defaultChecked={vote.blockIds.includes(block.id)}
                  label={block.name}
                />
              ))}
            </fieldset>
          ) : (
            <p className="text-caption text-ink-muted">
              {t(
                'No active blocks are available; this poll covers the whole society.',
              )}
            </p>
          )}
        </ModuleActionForm>
      </Card>
    </section>
  );
}
