// Exercise audited gate-number settings using only synthetic contacts.
'use client';

import { useState } from 'react';
import { LanguageProvider } from '@/components/language-provider';
import { GateContactsSettings } from '@/modules/guards/components/guard-controls';
import { Banner } from '@/components/ui/feedback';
import { gateContactPhoneSchema } from '@/modules/guards/server/gate-contacts';

export default function GateContactsFixturePage() {
  const [saved, setSaved] = useState<string[]>([]);
  return (
    <LanguageProvider initialLocale="en" mode="device">
      <main className="mx-auto grid min-h-dvh w-full max-w-content-default gap-space-5 px-space-4 py-space-6">
        <Banner tone="info">Synthetic gate contacts only.</Banner>
        <GateContactsSettings
          action={async (formData) => {
            const contacts = [0, 1, 2].flatMap((index) => {
              const label = String(formData.get(`label-${index}`) ?? '').trim();
              const phone = String(formData.get(`phone-${index}`) ?? '').trim();
              if (!label && !phone) return [];
              return [{ label, phone }];
            });
            for (const contact of contacts) {
              if (
                !contact.label ||
                !gateContactPhoneSchema.safeParse(contact.phone).success
              ) {
                return {
                  ok: false,
                  code: 'VALIDATION_FAILED',
                  message: 'Check the gate contact details.',
                  fieldErrors: {
                    phone: 'Enter a phone number with 3 to 15 digits.',
                  },
                };
              }
            }
            setSaved(
              contacts.map((contact) => `${contact.label}: ${contact.phone}`),
            );
            return { ok: true, message: 'Gate numbers updated.' };
          }}
          canManage
          contacts={[
            { label: 'Main gate', phone: '+91 98765 43210', sort_order: 0 },
          ]}
        />
        <output aria-label="Saved gate contacts">{saved.join(', ')}</output>
      </main>
    </LanguageProvider>
  );
}
