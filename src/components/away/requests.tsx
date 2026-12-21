// Reply to one exact neighbour window or timed helper prompt.
'use client';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { useUiTranslator } from '@/components/ui/language';
import {
  awayHelperResponseInputSchema,
  awayVisitRespondInputSchema,
} from '@/core/away/schemas';

type PendingRequest = {
  requestType: 'visit' | 'helper';
  id: string;
  unitNumber: string;
  startsAt: string;
  endsAt: string;
  expiresAt: string;
  version: number;
};

export function AwayRequestControls({
  requests,
  respondVisitAction,
  respondHelperAction,
}: {
  requests: readonly PendingRequest[];
  respondVisitAction: ModuleFormAction;
  respondHelperAction: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  if (!requests.length) return null;
  return (
    <Card title={t('Away Replies Needed')}>
      {requests.map((request) => (
        <ModuleActionForm
          key={request.id}
          action={
            request.requestType === 'visit'
              ? respondVisitAction
              : respondHelperAction
          }
          submitLabel={t('Save Away Reply')}
          input={(form) =>
            request.requestType === 'visit'
              ? awayVisitRespondInputSchema.parse({
                  visitId: request.id,
                  accept: form.get('decision') === 'accept',
                  expectedVersion: request.version,
                })
              : awayHelperResponseInputSchema.parse({
                  requestId: request.id,
                  decision: form.get('decision'),
                })
          }
        >
          <p className="font-semibold">
            {t(request.requestType)} · {request.unitNumber}
          </p>
          <p className="text-caption text-ink-muted">
            {request.startsAt} → {request.endsAt} · expires {request.expiresAt}
          </p>
          <SelectInput
            id={`away-reply-${request.id}`}
            name="decision"
            label={t('Reply')}
            options={
              request.requestType === 'visit'
                ? [
                    { value: 'accept', label: t('Accept this exact window') },
                    { value: 'decline', label: t('Decline') },
                  ]
                : [
                    { value: 'allow_once', label: t('Allow this helper once') },
                    { value: 'wait', label: t('Wait until booked start') },
                    { value: 'cancelled', label: t('Cancel this visit') },
                  ]
            }
            required
          />
        </ModuleActionForm>
      ))}
    </Card>
  );
}
