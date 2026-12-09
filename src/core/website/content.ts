// Public P57 website copy, topic-grouped registry evidence and fictional-data preview assets.
import committeePreview from '../../../public/homeish-committee-preview.png';
import committeePreviewDark from '../../../public/homeish-committee-preview-dark.png';
import guardPreview from '../../../public/homeish-guard-preview.png';
import guardPreviewDark from '../../../public/homeish-guard-preview-dark.png';
import housekeepingPreview from '../../../public/homeish-housekeeping-preview.png';
import housekeepingPreviewDark from '../../../public/homeish-housekeeping-preview-dark.png';
import galleryResidentHome from '../../../public/homeish-gallery-resident-home.png';
import galleryResidentHomeDark from '../../../public/homeish-gallery-resident-home-dark.png';
import galleryResidentPayment from '../../../public/homeish-gallery-resident-payment.png';
import galleryResidentPaymentDark from '../../../public/homeish-gallery-resident-payment-dark.png';
import galleryResidentGuest from '../../../public/homeish-gallery-resident-guest.png';
import galleryResidentGuestDark from '../../../public/homeish-gallery-resident-guest-dark.png';
import galleryResidentRequest from '../../../public/homeish-gallery-resident-request.png';
import galleryResidentRequestDark from '../../../public/homeish-gallery-resident-request-dark.png';
import galleryAdminHome from '../../../public/homeish-gallery-admin-home.png';
import galleryAdminHomeDark from '../../../public/homeish-gallery-admin-home-dark.png';
import galleryAdminPayment from '../../../public/homeish-gallery-admin-payment.png';
import galleryAdminPaymentDark from '../../../public/homeish-gallery-admin-payment-dark.png';
import galleryAdminReports from '../../../public/homeish-gallery-admin-reports.png';
import galleryAdminReportsDark from '../../../public/homeish-gallery-admin-reports-dark.png';
import galleryAdminNotices from '../../../public/homeish-gallery-admin-notices.png';
import galleryAdminNoticesDark from '../../../public/homeish-gallery-admin-notices-dark.png';
import {
  getRoleNavigationGroups,
  MODULE_KEYS,
  MODULE_REGISTRY,
} from '../modules';
import {
  getPlanAddedModules,
  isModuleInPlan,
  PLAN_AUDIENCE,
  PLAN_FOCUS,
  PLAN_KEYS,
  PLAN_NAMES,
  PLAN_STORY,
} from '../modules/plans';

// Hindi is listed once in the plans description rather than as a Basic feature.
const plans = PLAN_KEYS.map((planKey, index) => {
  const previous = PLAN_KEYS[index - 1];
  return {
    key: planKey,
    name: PLAN_NAMES[planKey],
    focus: PLAN_FOCUS[planKey],
    audience: PLAN_AUDIENCE[planKey],
    story: PLAN_STORY[planKey],
    includes: previous ? `Everything in ${PLAN_NAMES[previous]}, plus` : null,
    modules: getPlanAddedModules(planKey)
      .filter((moduleKey) => moduleKey !== 'language')
      .map((moduleKey) => ({
        key: moduleKey,
        name: MODULE_REGISTRY[moduleKey].name,
      })),
  };
});

const planComparison = plans.flatMap((plan) =>
  plan.modules.map((module) => ({
    ...module,
    inPlans: PLAN_KEYS.map((planKey) => isModuleInPlan(module.key, planKey)),
  })),
);

const moduleGroups = getRoleNavigationGroups(['admin'], MODULE_KEYS)
  .map((group) => ({
    name: group.topic,
    modules: [
      ...new Map(
        group.items
          // Core Platform is always on, so it is not listed as a feature.
          .filter((item) => item.moduleKey !== 'core')
          .map((item) => {
            const moduleKey = item.moduleKey;
            return [
              moduleKey,
              {
                key: moduleKey,
                name: MODULE_REGISTRY[moduleKey].name,
              },
            ];
          }),
      ).values(),
    ],
  }))
  .filter((group) => group.modules.length > 0);

const moduleCount = MODULE_KEYS.length - 1;

// Shared by the hero pair and the gallery so both always show the same capture and wording.
const residentHomeSlide = {
  title: 'Resident Home',
  description:
    'Dues, visitors and deliveries that need a response, with quick actions close by.',
  frame: 'phone',
  image: { dark: galleryResidentHomeDark, light: galleryResidentHome },
  alt: 'Resident Home screen on a phone showing ₹12,500 due, one visitor and two deliveries waiting for a response.',
} as const;

