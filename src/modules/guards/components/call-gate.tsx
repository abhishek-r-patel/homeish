// Open the phone dialler for the society's approved gate contacts.
'use client';

import { RiPhoneLine } from '@remixicon/react';
import { useUiTranslator } from '@/components/ui/language';
import type { GateContact } from '@/modules/guards/server/gate-contacts';

function dialTarget(phone: string) {
  return `tel:${phone.replace(/[^\d+]/g, '')}`;
}

export function CallGate({ contacts }: { contacts: readonly GateContact[] }) {
  const { translate: t } = useUiTranslator();
  if (contacts.length === 0) return null;
  const actionClass =
    'inline-flex min-h-12 items-center justify-center gap-space-2 rounded-md border border-rule-strong bg-surface px-space-4 text-body-strong text-ink transition-colors hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';
  if (contacts.length === 1) {
    const contact = contacts[0];
    return (
      <a className={actionClass} href={dialTarget(contact.phone)}>
        <RiPhoneLine aria-hidden="true" className="size-5" />
        {t('Call gate')}
        <span className="sr-only"> · {contact.label}</span>
      </a>
    );
  }
  return (
    <details className="relative">
      <summary className={`${actionClass} cursor-pointer list-none`}>
        <RiPhoneLine aria-hidden="true" className="size-5" />
        {t('Call gate')}
        <span className="sr-only"> · {t('Choose a gate to call')}</span>
      </summary>
      <ul className="absolute right-0 top-full z-30 mt-space-2 grid min-w-48 gap-space-1 rounded-lg border border-rule bg-surface p-space-2 shadow-overlay">
        {contacts.map((contact) => (
          <li key={contact.sort_order}>
            <a
              className="flex min-h-12 items-center gap-space-3 rounded-md px-space-3 text-body-strong hover:bg-surface-sunken"
              href={dialTarget(contact.phone)}
            >
              <RiPhoneLine
                aria-hidden="true"
                className="size-5 text-ink-muted"
              />
              <span className="grid">
                <span>{contact.label}</span>
                <span className="text-caption font-normal text-ink-muted">
                  {contact.phone}
                </span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}
