// Preview the resident Bills holo total with exact synthetic money.
import { LanguageProvider } from '@/components/language-provider';
import { ResidentShell } from '@/components/shell-views';
import { Banner } from '@/components/ui/feedback';
import type { ModuleKey } from '@/core/modules';
import { ResidentBillsTotalCard } from '@/modules/billing/components/resident-total-card';

const modules: ModuleKey[] = ['core', 'billing', 'visitor', 'service_request'];

export default function BillsFixturePage() {
  return (
    <LanguageProvider initialLocale="en" mode="device">
      <ResidentShell enabledModules={modules}>
        <div className="grid gap-space-5">
          <Banner tone="info">Synthetic billing preview.</Banner>
          <h1 className="text-title font-semibold">Bills</h1>
          <ResidentBillsTotalCard
            amount="₹12,500.00"
            awaitingLine="₹2,000.00 awaiting society confirmation."
            dueLine="Overdue since 10 Nov 2026"
            label="Amount Due"
            overdue
            payHref="/bills/pay"
            payLabel="Pay Now"
          />
        </div>
      </ResidentShell>
    </LanguageProvider>
  );
}
