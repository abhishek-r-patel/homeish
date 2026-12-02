// Share document-governance labels and links across its focused panels.
import {
  type DocumentGovernanceKind,
  type DOCUMENT_GOVERNANCE_MAINTENANCE_STATES,
  type DOCUMENT_GOVERNANCE_MILESTONE_KINDS,
  type DOCUMENT_GOVERNANCE_SOURCE_KINDS,
} from '@/modules/document/schemas/governance-validation';
import type { GovernanceSelection } from './governance';

export const KIND_LABELS: Record<DocumentGovernanceKind, string> = {
  validity: 'Validity and expiry',
  register: 'Register entry',
  amendment: 'Amendment milestone',
  house_rule: 'House rule',
};

export const SOURCE_LABELS: Record<
  (typeof DOCUMENT_GOVERNANCE_SOURCE_KINDS)[number],
  string
> = {
  document_version: 'Document version',
  tenancy_noc: 'Tenancy NOC',
  meeting_resolution: 'Meeting decision',
};

export const MAINTENANCE_LABELS: Record<
  (typeof DOCUMENT_GOVERNANCE_MAINTENANCE_STATES)[number],
  string
> = {
  not_started: 'Not started',
  maintained: 'Maintained',
  needs_review: 'Needs review',
  not_applicable: 'Not applicable',
};

export const MILESTONE_LABELS: Record<
  (typeof DOCUMENT_GOVERNANCE_MILESTONE_KINDS)[number],
  string
> = {
  meeting: 'Meeting decision',
  filing: 'Filing or submission',
  registrar_approval: 'Registrar approval',
};

export const GOVERNANCE_PAGE_SIZE = 25;
export const GOVERNANCE_LINK_CLASS =
  'inline-flex min-h-12 items-center text-brand underline focus-visible:outline-2 focus-visible:outline-focus';

export function governanceHref(
  baseHref: string,
  selection: GovernanceSelection,
  changes: Partial<GovernanceSelection> = {},
) {
  const next = { ...selection, ...changes };
  const params = new URLSearchParams();
  params.set('governanceKind', next.kind);
  params.set('governanceSourceKind', next.sourceKind);
  if (next.sourceOffset)
    params.set('governanceSourceOffset', String(next.sourceOffset));
  if (next.recordId) params.set('governanceRecord', next.recordId);
  if (next.archived) params.set('governanceArchived', '1');
  if (next.offset) params.set('governanceOffset', String(next.offset));
  return `${baseHref}?${params.toString()}`;
}
