// Share the public Homeish footer across every website and society entry page.
import { Brand } from '@/components/ui/brand';

const CREDIT = 'Homeish by Abhishek Patel';
const TAGLINE = 'Homeish. A little more like home.';
const linkClass =
  'inline-flex min-h-12 items-center underline underline-offset-4';

export function SiteFooter({
  websiteOrigin,
  showSignIn = false,
  demoHref,
  linkToWebsiteOrigin = false,
}: {
  websiteOrigin: string;
  showSignIn?: boolean;
  demoHref?: string;
  linkToWebsiteOrigin?: boolean;
}) {
  const homeHref = linkToWebsiteOrigin ? websiteOrigin : '/';
  const privacyHref = linkToWebsiteOrigin
    ? new URL('/privacy', websiteOrigin).href
    : '/privacy';
  const contactHref = linkToWebsiteOrigin
    ? new URL('/#your-society', websiteOrigin).href
    : '/#your-society';

  return (
    <footer className="border-t border-rule">
      <div className="mx-auto grid max-w-content-marketing gap-space-6 px-space-5 py-space-7 medium:grid-cols-[minmax(0,1fr)_auto] medium:items-start">
        <div className="grid justify-items-start gap-space-3">
          <a
            aria-label="Homeish website"
            className="inline-flex min-h-12 items-center"
            href={homeHref}
          >
            <Brand />
          </a>
          <p className="text-caption text-ink-muted">{TAGLINE}</p>
        </div>
        <nav aria-labelledby="site-footer-links">
          <h2
            className="text-caption font-semibold text-ink-muted"
            id="site-footer-links"
          >
            Information
          </h2>
          <ul className="mt-space-2 grid gap-space-1">
            <li>
              <a className={linkClass} href={privacyHref}>
                Privacy policy
              </a>
            </li>
            <li>
              <a className={linkClass} href={contactHref}>
                Contact
              </a>
            </li>
            {showSignIn ? (
              <li>
                <a className={linkClass} href="/login">
                  Sign in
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
      </div>
      <div className="mx-auto max-w-content-marketing px-space-5">
        <p className="border-t border-rule py-space-5 text-center text-caption text-ink-muted">
          {CREDIT}
        </p>
      </div>
    </footer>
  );
}
