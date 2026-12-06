// Manage society agenda templates without changing existing meeting copies.
'use client';
import { CheckboxInput } from '@/components/ui/choice-controls';
import { useUiTranslator } from '@/components/ui/language';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import {
  meetingAgendaTemplateArchiveInputSchema,
  meetingAgendaTemplateInputSchema,
  type MeetingAgendaTemplate,
} from '@/modules/meeting/schemas/template-validation';
import {
  MEETING_TEMPLATE_NAME_MAX,
  MEETING_TYPES,
  type MeetingType,
} from '@/modules/meeting/schemas/validation';
import { useId, useState } from 'react';
import { AgendaEditor, type AgendaDraft } from './editor-agenda';
import { MEETING_TYPE_NAMES } from './shared';
export function AgendaTemplateManager({
  saveAction,
  archiveAction,
  templates,
}: {
  saveAction: ModuleFormAction;
  archiveAction: ModuleFormAction;
  templates: MeetingAgendaTemplate[];
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const [selectedId, setSelectedId] = useState('');
  const selected = templates.find((template) => template.id === selectedId);
  const [name, setName] = useState(selected?.name ?? '');
  const [meetingTypes, setMeetingTypes] = useState<MeetingType[]>(
    selected?.meetingTypes ?? ['agm'],
  );
  const [items, setItems] = useState<AgendaDraft[]>(() =>
    selected
      ? selected.items.map((item) => ({
          key: crypto.randomUUID(),
          title: item.title,
          description: item.description ?? '',
          durationMinutes:
            item.suggestedDurationMinutes === null
              ? ''
              : String(item.suggestedDurationMinutes),
        }))
      : [
          {
            key: crypto.randomUUID(),
            title: '',
            description: '',
            durationMinutes: '',
          },
        ],
  );

  function choose(value: string) {
    setSelectedId(value);
    const next = templates.find((template) => template.id === value);
    setName(next?.name ?? '');
    setMeetingTypes(next?.meetingTypes ?? ['agm']);
    setItems(
      next
        ? next.items.map((item) => ({
            key: crypto.randomUUID(),
            title: item.title,
            description: item.description ?? '',
            durationMinutes:
              item.suggestedDurationMinutes === null
                ? ''
                : String(item.suggestedDurationMinutes),
          }))
        : [
            {
              key: crypto.randomUUID(),
              title: '',
              description: '',
              durationMinutes: '',
            },
          ],
    );
  }

  return (
    <Card
      title={t('Agenda Templates')}
      description={t(
        'Shared with this society. Changes affect future uses only; copied meeting agendas stay unchanged.',
      )}
    >
      <div className="grid min-w-0 gap-space-4">
        <SelectInput
          id={`${id}-selected`}
          label={t('Template to Manage')}
          value={selectedId}
          options={[
            { value: '', label: t('New Template') },
            ...templates.map((template) => ({
              value: template.id,
              label: `${template.name}${template.archivedAt ? ` ${t('(Archived)')}` : ''}`,
            })),
          ]}
          onChange={(event) => choose(event.currentTarget.value)}
        />
        <ModuleActionForm
          action={saveAction}
          idempotent={!selected}
          submitLabel={t(selected ? 'Save Template' : 'Create Template')}
          input={(_form, clientRequestId) => {
            if (!clientRequestId && !selected) {
              throw new Error('The request identifier is unavailable.');
            }
            return meetingAgendaTemplateInputSchema.parse({
              templateId: selected?.id ?? null,
              expectedVersion: selected?.version ?? null,
              clientRequestId: clientRequestId ?? crypto.randomUUID(),
              template: {
                name,
                meetingTypes,
                items: items.map((item) => ({
                  title: item.title,
                  description: item.description || null,
                  suggestedDurationMinutes:
                    item.durationMinutes === ''
                      ? null
                      : Number(item.durationMinutes),
                })),
              },
            });
          }}
        >
          <TextInput
            id={`${id}-name`}
            label={t('Template Name')}
            maxLength={MEETING_TEMPLATE_NAME_MAX}
            required
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
          />
          <fieldset className="grid gap-space-2">
            <legend className="text-body-strong">{t('Meeting Types')}</legend>
            {MEETING_TYPES.map((type) => (
              <CheckboxInput
                key={type}
                id={`${id}-type-${type}`}
                label={t(MEETING_TYPE_NAMES[type])}
                checked={meetingTypes.includes(type)}
                onChange={(event) => {
                  const checked = event.currentTarget.checked;
                  setMeetingTypes((current) =>
                    checked
                      ? [...new Set([...current, type])]
                      : current.filter((value) => value !== type),
                  );
                }}
              />
            ))}
          </fieldset>
          <AgendaEditor
            items={items}
            onChange={setItems}
            legendLabel="Template agenda"
          />
        </ModuleActionForm>
        {selected ? (
          <ModuleActionForm
            action={archiveAction}
            submitLabel={t(
              selected.archivedAt ? 'Restore Template' : 'Archive Template',
            )}
            input={() =>
              meetingAgendaTemplateArchiveInputSchema.parse({
                templateId: selected.id,
                expectedVersion: selected.version,
                archived: selected.archivedAt === null,
              })
            }
            confirmMessage={
              selected.archivedAt
                ? undefined
                : t(
                    'Archive this template? Existing meeting agendas will not change.',
                  )
            }
          >
            <p className="text-caption text-ink-muted">
              {t(
                selected.archivedAt
                  ? 'Restored templates return to the meeting template picker.'
                  : 'Archived templates stay available here and can be restored later.',
              )}
            </p>
          </ModuleActionForm>
        ) : null}
      </div>
    </Card>
  );
}
