// Shared status, identity and record display components.
'use client';

import type { ReactNode } from 'react';
import { useUiTranslator } from './language';

type StatusTone = 'success' | 'warning' | 'danger' | 'neutral' | 'info';

type StatusDefinition = {
  icon: string;
  label: string;
  tone: StatusTone;
};

export const statusMap = {
  'visitor.pending': { icon: '◷', label: 'Pending', tone: 'warning' },
  'visitor.approved': { icon: '✓', label: 'Approved', tone: 'success' },
  'visitor.denied': { icon: '×', label: 'Denied', tone: 'danger' },
  'visitor.expired': { icon: '◷', label: 'Expired', tone: 'neutral' },
  'visitor.no_response': {
    icon: '◷',
    label: 'No Response',
    tone: 'neutral',
  },
  'visitor.checked_in': { icon: '↓', label: 'Checked In', tone: 'info' },
  'visitor.checked_out': { icon: '↑', label: 'Checked Out', tone: 'neutral' },
  'visitor.still_inside': { icon: '!', label: 'Still Inside', tone: 'warning' },
  'delivery.pending': {
    icon: '◷',
    label: 'Pending Response',
    tone: 'warning',
  },
  'delivery.no_response': { icon: '◷', label: 'No Response', tone: 'neutral' },
  'delivery.allowed': { icon: '✓', label: 'Allowed', tone: 'info' },
  'delivery.left_at_gate': { icon: '▣', label: 'Left at Gate', tone: 'info' },
  'delivery.denied': { icon: '×', label: 'Denied', tone: 'danger' },
  'delivery.collected': { icon: '✓', label: 'Collected', tone: 'success' },
  'delivery.closed': { icon: '✓', label: 'Closed', tone: 'neutral' },
  'bill.due': { icon: '▤', label: 'Due', tone: 'info' },
  'bill.overdue': { icon: '!', label: 'Overdue', tone: 'danger' },
  'bill.paid': { icon: '✓', label: 'Paid', tone: 'success' },
  'bill.partially_paid': {
    icon: '◐',
    label: 'Partially Paid',
    tone: 'warning',
  },
  'bill.waived': { icon: '/', label: 'Waived', tone: 'neutral' },
  'bill.cancelled': { icon: '/', label: 'Cancelled', tone: 'neutral' },
  'payment.awaiting_confirmation': {
    icon: '◷',
    label: 'Awaiting Confirmation',
    tone: 'warning',
  },
  'payment.confirmed': { icon: '✓', label: 'Confirmed', tone: 'success' },
  'payment.corrected': { icon: '↺', label: 'Corrected', tone: 'neutral' },
  'payment.rejected': { icon: '×', label: 'Rejected', tone: 'danger' },
  'request.open': { icon: '•', label: 'Open', tone: 'info' },
  'request.assigned': { icon: '●', label: 'Assigned', tone: 'info' },
  'request.in_progress': { icon: '↻', label: 'In Progress', tone: 'info' },
  'request.resolved': { icon: '✓', label: 'Resolved', tone: 'success' },
  'request.closed': { icon: '✓', label: 'Closed', tone: 'neutral' },
  'request.rejected': { icon: '×', label: 'Rejected', tone: 'danger' },
  'request.reopened': { icon: '↻', label: 'Reopened', tone: 'warning' },
  'request.overdue': { icon: '!', label: 'Overdue', tone: 'danger' },
  'request.on_hold': { icon: '‖', label: 'On Hold', tone: 'neutral' },
  'request.priority_critical': {
    icon: '!',
    label: 'Critical',
    tone: 'danger',
  },
  'request.priority_high': { icon: '▲', label: 'High', tone: 'warning' },
  'request.priority_medium': { icon: '•', label: 'Medium', tone: 'info' },
  'request.priority_low': { icon: '▽', label: 'Low', tone: 'neutral' },
  'request.escalated_admin': {
    icon: '▲',
    label: 'Escalated to Admins',
    tone: 'warning',
  },
  'request.escalated_committee': {
    icon: '▲',
    label: 'Escalated to Committee',
    tone: 'danger',
  },
  'support.sending': { icon: '◷', label: 'Sending', tone: 'warning' },
  'support.not_sent': { icon: '!', label: 'Not sent yet', tone: 'warning' },
  'support.failed': { icon: '!', label: "Couldn't send", tone: 'danger' },
  'support.open': { icon: '•', label: 'Open', tone: 'info' },
  'support.on_hold': { icon: '‖', label: 'On Hold', tone: 'neutral' },
  'support.closed': { icon: '✓', label: 'Closed', tone: 'success' },
  'notice.pinned': { icon: '▲', label: 'Pinned', tone: 'info' },
  'notice.edited': { icon: '✎', label: 'Edited', tone: 'neutral' },
  'notice.unread': { icon: '•', label: 'New', tone: 'info' },
  'notice.expired': { icon: '◷', label: 'Expired', tone: 'neutral' },
  'notice.withdrawn': { icon: '/', label: 'Withdrawn', tone: 'neutral' },
  'notice.draft': { icon: '✎', label: 'Draft', tone: 'neutral' },
  'notice.scheduled': { icon: '◷', label: 'Scheduled', tone: 'info' },
  'notice.priority_high': { icon: '▲', label: 'High', tone: 'warning' },
  'notice.priority_medium': { icon: '•', label: 'Medium', tone: 'info' },
  'notice.priority_low': { icon: '▽', label: 'Low', tone: 'neutral' },
  'contact.open': { icon: '•', label: 'Open', tone: 'info' },
  'contact.follow_up': { icon: '◷', label: 'Follow-up', tone: 'warning' },
  'contact.closed': { icon: '✓', label: 'Closed', tone: 'neutral' },
  'contact.follow_up_overdue': {
    icon: '!',
    label: 'Follow-up Overdue',
    tone: 'danger',
  },
  'amc.upcoming': { icon: '◷', label: 'Upcoming', tone: 'info' },
  'amc.active': { icon: '✓', label: 'Active', tone: 'success' },
  'amc.due_soon': { icon: '◷', label: 'Due Soon', tone: 'warning' },
  'amc.urgent': { icon: '!', label: 'Urgent', tone: 'danger' },
  'amc.expired': { icon: '!', label: 'Expired', tone: 'danger' },
  'amc.service_overdue': {
    icon: '!',
    label: 'Service Overdue',
    tone: 'danger',
  },
  'stock.low': { icon: '!', label: 'Low', tone: 'warning' },
  'tenancy.awaiting_consent': {
    icon: '◷',
    label: 'Awaiting Owner Consent',
    tone: 'warning',
  },
  'tenancy.pending_review': {
    icon: '◷',
    label: 'Awaiting Admin Review',
    tone: 'warning',
  },
  'tenancy.approved': { icon: '◷', label: 'Scheduled', tone: 'info' },
  'tenancy.rejected': { icon: '×', label: 'Rejected', tone: 'danger' },
  'tenancy.cancelled': { icon: '/', label: 'Cancelled', tone: 'neutral' },
  'tenancy.completed': { icon: '✓', label: 'Completed', tone: 'success' },
  'sos.raised': { icon: '!', label: 'Raised', tone: 'danger' },
  'sos.acknowledged': { icon: '↻', label: 'Acknowledged', tone: 'warning' },
  'sos.closed': { icon: '✓', label: 'Closed', tone: 'neutral' },
  'sos.cancelled': { icon: '/', label: 'Cancelled', tone: 'neutral' },
  'home_services.pending': {
    icon: '◷',
    label: 'Awaiting Approval',
    tone: 'warning',
  },
  'home_services.listed': { icon: '✓', label: 'Listed', tone: 'success' },
  'home_services.rejected': {
    icon: '×',
    label: 'Not Approved',
    tone: 'danger',
  },
  'home_services.archived': { icon: '/', label: 'Archived', tone: 'neutral' },
  'home_services.comment_hidden': {
    icon: '/',
    label: 'Comment Hidden',
    tone: 'neutral',
  },
  'poll.draft': { icon: '✎', label: 'Draft', tone: 'neutral' },
  'poll.scheduled': { icon: '◷', label: 'Scheduled', tone: 'info' },
  'poll.active': { icon: '•', label: 'Open', tone: 'success' },
  'poll.completed': { icon: '✓', label: 'Completed', tone: 'neutral' },
  'poll.cancelled': { icon: '/', label: 'Cancelled', tone: 'neutral' },
  'meeting.draft': { icon: '✎', label: 'Draft', tone: 'neutral' },
  'meeting.scheduled': { icon: '◷', label: 'Scheduled', tone: 'info' },
  'meeting.held': { icon: '✓', label: 'Held', tone: 'success' },
  'meeting.cancelled': { icon: '/', label: 'Cancelled', tone: 'neutral' },
  'meeting_action.open': { icon: '•', label: 'Open', tone: 'info' },
  'meeting_action.done': { icon: '✓', label: 'Done', tone: 'success' },
  'meeting_action.overdue': { icon: '!', label: 'Overdue', tone: 'danger' },
  'event.draft': { icon: '✎', label: 'Draft', tone: 'neutral' },
  'event.published': { icon: '•', label: 'Published', tone: 'success' },
  'event.cancelled': { icon: '/', label: 'Cancelled', tone: 'neutral' },
  'event.past': { icon: '✓', label: 'Ended', tone: 'neutral' },
  'event_rsvp.going': { icon: '✓', label: 'Going', tone: 'success' },
  'event_rsvp.not_going': { icon: '×', label: 'Not Going', tone: 'neutral' },
  'community.pending': { icon: '◷', label: 'Awaiting Review', tone: 'warning' },
  'community.approved': { icon: '✓', label: 'Approved', tone: 'success' },
  'community.rejected': { icon: '×', label: 'Rejected', tone: 'danger' },
  'community.hidden': { icon: '!', label: 'Hidden', tone: 'warning' },
  'community.removed': { icon: '/', label: 'Removed', tone: 'danger' },
  'community.withdrawn': { icon: '/', label: 'Withdrawn', tone: 'neutral' },
  'community.visible': { icon: '•', label: 'Visible', tone: 'success' },
  'community.closed': { icon: '/', label: 'Closed', tone: 'neutral' },
  'community.expired': { icon: '◷', label: 'Expired', tone: 'neutral' },
  'community_group.active': { icon: '✓', label: 'Active', tone: 'success' },
  'community_group.archived': { icon: '/', label: 'Archived', tone: 'neutral' },
  'society.trial': { icon: '•', label: 'Trial', tone: 'info' },
  'society.active': { icon: '✓', label: 'Active', tone: 'success' },
  'society.suspended': { icon: '!', label: 'Suspended', tone: 'danger' },
  'society.archived': { icon: '/', label: 'Archived', tone: 'neutral' },
  'error_log.open': { icon: '!', label: 'Open', tone: 'danger' },
  'error_log.resolved': { icon: '✓', label: 'Resolved', tone: 'success' },
  'error_log.ignored': { icon: '/', label: 'Ignored', tone: 'neutral' },
  'job.queued': { icon: '◷', label: 'Queued', tone: 'neutral' },
  'job.running': { icon: '↻', label: 'Running', tone: 'info' },
  'job.succeeded': { icon: '✓', label: 'Succeeded', tone: 'success' },
  'job.partial': { icon: '!', label: 'Partial', tone: 'warning' },
  'job.failed': { icon: '×', label: 'Failed', tone: 'danger' },
  'module.on': { icon: '✓', label: 'On', tone: 'success' },
  'module.off': { icon: '/', label: 'Off', tone: 'neutral' },
  'severity.critical': { icon: '!', label: 'Critical', tone: 'danger' },
  'severity.error': { icon: '×', label: 'Error', tone: 'danger' },
  'severity.warning': { icon: '!', label: 'Warning', tone: 'warning' },
  'severity.info': { icon: 'i', label: 'Info', tone: 'info' },
  'contract.terminated': { icon: '/', label: 'Terminated', tone: 'neutral' },
  'work_order.issued': { icon: '•', label: 'Issued', tone: 'info' },
  'work_order.in_progress': {
    icon: '◐',
    label: 'In Progress',
    tone: 'info',
  },
  'work_order.completed': { icon: '✓', label: 'Completed', tone: 'success' },
  'work_order.cancelled': { icon: '/', label: 'Cancelled', tone: 'neutral' },
  'vendor_bill.pending': { icon: '◷', label: 'Pending', tone: 'warning' },
  'vendor_bill.partly_paid': {
    icon: '◐',
    label: 'Partly Paid',
    tone: 'warning',
  },
  'vendor_bill.paid': { icon: '✓', label: 'Paid', tone: 'success' },
  'vendor_bill.cancelled': { icon: '/', label: 'Cancelled', tone: 'neutral' },
  'vendor_bill.due_soon': { icon: '◷', label: 'Due Soon', tone: 'warning' },
  'vendor_bill.overdue': { icon: '!', label: 'Overdue', tone: 'danger' },
  'action_task.done': { icon: '✓', label: 'Done', tone: 'success' },
  'action_task.overdue': { icon: '!', label: 'Overdue', tone: 'danger' },
  'action_task.upcoming': { icon: '◷', label: 'Upcoming', tone: 'neutral' },
  'action_task.on_track': { icon: '→', label: 'On Track', tone: 'info' },
  'profile_field.filled': { icon: '✓', label: 'Filled', tone: 'success' },
  'profile_field.missing': { icon: '!', label: 'Missing', tone: 'warning' },
  'profile_field.optional': { icon: '•', label: 'Optional', tone: 'neutral' },
  'profile_field.not_applicable': {
    icon: '/',
    label: 'Not Applicable',
    tone: 'neutral',
  },
  'expense_budget.draft': { icon: '✎', label: 'Draft', tone: 'neutral' },
  'expense_budget.approved': {
    icon: '✓',
    label: 'Approved',
    tone: 'success',
  },
  'expense_budget.on_track': {
    icon: '✓',
    label: 'On Track',
    tone: 'success',
  },
  'expense_budget.watch': {
    icon: '!',
    label: 'Watch',
    tone: 'warning',
  },
  'expense_budget.over_plan': {
    icon: '!',
    label: 'Over Plan',
    tone: 'danger',
  },
  'fund_reconciliation.reconciled': {
    icon: '✓',
    label: 'Reconciled',
    tone: 'success',
  },
  'fund_reconciliation.needs_review': {
    icon: '!',
    label: 'Needs Review',
    tone: 'warning',
  },
  'fund_target.negative_balance': {
    icon: '!',
    label: 'Negative Balance',
    tone: 'danger',
  },
  'fund_target.below_target': {
    icon: '↓',
    label: 'Below Target',
    tone: 'warning',
  },
  'fund_target.target_met': {
    icon: '✓',
    label: 'Target Met',
    tone: 'success',
  },
  'fund_target.behind_schedule': {
    icon: '!',
    label: 'Behind Schedule',
    tone: 'danger',
  },
} as const satisfies Record<string, StatusDefinition>;

