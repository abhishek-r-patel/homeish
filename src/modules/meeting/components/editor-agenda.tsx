// Edit meeting agenda items and apply a reusable agenda template.
'use client';
import { useId, useMemo, useState } from 'react';
import { useUiTranslator } from '@/components/ui/language';
import { formatLocalizedNumber, formatLocalizedTime } from '@/core/i18n/format';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { SelectInput } from '@/components/ui/select-input';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import { deriveAgendaTiming } from '@/modules/meeting/server/agenda';
import {
  MEETING_AGENDA_DESCRIPTION_MAX,
  MEETING_AGENDA_DURATION_MAX,
  MEETING_AGENDA_LIMIT,
  MEETING_AGENDA_TITLE_MAX,
  type MeetingType,
} from '@/modules/meeting/schemas/validation';
import type { MeetingAgendaTemplate } from '@/modules/meeting/schemas/template-validation';
export type AgendaDraft = {
  key: string;
  title: string;
  description: string;
  durationMinutes: string;
};
export function AgendaEditor({
  items,
  onChange,
  startsAt = null,
  legendLabel = 'Agenda',
}: {
  items: AgendaDraft[];
  onChange: (items: AgendaDraft[]) => void;
  startsAt?: string | null;
  legendLabel?: string;
}) {
  const { locale, translate: t } = useUiTranslator();
  const number = (value: number) =>
    formatLocalizedNumber(value, locale ?? 'en');
  const id = useId();
  const timing = useMemo(
    () =>
      deriveAgendaTiming(
        startsAt,
        items.map((item) => ({
          durationMinutes:
            item.durationMinutes === '' ? null : Number(item.durationMinutes),
        })),
      ),
    [items, startsAt],
  );
  function update(index: number, patch: Partial<AgendaDraft>) {
    onChange(
      items.map((item, position) =>
        position === index ? { ...item, ...patch } : item,
      ),
    );
  }
  function move(index: number, offset: -1 | 1) {
    const target = index + offset;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    [next[index], next[target]] = [next[target]!, next[index]!];
    onChange(next);
  }
  return (
    <fieldset className="grid min-w-0 gap-space-3">
      <legend className="text-body-strong">{t(legendLabel)}</legend>
      {items.length === 0 ? (
        <p className="text-caption text-ink-muted">
          {t('No agenda items yet.')}
        </p>
      ) : (
        <ol className="grid gap-space-4">
          {items.map((item, index) => (
            <li
              key={item.key}
              className="grid min-w-0 gap-space-2 rounded-md border border-rule p-space-3"
            >
              <TextInput
                id={`${id}-${item.key}-title`}
                label={t('Agenda item {number} title', {
                  number: number(index + 1),
                })}
                value={item.title}
                maxLength={MEETING_AGENDA_TITLE_MAX}
                onChange={(event) =>
                  update(index, { title: event.currentTarget.value })
                }
              />
              <TextAreaInput
                id={`${id}-${item.key}-description`}
                label={t('Agenda item {number} details (optional)', {
                  number: number(index + 1),
                })}
                value={item.description}
                maxLength={MEETING_AGENDA_DESCRIPTION_MAX}
                rows={2}
                onChange={(event) =>
                  update(index, { description: event.currentTarget.value })
                }
              />
              <TextInput
                id={`${id}-${item.key}-duration`}
                label={t('Duration in minutes (optional)')}
                type="number"
                inputMode="numeric"
                min={1}
                max={MEETING_AGENDA_DURATION_MAX}
                value={item.durationMinutes}
                onChange={(event) =>
                  update(index, { durationMinutes: event.currentTarget.value })
                }
              />
              {startsAt && timing[index]?.estimatedStartsAt ? (
                <p className="text-caption text-ink-muted">
                  {timing[index].estimatedEndsAt
                    ? t('Estimated time: {start} to {end}', {
                        start: formatLocalizedTime(
                          new Date(timing[index].estimatedStartsAt),
                          locale ?? 'en',
                          { timeZone: 'Asia/Kolkata' },
                        ),
                        end: formatLocalizedTime(
                          new Date(timing[index].estimatedEndsAt),
                          locale ?? 'en',
                          { timeZone: 'Asia/Kolkata' },
                        ),
                      })
                    : t(
                        'Estimated start: {start}. Add a duration to continue.',
                        {
                          start: formatLocalizedTime(
                            new Date(timing[index].estimatedStartsAt),
                            locale ?? 'en',
                            { timeZone: 'Asia/Kolkata' },
                          ),
                        },
                      )}
                </p>
              ) : startsAt ? (
                <p className="text-caption text-ink-muted">
                  {t(
                    'Estimated time unavailable after an item without a duration.',
                  )}
                </p>
              ) : null}
              <div className="flex flex-wrap gap-space-2">
                <Button
                  type="button"
                  variant="tertiary"
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                >
                  {t('Move item {number} up', { number: number(index + 1) })}
                </Button>
                <Button
                  type="button"
                  variant="tertiary"
                  disabled={index === items.length - 1}
                  onClick={() => move(index, 1)}
                >
                  {t('Move item {number} down', { number: number(index + 1) })}
                </Button>
                <Button
                  type="button"
                  variant="tertiary"
                  onClick={() =>
                    onChange(items.filter((_, position) => position !== index))
                  }
                >
                  {t('Remove item {number}', { number: number(index + 1) })}
                </Button>
              </div>
            </li>
          ))}
        </ol>
      )}
      <Button
        type="button"
        variant="secondary"
        disabled={items.length >= MEETING_AGENDA_LIMIT}
        onClick={() =>
          onChange([
            ...items,
            {
              key: crypto.randomUUID(),
              title: '',
              description: '',
              durationMinutes: '',
            },
          ])
        }
      >
        {t('Add agenda item')}
      </Button>
    </fieldset>
  );
}

