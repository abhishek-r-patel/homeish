// Invite a resident into an active unit with explicit role and household flags.
'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import type { FormEvent } from 'react';
import { inviteResidentAction } from '@/app/(admin)/admin/members/actions';
import type { ServerActionResult } from '@/core/actions/server-action';
import type { listSocietyMembers } from '@/modules/members/server/operations';
import { Button } from '@/components/ui/button';
import { TextInput } from '@/components/ui/text-input';
import { useUiTranslator } from '@/components/ui/language';

type Unit = Awaited<ReturnType<typeof listSocietyMembers>>['units'][number];
const ROLES = [
  ['admin', 'Administrator'],
  ['committee', 'Committee'],
  ['guard', 'Guard'],
  ['hk_supervisor', 'Housekeeping supervisor'],
  ['resident', 'Resident'],
] as const;

export function InviteResidentForm({ units }: { units: readonly Unit[] }) {
  const { translate: t, translateFeedback } = useUiTranslator();
  const router = useRouter();
  const [result, setResult] = useState<ServerActionResult | null>(null);
  const [pending, startTransition] = useTransition();
  const [relationship, setRelationship] = useState<
    'owner' | 'tenant' | 'family'
  >('owner');
  const [isApprover, setIsApprover] = useState(true);
  if (!units.length) {
    return (
      <p className="text-body text-ink-muted">
        {t(
          'Add an active unit in Society Structure before inviting residents.',
        )}
      </p>
    );
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    startTransition(async () => {
      const nextResult = await inviteResidentAction(new FormData(form));
      setResult(nextResult);
      if (nextResult.ok) {
        form.reset();
        router.refresh();
      }
    });
  }
  return (
    <form className="grid gap-space-4" onSubmit={submit}>
      <TextInput
        id="invite-email"
        label={t('Email address')}
        name="email"
        required
        type="email"
      />
      <label
        className="grid gap-space-1 text-body-strong"
        htmlFor="invite-unit"
      >
        {t('Unit')}
        <select
          className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3 text-body text-ink focus-visible:outline-2 focus-visible:outline-focus"
          id="invite-unit"
          name="unitId"
          required
        >
          <option value="">{t('Choose a unit')}</option>
          {units.map((unit) => (
            <option key={unit.id} value={unit.id}>
              {unit.number}
            </option>
          ))}
        </select>
      </label>
      <label
        className="grid gap-space-1 text-body-strong"
        htmlFor="invite-relationship"
      >
        {t('Relationship')}
        <select
          className="min-h-12 rounded-md border border-rule-strong bg-surface px-space-3 text-body text-ink focus-visible:outline-2 focus-visible:outline-focus"
          id="invite-relationship"
          name="relationship"
          onChange={(event) => {
            const value = event.currentTarget.value;
            if (value === 'owner' || value === 'tenant' || value === 'family') {
              setRelationship(value);
              setIsApprover(value !== 'family');
            }
          }}
          value={relationship}
        >
          <option value="owner">{t('Owner')}</option>
          <option value="tenant">{t('Tenant')}</option>
          <option value="family">{t('Family')}</option>
        </select>
      </label>
      <fieldset className="grid gap-space-2">
        <legend className="text-body-strong">{t('Society roles')}</legend>
        <div className="flex flex-wrap gap-space-3">
          {ROLES.map(([value, label]) => (
            <label
              className="inline-flex min-h-10 items-center gap-space-2"
              key={value}
            >
              <input
                defaultChecked={value === 'resident'}
                name="roles"
                type="checkbox"
                value={value}
              />
              {t(label)}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap gap-space-4">
        <label className="inline-flex min-h-10 items-center gap-space-2">
          <input
            disabled={relationship === 'family'}
            name="isPrimary"
            type="checkbox"
          />
          {t('Primary resident')}
        </label>
        <label className="inline-flex min-h-10 items-center gap-space-2">
          <input
            checked={isApprover}
            name="isApprover"
            onChange={(event) => setIsApprover(event.currentTarget.checked)}
            type="checkbox"
          />
          {t('Can approve visitors')}
        </label>
      </div>
      <Button disabled={pending} loading={pending} type="submit">
        {t('Send invitation')}
      </Button>
      {result ? (
        <p
          aria-live="polite"
          className={`text-caption ${result.ok ? 'text-success' : 'text-danger'}`}
          role="status"
        >
          {result.message ? translateFeedback(result.message) : null}
          {!result.ok && result.fieldErrors
            ? ` ${Object.values(result.fieldErrors).map(translateFeedback).join(' ')}`
            : ''}
        </p>
      ) : null}
    </form>
  );
}
