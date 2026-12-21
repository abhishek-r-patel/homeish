// Attest approved immutable NOC bytes and send scheduled in-app tenancy reminders.
import 'server-only';
import { z } from 'zod';
import { invokeUntypedRpc } from '../db/untyped-rpc';
import { AppError, ConflictError, createRequestId } from '../errors';
import { tenancyNocPathSchema } from '@/modules/tenancy/schemas/moves/validation';
import { certificatePathSchema } from '@/modules/tenancy/schemas/transfers/validation';
import { privilegedClient } from './server-client';

export async function attestTenancyNocPrivileged(input: {
  societyId: string;
  moveId: string;
  issuerId: string;
  path: string;
  expectedVersion: number;
  expectedBytes: Uint8Array;
  requestId: string;
}): Promise<void> {
  if (
    !tenancyNocPathSchema.safeParse(input.path).success ||
    !input.path.startsWith(
      `${input.societyId.toLowerCase()}/moves/${input.moveId.toLowerCase()}/noc/`,
    )
  ) {
    throw new AppError('FORBIDDEN');
  }
  const { data, error } = await privilegedClient.storage
    .from('tenancy-files')
    .download(input.path);
  if (error || !data) {
    throw new Error('Could not verify the stored NOC PDF. Retry issuance.', {
      cause: error,
    });
  }
  if (!Buffer.from(await data.arrayBuffer()).equals(input.expectedBytes)) {
    throw new ConflictError(
      'invalid_state',
      'The stored NOC does not match the approved PDF. Wait ten minutes, refresh and prepare a new NOC.',
    );
  }
  z.null().parse(
    await invokeUntypedRpc<unknown>(privilegedClient, 'tenancy_noc_attest', {
      p_society_id: input.societyId,
      p_move_id: input.moveId,
      p_issuer_id: input.issuerId,
      p_path: input.path,
      p_expected_version: input.expectedVersion,
      p_request_id: input.requestId,
    }),
  );
}

export async function runTenancyRemindersPrivileged(
  societyId: string,
): Promise<void> {
  z.number()
    .int()
    .nonnegative()
    .parse(
      await invokeUntypedRpc<unknown>(
        privilegedClient,
        'tenancy_reminders_run',
        {
          p_society_id: societyId,
          p_request_trace: createRequestId(),
        },
      ),
    );
}

export async function runTenancyTransitionRemindersPrivileged(
  societyId: string,
): Promise<void> {
  z.number()
    .int()
    .nonnegative()
    .parse(
      await invokeUntypedRpc<unknown>(
        privilegedClient,
        'tenancy_transition_reminders_run',
        {
          p_society_id: societyId,
          p_request_trace: createRequestId(),
        },
      ),
    );
}

export async function attestTenancyCertificatePrivileged(input: {
  societyId: string;
  moveId: string | null;
  caseId: string | null;
  issuerId: string;
  path: string;
  expectedBytes: Uint8Array;
  requestId: string;
}): Promise<void> {
  if (
    !certificatePathSchema.safeParse(input.path).success ||
    !input.path.startsWith(
      `${input.societyId.toLowerCase()}/tenancy-certificates/`,
    ) ||
    (input.moveId === null) === (input.caseId === null)
  ) {
    throw new AppError('FORBIDDEN');
  }
  const { data, error } = await privilegedClient.storage
    .from('tenancy-files')
    .download(input.path);
  if (error || !data) {
    throw new Error(
      'Could not verify the stored clearance certificate PDF. Retry issuance.',
      { cause: error },
    );
  }

  if (!Buffer.from(await data.arrayBuffer()).equals(input.expectedBytes)) {
    throw new ConflictError(
      'invalid_state',
      'The stored certificate does not match the approved PDF. Prepare a new certificate after the current preparation expires.',
    );
  }

  const bytes = new Uint8Array(input.expectedBytes.byteLength);
  bytes.set(input.expectedBytes);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  const hash = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  z.null().parse(
    await invokeUntypedRpc<unknown>(
      privilegedClient,
      'tenancy_certificate_attest',
      {
        p_society_id: input.societyId,
        p_move_id: input.moveId,
        p_case_id: input.caseId,
        p_issuer_id: input.issuerId,
        p_path: input.path,
        p_byte_hash: hash,
        p_request_id: input.requestId,
      },
    ),
  );
}

export async function attestTenancyApplicationCertificatePrivileged(input: {
  societyId: string;
  applicationId: string;
  issuerId: string;
  path: string;
  expectedBytes: Uint8Array;
  requestId: string;
}): Promise<void> {
  if (
    !certificatePathSchema.safeParse(input.path).success ||
    !input.path.startsWith(`${input.societyId}/tenancy-certificates/`)
  ) {
    throw new AppError('FORBIDDEN');
  }
  const { data, error } = await privilegedClient.storage
    .from('tenancy-files')
    .download(input.path);
  if (error || !data) {
    throw new Error(
      'Could not verify the stored application certificate PDF. Retry issuance.',
      { cause: error },
    );
  }
  if (!Buffer.from(await data.arrayBuffer()).equals(input.expectedBytes)) {
    throw new ConflictError(
      'invalid_state',
      'The stored application certificate differs from the prepared bytes.',
    );
  }
  const bytes = new Uint8Array(input.expectedBytes.byteLength);
  bytes.set(input.expectedBytes);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  const hash = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  z.null().parse(
    await invokeUntypedRpc<unknown>(
      privilegedClient,
      'tenancy_application_certificate_attest',
      {
        p_society_id: input.societyId,
        p_application_id: input.applicationId,
        p_issuer_id: input.issuerId,
        p_path: input.path,
        p_byte_hash: hash,
        p_request_id: input.requestId,
      },
    ),
  );
}
