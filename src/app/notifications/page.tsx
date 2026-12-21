// Render the signed-in user's notification inbox.
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AppError } from '@/core/errors';
import { NotificationRealtimeRefresh } from '@/components/notifications/notification-realtime-refresh';
import { PushSubscriptionControl } from '@/components/notifications/push-subscription-control';
import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from './actions';
import { listNotifications } from '@/core/notifications/operations';
import { notificationPath } from '@/core/notifications/links';
import { getRequestLocale } from '@/core/i18n/request-locale';
import { translateMessage } from '@/core/i18n/messages';
import { formatLocalizedDateTime } from '@/core/i18n/format';
import { StaffAlerts } from '@/components/notifications/staff-alerts';
import { getStaffNotificationTopics } from '@/core/notifications/topic-settings';

function notificationHref(entityType: string | null, entityId: string | null) {
  return notificationPath(entityType, entityId, (value) => value.length > 0);
}

export default async function NotificationsPage() {
  const locale = await getRequestLocale();
  const t = (source: string) => translateMessage(locale, source);
  let notifications: Awaited<ReturnType<typeof listNotifications>>;
  try {
    notifications = await listNotifications();
  } catch (error) {
    if (
      error instanceof AppError &&
      ['UNAUTHENTICATED', 'SESSION_EXPIRED'].includes(error.code)
    ) {
      redirect('/login');
    }
    throw error;
  }
  const indiaDay = (value: Date) =>
    new Intl.DateTimeFormat('en-CA', {
      day: '2-digit',
      month: '2-digit',
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
    }).format(value);
  const today = indiaDay(new Date());
  const staffTopics = await getStaffNotificationTopics();
  const notificationGroups = [
    {
      id: 'today',
      label: t('Today'),
      items: notifications.filter(
        (notification) => indiaDay(new Date(notification.created_at)) === today,
      ),
    },
    {
      id: 'earlier',
      label: t('Earlier'),
      items: notifications.filter(
        (notification) => indiaDay(new Date(notification.created_at)) !== today,
      ),
    },
  ];

  return (
    <div className="mx-auto grid max-w-content-default gap-space-5">
      <NotificationRealtimeRefresh />
      <header className="flex flex-wrap items-start justify-between gap-space-4">
        <div>
          <h1 className="text-heading font-semibold text-ink">
            {t('Notifications')}
          </h1>
          <p className="mt-space-2 text-body text-ink-muted">
            {t('Updates for your account and household.')}
          </p>
        </div>
        {notifications.some((notification) => !notification.read_at) ? (
          <form action={markAllNotificationsReadAction}>
            <button
              className="min-h-12 rounded-md border border-rule-strong px-space-4 text-body-strong text-brand focus-visible:outline-2 focus-visible:outline-focus"
              type="submit"
            >
              {t('Mark All as Read')}
            </button>
          </form>
        ) : null}
      </header>

      <section
        aria-label={t('Device Alerts')}
        className="grid gap-space-3 rounded-lg border border-rule bg-surface p-space-4"
      >
        <div>
          <h2 className="text-body-strong font-semibold text-ink">
            {t('Device Alerts')}
          </h2>
          <p className="mt-space-1 text-caption text-ink-muted">
            {t('Choose whether this device can receive short push alerts.')}
          </p>
        </div>
        <PushSubscriptionControl />
      </section>
      <StaffAlerts topics={staffTopics} />

      {notifications.length === 0 ? (
        <div className="py-space-8 text-center">
          <h2 className="text-title font-semibold text-ink">
            {t("You're All Caught Up")}
          </h2>
          <p className="mt-space-2 text-body text-ink-muted">
            {t('New updates will appear here.')}
          </p>
        </div>
      ) : (
        <div className="grid gap-space-5">
          {notificationGroups.map((group) =>
            group.items.length ? (
              <section
                aria-labelledby={`notifications-${group.id}`}
                className="grid gap-space-3"
                key={group.id}
              >
                <h2
                  className="text-subheading font-semibold"
                  id={`notifications-${group.id}`}
                >
                  {group.label}
                </h2>
                <ol
                  aria-label={group.label}
                  className="overflow-hidden rounded-lg border border-rule bg-surface shadow-card [&>li]:border-b [&>li]:border-rule [&>li:last-child]:border-b-0"
                >
                  {group.items.map((notification) => {
                    const href = notificationHref(
                      notification.entity_type,
                      notification.entity_id,
                    );
                    const unread = !notification.read_at;
                    return (
                      <li
                        className={`relative p-space-4 ${unread ? 'bg-brand-tint/30 before:absolute before:inset-y-0 before:left-0 before:w-1 before:bg-brand' : ''}`}
                        key={notification.id}
                      >
                        <article className="grid gap-space-2">
                          <div className="flex flex-wrap items-start justify-between gap-space-3">
                            <div className="flex min-w-0 items-center gap-space-2">
                              {unread ? (
                                <span className="rounded-full bg-brand-tint px-space-2 py-space-1 text-micro font-semibold text-brand">
                                  {t('Unread')}
                                </span>
                              ) : null}
                              <h3 className="text-body-strong font-semibold text-ink">
                                {href ? (
                                  <Link
                                    className="underline-offset-4 hover:underline"
                                    href={href}
                                  >
                                    {notification.title}
                                  </Link>
                                ) : (
                                  notification.title
                                )}
                              </h3>
                            </div>
                            <time
                              className="text-caption text-ink-muted"
                              dateTime={notification.created_at}
                            >
                              {formatLocalizedDateTime(
                                new Date(notification.created_at),
                                locale,
                                {
                                  dateStyle: 'medium',
                                  timeStyle: 'short',
                                  timeZone: 'Asia/Kolkata',
                                },
                              )}
                            </time>
                          </div>
                          <p className="text-body text-ink-muted">
                            {notification.body}
                          </p>
                          {unread ? (
                            <form action={markNotificationReadAction}>
                              <input
                                name="notificationId"
                                type="hidden"
                                value={notification.id}
                              />
                              <button
                                className="min-h-12 rounded-md px-space-2 text-caption font-semibold text-brand underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-focus"
                                type="submit"
                              >
                                {t('Mark as Read')}
                              </button>
                            </form>
                          ) : null}
                        </article>
                      </li>
                    );
                  })}
                </ol>
              </section>
            ) : null,
          )}
        </div>
      )}
    </div>
  );
}
