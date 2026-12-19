// Record and restore private asset interruptions without changing the asset status.
'use client';

import { useState } from 'react';
import {
  recordAssetIncidentAction,
  restoreAssetIncidentAction,
} from '@/app/(admin)/admin/assets/actions';
import { useUiTranslator } from '@/components/ui/language';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { localTimeToIso } from '@/lib/local-time';
import type { AssetDetail } from '../schemas/validation';

export function AssetIncidents({ detail }: { detail: AssetDetail }) {
  const { translate: t } = useUiTranslator();
  const [visitKind, setVisitKind] = useState<
    'defect' | 'repeat' | 'warranty_revisit'
  >('defect');
  return (
    <section className="grid gap-space-4">
      <div className="grid gap-space-2">
        <p className="text-body-strong">
          {t('Downtime recorded: {minutes} minutes', {
            minutes: Math.round(detail.downtime_seconds / 60),
          })}
        </p>
        <p className="text-caption text-ink-muted">
          {t('Distinct linked maintenance cost: {amount} paise', {
            amount: detail.linked_cost_paise,
          })}
        </p>
      </div>
      {detail.can_manage ? (
        <ModuleActionForm
          action={recordAssetIncidentAction}
          idempotent
          input={(form, clientRequestId) => ({
            assetId: detail.asset.id,
            defect: form.get('defect'),
            startedAt: localTimeToIso(
              String(form.get('startedAt') ?? ''),
              'Asia/Kolkata',
            ),
            revisitOfId:
              visitKind === 'defect' ? null : form.get('revisitOfId') || null,
            visitKind,
            maintenanceEntryId: form.get('maintenanceEntryId') || null,
            replacementEstimatePaise: form.get('replacementEstimate')
              ? Math.round(Number(form.get('replacementEstimate')) * 100)
              : null,
            replacementEstimateOn: form.get('replacementEstimateOn') || null,
            clientRequestId,
          })}
          submitLabel={t('Record asset interruption')}
        >
          <label className="grid gap-space-1">
            <span className="text-body-strong">{t('Defect')}</span>
            <textarea
              className="min-h-24 rounded-md border border-rule p-space-3"
              maxLength={1000}
              name="defect"
              required
            />
          </label>
          <label className="grid gap-space-1">
            <span className="text-body-strong">
              {t('Interruption started')}
            </span>
            <input
              className="min-h-12 rounded-md border border-rule px-space-3"
              name="startedAt"
              required
              type="datetime-local"
            />
          </label>
          <label className="grid gap-space-1">
            <span className="text-body-strong">{t('Visit kind')}</span>
            <select
              className="min-h-12 rounded-md border border-rule px-space-3"
              onChange={(event) =>
                setVisitKind(
                  event.currentTarget.value as
                    'defect' | 'repeat' | 'warranty_revisit',
                )
              }
              value={visitKind}
            >
              <option value="defect">{t('Defect')}</option>
              <option value="repeat">{t('Repeat')}</option>
              <option value="warranty_revisit">{t('Warranty revisit')}</option>
            </select>
          </label>
          {visitKind !== 'defect' ? (
            <label className="grid gap-space-1">
              <span className="text-body-strong">{t('Earlier incident')}</span>
              <select
                className="min-h-12 rounded-md border border-rule px-space-3"
                name="revisitOfId"
                required
              >
                <option value="">{t('Choose an earlier incident')}</option>
                {detail.incidents.map((incident) => (
                  <option key={incident.id} value={incident.id}>
                    {incident.started_at.slice(0, 10)} · {incident.defect}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label className="grid gap-space-1">
            <span className="text-body-strong">
              {t('Manual maintenance cost (Optional)')}
            </span>
            <select
              className="min-h-12 rounded-md border border-rule px-space-3"
              name="maintenanceEntryId"
            >
              <option value="">{t('No linked maintenance cost')}</option>
              {detail.maintenance
                .filter((entry) => entry.cost_paise !== null)
                .map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.performed_on} · {entry.description}
                  </option>
                ))}
            </select>
          </label>
          <div className="grid gap-space-3 medium:grid-cols-2">
            <label className="grid gap-space-1">
              <span className="text-body-strong">
                {t('Replacement estimate in rupees (Optional)')}
              </span>
              <input
                className="min-h-12 rounded-md border border-rule px-space-3"
                min={0}
                name="replacementEstimate"
                step="0.01"
                type="number"
              />
            </label>
            <label className="grid gap-space-1">
              <span className="text-body-strong">{t('Estimate date')}</span>
              <input
                className="min-h-12 rounded-md border border-rule px-space-3"
                max={detail.today}
                name="replacementEstimateOn"
                type="date"
              />
            </label>
          </div>
        </ModuleActionForm>
      ) : null}
      {detail.incidents
        .filter((incident) => !incident.restored_at)
        .map((incident) => (
          <ModuleActionForm
            action={restoreAssetIncidentAction}
            idempotent
            input={(form) => ({
              incidentId: incident.id,
              restoredAt: localTimeToIso(
                String(form.get('restoredAt') ?? ''),
                'Asia/Kolkata',
              ),
            })}
            key={incident.id}
            submitLabel={t('Record restoration')}
          >
            <p className="text-body">{incident.defect}</p>
            <input
              aria-label={t('Restoration time')}
              className="min-h-12 rounded-md border border-rule px-space-3"
              name="restoredAt"
              required
              type="datetime-local"
            />
          </ModuleActionForm>
        ))}
    </section>
  );
}
