// App-authored help articles and getting-started paths, kept as typed static content.
import type { ModuleKey, SocietyRole } from '../permissions';

export const HELP_CATEGORIES = [
  'getting_started',
  'account',
  'money',
  'gate',
  'requests',
  'community',
  'operations',
] as const;
export type HelpCategory = (typeof HELP_CATEGORIES)[number];

export const HELP_LEVELS = ['beginner', 'intermediate', 'advanced'] as const;
export type HelpLevel = (typeof HELP_LEVELS)[number];

export const HELP_CATEGORY_LABELS: Readonly<Record<HelpCategory, string>> = {
  getting_started: 'Getting Started',
  account: 'Your Account',
  money: 'Bills and Money',
  gate: 'Gate and Security',
  requests: 'Requests and Complaints',
  community: 'Notices and Community',
  operations: 'Society Operations',
};

export const HELP_LEVEL_LABELS: Readonly<Record<HelpLevel, string>> = {
  beginner: 'Beginner',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
};

export const HELP_ROLE_LABELS: Readonly<Record<SocietyRole, string>> = {
  admin: 'Administrator',
  committee: 'Committee Member',
  resident: 'Resident',
  guard: 'Guard',
  hk_supervisor: 'Housekeeping Supervisor',
};

export interface HelpLink {
  href: string;
  label: string;
}

export interface HelpArticle {
  id: string;
  category: HelpCategory;
  level: HelpLevel;
  roles: readonly SocietyRole[];
  // Every listed module must be enabled for the article to show.
  modules: readonly ModuleKey[];
  title: string;
  answer: string;
  links: readonly HelpLink[];
}

const STAFF: readonly SocietyRole[] = ['admin', 'committee'];
const EVERYONE: readonly SocietyRole[] = [
  'admin',
  'committee',
  'resident',
  'guard',
  'hk_supervisor',
];

