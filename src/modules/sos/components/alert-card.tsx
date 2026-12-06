// Show SOS timelines and responder, update, close and cancel controls.
'use client';
import { useId, useState } from 'react';
import { useUiTranslator } from '@/components/ui/language';
import { Button } from '@/components/ui/button';
import { StatusChip } from '@/components/ui/data-display';
import { ConfirmDialog } from '@/components/ui/dialog';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { SelectInput } from '@/components/ui/select-input';
import { TextAreaInput } from '@/components/ui/specialized-inputs';
import {
  SOS_CATEGORY_LABELS,
  SOS_CLOSE_REASON_LABELS,
  SOS_EVENT_LABELS,
  formatSosTimestamp,
} from '@/modules/sos/server/presentation';
import {
  SOS_CLOSE_REASONS,
  SOS_UPDATE_MAX,
  sosCloseInputSchema,
  sosCloseNoteRequired,
  sosCloseReasonSchema,
  sosUpdateInputSchema,
  type SosAlert,
  type SosCloseReason,
  type SosWorkspace,
} from '@/modules/sos/schemas/validation';
import type { SosActions, SosAudience } from './workspace';
import { ActionMessage, useSosAction } from './action-state';
function SosEventList({
  alert,
  timezone,
}: {
  alert: SosAlert;
  timezone: string;
}) {
  const { locale, translate: t } = useUiTranslator();
  return (
    <ol className="grid gap-space-2 border-l-2 border-rule pl-space-4">
      {alert.events.map((event) => (
        <li key={event.id} className="grid gap-space-1">
          <p className="text-body-strong">
            {t(SOS_EVENT_LABELS[event.action])}
            <span className="font-normal text-ink-muted">
              {' '}
              · {event.actor_name} ·{' '}
              <time dateTime={event.created_at}>
                {formatSosTimestamp(event.created_at, timezone, locale ?? 'en')}
              </time>
            </span>
          </p>
          {event.note ? <p className="text-body">{event.note}</p> : null}
        </li>
      ))}
    </ol>
  );
}

function SosCancelControl({
  alert,
  action,
}: {
  alert: SosAlert;
  action: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const [open, setOpen] = useState(false);
  const { pending, result, run } = useSosAction(action);
  return (
    <div className="grid gap-space-2">
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {t('Cancel — Raised by Mistake')}
      </Button>
      <ActionMessage result={result} />
      <ConfirmDialog
        id={`${id}-cancel`}
        open={open}
        onOpenChange={setOpen}
        title={t('Cancel This SOS?')}
        description={t(
          'Responders will be told it was raised by mistake. This is recorded.',
        )}
        actionLabel={t('Cancel SOS')}
        loading={pending}
        onConfirm={() => {
          run({ alertId: alert.id }, () => setOpen(false));
        }}
      />
    </div>
  );
}

function SosRespondControls({
  alert,
  actions,
  size,
}: {
  alert: SosAlert;
  actions: SosActions;
  size: 'default' | 'guard';
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const [reason, setReason] = useState<SosCloseReason>('resolved');
  const acknowledge = useSosAction(actions.acknowledge);
  if (alert.status === 'raised') {
    return (
      <div className="grid gap-space-2">
        <Button
          size={size}
          loading={acknowledge.pending}
          onClick={() => acknowledge.run({ alertId: alert.id })}
        >
          {t('Acknowledge — I Am Responding')}
        </Button>
        <ActionMessage result={acknowledge.result} />
      </div>
    );
  }
  const noteRequired = sosCloseNoteRequired(reason);
  return (
    <div className="grid gap-space-4 medium:grid-cols-2">
      <ModuleActionForm
        action={actions.update}
        submitLabel={t('Post Update')}
        input={(form) =>
          sosUpdateInputSchema.parse({
            alertId: alert.id,
            note: String(form.get('note') ?? ''),
          })
        }
      >
        <TextAreaInput
          id={`${id}-update`}
          name="note"
          label={t('Update for the Raiser')}
          maxLength={SOS_UPDATE_MAX}
          rows={2}
          required
        />
      </ModuleActionForm>
      <ModuleActionForm
        action={actions.close}
        submitLabel={t('Close SOS')}
        input={(form) =>
          sosCloseInputSchema.parse({
            alertId: alert.id,
            reason,
            note: String(form.get('note') ?? '').trim() || null,
          })
        }
      >
        <SelectInput
          id={`${id}-reason`}
          label={t('Close Reason')}
          value={reason}
          onChange={(event) =>
            setReason(sosCloseReasonSchema.parse(event.currentTarget.value))
          }
          options={SOS_CLOSE_REASONS.map((value) => ({
            value,
            label: t(SOS_CLOSE_REASON_LABELS[value]),
          }))}
        />
        <TextAreaInput
          id={`${id}-close-note`}
          name="note"
          label={
            noteRequired ? t('Closing Note') : t('Closing Note (Optional)')
          }
          maxLength={SOS_UPDATE_MAX}
          rows={2}
          required={noteRequired}
        />
      </ModuleActionForm>
    </div>
  );
}

export function SosAlertCard({
  alert,
  workspace,
  actions,
  audience,
  heading = 'h3',
}: {
  alert: SosAlert;
  workspace: SosWorkspace;
  actions: SosActions;
  audience: SosAudience;
  heading?: 'h2' | 'h3';
}) {
  const { locale, translate: t } = useUiTranslator();
  const Heading = heading;
  const open = alert.status === 'raised' || alert.status === 'acknowledged';
  const where =
    alert.unit_label ??
    t(alert.raised_role === 'guard' ? 'Gate' : 'Unit not set');
  return (
    <article
      className={`grid min-w-0 gap-space-3 rounded-md border p-space-4 ${alert.status === 'raised' ? 'border-danger bg-danger-tint' : 'border-rule bg-surface'}`}
    >
      <header className="flex flex-wrap items-start justify-between gap-space-2">
        <div className="grid gap-space-1">
          <Heading className="text-subheading font-semibold">
            {t(SOS_CATEGORY_LABELS[alert.category])} · {where}
          </Heading>
          <p className="text-caption text-ink-muted">
            {t('Raised by {name}', { name: alert.raised_by_name })}
            {alert.is_mine ? t(' (you)') : ''} ·{' '}
            <time dateTime={alert.raised_at}>
              {formatSosTimestamp(
                alert.raised_at,
                workspace.timezone,
                locale ?? 'en',
              )}
            </time>
          </p>
        </div>
        <StatusChip status={`sos.${alert.status}`} />
      </header>
      {alert.note ? (
        <p className="text-body">{t('Note: {note}', { note: alert.note })}</p>
      ) : null}
      {alert.close_reason ? (
        <p className="text-body">
          {t(SOS_CLOSE_REASON_LABELS[alert.close_reason])}
          {alert.close_note ? ` — ${alert.close_note}` : ''}
        </p>
      ) : null}
      <SosEventList alert={alert} timezone={workspace.timezone} />
      {open && workspace.can_write ? (
        alert.can_respond ? (
          <SosRespondControls
            alert={alert}
            actions={actions}
            size={audience === 'guard' ? 'guard' : 'default'}
          />
        ) : alert.can_cancel ? (
          <SosCancelControl alert={alert} action={actions.cancel} />
        ) : alert.status === 'raised' ? (
          <p className="text-caption text-ink-muted">
            {t('Waiting for a responder to acknowledge.')}
          </p>
        ) : null
      ) : null}
    </article>
  );
}
