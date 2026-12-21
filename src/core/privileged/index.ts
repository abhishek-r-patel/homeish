// Expose narrow privileged operations without exposing the service-role client.
export { ensureAuthUserForSignIn, hasSignInAccess } from './auth-invitations';
export {
  finishAuthCodeAttempt,
  reserveAuthCodeAttempt,
  startAuthCodeChallenge,
  type AuthCodeAttemptReservation,
  type AuthCodeAttemptStatus,
} from './auth-code-challenges';
export {
  writeAuditLog,
  writeErrorLog,
  type AuditLogWrite,
  type ErrorLogWrite,
} from './log-writers';
export { consumeRateLimitKey } from './rate-limit-writer';
export {
  isRegistrationCodeActive,
  lookupRegistrationSociety,
} from './registration';
export { lookupSocietyHost, type SocietyHostRecord } from './society-hosts';
export { checkDailyJobHealth, checkDatabaseHealth } from './health-check';
export {
  claimDailyJobRun,
  completeDailyJobRun,
  listDailyJobSocieties,
} from './daily-jobs';
export { sendTransactionalEmail } from './transactional-email';
export {
  checkInPreApprovedVisitorPrivileged,
  checkInVisitorPrivileged,
  checkOutVisitorPrivileged,
  createVisitorEntryPrivileged,
  overrideVisitorPrivileged,
  runVisitorExpirationPrivileged,
  validateVisitorCodePrivileged,
} from './visitor';
export {
  collectDeliveryAsGuardPrivileged,
  createDeliveryEntryPrivileged,
  overrideDeliveryPrivileged,
  downloadDeliveryDamagePrivileged,
  issueDeliveryDamageUploadPrivileged,
  runDeliveryCustodyPrivileged,
  verifyDeliveryDamageUploadPrivileged,
  completeDeliveryDamageRetention,
  listDeliveryDamageRetentionFiles,
  runDeliveryCustodyDailyTaskPrivileged,
  runDeliveryRetentionPrivileged,
} from './delivery';
export {
  runBillingDailyTaskPrivileged,
  sendBillingReceiptEmailPrivileged,
  type BillingDailyTask,
  type BillingReceiptEmail,
} from './billing';
export { runBillingEmailJobsPrivileged } from './billing-email';
export {
  runComplianceRemindersPrivileged,
  runDataCleanupPrivileged,
  runOfficialCaseRemindersPrivileged,
} from './compliance';
export { runRetentionPrivileged } from './retention';
export {
  deliverSupportTicketPrivileged,
  prepareSupportErasurePrivileged,
  refreshSupportTicketPrivileged,
  runSupportDailyTaskPrivileged,
} from './support';
export { runUserErasurePrivileged } from './user-erasure';
export {
  runServiceRequestAutoClosePrivileged,
  runServiceRequestEscalationPrivileged,
  runServiceRequestRepairRemindersPrivileged,
} from './service-requests';
export { runInventoryRemindersPrivileged } from './housekeeping';
export type { TransactionalEmail } from '../notifications/email';
export { runAmcRemindersPrivileged } from './amc';
export { runVendorContractRemindersPrivileged } from './vendor';
export {
  attestTenancyCertificatePrivileged,
  attestTenancyNocPrivileged,
  runTenancyRemindersPrivileged,
  runTenancyTransitionRemindersPrivileged,
} from './tenancy';
export { runPollReconcilePrivileged, runPollRetentionPrivileged } from './poll';
export { runMeetingActionRemindersPrivileged } from './meeting';
export { downloadDutyProofPrivileged } from './duty-files';
export { runDutiesDailyTaskPrivileged } from './duties';
export { sendNotificationPushesForRequest } from './notification-delivery';
export { runStaffFollowupDailyTaskPrivileged } from './staff-followup';
export { runCommitteeFollowupDailyTaskPrivileged } from './committee';
export { runEventRemindersPrivileged } from './event';
export { runMeteringSeasonalRemindersPrivileged } from './metering';
export {
  runGateRetentionPrivileged,
  runGateWeeklySummaryPrivileged,
} from './gate-activity';
export { runDirectoryFollowupsPrivileged } from './directory';
export { runAwayDailyPrivileged } from './away';
export {
  runPrivacyFollowupsPrivileged,
  runStorageInventoryPrivileged,
} from './storage-inventory';
export {
  runNoticeAcknowledgementFollowupPrivileged,
  runNoticeScheduledPublishPrivileged,
} from './communication';
export { runDocumentExpiryRemindersPrivileged } from './document';
export {
  runMajorWorksAuditRemindersPrivileged,
  runMajorWorksRetentionPrivileged,
} from './major-works';
