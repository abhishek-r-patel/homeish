// Prepare and display bounded one-worker renovation passes without bypassing gate controls.
'use client';
import { useId, useState } from 'react';
import { prepareTenancyPermitPassesAction } from '@/app/(resident)/tenancy/actions';
import { Banner } from '@/components/ui/feedback';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { TextInput } from '@/components/ui/text-input';
import { useUiTranslator } from '@/components/ui/language';
import {
  permitPassBatchInputSchema,
  type Permit,
} from '@/modules/tenancy/schemas/transfers/permit-validation';

type PassResult = Array<{
  visit_id: string;
  worker_id: string;
  code: string;
  state: 'ready' | 'inside' | 'checked_out' | 'invalidated';
}>;

export function PermitPasses({
  permit,
  today,
  visitorEnabled,
}: {
  permit: Permit;
  today: string;
  visitorEnabled: boolean;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  const [workerIds, setWorkerIds] = useState<string[]>([]);
  const [visitDate, setVisitDate] = useState(today);
  const [prepared, setPrepared] = useState<PassResult>([]);
  const canPrepare =
    permit.status === 'approved' &&
    permit.can_confirm &&
    visitorEnabled &&
    workerIds.length > 0;
  return (
    <div className="grid gap-space-3 rounded-md border border-rule p-space-3">
      <h4 className="text-body-strong">{t('Worker Roster and Passes')}</h4>
      {permit.workers.length ? (
        <ul className="grid gap-space-2">
          {permit.workers.map((worker) => (
            <li
              className="flex flex-wrap items-center justify-between gap-space-2"
              key={worker.id}
            >
              <label className="flex min-h-12 items-center gap-space-2">
                <input
                  checked={workerIds.includes(worker.id)}
                  disabled={!worker.active || !visitorEnabled}
                  onChange={(event) =>
                    setWorkerIds((current) =>
                      event.currentTarget.checked
                        ? [...current, worker.id].slice(0, 20)
                        : current.filter(
                            (candidate) => candidate !== worker.id,
                          ),
                    )
                  }
                  type="checkbox"
                />
                {worker.name} · {worker.trade}
                {!worker.active ? ` · ${t('Removed')}` : ''}
              </label>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-caption text-ink-muted">
          {t('No worker is approved for this permit.')}
        </p>
      )}
      <ModuleActionForm
        action={prepareTenancyPermitPassesAction}
        idempotent
        onSaved={(data) => setPrepared(data as PassResult)}
        refresh={false}
        submitDisabled={!canPrepare}
        submitLabel={t('Prepare Individual Worker Passes')}
        input={(_, clientRequestId) =>
          permitPassBatchInputSchema.parse({
            permitId: permit.id,
            visitDate,
            workerIds,
            expectedVersion: permit.version,
            clientRequestId,
          })
        }
      >
        <TextInput
          id={`${id}-date`}
          label={t('Permitted Work Date')}
          max={permit.ends_on}
          min={permit.starts_on}
          onChange={(event) => setVisitDate(event.currentTarget.value)}
          type="date"
          value={visitDate}
        />
        <p className="text-caption text-ink-muted">
          {t(
            'Each worker receives an individual one-use pass. Checkout is required before re-entry. Never use a team code.',
          )}
        </p>
      </ModuleActionForm>
      {prepared.length ? (
        <Banner tone="success" title={t('Individual Passes Prepared')}>
          <ul className="grid gap-space-1">
            {prepared.map((pass) => (
              <li key={pass.visit_id}>
                {permit.workers.find((worker) => worker.id === pass.worker_id)
                  ?.name ?? pass.worker_id}
                : <strong>{pass.code}</strong> · {t(pass.state)}
              </li>
            ))}
          </ul>
        </Banner>
      ) : null}
      {permit.visits.length ? (
        <div className="grid gap-space-2">
          {permit.visits.map((visit) => (
            <p className="text-caption" key={visit.id}>
              {permit.workers.find((worker) => worker.id === visit.worker_id)
                ?.name ?? visit.worker_id}
              {' · '}
              {visit.visit_on} · {t(visit.state)}
              {visit.code ? ` · ${visit.code}` : ''}
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}
