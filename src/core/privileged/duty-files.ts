// Stream one already-authorised Duty proof through the narrow server-only adapter.
import 'server-only';
import { privilegedClient } from './server-client';

export async function downloadDutyProofPrivileged(
  path: string,
  expectedBytes: number,
): Promise<Blob> {
  const { data, error } = await privilegedClient.storage
    .from('duty-files')
    .download(path);
  if (error || !data) {
    throw new Error('The Duty proof could not be loaded.', { cause: error });
  }
  if (data.size !== expectedBytes) {
    throw new Error('The Duty proof size changed after authorisation.');
  }
  return data;
}
