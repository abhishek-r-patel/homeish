// Show only the currently identified guard's unlocked P69 Duties.
import { DutyDetailView } from '@/components/duties/detail';
import { DutyGuardLock } from '@/components/duties/guard-lock';
import { DutyWorkspace } from '@/components/duties/workspace';
import { ErrorPanel } from '@/components/ui/feedback';
import { getDutyDetail, getDutyWorkspace } from '@/core/duties/operations';
import { getGuardDutyState } from '@/modules/guards/server/operations';
import { getRequestLocale } from '@/core/i18n/request-locale';
import { translateMessage } from '@/core/i18n/messages';

export const metadata = {
  title: 'Duties | Homeish',
  robots: { index: false, follow: false },
};

export default async function DutiesGuardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const queue =
    params.queue === 'history' || params.queue === 'upcoming'
      ? params.queue
      : 'my_shift';
  const selected = typeof params.duty === 'string' ? params.duty : null;
  const [locale, guard, workspace] = await Promise.all([
    getRequestLocale(),
    getGuardDutyState(),
    getDutyWorkspace(queue),
  ]);
  const detail = selected ? await getDutyDetail(selected) : null;
  if (guard.mode === 'shared' && !guard.currentGuard) {
    return (
      <ErrorPanel
        title={translateMessage(locale, 'Identify the Guard First')}
        message={translateMessage(
          locale,
          'Return to Gate Home and sign in with the current guard before opening Duties.',
        )}
      />
    );
  }
  return (
    <DutyWorkspace
      {...workspace}
      basePath="/guard/duties"
      locale={locale}
      queue={queue}
      sharedGuard={guard.mode === 'shared' ? guard.currentGuard : null}
    >
      {guard.mode === 'shared' && guard.currentGuard ? (
        <DutyGuardLock guard={guard.currentGuard} />
      ) : null}
      {detail ? <DutyDetailView canManage={false} detail={detail} /> : null}
    </DutyWorkspace>
  );
}
