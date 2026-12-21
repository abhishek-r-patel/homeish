// Apply Polls & Voting authorization and translate database RPC failures.
import 'server-only';
import { z } from 'zod';
import { callModuleRpc } from '../../../core/db/validated-rpc';
import {
  AppError,
  ConflictError,
  createRequestId,
  ValidationError,
} from '../../../core/errors';
import { authorizeRequest } from '../../../core/permissions/authorize';
import { enforceRateLimit } from '../../../core/rate-limit';
import { buildRequestContext } from '../../../core/tenancy/request-context';

export type PollPermission =
  | 'poll:list'
  | 'poll:manage'
  | 'poll:vote'
  | 'poll:advisory_response:draft'
  | 'poll:advisory_response:publish';

export async function getPollContext(
  permission: PollPermission,
  write = false,
  requestId = createRequestId(),
) {
  const context = await buildRequestContext(requestId);
  authorizeRequest(context, {
    moduleKey: 'poll',
    permission,
    write,
  });
  if (!context.societyId) throw new AppError('FORBIDDEN');
  if (write) {
    await enforceRateLimit(
      'otherWritesUserMinute',
      context.userId,
      context.requestId,
    );
  }
  return { context, societyId: context.societyId };
}

function rpcError(error: unknown) {
  let current = error;
  for (let depth = 0; depth < 3; depth += 1) {
    if (typeof current !== 'object' || current === null) return null;
    const record = current as {
      cause?: unknown;
      code?: unknown;
      message?: unknown;
      details?: unknown;
    };
    if (typeof record.code === 'string') {
      return {
        code: record.code,
        message: typeof record.message === 'string' ? record.message : '',
        details: typeof record.details === 'string' ? record.details : '',
      };
    }
    current = record.cause;
  }
  return null;
}

const READINESS_MESSAGES: Readonly<Record<string, string>> = {
  title_missing: 'Add a title.',
  closes_at_missing: 'Choose a closing time.',
  closes_at_too_soon:
    'The closing time must be at least five minutes after opening.',
  closes_at_too_far: 'The closing time must be within one year of opening.',
  opens_at_invalid: 'Choose a valid opening time before closing.',
  options_too_few: 'Add at least two different options.',
  option_limit_invalid: 'Choose a valid selection limit.',
  offices_missing: 'Add at least one office.',
  office_without_candidates: 'Add at least one candidate to every office.',
  instructions_missing: 'Add instructions for this private election.',
  electorate_empty: 'No eligible voting units were found.',
};

function mapPollError(error: unknown): never {
  if (error instanceof AppError) throw error;
  const info = rpcError(error);
  if (info?.code === '55P03') {
    throw new ConflictError(
      'invalid_state',
      'This poll is busy. Wait a moment, then try again.',
    );
  }
  if (info?.code === '23505') {
    throw new ConflictError(
      'stale_version',
      'The advisory response changed in another session. Refresh and retry.',
    );
  }
  if (info?.code !== 'P0001') throw error;

  switch (info.message) {
    case 'poll_not_open':
    case 'poll_invalid_state':
      throw new ConflictError(
        'invalid_state',
        'This poll is not in a state that allows this action. Refresh and retry.',
      );
    case 'poll_closed':
      throw new ConflictError(
        'expired',
        'Voting has closed. Your ballot was not changed.',
      );
    case 'poll_already_submitted':
      throw new ConflictError(
        'already_decided',
        'Your ballot has already been submitted and cannot be changed.',
      );
    case 'poll_not_eligible':
      throw new AppError('FORBIDDEN');
    case 'poll_ballot_invalid':
      throw new ValidationError({
        ballot: 'Check the selections for this ballot and try again.',
      });
    case 'poll_not_ready': {
      const keys = info.details
        .split(',')
        .map((key) => key.trim())
        .filter(Boolean);
      throw new ValidationError(
        Object.fromEntries(
          keys.map((key) => [
            key,
            READINESS_MESSAGES[key] ?? 'Check the poll details.',
          ]),
        ),
        'This poll needs a few changes before it can open.',
      );
    }
    case 'poll_results_unavailable':
      throw new ConflictError(
        'invalid_state',
        'Results are not available for this poll.',
      );
    case 'poll_results_mismatch':
      throw new Error('Poll totals did not match participation.', {
        cause: error,
      });
    default:
      throw error;
  }
}

export async function callPollRpc<T>(
  context: Awaited<ReturnType<typeof buildRequestContext>>,
  name: string,
  args: Record<string, unknown>,
  schema: z.ZodType<T>,
  failureMessage: string,
): Promise<T> {
  try {
    return await callModuleRpc(context, name, args, schema, failureMessage);
  } catch (error) {
    return mapPollError(error);
  }
}
