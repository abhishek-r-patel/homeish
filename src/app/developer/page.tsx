// List societies and begin new Core Platform setup.
import { DeveloperFeatureRequests } from '@/components/developer/onboarding-controls';
import { DeveloperEnvironmentCard } from '@/components/developer/environment-card';
import { DeveloperDemoDataCard } from '@/components/developer/demo-data-card';
import { SocietyList } from '@/components/developer/society-list';
import {
  DeveloperWebsiteEnquiries,
  DeveloperWebsiteSettings,
} from '@/components/developer/website-controls';
import { ErrorPanel } from '@/components/ui/feedback';
import { Card } from '@/components/ui/record-display';
import { serverEnvironment } from '@/core/config/server-env';
import { getDeveloperEnvironmentStatus } from '@/core/developer/environment-status';
import { getDeveloperDemoData } from '@/core/developer/demo-operations';
import { pageSchema } from '@/core/developer/schemas';
import {
  getDeveloperFeatureRequests,
  getDeveloperSocieties,
} from '@/core/developer/workspace-operations';
import {
  getDeveloperWebsiteEnquiries,
  getDeveloperWebsiteSettings,
} from '@/core/website/enquiries';
import Link from 'next/link';
import { headers } from 'next/headers';

export const metadata = {
  title: 'Societies | Developer Console | Homeish',
  robots: { index: false, follow: false },
};

type SocietyPageProps = {
  searchParams: Promise<{ page?: string; pageSize?: string }>;
};

export default async function DeveloperHomePage({
  searchParams,
}: SocietyPageProps) {
  const query = await searchParams;
  const host = (await headers()).get('host') ?? '';
  const parsedPage = pageSchema.safeParse({
    page: query.page ?? '1',
    pageSize: query.pageSize ?? '25',
  });
  if (!parsedPage.success) {
    return (
      <ErrorPanel
        message="The page number or row count is not valid. Choose a valid page and try again."
        title="Society List Could Not Be Opened"
      />
    );
  }

  const demoDeployment = serverEnvironment.routing.APP_DEPLOYMENT !== 'shared';
  const [
    result,
    featureRequests,
    websiteSettings,
    enquiries,
    environments,
    demoSettings,
  ] = await Promise.all([
    getDeveloperSocieties(parsedPage.data.page, parsedPage.data.pageSize),
    getDeveloperFeatureRequests(),
    getDeveloperWebsiteSettings(),
    getDeveloperWebsiteEnquiries(),
    getDeveloperEnvironmentStatus(host, serverEnvironment.routing),
    demoDeployment ? getDeveloperDemoData() : Promise.resolve(null),
  ]);
  return (
    <section className="grid gap-space-5">
      <header className="holo-surface-teal flex flex-wrap items-start justify-between gap-space-5 rounded-lg p-space-5 shadow-float medium:p-space-6">
        <div className="relative z-10 grid gap-space-1">
          <h1 className="text-title font-semibold">Societies</h1>
          <p className="text-body">
            Set up each society and its Core Platform access.
          </p>
        </div>
        <div className="relative z-10 flex flex-wrap gap-space-2">
          <Link
            className="inline-flex min-h-12 items-center justify-center rounded-md border border-rule-strong px-space-4 text-body-strong text-ink hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            href="/developer/users/erase"
          >
            Erase User
          </Link>
          <Link
            className="inline-flex min-h-12 items-center justify-center rounded-md border border-brand bg-brand px-space-4 text-body-strong text-on-brand hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            href="/developer/societies/new"
          >
            Create Society
          </Link>
        </div>
      </header>
      <DeveloperEnvironmentCard environments={environments} />
      {demoSettings ? (
        <DeveloperDemoDataCard
          demoName={
            serverEnvironment.routing.APP_DEPLOYMENT === 'demo'
              ? 'Public demo'
              : 'Beta demo'
          }
          settings={demoSettings}
        />
      ) : null}
      <Card
        description={`${featureRequests.filter(({ status }) => status === 'new').length} new requests`}
        title="Feature Requests"
      >
        <DeveloperFeatureRequests requests={featureRequests} />
      </Card>
      <Card
        description="Control the public contact address and per-network enquiry limit."
        title="Website Settings"
      >
        <DeveloperWebsiteSettings settings={websiteSettings} />
      </Card>
      <Card
        description={`${enquiries.filter(({ status }) => status === 'new').length} new enquiries`}
        title="Website Enquiries"
      >
        <DeveloperWebsiteEnquiries enquiries={enquiries} />
      </Card>
      <SocietyList result={result} />
    </section>
  );
}
