// Share project labels with server-rendered lists and client-side forms.
import { EXPENSE_REPAIR_FORECAST_CATEGORIES } from '@/modules/expense/schemas/repair-forecast-validation';
import {
  MAJOR_WORKS_PRIORITIES,
  MAJOR_WORKS_STATUSES,
} from '@/modules/major-works/schemas/project-validation';

export const CATEGORY_LABELS = {
  structure: 'Structure',
  waterproofing: 'Waterproofing',
  painting: 'Painting',
  lifts: 'Lifts',
  plumbing: 'Plumbing',
  electrical: 'Electrical',
  fire_safety: 'Fire safety',
  other: 'Other',
} as const satisfies Record<
  (typeof EXPENSE_REPAIR_FORECAST_CATEGORIES)[number],
  string
>;

export const PRIORITY_LABELS = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  urgent: 'Urgent',
} as const satisfies Record<(typeof MAJOR_WORKS_PRIORITIES)[number], string>;

export const STATUS_LABELS = {
  planned: 'Planned',
  quoting: 'Quoting',
  approved: 'Approved',
  in_progress: 'In progress',
  on_hold: 'On hold',
  completed: 'Completed',
  cancelled: 'Cancelled',
} as const satisfies Record<(typeof MAJOR_WORKS_STATUSES)[number], string>;
