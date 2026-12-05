// Name P42 savings kinds and statuses consistently across list and detail views.
export const KIND_LABELS = {
  renegotiation: 'Renegotiation',
  energy_saving: 'Energy Saving',
  reduced_consumption: 'Reduced Consumption',
  vendor_change: 'Vendor Change',
  process_change: 'Process Change',
  other: 'Other',
} as const;
export const STATUS_LABELS = {
  idea: 'Idea',
  approved: 'Approved',
  implementing: 'Implementing',
  realised: 'Realised',
  dropped: 'Dropped',
} as const;
