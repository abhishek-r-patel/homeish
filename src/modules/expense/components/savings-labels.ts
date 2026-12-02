// Name P42 savings kinds and statuses consistently across list and detail views.
export const KIND_LABELS = {
  renegotiation: 'Renegotiation',
  energy_saving: 'Energy saving',
  reduced_consumption: 'Reduced consumption',
  vendor_change: 'Vendor change',
  process_change: 'Process change',
  other: 'Other',
} as const;
export const STATUS_LABELS = {
  idea: 'Idea',
  approved: 'Approved',
  implementing: 'Implementing',
  realised: 'Realised',
  dropped: 'Dropped',
} as const;
