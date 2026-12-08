// Exercise P65 support forms and ticket states with synthetic data and no Zoho call.
'use client';

import { useState } from 'react';
import { SupportContactForm } from '@/components/support/contact-form';
import { SupportTicketList } from '@/components/support/ticket-list';
import { SelectInput } from '@/components/ui/select-input';
import type { ModuleFormAction } from '@/components/ui/module-action-form';

type FixtureRole = 'resident' | 'committee' | 'admin' | 'hk_supervisor';

const submit: ModuleFormAction = async () => ({
  ok: true,
  data: { id: 'fixture-ticket', number: '1042', status: 'open' },
  message: 'Support ticket 1042 was created.',
});

export default function SupportFixturePage() {
  const [role, setRole] = useState<FixtureRole>('admin');
  return (
    <main className="mx-auto grid min-h-dvh max-w-content-default gap-space-5 px-space-4 py-space-6">
      <SelectInput
        id="fixture-support-role"
        label="Fixture role"
        onChange={(event) => setRole(event.target.value as FixtureRole)}
        options={[
          { value: 'resident', label: 'Resident' },
          { value: 'committee', label: 'Committee' },
          { value: 'admin', label: 'Admin' },
          { value: 'hk_supervisor', label: 'Housekeeping supervisor' },
        ]}
        value={role}
      />
      <section
        className="grid min-w-0 gap-space-4"
        aria-label="Contact support form"
      >
        <h1 className="text-title font-semibold">Contact Support</h1>
        <SupportContactForm
          action={submit}
          appVersion="fixture"
          canRaiseFor={role === 'admin' || role === 'committee'}
          initialReferenceId="ERR-ABCDEF1234"
          moduleName="Core"
          paused={false}
          people={[
            {
              id: '11111111-1111-4111-8111-111111111111',
              name: 'Test Resident',
              unit: 'A-101',
            },
            {
              id: '22222222-2222-4222-8222-222222222222',
              name: 'Test Supervisor',
              unit: null,
            },
          ]}
          screen="Fixture Support"
          userEmail="person@example.test"
          visibilityLabel="Only you and Homeish support"
        />
      </section>
      <section aria-label="Ticket states" className="grid min-w-0 gap-space-4">
        <h2 className="text-heading font-semibold">Ticket states</h2>
        <SupportTicketList
          locale="en"
          tickets={[
            {
              id: '33333333-3333-4333-8333-333333333333',
              zohoNumber: '1042',
              category: 'bug',
              subject: 'Screen does not continue',
              status: 'open',
              updatedAt: '2026-12-08T08:00:00.000Z',
              raisedBy: null,
              raisedFor: null,
            },
            {
              id: '44444444-4444-4444-8444-444444444444',
              zohoNumber: null,
              category: 'how_to',
              subject: 'How do I print this?',
              status: 'not_sent',
              updatedAt: '2026-12-08T07:00:00.000Z',
              raisedBy: null,
              raisedFor: null,
            },
            {
              id: '55555555-5555-4555-8555-555555555555',
              zohoNumber: null,
              category: 'access',
              subject: 'Sign-in question',
              status: 'failed',
              updatedAt: '2026-12-08T06:00:00.000Z',
              raisedBy: null,
              raisedFor: null,
            },
          ]}
        />
      </section>
    </main>
  );
}
