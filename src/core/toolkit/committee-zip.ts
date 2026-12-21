// Build and verify bounded P81 browser ZIP selections with lazy-loaded fflate.
'use client';

const MAX_ARCHIVE_BYTES = 25_000_000;
const MAX_ARCHIVE_FILES = 25;

export type CommitteeZipEntry = {
  bytes: Uint8Array;
  name: string;
};

export function uniqueArchiveNames(entries: readonly CommitteeZipEntry[]) {
  const used = new Set<string>();
  return entries.map((entry) => {
    const clean = entry.name.replaceAll('/', '-').replaceAll('\\', '-');
    let name = clean || 'file';
    let suffix = 1;
    while (used.has(name.toLocaleLowerCase())) {
      const match = clean.match(/^(.*?)(\.[^.]+)?$/);
      name = `${match?.[1] || 'file'}-${suffix}${match?.[2] || ''}`;
      suffix += 1;
    }
    used.add(name.toLocaleLowerCase());
    return { ...entry, name };
  });
}

function equalBytes(left: Uint8Array, right: Uint8Array) {
  if (left.length !== right.length) return false;
  return left.every((value, index) => value === right[index]);
}

export async function buildVerifiedCommitteeArchive(
  entries: readonly CommitteeZipEntry[],
) {
  if (entries.length < 1 || entries.length > MAX_ARCHIVE_FILES) {
    throw new Error(`Choose between 1 and ${MAX_ARCHIVE_FILES} files.`);
  }
  const unique = uniqueArchiveNames(entries);
  const sourceBytes = unique.reduce(
    (sum, entry) => sum + entry.bytes.length,
    0,
  );
  if (sourceBytes > MAX_ARCHIVE_BYTES) {
    throw new Error('The selected originals exceed 25 MB. Choose fewer files.');
  }
  const { unzipSync, zipSync } = await import('fflate');
  const zip = zipSync(
    Object.fromEntries(unique.map((entry) => [entry.name, entry.bytes])),
    { level: 6 },
  );
  if (zip.byteLength > MAX_ARCHIVE_BYTES) {
    throw new Error('The finished ZIP exceeds 25 MB. Choose fewer files.');
  }
  const checked = unzipSync(zip);
  if (
    unique.some(
      (entry) =>
        !checked[entry.name] || !equalBytes(checked[entry.name]!, entry.bytes),
    )
  ) {
    throw new Error('The ZIP integrity check failed. No file was saved.');
  }
  return zip;
}
