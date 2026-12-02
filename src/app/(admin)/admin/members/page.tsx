// Society member directory and household occupancy management.
import { BulkImportControl } from '@/components/home/bulk-import';
import { FeatureTabs } from '@/components/home/feature-tabs';
import { ErrorPanel } from '@/components/ui/feedback';
import { Card } from '@/components/ui/record-display';
import { AppError } from '@/core/errors';
import { getFeatureTabs } from '@/core/home/feature-tabs';
import { translateMessage } from '@/core/i18n/messages';
import { getRequestLocale } from '@/core/i18n/request-locale';
import { InviteResidentForm } from '@/modules/members/components/invite-resident-form';
import { MemberDirectory } from '@/modules/members/components/member-controls';
import { PendingRegistrations } from '@/modules/members/components/registration-controls';
import { listSocietyMembers } from '@/modules/members/server/operations';

export const metadata = {
  title: 'People | Homeish',
  robots: { index: false, follow: false },
};

export default async function MembersPage() {
  const locale = await getRequestLocale();
  const t = (source: string) => translateMessage(locale, source);
  let directory: Awaited<ReturnType<typeof listSocietyMembers>> | null = null;
  let loadError: unknown;
  try {
    directory = await listSocietyMembers();
  } catch (error) {
    loadError = error;
  }
  if (!directory) {
    if (loadError instanceof AppError && loadError.code === 'FORBIDDEN') {
      return (
        <ErrorPanel
          message={t(
            'Sign in with an administrator or committee account for this society.',
          )}
          title={t('Member access is restricted')}
        />
      );
    }
    throw loadError;
  }

  const featureTabs = await getFeatureTabs('people');
  return (
    <section className="grid gap-space-5">
      <FeatureTabs items={featureTabs} />
      <header className="grid gap-space-2">
        <h1 className="text-title font-semibold">{t('People')}</h1>
        <p className="text-body text-ink-muted">
          {t(
            'Invite residents, manage society roles and keep unit occupancy history.',
          )}
        </p>
      </header>
      {directory.canManage ? (
        <>
          <Card
            description={t('Review requests made with the society join code.')}
            title={t('Pending registrations')}
          >
            <PendingRegistrations
              registrations={directory.members.filter(
                (member) => member.status === 'pending_approval',
              )}
            />
          </Card>
          <Card
            description={t(
              'Invitations are linked when the resident signs in with this email address.',
            )}
            title={t('Invite a resident')}
          >
            <InviteResidentForm units={directory.units} />
          </Card>
          <Card
            description={t(
              'Preview is read-only. Every valid invitation is saved together; one error cancels the whole import.',
            )}
            title={t('Import residents from CSV')}
          >
            <BulkImportControl kind="residents" />
          </Card>
        </>
      ) : null}
      <Card title={t('Society members')}>
        <MemberDirectory directory={directory} />
      </Card>
    </section>
  );
}