const adminDashboardSlide = {
  title: 'Admin Dashboard',
  description:
    'Today’s visitors, open requests and collections, with grouped navigation for every feature.',
  frame: 'desktop',
  image: { dark: galleryAdminHomeDark, light: galleryAdminHome },
  alt: 'Administrator dashboard on a laptop with visitor, request and collection figures beside the grouped sidebar.',
} as const;

export const websiteContent = {
  metadataDescription:
    'Homeish brings society records, daily work and resident communication into one installable web app. Explore its features, sample previews and guided setup.',
  navigation: [
    { href: '#features', label: 'Features' },
    { href: '#roles', label: 'For Every Person' },
    { href: '#how-it-works', label: 'Setup' },
    { href: '#plans', label: 'Plans' },
    { href: '#enquiry', label: 'Talk to Us' },
  ],
  labels: {
    skip: 'Skip to Content',
    navigation: 'Main Navigation',
    societyNavigation: 'Society Access',
    society: 'Your Society',
    signIn: 'Sign In',
    privacy: 'Privacy Policy',
    screenshot: 'Sample Preview',
  },
  eyebrow: 'For societies and their managing committees',
  headline: 'A clearer day for your committee. A calmer day for everyone.',
  introduction:
    'Keep society records, daily work and resident communication in one simple place, with the features your society chooses.',
  facts: [
    `${moduleCount} society features to choose from`,
    'The right view for every person',
    'Features chosen for your society',
    'Works on a phone or laptop browser',
    'UPI payments go directly to the society',
  ],
  demo: {
    action: 'Try Demo',
    description:
      'Explore the connected demo with made-up data. It resets on a schedule and never contains real society records.',
  },
  contact: {
    action: 'Talk to Us',
    enquiryAction: 'Send an Enquiry',
  },
  heroCaption:
    'What the committee sees on a laptop, and what a resident sees on a phone.',
  heroPreview: { admin: adminDashboardSlide, resident: residentHomeSlide },
  boundariesTitle: 'Clear Boundaries from the Start.',
  boundaries: [
    {
      name: 'Separate Society Spaces',
      description:
        'Each society keeps its own records, settings and selected features.',
    },
    {
      name: 'Access Shaped by Responsibility',
      description:
        'Residents, guards, committee members, administrators and housekeeping supervisors see only the work meant for them.',
    },
    {
      name: 'Examples Using Fictional Data',
      description:
        'Public screenshots use invented data. No real resident names, contacts, vehicles or society directory are published.',
    },
  ],
  problemsTitle: 'Problems Homeish Solves.',
  problemsDescription:
    'Everyday society work becomes easier to find, follow and close.',
  problemLabels: {
    before: 'Before',
    after: 'With Homeish',
    compare: 'Compare Before and With Homeish: {current} of {total}',
    hint: 'Drag a handle, or use the arrow keys, to compare.',
  },
  problems: [
    {
      before: 'Paper visitor registers',
      after: 'Visitor records stay linked to the right home.',
      moduleKey: 'visitor',
    },
    {
      before: 'Chasing dues on WhatsApp',
      after: 'Bills and payment checks stay together in Billing.',
      moduleKey: 'billing',
    },
    {
      before: 'Lost complaints',
      after: 'Service requests stay visible from report to resolution.',
      moduleKey: 'service_request',
    },
    {
      before: 'Missed delivery handovers',
      after: 'Gate staff record parcels and residents can respond.',
      moduleKey: 'delivery',
    },
    {
      before: 'Scattered notices',
      after: 'Residents find selected society notices in one notice board.',
      moduleKey: 'notice',
    },
  ],
  featuresTitle: 'Features Grouped Around Everyday Society Work.',
  featuresDescription:
    'These features are available for beta testing. Go-live checks are separate, and each society uses only the features selected for it.',
  moduleGroups,
  peopleTitle: 'One App. The Right View for Every Person.',
  peopleDescription:
    'Choose a person to see the screens they use. Names and figures are fictional, and this is not a connected demo.',
  dayTitle: 'One Day In Your Society.',
  dayDescription:
    'Five small moments, from the morning gate to the evening notice board.',
  day: [
    {
      time: '8:00 AM',
      title: 'A Guest Is Expected',
      description:
        'The resident approves the visitor, and the guard sees the right arrival at the gate.',
      moduleKey: 'visitor',
    },
    {
      time: '11:30 AM',
      title: 'A Parcel Is Recorded',
      description:
        'The delivery stays traceable until the resident responds and the gate closes the handover.',
      moduleKey: 'delivery',
    },
    {
      time: '2:00 PM',
      title: 'A Bill Is Ready',
      description:
        'The resident sees the society bill and submits payment details for the society administrator to check.',
      moduleKey: 'billing',
    },
    {
      time: '5:00 PM',
      title: 'A Request Is Resolved',
      description:
        'The repair moves from reported work to a clear resolved state without a separate chase thread.',
      moduleKey: 'service_request',
    },
    {
      time: '7:00 PM',
      title: 'A Notice Is Read',
      description:
        'The chosen audience can open the notice and managers can see the aggregate read count.',
      moduleKey: 'notice',
    },
  ],
  gallery: {
    label: 'Homeish Screens',
    roleLabel: 'Choose a Person',
    previous: 'Previous Screen',
    next: 'Next Screen',
    pause: 'Pause Slideshow',
    play: 'Play Slideshow',
    enlarge: 'Enlarge',
    close: 'Close',
    position: '{current} of {total}',
    goTo: 'Show Screen {current} of {total}',
  },
  previewGroups: [
    {
      key: 'resident',
      label: 'Residents',
      description:
        'See your own bills, notices, bookings, visitors and requests with flat-aware navigation.',
      slides: [
        residentHomeSlide,
        {
          title: 'Pay Maintenance',
          description:
            'Pay the society directly with any UPI app, then share the reference for the society to check.',
          frame: 'phone',
          image: {
            dark: galleryResidentPaymentDark,
            light: galleryResidentPayment,
          },
          alt: 'Pay Maintenance screen on a phone with the society UPI details and a ₹2,500 payment reference ready to submit.',
        },
        {
          title: 'Guest Pass',
          description:
            'Share a single-use entry code so the gate can let a guest in without a phone call.',
          frame: 'phone',
          image: {
            dark: galleryResidentGuestDark,
            light: galleryResidentGuest,
          },
          alt: 'Guest Pass screen on a phone with a QR code, a six-digit entry code and Copy and Share buttons.',
        },
        {
          title: 'Service Request',
          description:
            'Report a repair with its place and priority, and follow it until it is resolved.',
          frame: 'phone',
          image: {
            dark: galleryResidentRequestDark,
            light: galleryResidentRequest,
          },
          alt: 'New Service Request form on a phone for a leaking kitchen tap, marked High priority.',
        },
      ],
    },
    {
      key: 'admin',
      label: 'Admins',
      description:
        'Manage bills, requests, people and everyday follow-through from one organized workspace.',
      slides: [
        adminDashboardSlide,
        {
          title: 'Payment Review',
          description:
            'Match each UPI reference with the society account before confirming or rejecting it.',
          frame: 'desktop',
          image: { dark: galleryAdminPaymentDark, light: galleryAdminPayment },
          alt: 'Payment review screen on a laptop with three UPI payments awaiting confirmation.',
        },
        {
          title: 'Analytics',
          description:
            'Society-wide collection trends and dues ageing, ready to export as CSV or PDF.',
          frame: 'desktop',
          image: { dark: galleryAdminReportsDark, light: galleryAdminReports },
          alt: 'Analytics screen on a laptop with a monthly collection trend and dues grouped by age.',
        },
        {
          title: 'Notice Board',
          description:
            'Write a notice, choose who should see it and know how many people it will reach.',
          frame: 'desktop',
          image: { dark: galleryAdminNoticesDark, light: galleryAdminNotices },
          alt: 'New notice form on a laptop announcing lift maintenance in Tower B for all residents.',
        },
      ],
    },
    {
      key: 'guard',
      label: 'Guards',
      description:
        'Keep gate actions first, with big visitor and delivery controls and no unrelated society data.',
      slides: [
        {
          title: 'Gate Desk',
          description:
            'Log visitors and deliveries, start rounds and check vehicles from large buttons.',
          frame: 'phone',
          image: { dark: guardPreviewDark, light: guardPreview },
          alt: 'Guard dashboard with visitor, delivery, round and vehicle actions.',
        },
      ],
    },
    {
      key: 'committee',
      label: 'Committee',
      description:
        'Review society work, meetings and reports with clear read-only limits where required.',
      slides: [
        {
          title: 'Committee Workspace',
          description:
            'Society figures, quick actions and upcoming meetings and dues in one view.',
          frame: 'desktop',
          image: { dark: committeePreviewDark, light: committeePreview },
          alt: 'Committee dashboard with society figures, quick actions and upcoming work.',
        },
      ],
    },
    {
      key: 'housekeeping',
      label: 'Housekeeping',
      description:
        'Record stock, log issues and follow daily work without seeing unrelated society areas.',
      slides: [
        {
          title: 'Today’s Work',
          description:
            'Record stock, log issues and open the requests that need attention today.',
          frame: 'desktop',
          image: {
            dark: housekeepingPreviewDark,
            light: housekeepingPreview,
          },
          alt: 'Housekeeping dashboard with inventory, request and daily-check actions.',
        },
      ],
    },
  ],
  stepsTitle: 'How Setup Works.',
  stepsDescription:
    'Setup is guided by the Homeish team. New societies are not opened through open sign-up.',
  steps: [
    {
      name: 'Set Up the Society',
      description:
        'The Homeish team works with your committee to understand the society, flats and required features.',
    },
    {
      name: 'Switch on the Agreed Tools',
      description:
        'Your committee and the Homeish team agree a plan, any add-ons and the settings needed.',
    },
    {
      name: 'Complete the Administrator Checklist',
      description:
        'The society administrator follows the Getting started checklist for society details, people and payment setup.',
    },
  ],
  plansTitle: 'Plans That Grow With Your Society.',
  plansDescription:
    'Each plan includes everything in the plans before it, and Hindi comes with every plan. Talk to us about which plan suits your society.',
  plans,
  planAudienceLabel: 'Best for',
  planComparisonTitle: 'Compare Plans Feature by Feature',
  planComparison,
  addOnsTitle: 'Add-ons for Any Plan',
  addOns: [
    'Any feature that is not in your plan',
    'Moving your existing records into Homeish',
    'Priority support',
    'Your society’s own web address',
    'Extra storage',
    'Longer record keeping',
  ],
  rightForYouTitle: 'Is Homeish right for you?',
  rightForYou: [
    'Homeish is a web app, not a native phone download.',
    'An internet connection is needed for society workflows.',
    'Homeish never holds society money.',
    'Homeish is not accounting or legal advice.',
    'Features not selected for your society do not appear.',
  ],
  societyTitle: 'Already have a society address?',
  societyDescription:
    'Use the address shared by your society administrator. This does not register a new society or open an unconfigured one.',
  questionsTitle: 'A Few Things Worth Knowing',
  questions: [
    {
      question: 'Can we use Homeish for our society today?',
      answer:
        'Not yet through open sign-up. Homeish is currently in beta, and testing, guided setup and go-live checks remain separate steps.',
    },
    {
      question: 'What can I try in the demo?',
      answer:
        'Choose Green Meadows for English and every feature, or Gulmohar for Hindi and the core features. Try any of six roles; the data is made up and resets on a schedule.',
    },
    {
      question: 'Does Homeish collect maintenance payments?',
      answer:
        'No. Money goes directly to the society through its UPI details. A resident submits a reference, then the society administrator checks and confirms it.',
    },
    {
      question: 'Will every society get every feature?',
      answer:
        'No. Each society chooses a plan (Basic, Standard, Plus, Pro or Ultra) and can add any other feature as an add-on. People still see only the information and actions meant for them.',
    },
    {
      question: 'Can our society change how a feature works?',
      answer:
        'Society administrators can change everyday settings. Broader setup choices are agreed with the Homeish team because requirements can differ between societies.',
    },
    {
      question: 'Who can see an enquiry?',
      answer:
        'Only authorized Homeish team members can view or delete public enquiries. The form does not expose them to societies, residents or administrators.',
    },
    {
      question: 'Do residents need to install an app?',
      answer:
        'No. Homeish is an installable web app that works in a phone or laptop browser and can be added to the home screen. It requires a network connection.',
    },
  ],
  enquiryTitle: 'Talk to Us.',
  enquiryDescription:
    'Tell us about your society. Enter an email address or phone number so the Homeish team can reply.',
  closingTitle: 'Less Chasing. More Clarity.',
  closingDescription:
    'Built to help every part of a society keep work moving, with clear limits and no claims about work that is not available yet.',
  tagline: 'A little more like home.',
} as const;
