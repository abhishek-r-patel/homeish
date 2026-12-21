// Record and review monthly vendor staff-day checks.
'use client';
import { EmptyState } from '@/components/ui/feedback';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { AmountInput, TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import { vendorStaffDayCheckInputSchema } from '@/modules/vendor/schemas/register-inputs';
import { vendorAttendanceBasisInputSchema } from '@/modules/vendor/schemas/register-inputs';
import type {
  VendorContract,
  VendorAttendanceComparison,
  VendorStaffDayCheck,
  VendorStaffDayChecks,
} from '@/modules/vendor/schemas/register-read-models';
import { paiseToRupeesInput } from '@/modules/vendor/server/presentation';
import { useId, useState } from 'react';
import { useVendorPresentation } from './presentation';
import {
  MoreForm,
  RegisterError,
  Row,
  Section,
  VENDOR_REGISTER_ANCHORS,
  optionalInteger,
  optionalRupees,
  rupeesOrZero,
  text,
  useMonth,
  type RegisterLoad,
} from './register-shared';
import type { VendorActions } from './shared';

function StaffCheckForm({
  check,
  contracts,
  actions,
}: {
  check?: VendorStaffDayCheck;
  contracts: VendorContract[];
  actions: VendorActions;
}) {
  const { t } = useVendorPresentation();
  const id = useId();
  const [contractId, setContractId] = useState(
    check?.contract_id ?? contracts[0]?.id ?? '',
  );
  const contract = contracts.find((item) => item.id === contractId);
  return (
    <ModuleActionForm
      action={actions.saveStaffDayCheck}
      idempotent={!check}
      submitLabel={t(check ? 'Save Check' : 'Add Check')}
      input={(form, clientRequestId) =>
        vendorStaffDayCheckInputSchema.parse({
          checkId: check?.id ?? null,
          contractId: check?.contract_id ?? contractId,
          month: check?.month ?? `${text(form, 'month')}-01`,
          sanctionedDays: optionalInteger(form, 'sanctionedDays'),
          actualDays: Number(text(form, 'actualDays')),
          contractedAmountPaise: rupeesOrZero(
            form,
            'contractedAmount',
            'contractedAmountPaise',
          ),
          ratePaise: optionalRupees(form, 'rate', 'ratePaise'),
          manualDeductionPaise: optionalRupees(
            form,
            'manualDeduction',
            'manualDeductionPaise',
          ),
          manualDeductionReason: text(form, 'manualDeductionReason'),
          billRaisedPaise:
            text(form, 'billRaised').trim() === ''
              ? null
              : rupeesOrZero(form, 'billRaised', 'billRaisedPaise'),
          editReason: text(form, 'editReason'),
          expectedVersion: check?.version ?? null,
          clientRequestId,
        })
      }
    >
      {check ? null : (
        <>
          <SelectInput
            id={`${id}-contract`}
            name="contractId"
            label={t('Contract')}
            required
            value={contractId}
            onChange={(event) => setContractId(event.currentTarget.value)}
            options={contracts.map((item) => ({
              value: item.id,
              label: `${item.vendor_name} · ${item.scope}`,
            }))}
          />
          <TextInput
            id={`${id}-month`}
            name="month"
            type="month"
            label={t('Month')}
            required
          />
        </>
      )}
      <div key={contractId} className="grid gap-space-3">
        <TextInput
          id={`${id}-sanctioned`}
          name="sanctionedDays"
          type="number"
          min={1}
          max={31}
          label={t('Sanctioned Days')}
          helpText={t('Pre-filled from the contract; change it if needed.')}
          required
          defaultValue={
            (
              check?.sanctioned_days ?? contract?.default_sanctioned_days
            )?.toString() ?? ''
          }
        />
        <TextInput
          id={`${id}-actual`}
          name="actualDays"
          type="number"
          min={0}
          max={31}
          label={t('Actual Days Worked')}
          required
          defaultValue={check?.actual_days.toString() ?? ''}
        />
        <AmountInput
          id={`${id}-contracted`}
          name="contractedAmount"
          label={t('Contracted Amount for the Month')}
          required
          defaultValue={
            check ? paiseToRupeesInput(check.contracted_amount_paise) : ''
          }
        />
        <AmountInput
          id={`${id}-rate`}
          name="rate"
          label={t('Deduction per Missing Day (Optional)')}
          helpText={t('Use either a per-day rate or a manual deduction.')}
          defaultValue={
            check
              ? check.rate_paise
                ? paiseToRupeesInput(check.rate_paise)
                : ''
              : contract?.deduction_per_day_paise
                ? paiseToRupeesInput(contract.deduction_per_day_paise)
                : ''
          }
        />
        <AmountInput
          id={`${id}-manual`}
          name="manualDeduction"
          label={t('Manual Deduction (Optional)')}
          defaultValue={
            check?.manual_deduction_paise
              ? paiseToRupeesInput(check.manual_deduction_paise)
              : ''
          }
        />
        <TextInput
          id={`${id}-manual-reason`}
          name="manualDeductionReason"
          label={t('Reason for Manual Deduction')}
          maxLength={500}
          defaultValue={check?.manual_deduction_reason ?? ''}
        />
        <AmountInput
          id={`${id}-bill`}
          name="billRaised"
          label={t('Bill Raised by the Agency (Optional)')}
          defaultValue={
            check?.bill_raised_paise != null
              ? paiseToRupeesInput(check.bill_raised_paise)
              : ''
          }
        />
      </div>
      {check ? (
        <TextAreaInput
          id={`${id}-edit-reason`}
          name="editReason"
          label={t('Reason for Editing')}
          helpText={t('This reason is recorded in the audit log.')}
          required
          maxLength={500}
        />
      ) : null}
    </ModuleActionForm>
  );
}

export function AgencyChecksView({
  load,
  contracts,
  actions,
  attendanceComparisons,
}: {
  load: RegisterLoad<VendorStaffDayChecks>;
  contracts: VendorContract[];
  actions: VendorActions;
  attendanceComparisons: RegisterLoad<VendorAttendanceComparison[]>;
}) {
  const { t, money } = useVendorPresentation();
  const month = useMonth();
  const title = t('Agency checks');
  const pickable = contracts.filter(
    (contract) => contract.status !== 'terminated',
  );
  return (
    <Section id={VENDOR_REGISTER_ANCHORS.checks}>
      {!load.ok ? (
        <RegisterError title={title} load={load} />
      ) : (
        <Card
          title={title}
          description={t(
            'Monthly staff-day checks. Record only; creates no bill or payment.',
          )}
        >
          <div className="grid gap-space-4">
            {load.data.checks.length === 0 ? (
              <EmptyState
                title={t('No Agency Checks Yet')}
                description={t(
                  load.data.can_manage
                    ? 'Record a month below to compare days worked with the bill.'
                    : 'An admin records monthly agency checks.',
                )}
              />
            ) : (
              <ul className="grid gap-space-3">
                {load.data.checks.map((check) => (
                  <Row key={check.id}>
                    <p className="text-body-strong">
                      {check.vendor_name} · {month(check.month)}
                    </p>
                    <p className="text-caption text-ink-muted">
                      {check.contract_scope}
                    </p>
                    <p className="text-body">
                      {t(
                        '{actual} of {sanctioned} days worked · {short} days short',
                        {
                          actual: check.actual_days,
                          sanctioned: check.sanctioned_days,
                          short: check.shortfall_days,
                        },
                      )}
                    </p>
                    <p className="text-body">
                      {t(
                        'Contracted {contracted} · Deduction {deduction} · Payable {payable}',
                        {
                          contracted: money(check.contracted_amount_paise),
                          deduction: money(check.deduction_paise),
                          payable: money(check.payable_paise),
                        },
                      )}
                    </p>
                    {check.manual_deduction_reason ? (
                      <p className="text-caption text-ink-muted">
                        {t('Manual deduction: {reason}', {
                          reason: check.manual_deduction_reason,
                        })}
                      </p>
                    ) : null}
                    <p
                      className={`text-caption ${check.flagged ? 'font-semibold text-warning' : 'text-ink-muted'}`}
                    >
                      {check.bill_raised_paise === null
                        ? t('Agency bill not recorded')
                        : check.flagged
                          ? t(
                              'Agency bill {bill} differs from payable by {variance}',
                              {
                                bill: money(check.bill_raised_paise),
                                variance: money(
                                  Math.abs(check.variance_paise ?? 0),
                                ),
                              },
                            )
                          : t('Agency bill {bill} matches payable', {
                              bill: money(check.bill_raised_paise),
                            })}
                    </p>
                    {load.data.can_manage ? (
                      <MoreForm label={t('Edit Check')}>
                        <StaffCheckForm
                          check={check}
                          contracts={contracts}
                          actions={actions}
                        />
                      </MoreForm>
                    ) : null}
                  </Row>
                ))}
              </ul>
            )}
            {attendanceComparisons.ok ? (
              <div className="grid gap-space-3">
                <h3 className="text-body-strong">
                  {t('Signed Staff Comparison')}
                </h3>
                {attendanceComparisons.data.map((comparison) => (
                  <div
                    className="grid gap-space-1 rounded-md border border-rule p-space-3"
                    key={`${comparison.contract_id}-${comparison.month}`}
                  >
                    <p className="text-body-strong">
                      {comparison.contract_scope} · {month(comparison.month)}
                    </p>
                    <p className="text-caption text-ink-muted">
                      {t(
                        '{workerDays} worker-days · {shifts} attended shifts · {hours} known hours',
                        {
                          workerDays: comparison.worker_days,
                          shifts: comparison.attended_shifts,
                          hours: comparison.known_actual_hours,
                        },
                      )}
                    </p>
                    <p className="text-caption text-ink-muted">
                      {t('Selected measure: {basis} = {actual}', {
                        basis:
                          comparison.comparison_basis === 'worker_day'
                            ? t('Worker-days')
                            : t('Attended shifts'),
                        actual: comparison.selected_actual,
                      })}
                      {' · '}
                      {t('Agency check: {count}', {
                        count:
                          comparison.agency_actual_days === null
                            ? t('Unavailable')
                            : comparison.agency_actual_days,
                      })}
                    </p>
                    <ModuleActionForm
                      action={actions.saveAttendanceBasis}
                      input={(form) =>
                        vendorAttendanceBasisInputSchema.parse({
                          contractId: comparison.contract_id,
                          basis: form.get('basis'),
                        })
                      }
                      submitLabel={t('Save Comparison Measure')}
                    >
                      <SelectInput
                        id={`comparison-basis-${comparison.contract_id}`}
                        label={t('Measure')}
                        name="basis"
                        options={[
                          { value: 'worker_day', label: t('Worker-days') },
                          {
                            value: 'attended_shift',
                            label: t('Attended shifts'),
                          },
                        ]}
                        defaultValue={comparison.comparison_basis}
                      />
                    </ModuleActionForm>
                    {comparison.unknown_hour_shifts > 0 ? (
                      <p className="text-caption text-warning">
                        {t('{count} present shifts have unknown hours.', {
                          count: comparison.unknown_hour_shifts,
                        })}
                      </p>
                    ) : null}
                    <p className="text-micro font-semibold uppercase text-ink-muted">
                      {t(
                        'Comparison only · no bill, deduction or payment changed',
                      )}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-caption text-ink-muted">
                {t(
                  'Signed Staff comparison is unavailable until Staff is enabled and this month is signed.',
                )}
              </p>
            )}
            {load.data.can_manage ? (
              pickable.length > 0 ? (
                <MoreForm label={t('Add an Agency Check')}>
                  <StaffCheckForm contracts={pickable} actions={actions} />
                </MoreForm>
              ) : (
                <p className="text-caption text-ink-muted">
                  {t('Add a contract first to record agency checks.')}
                </p>
              )
            ) : null}
          </div>
        </Card>
      )}
    </Section>
  );
}
