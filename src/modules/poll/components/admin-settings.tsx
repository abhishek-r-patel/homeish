// Render and save the society-wide regular poll voting setting.
'use client';
import { useUiTranslator } from '@/components/ui/language';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { pollSettingsInputSchema } from '@/modules/poll/schemas/poll-inputs';
import Link from 'next/link';
import { useId } from 'react';

export function PollSettingsView({
  settings,
  action,
}: {
  settings: { tenant_voting_default: boolean };
  action: ModuleFormAction;
}) {
  const { translate: t } = useUiTranslator();
  const id = useId();
  return (
    <section className="grid gap-space-4">
      <Link
        className="text-brand underline focus-visible:outline-2 focus-visible:outline-focus"
        href="/admin/polls"
      >
        {t('Back to Polls')}
      </Link>
      <h1 className="text-title font-semibold">{t('Poll Settings')}</h1>
      <Card
        title={t('Tenant Voting')}
        description={t(
          'This default applies when a vote is scheduled or opened. Each draft can override it until that point.',
        )}
      >
        <ModuleActionForm
          action={action}
          submitLabel={t('Save Settings')}
          successFeedback="toast"
          input={(form) =>
            pollSettingsInputSchema.parse({
              tenant_voting_default: form.get('tenantVotingDefault') === 'true',
            })
          }
        >
          <SelectInput
            id={`${id}-tenant-voting`}
            name="tenantVotingDefault"
            label={t(
              'Allow Eligible Tenants to Represent Their Unit by Default',
            )}
            value={String(settings.tenant_voting_default)}
            options={[
              { value: 'false', label: t('No — Owners Only') },
              { value: 'true', label: t('Yes — Owners and Tenants') },
            ]}
          />
        </ModuleActionForm>
      </Card>
    </section>
  );
}
