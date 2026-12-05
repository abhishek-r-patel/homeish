// Exercise the administrative category workflow with synthetic in-memory data.
'use client';

import { Card } from '@/components/ui/record-display';
import type { ServerActionResult } from '@/core/actions/server-action';
import type { RequestFormAction } from '@/modules/service-requests/components/action-form';
import {
  ServiceRequestCategoryManager,
  ServiceRequestEscalationSettingsForm,
} from '@/modules/service-requests/components/category-manager';
import { ServiceRequestReportView } from '@/modules/service-requests/components/report';
import {
  serviceRequestCategoryInputSchema,
  serviceRequestEscalationSettingsInputSchema,
  type ServiceRequestCategory,
  type ServiceRequestEscalationSettings,
} from '@/modules/service-requests/schemas/record-validation';
import type { ServiceRequestReport } from '@/modules/service-requests/schemas/report-validation';
import { useState } from 'react';

const report = {
  from_month: '2026-10',
  totals: {
    logged: 12,
    rejected: 2,
    resolved: 7,
    with_target: 10,
    on_time: 8,
    avg_days: 2.5,
  },
  by_category: [
    { category: 'Plumbing', logged: 8, resolved: 5, avg_days: 2 },
    { category: 'Electrical', logged: 4, resolved: 2, avg_days: 3 },
  ],
  by_priority: [
    { priority: 'high', logged: 4, resolved: 3, avg_days: 1 },
    { priority: 'medium', logged: 8, resolved: 4, avg_days: 3 },
  ],
  by_month: [
    {
      month: '2026-10',
      logged: 12,
      resolved: 7,
      avg_days: 2.5,
      closing_backlog: 3,
    },
  ],
  open_load: [{ assignee: 'Synthetic Supervisor', open: 2 }],
  unassigned_open: 1,
  repeats: [],
  feedback: {
    rated: 4,
    avg_overall: 4.5,
    avg_quality: 4.5,
    avg_speed: 4,
    avg_behaviour: 5,
    follow_up_needed: 1,
  },
  comments: [],
} satisfies ServiceRequestReport;

const societyId = '4a696d6f-774c-41d1-ae47-6254d4a8f4cf';

const initialCategory: ServiceRequestCategory = {
  id: '6a696d6f-774c-41d1-ae47-6254d4a8f4cf',
  society_id: societyId,
  created_at: '2026-11-10T09:00:00.000Z',
  created_by: null,
  updated_at: '2026-11-10T09:00:00.000Z',
  updated_by: null,
  name: 'Plumbing',
  sla_hours: 24,
  sort_order: 0,
  active: true,
  committee_escalation_days: 2,
};

function failure(message: string): ServerActionResult<unknown> {
  return { ok: false, code: 'VALIDATION_FAILED', message };
}

export default function ServiceRequestsAdminFixturePage() {
  const [categories, setCategories] = useState([initialCategory]);
  const [escalationSettings, setEscalationSettings] =
    useState<ServiceRequestEscalationSettings>({
      delivery: 'in_app',
      committee_wait_mode: 'per_priority',
      committee_waits: { critical: 1, high: 2, medium: 3, low: 5 },
      updated_at: null,
    });

  const saveEscalationAction: RequestFormAction = async (formData) => {
    let input: unknown;
    try {
      input = JSON.parse(String(formData.get('input') ?? ''));
    } catch {
      return failure('The fixture settings were invalid.');
    }
    const parsed = serviceRequestEscalationSettingsInputSchema.safeParse(input);
    if (!parsed.success) return failure('Choose how escalations are sent.');
    setEscalationSettings((current) => ({
      delivery: parsed.data.delivery,
      committee_wait_mode:
        parsed.data.committeeWaitMode ?? current.committee_wait_mode,
      committee_waits: parsed.data.committeeWaits ?? current.committee_waits,
      updated_at: '2026-11-10T10:00:00.000Z',
    }));
    return { ok: true, message: 'The escalation settings were saved.' };
  };

  const saveAction: RequestFormAction = async (formData) => {
    let input: unknown;
    try {
      input = JSON.parse(String(formData.get('input') ?? ''));
    } catch {
      return failure('The fixture category was invalid.');
    }

    const parsed = serviceRequestCategoryInputSchema.safeParse(input);
    if (!parsed.success) return failure('Check the category details.');

    setCategories((current) => {
      const { id, ...values } = parsed.data;
      if (id) {
        return current.map((category) =>
          category.id === id
            ? {
                ...category,
                ...values,
                updated_at: '2026-11-10T10:00:00.000Z',
              }
            : category,
        );
      }

      return [
        ...current,
        {
          ...initialCategory,
          id: '7a696d6f-774c-41d1-ae47-6254d4a8f4cf',
          created_at: '2026-11-10T10:00:00.000Z',
          updated_at: '2026-11-10T10:00:00.000Z',
          ...values,
        },
      ];
    });

    return { ok: true, message: 'The request category was saved.' };
  };

  return (
    <main className="mx-auto grid min-h-dvh w-full min-w-0 max-w-content-default gap-space-5 px-space-4 py-space-6 text-ink">
      <h1 className="text-title font-semibold">Service Requests</h1>
      <Card
        className="min-w-0"
        description="Synthetic in-memory data. Reload to reset."
        title="Service request administration fixture"
      >
        <p className="text-body text-ink-muted">
          No category is written to a database.
        </p>
      </Card>
      <ServiceRequestEscalationSettingsForm
        saveAction={saveEscalationAction}
        settings={escalationSettings}
      />
      <ServiceRequestCategoryManager
        categories={categories}
        saveAction={saveAction}
      />
      <ServiceRequestReportView report={report} />
    </main>
  );
}
