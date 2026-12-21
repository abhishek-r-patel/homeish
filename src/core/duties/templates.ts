// Provide the 15 editable Duties starters without enrolling any society automatically.
import type { DutySeriesInput } from './schemas';

type Starter = Pick<
  DutySeriesInput,
  'title' | 'location' | 'instructions' | 'schedule'
>;

const daily = (
  title: string,
  instructions: string,
  location: string | null = null,
): Starter => ({
  title,
  location,
  instructions,
  schedule: {
    kind: 'weekdays',
    startDate: '2027-01-01',
    endDate: null,
    weekdays: [1, 2, 3, 4, 5, 6],
    dueTime: '17:00',
    holiday: 'keep',
  },
});

export const DUTY_STARTERS = [
  daily(
    'Confirm shift handover',
    'Confirm the outgoing shift shared unresolved work, keys and exceptions.',
  ),
  daily(
    'Review expected visits',
    'Review expected visitors and planned service visits for the day.',
  ),
  daily(
    'Check unclaimed items',
    'Check the gate area for unclaimed deliveries or visitor property.',
  ),
  daily(
    'Check shift cover',
    'Confirm that every active shift has a named responsible person.',
  ),
  daily(
    'Record water status',
    'Record the current water supply, tank and pump status.',
  ),
  daily(
    'Check shared equipment',
    "Check shared equipment assigned for today's operation and record problems.",
  ),
  daily(
    'Confirm waste pickup',
    'Confirm scheduled waste pickup and note any missed service.',
  ),
  daily(
    'Inspect shared facility',
    'Inspect the selected shared facility and record any new issue.',
  ),
  daily(
    'Review unresolved work',
    'Review open blockers and unresolved common-area work.',
  ),
  {
    title: 'Review weekly actions',
    location: null,
    instructions:
      "Review this week's outstanding operational actions and assign follow-up.",
    schedule: {
      kind: 'weekdays',
      startDate: '2027-01-01',
      endDate: null,
      weekdays: [1],
      dueTime: '17:00',
      holiday: 'keep',
    },
  },
  {
    title: 'Plan preventive maintenance',
    location: null,
    instructions:
      'Review due preventive maintenance and arrange the next authorised service.',
    schedule: {
      kind: 'monthly',
      startDate: '2027-01-01',
      endDate: null,
      everyMonths: 1,
      dayRule: { type: 'calendar_day', day: 1, invalid: 'last_day' },
      dueTime: '17:00',
      holiday: 'keep',
    },
  },
  daily(
    'Check common areas',
    'Walk the common areas and record any issue needing follow-up.',
  ),
  {
    title: 'Prepare the meeting',
    location: null,
    instructions:
      'Check the meeting agenda, room and required papers before the scheduled meeting.',
    schedule: {
      kind: 'monthly',
      startDate: '2027-01-01',
      endDate: null,
      everyMonths: 1,
      dayRule: { type: 'calendar_day', day: 1, invalid: 'last_day' },
      dueTime: '17:00',
      holiday: 'keep',
    },
  },
  {
    title: 'Arrange tank cleaning',
    location: null,
    instructions:
      'Check the tank-cleaning due date and arrange an authorised visit.',
    schedule: {
      kind: 'monthly',
      startDate: '2027-01-01',
      endDate: null,
      everyMonths: 6,
      dayRule: { type: 'calendar_day', day: 1, invalid: 'last_day' },
      dueTime: '17:00',
      holiday: 'keep',
    },
  },
  {
    title: 'Check pre-monsoon work',
    location: null,
    instructions:
      'Review the pre-monsoon checklist and record items needing action.',
    schedule: {
      kind: 'monthly',
      startDate: '2027-05-01',
      endDate: null,
      everyMonths: 12,
      dayRule: { type: 'calendar_day', day: 1, invalid: 'last_day' },
      dueTime: '17:00',
      holiday: 'keep',
    },
  },
] satisfies readonly Starter[];
