// Share the public Homeish footer across every website and society entry page.
import { HelpCentreLink } from '@/components/help/help-centre-link';

const CREDIT = 'Homeish by Abhishek Patel';
const linkClass =
  'inline-flex min-h-12 items-center underline underline-offset-4';

export function SiteFooter({
  websiteOrigin,
  showSignIn = false,
  demoHref,
  linkToWebsiteOrigin = false,
  helpCentreOnWebsite = false,
}: {
  websiteOrigin: string;
  showSignIn?: boolean;
  demoHref?: string;
  linkToWebsiteOrigin?: boolean;
  helpCentreOnWebsite?: boolean;
}) {
  const privacyHref = linkToWebsiteOrigin
    ? new URL('/privacy', websiteOrigin).href
    : '/privacy';
  const contactHref = linkToWebsiteOrigin
    ? new URL('/#your-society', websiteOrigin).href
    : '/#your-society';

  return (
    <footer className="border-t border-rule">
      <nav
        aria-label="Information"
        className="mx-auto max-w-content-marketing px-space-5 py-space-5"
      >
        <ul className="flex flex-wrap justify-center gap-x-space-6">
          <li>
            <a className={linkClass} href={privacyHref}>
              Privacy Policy
            </a>
          </li>
          <li>
            <a className={linkClass} href={contactHref}>
              Contact
            </a>
          </li>
          <li>
            <HelpCentreLink
              className={linkClass}
              websiteOrigin={helpCentreOnWebsite ? websiteOrigin : undefined}
            >
              Help Centre
            </HelpCentreLink>
          </li>
          {showSignIn ? (
            <li>
              <a className={linkClass} href="/login">
                Sign In
              </a>
            </li>
          ) : null}
          {demoHref ? (
            <li>
              <a className={linkClass} href={demoHref}>
                Demo
              </a>
            </li>
          ) : null}
        </ul>
      </nav>
      <div className="mx-auto max-w-content-marketing px-space-5">
        <p className="border-t border-rule py-space-5 text-center text-caption text-ink-muted">
          {CREDIT}
        </p>
      </div>
    </footer>
  );
}
