// Show developer-only society usage counts without personal records.
import { DeveloperUsageTable } from '@/components/developer/usage-table';
import { ErrorPanel } from '@/components/ui/feedback';
import { Card } from '@/components/ui/record-display';
import { getDeveloperUsageOverview } from '@/core/developer/workspace-operations';
import { createRequestId } from '@/core/errors';
import { logUnexpectedError } from '@/core/logging/error-logger';
import { getDeveloperStorageSummary } from '@/core/toolkit/privacy-exit';
import { DeveloperStorageCapacity } from '@/components/developer/storage-capacity';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Usage Overview | Developer Console | Homeish',
  robots: { index: false, follow: false },
};

export default async function DeveloperUsagePage() {
  let rows;
  let storage;
  try {
    [rows, storage] = await Promise.all([
      getDeveloperUsageOverview(),
      getDeveloperStorageSummary(),
    ]);
  } catch (error) {
    await logUnexpectedError(error, {
      requestId: createRequestId(),
      route: 'developer.usage',
      source: 'server',
    });
    return (
      <ErrorPanel
        message="Usage figures are unavailable. No zero values were substituted."
        title="Usage Overview Unavailable"
      />
    );
  }

  return (
    <section className="grid gap-space-5">
      <header className="grid gap-space-2">
        <h1 className="text-title font-semibold">Usage Overview</h1>
        <p className="text-body text-surface/80">
          Counts from this Homeish copy only. No names, phones or flat numbers
          are returned.
        </p>
      </header>
      <Card title="Societies">
        <DeveloperUsageTable rows={rows} />
      </Card>
      {storage ? <DeveloperStorageCapacity summary={storage} /> : null}
    </section>
  );
}
