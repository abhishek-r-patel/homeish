// Render saved frequent visitors and one-step pre-approval controls.
'use client';

import {
  preApproveFrequentVisitorAction,
  recordVisitorPreApprovalShareAction,
  removeFrequentVisitorAction,
  saveFrequentVisitorAction,
} from '@/app/(resident)/visitors/actions';
import { useUiTranslator } from '@/components/ui/language';
import { Card } from '@/components/ui/record-display';
import type {
  VisitorFrequentVisitor,
  VisitorUnitOption,
} from '../schemas/visitor';
import { VisitorActionForm } from './action-form';

function unitLabel(unit: VisitorUnitOption) {
  return unit.block ? `${unit.block} · ${unit.number}` : unit.number;
}

export function ResidentFrequentVisitors({
  units,
  frequentByUnit,
}: {
  units: VisitorUnitOption[];
  frequentByUnit: {
    unit: VisitorUnitOption;
    visitors: VisitorFrequentVisitor[];
  }[];
}) {
  const { translate: t } = useUiTranslator();
  return (
    <>
      <Card
        description={t(
          'Save people who visit often, then create a one-time code for them in one step.',
        )}
        title={t('Frequent visitors')}
      >
        {units.length ? (
          <div className="grid gap-space-4">
            <VisitorActionForm
              action={saveFrequentVisitorAction}
              className="grid gap-space-3"
            >
              <label
                className="grid gap-space-1 text-body-strong"
                htmlFor="frequent-unit"
              >
                {t('Unit')}
                <select
                  className="min-h-12 rounded-md border border-rule bg-surface px-space-3"
                  id="frequent-unit"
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
                htmlFor="frequent-name"
              >
                {t('Visitor name')}
                <input
                  className="min-h-12 rounded-md border border-rule px-space-3"
                  id="frequent-name"
                  maxLength={120}
                  name="visitorName"
                  required
                />
              </label>
              <label
                className="grid gap-space-1 text-body-strong"
                htmlFor="frequent-vehicle"
              >
                {t('Vehicle number (optional)')}
                <input
                  className="min-h-12 rounded-md border border-rule px-space-3"
                  id="frequent-vehicle"
                  maxLength={20}
                  name="vehicleNo"
                />
              </label>
              <button
                className="min-h-12 w-fit rounded-md border border-rule-strong px-space-4 font-semibold focus-visible:outline-2 focus-visible:outline-focus"
                type="submit"
              >
                {t('Save frequent visitor')}
              </button>
            </VisitorActionForm>
            {frequentByUnit.some(({ visitors }) => visitors.length) ? (
              <ul className="grid gap-space-3">
                {frequentByUnit.flatMap(({ unit, visitors }) =>
                  visitors.map((visitor) => (
                    <li
                      className="grid gap-space-3 rounded-md border border-rule p-space-4"
                      key={visitor.id}
                    >
                      <div>
                        <h2 className="text-body-strong">
                          {visitor.visitor_name}
                        </h2>
                        <p className="text-caption text-ink-muted">
                          {unitLabel(unit)}
                          {visitor.vehicle_no ? ` · ${visitor.vehicle_no}` : ''}
                        </p>
                      </div>
                      <VisitorActionForm
                        action={preApproveFrequentVisitorAction}
                        className="grid gap-space-2"
                        preApprovalShareAction={
                          recordVisitorPreApprovalShareAction
                        }
                      >
                        <input
                          name="frequentVisitorId"
                          type="hidden"
                          value={visitor.id}
                        />
                        <label
                          className="grid gap-space-1 text-caption"
                          htmlFor={`frequent-from-${visitor.id}`}
                        >
                          {t('Valid from (society time)')}
                          <input
                            className="min-h-11 rounded-md border border-rule px-space-3"
                            id={`frequent-from-${visitor.id}`}
                            name="validFrom"
                            required
                            type="datetime-local"
                          />
                        </label>
                        <label
                          className="grid gap-space-1 text-caption"
                          htmlFor={`frequent-to-${visitor.id}`}
                        >
                          {t('Valid until (society time)')}
                          <input
                            className="min-h-11 rounded-md border border-rule px-space-3"
                            id={`frequent-to-${visitor.id}`}
                            name="validTo"
                            required
                            type="datetime-local"
                          />
                        </label>
                        <button
                          aria-label={t('Pre-approve {name}', {
                            name: visitor.visitor_name,
                          })}
                          className="min-h-12 w-fit rounded-md bg-brand px-space-4 font-semibold text-white focus-visible:outline-2 focus-visible:outline-focus"
                          type="submit"
                        >
                          {t('Pre-approve')}
                        </button>
                      </VisitorActionForm>
                      <VisitorActionForm action={removeFrequentVisitorAction}>
                        <input
                          name="frequentVisitorId"
                          type="hidden"
                          value={visitor.id}
                        />
                        <button
                          aria-label={t(
                            'Remove {name} from frequent visitors',
                            { name: visitor.visitor_name },
                          )}
                          className="min-h-11 rounded-md border border-rule-strong px-space-3 font-semibold focus-visible:outline-2 focus-visible:outline-focus"
                          type="submit"
                        >
                          {t('Remove')}
                        </button>
                      </VisitorActionForm>
                    </li>
                  )),
                )}
              </ul>
            ) : (
              <p className="text-body text-ink-muted">
                {t('You have no saved frequent visitors.')}
              </p>
            )}
          </div>
        ) : (
          <p className="text-body text-ink-muted">
            {t('Your account has no active unit occupancy.')}
          </p>
        )}
      </Card>
    </>
  );
}
