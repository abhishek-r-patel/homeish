// Preview and confirm an exact fixed AMC plan with explicit asset or contract-wide scope.
'use client';

import { useState } from 'react';
import {
  confirmAmcServicePlanAction,
  previewAmcServicePlanAction,
} from '@/app/(admin)/admin/amc/actions';
import { Banner } from '@/components/ui/feedback';
import { useUiTranslator } from '@/components/ui/language';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import type { AmcContract } from '../schemas/validation';
import type { AmcServicePlanPreview } from '../schemas/service-plan';

export function AmcServicePlanForm({
  contract,
  confirmAction = confirmAmcServicePlanAction,
  previewAction = previewAmcServicePlanAction,
}: {
  contract: AmcContract;
  confirmAction?: ModuleFormAction;
  previewAction?: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const [preview, setPreview] = useState<AmcServicePlanPreview | null>(null);
  const [assetIds, setAssetIds] = useState<string[]>([]);
  const [contractWide, setContractWide] = useState(false);
  if (contract.schedule_mode === 'fixed') {
    return (
      <Banner tone="info">
        {t('This contract uses confirmed fixed service dates.')}
      </Banner>
    );
  }
  return (
    <section className="grid gap-space-4">
      <ModuleActionForm
        action={previewAction}
        input={(form) => ({
          contractId: contract.id,
          firstDueDate: form.get('firstDueDate'),
          servicesPerYear: Number(form.get('servicesPerYear')),
          noticeDays: Number(form.get('noticeDays') ?? 0),
        })}
        onSaved={(data) => {
          setPreview(data as AmcServicePlanPreview);
          setAssetIds([]);
          setContractWide(false);
        }}
        refresh={false}
        submitLabel={t('Preview fixed dates')}
      >
        <div className="grid gap-space-3 medium:grid-cols-3">
          <label className="grid gap-space-1">
            <span className="text-body-strong">{t('First service due')}</span>
            <input
              className="min-h-12 rounded-md border border-rule px-space-3"
              min={contract.start_date}
              max={contract.end_date}
              name="firstDueDate"
              required
              type="date"
            />
          </label>
          <label className="grid gap-space-1">
            <span className="text-body-strong">{t('Services per year')}</span>
            <input
              className="min-h-12 rounded-md border border-rule px-space-3"
              defaultValue={contract.services_per_year ?? 4}
              max={12}
              min={1}
              name="servicesPerYear"
              required
              type="number"
            />
          </label>
          <label className="grid gap-space-1">
            <span className="text-body-strong">{t('Notice days')}</span>
            <input
              className="min-h-12 rounded-md border border-rule px-space-3"
              defaultValue={30}
              max={365}
              min={0}
              name="noticeDays"
              required
              type="number"
            />
          </label>
        </div>
      </ModuleActionForm>
      {preview ? (
        <div className="grid gap-space-3 rounded-md border border-rule bg-surface p-space-3">
          <p className="text-body-strong">{t('Proposed fixed dates')}</p>
          <ol className="list-decimal pl-space-5 text-body">
            {preview.dates.map((date) => (
              <li key={date}>{date}</li>
            ))}
          </ol>
          <p className="text-caption text-ink-muted">
            {t('Contract notice deadline: {date}', {
              date: preview.notice_deadline,
            })}
          </p>
          <fieldset className="grid gap-space-2 border-0 p-0">
            <legend className="text-body-strong">{t('Required scope')}</legend>
            <label className="flex min-h-12 items-center gap-space-2">
              <input
                checked={contractWide}
                onChange={(event) => {
                  setContractWide(event.currentTarget.checked);
                  setAssetIds([]);
                }}
                type="checkbox"
              />
              {t('One contract-wide service, not an asset breakdown')}
            </label>
            {!contractWide && preview.assets.length === 0 ? (
              <p className="text-caption text-ink-muted">
                {t('No active linked assets are available for a fixed plan.')}
              </p>
            ) : null}
            {!contractWide
              ? preview.assets.map((asset) => (
                  <label
                    className="grid gap-space-1 rounded-md border border-rule p-space-2"
                    key={asset.id}
                  >
                    <span className="flex items-center gap-space-2">
                      <input
                        checked={assetIds.includes(asset.id)}
                        onChange={(event) => {
                          const checked = event.currentTarget.checked;
                          setAssetIds((current) =>
                            checked
                              ? [...current, asset.id]
                              : current.filter((id) => id !== asset.id),
                          );
                        }}
                        type="checkbox"
                      />
                      {asset.name}
                    </span>
                    <span className="text-caption text-ink-muted">
                      {asset.missing_warranty
                        ? t('Warranty date is missing.')
                        : asset.warranty_overlap
                          ? t(
                              'A proposed visit falls inside warranty coverage.',
                            )
                          : t('No warranty overlap in the proposed dates.')}
                    </span>
                  </label>
                ))
              : null}
          </fieldset>
          <ModuleActionForm
            action={confirmAction}
            confirmMessage={t(
              'Confirm these exact dates and scope? A late visit will not move them.',
            )}
            idempotent
            input={(form, clientRequestId) => ({
              contractId: contract.id,
              firstDueDate: preview.first_due_date,
              servicesPerYear: preview.frequency,
              noticeDays: preview.notice_days,
              dates: preview.dates,
              assetIds,
              contractWide,
              reason: String(form.get('planReason') ?? '').trim() || null,
              expectedContractVersion: contract.updated_at,
              clientRequestId,
            })}
            submitDisabled={!contractWide && assetIds.length === 0}
            submitLabel={t('Confirm fixed plan')}
          >
            <label className="grid gap-space-1">
              <span className="text-body-strong">{t('Reason (Optional)')}</span>
              <input
                className="min-h-12 rounded-md border border-rule px-space-3"
                maxLength={500}
                name="planReason"
              />
            </label>
          </ModuleActionForm>
        </div>
      ) : null}
    </section>
  );
}
