// Compare P77 maintenance recovery alternatives without changing Billing.
'use client';

import { useState, useTransition } from 'react';
import { saveMaintenanceScenarioAction } from '@/modules/expense/actions/budget-actions';
import type { ServerActionResult } from '@/core/actions/server-action';
import { Button } from '@/components/ui/button';
import { Banner, EmptyState } from '@/components/ui/feedback';
import { Card } from '@/components/ui/record-display';
import { useUiTranslator } from '@/components/ui/language';
import { ActionResult } from '@/modules/billing/components/action-state';
import { formatLocalizedCurrency } from '@/core/i18n/format';
import type { ExpenseBudget } from '@/modules/expense/schemas/budget-read-validation';
import type { MaintenanceScenario } from '@/modules/expense/schemas/scenario-validation';
import { EXPENSE_BUDGET_MONTHS } from '@/modules/expense/schemas/budget-common-validation';
import { MaintenanceScenarioApprovalForm } from '@/modules/expense/components/budget-approval-forms';

type ChargeMethod = 'equal' | 'area' | 'mixed' | 'custom' | 'percent_of_charge';

type ChargeInput = {
  selected: boolean;
  method: ChargeMethod;
  target: string;
  fixed: string;
  area: string;
  baseId: string;
  percent: string;
  exemptIds: string[];
  gap: string;
  gapReference: string;
  custom: Record<string, string>;
};

function monthDate(financialYear: number, index: number) {
  const year = index < 9 ? financialYear : financialYear + 1;
  const month = index < 9 ? index + 4 : index - 8;
  return `${year}-${String(month).padStart(2, '0')}-01`;
}

function initialCharge(): ChargeInput {
  return {
    selected: false,
    method: 'equal',
    target: '',
    fixed: '',
    area: '',
    baseId: '',
    percent: '',
    exemptIds: [],
    gap: '0.00',
    gapReference: '',
    custom: {},
  };
}

function exactRupeesToPaise(value: string) {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) return '0';
  const [whole = '', fraction = ''] = value.split('.');
  return String(BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, '0')));
}

