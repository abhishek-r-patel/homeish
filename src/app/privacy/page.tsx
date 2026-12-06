// Serve the privacy policy on public website, environment and active society hosts.
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import {
  resolveSiteSurface,
  resolveSociety,
  siteOrigin,
} from '@/core/config/host-routing';
import { serverEnvironment } from '@/core/config/server-env';
import { PrivacyPage } from '@/core/website/privacy-page';

export const metadata: Metadata = {
  title: 'Homeish | Privacy Policy',
  description:
    'How Homeish collects, uses, retains and protects personal data, including Google user data.',
};

export default async function Page() {
  const host = (await headers()).get('host');
  const configuration = serverEnvironment.routing;
  const surface = resolveSiteSurface(host, configuration);
  const society = resolveSociety(host, configuration);
  if (
    !surface ||
    !host ||
    (surface === 'society' && society?.status !== 'active')
  )
    notFound();
  return (
    <PrivacyPage
      linkToWebsiteOrigin={surface !== 'website'}
      showSignIn={surface === 'website' || surface === 'society'}
      websiteOrigin={siteOrigin('website', host, configuration)}
    />
  );
}
