// Share proposal stage labels with server-rendered pages and client forms.
import type { MajorWorksProposals } from '@/modules/major-works/schemas/proposal-validation';

export const STAGE_LABELS = {
  received: 'Received',
  under_review: 'Under Review',
  shortlisted: 'Shortlisted',
  selected: 'Selected',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
} as const satisfies Record<
  MajorWorksProposals['proposals'][number]['stage'],
  string
>;
