// Share module registry contracts and always-available setting schemas.
import { z } from 'zod';
import type { PermissionMap, SocietyRole } from '../permissions';
import type { ModuleKey } from './module-types';

export type ModuleNavigationItem = {
  href: string;
  label: string;
  permission: string;
  section?: string;
};

export const ADMIN_NAVIGATION_TOPICS = [
  'Today',
  'Gate & Security',
  'Money',
  'Residents & Homes',
  'Upkeep',
  'Community & Meetings',
  'Settings & Help',
] as const;

export const RESIDENT_NAVIGATION_TOPICS = [
  'My Home',
  'Get Help',
  'Society',
  'Have Your Say',
] as const;

export type NavigationTopic =
  | (typeof ADMIN_NAVIGATION_TOPICS)[number]
  | (typeof RESIDENT_NAVIGATION_TOPICS)[number];

export type ModuleDefinition = {
  core: boolean;
  defaultSettings: Readonly<Record<string, unknown>>;
  key: ModuleKey;
  name: string;
  navigation: Partial<
    Readonly<Record<SocietyRole, readonly ModuleNavigationItem[]>>
  >;
  permissions: PermissionMap;
  settingsAccess: Readonly<Record<string, 'admin' | 'developer'>>;
  settingsSchema: z.ZodType;
};

export const emptySettingsSchema = z.object({}).strict();
export const emptySettings: Readonly<Record<string, unknown>> = {};
export const emptySettingsAccess: Readonly<
  Record<string, 'admin' | 'developer'>
> = {};

export const visitorSettingsSchema = z
  .object({
    approval_timeout_minutes: z.number().int().min(1).max(30).optional(),
    overstay_hours: z.number().int().min(1).max(72).optional(),
    photo_required: z.boolean().optional(),
    guard_override_allowed: z.boolean().optional(),
    phone_required: z.boolean().optional(),
  })
  .strict();

export const deliverySettingsSchema = z
  .object({
    response_timeout_minutes: z.number().int().min(1).max(30).optional(),
    uncollected_days: z.number().int().min(1).max(90).optional(),
    leave_at_gate_enabled: z.boolean().optional(),
    multiple_desks_enabled: z.boolean().optional(),
    later_damage_photo_enabled: z.boolean().optional(),
  })
  .strict();
