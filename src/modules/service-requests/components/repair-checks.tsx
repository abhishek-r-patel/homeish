// Render administrator repair planning and the limited independent check queue.
'use client';

import {
  checkRepairStageAction,
  endRepairUnverifiedAction,
  linkRepairReportAction,
  planRepairStagesAction,
  proposeRepairVisitAction,
  recordRepairCostAction,
  reviseRepairEstimateAction,
  submitRepairStageAction,
  triageRepairAction,
} from '@/app/(resident)/requests/actions';
import { useUiTranslator } from '@/components/ui/language';
import { Card } from '@/components/ui/record-display';
import { formatLocalizedDateTime } from '@/core/i18n/format';
import { localTimeToIso } from '@/lib/local-time';
import type {
  RepairCheckQueueItem,
  RepairDetail,
} from '@/modules/service-requests/schemas/repair-validation';
import { useId, useState } from 'react';
import { ServiceRequestActionForm } from './action-form';

const fieldClass =
  'min-h-12 w-full min-w-0 rounded-md border border-rule-strong bg-surface px-space-3 text-body focus-visible:outline-2 focus-visible:outline-focus';

function id() {
  return crypto.randomUUID();
}

type StageDraft = {
  title: string;
  checkpointRequired: boolean;
  finalRequired: boolean;
};