export type ProductStatus = keyof typeof statusMap;

const toneClasses: Record<StatusTone, string> = {
  success: 'bg-success-tint text-success',
  warning: 'bg-warning-tint text-warning',
  danger: 'bg-danger-tint text-danger',
  neutral: 'bg-neutral-tint text-neutral',
  info: 'bg-info-tint text-info',
};

type StatusChipProps = {
  status: ProductStatus;
  detail?: string;
};

type ChipProps = {
  children: ReactNode;
  tone?: StatusTone;
};

export function Chip({ children, tone = 'neutral' }: ChipProps) {
  return (
    <span
      className={`inline-flex min-h-6 items-center rounded-sm px-space-2 text-micro font-semibold ${toneClasses[tone]}`}
    >
      {children}
    </span>
  );
}

function useStatusLabel(status: ProductStatus) {
  const { translate } = useUiTranslator();
  const { label } = statusMap[status];
  const statusArea = status.slice(0, status.indexOf('.'));
  return statusArea === 'society' ||
    statusArea === 'error_log' ||
    statusArea === 'job' ||
    statusArea === 'severity'
    ? label
    : translate(label);
}

export function StatusOption({
  status,
  value,
}: {
  status: ProductStatus;
  value: string;
}) {
  const label = useStatusLabel(status);
  return <option value={value}>{label}</option>;
}

export function StatusChip({ status, detail }: StatusChipProps) {
  const { icon, tone } = statusMap[status];
  const label = useStatusLabel(status);

  return (
    <span
      className={`inline-flex min-h-6 items-center gap-space-1 rounded-sm px-space-2 text-micro ${toneClasses[tone]}`}
    >
      <span aria-hidden="true">{icon}</span>
      {label}
      {detail ? ` · ${detail}` : null}
    </span>
  );
}
