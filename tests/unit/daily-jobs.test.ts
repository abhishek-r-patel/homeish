// Verify daily job period keys, task isolation, and run-key idempotency.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  logUnexpectedError: vi.fn(),
  listDailyJobSocieties: vi.fn(),
  claimDailyJobRun: vi.fn(),
  completeDailyJobRun: vi.fn(),
  runBillingDailyTaskPrivileged: vi.fn(),
  runBillingEmailJobsPrivileged: vi.fn(),
  runComplianceRemindersPrivileged: vi.fn(),
  runDataCleanupPrivileged: vi.fn(),
  runOfficialCaseRemindersPrivileged: vi.fn(),
  runRetentionPrivileged: vi.fn(),
  runVisitorExpirationPrivileged: vi.fn(),
  runServiceRequestAutoClosePrivileged: vi.fn(),
  runServiceRequestEscalationPrivileged: vi.fn(),
  runServiceRequestRepairRemindersPrivileged: vi.fn(),
  runInventoryRemindersPrivileged: vi.fn(),
  runAmcRemindersPrivileged: vi.fn(),
  runVendorContractRemindersPrivileged: vi.fn(),
  runTenancyRemindersPrivileged: vi.fn(),
  runTenancyTransitionRemindersPrivileged: vi.fn(),
  runPollReconcilePrivileged: vi.fn(),
  runPollRetentionPrivileged: vi.fn(),
  runMeetingActionRemindersPrivileged: vi.fn(),
  runEventRemindersPrivileged: vi.fn(),
  runMeteringSeasonalRemindersPrivileged: vi.fn(),
  runPrivacyFollowupsPrivileged: vi.fn(),
  runStorageInventoryPrivileged: vi.fn(),
  runGateRetentionPrivileged: vi.fn(),
  runGateWeeklySummaryPrivileged: vi.fn(),
  runDirectoryFollowupsPrivileged: vi.fn(),
  runAwayDailyPrivileged: vi.fn(),
  runNoticeScheduledPublishPrivileged: vi.fn(),
  runDocumentExpiryRemindersPrivileged: vi.fn(),
  runSupportDailyTaskPrivileged: vi.fn(),
  runDutiesDailyTaskPrivileged: vi.fn(),
  runDeliveryCustodyDailyTaskPrivileged: vi.fn(),
  runCommitteeFollowupDailyTaskPrivileged: vi.fn(),
}));

vi.mock('../../src/core/logging/error-logger', () => ({
  logUnexpectedError: mocks.logUnexpectedError,
}));
vi.mock('../../src/core/privileged', () => ({
  listDailyJobSocieties: mocks.listDailyJobSocieties,
  claimDailyJobRun: mocks.claimDailyJobRun,
  completeDailyJobRun: mocks.completeDailyJobRun,
  runBillingDailyTaskPrivileged: mocks.runBillingDailyTaskPrivileged,
  runBillingEmailJobsPrivileged: mocks.runBillingEmailJobsPrivileged,
  runComplianceRemindersPrivileged: mocks.runComplianceRemindersPrivileged,
  runDataCleanupPrivileged: mocks.runDataCleanupPrivileged,
  runOfficialCaseRemindersPrivileged: mocks.runOfficialCaseRemindersPrivileged,
  runRetentionPrivileged: mocks.runRetentionPrivileged,
  runVisitorExpirationPrivileged: mocks.runVisitorExpirationPrivileged,
  runServiceRequestAutoClosePrivileged:
    mocks.runServiceRequestAutoClosePrivileged,
  runServiceRequestEscalationPrivileged:
    mocks.runServiceRequestEscalationPrivileged,
  runServiceRequestRepairRemindersPrivileged:
    mocks.runServiceRequestRepairRemindersPrivileged,
  runInventoryRemindersPrivileged: mocks.runInventoryRemindersPrivileged,
  runAmcRemindersPrivileged: mocks.runAmcRemindersPrivileged,
  runVendorContractRemindersPrivileged:
    mocks.runVendorContractRemindersPrivileged,
  runTenancyRemindersPrivileged: mocks.runTenancyRemindersPrivileged,
  runTenancyTransitionRemindersPrivileged:
    mocks.runTenancyTransitionRemindersPrivileged,
  runPollReconcilePrivileged: mocks.runPollReconcilePrivileged,
  runPollRetentionPrivileged: mocks.runPollRetentionPrivileged,
  runMeetingActionRemindersPrivileged:
    mocks.runMeetingActionRemindersPrivileged,
  runEventRemindersPrivileged: mocks.runEventRemindersPrivileged,
  runMeteringSeasonalRemindersPrivileged:
    mocks.runMeteringSeasonalRemindersPrivileged,
  runPrivacyFollowupsPrivileged: mocks.runPrivacyFollowupsPrivileged,
  runStorageInventoryPrivileged: mocks.runStorageInventoryPrivileged,
  runGateRetentionPrivileged: mocks.runGateRetentionPrivileged,
  runGateWeeklySummaryPrivileged: mocks.runGateWeeklySummaryPrivileged,
  runDirectoryFollowupsPrivileged: mocks.runDirectoryFollowupsPrivileged,
  runAwayDailyPrivileged: mocks.runAwayDailyPrivileged,
  runNoticeScheduledPublishPrivileged:
    mocks.runNoticeScheduledPublishPrivileged,
  runDocumentExpiryRemindersPrivileged:
    mocks.runDocumentExpiryRemindersPrivileged,
  runSupportDailyTaskPrivileged: mocks.runSupportDailyTaskPrivileged,
  runDutiesDailyTaskPrivileged: mocks.runDutiesDailyTaskPrivileged,
  runDeliveryCustodyDailyTaskPrivileged:
    mocks.runDeliveryCustodyDailyTaskPrivileged,
  runCommitteeFollowupDailyTaskPrivileged:
    mocks.runCommitteeFollowupDailyTaskPrivileged,
}));

