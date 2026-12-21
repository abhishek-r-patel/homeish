// Exercise P71B daily checks, zones, issue identity and recheck history.
'use client';

import { LanguageProvider } from '@/components/language-provider';
import type { RequestFormAction } from '@/modules/service-requests/components/action-form';
import {
  ServiceRequestInspectionPointManager,
  ServiceRequestInspectionRechecks,
  ServiceRequestRoundsChecklist,
} from '@/modules/service-requests/components/rounds';
import type {
  ServiceRequestIntakeOptions,
  ServiceRequestRoundsToday,
  ServiceRequestUnresolvedInspection,
} from '@/modules/service-requests/schemas/report-validation';

const pointId = '4f05ab7e-17d6-4d74-8a8b-3b37304c8700';
const issueId = '4f05ab7e-17d6-4d74-8a8b-3b37304c8701';

const today = {
  check_date: '2026-12-18',
  areas: [{ id: '4f05ab7e-17d6-4d74-8a8b-3b37304c8702', label: 'Lobby' }],
  points: [
    {
      id: pointId,
      name: 'Lobby lights',
      location_note: 'By the lift',
      sort_order: 1,
      active: true,
      updated_at: '2026-12-18T03:00:00.000Z',
      area_id: '4f05ab7e-17d6-4d74-8a8b-3b37304c8702',
      area_label: 'Lobby',
      expected_time: '17:00:00',
      self_recheck_allowed: false,
      version: 2,
      missed: true,
      check: null,
      open_issues: [
        {
          id: issueId,
          root_check_id: issueId,
          check_date: '2026-12-17',
          note: 'Two lights still flicker.',
        },
      ],
    },
  ],
} satisfies ServiceRequestRoundsToday;

const options = {
  categories: [
    { id: '4f05ab7e-17d6-4d74-8a8b-3b37304c8703', name: 'Electrical' },
  ],
  open_common_requests: [],
} satisfies ServiceRequestIntakeOptions;

const inspections = [
  {
    issue_id: issueId,
    root_check_id: issueId,
    point_id: pointId,
    point_name: 'Lobby lights',
    area_label: 'Lobby',
    check_date: '2026-12-17',
    note: 'Two lights still flicker.',
    status: 'open',
    self_recheck_allowed: false,
    observations: 2,
    pending_recheck: {
      id: '4f05ab7e-17d6-4d74-8a8b-3b37304c8704',
      due_at: '2026-12-18T11:30:00.000Z',
      duty_occurrence_id: '4f05ab7e-17d6-4d74-8a8b-3b37304c8705',
      duty_attempt: 1,
    },
    rechecks: [
      {
        id: '4f05ab7e-17d6-4d74-8a8b-3b37304c8706',
        sequence: 1,
        result: 'fail',
        reason: 'One replacement lamp failed.',
        fixer_description: null,
        checked_at: '2026-12-17T11:00:00.000Z',
        due_at: '2026-12-17T11:30:00.000Z',
        independence_mode: 'independent',
      },
    ],
  },
] satisfies ServiceRequestUnresolvedInspection[];

const successAction: RequestFormAction = async () => ({
  ok: true,
  message: 'Fixture change saved.',
});

export default function InspectionsFixture() {
  return (
    <LanguageProvider initialLocale="en" mode="device">
      <main className="mx-auto grid max-w-content-default gap-space-5 p-space-4">
        <h1 className="text-title font-semibold">Daily Checks</h1>
        <ServiceRequestRoundsChecklist
          action={successAction}
          options={options}
          today={today}
        />
        <ServiceRequestInspectionRechecks
          action={successAction}
          inspections={inspections}
        />
        <ServiceRequestInspectionPointManager
          action={successAction}
          areas={today.areas}
          points={today.points}
        />
      </main>
    </LanguageProvider>
  );
}
