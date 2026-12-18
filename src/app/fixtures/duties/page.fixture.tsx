// Exercise P69 setup, queues, review, proof and guard lock with synthetic data.
import { DutyGuardLock } from '@/components/duties/guard-lock';
import { DutyReview } from '@/components/duties/review';
import { DutyWorkspace } from '@/components/duties/workspace';
import { LanguageProvider } from '@/components/language-provider';
import type { DutyDetail, DutyQueueItem } from '@/core/duties/schemas';

const item: DutyQueueItem = {
  id: '4f05ab7e-17d6-4d74-8a8b-3b37304c8700',
  title: 'Check the water pump',
  location: 'Pump room',
  due_at: '2026-12-18T03:30:00.000Z',
  nominal_date: '2026-12-18',
  shift_key: 'default',
  state: 'submitted',
  attempt: 1,
  revision: 3,
  overdue: false,
  worker_name: 'Ravi',
  can_work: false,
  can_review: true,
  source_kind: null,
};

const detail: DutyDetail = {
  id: item.id,
  series_id: '4f05ab7e-17d6-4d74-8a8b-3b37304c8701',
  society_id: '4f05ab7e-17d6-4d74-8a8b-3b37304c8702',
  occurrence_key: '2026-12-18:default',
  nominal_date: '2026-12-18',
  shift_key: 'default',
  due_at: item.due_at,
  state: 'submitted',
  hold_reason: null,
  review_on: null,
  attempt: 1,
  revision: 3,
  submitted_at: '2026-12-18T03:00:00.000Z',
  terminal_at: null,
  can_work: false,
  can_review: true,
  series: {
    id: '4f05ab7e-17d6-4d74-8a8b-3b37304c8701',
    title: item.title,
    location: item.location,
    instructions: 'Record the motor status and current pressure reading.',
    proof_rule: 'required',
    review_mode: 'review',
    source_kind: null,
  },
  events: [
    {
      id: 1,
      kind: 'submitted',
      from_state: 'in_progress',
      to_state: 'submitted',
      attempt: 1,
      reason: null,
      note: 'Motor is on and pressure is normal.',
      created_at: '2026-12-18T03:00:00.000Z',
    },
  ],
  files: [
    {
      id: '4f05ab7e-17d6-4d74-8a8b-3b37304c8703',
      content_type: 'image/jpeg',
      size_bytes: 2100,
      verified: true,
      deleted: false,
      expired: false,
    },
  ],
};

export default async function DutiesFixture({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const role = params.role === 'guard' ? 'guard' : 'admin';
  const locale = params.locale === 'hi' ? 'hi' : 'en';
  const enabled = params.state !== 'off';
  const inspectionWaiting = params.inspection === 'waiting';
  const selectedItem = inspectionWaiting
    ? { ...item, source_kind: 'inspection' as const }
    : item;
  const selectedDetail = inspectionWaiting
    ? {
        ...detail,
        can_review: false,
        series: {
          ...detail.series,
          source_kind: 'inspection' as const,
        },
        inspection_recheck: {
          status: 'pending' as const,
          due_at: '2026-12-18T11:30:00.000Z',
          late: false,
          issue_id: '4f05ab7e-17d6-4d74-8a8b-3b37304c8706',
          linked_staff: true,
        },
      }
    : detail;
  return (
    <LanguageProvider initialLocale={locale} mode="device">
      <main className="mx-auto max-w-content-wide p-space-5">
        <DutyWorkspace
          basePath="/fixtures/duties"
          canManage={role === 'admin'}
          canReview={role === 'admin'}
          locale={locale}
          people={[
            {
              id: '4f05ab7e-17d6-4d74-8a8b-3b37304c8704',
              kind: 'membership',
              name: 'Ravi',
              roles: ['hk_supervisor'],
            },
          ]}
          queue="review"
          settings={{
            enabled,
            workweek: [1, 2, 3, 4, 5, 6],
            due_time: '17:00',
            shared_proof_view: false,
            version: 1,
          }}
          items={enabled ? [selectedItem] : []}
          sourceAvailability={{
            inspection: true,
            contract: true,
            inventory: false,
          }}
        >
          {role === 'guard' ? (
            <DutyGuardLock
              guard={{
                id: '4f05ab7e-17d6-4d74-8a8b-3b37304c8705',
                name: 'Ravi',
              }}
            />
          ) : (
            <DutyReview canManage detail={selectedDetail} />
          )}
        </DutyWorkspace>
      </main>
    </LanguageProvider>
  );
}