export const HELP_ARTICLES: readonly HelpArticle[] = [
  {
    id: 'profile-update',
    category: 'account',
    level: 'beginner',
    roles: EVERYONE,
    modules: ['core'],
    title: 'How do I update my profile?',
    answer:
      'Open Profile from the menu. Change the details shown there and save.',
    links: [{ href: '/profile', label: 'Profile' }],
  },
  {
    id: 'profile-language',
    category: 'account',
    level: 'beginner',
    roles: EVERYONE,
    modules: ['language'],
    title: 'How do I switch the app to Hindi?',
    answer:
      'Open Profile and choose Hindi as your language. The choice appears only when your society offers Hindi.',
    links: [{ href: '/profile', label: 'Profile' }],
  },
  {
    id: 'admin-structure',
    category: 'getting_started',
    level: 'beginner',
    roles: ['admin'],
    modules: ['core'],
    title: 'How do I add blocks and units?',
    answer:
      'Open Structure to add blocks, floors and units. Add units before adding members so each member can be linked to a flat.',
    links: [{ href: '/admin/structure', label: 'Structure' }],
  },
  {
    id: 'admin-members',
    category: 'getting_started',
    level: 'beginner',
    roles: ['admin'],
    modules: ['core'],
    title: 'How do I add members to the society?',
    answer:
      'Open Members to add people to the society and see their roles and flats.',
    links: [{ href: '/admin/members', label: 'Members' }],
  },
  {
    id: 'admin-analytics',
    category: 'getting_started',
    level: 'intermediate',
    roles: STAFF,
    modules: ['core'],
    title: 'Where do I see the society numbers in one place?',
    answer:
      'Open Analytics. It brings together figures from the modules your society uses.',
    links: [{ href: '/admin/analytics', label: 'Analytics' }],
  },
  {
    id: 'letters-make',
    category: 'operations',
    level: 'intermediate',
    roles: STAFF,
    modules: ['core'],
    title: 'How do I prepare a letter on the society letterhead?',
    answer:
      'Open Letters, choose the letter type and, where asked, the record it is about. Edit the text, preview it and download the PDF. Homeish does not send or keep the letter; it only logs who prepared which type.',
    links: [{ href: '/admin/letters', label: 'Letters' }],
  },
  {
    id: 'tenancy-transition',
    category: 'operations',
    level: 'intermediate',
    roles: ['admin', 'committee', 'resident'],
    modules: ['tenancy'],
    title: 'How do move reviews, ownership records and renewals stay separate?',
    answer:
      'Open Move-in / Move-out to see the live authorised checks and any named follow-ups. A parcel, visitor or booking remains with its original source; it is not cancelled or transferred. Transfer cases separate the society record, final NOC and internal checklist from actual Core ownership. Renewal confirms the same active tenant and a current owner, then changes the agreement dates only.',
    links: [
      { href: '/tenancy', label: 'Move-in / Move-out' },
      { href: '/admin/tenancy?tab=transfers', label: 'Transfer Cases' },
    ],
  },
  {
    id: 'staff-helper-arrangement',
    category: 'operations',
    level: 'beginner',
    roles: ['resident'],
    modules: ['staff'],
    title: 'How do I manage and review my household helper?',
    answer:
      'Open Staff, choose the approved helper and set the active dates, usual weekdays or temporary pause. Gate Activity means entry to the society only; record Visited or Did Not Visit separately for your own flat. Ended arrangements keep eligible history within retention but no call or entry action.',
    links: [{ href: '/staff', label: 'Staff' }],
  },
  {
    id: 'staff-rota-cover',
    category: 'operations',
    level: 'intermediate',
    roles: ['admin', 'hk_supervisor'],
    modules: ['staff'],
    title: 'How do Staff rota, cover and actual attendance work?',
    answer:
      'Open Staff Rota. Review the usual pattern and this week plus four more weeks, then propose cover or record an actual absence or relief shift in scope. Only the configured publisher can make a week or replacement official. Record actual start and finish together; otherwise hours stay unknown.',
    links: [
      { href: '/admin/staff', label: 'Admin Staff' },
      { href: '/housekeeping/staff', label: 'Supervisor Staff Rota' },
    ],
  },
  {
    id: 'staff-month-close',
    category: 'operations',
    level: 'intermediate',
    roles: ['admin', 'committee'],
    modules: ['staff'],
    title: 'How do I review or sign a monthly staff statement?',
    answer:
      'Open the Monthly Staff Statement. Resolve missing shifts, discrepancies and unconfigured dates, then sign only after month-end and overnight finishes. The signed CSV is detailed for administrators; committee sees totals only. Reopening requires a reason and never changes an earlier version.',
    links: [{ href: '/admin/staff', label: 'Staff' }],
  },
  {
    id: 'billing-generate',
    category: 'money',
    level: 'intermediate',
    roles: ['admin'],
    modules: ['billing'],
    title: 'How do I create maintenance bills?',
    answer:
      'Open Billing and choose Generate bills. Pick the period, check the preview and confirm. Residents then see their bills on the Bills screen.',
    links: [
      { href: '/admin/billing', label: 'Billing' },
      { href: '/admin/billing/generate', label: 'Generate Bills' },
    ],
  },
  {
    id: 'billing-outstanding',
    category: 'money',
    level: 'beginner',
    roles: STAFF,
    modules: ['billing'],
    title: 'How do I see which units still owe dues?',
    answer:
      'Open Billing. Each unit shows its outstanding amount. Open a unit to see its bills and the payments recorded against them.',
    links: [{ href: '/admin/billing', label: 'Billing' }],
  },
  {
    id: 'bills-resident',
    category: 'money',
    level: 'beginner',
    roles: ['resident'],
    modules: ['billing'],
    title: 'How do I see and pay my maintenance bill?',
    answer:
      'Open Bills to see what is due for your flat. Choose Pay and follow the steps shown. The office confirms a payment before the bill shows as paid.',
    links: [{ href: '/bills', label: 'Bills' }],
  },
  {
    id: 'expenses-record',
    category: 'money',
    level: 'intermediate',
    roles: STAFF,
    modules: ['expense'],
    title: 'How do I record society expenses?',
    answer:
      'Open Expenses to record what the society spends. Reports show the totals for a period.',
    links: [{ href: '/admin/expenses', label: 'Expenses' }],
  },
  {
    id: 'visitors-guard',
    category: 'gate',
    level: 'beginner',
    roles: ['guard'],
    modules: ['visitor'],
    title: 'How do I log a visitor at the gate?',
    answer:
      'Open Visitors, record the visitor and the flat they are visiting, then mark the entry. Mark the exit when they leave.',
    links: [{ href: '/guard/visitors', label: 'Visitors' }],
  },
  {
    id: 'visitors-resident',
    category: 'gate',
    level: 'beginner',
    roles: ['resident'],
    modules: ['visitor'],
    title: 'How do I see who visited my flat?',
    answer: 'Open Visitors to see the visitors recorded for your flat.',
    links: [{ href: '/visitors', label: 'Visitors' }],
  },
  {
    id: 'deliveries-guard',
    category: 'gate',
    level: 'beginner',
    roles: ['guard'],
    modules: ['delivery'],
    title: 'How do I record a parcel left at the gate?',
    answer:
      'Open Deliveries. After custody is activated, confirm the physical reference and desk receipt, then verify the household number before recording one handoff.',
    links: [{ href: '/guard/deliveries', label: 'Deliveries' }],
  },
  {
    id: 'deliveries-resident',
    category: 'gate',
    level: 'beginner',
    roles: ['resident'],
    modules: ['delivery'],
    title: 'Where do I see parcels kept for me?',
    answer:
      'Open Deliveries for the desk, reference and shared pickup number. Residents never mark a custody parcel collected; the verified guard records the handoff.',
    links: [{ href: '/deliveries', label: 'Deliveries' }],
  },
  {
    id: 'sos-resident',
    category: 'gate',
    level: 'beginner',
    roles: ['resident'],
    modules: ['sos'],
    title: 'How do I raise an emergency alert?',
    answer:
      'Open Emergency and raise the alert so guards on duty can see it. In a life-threatening emergency, also call the public emergency number.',
    links: [{ href: '/sos', label: 'Emergency' }],
  },
  {
    id: 'sos-guard',
    category: 'gate',
    level: 'intermediate',
    roles: ['guard'],
    modules: ['sos'],
    title: 'How do I respond to an emergency alert?',
    answer:
      'Open Emergency to see open alerts and follow the steps shown to respond.',
    links: [{ href: '/guard/sos', label: 'Emergency' }],
  },
  {
    id: 'sos-contact-readiness',
    category: 'gate',
    level: 'intermediate',
    roles: STAFF,
    modules: ['sos'],
    title: 'How do we check emergency contacts?',
    answer:
      'Open the Emergency management screen and record whether each current number or the society fallback procedure passed or needs attention. Changing a phone number invalidates its previous check, and contacts older than 90 days show as stale. Readiness checks never replace the tap-to-call number or delay an SOS.',
    links: [{ href: '/admin/sos', label: 'Emergency Management' }],
  },
  {
    id: 'requests-resident',
    category: 'requests',
    level: 'beginner',
    roles: ['resident'],
    modules: ['service_request'],
    title: 'How do I raise a complaint or service request?',
    answer:
      'Open Requests and choose New request. Pick a category, describe the problem and submit. You can follow its status on the same screen.',
    links: [
      { href: '/requests/new', label: 'New Request' },
      { href: '/requests', label: 'Requests' },
    ],
  },
  {
    id: 'requests-staff',
    category: 'requests',
    level: 'intermediate',
    roles: STAFF,
    modules: ['service_request'],
    title: 'How do I track service requests?',
    answer:
      'Open Requests to see requests by status. Update each request as the work progresses.',
    links: [{ href: '/admin/requests', label: 'Requests' }],
  },
  {
    id: 'housekeeping-checks',
    category: 'requests',
    level: 'beginner',
    roles: ['hk_supervisor'],
    modules: ['service_request'],
    title: 'How do I record daily checks and report issues?',
    answer:
      'Open Daily checks to record each round. If you find a problem, log a request so the office can follow it up.',
    links: [
      { href: '/housekeeping/rounds', label: 'Daily Checks' },
      { href: '/housekeeping/requests/new', label: 'Log a Request' },
    ],
  },
  {
    id: 'notices-staff',
    category: 'community',
    level: 'beginner',
    roles: STAFF,
    modules: ['notice'],
    title: 'How do I publish a notice?',
    answer:
      'Open Notices and create a new notice. Publish now, save a draft, or schedule a future date and time in India time. Optionally add complete Hindi copy and ask active residents to acknowledge that exact version; acknowledgement means seen, not consent. Due schedules post automatically when accessed, with daily catch-up; alerts may be delayed. Admins edit official planning details; committee members propose changes for admin review.',
    links: [{ href: '/admin/notices', label: 'Notices' }],
  },
  {
    id: 'notices-resident',
    category: 'community',
    level: 'beginner',
    roles: ['resident'],
    modules: ['notice'],
    title: 'Where do I find society notices?',
    answer:
      'Open Notices to read current notices from the society office. When asked, acknowledge the exact version you saw. You can also send a private suggestion; only you and managers can see it, and it is not a complaint or emergency channel.',
    links: [{ href: '/notices', label: 'Notices' }],
  },
  {
    id: 'amenity-resident',
    category: 'community',
    level: 'beginner',
    roles: ['resident'],
    modules: ['amenity'],
    title: 'How do I book the hall or another amenity?',
    answer:
      'Open Amenities, choose the amenity and date, pick a free slot and confirm. Any fee and rules shown are the terms saved by the society.',
    links: [{ href: '/amenities', label: 'Amenities' }],
  },
  {
    id: 'amenity-staff',
    category: 'operations',
    level: 'intermediate',
    roles: STAFF,
    modules: ['amenity'],
    title: 'How do I manage amenities and bookings?',
    answer:
      'Open Amenities to set up each amenity with its fee and rules, and to see the bookings for a day.',
    links: [{ href: '/admin/amenities', label: 'Amenities' }],
  },
  {
    id: 'polls-resident',
    category: 'community',
    level: 'beginner',
    roles: ['resident'],
    modules: ['poll'],
    title: 'How do I vote in a society poll?',
    answer:
      'Open Polls, choose an open poll and record your vote before it closes.',
    links: [{ href: '/polls', label: 'Polls' }],
  },
  {
    id: 'polls-advisory-response',
    category: 'community',
    level: 'intermediate',
    roles: STAFF,
    modules: ['poll'],
    title: 'Can we add a response below a completed public poll?',
    answer:
      'After an ordinary public poll is complete, committee members can draft a separate advisory response and administrators can publish or withdraw it. It appears only to people still allowed to see the results, is labelled non-binding and never changes the vote result.',
    links: [{ href: '/admin/polls', label: 'Polls' }],
  },
  {
    id: 'meetings-staff',
    category: 'operations',
    level: 'advanced',
    roles: STAFF,
    modules: ['meeting'],
    title: 'How do I plan a meeting and record minutes?',
    answer:
      'Open Meetings to schedule a meeting with its agenda, record attendance and minutes, and follow up action items afterwards.',
    links: [{ href: '/admin/meetings', label: 'Meetings' }],
  },
  {
    id: 'vendors-work-orders',
    category: 'operations',
    level: 'advanced',
    roles: STAFF,
    modules: ['vendor'],
    title: 'How do I issue a work order to a vendor?',
    answer:
      'Open Vendors, approve a purchase request with its chosen quote, then issue the work order. Track due and completion dates in the work order register.',
    links: [{ href: '/admin/vendors', label: 'Vendors' }],
  },
  {
    id: 'amc-expiry',
    category: 'operations',
    level: 'intermediate',
    roles: STAFF,
    modules: ['amc'],
    title: 'How do I keep track of AMC renewals?',
    answer:
      'Open AMC to record each maintenance contract with its end date, so contracts close to expiry can be renewed in time.',
    links: [{ href: '/admin/amc', label: 'AMC' }],
  },
  {
    id: 'directory-resident',
    category: 'community',
    level: 'beginner',
    roles: ['resident'],
    modules: ['directory'],
    title: 'How do I find a neighbour or society contact?',
    answer: 'Open Directory to find residents and society contacts.',
    links: [{ href: '/directory', label: 'Directory' }],
  },
];
