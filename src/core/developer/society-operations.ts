// Developer-only operations for society, module and operations consoles.
import { AppError } from '../errors';
import {
  SOCIETY_LOGO_CONTENT_TYPES,
  verifyFileAttachment,
} from '../files/attachments';
import type { ModuleKey } from '../modules';
import { parseModuleSettings } from '../modules';
import type { RequestContext } from '../tenancy/request-context';
import type { DeveloperSocietyStatus } from './status';

import { rpc, throwDatabaseError, toJson } from './operation-context';
import { type SocietyInput } from './schemas';

export async function createSociety(
  context: RequestContext,
  input: SocietyInput,
): Promise<string> {
  return rpc(context, 'developer_create_society', {
    p_name: input.name,
    p_address: input.address ?? '',
    p_city: input.city ?? '',
    p_contact_email: input.contactEmail ?? '',
    p_contact_phone: input.contactPhone ?? '',
    p_timezone: input.timezone,
    p_currency: input.currency,
    p_unit_label: input.unitLabel,
    p_plan: input.plan ?? '',
    p_request_id: context.requestId,
  });
}

export async function updateSociety(
  context: RequestContext,
  societyId: string,
  input: SocietyInput,
) {
  return rpc(context, 'developer_update_society', {
    p_society_id: societyId,
    p_name: input.name,
    p_address: input.address ?? '',
    p_city: input.city ?? '',
    p_contact_email: input.contactEmail ?? '',
    p_contact_phone: input.contactPhone ?? '',
    p_timezone: input.timezone,
    p_currency: input.currency,
    p_unit_label: input.unitLabel,
    p_plan: input.plan ?? '',
    p_request_id: context.requestId,
  });
}

export async function updateSocietyLogo(
  context: RequestContext,
  societyId: string,
  logoPath: string | null,
) {
  const { data: before, error: lookupError } = await context.db
    .from('societies')
    .select('logo_path')
    .eq('id', societyId)
    .maybeSingle();
  if (lookupError) {
    throw new Error('Could not load the current society logo.', {
      cause: lookupError,
    });
  }
  if (!before) throw new AppError('NOT_FOUND');
  if (before.logo_path === logoPath) return;

  if (logoPath !== null) {
    await verifyFileAttachment(context, {
      bucket: 'society-assets',
      contentTypes: SOCIETY_LOGO_CONTENT_TYPES,
      ownerPath: `${societyId}/logos`,
      path: logoPath,
      societyId,
    });
  }

  type LogoRpcResult = {
    data: unknown;
    error: { code?: string; message: string } | null;
  };
  const logoDb = context.db as unknown as {
    rpc(name: string, args: Record<string, unknown>): Promise<LogoRpcResult>;
  };
  const result = await logoDb.rpc('developer_update_society_logo', {
    p_society_id: societyId,
    p_logo_path: logoPath,
    p_request_id: context.requestId,
  });
  if (result.error) throwDatabaseError(result.error);

  if (before.logo_path && before.logo_path !== logoPath) {
    const { error } = await context.db.storage
      .from('society-assets')
      .remove([before.logo_path]);
    if (error) {
      context.logger.warn('society.logo.orphan_cleanup_failed', {
        societyId,
      });
    }
  }
}

export async function setSocietyStatus(
  context: RequestContext,
  societyId: string,
  status: DeveloperSocietyStatus,
) {
  return rpc(context, 'developer_set_society_status', {
    p_society_id: societyId,
    p_status: status,
    p_request_id: context.requestId,
  });
}

export async function toggleModule(
  context: RequestContext,
  societyId: string,
  moduleKey: ModuleKey,
  enabled: boolean,
) {
  return rpc(context, 'developer_toggle_module', {
    p_society_id: societyId,
    p_module_key: moduleKey,
    p_enabled: enabled,
    p_request_id: context.requestId,
  });
}

export async function updateModuleSettings(
  context: RequestContext,
  societyId: string,
  moduleKey: ModuleKey,
  settings: unknown,
) {
  const parsed = parseModuleSettings(moduleKey, settings);
  return rpc(context, 'developer_update_module_settings', {
    p_society_id: societyId,
    p_module_key: moduleKey,
    p_settings: toJson(parsed),
    p_request_id: context.requestId,
  });
}

export async function createFirstAdmin(
  context: RequestContext,
  societyId: string,
  email: string,
) {
  return rpc(context, 'developer_create_first_admin', {
    p_society_id: societyId,
    p_email: email,
    p_request_id: context.requestId,
  });
}
