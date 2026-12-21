// Map each module to one Remix line icon and accent colour for navigation and home tiles.
import {
  RiAlarmWarningLine,
  RiApps2Line,
  RiArchiveStackLine,
  RiBardLine,
  RiBarChartBoxLine,
  RiBillLine,
  RiBuilding4Line,
  RiCalendarCheckLine,
  RiCalendarLine,
  RiCarLine,
  RiChat3Line,
  RiCheckboxLine,
  RiContactsBookLine,
  RiCoinsLine,
  RiDashboardLine,
  RiDashboard3Line,
  RiDoorLockLine,
  RiFileChartLine,
  RiFileShield2Line,
  RiFolderOpenLine,
  RiFlightTakeoffLine,
  RiFootprintLine,
  RiGiftLine,
  RiHammerLine,
  RiHistoryLine,
  RiHomeLine,
  RiIdCardLine,
  RiInboxLine,
  RiKey2Line,
  RiLineChartLine,
  RiListCheck3,
  RiMailLine,
  RiMegaphoneLine,
  RiMessage2Line,
  RiOrganizationChart,
  RiParkingBoxLine,
  RiPhoneLine,
  RiPieChart2Line,
  RiPresentationLine,
  RiQuestionLine,
  RiRoadMapLine,
  RiShieldCheckLine,
  RiShieldUserLine,
  RiSparklingLine,
  RiStore2Line,
  RiTaskLine,
  RiTeamLine,
  RiTimerLine,
  RiTodoLine,
  RiToolsLine,
  RiTranslate2,
  RiGroupLine,
  RiUserAddLine,
  RiUserFollowLine,
  RiUserSettingsLine,
  RiWalletLine,
} from '@remixicon/react';
import type { ModuleKey } from '@/core/modules';

type Accent =
  | 'indigo'
  | 'orange'
  | 'emerald'
  | 'pink'
  | 'sky'
  | 'violet'
  | 'teal'
  | 'amber';

type RemixLineIcon = typeof RiHomeLine;

const MODULE_VISUALS: Readonly<
  Record<ModuleKey, { icon: RemixLineIcon; accent: Accent }>
> = {
  core: { icon: RiHomeLine, accent: 'indigo' },
  visitor: { icon: RiUserFollowLine, accent: 'indigo' },
  delivery: { icon: RiInboxLine, accent: 'orange' },
  billing: { icon: RiBillLine, accent: 'emerald' },
  service_request: { icon: RiToolsLine, accent: 'pink' },
  staff: { icon: RiIdCardLine, accent: 'teal' },
  housekeeping: { icon: RiBardLine, accent: 'sky' },
  amc: { icon: RiTodoLine, accent: 'teal' },
  notice: { icon: RiMegaphoneLine, accent: 'amber' },
  amenity: { icon: RiCalendarCheckLine, accent: 'sky' },
  directory: { icon: RiContactsBookLine, accent: 'violet' },
  expense: { icon: RiWalletLine, accent: 'emerald' },
  tenancy: { icon: RiKey2Line, accent: 'amber' },
  document: { icon: RiFolderOpenLine, accent: 'amber' },
  parking: { icon: RiParkingBoxLine, accent: 'sky' },
  sos: { icon: RiAlarmWarningLine, accent: 'pink' },
  vendor: { icon: RiStore2Line, accent: 'orange' },
  patrol: { icon: RiShieldCheckLine, accent: 'indigo' },
  metering: { icon: RiDashboard3Line, accent: 'sky' },
  asset: { icon: RiArchiveStackLine, accent: 'violet' },
  home_services: { icon: RiHammerLine, accent: 'orange' },
  poll: { icon: RiCheckboxLine, accent: 'teal' },
  meeting: { icon: RiPresentationLine, accent: 'indigo' },
  event: { icon: RiGiftLine, accent: 'pink' },
  community: { icon: RiChat3Line, accent: 'violet' },
  language: { icon: RiTranslate2, accent: 'indigo' },
  major_works: { icon: RiRoadMapLine, accent: 'amber' },
};

const NAVIGATION_ICONS: Readonly<Record<string, RemixLineIcon>> = {
  '/admin': RiDashboardLine,
  '/admin/analytics': RiBarChartBoxLine,
  '/admin/reports': RiFileChartLine,
  '/admin/gate-activity': RiDoorLockLine,
  '/admin/communication': RiMessage2Line,
  '/admin/structure': RiOrganizationChart,
  '/admin/members': RiGroupLine,
  '/admin/settings': RiUserAddLine,
  '/admin/guards': RiShieldUserLine,
  '/admin/society-profile': RiBuilding4Line,
  '/admin/adoption': RiLineChartLine,
  '/admin/features': RiApps2Line,
  '/admin/calendar': RiCalendarLine,
  '/calendar': RiCalendarLine,
  '/admin/jobs': RiTimerLine,
  '/admin/action-plans': RiTaskLine,
  '/action-plans': RiTaskLine,
  '/admin/letters': RiMailLine,
  '/admin/contact-log': RiPhoneLine,
  '/admin/compliance': RiFileShield2Line,
  '/admin/history': RiHistoryLine,
  '/admin/whats-new': RiSparklingLine,
  '/admin/role-preview': RiUserSettingsLine,
  '/help': RiQuestionLine,
  '/household': RiTeamLine,
  '/away': RiFlightTakeoffLine,
  '/gate-activity': RiFootprintLine,
  '/housekeeping/rounds': RiListCheck3,
  '/guard/rounds': RiListCheck3,
  '/guard/directory': RiCarLine,
  '/budget': RiPieChart2Line,
  '/petty-cash': RiCoinsLine,
};

// Full class names so Tailwind can find them at build time.
const ACCENT_CLASSES: Readonly<Record<Accent, string>> = {
  indigo: 'bg-accent-indigo-tint text-accent-indigo',
  orange: 'bg-accent-orange-tint text-accent-orange',
  emerald: 'bg-accent-emerald-tint text-accent-emerald',
  pink: 'bg-accent-pink-tint text-accent-pink',
  sky: 'bg-accent-sky-tint text-accent-sky',
  violet: 'bg-accent-violet-tint text-accent-violet',
  teal: 'bg-accent-teal-tint text-accent-teal',
  amber: 'bg-accent-amber-tint text-accent-amber',
};

export function ModuleIcon({
  moduleKey,
  navigationHref,
  className = 'size-6',
}: {
  moduleKey: ModuleKey;
  navigationHref?: string;
  className?: string;
}) {
  const Icon =
    (navigationHref ? NAVIGATION_ICONS[navigationHref] : undefined) ??
    MODULE_VISUALS[moduleKey].icon;
  return <Icon aria-hidden="true" className={`shrink-0 ${className}`} />;
}

export function ModuleIconTile({
  moduleKey,
  size = 'md',
}: {
  moduleKey: ModuleKey;
  size?: 'sm' | 'md';
}) {
  const accent = ACCENT_CLASSES[MODULE_VISUALS[moduleKey].accent];
  const box = size === 'sm' ? 'size-10 rounded-md' : 'size-12 rounded-md';
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center ${box} ${accent}`}
    >
      <ModuleIcon
        className={size === 'sm' ? 'size-5' : 'size-6'}
        moduleKey={moduleKey}
      />
    </span>
  );
}
