// Show gate facts separately from approvals, physical movement and corrections.
'use client';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import { useUiTranslator } from '@/components/ui/language';
import {
  gateCorrectionInputSchema,
  type GateActivityEvent,
  type GateCorrection,
} from '@/core/gate-activity/schemas';

export function GateActivityTimeline({
  events,
  corrections,
  flagAction,
}: {
  events: readonly GateActivityEvent[];
  corrections: readonly GateCorrection[];
  flagAction?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const correctionByEvent = new Map(
    corrections.map((correction) => [correction.eventId, correction]),
  );
  const missingPhysical = events.filter(
    (event) =>
      event.factKind === 'decision' &&
      event.outcome === 'approved' &&
      !events.some(
        (candidate) =>
          candidate.sourceId === event.sourceId &&
          (candidate.factKind === 'entered' ||
            candidate.factKind === 'left_without_entering'),
      ),
  );
  return (
    <Card
      title={t('Gate Activity Timeline')}
      description={t(
        'Approval, refusal and actual entry or exit are separate facts. Not recorded does not mean no movement occurred.',
      )}
    >
      {events.length ? (
        <>
          {missingPhysical.map((event) => (
            <p
              key={`missing-${event.id}`}
              className="rounded-md border border-warning p-space-3"
            >
              {event.unitNumber} · {event.subjectName ?? t('Participant')}:{' '}
              {t('Not recorded')}
            </p>
          ))}
          <ol className="grid gap-space-3">
            {events.map((event) => {
              const correction = correctionByEvent.get(event.id);
              return (
                <li
                  key={event.id}
                  className="rounded-md border border-rule p-space-4"
                >
                  <p className="font-semibold">
                    {t(event.sourceKind)} · {t(event.factKind)} ·{' '}
                    {t(event.outcome)}
                  </p>
                  <p className="text-caption text-ink-muted">
                    {event.unitNumber} · {event.occurredAt}
                  </p>
                  <p className="text-body">
                    {event.subjectName ?? t('Participant not available')}
                  </p>
                  <p className="text-caption text-ink-muted">
                    {event.decisionMakerName
                      ? `${t('Decision by')} ${event.decisionMakerName}`
                      : ''}
                    {event.guardName ? ` · ${event.guardName}` : ''}
                  </p>
                  {correction ? (
                    <p className="text-caption text-ink-muted">
                      {t('Correction')} · {t(correction.status)}
                      {correction.resolution
                        ? ` · ${correction.resolution}`
                        : ''}
                    </p>
                  ) : null}
                  {!correction && flagAction ? (
                    <details>
                      <summary className="min-h-12 cursor-pointer content-center text-brand underline">
                        {t('Flag This Fact')}
                      </summary>
                      <ModuleActionForm
                        action={flagAction}
                        submitLabel={t('Send Gate Fact Flag')}
                        input={(form) =>
                          gateCorrectionInputSchema.parse({
                            eventId: event.id,
                            reason: String(form.get('reason') ?? ''),
                          })
                        }
                      >
                        <TextAreaInput
                          id={`gate-flag-${event.id}`}
                          name="reason"
                          label={t('What needs review?')}
                          required
                        />
                      </ModuleActionForm>
                    </details>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </>
      ) : (
        <p>{t('No gate facts are available for this range.')}</p>
      )}
    </Card>
  );
}
