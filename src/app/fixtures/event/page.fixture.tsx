// Exercise Events & RSVPs screens with synthetic records and injected actions only.
'use client';
import { useState } from 'react';
import { z } from 'zod';
import { LanguageProvider } from '@/components/language-provider';
import { LanguageSelector } from '@/components/language-selector';
import {
  EventAdminDetailView,
  EventAdminListView,
  type EventAdminActions,
  type EventAdminWorkspace,
} from '@/modules/event/components/admin';
import { EventEditor } from '@/modules/event/components/editor';
import {
  ResidentEventDetailView,
  ResidentEventListView,
} from '@/modules/event/components/resident';
import { EventRouteState } from '@/modules/event/components/shared';
import { Banner } from '@/components/ui/feedback';
import { SelectInput } from '@/components/ui/select-input';
import type { ServerActionResult } from '@/core/actions/server-action';
import type {
  EventAdminDetail,
  EventBlockOption,
  EventMemberDetail,
  EventMemberList,
  EventStatus,
} from '@/modules/event/schemas/validation';
import type {
  EventCampaignList,
  EventCampaignSummary,
} from '@/modules/event/schemas/campaigns';
import {
  EventCampaignAdminWorkspace,
  type CampaignAdminActions,
} from '@/modules/event/components/campaign';
import {
  EventCampaignContribute,
  type CampaignResidentActions,
} from '@/modules/event/components/contribute';
import {
  EventCampaignUtilisation,
  type CampaignFinanceActions,
} from '@/modules/event/components/utilisation';

const roleSchema = z.enum(['resident', 'admin', 'committee']);
const scenarioSchema = z.enum([
  'list',
  'empty',
  'resident-open',
  'resident-full',
  'resident-closed',
  'resident-cancelled',
  'admin-draft',
  'admin-published',
  'admin-cancelled',
  'admin-editor',
  'admin-new',
  'disabled',
  'denied',
  'error',
]);
type FixtureRole = z.infer<typeof roleSchema>;
type Scenario = z.infer<typeof scenarioSchema>;

const id = (number: string) =>
  `f0000000-0000-4000-8000-${number.padStart(12, '0')}`;
const STARTS = '2099-12-20T12:30:00.000Z';
const ENDS = '2099-12-20T16:30:00.000Z';
const DEADLINE = '2099-12-18T12:30:00.000Z';
const PAST_STARTS = '2026-01-26T03:30:00.000Z';
const PAST_ENDS = '2026-01-26T06:30:00.000Z';
const RESPONDED = '2099-12-01T05:00:00.000Z';
const EVENT = id('1');
const UNIT_A = id('11');
const UNIT_B = id('12');
const UNIT_C = id('13');
const BLOCK_A = id('21');
const BLOCK_B = id('22');

const successAction = async (): Promise<ServerActionResult<unknown>> => ({
  ok: true,
  message: 'Synthetic action complete. Nothing was saved.',
});

const adminActions: EventAdminActions = {
  publish: successAction,
  cancel: successAction,
  deleteDraft: successAction,
};
const campaignAdminActions: CampaignAdminActions = {
  save: successAction,
  publish: successAction,
  cancel: successAction,
  assignVolunteer: successAction,
  saveSupplier: successAction,
  reserveVenue: successAction,
  releaseVenue: successAction,
  submitSponsorship: successAction,
};
const campaignFinanceActions: CampaignFinanceActions = {
  reviewContribution: successAction,
  linkSpend: successAction,
  recordRefund: successAction,
  saveDisposition: successAction,
  publishUtilisation: successAction,
  withdrawRecognition: successAction,
};
const campaignResidentActions: CampaignResidentActions = {
  volunteer: successAction,
  pledge: successAction,
  contribution: successAction,
  withdrawRecognition: successAction,
};

const blocks: EventBlockOption[] = [
  { blockId: BLOCK_A, name: 'Tower A' },
  { blockId: BLOCK_B, name: 'Tower B' },
];

