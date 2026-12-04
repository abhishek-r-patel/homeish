// Exercise the demo-data card without touching a hosted database.
'use client';

import { DeveloperDemoDataCard } from '@/components/developer/demo-data-card';
import type { DemoSettings } from '@/core/demo/reset';
import { useState } from 'react';

const initialSettings: DemoSettings = {
  scheduleEnabled: true,
  scheduleWeekdays: [1],
  lastRunAt: null,
  lastRunResult: null,
  lastRunMessage: null,
};

export default function DeveloperDemoFixture() {
  const [settings, setSettings] = useState(initialSettings);
  return (
    <main className="mx-auto max-w-content-narrow p-space-5">
      <h1 className="mb-space-5 text-title">P61 demo data controls</h1>
      <DeveloperDemoDataCard
        demoName="Beta demo"
        resetAction={async () => {
          setSettings({
            ...settings,
            lastRunAt: '2026-12-03T00:00:00.000Z',
            lastRunResult: 'succeeded',
            lastRunMessage: 'Demo data and files were reset.',
          });
          return { ok: true, message: 'Demo data and files were reset.' };
        }}
        saveAction={async (formData) => {
          setSettings({
            ...settings,
            scheduleEnabled: formData.get('enabled') === 'true',
            scheduleWeekdays: formData
              .getAll('weekday')
              .map((value) => Number(value)),
          });
          return { ok: true, message: 'Demo reset schedule saved.' };
        }}
        settings={settings}
      />
    </main>
  );
}
