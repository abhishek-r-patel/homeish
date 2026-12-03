// Capture a confirmed resident or guard SOS raise request.
'use client';

import { Button } from '@/components/ui/button';
import { RadioGroup } from '@/components/ui/choice-controls';
import { Combobox } from '@/components/ui/combobox';
import { ConfirmDialog } from '@/components/ui/dialog';
import { useUiTranslator } from '@/components/ui/language';
import type { ModuleFormAction } from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import {
  SOS_CATEGORIES,
  SOS_NOTE_MAX,
  sosCategorySchema,
  sosRaiseInputSchema,
  type SosCategory,
  type SosWorkspace,
} from '@/modules/sos/schemas/validation';
import {
  SOS_CATEGORY_LABELS,
  SOS_EMERGENCY_NOTICE,
  sosRecipientSummary,
} from '@/modules/sos/server/presentation';
import { useId, useRef, useState } from 'react';
import { ActionMessage, useSosAction } from './action-state';
import type { SosAudience } from './workspace';

export function SosRaiseForm({
  workspace,
  audience,
  action,
}: {
  workspace: SosWorkspace & { can_edit_settings?: boolean };
  audience: SosAudience;
  action: ModuleFormAction;
}) {
  const { locale, translate: t, translateFeedback } = useUiTranslator();
  const id = useId();
  const retryId = useRef<string | null>(null);
  const [category, setCategory] = useState<SosCategory | null>(null);
  const [unitId, setUnitId] = useState<string | null>(
    audience === 'resident' && workspace.my_units.length === 1
      ? workspace.my_units[0]!.id
      : null,
  );
  const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const { pending, result, run, reset } = useSosAction(action);
  const isGuard = audience === 'guard';
  const unitChoices = isGuard ? workspace.units : workspace.my_units;
  const unitLabel = unitChoices.find((unit) => unit.id === unitId)?.label;
  const needsUnit = !isGuard && !unitId;

  function prepare() {
    reset();
    if (!category) {
      setLocalError('Choose what kind of emergency this is.');
      return;
    }
    if (needsUnit) {
      setLocalError(`Choose your ${workspace.unit_label.toLowerCase()}.`);
      return;
    }
    if (note.trim().length > SOS_NOTE_MAX) {
      setLocalError(`Keep the note under ${SOS_NOTE_MAX} characters.`);
      return;
    }
    setLocalError(null);
    setConfirming(true);
  }

  function send() {
    retryId.current ??= crypto.randomUUID();
    const input = sosRaiseInputSchema.parse({
      unitId,
      category,
      note: note.trim() || null,
      clientRequestId: retryId.current,
    });
    run(input, () => {
      retryId.current = null;
      setCategory(null);
      setNote('');
    });
    setConfirming(false);
  }

  return (
    <Card
      title={isGuard ? t('Raise an SOS from the gate') : t('Raise an SOS')}
      description={sosRecipientSummary(workspace.settings, locale ?? 'en')}
    >
      <form
        className="grid gap-space-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          prepare();
        }}
      >
        <RadioGroup
          id={`${id}-category`}
          name={`${id}-category`}
          label={t('What is the emergency?')}
          required
          variant="cards"
          value={category ?? ''}
          onChange={(value) => setCategory(sosCategorySchema.parse(value))}
          options={SOS_CATEGORIES.map((value) => ({
            value,
            label: t(SOS_CATEGORY_LABELS[value]),
          }))}
        />
        {isGuard ? (
          <Combobox
            id={`${id}-unit`}
            label={t('{unit} (optional)', { unit: workspace.unit_label })}
            value={unitId}
            onChange={setUnitId}
            options={workspace.units.map((unit) => ({
              value: unit.id,
              label: unit.label,
            }))}
            helpText={t('Leave empty for the gate or a common area.')}
            emptyMessage={t('No matching unit.')}
          />
        ) : workspace.my_units.length > 1 ? (
          <SelectInput
            id={`${id}-unit`}
            label={workspace.unit_label}
            required
            placeholder={t('Choose your {unit}', {
              unit: workspace.unit_label.toLowerCase(),
            })}
            value={unitId ?? ''}
            onChange={(event) => setUnitId(event.currentTarget.value || null)}
            options={workspace.my_units.map((unit) => ({
              value: unit.id,
              label: unit.label,
            }))}
          />
        ) : unitLabel ? (
          <p className="text-body">
            {t('Location: ')}
            <span className="font-semibold">{unitLabel}</span>{' '}
            {t('(attached automatically)')}
          </p>
        ) : null}
        <TextAreaInput
          id={`${id}-note`}
          label={t('Short note (optional)')}
          helpText={t('For example: who needs help or where exactly.')}
          maxLength={SOS_NOTE_MAX}
          rows={2}
          value={note}
          onChange={(event) => setNote(event.currentTarget.value)}
        />
        {localError ? (
          <p role="alert" className="text-caption text-danger">
            {translateFeedback(localError)}
          </p>
        ) : null}
        <ActionMessage result={result} />
        <Button
          variant="destructive"
          size="guard"
          className="text-heading"
          loading={pending}
          type="submit"
        >
          {t('Send SOS')}
        </Button>
      </form>
      <ConfirmDialog
        id={`${id}-confirm`}
        open={confirming}
        onOpenChange={setConfirming}
        title={t('Send this SOS now?')}
        description={
          <>
            {t('{category} alert{location}.', {
              category: t(
                category ? SOS_CATEGORY_LABELS[category] : 'Emergency',
              ),
              location: unitLabel
                ? t(' for {unit}', { unit: unitLabel })
                : isGuard
                  ? t(' from the gate')
                  : '',
            })}{' '}
            {sosRecipientSummary(workspace.settings, locale ?? 'en')}{' '}
            {t(SOS_EMERGENCY_NOTICE)}
          </>
        }
        actionLabel={t('Send SOS')}
        loading={pending}
        onConfirm={send}
      />
    </Card>
  );
}
