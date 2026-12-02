// Create and edit an event's details, limits, contribution and audience, entered in India time.
'use client';
import { CheckboxInput, RadioGroup } from '@/components/ui/choice-controls';
import { Banner, EmptyState } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { AmountInput, TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import { ValidationError } from '@/core/errors';
import { formatLocalizedNumber } from '@/core/i18n/format';
import { rupeesFromPaise } from '@/lib/money';
import {
  EVENT_CAPACITY_MAX,
  EVENT_DESCRIPTION_MAX,
  EVENT_HEADCOUNT_MAX,
  EVENT_TITLE_MAX,
  EVENT_VENUE_MAX,
  eventCreateInputSchema,
  eventInputSchema,
  eventUpdateInputSchema,
  eventWriteResultSchema,
  type EventAdminDetail,
  type EventBlockOption,
  type EventContributionTypeValue,
} from '@/modules/event/schemas/validation';
import { paiseFromRupeeText } from '@/modules/event/server/pricing';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { EventDateTimePicker } from './editor-date-time';
import { EVENT_LINK_CLASS, describeContribution } from './shared';

const CONTRIBUTION_OPTIONS = [
  { value: 'none', label: 'Free', description: 'No charge on any bill.' },
  {
    value: 'per_unit',
    label: 'Per flat',
    description: 'A fixed amount on the bill of each flat that is going.',
  },
  {
    value: 'per_head',
    label: 'Per person',
    description: 'The amount times the number of people going from the flat.',
  },
] as const;

// Blank means "no limit"; anything else must be a whole number the schema can range-check.
function optionalWholeNumber(value: string, field: string, message: string) {
  const text = value.trim();
  if (!text) return null;
  if (!/^\d+$/.test(text)) throw new ValidationError({ [field]: message });
  return Number(text);
}

export function EventEditor({
  detail,
  blocks,
  billingEnabled,
  action,
}: {
  detail: EventAdminDetail | null;
  blocks: readonly EventBlockOption[];
  billingEnabled: boolean;
  action: ModuleFormAction;
}) {
  const { locale, translate: t } = useUiTranslator();
  const router = useRouter();
  const id = useId();
  const event = detail?.event ?? null;
  const editable =
    !event ||
    event.status === 'draft' ||
    (event.status === 'published' && !event.past);
  const contributionLocked = event !== null && event.status !== 'draft';
  const [title, setTitle] = useState(event?.title ?? '');
  const [description, setDescription] = useState(event?.description ?? '');
  const [venue, setVenue] = useState(event?.venue ?? '');
  const [startsAt, setStartsAt] = useState<string | null>(
    event?.startsAt ?? null,
  );
  const [endsAt, setEndsAt] = useState<string | null>(event?.endsAt ?? null);
  const [hasDeadline, setHasDeadline] = useState(
    event?.rsvpDeadline !== null && event?.rsvpDeadline !== undefined,
  );
  const [rsvpDeadline, setRsvpDeadline] = useState<string | null>(
    event?.rsvpDeadline ?? null,
  );
  const [capacity, setCapacity] = useState(
    event?.capacity === null || event?.capacity === undefined
      ? ''
      : String(event.capacity),
  );
  const [maxPerUnit, setMaxPerUnit] = useState(
    event?.maxPerUnit === null || event?.maxPerUnit === undefined
      ? ''
      : String(event.maxPerUnit),
  );
  const [contributionType, setContributionType] =
    useState<EventContributionTypeValue>(event?.contributionType ?? 'none');
  const [amount, setAmount] = useState(
    event && event.contributionPaise > 0
      ? rupeesFromPaise(event.contributionPaise)
      : '',
  );
  const [scope, setScope] = useState<'all' | 'blocks'>(
    event?.audience.scope ?? 'all',
  );
  const [blockIds, setBlockIds] = useState(
    () => new Set(event?.audience.blockIds ?? []),
  );

  function contributionPaise() {
    if (contributionLocked && event) return event.contributionPaise;
    if (contributionType === 'none') return 0;
    const paise = paiseFromRupeeText(amount);
    if (paise === null) {
      throw new ValidationError({
        contributionPaise:
          'Enter the contribution in rupees, like 250 or 250.50.',
      });
    }
    return paise;
  }

  function buildEvent() {
    return eventInputSchema.parse({
      title,
      description: description || null,
      venue: venue || null,
      startsAt,
      endsAt,
      rsvpDeadline: hasDeadline ? rsvpDeadline : null,
      capacity: optionalWholeNumber(
        capacity,
        'capacity',
        'Enter capacity as a whole number, or leave it blank for no limit.',
      ),
      maxPerUnit: optionalWholeNumber(
        maxPerUnit,
        'maxPerUnit',
        'Enter the limit per flat as a whole number, or leave it blank.',
      ),
      contributionType:
        contributionLocked && event ? event.contributionType : contributionType,
      contributionPaise: contributionPaise(),
      audience:
        scope === 'all' ? { scope } : { scope, blockIds: [...blockIds] },
    });
  }

  if (!editable) {
    return (
      <EmptyState
        title={t('This event can no longer be edited')}
        description={t(
          'Cancelled and finished events keep their details as recorded.',
        )}
        action={
          event ? (
            <Link
              className={EVENT_LINK_CLASS}
              href={`/admin/events/${event.id}`}
            >
              {t('Back to the event')}
            </Link>
          ) : undefined
        }
      />
    );
  }

  const chargesSomething =
    (contributionLocked && event
      ? event.contributionType
      : contributionType) !== 'none';

  return (
    <section className="grid min-w-0 gap-space-4">
      <Link
        className={EVENT_LINK_CLASS}
        href={event ? `/admin/events/${event.id}` : '/admin/events'}
      >
        {t(event ? 'Back to the event' : 'Back to Events')}
      </Link>
      <h1 className="text-title font-semibold">
        {t(event ? 'Edit event' : 'New event')}
      </h1>
      {event?.status === 'published' ? (
        <p className="text-body text-ink-muted">
          {t(
            'This event is published. Changing the start, end or venue notifies the invited homes again.',
          )}
        </p>
      ) : (
        <p className="text-body text-ink-muted">
          {t(
            'Save a draft now and finish it later. Residents are only notified when you publish it.',
          )}
        </p>
      )}
      {chargesSomething && !billingEnabled ? (
        <Banner title={t('Billing is turned off')} tone="warning">
          {t(
            'You can save this draft, but an event with a contribution cannot be published until Billing is turned on.',
          )}
        </Banner>
      ) : null}
      <ModuleActionForm
        action={action}
        submitLabel={t(event ? 'Save Changes' : 'Save Draft')}
        idempotent={!event}
        input={(_form, clientRequestId) =>
          event
            ? eventUpdateInputSchema.parse({
                eventId: event.id,
                expectedVersion: event.version,
                event: buildEvent(),
              })
            : eventCreateInputSchema.parse({
                clientRequestId,
                event: buildEvent(),
              })
        }
        onSaved={(result) => {
          const parsed = eventWriteResultSchema.safeParse(result);
          if (parsed.success)
            router.push(`/admin/events/${parsed.data.eventId}`);
        }}
      >
        <Card title={t('Details')}>
          <div className="grid min-w-0 gap-space-4">
            <TextInput
              id={`${id}-title`}
              label={t('Event title')}
              value={title}
              maxLength={EVENT_TITLE_MAX}
              required
              onChange={(change) => setTitle(change.currentTarget.value)}
            />
            <TextAreaInput
              id={`${id}-description`}
              label={t('Description (optional)')}
              value={description}
              maxLength={EVENT_DESCRIPTION_MAX}
              rows={4}
              onChange={(change) => setDescription(change.currentTarget.value)}
            />
          </div>
        </Card>
        <Card
          title={t('When and where')}
          description={t('All times are India time (IST).')}
        >
          <div className="grid min-w-0 gap-space-4">
            <EventDateTimePicker
              id={`${id}-starts`}
              label={t('Starts')}
              value={startsAt}
              onChange={setStartsAt}
            />
            <EventDateTimePicker
              id={`${id}-ends`}
              label={t('Ends')}
              value={endsAt}
              onChange={setEndsAt}
            />
            <TextInput
              id={`${id}-venue`}
              label={t('Venue (optional)')}
              value={venue}
              maxLength={EVENT_VENUE_MAX}
              onChange={(change) => setVenue(change.currentTarget.value)}
            />
          </div>
        </Card>
        <Card
          title={t('RSVPs and limits')}
          description={t('Leave a limit blank for no limit.')}
        >
          <div className="grid min-w-0 gap-space-4">
            <CheckboxInput
              id={`${id}-has-deadline`}
              label={t('Close RSVPs before the event starts')}
              description={t(
                'Without a deadline, RSVPs close when the event starts.',
              )}
              checked={hasDeadline}
              onChange={(change) =>
                setHasDeadline(change.currentTarget.checked)
              }
            />
            {hasDeadline ? (
              <EventDateTimePicker
                id={`${id}-deadline`}
                label={t('RSVP deadline')}
                value={rsvpDeadline}
                onChange={setRsvpDeadline}
              />
            ) : null}
            <TextInput
              id={`${id}-capacity`}
              label={t('Capacity in people (optional)')}
              inputMode="numeric"
              value={capacity}
              maxLength={String(EVENT_CAPACITY_MAX).length}
              helpText={t('RSVPs are refused once this many people are going.')}
              onChange={(change) => setCapacity(change.currentTarget.value)}
            />
            <TextInput
              id={`${id}-max-per-unit`}
              label={t('Most people per flat (optional)')}
              inputMode="numeric"
              value={maxPerUnit}
              maxLength={String(EVENT_HEADCOUNT_MAX).length}
              onChange={(change) => setMaxPerUnit(change.currentTarget.value)}
            />
          </div>
        </Card>
        <Card
          title={t('Contribution')}
          description={t(
            "Contributions are added to the flat's maintenance bill when it RSVPs going.",
          )}
        >
          {contributionLocked && event ? (
            <div className="grid gap-space-2">
              <p className="text-body-strong">
                {describeContribution(
                  event.contributionType,
                  event.contributionPaise,
                  locale,
                )}
              </p>
              <p className="text-caption text-ink-muted">
                {t(
                  'The contribution cannot be changed after the event is published.',
                )}
              </p>
            </div>
          ) : (
            <div className="grid min-w-0 gap-space-4">
              <RadioGroup
                id={`${id}-contribution-type`}
                name="contributionType"
                label={t('How is the contribution charged?')}
                value={contributionType}
                options={CONTRIBUTION_OPTIONS.map((option) => ({
                  ...option,
                  label: t(option.label),
                  description: t(option.description),
                }))}
                onChange={(value) => {
                  const next = CONTRIBUTION_OPTIONS.find(
                    (option) => option.value === value,
                  );
                  if (next) setContributionType(next.value);
                }}
              />
              {contributionType !== 'none' ? (
                <AmountInput
                  id={`${id}-amount`}
                  label={t(
                    contributionType === 'per_unit'
                      ? 'Amount per flat'
                      : 'Amount per person',
                  )}
                  value={amount}
                  required
                  helpText={t(
                    'Up to ₹1,00,000. It cannot be changed after publishing.',
                  )}
                  onChange={(change) => setAmount(change.currentTarget.value)}
                />
              ) : null}
            </div>
          )}
        </Card>
        <Card title={t('Who is invited')}>
          <div className="grid min-w-0 gap-space-4">
            <RadioGroup
              id={`${id}-audience`}
              name="audienceScope"
              label={t('Invite')}
              value={scope}
              options={[
                { value: 'all', label: t('Every flat in the society') },
                {
                  value: 'blocks',
                  label: t('Only flats in chosen blocks'),
                },
              ]}
              onChange={(value) =>
                setScope(value === 'blocks' ? 'blocks' : 'all')
              }
            />
            {scope === 'blocks' ? (
              blocks.length === 0 ? (
                <EmptyState
                  title={t('No active blocks')}
                  description={t(
                    'Add blocks in Society setup, or invite every flat.',
                  )}
                />
              ) : (
                <fieldset className="grid min-w-0 gap-space-2">
                  <legend className="text-body-strong">{t('Blocks')}</legend>
                  <p role="status" className="text-caption text-ink-muted">
                    {t('{count} of {total} blocks chosen', {
                      count: formatLocalizedNumber(
                        blockIds.size,
                        locale ?? 'en',
                      ),
                      total: formatLocalizedNumber(
                        blocks.length,
                        locale ?? 'en',
                      ),
                    })}
                  </p>
                  {blocks.map((block) => (
                    <CheckboxInput
                      key={block.blockId}
                      id={`${id}-block-${block.blockId}`}
                      label={block.name}
                      checked={blockIds.has(block.blockId)}
                      onChange={(change) => {
                        const next = new Set(blockIds);
                        if (change.currentTarget.checked)
                          next.add(block.blockId);
                        else next.delete(block.blockId);
                        setBlockIds(next);
                      }}
                    />
                  ))}
                </fieldset>
              )
            ) : null}
          </div>
        </Card>
      </ModuleActionForm>
    </section>
  );
}
