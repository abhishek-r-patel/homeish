// Run registered daily work per society or globally for the IST calendar day.
import { logUnexpectedError } from '../logging/error-logger';
import {
  claimDailyJobRun,
  completeDailyJobRun,
  listDailyJobSocieties,
  runBillingDailyTaskPrivileged,
  runBillingEmailJobsPrivileged,
  runComplianceRemindersPrivileged,
  runDataCleanupPrivileged,
  runOfficialCaseRemindersPrivileged,
  runRetentionPrivileged,
  runServiceRequestAutoClosePrivileged,
  runServiceRequestEscalationPrivileged,
  runServiceRequestRepairRemindersPrivileged,
  runVisitorExpirationPrivileged,
  runInventoryRemindersPrivileged,
  runAmcRemindersPrivileged,
  runVendorContractRemindersPrivileged,
  runTenancyRemindersPrivileged,
  runTenancyTransitionRemindersPrivileged,
  runPollReconcilePrivileged,
  runPollRetentionPrivileged,
  runMeetingActionRemindersPrivileged,
  runEventRemindersPrivileged,
  runMeteringSeasonalRemindersPrivileged,
  runGateRetentionPrivileged,
  runGateWeeklySummaryPrivileged,
  runDirectoryFollowupsPrivileged,
  runAwayDailyPrivileged,
  runPrivacyFollowupsPrivileged,
  runStorageInventoryPrivileged,
  runNoticeScheduledPublishPrivileged,
  runNoticeAcknowledgementFollowupPrivileged,
  runDocumentExpiryRemindersPrivileged,
  runMajorWorksAuditRemindersPrivileged,
  runMajorWorksRetentionPrivileged,
  runSupportDailyTaskPrivileged,
  runDutiesDailyTaskPrivileged,
  runStaffFollowupDailyTaskPrivileged,
  runCommitteeFollowupDailyTaskPrivileged,
  runDeliveryCustodyDailyTaskPrivileged,
  type BillingDailyTask,
} from '../privileged';
import { createRequestId } from '../errors';

export interface DailySocietyJobTask {
  name: string;
  scope?: 'society';
  run: (societyId: string, periodKey: string) => Promise<void>;
}

export interface DailyGlobalJobTask {
  name: string;
  scope: 'global';
  run: (periodKey: string) => Promise<void>;
}

export type DailyJobTask = DailySocietyJobTask | DailyGlobalJobTask;

export interface DailyJobCount {
  job: string;
  succeeded: number;
  skipped: number;
  failed: number;
}

function billingTask(name: BillingDailyTask): DailySocietyJobTask {
  return {
    name,
    run: async (societyId: string, periodKey: string) => {
      await runBillingDailyTaskPrivileged(name, societyId, periodKey);
    },
  };
}