const memberList: EventMemberList = {
  items: [
    {
      id: EVENT,
      title: 'New Year community dinner',
      status: 'published',
      startsAt: STARTS,
      endsAt: ENDS,
      venue: 'Clubhouse lawn',
      past: false,
      rsvpClosesAt: DEADLINE,
      contributionType: 'per_head',
      contributionPaise: 25_000,
      myRsvps: [
        { unitId: UNIT_A, label: 'A-101', status: 'going', headcount: 2 },
        { unitId: UNIT_B, label: 'B-201', status: null, headcount: null },
      ],
    },
    {
      id: id('2'),
      title: 'Children’s drawing competition',
      status: 'published',
      startsAt: STARTS,
      endsAt: ENDS,
      venue: null,
      past: false,
      rsvpClosesAt: STARTS,
      contributionType: 'none',
      contributionPaise: 0,
      myRsvps: [
        { unitId: UNIT_A, label: 'A-101', status: null, headcount: null },
      ],
    },
    {
      id: id('3'),
      title: 'Morning yoga session',
      status: 'cancelled',
      startsAt: STARTS,
      endsAt: ENDS,
      venue: 'Terrace garden',
      past: false,
      rsvpClosesAt: STARTS,
      contributionType: 'per_unit',
      contributionPaise: 10_000,
      myRsvps: [
        { unitId: UNIT_A, label: 'A-101', status: 'not_going', headcount: 0 },
      ],
    },
  ],
};

type MemberScenario = 'open' | 'full' | 'closed' | 'cancelled';

function memberDetail(scenario: MemberScenario): EventMemberDetail {
  const cancelled = scenario === 'cancelled';
  const rsvpOpen = scenario === 'open' || scenario === 'full';
  return {
    event: {
      id: EVENT,
      title: 'New Year community dinner',
      description:
        'Dinner and music for every home. Vegetarian and Jain food available.',
      status: cancelled ? 'cancelled' : 'published',
      venue: 'Clubhouse lawn',
      startsAt: STARTS,
      endsAt: ENDS,
      rsvpDeadline: DEADLINE,
      rsvpClosesAt: scenario === 'closed' ? PAST_STARTS : DEADLINE,
      rsvpOpen,
      capacity: 120,
      maxPerUnit: 6,
      contributionType: 'per_head',
      contributionPaise: 25_000,
      cancellationReason: cancelled
        ? 'Heavy rain is forecast, so the lawn cannot be used.'
        : null,
      past: false,
    },
    spotsLeft: scenario === 'full' ? 0 : 38,
    goingHeadcount: scenario === 'full' ? 120 : 82,
    myUnits: [
      {
        unitId: UNIT_A,
        label: 'A-101',
        rsvp: {
          rsvpId: id('31'),
          status: 'going',
          headcount: 2,
          version: 1,
          netChargePaise: cancelled ? 0 : 50_000,
        },
        canRsvp: true,
      },
      {
        unitId: UNIT_B,
        label: 'B-201',
        rsvp: null,
        canRsvp: false,
      },
    ],
    billingEnabled: true,
  };
}

function adminDetail(status: EventStatus): EventAdminDetail {
  const draft = status === 'draft';
  const cancelled = status === 'cancelled';
  return {
    event: {
      id: EVENT,
      status,
      title: 'New Year community dinner',
      description:
        'Dinner and music for every home. Vegetarian and Jain food available.',
      venue: 'Clubhouse lawn',
      startsAt: STARTS,
      endsAt: ENDS,
      rsvpDeadline: DEADLINE,
      capacity: 120,
      maxPerUnit: 6,
      contributionType: 'per_head',
      contributionPaise: 25_000,
      audience: { scope: 'blocks', blockIds: [BLOCK_A, BLOCK_B] },
      past: false,
      version: 3,
      publishedAt: draft ? null : RESPONDED,
      cancelledAt: cancelled ? RESPONDED : null,
      cancellationReason: cancelled
        ? 'Heavy rain is forecast, so the lawn cannot be used.'
        : null,
    },
    totals: {
      goingUnits: draft ? 0 : 2,
      goingHeadcount: draft ? 0 : 5,
      notGoingUnits: draft ? 0 : 1,
      audienceUnits: draft ? 0 : 40,
      collectedPaise: draft || cancelled ? 0 : 125_000,
    },
    rsvps: draft
      ? []
      : [
          {
            rsvpId: id('31'),
            unitId: UNIT_A,
            unitLabel: 'A-101',
            status: 'going',
            headcount: 2,
            respondedByName: 'Synthetic Resident A',
            respondedAt: RESPONDED,
            netChargePaise: cancelled ? 0 : 50_000,
          },
          {
            rsvpId: id('32'),
            unitId: UNIT_B,
            unitLabel: 'B-201',
            status: 'going',
            headcount: 3,
            respondedByName: 'Synthetic Resident B',
            respondedAt: RESPONDED,
            netChargePaise: cancelled ? 0 : 75_000,
          },
          {
            rsvpId: id('33'),
            unitId: UNIT_C,
            unitLabel: 'B-202',
            status: 'not_going',
            headcount: 0,
            respondedByName: null,
            respondedAt: RESPONDED,
            netChargePaise: 0,
          },
        ],
    billingEnabled: true,
  };
}

