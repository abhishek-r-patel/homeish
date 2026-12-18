// Authorize P78C close checks, immutable reviews and deliberate resident release.
import 'server-only';
import { z } from 'zod';
import { callModuleRpc, parseModuleInput } from '@/core/db/validated-rpc';
import { AppError, createRequestId } from '@/core/errors';
import { authorizeRequest } from '@/core/permissions/authorize';
import { buildRequestContext } from '@/core/tenancy/request-context';
import {
  expenseCloseChecksSchema,
  expenseCloseReviewsSchema,
  expenseCloseReviewSchema,
  expenseMonthReviewInputSchema,
  expenseResidentReviewSchema,
  expenseReviewPublishInputSchema,
  expenseReviewReleasesSchema,
  expenseReviewWithdrawInputSchema,
  expenseYearReviewInputSchema,
} from '@/modules/expense/schemas/close-review';
import { expenseContext, expenseSocietyName } from './operation-context';

export async function getExpenseCloseChecks(month: unknown) {
  const { context, societyId } = await expenseContext('read');
  const parsed = parseModuleInput(z.iso.date(), month);
  return callModuleRpc(
    context,
    'expense_close_checks',
    { p_society_id: societyId, p_month: parsed },
    expenseCloseChecksSchema,
    'Could not load the close checks.',
  );
}

export async function getExpenseCloseReviewHistory() {
  const { context, societyId } = await expenseContext('read');
  return callModuleRpc(
    context,
    'expense_close_review_history',
    { p_society_id: societyId, p_period_start: null },
    expenseCloseReviewsSchema,
    'Could not load the close review history.',
  );
}

export async function createExpenseMonthReview(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const value = parseModuleInput(expenseMonthReviewInputSchema, input);
  return callModuleRpc(
    context,
    'expense_close_review_create',
    {
      p_society_id: societyId,
      p_month: value.month,
      p_explanations: { general: value.explanation },
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Close every required check or explain the unresolved difference. The month did not change.',
  );
}

export async function createExpenseYearReview(
  input: unknown,
  requestId: string,
) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const value = parseModuleInput(expenseYearReviewInputSchema, input);
  return callModuleRpc(
    context,
    'expense_year_review_create',
    {
      p_society_id: societyId,
      p_financial_year_start: value.financialYearStart,
      p_explanations: { year: value.explanation },
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Close every applicable month and explain the year exceptions. No review was saved.',
  );
}

export async function getExpenseReviewReleases() {
  const { context, societyId } = await expenseContext('read');
  return callModuleRpc(
    context,
    'expense_review_releases_get',
    { p_society_id: societyId },
    expenseReviewReleasesSchema,
    'Could not load resident review publications.',
  );
}

export async function publishExpenseReview(input: unknown, requestId: string) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const value = parseModuleInput(expenseReviewPublishInputSchema, input);
  return callModuleRpc(
    context,
    'expense_review_publish',
    {
      p_society_id: societyId,
      p_review_id: value.reviewId,
      p_review_revision: value.reviewRevision,
      p_client_request_id: value.clientRequestId,
      p_request_trace: requestId,
    },
    z.uuid(),
    'Refresh the year review and check Budget sharing before publishing.',
  );
}

export async function withdrawExpenseReview(input: unknown, requestId: string) {
  const { context, societyId } = await expenseContext('manage', requestId);
  const value = parseModuleInput(expenseReviewWithdrawInputSchema, input);
  await callModuleRpc(
    context,
    'expense_review_withdraw',
    {
      p_society_id: societyId,
      p_release_id: value.releaseId,
      p_reason: value.reason,
      p_request_trace: requestId,
    },
    z.null(),
    'Give a reason before withdrawing the resident totals.',
  );
}

export async function getExpenseResidentReview(financialYear: unknown) {
  const context = await buildRequestContext(createRequestId());
  authorizeRequest(context, {
    moduleKey: 'expense',
    permission: 'expense:budget:read',
    write: false,
  });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  const parsed = parseModuleInput(
    z.number().int().min(2000).max(2100),
    financialYear,
  );
  return callModuleRpc(
    context,
    'expense_resident_review',
    { p_society_id: context.societyId, p_financial_year: parsed },
    expenseResidentReviewSchema,
    'Could not load the shared year review.',
  );
}

export async function exportExpenseCloseReview(
  reviewId: unknown,
  format: unknown,
) {
  const requestId = createRequestId();
  const { context, societyId } = await expenseContext('manage', requestId);
  const id = parseModuleInput(z.uuid(), reviewId);
  const exportFormat = parseModuleInput(z.enum(['csv', 'pdf']), format);
  const review = await callModuleRpc(
    context,
    'expense_review_export_get',
    {
      p_society_id: societyId,
      p_review_id: id,
      p_format: exportFormat,
      p_request_trace: requestId,
    },
    expenseCloseReviewSchema,
    'Could not export the close review.',
  );
  return {
    review,
    societyName: await expenseSocietyName(context, societyId),
  };
}
