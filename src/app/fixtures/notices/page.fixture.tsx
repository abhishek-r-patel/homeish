// Exercise notice composing, drafts, scheduling, planning details and the board with synthetic in-memory data.
'use client';

import { Banner } from '@/components/ui/feedback';
import { Card } from '@/components/ui/record-display';
import type { ServerActionResult } from '@/core/actions/server-action';
import { publicEnvironment } from '@/core/config/public-env';
import type { NoticeFormAction } from '@/modules/notices/components/action-form';
import { NoticeForm } from '@/modules/notices/components/notice-form';
import { NoticeListItem } from '@/modules/notices/components/notice-list-item';
import { NoticeAcknowledgement } from '@/modules/notices/components/acknowledgement';
import { NoticeSuggestions } from '@/modules/notices/components/suggestions';
import {
  NoticePlanForm,
  NoticePlanProposals,
} from '@/modules/notices/components/plan-form';
import {
  noticeCreateInputSchema,
  noticeDraftInputSchema,
  noticePlanInputSchema,
  noticePlanProposalInputSchema,
  noticePlanReviewInputSchema,
  type Notice,
  type NoticePlanProposal,
} from '@/modules/notices/schemas/validation';
import { useState } from 'react';
import {
  noticeSuggestionSubmitSchema,
  type NoticeSuggestion,
} from '@/modules/notices/schemas/followup';

const societyId = '4a696d6f-774c-41d1-ae47-6254d4a8f4cf';
const authorId = '8a696d6f-774c-41d1-ae47-6254d4a8f4cf';
const blocks = [
  { id: '9a696d6f-774c-41d1-ae47-6254d4a8f4cf', name: 'A' },
  { id: '9b696d6f-774c-41d1-ae47-6254d4a8f4cf', name: 'B' },
];

const existingNotice: Notice = {
  id: '6a696d6f-774c-41d1-ae47-6254d4a8f4cf',
  society_id: societyId,
  created_at: '2026-11-10T09:00:00.000Z',
  created_by: authorId,
  updated_at: '2026-11-10T09:00:00.000Z',
  title: 'Water tank cleaning',
  body: 'Water supply will be off on Sunday from 10 am to 2 pm.',
  title_hi: null,
  body_hi: null,
  acknowledgement_requested: false,
  active_version_id: '5a696d6f-774c-41d1-ae47-6254d4a8f4cf',
  acknowledgement_status: 'not_requested',
  acknowledged_at: null,
  acknowledgement_summary: null,
  outstanding_names: [],
  audience: 'all',
  pinned: false,
  expires_at: null,
  status: 'published',
  scheduled_for: null,
  published_at: '2026-11-10T09:00:00.000Z',
  planning_status: 'posted',
  plan: null,
  edited_at: null,
  withdrawn_at: null,
  attachment_path: null,
  attachment_content_type: null,
  attachment_size_bytes: null,
  author_name: 'Society office',
  blocks: [],
  is_expired: false,
  has_read: true,
  read_count: 12,
  can_manage: true,
};

function failure(message: string): ServerActionResult<unknown> {
  return { ok: false, code: 'VALIDATION_FAILED', message };
}

