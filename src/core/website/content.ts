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
  MODULE_PLAN,
  PLAN_AUDIENCE,
  PLAN_FOCUS,
  PLAN_KEYS,
  PLAN_NAMES,
  PLAN_STORY,
} from '../modules/plans';
import { featureDescriptions } from './feature-descriptions';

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
          .map((item) => item.moduleKey)
          .filter((moduleKey) => moduleKey !== 'core')
          .map((moduleKey) => {
            return [
              moduleKey,
              {
                key: moduleKey,
                name: MODULE_REGISTRY[moduleKey].name,
                ...featureDescriptions[moduleKey],
                includedFrom: PLAN_NAMES[MODULE_PLAN[moduleKey]],
              },
            ];
          }),
      ).values(),
    ],
  }))
  .filter((group) => group.modules.length > 0);

const moduleCount = MODULE_KEYS.filter((key) => key !== 'core').length;

// Shared by the hero pair and the gallery so both always show the same capture and wording.
const residentHomeSlide = {
  title: 'Resident Home',
  description:
    'Check the balance for your flat and respond to a waiting visitor or parcel.',
  frame: 'phone',
  image: { dark: galleryResidentHomeDark, light: galleryResidentHome },
  alt: 'Resident Home screen for flat A-101 with ₹12,500 overdue, one visitor and two deliveries awaiting a response.',
} as const;

const adminDashboardSlide = {
  title: 'Admin Dashboard',
  description:
    'Check today’s visitors, open repairs and collections, then pick up the next setup step.',
  frame: 'desktop',
  image: { dark: galleryAdminHomeDark, light: galleryAdminHome },
  alt: 'Administrator dashboard showing 12 visitors, seven open requests, collections and a half-complete setup checklist.',
} as const;

