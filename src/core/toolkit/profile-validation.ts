// Validate P35 toolkit input and read models, and derive the advisory checklist, adoption and action-plan summaries.

export const NOT_ADDED = 'Not added';

// Society reference profile ----------------------------------------------------

export const SOCIETY_TYPES = [
  'cooperative_housing_society',
  'apartment_association',
  'other',
] as const;
export type SocietyType = (typeof SOCIETY_TYPES)[number];
export const SOCIETY_TYPE_LABELS: Readonly<Record<SocietyType, string>> = {
  cooperative_housing_society: 'Co-operative Housing Society',
  apartment_association: 'Apartment Association',
  other: 'Other',
};

export const MONTH_LABELS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export const PROFILE_SECTIONS = [
  { key: 'identity', label: 'Identity and Registration' },
  { key: 'governance', label: 'Governance' },
  { key: 'property', label: 'Property' },
  { key: 'finance', label: 'Finance References' },
  { key: 'office_bearers', label: 'Office Bearers' },
] as const;
export type ProfileSectionKey = (typeof PROFILE_SECTIONS)[number]['key'];

type ProfileFieldKind =
  'text' | 'date' | 'integer' | 'decimal' | 'society_type' | 'month';

export type ProfileField = {
  key: string;
  label: string;
  section: ProfileSectionKey;
  kind: ProfileFieldKind;
  /** Shown from the society's registered details; not saved by the profile. */
  fromSociety?: boolean;
  /** Admin-only: hidden from committee members by the database. */
  restricted?: boolean;
  max?: number;
  min?: number;
  pattern?: RegExp;
  patternMessage?: string;
  uppercase?: boolean;
  help?: string;
};

export const PROFILE_PAN_PATTERN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const PROFILE_IFSC_PATTERN = /^[A-Z]{4}0[A-Z0-9]{6}$/;
export const PROFILE_PIN_PATTERN = /^[1-9][0-9]{5}$/;
export const PROFILE_MOBILE_PATTERN = /^\+?[0-9]{10,15}$/;

const mobile = {
  kind: 'text',
  restricted: true,
  max: 16,
  pattern: PROFILE_MOBILE_PATTERN,
  patternMessage: 'Enter a mobile number of 10 to 15 digits.',
} as const;

