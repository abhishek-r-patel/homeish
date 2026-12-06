// Share document-governance labels and links across its focused panels.
import {
  type DocumentGovernanceKind,
  type DOCUMENT_GOVERNANCE_MAINTENANCE_STATES,
  type DOCUMENT_GOVERNANCE_MILESTONE_KINDS,
  type DOCUMENT_GOVERNANCE_SOURCE_KINDS,
} from '@/modules/document/schemas/governance-validation';
import type { GovernanceSelection } from './governance';

export const KIND_LABELS: Record<DocumentGovernanceKind, string> = {
  validity: 'Validity and Expiry',
  register: 'Register Entry',
  amendment: 'Amendment Milestone',
  house_rule: 'House Rule',
};

export const SOURCE_LABELS: Record<
  (typeof DOCUMENT_GOVERNANCE_SOURCE_KINDS)[number],
  string
> = {
  document_version: 'Document Version',
  tenancy_noc: 'Tenancy NOC',
  meeting_resolution: 'Meeting Decision',
};

export const MAINTENANCE_LABELS: Record<
  (typeof DOCUMENT_GOVERNANCE_MAINTENANCE_STATES)[number],
  string
> = {
  not_started: 'Not Started',
  maintained: 'Maintained',
  needs_review: 'Needs Review',
  not_applicable: 'Not Applicable',
};

export const MILESTONE_LABELS: Record<
  (typeof DOCUMENT_GOVERNANCE_MILESTONE_KINDS)[number],
  string
> = {
  meeting: 'Meeting Decision',
  filing: 'Filing or Submission',
  registrar_approval: 'Registrar Approval',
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