export function ScenarioComparison({
  workspace,
  comparison,
  action = saveMaintenanceScenarioAction,
}: {
  workspace: ExpenseBudget;
  comparison: MaintenanceScenario;
  action?: (form: FormData) => Promise<ServerActionResult<string>>;
}) {
  const { locale, translate: t } = useUiTranslator();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ServerActionResult<string> | null>(null);
  const [selectedScenario, setSelectedScenario] = useState('');
  const [name, setName] = useState('');
  const [months, setMonths] = useState<string[]>([]);
  const [headStates, setHeadStates] = useState(() =>
    workspace.current_plan
      .filter((head) => head.kind === 'spending')
      .map((head) => ({
        categoryId: head.category_id,
        incomeType: head.income_type,
        name: head.name,
        recovery: 'full' as 'full' | 'partial' | 'excluded',
        amount: '',
      })),
  );
  const [reserve, setReserve] = useState({ amount: '0.00', reference: '' });
  const [offsets, setOffsets] = useState([{ amount: '0.00', reference: '' }]);
  const [surplus, setSurplus] = useState({ amount: '0.00', reference: '' });
  const [provided, setProvided] = useState({
    amount: '0.00',
    reference: '',
  });
  const [charges, setCharges] = useState<Record<string, ChargeInput>>(() =>
    Object.fromEntries(
      comparison.charges.map((charge) => [charge.id, initialCharge()]),
    ),
  );
  const activeScenario = comparison.scenarios.find(
    (scenario) => scenario.id === selectedScenario,
  );
  const money = (paise: number | string) =>
    formatLocalizedCurrency(paise, locale ?? 'en');

  function save() {
    if (pending || !workspace.budget) return;
    const selectedCharges = comparison.charges.flatMap((charge) => {
      const value = charges[charge.id]!;
      if (!value.selected) return [];
      return [
        {
          chargeTypeId: charge.id,
          targetRupees: value.target,
          method: value.method,
          fixedRupees: value.fixed || '0.00',
          areaRupees: value.area || '0.00',
          baseChargeTypeId:
            value.method === 'percent_of_charge' ? value.baseId : null,
          percentBasisPoints:
            value.method === 'percent_of_charge' && value.percent
              ? Math.round(Number(value.percent) * 100)
              : null,
          customAmounts:
            value.method === 'custom'
              ? comparison.units.map((unit) => ({
                  unitId: unit.id,
                  amountRupees: value.custom[unit.id] ?? '',
                }))
              : [],
          exemptUnitIds: value.exemptIds,
          gapFunding: {
            amountRupees: value.gap,
            reference: value.gapReference,
          },
        },
      ];
    });
    const data = {
      scenarioId: activeScenario?.id ?? null,
      financialYear: workspace.financial_year,
      name: activeScenario?.name ?? name,
      budgetId: workspace.budget.id,
      expectedBudgetVersion: workspace.budget.version,
      expectedRevision: activeScenario?.revision ?? null,
      months,
      heads: headStates.map((head) => ({
        categoryId: head.categoryId,
        incomeType: head.incomeType,
        recovery: head.recovery,
        amountRupees: head.recovery === 'partial' ? head.amount : '',
      })),
      reserve: {
        amountRupees: reserve.amount,
        reference: reserve.reference,
      },
      offsets: offsets
        .filter((offset) => offset.amount !== '0.00' && offset.amount !== '')
        .map((offset) => ({
          amountRupees: offset.amount,
          reference: offset.reference,
        })),
      priorSurplus: {
        amountRupees: surplus.amount,
        reference: surplus.reference,
      },
      alreadyProvidedPaise: provided.amount
        ? exactRupeesToPaise(provided.amount)
        : '0',
      alreadyProvidedReference: provided.reference,
      charges: selectedCharges,
      clientRequestId: crypto.randomUUID(),
    };
    const form = new FormData();
    form.set('input', JSON.stringify(data));
    startTransition(async () => {
      setResult(null);
      try {
        setResult(await action(form));
      } catch {
        setResult({
          ok: false,
          code: 'INTEGRATION_FAILED',
          message:
            'The comparison could not be saved. Your inputs remain here; check the connection and retry.',
        });
      }
    });
  }

  function updateCharge(id: string, patch: Partial<ChargeInput>) {
    setCharges((current) => ({
      ...current,
      [id]: { ...current[id]!, ...patch },
    }));
  }

  return (
    <div className="grid gap-space-5">
      <ActionResult result={result} />
      {comparison.scenarios.length ? (
        <Card
          title={t('Compare Maintenance Alternatives')}
          description={t(
            'Up to three saved alternatives sit beside the current configured rate. These figures do not change charges or bills.',
          )}
        >
          <div className="grid gap-space-3">
            <div
              aria-label={t('Maintenance alternative amounts by flat')}
              className="overflow-x-auto"
              role="region"
              tabIndex={0}
            >
              <table className="w-full min-w-[48rem] border-collapse text-left">
                <thead>
                  <tr className="border-b border-rule">
                    <th className="p-space-2">{t('Flat')}</th>
                    <th className="p-space-2 text-right">
                      {t('Current rate')}
                    </th>
                    {comparison.scenarios.map((scenario) => (
                      <th
                        className="p-space-2 text-right"
                        key={scenario.version_id}
                      >
                        {scenario.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {comparison.units.map((unit) => (
                    <tr className="border-b border-rule" key={unit.id}>
                      <th className="p-space-2 font-normal">{unit.number}</th>
                      <td className="p-space-2 text-right text-ink-muted">
                        {t('Configured per charge')}
                      </td>
                      {comparison.scenarios.map((scenario) => {
                        const amount = scenario.rows
                          .filter(
                            (row) => row.unit_id === unit.id && row.eligible,
                          )
                          .reduce(
                            (sum, row) => sum + BigInt(row.amount_paise),
                            BigInt(0),
                          );
                        return (
                          <td
                            className="p-space-2 text-right tabular-nums"
                            key={scenario.version_id}
                          >
                            {money(amount.toString())}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="grid gap-space-2 medium:grid-cols-3">
              {comparison.scenarios.map((scenario) => (
                <div
                  className="rounded-md border border-rule p-space-3"
                  key={scenario.version_id}
                >
                  <p className="font-semibold">{scenario.name}</p>
                  <p className="text-caption text-ink-muted">
                    {money(scenario.target_paise)} · {scenario.months.length}{' '}
                    {t('selected months')}
                  </p>
                  <p className="text-caption">
                    {t('Billed pool')} {money(scenario.allocated_paise)} ·{' '}
                    {t('Documented gap funding')}{' '}
                    {money(scenario.exemption_funding_paise)}
                  </p>
                  {scenario.budget_stale ? (
                    <Banner tone="danger">
                      {t('Budget changed. Recompare before use.')}
                    </Banner>
                  ) : null}
                  {workspace.can_manage && !scenario.budget_stale ? (
                    <details className="mt-space-3">
                      <summary className="min-h-12 cursor-pointer content-center font-semibold">
                        {t('Record Approval')}
                      </summary>
                      <MaintenanceScenarioApprovalForm
                        today={workspace.today}
                        versionId={scenario.version_id}
                      />
                    </details>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        </Card>
      ) : (
        <EmptyState
          title={t('No Maintenance Alternatives Yet')}
          description={t(
            'Save a comparison from this approved budget. Nothing will be billed.',
          )}
        />
      )}
      {workspace.can_manage ? (
        <Card
          title={t('Save a Maintenance Comparison')}
          description={t(
            'Use exact amounts. Fixed custom and percentage inputs are never silently changed to make a total fit.',
          )}
        >
          <div className="grid gap-space-4">
            <label className="grid gap-space-1">
              {t('Comparison to revise')}
              <select
                className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
                onChange={(event) => {
                  const id = event.target.value;
                  setSelectedScenario(id);
                  setName(
                    comparison.scenarios.find((item) => item.id === id)?.name ??
                      '',
                  );
                }}
                value={selectedScenario}
              >
                <option value="">{t('New named alternative')}</option>
                {comparison.scenarios.map((scenario) => (
                  <option key={scenario.id} value={scenario.id}>
                    {scenario.name} · {t('Revision')} {scenario.revision}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-space-1">
              {t('Comparison Name')}
              <input
                className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
                disabled={Boolean(activeScenario)}
                maxLength={120}
                onChange={(event) => setName(event.target.value)}
                required
                value={activeScenario?.name ?? name}
              />
            </label>
            <fieldset className="grid gap-space-2">
              <legend className="font-semibold">{t('Unbilled Months')}</legend>
              <div className="grid grid-cols-2 gap-space-2 medium:grid-cols-4">
                {EXPENSE_BUDGET_MONTHS.map((month, index) => {
                  const value = monthDate(workspace.financial_year, index);
                  return (
                    <label
                      className="flex min-h-12 items-center gap-space-2"
                      key={value}
                    >
                      <input
                        checked={months.includes(value)}
                        onChange={(event) =>
                          setMonths(
                            event.target.checked
                              ? [...months, value].sort()
                              : months.filter((item) => item !== value),
                          )
                        }
                        type="checkbox"
                      />
                      {t(month)}
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <fieldset className="grid gap-space-3">
              <legend className="font-semibold">
                {t('Recoverable Budget Heads')}
              </legend>
              {headStates.map((head, index) => (
                <div
                  className="grid gap-space-2 rounded-md border border-rule p-space-3 medium:grid-cols-[minmax(0,1fr)_12rem_10rem]"
                  key={`${head.categoryId}:${head.incomeType}`}
                >
                  <span className="font-semibold">{head.name}</span>
                  <select
                    aria-label={`${head.name} ${t('Recovery')}`}
                    className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
                    onChange={(event) =>
                      setHeadStates((current) =>
                        current.map((item, itemIndex) =>
                          itemIndex === index
                            ? {
                                ...item,
                                recovery: event.target
                                  .value as typeof item.recovery,
                              }
                            : item,
                        ),
                      )
                    }
                    value={head.recovery}
                  >
                    <option value="full">{t('Full recovery')}</option>
                    <option value="partial">{t('Partial recovery')}</option>
                    <option value="excluded">{t('Excluded')}</option>
                  </select>
                  {head.recovery === 'partial' ? (
                    <input
                      aria-label={`${head.name} ${t('Recoverable amount')}`}
                      className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
                      inputMode="decimal"
                      onChange={(event) =>
                        setHeadStates((current) =>
                          current.map((item, itemIndex) =>
                            itemIndex === index
                              ? { ...item, amount: event.target.value }
                              : item,
                          ),
                        )
                      }
                      placeholder={t('Rupees')}
                      value={head.amount}
                    />
                  ) : null}
                </div>
              ))}
            </fieldset>
            <div className="grid gap-space-3 medium:grid-cols-2">
              {[
                { label: 'Reserve need', value: reserve, set: setReserve },
                {
                  label: 'Prior surplus used',
                  value: surplus,
                  set: setSurplus,
                },
                {
                  label: 'Earlier months already provided',
                  value: provided,
                  set: setProvided,
                },
              ].map((field) => (
                <div className="grid gap-space-2" key={field.label}>
                  <label className="grid gap-space-1">
                    {t(field.label)}
                    <input
                      className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
                      inputMode="decimal"
                      onChange={(event) =>
                        field.set({
                          ...field.value,
                          amount: event.target.value,
                        })
                      }
                      value={field.value.amount}
                    />
                  </label>
                  <label className="grid gap-space-1">
                    {t('Approval reference')}
                    <input
                      className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
                      maxLength={200}
                      onChange={(event) =>
                        field.set({
                          ...field.value,
                          reference: event.target.value,
                        })
                      }
                      value={field.value.reference}
                    />
                  </label>
                </div>
              ))}
            </div>
            <fieldset className="grid gap-space-3">
              <legend className="font-semibold">
                {t('Approved Other-income Offsets')}
              </legend>
              {offsets.map((offset, index) => (
                <div
                  className="grid gap-space-2 medium:grid-cols-2"
                  key={index}
                >
                  <input
                    aria-label={t('Offset amount')}
                    className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
                    inputMode="decimal"
                    onChange={(event) =>
                      setOffsets((current) =>
                        current.map((item, itemIndex) =>
                          itemIndex === index
                            ? { ...item, amount: event.target.value }
                            : item,
                        ),
                      )
                    }
                    value={offset.amount}
                  />
                  <input
                    aria-label={t('Offset approval reference')}
                    className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
                    onChange={(event) =>
                      setOffsets((current) =>
                        current.map((item, itemIndex) =>
                          itemIndex === index
                            ? { ...item, reference: event.target.value }
                            : item,
                        ),
                      )
                    }
                    placeholder={t('Approval reference')}
                    value={offset.reference}
                  />
                </div>
              ))}
              <div>
                <Button
                  onClick={() =>
                    setOffsets((current) => [
                      ...current,
                      { amount: '0.00', reference: '' },
                    ])
                  }
                  type="button"
                  variant="secondary"
                >
                  {t('Add offset')}
                </Button>
              </div>
            </fieldset>
            <fieldset className="grid gap-space-4">
              <legend className="font-semibold">
                {t('Charge Allocation')}
              </legend>
              {comparison.charges.map((charge) => {
                const value = charges[charge.id]!;
                return (
                  <div
                    className="grid gap-space-3 rounded-md border border-rule p-space-3"
                    key={charge.id}
                  >
                    <label className="flex min-h-12 items-center gap-space-2 font-semibold">
                      <input
                        checked={value.selected}
                        onChange={(event) =>
                          updateCharge(charge.id, {
                            selected: event.target.checked,
                          })
                        }
                        type="checkbox"
                      />
                      {charge.name}
                    </label>
                    {value.selected ? (
                      <div className="grid gap-space-3">
                        <div className="grid gap-space-3 medium:grid-cols-2">
                          <label className="grid gap-space-1">
                            {t('Total charge pool')}
                            <input
                              className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
                              inputMode="decimal"
                              onChange={(event) =>
                                updateCharge(charge.id, {
                                  target: event.target.value,
                                })
                              }
                              value={value.target}
                            />
                          </label>
                          <label className="grid gap-space-1">
                            {t('Allocation method')}
                            <select
                              className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
                              onChange={(event) =>
                                updateCharge(charge.id, {
                                  method: event.target.value as ChargeMethod,
                                })
                              }
                              value={value.method}
                            >
                              <option value="equal">{t('Equal')}</option>
                              <option value="area">{t('By area')}</option>
                              <option value="mixed">
                                {t('Fixed plus area')}
                              </option>
                              <option value="custom">
                                {t('Custom per flat')}
                              </option>
                              <option value="percent_of_charge">
                                {t('Percentage of charge')}
                              </option>
                            </select>
                          </label>
                        </div>
                        {value.method === 'mixed' ? (
                          <div className="grid gap-space-3 medium:grid-cols-2">
                            <label className="grid gap-space-1">
                              {t('Fixed amount per flat')}
                              <input
                                className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
                                inputMode="decimal"
                                onChange={(event) =>
                                  updateCharge(charge.id, {
                                    fixed: event.target.value,
                                  })
                                }
                                value={value.fixed}
                              />
                            </label>
                            <label className="grid gap-space-1">
                              {t('Area rate per sq ft')}
                              <input
                                className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
                                inputMode="decimal"
                                onChange={(event) =>
                                  updateCharge(charge.id, {
                                    area: event.target.value,
                                  })
                                }
                                value={value.area}
                              />
                            </label>
                          </div>
                        ) : null}
                        {value.method === 'custom' ? (
                          <div className="grid gap-space-2 medium:grid-cols-3">
                            {comparison.units.map((unit) => (
                              <label className="grid gap-space-1" key={unit.id}>
                                {unit.number}
                                <input
                                  className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
                                  inputMode="decimal"
                                  onChange={(event) =>
                                    updateCharge(charge.id, {
                                      custom: {
                                        ...value.custom,
                                        [unit.id]: event.target.value,
                                      },
                                    })
                                  }
                                  value={value.custom[unit.id] ?? ''}
                                />
                              </label>
                            ))}
                          </div>
                        ) : null}
                        {value.method === 'percent_of_charge' ? (
                          <div className="grid gap-space-3 medium:grid-cols-2">
                            <label className="grid gap-space-1">
                              {t('Base charge')}
                              <select
                                className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
                                onChange={(event) =>
                                  updateCharge(charge.id, {
                                    baseId: event.target.value,
                                  })
                                }
                                value={value.baseId}
                              >
                                <option value="">{t('Choose')}</option>
                                {comparison.charges
                                  .filter((item) => item.id !== charge.id)
                                  .map((item) => (
                                    <option key={item.id} value={item.id}>
                                      {item.name}
                                    </option>
                                  ))}
                              </select>
                            </label>
                            <label className="grid gap-space-1">
                              {t('Percentage')}
                              <input
                                className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
                                inputMode="decimal"
                                onChange={(event) =>
                                  updateCharge(charge.id, {
                                    percent: event.target.value,
                                  })
                                }
                                value={value.percent}
                              />
                            </label>
                          </div>
                        ) : null}
                        <details>
                          <summary className="min-h-12 cursor-pointer content-center font-semibold">
                            {t('Exempt flats and funding')}
                          </summary>
                          <div className="grid gap-space-3 pt-space-3">
                            <div className="grid grid-cols-2 gap-space-2 medium:grid-cols-4">
                              {comparison.units.map((unit) => (
                                <label
                                  className="flex min-h-12 items-center gap-space-2"
                                  key={unit.id}
                                >
                                  <input
                                    checked={value.exemptIds.includes(unit.id)}
                                    onChange={(event) =>
                                      updateCharge(charge.id, {
                                        exemptIds: event.target.checked
                                          ? [...value.exemptIds, unit.id]
                                          : value.exemptIds.filter(
                                              (id) => id !== unit.id,
                                            ),
                                      })
                                    }
                                    type="checkbox"
                                  />
                                  {unit.number}
                                </label>
                              ))}
                            </div>
                            <label className="grid gap-space-1">
                              {t('Documented exemption funding')}
                              <input
                                className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
                                inputMode="decimal"
                                onChange={(event) =>
                                  updateCharge(charge.id, {
                                    gap: event.target.value,
                                  })
                                }
                                value={value.gap}
                              />
                            </label>
                            <label className="grid gap-space-1">
                              {t('Exemption funding reference')}
                              <input
                                className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3"
                                onChange={(event) =>
                                  updateCharge(charge.id, {
                                    gapReference: event.target.value,
                                  })
                                }
                                value={value.gapReference}
                              />
                            </label>
                          </div>
                        </details>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </fieldset>
            <div className="flex flex-wrap gap-space-2">
              <Button disabled={pending} onClick={save} type="button">
                {pending ? t('Saving…') : t('Save Comparison')}
              </Button>
            </div>
            {result && !result.ok ? (
              <Banner tone="danger">
                {t(
                  'The comparison was not saved. Check the exact totals and references, then refresh the budget version before retrying.',
                )}
              </Banner>
            ) : null}
          </div>
        </Card>
      ) : (
        <Banner tone="info">
          {t('Committee can read comparisons but cannot edit them.')}
        </Banner>
      )}
    </div>
  );
}
