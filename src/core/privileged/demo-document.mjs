// Upload the synthetic committee brief before either demo seed or reset can publish it.
import { createClient } from '@supabase/supabase-js';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { z } from 'zod';

const preparedDocument = z.object({
  batchId: z.string().min(1).max(120),
  path: z.string().regex(/^[\da-f-]{36}\/documents\/[\da-f-]{36}\.pdf$/),
});

export class DemoDocumentError extends Error {}

/** @type {typeof fetch} */
function fetchWithUploadTimeout(input, init) {
  const url = new URL(input instanceof Request ? input.url : input);
  if (
    init?.method !== 'POST' ||
    !url.pathname.startsWith('/storage/v1/object/')
  ) {
    return fetch(input, init);
  }
  const timeout = AbortSignal.timeout(15_000);
  return fetch(input, {
    ...init,
    signal: init.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
  });
}

/**
 * @param {string} url
 * @param {string} key
 * @returns {import('@supabase/supabase-js').SupabaseClient<import('../db/database.types').Database>}
 */
export function createDemoDocumentClient(url, key) {
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { fetch: fetchWithUploadTimeout },
  });
}

/**
 * @param {ReturnType<typeof createDemoDocumentClient>} client
 * @param {{ requestTrace: string, resetDay: string }} input
 * @param {boolean} reset
 */
export async function applyDemoWithDocument(client, input, reset) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const page = pdf.addPage();
  page.drawText('Demo private committee brief', {
    x: 48,
    y: 765,
    size: 18,
    font,
  });
  page.drawText('Synthetic Homeish demo content. No real society data.', {
    x: 48,
    y: 735,
    size: 12,
    font,
  });
  const bytes = Buffer.from(await pdf.save());

  const prepared = await client
    .rpc('demo_document_prepare', { p_request_trace: input.requestTrace })
    .abortSignal(AbortSignal.timeout(5_000));
  const reservation = preparedDocument.safeParse(prepared.data);
  if (prepared.error || !reservation.success) {
    throw new DemoDocumentError('Could not prepare the demo PDF.', {
      cause: prepared.error ?? reservation.error,
    });
  }
  const { batchId, path } = reservation.data;
  const upload = await client.storage
    .from('document-files')
    .upload(path, bytes, {
      contentType: 'application/pdf',
      upsert: false,
    });
  if (upload.error || upload.data?.path !== path) {
    throw new DemoDocumentError(
      'Could not upload the demo PDF. Existing demo data was not reset.',
      { cause: upload.error },
    );
  }

  const applied = await client.rpc('demo_apply_prepared', {
    p_reset_day: input.resetDay,
    p_request_trace: input.requestTrace,
    p_document_batch_id: batchId,
    p_reset: reset,
  });
  if (applied.error || !applied.data) {
    throw new DemoDocumentError('Could not finish the demo seed or reset.', {
      cause: applied.error,
    });
  }
  return applied.data;
}
