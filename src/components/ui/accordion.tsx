// BoardUI-styled native disclosure for help and long settings.
'use client';

import type { ReactNode } from 'react';
import { RiArrowDownSLine } from '@remixicon/react';

export function Accordion({
  children,
  defaultOpen = false,
  title,
}: {
  children: ReactNode;
  defaultOpen?: boolean;
  title: ReactNode;
}) {
  return (
    <details
      className="group min-w-0 overflow-hidden rounded-lg border border-rule bg-surface shadow-card"
      open={defaultOpen}
    >
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-space-3 px-space-4 py-space-3 text-body-strong outline-none hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
        <span className="min-w-0">{title}</span>
        <RiArrowDownSLine
          aria-hidden="true"
          className="size-5 shrink-0 transition-transform duration-motion-fast group-open:rotate-180 motion-reduce:transition-none"
        />
      </summary>
      <div className="border-t border-rule px-space-4 py-space-3">
        {children}
      </div>
    </details>
  );
}
