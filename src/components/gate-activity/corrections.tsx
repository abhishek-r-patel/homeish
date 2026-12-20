// Let admins append reasoned decisions without changing original gate facts.
'use client';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import {
  gateCorrectionDecisionSchema,
  type GateCorrection,
} from '@/core/gate-activity/schemas';
import { useUiTranslator } from '@/components/ui/language';

export function GateCorrectionControls({
  corrections,
  action,
}: {
  corrections: readonly GateCorrection[];
  action: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <Card title={t('Gate Fact Corrections')}>
      {corrections.length ? (
        corrections.map((correction) => (
          <section key={correction.id} className="grid gap-space-3">
            <p>
              {t(correction.status)} · {correction.reason}
            </p>
            {correction.status === 'pending' ? (
              <ModuleActionForm
                action={action}
                submitLabel={t('Save Correction Decision')}
                input={(form) =>
                  gateCorrectionDecisionSchema.parse({
                    correctionId: correction.id,
                    accept: form.get('accept') === 'yes',
                    resolution: String(form.get('resolution') ?? ''),
                    expectedVersion: correction.version,
                  })
                }
              >
                <SelectInput
                  id={`gate-correction-${correction.id}`}
                  name="accept"
                  label={t('Correction decision')}
                  options={[
                    { value: 'yes', label: t('Accepted') },
                    { value: 'no', label: t('Rejected') },
                  ]}
                  required
                />
                <TextAreaInput
                  id={`gate-resolution-${correction.id}`}
                  name="resolution"
                  label={t('Reasoned resolution')}
                  required
                />
              </ModuleActionForm>
            ) : (
              <p className="text-caption text-ink-muted">
                {correction.resolution}
              </p>
            )}
          </section>
        ))
      ) : (
        <p>{t('No correction requests.')}</p>
      )}
    </Card>
  );
}