const adminList: EventAdminWorkspace = {
  items: [
    {
      id: EVENT,
      title: 'New Year community dinner',
      status: 'published',
      startsAt: STARTS,
      endsAt: ENDS,
      venue: 'Clubhouse lawn',
      past: false,
      goingUnits: 2,
      goingHeadcount: 5,
      capacity: 120,
      contributionType: 'per_head',
      contributionPaise: 25_000,
    },
    {
      id: id('4'),
      title: 'Holi colours in the courtyard',
      status: 'draft',
      startsAt: STARTS,
      endsAt: ENDS,
      venue: null,
      past: false,
      goingUnits: 0,
      goingHeadcount: 0,
      capacity: null,
      contributionType: 'per_unit',
      contributionPaise: 30_000,
    },
    {
      id: id('5'),
      title: 'Republic Day flag hoisting',
      status: 'published',
      startsAt: PAST_STARTS,
      endsAt: PAST_ENDS,
      venue: 'Main gate',
      past: true,
      goingUnits: 31,
      goingHeadcount: 74,
      capacity: null,
      contributionType: 'none',
      contributionPaise: 0,
    },
  ],
  total: 3,
  billingEnabled: false,
};

const campaignList: EventCampaignList = {
  can_manage: true,
  campaigns: [
    {
      id: id('71'),
      event_id: EVENT,
      title: 'Dinner support fund',
      purpose: 'Cover the documented dinner food and equipment.',
      audience_scope: 'event',
      target_paise: '3000000',
      budget_paise: '2400000',
      restricted_terms:
        'Use only for the dated dinner and related supplier costs.',
      venue_label: 'Clubhouse lawn',
      status: 'published',
      version: 2,
      published_at: RESPONDED,
    },
  ],
  audienceBlocks: [],
};

function campaignSummary(): EventCampaignSummary {
  return {
    campaign: {
      id: id('71'),
      event_id: EVENT,
      title: 'Dinner support fund',
      purpose: 'Cover the documented dinner food and equipment.',
      status: 'published',
      restricted_terms:
        'Use only for the dated dinner and related supplier costs.',
      venue_reserved: true,
      version: 2,
    },
    snapshot: {
      campaign_id: id('71'),
      target_paise: 3_000_000,
      budget_paise: 2_400_000,
      collected_paise: 3_000_000,
      donation_paise: 1_500_000,
      sponsorship_paise: 1_000_000,
      ticket_paise: 500_000,
      pledged_paise: 300_000,
      in_kind_count: 1,
      committed_paise: 400_000,
      spent_paise: 2_400_000,
      refund_paise: 100_000,
      restricted_paise: 500_000,
      venue_reserved: true,
    },
    volunteers: [
      {
        id: id('72'),
        status: 'opted_in',
        assigned_work: null,
        version: 1,
        is_mine: true,
      },
    ],
    pledges: [
      {
        id: id('73'),
        amount_paise: '300000',
        status: 'active',
        recognition_enabled: true,
        version: 1,
        is_mine: true,
      },
    ],
    contributions: [
      {
        id: id('74'),
        support_kind: 'donation',
        amount_paise: '300000',
        status: 'submitted',
        version: 1,
        reference: 'bank-ref-1',
        counterparty: 'Synthetic resident',
        is_mine: true,
      },
      {
        id: id('7a'),
        support_kind: 'sponsorship',
        amount_paise: '1000000',
        status: 'confirmed',
        version: 1,
        reference: 'sponsor-ref-1',
        counterparty: 'Synthetic sponsor',
        is_mine: true,
      },
    ],
    recognitions: ['Synthetic resident'],
    suppliers: [
      {
        id: id('75'),
        supplier_name: 'Synthetic caterer',
        description: 'Dinner and setup.',
        amount_paise: '400000',
        due_date: '2099-12-18',
        status: 'committed',
        version: 1,
      },
    ],
    accounts: [{ id: id('76'), name: 'Current account', account_type: 'bank' }],
    receipts: [
      {
        id: id('77'),
        counterparty: 'Synthetic donor',
        reference: 'bank-ref-2',
        entry_date: '2099-12-01',
        amount_paise: '1500000',
        available_paise: '1500000',
      },
    ],
    versions: [],
  };
}

