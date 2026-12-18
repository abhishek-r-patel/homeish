// Share a pickup number only during an explicit helper window.
import type { ServerActionResult } from '@/core/actions/server-action';

export async function sharePickupNumber(input: {
  desk: string;
  reference: string;
  unit: string;
  number: string;
  helperEndsAt: string;
  entryId: string;
  record: (formData: FormData) => Promise<ServerActionResult<unknown>>;
}): Promise<'shared' | 'copied'> {
  const text = [
    `Flat: ${input.unit}`,
    `Package: ${input.reference}`,
    `Desk: ${input.desk}`,
    `Pickup number: ${input.number}`,
    `Expires: ${new Date(input.helperEndsAt).toLocaleString()}`,
  ].join('\n');
  const useNative = Boolean(navigator.share);
  const formData = new FormData();
  formData.set('entryId', input.entryId);
  formData.set('channel', useNative ? 'native' : 'copy');
  const record = await input.record(formData);
  if (!record.ok) throw new Error(record.message);
  if (useNative) {
    await navigator.share({ text, title: 'Pickup Number' });
    return 'shared';
  }
  await navigator.clipboard.writeText(text);
  return 'copied';
}
