// Download an approved letter draft without saving or sending it in Homeish.
import { letterFileName, type LetterDraft } from '../schemas/validation';

export type LetterDownloadResult =
  | { ok: true; blob: Blob; fileName: string }
  | { ok: false; message: string; fieldErrors?: Record<string, string> };

export async function downloadFromServer(
  draft: LetterDraft,
): Promise<LetterDownloadResult> {
  const response = await fetch('/api/letters', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(draft),
  });
  if (response.ok) {
    return {
      ok: true,
      blob: await response.blob(),
      fileName: letterFileName(draft.letterType, draft.letterDate),
    };
  }
  const envelope = (await response.json().catch(() => null)) as {
    error?: { message?: string; fieldErrors?: Record<string, string> };
  } | null;
  return {
    ok: false,
    message: envelope?.error?.message ?? 'The letter could not be downloaded.',
    fieldErrors: envelope?.error?.fieldErrors,
  };
}

export function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
