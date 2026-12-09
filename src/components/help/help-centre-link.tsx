// Link to the public Homeish knowledge base from website and app help.
import type { ReactNode } from 'react';

export function HelpCentreLink({
  children,
  className,
  websiteOrigin,
}: {
  children: ReactNode;
  className: string;
  websiteOrigin?: string;
}) {
  const href = websiteOrigin
    ? new URL('/help-centre', websiteOrigin).href
    : '/help-centre';
  return (
    <a className={className} href={href}>
      {children}
    </a>
  );
}
