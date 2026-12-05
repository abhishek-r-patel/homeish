// Render an event's publish, cancel and draft lifecycle actions.
'use client';
import { useUiTranslator } from '@/components/ui/language';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import {
  EVENT_REASON_MAX,
  eventCancelInputSchema,
  eventVersionInputSchema,
  type EventAdminDetail,
} from '@/modules/event/schemas/validation';
import Link from 'next/link';
import { EVENT_LINK_CLASS } from './shared';

export type EventAdminActions = {
  publish: ModuleFormAction;
  cancel: ModuleFormAction;
  deleteDraft: ModuleFormAction;
};

function formText(form: FormData, key: string) {
  return String(form.get(key) ?? '');
}

function VersionAction({
  action,
  eventId,
  version,
  label,
  confirmMessage,
  confirmVariant = 'destructive',
  note,
  disabled = false,
}: {
  action: ModuleFormAction;
  eventId: string;
  version: number;
  label: string;
  confirmMessage: string;
  confirmVariant?: 'primary' | 'destructive';
  note: string;
  disabled?: boolean;
}) {
  return (
    <ModuleActionForm
      action={action}
      submitLabel={label}
      confirmMessage={confirmMessage}
      confirmVariant={confirmVariant}
      submitDisabled={disabled}
      input={() =>
        eventVersionInputSchema.parse({ eventId, expectedVersion: version })
      }
    >
      <p className="text-caption text-ink-muted">{note}</p>
    </ModuleActionForm>
  );
}

function CancelAction({
  action,
  eventId,
  version,
  hasContribution,
}: {
  action: ModuleFormAction;
  eventId: string;
  version: number;
  hasContribution: boolean;
}) {
  const { translate: t } = useUiTranslator();
  return (
    <ModuleActionForm
      action={action}
      submitLabel={t('Cancel Event')}
      confirmMessage={t(
        hasContribution
          ? 'Cancel this event? Residents will be notified and every contribution will be credited back.'
          : 'Cancel this event? Residents will be notified.',
      )}
      confirmReason={{
        field: 'reason',
        helpText: t('Residents see this reason.'),
        label: t('Reason for Cancelling'),
        maxLength: EVENT_REASON_MAX,
      }}
      input={(form) =>
        eventCancelInputSchema.parse({
          eventId,
          expectedVersion: version,
          reason: formText(form, 'reason'),
        })
      }
    >
      {null}
    </ModuleActionForm>
  );
}

export function EventLifecycle({
  detail,
  actions,
}: {
  detail: EventAdminDetail;
  actions: EventAdminActions;
}) {
  const { translate: t } = useUiTranslator();
  const { event } = detail;
  const billingBlocked =
    event.contributionType !== 'none' && !detail.billingEnabled;
  if (event.status === 'draft') {
    return (
      <Card title={t('Draft Actions')}>
        <div className="grid gap-space-4">
          <Link
            className={EVENT_LINK_CLASS}
            href={`/admin/events/${event.id}/edit`}
          >
            {t('Edit Draft')}
          </Link>
          <VersionAction
            action={actions.publish}
            eventId={event.id}
            version={event.version}
            label={t('Publish and Notify')}
            confirmMessage={t(
              'Publish this event? Residents in the audience will be notified.',
            )}
            confirmVariant="primary"
            note={t(
              billingBlocked
                ? 'Turn on Billing, or remove the contribution, before publishing.'
                : 'Publishing notifies residents and opens RSVPs. The contribution cannot be changed afterwards.',
            )}
            disabled={billingBlocked}
          />
          <VersionAction
            action={actions.deleteDraft}
            eventId={event.id}
            version={event.version}
            label={t('Delete Draft')}
            confirmMessage={t('Delete this draft? This cannot be undone.')}
            note={t('Only a draft can be deleted.')}
          />
        </div>
      </Card>
    );
  }
  if (event.status === 'published' && !event.past) {
    return (
      <Card title={t('Event Actions')}>
        <div className="grid gap-space-4">
          <Link
            className={EVENT_LINK_CLASS}
            href={`/admin/events/${event.id}/edit`}
          >
            {t('Edit Event')}
          </Link>
          <CancelAction
            action={actions.cancel}
            eventId={event.id}
            version={event.version}
            hasContribution={event.contributionType !== 'none'}
          />
        </div>
      </Card>
    );
  }
  return null;
}
