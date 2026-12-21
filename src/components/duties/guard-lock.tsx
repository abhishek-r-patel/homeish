// Lock and freshly unlock Duties on a shared gate account.
'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  lockDutyGuardAction,
  unlockDutyGuardAction,
} from '@/app/duties/actions';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { TextInput } from '@/components/ui/text-input';
import { useUiTranslator } from '@/components/ui/language';
import { dutyGuardUnlockInputSchema } from '@/core/duties/schemas';

export function DutyGuardLock({
  guard,
}: {
  guard: { id: string; name: string };
}) {
  const { translate: t } = useUiTranslator();
  const router = useRouter();
  const [unlocked, setUnlocked] = useState(false);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lock = useCallback(async () => {
    await lockDutyGuardAction();
    setUnlocked(false);
    router.refresh();
  }, [router]);
  useEffect(() => {
    if (!unlocked) return;
    const scheduleLock = () => {
      if (idleTimer.current) clearTimeout(idleTimer.current);
      idleTimer.current = setTimeout(() => void lock(), 5 * 60_000);
    };
    const hide = () => {
      if (document.hidden) void lock();
    };
    scheduleLock();
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', hide);
    window.addEventListener('pointerdown', scheduleLock);
    window.addEventListener('keydown', scheduleLock);
    return () => {
      if (idleTimer.current) clearTimeout(idleTimer.current);
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pointerdown', scheduleLock);
      window.removeEventListener('keydown', scheduleLock);
    };
  }, [lock, unlocked]);
  return (
    <Card
      title={t('Duties for {name}', { name: guard.name })}
      description={t(
        'Duties is locked separately from the gate. Enter the same guard’s personal PIN.',
      )}
    >
      <ModuleActionForm
        action={unlockDutyGuardAction}
        submitLabel={t('Unlock Duties')}
        onSaved={() => setUnlocked(true)}
        input={(form) =>
          dutyGuardUnlockInputSchema.parse({ pin: form.get('pin') })
        }
      >
        <TextInput
          autoComplete="off"
          id="duty-unlock-pin"
          inputMode="numeric"
          label={t('Personal PIN')}
          maxLength={6}
          name="pin"
          pattern="[0-9]{4,6}"
          required
          type="password"
        />
      </ModuleActionForm>
      <ModuleActionForm
        action={lockDutyGuardAction}
        submitLabel={t('Lock Duties')}
        successFeedback="toast"
        input={() => ({})}
      >
        <span />
      </ModuleActionForm>
    </Card>
  );
}