export function RepairAdminControls({
  repair,
  requestId,
  requestVersion,
}: {
  repair: RepairDetail | null;
  requestId: string;
  requestVersion: string;
}) {
  const { translate: t } = useUiTranslator();
  const prefix = useId();
  const [requestIdValue] = useState(id);
  const [stages, setStages] = useState<StageDraft[]>([
    { title: 'Complete work', checkpointRequired: false, finalRequired: false },
    {
      title: 'Final inspection',
      checkpointRequired: true,
      finalRequired: true,
    },
  ]);

  if (!repair) {
    return (
      <Card className="min-w-0" title={t('Start a Verified Repair')}>
        <ServiceRequestActionForm
          action={triageRepairAction}
          input={(formData) => ({
            requestId,
            responsibility: String(formData.get('responsibility') ?? ''),
            reason: String(formData.get('reason') ?? ''),
            parentRepairId:
              String(formData.get('parentRepairId') ?? '').trim() || null,
            expectedRequestVersion: requestVersion,
            clientRequestId: requestIdValue,
          })}
          submitLabel={t('Start Repair')}
        >
          <label
            className="grid gap-space-1"
            htmlFor={`${prefix}-responsibility`}
          >
            {t('Who Is Responsible?')}
            <select
              className={fieldClass}
              id={`${prefix}-responsibility`}
              name="responsibility"
              required
            >
              <option value="private">{t('Private')}</option>
              <option value="society">{t('Society')}</option>
              <option value="contract">{t('Contract')}</option>
              <option value="disputed">{t('Disputed')}</option>
            </select>
          </label>
          <label className="grid gap-space-1" htmlFor={`${prefix}-reason`}>
            {t('Triage Reason')}
            <textarea
              className={fieldClass}
              id={`${prefix}-reason`}
              maxLength={1000}
              minLength={2}
              name="reason"
              required
            />
          </label>
          <label className="grid gap-space-1" htmlFor={`${prefix}-parent`}>
            {t('Original Repair ID (Warranty Follow-up Only)')}
            <input
              className={fieldClass}
              id={`${prefix}-parent`}
              name="parentRepairId"
            />
          </label>
        </ServiceRequestActionForm>
      </Card>
    );
  }

  return (
    <div className="grid min-w-0 gap-space-4">
      <Card className="min-w-0" title={t('Repair Estimate')}>
        <ServiceRequestActionForm
          action={reviseRepairEstimateAction}
          idempotent
          input={(formData) => ({
            repairId: repair.id,
            payer: String(formData.get('payer') ?? ''),
            scope: String(formData.get('scope') ?? ''),
            labourPaise: Math.round(
              Number(String(formData.get('labourRupees') ?? '0')) * 100,
            ),
            materialCeilingPaise: Math.round(
              Number(String(formData.get('materialRupees') ?? '0')) * 100,
            ),
            expectedVersion: repair.version,
          })}
          submitLabel={t('Save Estimate Revision')}
        >
          <label className="grid gap-space-1" htmlFor={`${prefix}-payer`}>
            {t('Payer')}
            <select
              className={fieldClass}
              defaultValue={repair.responsibility}
              id={`${prefix}-payer`}
              name="payer"
            >
              <option value="private">{t('Private')}</option>
              <option value="society">{t('Society')}</option>
              <option value="contract">{t('Contract')}</option>
              <option value="disputed">{t('Disputed')}</option>
            </select>
          </label>
          <label className="grid gap-space-1" htmlFor={`${prefix}-scope`}>
            {t('Quote Scope')}
            <textarea
              className={fieldClass}
              id={`${prefix}-scope`}
              maxLength={2000}
              minLength={2}
              name="scope"
              required
            />
          </label>
          <label className="grid gap-space-1" htmlFor={`${prefix}-labour`}>
            {t('Labour in Rupees')}
            <input
              className={fieldClass}
              id={`${prefix}-labour`}
              inputMode="decimal"
              min="0"
              name="labourRupees"
              required
              step="0.01"
              type="number"
            />
          </label>
          <label className="grid gap-space-1" htmlFor={`${prefix}-material`}>
            {t('Material Ceiling in Rupees')}
            <input
              className={fieldClass}
              id={`${prefix}-material`}
              inputMode="decimal"
              min="0"
              name="materialRupees"
              required
              step="0.01"
              type="number"
            />
          </label>
        </ServiceRequestActionForm>
      </Card>

      <Card className="min-w-0" title={t('Ordered Work and Mandatory Checks')}>
        <ServiceRequestActionForm
          action={planRepairStagesAction}
          idempotent
          input={() => ({
            repairId: repair.id,
            stages,
            expectedVersion: repair.version,
          })}
          submitLabel={t('Save Stages and Checks')}
        >
          <ol className="grid gap-space-3">
            {stages.map((stage, index) => (
              <li
                className="grid gap-space-2 rounded-md border border-rule p-space-3"
                key={index}
              >
                <label
                  className="grid gap-space-1"
                  htmlFor={`${prefix}-stage-${index}`}
                >
                  {t('Stage {number}', { number: index + 1 })}
                  <input
                    className={fieldClass}
                    id={`${prefix}-stage-${index}`}
                    onChange={(event) =>
                      setStages((current) =>
                        current.map((item, position) =>
                          position === index
                            ? { ...item, title: event.currentTarget.value }
                            : item,
                        ),
                      )
                    }
                    value={stage.title}
                  />
                </label>
                <label className="flex min-h-12 items-center gap-space-2">
                  <input
                    checked={stage.checkpointRequired}
                    onChange={(event) =>
                      setStages((current) =>
                        current.map((item, position) =>
                          position === index
                            ? {
                                ...item,
                                checkpointRequired: event.currentTarget.checked,
                                finalRequired:
                                  event.currentTarget.checked &&
                                  item.finalRequired,
                              }
                            : item,
                        ),
                      )
                    }
                    type="checkbox"
                  />
                  {t('Promise a check')}
                </label>
              </li>
            ))}
          </ol>
          <button
            className="min-h-12 rounded-md border border-rule-strong px-space-4 font-semibold"
            onClick={() =>
              setStages((current) => [
                ...current.map((stage) => ({
                  ...stage,
                  finalRequired: false,
                })),
                {
                  title: '',
                  checkpointRequired: true,
                  finalRequired: true,
                },
              ])
            }
            type="button"
          >
            {t('Add Stage')}
          </button>
          <p className="text-caption text-ink-muted">
            {t(
              'The final stage always carries the mandatory final check. Promised checks cannot be removed after work starts.',
            )}
          </p>
        </ServiceRequestActionForm>
      </Card>

      {repair.stages.length ? (
        <Card className="min-w-0" title={t('Propose a Visit')}>
          <ServiceRequestActionForm
            action={proposeRepairVisitAction}
            idempotent
            input={(formData) => ({
              repairId: repair.id,
              stageId: String(formData.get('stageId') ?? ''),
              proposedFrom: localTimeToIso(
                String(formData.get('proposedFrom') ?? ''),
                'Asia/Kolkata',
              ),
              proposedTo: localTimeToIso(
                String(formData.get('proposedTo') ?? ''),
                'Asia/Kolkata',
              ),
              expectedVersion: repair.version,
            })}
            submitLabel={t('Propose Visit Window')}
          >
            <label
              className="grid gap-space-1"
              htmlFor={`${prefix}-visit-stage`}
            >
              {t('Stage')}
              <select
                className={fieldClass}
                id={`${prefix}-visit-stage`}
                name="stageId"
              >
                {repair.stages.map((stage) => (
                  <option key={stage.id} value={stage.id}>
                    {stage.ordinal}. {stage.title}
                  </option>
                ))}
              </select>
            </label>
            <label
              className="grid gap-space-1"
              htmlFor={`${prefix}-visit-from`}
            >
              {t('From')}
              <input
                className={fieldClass}
                id={`${prefix}-visit-from`}
                name="proposedFrom"
                required
                type="datetime-local"
              />
            </label>
            <label className="grid gap-space-1" htmlFor={`${prefix}-visit-to`}>
              {t('To')}
              <input
                className={fieldClass}
                id={`${prefix}-visit-to`}
                name="proposedTo"
                required
                type="datetime-local"
              />
            </label>
          </ServiceRequestActionForm>
        </Card>
      ) : null}

      {repair.stages.some(
        ({ state }) => state === 'active' || state === 'failed',
      ) ? (
        <Card className="min-w-0" title={t('Submit Work for Check')}>
          <ServiceRequestActionForm
            action={submitRepairStageAction}
            idempotent
            input={(formData) => ({
              stageId: String(formData.get('stageId') ?? ''),
              workNote: String(formData.get('workNote') ?? ''),
              evidenceReference:
                String(formData.get('evidenceReference') ?? '').trim() || null,
              expectedVersion: repair.version,
            })}
            submitLabel={t('Submit Stage for Check')}
          >
            <label
              className="grid gap-space-1"
              htmlFor={`${prefix}-submit-stage`}
            >
              {t('Stage')}
              <select
                className={fieldClass}
                id={`${prefix}-submit-stage`}
                name="stageId"
              >
                {repair.stages
                  .filter(
                    ({ state }) => state === 'active' || state === 'failed',
                  )
                  .map((stage) => (
                    <option key={stage.id} value={stage.id}>
                      {stage.title}
                    </option>
                  ))}
              </select>
            </label>
            <label className="grid gap-space-1" htmlFor={`${prefix}-work`}>
              {t('Work Done and What Remains')}
              <textarea
                className={fieldClass}
                id={`${prefix}-work`}
                maxLength={1000}
                minLength={2}
                name="workNote"
                required
              />
            </label>
            <label className="grid gap-space-1" htmlFor={`${prefix}-evidence`}>
              {t('Private Evidence Reference (Optional)')}
              <input
                className={fieldClass}
                id={`${prefix}-evidence`}
                maxLength={500}
                name="evidenceReference"
              />
            </label>
          </ServiceRequestActionForm>
        </Card>
      ) : null}

      <Card className="min-w-0" title={t('Actual Cost Evidence')}>
        <ServiceRequestActionForm
          action={recordRepairCostAction}
          idempotent
          input={(formData) => ({
            repairId: repair.id,
            kind: String(formData.get('kind') ?? ''),
            description: String(formData.get('description') ?? ''),
            amountPaise:
              String(formData.get('amountRupees') ?? '').trim() === ''
                ? null
                : Math.round(Number(formData.get('amountRupees')) * 100),
            evidenceReference:
              String(formData.get('evidenceReference') ?? '').trim() || null,
            effectiveDate: String(formData.get('effectiveDate') ?? ''),
            expectedVersion: repair.version,
          })}
          submitLabel={t('Record Actual Cost Evidence')}
        >
          <label className="grid gap-space-1" htmlFor={`${prefix}-cost-kind`}>
            {t('Cost Kind')}
            <select
              className={fieldClass}
              id={`${prefix}-cost-kind`}
              name="kind"
            >
              <option value="labour">{t('Labour')}</option>
              <option value="contractor_parts">{t('Contractor parts')}</option>
            </select>
          </label>
          <label
            className="grid gap-space-1"
            htmlFor={`${prefix}-cost-description`}
          >
            {t('Description')}
            <input
              className={fieldClass}
              id={`${prefix}-cost-description`}
              maxLength={500}
              minLength={2}
              name="description"
              required
            />
          </label>
          <label className="grid gap-space-1" htmlFor={`${prefix}-cost-amount`}>
            {t('Amount in Rupees (Unknown if Blank)')}
            <input
              className={fieldClass}
              id={`${prefix}-cost-amount`}
              min="0"
              name="amountRupees"
              step="0.01"
              type="number"
            />
          </label>
          <label
            className="grid gap-space-1"
            htmlFor={`${prefix}-cost-reference`}
          >
            {t('Evidence Reference (Optional)')}
            <input
              className={fieldClass}
              id={`${prefix}-cost-reference`}
              maxLength={500}
              name="evidenceReference"
            />
          </label>
          <label className="grid gap-space-1" htmlFor={`${prefix}-cost-date`}>
            {t('Effective Date')}
            <input
              className={fieldClass}
              id={`${prefix}-cost-date`}
              name="effectiveDate"
              required
              type="date"
            />
          </label>
        </ServiceRequestActionForm>
        <ul className="grid gap-space-2">
          {repair.costs.map((cost) => (
            <li className="border-b border-rule pb-space-2" key={cost.id}>
              <p className="text-body-strong">{cost.description}</p>
              <p className="text-caption text-ink-muted">
                {t(cost.kind)} ·{' '}
                {cost.amount_paise === null
                  ? t('Unknown')
                  : `₹${cost.amount_paise / 100}`}{' '}
                · {cost.effective_date}
              </p>
            </li>
          ))}
        </ul>
      </Card>

      <Card className="min-w-0" title={t('Link a Distinct Common Report')}>
        <ServiceRequestActionForm
          action={linkRepairReportAction}
          idempotent
          input={(formData) => ({
            repairId: repair.id,
            requestId: String(formData.get('requestId') ?? ''),
            reason: String(formData.get('reason') ?? ''),
            expectedVersion: repair.version,
          })}
          submitLabel={t('Link Common Report')}
        >
          <label className="grid gap-space-1" htmlFor={`${prefix}-report`}>
            {t('Common Request ID')}
            <input
              className={fieldClass}
              id={`${prefix}-report`}
              name="requestId"
              required
            />
          </label>
          <label className="grid gap-space-1" htmlFor={`${prefix}-link-reason`}>
            {t('Reason')}
            <textarea
              className={fieldClass}
              id={`${prefix}-link-reason`}
              maxLength={500}
              minLength={2}
              name="reason"
              required
            />
          </label>
        </ServiceRequestActionForm>
      </Card>

      <Card className="min-w-0" title={t('End Without Acceptance')}>
        <p className="text-caption text-ink-muted">
          {t(
            'After fourteen days without a reply, or with documented failed contact or all participants departed. This is unverified, never accepted.',
          )}
        </p>
        <ServiceRequestActionForm
          action={endRepairUnverifiedAction}
          idempotent
          input={(formData) => ({
            repairId: repair.id,
            reason: String(formData.get('reason') ?? ''),
            contactEvidence:
              String(formData.get('contactEvidence') ?? '').trim() || null,
            expectedVersion: repair.version,
          })}
          submitLabel={t('End Unverified')}
        >
          <label className="grid gap-space-1" htmlFor={`${prefix}-end-reason`}>
            {t('Reason')}
            <textarea
              className={fieldClass}
              id={`${prefix}-end-reason`}
              maxLength={1000}
              minLength={2}
              name="reason"
              required
            />
          </label>
          <label className="grid gap-space-1" htmlFor={`${prefix}-contact`}>
            {t('Failed Contact Evidence (Required Before 14 Days)')}
            <textarea
              className={fieldClass}
              id={`${prefix}-contact`}
              maxLength={1000}
              name="contactEvidence"
            />
          </label>
        </ServiceRequestActionForm>
      </Card>
    </div>
  );
}

