// Show society contact and shared support links inside responsive app shells.
import Link from 'next/link';
import {
  RiBuilding2Line,
  RiMailLine,
  RiMapPinLine,
  RiPhoneLine,
} from '@remixicon/react';
import type { SocietyContact, Translate } from './app-shells';

const CREDIT = 'Homeish by Abhishek Patel';
const contactLinkClass =
  'inline-flex min-h-12 items-center gap-space-2 underline underline-offset-4';
const informationLinkClass = 'inline-flex min-h-12 items-center underline';

export function AppFooter({
  contact,
  includeHelp = true,
  translate,
  className = '',
}: {
  contact: SocietyContact | null | undefined;
  includeHelp?: boolean;
  translate: Translate;
  className?: string;
}) {
  const address = contact
    ? [contact.address, contact.city].filter(Boolean).join(', ')
    : '';
  const phoneHref = contact?.contactPhone?.replace(/[^\d+]/g, '');

  return (
    <footer
      className={`border-t border-rule text-caption text-ink-muted ${className}`}
    >
      <div className="grid gap-space-5 py-space-6 medium:grid-cols-[minmax(0,1fr)_auto] medium:items-start">
        {contact ? (
          <address className="grid justify-items-start gap-space-2 not-italic">
            <p className="flex min-h-12 items-center gap-space-2 text-body-strong font-semibold text-ink">
              <RiBuilding2Line aria-hidden="true" className="size-5 shrink-0" />
              {contact.name}
            </p>
            {address ? (
              <p className="flex min-h-10 items-center gap-space-2">
                <RiMapPinLine aria-hidden="true" className="size-5 shrink-0" />
                {address}
              </p>
            ) : null}
            {contact.contactPhone && phoneHref ? (
              <a className={contactLinkClass} href={`tel:${phoneHref}`}>
                <RiPhoneLine aria-hidden="true" className="size-5 shrink-0" />
                {contact.contactPhone}
              </a>
            ) : null}
            {contact.contactEmail ? (
              <a
                className={contactLinkClass}
                href={`mailto:${contact.contactEmail}`}
              >
                <RiMailLine aria-hidden="true" className="size-5 shrink-0" />
                {contact.contactEmail}
              </a>
            ) : null}
          </address>
        ) : null}
        <nav aria-label={translate('Information')}>
          <h2 className="font-semibold text-ink-muted">
            {translate('Information')}
          </h2>
          <ul className="mt-space-1 grid">
            {includeHelp ? (
              <li>
                <Link className={informationLinkClass} href="/help">
                  {translate('Help')}
                </Link>
              </li>
            ) : null}
            <li>
              <Link className={informationLinkClass} href="/privacy">
                {translate('Privacy Policy')}
              </Link>
            </li>
          </ul>
        </nav>
      </div>
      <p className="border-t border-rule py-space-5 text-center">{CREDIT}</p>
    </footer>
  );
}
