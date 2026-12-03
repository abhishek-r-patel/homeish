// Render resident pending and pre-approved visitor controls.
'use client';

import {
  createVisitorPreApprovalAction,
  decideVisitorAction,
  recordVisitorPreApprovalShareAction,
} from '@/app/(resident)/visitors/actions';
import { useUiTranslator } from '@/components/ui/language';
import { Card } from '@/components/ui/record-display';
import { formatLocalizedNumber } from '@/core/i18n/format';
import type { VisitorEntry, VisitorUnitOption } from '../schemas/visitor';
import { VisitorActionForm } from './action-form';

function unitLabel(unit: VisitorUnitOption) {
  return unit.block ? `${unit.block} · ${unit.number}` : unit.number;
}

export function ResidentVisitorApprovals({
  pending,
  units,
}: {
  pending: VisitorEntry[];
  units: VisitorUnitOption[];
}) {
  const { locale, translate: t } = useUiTranslator();
  return (
    <>
      <Card
        description={t("Approvals close after the society's response timeout.")}
        title={t('Waiting for your response')}
      >
        {pending.length ? (
          <ul className="grid gap-space-3">
            {pending.map((entry) => (
              <li
                className="grid gap-space-3 rounded-md border border-rule p-space-4"
                key={entry.id}
              >
                <div>
                  <h2 className="text-body-strong">{entry.visitor_name}</h2>
                  <p className="text-caption text-ink-muted">
                    {entry.purpose} ·{' '}
                    {formatLocalizedNumber(entry.people_count, locale ?? 'en')}{' '}
                    people
                    {entry.visitor_phone ? ` · ${entry.visitor_phone}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap gap-space-2">
                  {(['approve', 'deny'] as const).map((decision) => (
                    <VisitorActionForm
                      action={decideVisitorAction}
                      className="inline"
                      key={decision}
                    >
                      <input name="entryId" type="hidden" value={entry.id} />
                      <input name="decision" type="hidden" value={decision} />
                      <button
                        className={`min-h-14 rounded-md px-space-5 font-semibold focus-visible:outline-2 focus-visible:outline-focus ${decision === 'approve' ? 'bg-brand text-white' : 'border border-rule-strong text-ink'}`}
                        type="submit"
                      >
                        {decision === 'approve' ? t('Allow') : t('Deny')}
                      </button>
                    </VisitorActionForm>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body text-ink-muted">
            {t('No visitors need approval.')}
          </p>
        )}
      </Card>

      <Card
        description={t(
          'The QR and manual code represent the same single-use approval.',
        )}
        title={t('Pre-approve a visitor')}
      >
        {units.length ? (
          <VisitorActionForm
            action={createVisitorPreApprovalAction}
            className="grid gap-space-3"
            preApprovalShareAction={recordVisitorPreApprovalShareAction}
          >
            <label
              className="grid gap-space-1 text-body-strong"
              htmlFor="preapproval-unit"
            >
              {t('Unit')}
              <select
                className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
                id="preapproval-unit"
                name="unitId"
                required
              >
                {units.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unitLabel(unit)}
                  </option>
                ))}
              </select>
            </label>
            <label
              className="grid gap-space-1 text-body-strong"
              htmlFor="preapproval-name"
            >
              {t('Visitor name')}
              <input
                className="min-h-12 rounded-md border border-rule px-space-3"
                id="preapproval-name"
                maxLength={120}
                name="visitorName"
                required
              />
            </label>
            <label
              className="grid gap-space-1 text-body-strong"
              htmlFor="preapproval-from"
            >
              {t('Valid from (society time)')}
              <input
                className="min-h-12 rounded-md border border-rule px-space-3"
                id="preapproval-from"
                name="validFrom"
                required
                type="datetime-local"
              />
            </label>
            <label
              className="grid gap-space-1 text-body-strong"
              htmlFor="preapproval-to"
            >
              {t('Valid until (society time)')}
              <input
                className="min-h-12 rounded-md border border-rule px-space-3"
                id="preapproval-to"
                name="validTo"
                required
                type="datetime-local"
              />
            </label>
            <label
              className="grid gap-space-1 text-body-strong"
              htmlFor="preapproval-vehicle"
            >
              {t('Vehicle number (optional)')}
              <input
                className="min-h-12 rounded-md border border-rule px-space-3"
                id="preapproval-vehicle"
                maxLength={20}
                name="vehicleNo"
              />
            </label>
            <button
              className="min-h-14 rounded-md bg-brand px-space-4 font-semibold text-white"
              type="submit"
            >
              {t('Create pre-approval')}
            </button>
          </VisitorActionForm>
        ) : (
          <p className="text-body text-ink-muted">
            {t('Your account has no active unit occupancy.')}
          </p>
        )}
      </Card>
    </>
  );
}