import {
  dailyJobTasks,
  dailyPeriodKey,
  runDailyJobs,
} from '../../src/core/jobs/daily';

describe('daily jobs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.logUnexpectedError.mockResolvedValue('ERR-1234567890');
    mocks.listDailyJobSocieties.mockResolvedValue([
      { id: 'society-1' },
      { id: 'society-2' },
    ]);
    mocks.claimDailyJobRun.mockResolvedValue(true);
    mocks.completeDailyJobRun.mockResolvedValue(undefined);
  });

  it('uses the society operating day in IST', () => {
    expect(dailyPeriodKey(new Date('2026-11-09T18:31:00.000Z'))).toBe(
      '2026-11-10',
    );
    expect(dailyPeriodKey(new Date('2026-11-10T18:29:00.000Z'))).toBe(
      '2026-11-10',
    );
  });

  it('runs aggregate storage only on the first day of a month', async () => {
    const task = dailyJobTasks.find(({ name }) => name === 'storage.inventory');
    if (!task || task.scope !== 'global') {
      throw new Error('Missing global storage inventory task.');
    }
    await task.run('2026-11-10');
    await task.run('2026-12-01');
    expect(mocks.runStorageInventoryPrivileged).toHaveBeenCalledTimes(1);
    expect(mocks.runStorageInventoryPrivileged).toHaveBeenCalledWith(
      '2026-12-01',
    );
  });

  it('supports an empty task registry without querying the database', async () => {
    await expect(runDailyJobs({ tasks: [] })).resolves.toEqual([]);
    expect(mocks.listDailyJobSocieties).not.toHaveBeenCalled();
  });

  it('does no work when a task is called again with the same day key', async () => {
    mocks.claimDailyJobRun
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(false);
    const run = vi.fn().mockResolvedValue(undefined);

    const options = {
      now: new Date('2026-11-10T00:00:00.000Z'),
      tasks: [{ name: 'core.reminders', run }],
    };
    await expect(runDailyJobs(options)).resolves.toEqual([
      { job: 'core.reminders', succeeded: 2, skipped: 0, failed: 0 },
    ]);
    await expect(runDailyJobs(options)).resolves.toEqual([
      { job: 'core.reminders', succeeded: 0, skipped: 2, failed: 0 },
    ]);

    expect(mocks.claimDailyJobRun).toHaveBeenNthCalledWith(
      1,
      'society-1',
      'core.reminders',
      '2026-11-10',
    );
    expect(run).toHaveBeenCalledTimes(2);
    expect(mocks.claimDailyJobRun).toHaveBeenCalledTimes(4);
    expect(mocks.completeDailyJobRun).toHaveBeenCalledTimes(2);
  });

  it('continues other societies and tasks after a task failure', async () => {
    mocks.claimDailyJobRun.mockResolvedValue(true);
    const failure = new Error('task failed');
    const firstTask = vi
      .fn()
      .mockRejectedValueOnce(failure)
      .mockResolvedValue(undefined);
    const secondTask = vi.fn().mockResolvedValue(undefined);

    await expect(
      runDailyJobs({
        tasks: [
          { name: 'core.first', run: firstTask },
          { name: 'core.second', run: secondTask },
        ],
      }),
    ).resolves.toEqual([
      { job: 'core.first', succeeded: 1, skipped: 0, failed: 1 },
      { job: 'core.second', succeeded: 2, skipped: 0, failed: 0 },
    ]);

    expect(firstTask).toHaveBeenCalledTimes(2);
    expect(secondTask).toHaveBeenCalledTimes(2);
    expect(mocks.logUnexpectedError).toHaveBeenCalledTimes(1);
    expect(mocks.logUnexpectedError).toHaveBeenCalledWith(
      failure,
      expect.objectContaining({ severity: 'critical' }),
    );
    expect(mocks.completeDailyJobRun).toHaveBeenCalledTimes(3);
  });

  it('marks a failed global task as critical', async () => {
    const failure = new Error('retention failed');
    const run = vi.fn().mockRejectedValue(failure);

    await expect(
      runDailyJobs({
        tasks: [{ name: 'housekeeping.retention', scope: 'global', run }],
      }),
    ).resolves.toEqual([
      { job: 'housekeeping.retention', succeeded: 0, skipped: 0, failed: 1 },
    ]);

    expect(mocks.logUnexpectedError).toHaveBeenCalledWith(
      failure,
      expect.objectContaining({ severity: 'critical' }),
    );
  });

  it('runs global tasks once and uses the first society for run-key idempotency', async () => {
    const run = vi.fn().mockResolvedValue(undefined);
    await expect(
      runDailyJobs({
        now: new Date('2026-11-10T00:00:00.000Z'),
        tasks: [{ name: 'housekeeping.retention', scope: 'global', run }],
      }),
    ).resolves.toEqual([
      { job: 'housekeeping.retention', succeeded: 1, skipped: 0, failed: 0 },
    ]);

    expect(mocks.claimDailyJobRun).toHaveBeenCalledOnce();
    expect(mocks.claimDailyJobRun).toHaveBeenCalledWith(
      'society-1',
      'housekeeping.retention',
      '2026-11-10',
    );
    expect(run).toHaveBeenCalledOnce();
    expect(mocks.completeDailyJobRun).toHaveBeenCalledWith(
      'society-1',
      'housekeeping.retention',
      '2026-11-10',
    );
  });

  it('runs idempotent global retention even when there are no active societies', async () => {
    mocks.listDailyJobSocieties.mockResolvedValue([]);
    const run = vi.fn().mockResolvedValue(undefined);
    await expect(
      runDailyJobs({
        tasks: [{ name: 'housekeeping.retention', scope: 'global', run }],
      }),
    ).resolves.toEqual([
      { job: 'housekeeping.retention', succeeded: 1, skipped: 0, failed: 0 },
    ]);

    expect(mocks.claimDailyJobRun).not.toHaveBeenCalled();
    expect(run).toHaveBeenCalledOnce();
    expect(mocks.completeDailyJobRun).not.toHaveBeenCalled();
  });

  it('registers billing work before service request auto-close', async () => {
    mocks.claimDailyJobRun.mockResolvedValue(true);
    mocks.runBillingDailyTaskPrivileged.mockResolvedValue(undefined);
    expect(dailyJobTasks.map(({ name }) => name)).toEqual([
      'core.committee_followups',
      'staff.followup',
      'delivery.custody',
      'core.duties',
      'billing.late_fees',
      'billing.interest',
      'billing.reminders',
      'billing.stale_payments',
      'billing.cheque_follow_up',
      'billing.bill_email',
      'compliance.reminders',
      'document.case_reminders',
      'data_cleanup',
      'visitor.expire',
      'service_request.auto_close',
      'service_request.escalate',
      'service_request.repair_reminders',
      'housekeeping.low_stock',
      'amc.reminders',
      'vendor.contract_reminders',
      'tenancy.reminders',
      'tenancy.transition_followups',
      'document.expiry_reminders',
      'major_works.audit_reminders',
      'major_works.retention',
      'poll.reconcile',
      'meeting.action_reminders',
      'event.reminders',
      'metering.seasonal_followups',
      'core.privacy_followups',
      'gate.weekly_summary',
      'directory.followups',
      'notice.scheduled_publish',
      'notice.acknowledgement_followup',
      'support.tickets',
      'poll.retention',
      'housekeeping.retention',
      'storage.inventory',
      'gate.retention',
      'away.daily',
    ]);

    await runDailyJobs({ now: new Date('2026-11-10T00:00:00.000Z') });

    expect(mocks.runBillingDailyTaskPrivileged.mock.calls).toEqual([
      ['billing.late_fees', 'society-1', '2026-11-10'],
      ['billing.late_fees', 'society-2', '2026-11-10'],
      ['billing.interest', 'society-1', '2026-11-10'],
      ['billing.interest', 'society-2', '2026-11-10'],
      ['billing.reminders', 'society-1', '2026-11-10'],
      ['billing.reminders', 'society-2', '2026-11-10'],
      ['billing.stale_payments', 'society-1', '2026-11-10'],
      ['billing.stale_payments', 'society-2', '2026-11-10'],
      ['billing.cheque_follow_up', 'society-1', '2026-11-10'],
      ['billing.cheque_follow_up', 'society-2', '2026-11-10'],
    ]);
    expect(mocks.runServiceRequestAutoClosePrivileged.mock.calls).toEqual([
      ['society-1', '2026-11-10'],
      ['society-2', '2026-11-10'],
    ]);
    expect(mocks.runServiceRequestEscalationPrivileged.mock.calls).toEqual([
      ['society-1', '2026-11-10'],
      ['society-2', '2026-11-10'],
    ]);
    expect(mocks.runServiceRequestRepairRemindersPrivileged.mock.calls).toEqual(
      [
        ['society-1', '2026-11-10'],
        ['society-2', '2026-11-10'],
      ],
    );
    expect(mocks.runVisitorExpirationPrivileged.mock.calls).toEqual([
      ['society-1'],
      ['society-2'],
    ]);
    expect(mocks.runRetentionPrivileged).toHaveBeenCalledWith('2026-11-10');
    expect(mocks.runInventoryRemindersPrivileged.mock.calls).toEqual([
      ['society-1'],
      ['society-2'],
    ]);
    expect(mocks.runAmcRemindersPrivileged.mock.calls).toEqual([
      ['society-1'],
      ['society-2'],
    ]);
    expect(mocks.runVendorContractRemindersPrivileged.mock.calls).toEqual([
      ['society-1'],
      ['society-2'],
    ]);
    expect(mocks.runTenancyRemindersPrivileged.mock.calls).toEqual([
      ['society-1'],
      ['society-2'],
    ]);
    expect(mocks.runTenancyTransitionRemindersPrivileged.mock.calls).toEqual([
      ['society-1'],
      ['society-2'],
    ]);
    expect(mocks.runPollReconcilePrivileged.mock.calls).toEqual([
      ['society-1'],
      ['society-2'],
    ]);
    expect(mocks.runPollRetentionPrivileged).toHaveBeenCalledOnce();
    expect(mocks.runMeetingActionRemindersPrivileged.mock.calls).toEqual([
      ['society-1'],
      ['society-2'],
    ]);
    expect(mocks.runEventRemindersPrivileged.mock.calls).toEqual([
      ['society-1'],
      ['society-2'],
    ]);
    expect(mocks.runNoticeScheduledPublishPrivileged.mock.calls).toEqual([
      ['society-1', '2026-11-10'],
      ['society-2', '2026-11-10'],
    ]);
  });
});