export default function EventFixturePage() {
  const [role, setRole] = useState<FixtureRole>('resident');
  const [scenario, setScenario] = useState<Scenario>('list');
  const residentOnly = scenario.startsWith('resident-');
  const adminOnly = scenario.startsWith('admin-');
  const routeState =
    (role === 'resident' && adminOnly) || (role !== 'resident' && residentOnly)
      ? 'denied'
      : scenario === 'disabled' || scenario === 'denied' || scenario === 'error'
        ? scenario
        : null;

  const content = (() => {
    if (routeState) {
      return (
        <EventRouteState
          kind={routeState}
          returnHref="/fixtures/event"
          retryHref={routeState === 'error' ? '/fixtures/event' : undefined}
          referenceId={routeState === 'error' ? 'ERR-E1A2B3C4D5' : undefined}
        />
      );
    }
    if (role === 'resident') {
      switch (scenario) {
        case 'empty':
          return (
            <ResidentEventListView
              list={{ items: [] }}
              filter="upcoming"
              basePath="/fixtures/event"
            />
          );
        case 'resident-open':
        case 'resident-full':
        case 'resident-closed':
        case 'resident-cancelled':
          return (
            <ResidentEventDetailView
              key={scenario}
              detail={memberDetail(
                scenario.replace('resident-', '') as MemberScenario,
              )}
              rsvpAction={successAction}
              backHref="/fixtures/event"
            />
          );
        default:
          return (
            <>
              <ResidentEventListView
                list={memberList}
                filter="upcoming"
                basePath="/fixtures/event"
              />
              <EventCampaignContribute
                summaries={[campaignSummary()]}
                actions={campaignResidentActions}
              />
            </>
          );
      }
    }
    switch (scenario) {
      case 'empty':
        return (
          <EventAdminListView
            workspace={{ items: [], total: 0, billingEnabled: true }}
            filter="upcoming"
            basePath="/fixtures/event"
          />
        );
      case 'admin-draft':
      case 'admin-published':
      case 'admin-cancelled':
        return (
          <EventAdminDetailView
            key={scenario}
            detail={adminDetail(scenario.replace('admin-', '') as EventStatus)}
            blocks={blocks}
            actions={adminActions}
            backHref="/fixtures/event"
          />
        );
      case 'admin-editor':
        return (
          <EventEditor
            detail={adminDetail('published')}
            blocks={blocks}
            billingEnabled
            action={successAction}
          />
        );
      case 'admin-new':
        return (
          <EventEditor
            detail={null}
            blocks={blocks}
            billingEnabled={false}
            action={successAction}
          />
        );
      default:
        return (
          <>
            <EventAdminListView
              workspace={adminList}
              filter="upcoming"
              basePath="/fixtures/event"
            />
            <EventCampaignAdminWorkspace
              list={{ ...campaignList, can_manage: role === 'admin' }}
              summaries={[campaignSummary()]}
              events={adminList.items.map(({ id: eventId, title }) => ({
                id: eventId,
                title,
              }))}
              blocks={blocks}
              actions={role === 'admin' ? campaignAdminActions : undefined}
            />
            <EventCampaignUtilisation
              summaries={[campaignSummary()]}
              actions={role === 'admin' ? campaignFinanceActions : undefined}
            />
          </>
        );
    }
  })();

  return (
    <LanguageProvider initialLocale="en" mode="device">
      <header className="mx-auto grid w-full max-w-content-default gap-space-4 px-space-4 pt-space-5">
        <Banner title="Synthetic Events & RSVPs fixture" tone="info">
          Sample homes, events and RSVPs only. No hosted Auth, database writes,
          bills or notifications.
        </Banner>
        <LanguageSelector />
        <div className="grid gap-space-4 medium:grid-cols-2">
          <SelectInput
            id="event-fixture-role"
            label="Fixture role"
            value={role}
            options={roleSchema.options.map((value) => ({
              value,
              label: value,
            }))}
            onChange={(event) =>
              setRole(roleSchema.parse(event.currentTarget.value))
            }
          />
          <SelectInput
            id="event-fixture-scenario"
            label="Fixture screen"
            value={scenario}
            options={scenarioSchema.options.map((value) => ({
              value,
              label: value.replaceAll('-', ' '),
            }))}
            onChange={(event) =>
              setScenario(scenarioSchema.parse(event.currentTarget.value))
            }
          />
        </div>
      </header>
      <main className="mx-auto grid min-h-dvh w-full max-w-content-default gap-space-5 px-space-4 py-space-6 text-ink">
        {content}
      </main>
    </LanguageProvider>
  );
}