export function TemplatePicker({
  agenda,
  meetingType,
  onApply,
  templates,
}: {
  agenda: AgendaDraft[];
  meetingType: MeetingType;
  onApply: (items: AgendaDraft[]) => void;
  templates: MeetingAgendaTemplate[];
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const [selectedId, setSelectedId] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const available = templates.filter(
    (template) =>
      template.archivedAt === null &&
      template.meetingTypes.includes(meetingType),
  );
  const selected = available.find((template) => template.id === selectedId);

  function apply() {
    if (!selected) return;
    onApply(
      selected.items.map((item) => ({
        key: crypto.randomUUID(),
        title: item.title,
        description: item.description ?? '',
        durationMinutes:
          item.suggestedDurationMinutes === null
            ? ''
            : String(item.suggestedDurationMinutes),
      })),
    );
  }

  if (available.length === 0) {
    return (
      <p className="text-caption text-ink-muted">
        {t(
          'No active template matches this meeting type. You can create one below.',
        )}
      </p>
    );
  }
  return (
    <div className="grid gap-space-2">
      <SelectInput
        id={`${id}-template`}
        label={t('Use an agenda template (optional)')}
        value={selected?.id ?? ''}
        placeholder={t('Choose a template')}
        options={available.map((template) => ({
          value: template.id,
          label: template.name,
        }))}
        onChange={(event) => setSelectedId(event.currentTarget.value)}
      />
      <Button
        type="button"
        variant="secondary"
        disabled={!selected}
        onClick={() => {
          if (agenda.length === 0) {
            apply();
          } else {
            setConfirmOpen(true);
          }
        }}
      >
        {t('Apply template')}
      </Button>
      <ConfirmDialog
        actionLabel={t('Apply template')}
        description={t(
          'The copied template items replace the current agenda, stay editable and are not saved until you save the meeting.',
        )}
        id={`${id}-template-confirm`}
        onConfirm={() => {
          setConfirmOpen(false);
          apply();
        }}
        onOpenChange={setConfirmOpen}
        open={confirmOpen}
        title={t('Replace the current agenda?')}
      />
    </div>
  );
}
