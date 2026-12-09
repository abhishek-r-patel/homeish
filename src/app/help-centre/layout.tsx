// Share the public Help Centre frame and route enquiries to the right homepage.
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { cache, type ReactNode } from 'react';
import { SiteFooter } from '@/components/website/site-footer';
import { Brand } from '@/components/ui/brand';
import { resolveSiteSurface, siteOrigin } from '@/core/config/host-routing';
import { routingEnvironment } from '@/core/config/routing-env';

const helpSite = cache(async () => {
  const host = (await headers()).get('host');
  const surface = resolveSiteSurface(host, routingEnvironment);
  if (!host || !surface) notFound();

  const websiteOrigin = siteOrigin('website', host, routingEnvironment);
  const contactOrigin =
    routingEnvironment.APP_DEPLOYMENT === 'beta'
      ? siteOrigin('beta', host, routingEnvironment)
      : websiteOrigin;
  const contactOnThisHost = surface === 'website' || surface === 'beta';
  return {
    websiteOrigin,
    contactOrigin,
    contactOnThisHost,
    homeHref: contactOnThisHost ? '/' : contactOrigin,
    contactHref: contactOnThisHost
      ? '/#your-society'
      : new URL('/#your-society', contactOrigin).href,
  };
});

export async function generateMetadata(): Promise<Metadata> {
  const { websiteOrigin } = await helpSite();
  return { metadataBase: new URL(websiteOrigin) };
}

export default async function HelpCentreLayout({
  children,
}: {
  children: ReactNode;
}) {
  const { contactOrigin, contactOnThisHost, contactHref, homeHref } =
    await helpSite();
  return (
    <>
      <header className="border-b border-rule">
        <nav
          aria-label="Help Centre"
          className="mx-auto flex max-w-content-marketing flex-wrap items-center justify-between gap-x-space-4 px-space-5 py-space-2"
        >
          <a
            aria-label="Homeish home"
            className="inline-flex min-h-12 items-center"
            href={homeHref}
          >
            <Brand />
          </a>
          <a
            className="inline-flex min-h-12 items-center text-brand underline underline-offset-4"
            href={contactHref}
          >
            Send an Enquiry
          </a>
        </nav>
      </header>
      {children}
      <SiteFooter
        linkToWebsiteOrigin={!contactOnThisHost}
        websiteOrigin={contactOrigin}
      />
    </>
  );
}