export function RepairCheckQueue({ items }: { items: RepairCheckQueueItem[] }) {
  const { locale, translate: t } = useUiTranslator();
  const [ids] = useState(() => items.map(() => crypto.randomUUID()));
  const [defects, setDefects] = useState<Record<string, string>>({});
  return (
    <Card className="min-w-0" title={t('Repair Checks')}>
      {items.length === 0 ? (
        <p className="text-body text-ink-muted">
          {t('No submitted common repair needs an independent check.')}
        </p>
      ) : (
        <ul className="grid gap-space-3">
          {items.map((item, index) => (
            <li
              className="grid gap-space-3 rounded-md border border-rule p-space-3"
              key={item.attempt_id}
            >
              <div>
                <p className="text-body-strong">
                  {item.stage}
                  {item.final_required ? ` · ${t('Final check')}` : ''}
                </p>
                <p className="text-body">{item.work_note}</p>
                <p className="text-caption text-ink-muted">
                  {item.submitted_by_name ?? t('Fixer')} ·{' '}
                  {formatLocalizedDateTime(
                    new Date(item.submitted_at),
                    locale ?? 'en',
                    {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                      timeZone: 'Asia/Kolkata',
                    },
                  )}
                </p>
                <p className="text-caption text-ink-muted">
                  {t('The recorded fixer cannot verify this submission.')}
                </p>
              </div>
              <label
                className="grid gap-space-1"
                htmlFor={`repair-defect-${item.attempt_id}`}
              >
                {t('Defects (Required to Fail)')}
                <textarea
                  className={fieldClass}
                  id={`repair-defect-${item.attempt_id}`}
                  maxLength={1000}
                  onChange={(event) =>
                    setDefects((current) => ({
                      ...current,
                      [item.attempt_id]: event.currentTarget.value,
                    }))
                  }
                  value={defects[item.attempt_id] ?? ''}
                />
              </label>
              <div className="flex flex-wrap gap-space-3">
                <ServiceRequestActionForm
                  action={checkRepairStageAction}
                  className="inline-grid"
                  input={() => ({
                    attemptId: item.attempt_id,
                    result: 'pass',
                    defects: null,
                    expectedVersion: item.version,
                    clientRequestId: ids[index],
                  })}
                  submitLabel={t('Pass Check')}
                >
                  {null}
                </ServiceRequestActionForm>
                <ServiceRequestActionForm
                  action={checkRepairStageAction}
                  className="inline-grid"
                  input={() => ({
                    attemptId: item.attempt_id,
                    result: 'fail',
                    defects: defects[item.attempt_id] ?? '',
                    expectedVersion: item.version,
                    clientRequestId: ids[index],
                  })}
                  submitLabel={t('Record Defects')}
                >
                  {null}
                </ServiceRequestActionForm>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
