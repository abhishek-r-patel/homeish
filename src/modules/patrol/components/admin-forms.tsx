// Let administrators manage patrol checkpoints, schedules and incidents and review missed rounds; committee members read only.
'use client';
import { CheckboxInput } from '@/components/ui/choice-controls';
import { TimePicker, type TimeParts } from '@/components/ui/date-time-inputs';
import { useUiTranslator } from '@/components/ui/language';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { SelectInput } from '@/components/ui/select-input';
import { TextInput } from '@/components/ui/text-input';
import {
  patrolCheckpointInputSchema,
  patrolScheduleInputSchema,
  type PatrolCheckpoint,
  type PatrolSchedule,
} from '@/modules/patrol/schemas/validation';
import { useId, useState } from 'react';
import { type PatrolActions } from './shared';

export function toParts(value: string): TimeParts {
  const [hours = 0, minutes = 0] = value.split(':').map(Number);
  return {
    hour: String(hours % 12 === 0 ? 12 : hours % 12),
    minute: String(minutes).padStart(2, '0'),
    period: hours >= 12 ? 'PM' : 'AM',
  };
}

export function fromParts(parts: TimeParts) {
  const hour = (Number(parts.hour) % 12) + (parts.period === 'PM' ? 12 : 0);
  return `${String(hour).padStart(2, '0')}:${parts.minute.padStart(2, '0')}`;
}

export const summaryClass =
  'min-h-12 cursor-pointer content-center text-brand underline focus-visible:outline-2 focus-visible:outline-focus';

export function CheckpointForm({
  checkpoint,
  actions,
}: {
  checkpoint: PatrolCheckpoint | null;
  actions: PatrolActions;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <ModuleActionForm
      action={actions.saveCheckpoint}
      idempotent
      submitLabel={
        checkpoint
          ? t('Save {name}', { name: checkpoint.name })
          : t('Add checkpoint')
      }
      input={(form, clientRequestId) =>
        patrolCheckpointInputSchema.parse({
          checkpointId: checkpoint?.id ?? null,
          name: String(form.get('name') ?? ''),
          locationNote: String(form.get('locationNote') ?? ''),
          expectedVersion: checkpoint?.version ?? null,
          clientRequestId,
        })
      }
    >
      <TextInput
        id={`${id}-name`}
        name="name"
        label={t('Checkpoint name')}
        helpText={t('For example Main gate, Tower B terrace or Pump room.')}
        required
        maxLength={80}
        defaultValue={checkpoint?.name}
        autoComplete="off"
      />
      <TextInput
        id={`${id}-location`}
        name="locationNote"
        label={t('Where the sticker is (optional)')}
        maxLength={200}
        defaultValue={checkpoint?.location_note ?? ''}
        autoComplete="off"
      />
      {checkpoint ? null : (
        <p className="text-caption text-ink-muted">
          {t(
            'A 6-character code is created automatically and printed under the QR code.',
          )}
        </p>
      )}
    </ModuleActionForm>
  );
}

export function ScheduleForm({
  schedule,
  checkpoints,
  actions,
}: {
  schedule: PatrolSchedule | null;
  checkpoints: readonly PatrolCheckpoint[];
  actions: PatrolActions;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const [start, setStart] = useState<TimeParts>(
    toParts(schedule?.shift_start ?? '22:00'),
  );
  const [end, setEnd] = useState<TimeParts>(
    toParts(schedule?.shift_end ?? '06:00'),
  );
  const interval = schedule?.interval_minutes ?? 120;
  const inHours = interval % 60 === 0;
  const included = new Set(
    schedule?.checkpoints.map((link) => link.checkpoint_id) ?? [],
  );
  return (
    <ModuleActionForm
      action={actions.saveSchedule}
      idempotent
      submitLabel={
        schedule ? t('Save {name}', { name: schedule.name }) : t('Add schedule')
      }
      input={(form, clientRequestId) =>
        patrolScheduleInputSchema.parse({
          scheduleId: schedule?.id ?? null,
          name: String(form.get('name') ?? ''),
          shiftStart: fromParts(start),
          shiftEnd: fromParts(end),
          intervalMinutes:
            Number(form.get('interval')) *
            (form.get('intervalUnit') === 'hours' ? 60 : 1),
          graceMinutes: Number(form.get('grace')),
          checkpointIds: form.getAll('checkpointIds').map(String),
          expectedVersion: schedule?.version ?? null,
          clientRequestId,
        })
      }
    >
      <TextInput
        id={`${id}-name`}
        name="name"
        label={t('Schedule name')}
        helpText={t('For example Night shift.')}
        required
        maxLength={80}
        defaultValue={schedule?.name}
        autoComplete="off"
      />
      <TimePicker
        id={`${id}-start`}
        label={t('Shift starts')}
        required
        value={start}
        onChange={setStart}
      />
      <TimePicker
        id={`${id}-end`}
        label={t('Shift ends')}
        helpText={t('An end time before the start runs past midnight.')}
        required
        value={end}
        onChange={setEnd}
      />
      <div className="grid gap-space-3 medium:grid-cols-2">
        <TextInput
          id={`${id}-interval`}
          name="interval"
          type="number"
          inputMode="numeric"
          label={t('A round every')}
          required
          min={1}
          max={720}
          defaultValue={inHours ? interval / 60 : interval}
        />
        <SelectInput
          id={`${id}-unit`}
          name="intervalUnit"
          label={t('Unit')}
          defaultValue={inHours ? 'hours' : 'minutes'}
          options={[
            { value: 'hours', label: t('Hours') },
            { value: 'minutes', label: t('Minutes') },
          ]}
        />
      </div>
      <TextInput
        id={`${id}-grace`}
        name="grace"
        type="number"
        inputMode="numeric"
        label={t('Grace period (minutes)')}
        helpText={t(
          'Extra time after a round ends before a checkpoint counts as missed.',
        )}
        required
        min={0}
        max={120}
        defaultValue={schedule?.grace_minutes ?? 15}
      />
      <fieldset className="grid gap-space-1 border-0 p-0">
        <legend className="text-body-strong">
          {t('Checkpoints in each round')}
        </legend>
        {checkpoints.length === 0 ? (
          <p className="text-caption text-ink-muted">
            {t('Add an active checkpoint first.')}
          </p>
        ) : (
          checkpoints.map((checkpoint) => (
            <CheckboxInput
              key={checkpoint.id}
              id={`${id}-checkpoint-${checkpoint.id}`}
              name="checkpointIds"
              value={checkpoint.id}
              label={checkpoint.name}
              defaultChecked={schedule ? included.has(checkpoint.id) : true}
            />
          ))
        )}
      </fieldset>
    </ModuleActionForm>
  );
}
