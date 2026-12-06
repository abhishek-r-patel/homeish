// Review and update one society's Core Platform configuration.
import { DeveloperOnboardingForm } from '@/components/developer/onboarding-controls';
import {
  CommitteeHistoryControl,
  FirstAdminForm,
  SocietyForm,
  SocietyStatusControl,
} from '@/components/developer/society-controls';
import { BulkImportControl } from '@/components/home/bulk-import';
import { ErrorPanel } from '@/components/ui/feedback';
import { Card } from '@/components/ui/record-display';
import { societyStatusSchema } from '@/core/developer/status';
import {
  getDeveloperCommitteeHistorySetting,
  getDeveloperOnboarding,
  getDeveloperSociety,
} from '@/core/developer/workspace-operations';
import Link from 'next/link';

export const metadata = {
  title: 'Society Configuration | Developer Console | Homeish',
  robots: { index: false, follow: false },
};

type SocietyDetailPageProps = {
  params: Promise<{ societyId: string }>;
};

export default async function SocietyDetailPage({
  params,
}: SocietyDetailPageProps) {
  const { societyId } = await params;
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      societyId,
    )
  ) {
    return (
      <ErrorPanel
        message="Check the society address and try again."
        title="Society Not Found"
      />
    );
  }
  const [society, onboarding, committeeHistoryEnabled] = await Promise.all([
    getDeveloperSociety(societyId),
    getDeveloperOnboarding(societyId),
    getDeveloperCommitteeHistorySetting(societyId),
  ]);
  const status = societyStatusSchema.safeParse(society.status);
  if (!status.success) {
    throw new Error('The society has an unsupported status.');
  }

  return (
    <section className="grid gap-space-5">
      <header className="grid gap-space-2">
        <Link
          className="text-caption text-dev-label underline"
          href="/developer"
        >
          Back to Societies
        </Link>
        <h1 className="text-title font-semibold">{society.name}</h1>
      </header>
      <Card
        title="Onboarding Record"
        description="Developer-only agreement, contact, stage and read-only admin progress. Contact details are never copied into audit text."
      >
        <DeveloperOnboardingForm record={onboarding} societyId={society.id} />
      </Card>
      <Card
        title="Bulk Import"
        description="Use the same atomic CSV flow as society administrators. These imports are audited as developer actions."
      >
        <div className="grid gap-space-5">
          {(
            [
              ['units', 'Units'],
              ['residents', 'Residents'],
              ['opening_dues', 'Opening dues'],
              ['vehicles', 'Vehicles'],
              ['staff', 'Staff'],
              ['assets', 'Assets'],
            ] as const
          ).map(([kind, title]) => (
            <section className="grid gap-space-3" key={kind}>
              <h3 className="text-body-strong">{title}</h3>
              <BulkImportControl
                auditHref="/developer/audit?run="
                kind={kind}
                societyId={society.id}
              />
            </section>
          ))}
        </div>
      </Card>
      <Card
        title="Society Status"
        description="Suspension makes this society read-only. Archiving blocks access but keeps its data."
      >
        <SocietyStatusControl
          currentStatus={status.data}
          societyId={society.id}
        />
      </Card>
      <Card
        title="Committee Change History"
        description="Admins always see their society history. Turn committee access on only when agreed for this society."
      >
        <CommitteeHistoryControl
          enabled={committeeHistoryEnabled}
          societyId={society.id}
        />
      </Card>
      <Card
        title="Society Details"
        description="Changes are recorded in the platform audit log."
      >
        <SocietyForm initial={society} />
      </Card>
      <Card
        title="Modules"
        description="Turn features on or off for this society. Existing information is kept."
        action={
          <Link
            className="text-body-strong text-brand underline"
            href={`/developer/modules?societyId=${encodeURIComponent(society.id)}`}
          >
            Configure Modules
          </Link>
        }
      >
        <p className="text-body text-ink-muted">
          The Core Platform stays on. Other modules are off until enabled.
        </p>
      </Card>
      <Card
        title="First Admin"
        description="Create the society's first admin invitation. No email is sent until the person requests a sign-in code."
      >
        <FirstAdminForm societyId={society.id} />
      </Card>
    </section>
  );
}