// Late fees run before reminders so reminder totals include the new charge.
export const dailyJobTasks: readonly DailyJobTask[] = [
  {
    name: 'core.committee_followups',
    run: async (societyId, periodKey) => {
      await runCommitteeFollowupDailyTaskPrivileged(societyId, periodKey);
    },
  },
  {
    name: 'staff.followup',
    run: async (societyId, periodKey) => {
      await runStaffFollowupDailyTaskPrivileged(societyId, periodKey);
    },
  },
  {
    name: 'delivery.custody',
    run: async (societyId, periodKey) => {
      await runDeliveryCustodyDailyTaskPrivileged(societyId, periodKey);
    },
  },
  {
    name: 'core.duties',
    run: async (societyId, periodKey) => {
      await runDutiesDailyTaskPrivileged(societyId, periodKey);
    },
  },
  billingTask('billing.late_fees'),
  billingTask('billing.interest'),
  billingTask('billing.reminders'),
  billingTask('billing.stale_payments'),
  billingTask('billing.cheque_follow_up'),
  {
    name: 'billing.bill_email',
    run: async (societyId) => {
      await runBillingEmailJobsPrivileged(societyId);
    },
  },
  {
    name: 'compliance.reminders',
    run: async (societyId, periodKey) => {
      await runComplianceRemindersPrivileged(societyId, periodKey);
    },
  },
  {
    name: 'document.case_reminders',
    run: async (societyId, periodKey) => {
      await runOfficialCaseRemindersPrivileged(societyId, periodKey);
    },
  },
  {
    name: 'data_cleanup',
    run: async (societyId, periodKey) => {
      await runDataCleanupPrivileged(societyId, periodKey);
    },
  },
  {
    name: 'visitor.expire',
    run: async (societyId: string) => {
      await runVisitorExpirationPrivileged(societyId);
    },
  },
  {
    name: 'service_request.auto_close',
    run: async (societyId: string, periodKey: string) => {
      await runServiceRequestAutoClosePrivileged(societyId, periodKey);
    },
  },
  {
    name: 'service_request.escalate',
    run: async (societyId: string, periodKey: string) => {
      await runServiceRequestEscalationPrivileged(societyId, periodKey);
    },
  },
  {
    name: 'service_request.repair_reminders',
    run: async (societyId: string, periodKey: string) => {
      await runServiceRequestRepairRemindersPrivileged(societyId, periodKey);
    },
  },
  {
    name: 'housekeeping.low_stock',
    run: async (societyId: string) => {
      await runInventoryRemindersPrivileged(societyId);
    },
  },
  {
    name: 'amc.reminders',
    run: async (societyId: string) => {
      await runAmcRemindersPrivileged(societyId);
    },
  },
  {
    name: 'vendor.contract_reminders',
    run: async (societyId: string) => {
      await runVendorContractRemindersPrivileged(societyId);
    },
  },
  {
    name: 'tenancy.reminders',
    run: async (societyId: string) => {
      await runTenancyRemindersPrivileged(societyId);
    },
  },
  {
    name: 'tenancy.transition_followups',
    run: async (societyId: string) => {
      await runTenancyTransitionRemindersPrivileged(societyId);
    },
  },
  {
    name: 'document.expiry_reminders',
    run: async (societyId: string) => {
      await runDocumentExpiryRemindersPrivileged(societyId);
    },
  },
  {
    name: 'major_works.audit_reminders',
    run: async (societyId: string) => {
      await runMajorWorksAuditRemindersPrivileged(societyId);
    },
  },
  {
    name: 'major_works.retention',
    run: async (societyId: string, periodKey: string) => {
      await runMajorWorksRetentionPrivileged(societyId, periodKey);
    },
  },
  {
    name: 'poll.reconcile',
    run: async (societyId: string) => {
      await runPollReconcilePrivileged(societyId);
    },
  },
  {
    name: 'meeting.action_reminders',
    run: async (societyId: string) => {
      await runMeetingActionRemindersPrivileged(societyId);
    },
  },
  {
    name: 'event.reminders',
    run: async (societyId: string) => {
      await runEventRemindersPrivileged(societyId);
    },
  },
  {
    name: 'metering.seasonal_followups',
    run: async (societyId, periodKey) => {
      await runMeteringSeasonalRemindersPrivileged(societyId, periodKey);
    },
  },
  {
    name: 'core.privacy_followups',
    run: async (societyId, periodKey) => {
      await runPrivacyFollowupsPrivileged(societyId, periodKey);
    },
  },
  {
    name: 'gate.weekly_summary',
    run: async (societyId, periodKey) => {
      await runGateWeeklySummaryPrivileged(societyId, periodKey);
    },
  },
  {
    name: 'directory.followups',
    run: async (societyId, periodKey) => {
      await runDirectoryFollowupsPrivileged(societyId, periodKey);
    },
  },
  {
    name: 'notice.scheduled_publish',
    run: async (societyId: string, periodKey: string) => {
      await runNoticeScheduledPublishPrivileged(societyId, periodKey);
    },
  },
  {
    name: 'notice.acknowledgement_followup',
    run: async (societyId, periodKey) => {
      await runNoticeAcknowledgementFollowupPrivileged(societyId, periodKey);
    },
  },
  {
    name: 'support.tickets',
    scope: 'global',
    run: async (periodKey) => {
      await runSupportDailyTaskPrivileged(periodKey);
    },
  },
  {
    name: 'poll.retention',
    scope: 'global',
    run: async () => {
      await runPollRetentionPrivileged();
    },
  },
  {
    name: 'housekeeping.retention',
    scope: 'global',
    run: async (periodKey) => {
      await runRetentionPrivileged(periodKey);
    },
  },
  {
    name: 'storage.inventory',
    scope: 'global',
    run: async (periodKey) => {
      if (periodKey.endsWith('-01')) {
        await runStorageInventoryPrivileged(periodKey);
      }
    },
  },
  {
    name: 'gate.retention',
    scope: 'global',
    run: async (periodKey) => {
      await runGateRetentionPrivileged(periodKey);
    },
  },
  {
    name: 'away.daily',
    scope: 'global',
    run: async (periodKey) => {
      await runAwayDailyPrivileged(periodKey);
    },
  },
];

export function dailyPeriodKey(now: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const values = Object.fromEntries(
    parts.map(({ type, value }) => [type, value]),
  );
  return `${values.year}-${values.month}-${values.day}`;
}

export async function runDailyJobs(
  options: {
    tasks?: readonly DailyJobTask[];
    now?: Date;
    requestId?: string;
  } = {},
): Promise<DailyJobCount[]> {
  const tasks = options.tasks ?? dailyJobTasks;
  if (tasks.length === 0) return [];

  const societies = await listDailyJobSocieties();
  const periodKey = dailyPeriodKey(options.now ?? new Date());
  const requestId = options.requestId ?? createRequestId();
  const counts: DailyJobCount[] = [];

  for (const task of tasks) {
    const count: DailyJobCount = {
      job: task.name,
      succeeded: 0,
      skipped: 0,
      failed: 0,
    };
    if (task.scope === 'global') {
      try {
        const keySociety = societies[0];
        if (
          keySociety &&
          !(await claimDailyJobRun(keySociety.id, task.name, periodKey))
        ) {
          count.skipped = 1;
          counts.push(count);
          continue;
        }

        await task.run(periodKey);
        if (keySociety) {
          await completeDailyJobRun(keySociety.id, task.name, periodKey);
        }
        count.succeeded = 1;
      } catch (error) {
        count.failed = 1;
        await logUnexpectedError(error, {
          requestId,
          route: '/api/jobs/daily',
          source: 'job',
          severity: 'critical',
          moduleKey: task.name.split('.')[0],
        }).catch(() => {
          console.error('Homeish daily job failure could not be logged.', {
            requestId,
            job: task.name,
          });
        });
      }
      counts.push(count);
      continue;
    }

    for (const society of societies) {
      try {
        const claimed = await claimDailyJobRun(
          society.id,
          task.name,
          periodKey,
        );
        if (!claimed) {
          count.skipped += 1;
          continue;
        }

        await task.run(society.id, periodKey);
        await completeDailyJobRun(society.id, task.name, periodKey);
        count.succeeded += 1;
      } catch (error) {
        count.failed += 1;
        await logUnexpectedError(error, {
          requestId,
          route: '/api/jobs/daily',
          source: 'job',
          severity: 'critical',
          societyId: society.id,
          moduleKey: task.name.split('.')[0],
        }).catch(() => {
          console.error('Homeish daily job failure could not be logged.', {
            requestId,
            job: task.name,
          });
        });
      }
    }
    counts.push(count);
  }

  return counts;
}
