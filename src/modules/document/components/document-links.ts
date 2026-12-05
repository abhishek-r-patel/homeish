// Share document pagination and workspace links between server and client.
export const DOCUMENT_PAGE_SIZE = 25;

export type DocumentSelection = {
  folder?: string;
  unit?: string;
  document?: string;
  archived: boolean;
  offset: number;
};

export function documentHref(
  baseHref: string,
  selection: Partial<DocumentSelection>,
): string {
  const params = new URLSearchParams();
  if (selection.folder) params.set('folder', selection.folder);
  if (selection.unit) params.set('unit', selection.unit);
  if (selection.document) params.set('document', selection.document);
  if (selection.archived) params.set('archived', '1');
  if (selection.offset) params.set('offset', String(selection.offset));
  const query = params.toString();
  return query ? `${baseHref}?${query}` : baseHref;
}
