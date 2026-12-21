// Exercise billing setup with in-memory synthetic data, never a bank or database.
'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { BillingSetup } from '@/modules/billing/components/setup';
import { BillDetail } from '@/modules/billing/components/bill-detail';
import { MaintenanceScheduleReview } from '@/modules/billing/components/schedule-review';
import { Banner } from '@/components/ui/feedback';
import {
  billingSettingsUpdateInputSchema,
  chargeFormSchema,
  DEFAULT_BILLING_SETTINGS,
  paymentDetailsInputSchema,
  type BillingSettings,
  type ChargeType,
  type PaymentDetails,
} from '@/modules/billing/schemas/validation';
import type { MaintenanceScheduleReview as ScheduleReview } from '@/modules/billing/schemas/generation-validation';
import type { MaintenanceScenario } from '@/modules/expense/schemas/scenario-validation';

const societyId = '4a696d6f-774c-41d1-ae47-6254d4a8f4cf';
const initialDetails: PaymentDetails = {
  society_id: societyId,
  upi_id: 'homeish-fixture@example',
  payee_name: 'Synthetic Society',
  qr_path: null,
  updated_at: '2026-11-10T12:00:00.000Z',
  updated_by: societyId,
  updated_by_name: 'Synthetic Administrator',
};

function Fixture() {
  const params = useSearchParams();
  const [charges, setCharges] = useState<ChargeType[]>([]);
  const [details, setDetails] = useState<PaymentDetails>(initialDetails);
  const [settings, setSettings] = useState<BillingSettings>(
    DEFAULT_BILLING_SETTINGS,
  );
  const [settingsUpdatedAt, setSettingsUpdatedAt] = useState(
    '2026-11-10T12:00:00.000Z',
  );
  const readOnly = params.get('role') === 'committee';

  if (params.get('view') === 'bill') {
    return (
      <main className="mx-auto min-h-dvh px-space-4 py-space-6">
        <BillDetail
          backHref="/fixtures/billing"
          backLabel="Bills"
          bill={{
            id: societyId,
            society_id: societyId,
            related_bill_id: null,
            cancelled_by: null,
            cancel_reason: null,
            created_at: '2026-11-10T12:00:00.000Z',
            created_by: societyId,
            unit_id: societyId,
            unit_number: 'A-101',
            unit_label: 'Unit',
            kind: 'regular',
            title: 'Society charges - Nov 2026',
            period_start: '2026-11-01',
            due_date: '2026-11-10',
            total_paise: 250000,
            paid_paise: 0,
            waived_paise: 0,
            status: 'due',
            cancelled_at: null,
            outstanding_paise: 250000,
            society_name: 'Synthetic Society',
            society_address: 'Synthetic City',
            lines: [
              {
                id: societyId,
                charge_type_id: null,
                description: 'Monthly maintenance',
                amount_paise: 250000,
              },
            ],
            maintenance_breakdown: [
              {
                bill_line_id: '00000000-0000-4000-8000-000000000150',
                charge_type_id: '00000000-0000-4000-8000-000000000142',
                charge_name: 'Monthly maintenance',
                month_start: '2026-11-01',
                basis: 'equal',
                amount_paise: '250000',
                area_sqft: '100.00',
                exact_numerator: '250000',
                exact_denominator: '1',
                balancing_adjustment_paise: 0,
                exempt: false,
                exemption_funding_paise: '0',
                provisional: false,
                occupancy: 'owner',
                approval_reference: 'AGM 11/26',
                approval_on: '2026-10-31',
              },
            ],
          }}
          shareAction={async () => ({
            ok: true,
            data: {
              bill_id: societyId,
              text: 'Synthetic bill share.',
              url: 'https://homeish.test/login',
            },
            message: 'Share started.',
          })}
          today="2026-11-09"
        />
      </main>
    );
  }
  if (params.get('view') === 'schedule') {
    const scenarios = {
      financial_year: 2026,
      budget_id: societyId,
      budget_version: 1,
      rounding: 'rupee',
      scenarios: [
        {
          id: '00000000-0000-4000-8000-000000000140',
          name: 'Adopted maintenance',
          revision: 1,
          version_id: '00000000-0000-4000-8000-000000000141',
          target_paise: '27000000',
          allocated_paise: '27000000',
          exemption_funding_paise: '0',
          rounding_difference_paise: '0',
          annual_difference_paise: '0',
          approved_on: '2026-12-18',
          approval_reference: 'AGM 12/18',
          months: ['2027-01-01'],
          charges: [
            {
              charge_type_id: '00000000-0000-4000-8000-000000000142',
              charge_name: 'Maintenance',
              method: 'equal',
              target_paise: '27000000',
              allocated_paise: '27000000',
              gap_funding_paise: '0',
            },
          ],
          rows: [],
          budget_stale: false,
        },
      ],
      charges: [],
      units: [],
    } satisfies MaintenanceScenario;
    const schedules = [
      {
        id: '00000000-0000-4000-8000-000000000143',
        scenario_version_id: scenarios.scenarios[0]!.version_id,
        scenario_name: scenarios.scenarios[0]!.name,
        revision: 1,
        charge_type_id: scenarios.scenarios[0]!.charges[0]!.charge_type_id,
        charge_name: 'Maintenance',
        covered_months: ['2027-01-01'],
        status: 'prepared',
        approved_on: '2026-12-18',
        approval_reference: 'AGM 12/18',
        channel: null,
        announced_on: null,
        communication_reference: null,
        affected_unit_count: null,
        budget_stale: false,
      },
    ] satisfies ScheduleReview;
    return (
      <main className="mx-auto min-h-dvh max-w-content-default px-space-4 py-space-6">
        <h1 className="mb-space-5 text-title font-semibold">
          Billing Rate Review
        </h1>
        <MaintenanceScheduleReview
          canManage
          communicationAction={async () => ({
            ok: true,
            message: 'Full household communication coverage recorded.',
          })}
          prepareAction={async () => ({ ok: true })}
          returnAction={async () => ({ ok: true })}
          scenarios={scenarios}
          schedules={schedules}
          today="2026-12-19"
        />
      </main>
    );
  }

  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-content-default gap-space-5 px-space-4 py-space-6 text-ink">
      <Banner title="Synthetic billing fixture" tone="info">
        Development-only in-memory data. These accounts cannot be used to pay.
        No money moves and no database records are written. Reload to reset.
      </Banner>
      <BillingSetup
        canManage={!readOnly}
        chargeAction={async (formData) => {
          const parsed = chargeFormSchema.parse({
            id: formData.get('id') || null,
            name: formData.get('name'),
            method: formData.get('method'),
            amountRupees: formData.get('amountRupees'),
            eligibility: formData.get('eligibility'),
            percentRate: formData.get('percentRate') ?? '',
            baseChargeTypeId: formData.get('baseChargeTypeId') || null,
            active: formData.get('active') === 'true',
            expectedUpdatedAt: formData.get('expectedUpdatedAt') || null,
          });
          const charge: ChargeType = {
            id: parsed.id ?? crypto.randomUUID(),
            society_id: societyId,
            name: parsed.name,
            method: parsed.method,
            amount_paise: parsed.amountPaise,
            eligibility: parsed.eligibility,
            percent_basis_points: parsed.percentBasisPoints,
            base_charge_type_id: parsed.baseChargeTypeId,
            active: parsed.active,
            updated_at: new Date().toISOString(),
          };
          setCharges((current) => [
            ...current.filter(({ id }) => id !== charge.id),
            charge,
          ]);
          return { ok: true, data: charge, message: 'Synthetic charge saved.' };
        }}
        charges={charges}
        paymentAction={async (formData) => {
          if (params.get('fail') === 'payment') {
            return {
              ok: false,
              code: 'INTERNAL_ERROR',
              message: 'The synthetic payment settings could not be saved.',
              referenceId: 'fixture-reference',
            };
          }
          const input = paymentDetailsInputSchema.parse({
            upiId: formData.get('upiId'),
            payeeName: formData.get('payeeName'),
            qrPath: formData.get('qrPath') || null,
            expectedUpdatedAt: formData.get('expectedUpdatedAt') || null,
          });
          const updated: PaymentDetails = {
            ...initialDetails,
            upi_id: input.upiId,
            payee_name: input.payeeName,
            qr_path: input.qrPath,
            updated_at: new Date().toISOString(),
          };
          setDetails(updated);
          return {
            ok: true,
            data: updated,
            message:
              'Synthetic payment details saved and the society team notified.',
          };
        }}
        paymentDetails={details}
        pendingQrPaths={[]}
        qrUrl={null}
        interest={{
          acknowledged_at: null,
          can_manage: true,
          current: null,
          history: [],
        }}
        settings={settings}
        settingsUpdatedAt={settingsUpdatedAt}
        settingsAction={async (formData) => {
          const parsed = billingSettingsUpdateInputSchema.parse({
            dueDay: formData.get('dueDay'),
            rounding: formData.get('rounding'),
            billEmailOnPublish: formData.get('billEmailOnPublish') === 'true',
            correctionCommitteeAlert:
              formData.get('correctionCommitteeAlert') === 'true',
            waiverCommitteeApproval:
              formData.get('waiverCommitteeApproval') === 'true',
            expectedUpdatedAt: formData.get('expectedUpdatedAt'),
          });
          const nextSettings = {
            ...settings,
            due_day_of_month: parsed.dueDay,
            rounding: parsed.rounding,
            bill_email_on_publish: parsed.billEmailOnPublish,
            correction_committee_alert: parsed.correctionCommitteeAlert,
            waiver_committee_approval: parsed.waiverCommitteeApproval,
          };
          const updatedAt = new Date().toISOString();
          setSettings(nextSettings);
          setSettingsUpdatedAt(updatedAt);
          return {
            ok: true,
            data: { settings: nextSettings, updated_at: updatedAt },
            message: 'Synthetic society billing preferences saved.',
          };
        }}
        societyId={societyId}
        suspended={false}
        timezone="Asia/Kolkata"
      />
    </main>
  );
}

export default function BillingFixturePage() {
  return (
    <Suspense fallback={<p>Loading billing fixture...</p>}>
      <Fixture />
    </Suspense>
  );
}