export default function NoticesFixturePage() {
  const [notices, setNotices] = useState<Notice[]>([existingNotice]);
  const [role, setRole] = useState<'admin' | 'committee'>('admin');
  const [proposals, setProposals] = useState<NoticePlanProposal[]>([]);
  const [acknowledged, setAcknowledged] = useState(false);
  const [suggestions, setSuggestions] = useState<NoticeSuggestion[]>([]);
  const officialPlan =
    notices.find((notice) => notice.id === existingNotice.id)?.plan ?? null;

  function saveDraft(input: unknown): ServerActionResult<unknown> {
    const parsed = noticeDraftInputSchema.safeParse(input);
    if (!parsed.success) {
      return failure(
        parsed.error.issues[0]?.message ?? 'Check the notice details.',
      );
    }
    const { data } = parsed;
    const scheduled = data.scheduledFor !== null;
    const notice: Notice = {
      ...existingNotice,
      id: crypto.randomUUID(),
      created_at: '2026-11-11T09:00:00.000Z',
      updated_at: '2026-11-11T09:00:00.000Z',
      title: data.title,
      body: data.body,
      audience: data.audience,
      blocks: blocks.filter(({ id }) => data.blockIds.includes(id)),
      pinned: data.pinned,
      expires_at: data.expiresAt,
      status: scheduled ? 'scheduled' : 'draft',
      planning_status: scheduled ? 'scheduled' : 'draft',
      scheduled_for: data.scheduledFor,
      published_at: null,
      has_read: false,
      read_count: null,
      title_hi: data.titleHi,
      body_hi: data.bodyHi,
      acknowledgement_requested: data.acknowledgementRequested,
      active_version_id: data.acknowledgementRequested
        ? crypto.randomUUID()
        : null,
    };
    setNotices((current) => [...current, notice]);
    return {
      ok: true,
      message: scheduled ? 'The notice was scheduled.' : 'The draft was saved.',
      data: notice,
    };
  }

  const planAction: NoticeFormAction = async (formData) => {
    if (role !== 'admin')
      return failure('Only admins can change official planning details.');
    const parsed = noticePlanInputSchema.safeParse(
      JSON.parse(String(formData.get('input') ?? 'null')),
    );
    if (!parsed.success) {
      return failure(
        parsed.error.issues[0]?.message ?? 'Check the planning details.',
      );
    }
    const { data } = parsed;
    setNotices((current) =>
      current.map((notice) =>
        notice.id === data.noticeId
          ? {
              ...notice,
              plan: {
                prepared_by: data.preparedBy,
                display_location: data.displayLocation,
                priority: data.priority,
                next_action: data.nextAction,
                next_action_on: data.nextActionOn,
              },
            }
          : notice,
      ),
    );
    return { ok: true, message: 'The planning details were saved.' };
  };

  const proposalAction: NoticeFormAction = async (formData) => {
    const parsed = noticePlanProposalInputSchema.safeParse(
      JSON.parse(String(formData.get('input'))),
    );
    if (!parsed.success) return failure(parsed.error.issues[0]!.message);
    const { data } = parsed;
    const proposal: NoticePlanProposal = {
      id: crypto.randomUUID(),
      notice_id: data.noticeId,
      status: 'pending',
      proposed_by_name: 'Committee Member',
      created_at: new Date().toISOString(),
      reviewed_at: null,
      prepared_by: data.preparedBy,
      display_location: data.displayLocation,
      priority: data.priority,
      next_action: data.nextAction,
      next_action_on: data.nextActionOn,
    };
    setProposals((rows) => [...rows, proposal]);
    return {
      ok: true,
      message: 'Planning proposal submitted. An admin must review it.',
      data: proposal,
    };
  };
  const reviewAction: NoticeFormAction = async (formData) => {
    if (role !== 'admin') return failure('Only admins can review proposals.');
    const input = noticePlanReviewInputSchema.parse(
      JSON.parse(String(formData.get('input'))),
    );
    const proposal = proposals.find((row) => row.id === input.proposalId);
    if (!proposal) return failure('Proposal not found.');
    setProposals((rows) =>
      rows.map((row) =>
        row.id === input.proposalId
          ? {
              ...row,
              status: input.accept ? 'accepted' : 'rejected',
              reviewed_at: new Date().toISOString(),
            }
          : row,
      ),
    );
    if (input.accept)
      setNotices((rows) =>
        rows.map((notice) =>
          notice.id === input.noticeId ? { ...notice, plan: proposal } : notice,
        ),
      );
    return {
      ok: true,
      message: input.accept
        ? 'Proposal accepted. The official planning details were updated.'
        : 'Proposal rejected. The official planning details are unchanged.',
    };
  };

  const createAction: NoticeFormAction = async (formData) => {
    let input: unknown;
    try {
      input = JSON.parse(String(formData.get('input') ?? ''));
    } catch {
      return failure('The fixture notice was invalid.');
    }
    if (typeof input === 'object' && input !== null && 'scheduledFor' in input)
      return saveDraft(input);
    const parsed = noticeCreateInputSchema.safeParse(input);
    if (!parsed.success) {
      return failure(
        parsed.error.issues[0]?.message ?? 'Check the notice details.',
      );
    }
    const { data } = parsed;
    const notice: Notice = {
      ...existingNotice,
      id: '7a696d6f-774c-41d1-ae47-6254d4a8f4cf',
      created_at: '2026-11-11T09:00:00.000Z',
      updated_at: '2026-11-11T09:00:00.000Z',
      published_at: '2026-11-11T09:00:00.000Z',
      title: data.title,
      body: data.body,
      audience: data.audience,
      blocks: blocks.filter(({ id }) => data.blockIds.includes(id)),
      pinned: data.pinned,
      expires_at: data.expiresAt,
      attachment_path: data.attachmentPath,
      attachment_content_type: data.attachmentPath ? 'application/pdf' : null,
      attachment_size_bytes: data.attachmentPath ? 1024 : null,
      has_read: false,
      read_count: 0,
      title_hi: data.titleHi,
      body_hi: data.bodyHi,
      acknowledgement_requested: data.acknowledgementRequested,
      active_version_id: data.acknowledgementRequested
        ? crypto.randomUUID()
        : null,
    };
    setNotices((current) =>
      [notice, ...current].sort(
        (left, right) => Number(right.pinned) - Number(left.pinned),
      ),
    );
    return { ok: true, message: 'The notice was published.', data: notice };
  };

  return (
    <main
      className="mx-auto grid min-h-dvh w-full min-w-0 max-w-content-default grid-cols-1 gap-space-5 px-space-4 py-space-6 text-ink"
      data-storage-origin={
        new URL(publicEnvironment.NEXT_PUBLIC_SUPABASE_URL).origin
      }
    >
      <Banner title="Synthetic notice board fixture" tone="info">
        Development-only in-memory data. No notice is written to a database.
        Reload to reset.
      </Banner>
      <label>
        Fixture role
        <select
          value={role}
          onChange={(event) =>
            setRole(event.target.value === 'admin' ? 'admin' : 'committee')
          }
        >
          <option value="admin">admin</option>
          <option value="committee">committee</option>
        </select>
      </label>
      <h1 className="text-title font-semibold">Notice Board</h1>
      <Card className="min-w-0" title="New Notice">
        <NoticeForm
          action={createAction}
          blocks={blocks}
          onSaved={() => {}}
          reachAction={async (formData) => {
            const input = JSON.parse(String(formData.get('input'))) as {
              audience: 'all' | 'blocks' | 'owners';
              blockIds: string[];
            };
            return {
              ok: true,
              data:
                input.audience === 'owners'
                  ? { people: 2, flats: 2 }
                  : input.audience === 'blocks'
                    ? {
                        people: input.blockIds.length === 2 ? 4 : 2,
                        flats: input.blockIds.length,
                      }
                    : { people: 6, flats: 4 },
            };
          }}
        />
      </Card>
      {role === 'admin' ? (
        <Card className="min-w-0" title="Planning Details">
          <NoticePlanForm
            key={proposals
              .filter(({ status }) => status === 'accepted')
              .map(({ id }) => id)
              .join(',')}
            action={planAction}
            noticeId={existingNotice.id}
            plan={officialPlan}
          />
        </Card>
      ) : (
        <Card className="min-w-0" title="Propose Planning Details">
          <NoticePlanForm
            key="committee"
            action={proposalAction}
            noticeId={existingNotice.id}
            plan={officialPlan}
            proposal
          />
        </Card>
      )}
      <section aria-label="Official Planning Details">
        {officialPlan?.display_location ?? 'Not Set'}
      </section>
      <NoticePlanProposals
        key={role}
        proposals={proposals}
        canReview={role === 'admin'}
        action={reviewAction}
      />
      <section
        aria-label="Current notices"
        className="grid min-w-0 gap-space-3"
      >
        <h2 className="text-heading font-semibold">Current notices</h2>
        <ul className="grid gap-space-3">
          {notices.map((notice) => (
            <NoticeListItem
              href="/fixtures/notices"
              key={notice.id}
              notice={notice}
            />
          ))}
        </ul>
      </section>
      <Card className="min-w-0" title="Resident follow-up">
        <NoticeAcknowledgement
          acknowledgedAt={acknowledged ? '2026-12-18T09:00:00+05:30' : null}
          action={async () => {
            setAcknowledged(true);
            return { ok: true, message: 'Acknowledgement saved.' };
          }}
          noticeId={existingNotice.id}
          status={acknowledged ? 'acknowledged' : 'outstanding'}
          versionId={existingNotice.active_version_id}
        />
        <NoticeSuggestions
          action={async (formData) => {
            const parsed = noticeSuggestionSubmitSchema.safeParse(
              JSON.parse(String(formData.get('input') ?? 'null')),
            );
            if (!parsed.success)
              return failure(parsed.error.issues[0]!.message);
            const suggestion: NoticeSuggestion = {
              id: crypto.randomUUID(),
              text: parsed.data.text,
              status: 'new',
              closure_reason: null,
              answer: null,
              draft_answer: null,
              public_outcome_notice_id: null,
              created_at: '2026-12-18T09:00:00+05:30',
              updated_at: '2026-12-18T09:00:00+05:30',
              closed_at: null,
            };
            setSuggestions((current) => [suggestion, ...current]);
            return { ok: true, data: suggestion, message: 'Suggestion sent.' };
          }}
          suggestions={suggestions}
        />
      </Card>
    </main>
  );
}