export const websiteContent = {
  metadataDescription:
    'Explore Homeish housing society management software for visitor entry, maintenance bills, repairs, staff and amenities. Compare plans and try the demo.',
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
    'Your society can plan staff shifts, check payments and follow repairs. Residents can approve guests, see what they owe and track requests in the same app.',
  facts: [
    `${moduleCount} feature areas`,
    'Separate views for five society roles',
    'English and Hindi support',
    'Works in a phone or laptop browser',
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
    'An administrator’s dashboard and a resident’s phone, using fictional records.',
  heroPreview: { admin: adminDashboardSlide, resident: residentHomeSlide },
  boundariesTitle: 'Who Can See What?',
  boundaries: [
    {
      name: 'Separate Society Spaces',
      description:
        'Each society has its own records and settings. If you belong to more than one society, switch to the right one before you start.',
    },
    {
      name: 'At the Gate',
      description:
        'Guards can check a vehicle without browsing the resident directory. Residents can review recorded gate activity for their own flat, not their neighbours’ flats.',
    },
    {
      name: 'Inside the Society',
      description:
        'Residents can send a private suggestion to administrators and committee members. Other residents cannot read it. An administrator can publish a separate, anonymous update.',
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
      after: 'Guards check guest passes and record arrivals.',
      moduleKey: 'visitor',
    },
    {
      before: 'Chasing dues on WhatsApp',
      after: 'Residents see their balance and due date.',
      moduleKey: 'billing',
    },
    {
      before: 'Repairs marked done too soon',
      after: 'A separate check can flag work that needs another visit.',
      moduleKey: 'service_request',
    },
    {
      before: 'Missed delivery handovers',
      after: 'Guards log arrivals and record parcel handovers.',
      moduleKey: 'delivery',
    },
    {
      before: 'Important notices lost in chat',
      after: 'Residents can acknowledge the latest notice.',
      moduleKey: 'notice',
    },
  ],
  featuresTitle: 'Features Grouped Around Everyday Society Work.',
  featuresDescription:
    'Open a feature to see how it works. Your society chooses which features to switch on. Go-live checks are separate.',
  sharedTitle: 'Shared Society Tools',
  sharedDescription:
    'Every plan starts with records for buildings, flats and members. Committees can follow action plans and hand over responsibilities when a new committee takes over.',
  optionalDescription:
    'With Duties enabled, managers can assign recurring work, arrange cover and review completion. With Away Mode enabled, residents can set temporary rules for visitors, helpers and deliveries.',
  moduleGroups,
  includedFromLabel: 'Included from',
  requiresLabel: 'Requires',
  workflowsTitle: 'How the Work Gets Done',
  workflows: [
    {
      title: 'A Leak in the Stairwell',
      description:
        'A resident reports the leak. An administrator assigns the repair. An administrator or housekeeping supervisor who wasn’t responsible for the repair checks it. The resident can then flag anything still wrong.',
      requires: MODULE_REGISTRY.service_request.name,
    },
    {
      title: 'A Payment to Match',
      description:
        'A resident pays the society by UPI and shares the reference. The administrator checks the payment against the bank account, then confirms it or explains why it was rejected.',
      requires: MODULE_REGISTRY.billing.name,
    },
    {
      title: 'A Contract Due for Renewal',
      description:
        'With contract reminders linked to Duties, an approaching expiry creates a task. The assigned person checks the service record. The committee can then decide whether to renew.',
      requires: `${MODULE_REGISTRY.amc.name} + Duties with the expiry rule enabled`,
    },
  ],
  peopleTitle: 'One App. The Right View for Every Person.',
  peopleDescription:
    'Choose a person to see the screens they use. Names and figures are fictional, and this is not a connected demo.',
  dayTitle: 'One Day In Your Society.',
  dayDescription:
    'Follow one day at Green Meadows, a fictional society using these features.',
  day: [
    {
      time: '8:00 AM',
      title: 'A Shift Needs Cover',
      description:
        'An administrator spots a gap in the morning rota and assigns a replacement. The original absence stays on record.',
      moduleKey: 'staff',
    },
    {
      time: '11:30 AM',
      title: 'A Parcel Arrives',
      description:
        'The guard records a parcel for A-101. With parcel custody enabled, the gate desk keeps a record until collection.',
      moduleKey: 'delivery',
    },
    {
      time: '2:00 PM',
      title: 'A Resident Joins a Class',
      description:
        'A resident checks the clubhouse timetable and enrols in a yoga class with a free place.',
      moduleKey: 'amenity',
    },
    {
      time: '5:00 PM',
      title: 'A Round Is Checked',
      description:
        'The guard scans the last checkpoint. A missed stop on the route is flagged for review.',
      moduleKey: 'patrol',
    },
    {
      time: '7:00 PM',
      title: 'A Water Shutoff Is Announced',
      description:
        'Residents acknowledge tomorrow’s water shutoff notice. The administrator can see who still needs a reminder.',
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
        'Choose your flat to check dues, approve a guest or follow a repair.',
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
        'Check collections, review payment references and send notices to the right homes.',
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
        'Keep gate actions first, from visitor and vehicle checks to parcel handovers and rounds.',
      slides: [
        {
          title: 'Gate Desk',
          description:
            'Log a visitor or delivery, check a vehicle and see when the next round starts.',
          frame: 'phone',
          image: { dark: guardPreviewDark, light: guardPreview },
          alt: 'Gate desk with visitor and delivery requests, vehicle checks and the next Tower A round.',
        },
      ],
    },
    {
      key: 'committee',
      label: 'Committee',
      description:
        'Follow collections and repairs, review meeting minutes and plan the next steps.',
      slides: [
        {
          title: 'Committee Workspace',
          description:
            'Compare collections with outstanding dues and see which minutes and repairs need review.',
          frame: 'desktop',
          image: { dark: committeePreviewDark, light: committeePreview },
          alt: 'Committee workspace showing monthly collections, meeting minutes to review and open repairs.',
        },
      ],
    },
    {
      key: 'housekeeping',
      label: 'Housekeeping',
      description:
        'Track supplies, plan inspections and check completed repairs before signing off.',
      slides: [
        {
          title: 'Today’s Work',
          description:
            'Spot low supplies, recheck a repair and see the next inspection and shift.',
          frame: 'desktop',
          image: {
            dark: housekeepingPreviewDark,
            light: housekeepingPreview,
          },
          alt: 'Housekeeping dashboard showing low floor cleaner stock, a lobby repair to recheck and the afternoon shift.',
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
        'The Homeish team sets up your society and can import your list of flats and residents in bulk.',
    },
    {
      name: 'Switch on the Agreed Tools',
      description:
        'Your committee chooses a plan and any add-ons. The Homeish team switches on the agreed features and settings.',
    },
    {
      name: 'Complete the Administrator Checklist',
      description:
        'The society administrator follows the Getting started checklist for society details, people and payment setup.',
    },
  ],
  plansTitle: 'Plans That Grow With Your Society.',
  plansDescription:
    'Each plan adds to the one before it. Hindi comes with every plan. Need one feature from a higher plan? Ask for it as an add-on. Your society and the Homeish team agree what to switch on during setup.',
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
        'Homeish is in beta. You can try the demo now. New societies need guided setup and go-live checks with the Homeish team. There is no open sign-up.',
    },
    {
      question: 'What can I try in the demo?',
      answer:
        'Choose Green Meadows for a wider set of features in English or Gulmohar for a smaller set in Hindi. Try any of six roles. The records are fictional and reset on a schedule.',
    },
    {
      question: 'Can we bring our existing flat and resident records?',
      answer:
        'Yes. The Homeish team can help import flats and residents in bulk during setup. Agree which records to bring over before the move.',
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
      question: 'Can residents use Homeish in Hindi?',
      answer:
        'Hindi comes with every plan. Once your society enables it, you can choose English or Hindi for the app. Homeish does not translate messages written by residents.',
    },
    {
      question: 'Can I manage visits while I am away?',
      answer:
        'If your society enables Away Mode, you can schedule temporary rules for guests, helpers and deliveries and name a caretaker. This does not give them your account or automatically approve visitors.',
    },
    {
      question: 'What happens when our committee changes?',
      answer:
        'Administrators organise the handover. Named members can confirm their sections and flag missing items. The new committee still needs its own access. No one needs to share a password.',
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
    'Try a resident’s view, then switch to the committee to see the same society from the other side.',
  tagline: 'A little more like home.',
} as const;
