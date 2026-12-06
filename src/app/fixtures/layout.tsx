// Give every development-only fixture route a descriptive document title.
import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Homeish',
};

export default function FixtureLayout({ children }: { children: ReactNode }) {
  return children;
}
