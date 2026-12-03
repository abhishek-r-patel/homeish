// Render one invited flat's RSVP state, form and contribution preview.
'use client';
import { useId, useState } from 'react';
import { useUiTranslator } from '@/components/ui/language';
import { formatLocalizedNumber } from '@/core/i18n/format';
import { RadioGroup } from '@/components/ui/choice-controls';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { TextInput } from '@/components/ui/text-input';
import { rsvpChargePreview } from '@/modules/event/server/pricing';
import {
  EVENT_HEADCOUNT_MAX,
  eventRsvpInputSchema,
  type EventMemberDetail,
  type EventMemberUnit,
  type EventRsvpStatus,
} from '@/modules/event/schemas/validation';
import { EventRsvpChip, formatEventDateTime, formatEventMoney } from './shared';

function ContributionPreview({
  event,
  currentChargePaise,
  status,
  headcount,
}: {
  event: EventMemberDetail['event'];
  currentChargePaise: number;
  status: EventRsvpStatus;
  headcount: number;
}) {
  const { locale, translate: t } = useUiTranslator();
  if (event.contributionType === 'none') return null;
  const { chargePaise, changePaise } = rsvpChargePreview(
    event.contributionType,
    event.contributionPaise,
    currentChargePaise,
    { status, headcount },
  );
  if (changePaise > 0) {
    return (
      <p role="status" className="text-body text-ink">
        {t(
          currentChargePaise > 0
            ? '{amount} will be added to your flat’s bill (total {total} for this event).'
            : '{amount} will be added to your flat’s bill.',
          {
            amount: formatEventMoney(changePaise, locale),
            total: formatEventMoney(chargePaise, locale),
          },
        )}
      </p>
    );
  }
  if (changePaise < 0) {
    return (
      <p role="status" className="text-body text-ink">
        {t('{amount} will be credited back to your flat’s bill.', {
          amount: formatEventMoney(-changePaise, locale),
        })}
      </p>
    );
  }
  return (
    <p role="status" className="text-body text-ink-muted">
      {chargePaise > 0
        ? t('No change to the {amount} already on your flat’s bill.', {
            amount: formatEventMoney(chargePaise, locale),
          })
        : t('Nothing will be added to your flat’s bill.')}
    </p>
  );
}

function UnitRsvpForm({
  detail,
  unit,
  action,
}: {
  detail: EventMemberDetail;
  unit: EventMemberUnit;
  action: ModuleFormAction;
}) {
  const { locale, translate: t } = useUiTranslator();
  const id = useId();
  const { event } = detail;
  const [status, setStatus] = useState<EventRsvpStatus>(
    unit.rsvp?.status ?? 'going',
  );
  const [headcount, setHeadcount] = useState(
    String(unit.rsvp && unit.rsvp.headcount > 0 ? unit.rsvp.headcount : 1),
  );
  const parsedHeadcount = Number(headcount);
  const maxHeadcount = event.maxPerUnit ?? EVENT_HEADCOUNT_MAX;
  const validHeadcount =
    Number.isInteger(parsedHeadcount) &&
    parsedHeadcount >= 1 &&
    parsedHeadcount <= maxHeadcount;
  return (
    <ModuleActionForm
      action={action}
      submitLabel={t('Save RSVP for {label}', { label: unit.label })}
      input={() =>
        eventRsvpInputSchema.parse({
          eventId: event.id,
          unitId: unit.unitId,
          status,
          headcount: status === 'going' ? parsedHeadcount : 0,
          expectedVersion: unit.rsvp?.version ?? null,
        })
      }
    >
      <RadioGroup
        id={`${id}-status`}
        name={`${id}-status`}
        label={t('Is {label} coming?', { label: unit.label })}
        value={status}
        onChange={(value) =>
          setStatus(value === 'not_going' ? 'not_going' : 'going')
        }
        options={[
          { value: 'going', label: t('Going') },
          { value: 'not_going', label: t('Not going') },
        ]}
      />
      {status === 'going' ? (
        <TextInput
          id={`${id}-headcount`}
          label={t('How many people are coming?')}
          type="number"
          inputMode="numeric"
          min={1}
          max={maxHeadcount}
          step={1}
          required
          value={headcount}
          helpText={
            event.maxPerUnit
              ? t('Up to {count} per flat.', {
                  count: formatLocalizedNumber(
                    event.maxPerUnit,
                    locale ?? 'en',
                  ),
                })
              : t('Include everyone from your home who is coming.')
          }
          error={
            headcount !== '' && !validHeadcount
              ? t('Enter a number from 1 to {count}.', {
                  count: formatLocalizedNumber(maxHeadcount, locale ?? 'en'),
                })
              : undefined
          }
          onChange={(nextEvent) => setHeadcount(nextEvent.currentTarget.value)}
        />
      ) : null}
      <ContributionPreview
        event={event}
        currentChargePaise={unit.rsvp?.netChargePaise ?? 0}
        status={status}
        headcount={validHeadcount ? parsedHeadcount : 0}
      />
      {event.contributionType !== 'none' ? (
        <p className="text-caption text-ink-muted">
          {t(
            'If you change to not going before RSVPs close on {date} IST, the contribution is credited back in full. After that, it cannot be refunded unless the event is cancelled.',
            { date: formatEventDateTime(event.rsvpClosesAt, locale) },
          )}
        </p>
      ) : null}
    </ModuleActionForm>
  );
}

export function UnitRsvp({
  detail,
  unit,
  action,
}: {
  detail: EventMemberDetail;
  unit: EventMemberUnit;
  action: ModuleFormAction;
}) {
  const { locale, translate: t } = useUiTranslator();
  const { event } = detail;
  const current = unit.rsvp ? (
    <div className="flex flex-wrap items-center gap-space-2 text-body">
      <EventRsvpChip status={unit.rsvp.status} />
      {unit.rsvp.status === 'going' ? (
        <span>
          {t(unit.rsvp.headcount === 1 ? '{count} person' : '{count} people', {
            count: formatLocalizedNumber(unit.rsvp.headcount, locale ?? 'en'),
          })}
        </span>
      ) : null}
      {unit.rsvp.netChargePaise > 0 ? (
        <span className="text-ink-muted">
          ·{' '}
          {t('{amount} on your bill', {
            amount: formatEventMoney(unit.rsvp.netChargePaise, locale),
          })}
        </span>
      ) : null}
    </div>
  ) : (
    <p className="text-body text-ink-muted">{t('No RSVP yet.')}</p>
  );
  let body;
  if (event.status === 'cancelled') {
    body = (
      <p className="text-body text-ink-muted">
        {t(
          'This event was cancelled. Any contribution was credited back to your flat’s bill.',
        )}
      </p>
    );
  } else if (!event.rsvpOpen) {
    body = (
      <p className="text-body text-ink-muted">
        {t('RSVPs closed on {date} IST.', {
          date: formatEventDateTime(event.rsvpClosesAt, locale),
        })}
      </p>
    );
  } else if (!unit.canRsvp) {
    body = (
      <p className="text-body text-ink-muted">
        {t(
          'You cannot RSVP for this flat. Only people currently living in it can.',
        )}
      </p>
    );
  } else {
    body = <UnitRsvpForm detail={detail} unit={unit} action={action} />;
  }
  return (
    <li className="grid min-w-0 gap-space-3">
      <p className="text-body-strong break-words">
        {t('Flat {label}', { label: unit.label })}
      </p>
      {current}
      {body}
    </li>
  );
}