export const PROFILE_FIELDS: readonly ProfileField[] = [
  {
    key: 'name',
    label: 'Society Name',
    section: 'identity',
    kind: 'text',
    fromSociety: true,
  },
  {
    key: 'society_type',
    label: 'Society Type',
    section: 'identity',
    kind: 'society_type',
  },
  {
    key: 'registration_number',
    label: 'Registration Number',
    section: 'identity',
    kind: 'text',
    max: 80,
  },
  {
    key: 'registration_date',
    label: 'Registration Date',
    section: 'identity',
    kind: 'date',
  },
  {
    key: 'registration_authority',
    label: 'Registration Authority',
    section: 'identity',
    kind: 'text',
    max: 200,
  },
  {
    key: 'pan',
    label: 'Society PAN',
    section: 'identity',
    kind: 'text',
    restricted: true,
    max: 10,
    uppercase: true,
    pattern: PROFILE_PAN_PATTERN,
    patternMessage: 'Enter a PAN like ABCDE1234F.',
  },
  {
    key: 'address',
    label: 'Address',
    section: 'identity',
    kind: 'text',
    fromSociety: true,
  },
  {
    key: 'city',
    label: 'City',
    section: 'identity',
    kind: 'text',
    fromSociety: true,
  },
  { key: 'state', label: 'State', section: 'identity', kind: 'text', max: 80 },
  {
    key: 'pin_code',
    label: 'PIN Code',
    section: 'identity',
    kind: 'text',
    max: 6,
    pattern: PROFILE_PIN_PATTERN,
    patternMessage: 'Enter a 6-digit PIN code.',
  },
  {
    key: 'contact_email',
    label: 'Official Email',
    section: 'identity',
    kind: 'text',
    fromSociety: true,
  },
  {
    key: 'contact_phone',
    label: 'Official Phone',
    section: 'identity',
    kind: 'text',
    fromSociety: true,
  },
  {
    key: 'bye_laws_adopted_on',
    label: 'Bye-laws Adopted On',
    section: 'governance',
    kind: 'date',
  },
  {
    key: 'committee_size',
    label: 'Committee Size',
    section: 'governance',
    kind: 'integer',
    min: 1,
    max: 99,
  },
  {
    key: 'committee_term_months',
    label: 'Committee Term (Months)',
    section: 'governance',
    kind: 'integer',
    min: 1,
    max: 120,
  },
  {
    key: 'last_agm_on',
    label: 'Last AGM',
    section: 'governance',
    kind: 'date',
  },
  {
    key: 'last_election_on',
    label: 'Last Election',
    section: 'governance',
    kind: 'date',
  },
  {
    key: 'auditor_name',
    label: 'Auditor',
    section: 'governance',
    kind: 'text',
    max: 120,
  },
  {
    key: 'auditor_category',
    label: 'Auditor Category',
    section: 'governance',
    kind: 'text',
    max: 120,
  },
  {
    key: 'financial_year_start_month',
    label: 'Financial Year Starts In',
    section: 'governance',
    kind: 'month',
    min: 1,
    max: 12,
    help: 'For reference only; reports keep their current periods.',
  },
  {
    key: 'wings_count',
    label: 'Number of Wings',
    section: 'property',
    kind: 'integer',
    min: 0,
    max: 999,
  },
  {
    key: 'statutory_members_count',
    label: 'Statutory Members',
    section: 'property',
    kind: 'integer',
    min: 0,
    max: 99999,
    help: 'Legal members of the society, not residents or occupants.',
  },
  {
    key: 'parking_count',
    label: 'Parking Spaces',
    section: 'property',
    kind: 'integer',
    min: 0,
    max: 99999,
  },
  {
    key: 'construction_year',
    label: 'Construction Year',
    section: 'property',
    kind: 'integer',
    min: 1800,
    max: 2200,
  },
  {
    key: 'built_up_area_sq_ft',
    label: 'Built-up Area (Sq Ft)',
    section: 'property',
    kind: 'decimal',
    min: 0.01,
    max: 9_999_999_999.99,
  },
  {
    key: 'maintenance_rate_reference',
    label: 'Maintenance Rate Reference',
    section: 'finance',
    kind: 'text',
    max: 200,
    help: 'For reference only; charge heads stay authoritative.',
  },
  {
    key: 'sinking_fund_rate_reference',
    label: 'Sinking Fund Rate Reference',
    section: 'finance',
    kind: 'text',
    max: 200,
  },
  {
    key: 'arrears_interest_reference',
    label: 'Arrears Interest Reference',
    section: 'finance',
    kind: 'text',
    max: 200,
    help: 'For reference only; late-fee rules stay authoritative.',
  },
  {
    key: 'grace_period_reference',
    label: 'Grace Period Reference',
    section: 'finance',
    kind: 'text',
    max: 200,
  },
  {
    key: 'bank_name',
    label: 'Bank Name',
    section: 'finance',
    kind: 'text',
    restricted: true,
    max: 120,
  },
  {
    key: 'bank_account_last4',
    label: 'Last Four Account Digits',
    section: 'finance',
    kind: 'text',
    restricted: true,
    max: 4,
    pattern: /^[0-9]{4}$/,
    patternMessage: 'Enter only the last four digits of the account.',
  },
  {
    key: 'ifsc',
    label: 'IFSC',
    section: 'finance',
    kind: 'text',
    restricted: true,
    max: 11,
    uppercase: true,
    pattern: PROFILE_IFSC_PATTERN,
    patternMessage: 'Enter an IFSC like SBIN0001234.',
  },
  {
    key: 'chairman_name',
    label: 'Chairman Name',
    section: 'office_bearers',
    kind: 'text',
    max: 120,
  },
  {
    key: 'chairman_mobile',
    label: 'Chairman Mobile',
    section: 'office_bearers',
    ...mobile,
  },
  {
    key: 'secretary_name',
    label: 'Secretary Name',
    section: 'office_bearers',
    kind: 'text',
    max: 120,
  },
  {
    key: 'secretary_mobile',
    label: 'Secretary Mobile',
    section: 'office_bearers',
    ...mobile,
  },
  {
    key: 'treasurer_name',
    label: 'Treasurer Name',
    section: 'office_bearers',
    kind: 'text',
    max: 120,
  },
  {
    key: 'treasurer_mobile',
    label: 'Treasurer Mobile',
    section: 'office_bearers',
    ...mobile,
  },
];

export const PROFILE_EDITABLE_FIELDS = PROFILE_FIELDS.filter(
  (field) => !field.fromSociety,
);

export const PROFILE_REQUIRED_KEYS = [
  'name',
  'society_type',
  'registration_number',
  'registration_date',
  'address',
  'city',
  'state',
  'pin_code',
  'contact_email',
  'contact_phone',
  'financial_year_start_month',
] as const;
export const PROFILE_COOPERATIVE_KEYS = [
  'registration_authority',
  'statutory_members_count',
  'auditor_name',
] as const;
