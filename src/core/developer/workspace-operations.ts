// Developer-only operations for society, module and operations consoles.
import { z } from 'zod';
import { callModuleRpc } from '../db/validated-rpc';
import { AppError, ValidationError } from '../errors';
import { QUICK_ACTION_KEYS } from '../home/quick-actions';
import type { ModuleKey } from '../modules';
import { parseModuleSettings } from '../modules';
import { isModuleKey, type SocietyRole } from '../permissions';
import type { RequestContext } from '../tenancy/request-context';

import { requireDeveloperContext, rpc } from './operation-context';
import {
  developerFeatureRequestSchema,
  developerUsageRowSchema,
  onboardingSchema,
  type DeveloperPageSize,
} from './schemas';

export async function getDeveloperSocieties(
  page = 1,
  pageSize: DeveloperPageSize = 25,
) {
  const context = await requireDeveloperContext();
  const client = context.db;
  const start = (page - 1) * pageSize;
  const { data, error, count } = await client
    .from('societies')
    .select('id, name, city, status, plan, created_at, updated_at', {
      count: 'exact',
    })
    .order('name', { ascending: true })
    .range(start, start + pageSize - 1);
  if (error) throw new Error('Could not load societies.', { cause: error });
  const societies = data ?? [];
  const ids = societies.map(({ id }) => id);
  if (ids.length === 0) {
    return {
      societies: [],
      page,
      pageSize,
      total: count ?? 0,
      totalPages: Math.ceil((count ?? 0) / pageSize),
    };
  }
  const { data: configs, error: configError } = await client
    .from('module_configs')
    .select('society_id, module_key')
    .in('society_id', ids)
    .eq('enabled', true);
  if (configError) {
    throw new Error('Could not load enabled modules.', { cause: configError });
  }
  const enabledCount = new Map<string, number>();
  for (const config of configs ?? []) {
    enabledCount.set(
      config.society_id,
      (enabledCount.get(config.society_id) ?? 0) + 1,
    );
  }
  const recentErrors = await Promise.all(
    ids.map(async (societyId) => {
      const { data: errorRow, error: logError } = await client
        .from('error_logs')
        .select('created_at')
        .eq('society_id', societyId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (logError) {
        throw new Error('Could not load the latest society error.', {
          cause: logError,
        });
      }
      return [societyId, errorRow?.created_at ?? null] as const;
    }),
  );
  const lastError = new Map(recentErrors);
  return {
    societies: societies.map((society) => ({
      ...society,
      enabledModuleCount: enabledCount.get(society.id) ?? 0,
      lastErrorAt: lastError.get(society.id) ?? null,
    })),
    page,
    pageSize,
    total: count ?? 0,
    totalPages: Math.ceil((count ?? 0) / pageSize),
  };
}

export async function getDeveloperSociety(societyId: string) {
  const context = await requireDeveloperContext();
  const client = context.db;
  const { data, error } = await client
    .from('societies')
    .select(
      'id, name, unit_label, address, city, contact_email, contact_phone, timezone, currency, logo_path, status, plan, gate_login_mode, guard_identification, hindi_available, created_at, created_by, updated_at, updated_by',
    )
    .eq('id', societyId)
    .maybeSingle();
  if (error) throw new Error('Could not load the society.', { cause: error });
  if (!data) throw new AppError('NOT_FOUND');
  return data;
}

export async function getDeveloperUsageOverview() {
  const context = await requireDeveloperContext();
  return callModuleRpc(
    context,
    'developer_usage_overview_get',
    {},
    z.array(developerUsageRowSchema),
    'Usage figures could not be loaded.',
  );
}

export async function getDeveloperCommitteeHistorySetting(societyId: string) {
  const context = await requireDeveloperContext();
  const { data, error } = await context.db
    .from('society_workspace_settings')
    .select('committee_change_history_enabled')
    .eq('society_id', societyId)
    .maybeSingle();
  if (error) {
    throw new Error('Could not load committee history access.', {
      cause: error,
    });
  }
  return data?.committee_change_history_enabled ?? false;
}

export async function setDeveloperCommitteeHistorySetting(
  context: RequestContext,
  societyId: string,
  enabled: boolean,
) {
  return callModuleRpc(
    context,
    'developer_committee_history_set',
    {
      p_society_id: z.uuid().parse(societyId),
      p_enabled: enabled,
      p_request_id: context.requestId,
    },
    z.object({ enabled: z.boolean() }),
    'Committee change-history access could not be saved.',
  );
}

export async function getDeveloperOnboarding(societyId: string) {
  const context = await requireDeveloperContext();
  return callModuleRpc(
    context,
    'developer_onboarding_record_get',
    { p_society_id: z.uuid().parse(societyId) },
    onboardingSchema,
    'The onboarding record could not be loaded.',
  );
}

export async function saveDeveloperOnboarding(
  context: RequestContext,
  input: {
    societyId: string;
    stage: 'agreed' | 'setting_up' | 'live' | 'paused';
    agreedModules: string[];
    goLiveOn: string | null;
    contactName: string | null;
    contactPhone: string | null;
    contactEmail: string | null;
    notes: string | null;
  },
) {
  return callModuleRpc(
    context,
    'developer_onboarding_record_save',
    {
      p_society_id: input.societyId,
      p_stage: input.stage,
      p_agreed_modules: input.agreedModules,
      p_go_live_on: input.goLiveOn,
      p_contact_name: input.contactName,
      p_contact_phone: input.contactPhone,
      p_contact_email: input.contactEmail,
      p_notes: input.notes,
    },
    z.null(),
    'The onboarding record could not be saved.',
  );
}

export async function getDeveloperFeatureRequests() {
  const context = await requireDeveloperContext();
  return callModuleRpc(
    context,
    'developer_feature_requests_get',
    {},
    z.array(developerFeatureRequestSchema),
    'Feature requests could not be loaded.',
  );
}

export async function setDeveloperFeatureRequestStatus(
  context: RequestContext,
  requestId: string,
  status: 'new' | 'agreed' | 'declined',
) {
  return callModuleRpc(
    context,
    'developer_feature_request_status_set',
    { p_request_id: requestId, p_status: status },
    z.null(),
    'The feature request status could not be saved.',
  );
}

export async function setResidentsJoinedPercent(
  context: RequestContext,
  societyId: string,
  percent: number,
) {
  return callModuleRpc(
    context,
    'society_residents_joined_percent_set',
    { p_society_id: societyId, p_percent: percent },
    z.null(),
    'The residents-joined threshold could not be saved.',
  );
}

export async function getDeveloperModules(societyId: string) {
  const context = await requireDeveloperContext();
  const client = context.db;
  const [modulesResult, configsResult] = await Promise.all([
    client
      .from('modules')
      .select('key, name, is_core, sort_order')
      .order('sort_order', { ascending: true }),
    client
      .from('module_configs')
      .select(
        'module_key, enabled, residents_visible, settings, updated_at, updated_by',
      )
      .eq('society_id', societyId),
  ]);
  if (modulesResult.error) {
    throw new Error('Could not load the module registry.', {
      cause: modulesResult.error,
    });
  }

  if (configsResult.error) {
    throw new Error('Could not load society module settings.', {
      cause: configsResult.error,
    });
  }
  const updatedByIds = [
    ...new Set(
      (configsResult.data ?? [])
        .map(({ updated_by }) => updated_by)
        .filter((userId): userId is string => userId !== null),
    ),
  ];
  const { data: profiles, error: profilesError } =
    updatedByIds.length > 0
      ? await context.db
          .from('profiles')
          .select('id, full_name')
          .in('id', updatedByIds)
      : { data: [], error: null };
  if (profilesError) {
    throw new Error('Could not load the module change history.', {
      cause: profilesError,
    });
  }
  const profileNames = new Map(
    (profiles ?? []).map(({ id, full_name }) => [id, full_name]),
  );
  const configs = new Map(
    (configsResult.data ?? []).map((config) => [config.module_key, config]),
  );
  return (modulesResult.data ?? []).flatMap((module) => {
    if (!isModuleKey(module.key)) return [];
    const moduleKey = module.key;
    const config = configs.get(moduleKey);
    return [
      {
        ...module,
        key: moduleKey,
        enabled: module.is_core || (config?.enabled ?? false),
        residentsVisible: module.is_core || (config?.residents_visible ?? true),
        settings: parseModuleSettings(moduleKey, config?.settings ?? {}),
        updatedAt: config?.updated_at ?? null,
        updatedBy: config?.updated_by ?? null,
        updatedByName: config?.updated_by
          ? (profileNames.get(config.updated_by) ?? 'Unknown')
          : null,
      },
    ];
  });
}

export async function getDeveloperWorkspaceControls(societyId: string) {
  const context = await requireDeveloperContext();
  const parsedSocietyId = z.uuid().safeParse(societyId);
  if (!parsedSocietyId.success) {
    throw new ValidationError({ societyId: 'Choose a valid society.' });
  }
  const [accessResult, overridesResult, defaultsResult] = await Promise.all([
    context.db
      .from('module_setting_access')
      .select('module_key, setting_key, admin_can_edit')
      .eq('society_id', societyId)
      .order('module_key')
      .order('setting_key'),
    context.db
      .from('workspace_quick_action_defaults')
      .select('role, action_keys')
      .eq('society_id', societyId),
    context.db
      .from('workspace_quick_action_defaults')
      .select('role, action_keys')
      .is('society_id', null),
  ]);
  if (accessResult.error) {
    throw new Error('Could not load setting-edit access.', {
      cause: accessResult.error,
    });
  }
  if (overridesResult.error || defaultsResult.error) {
    throw new Error('Could not load quick-action defaults.', {
      cause: overridesResult.error ?? defaultsResult.error,
    });
  }
  const actionKeys = new Set<string>(QUICK_ACTION_KEYS);
  const parseActions = (
    rows: readonly { role: string; action_keys: string[] }[],
  ) =>
    rows.flatMap((row) => {
      if (!row.action_keys.every((key) => actionKeys.has(key))) {
        throw new Error('A stored quick-action key is unsupported.');
      }
      return [{ role: row.role, actionKeys: row.action_keys }];
    });
  return {
    settingAccess: accessResult.data,
    quickActionOverrides: parseActions(overridesResult.data),
    quickActionDefaults: parseActions(defaultsResult.data),
  };
}

export async function updateModuleSettingAccess(
  context: RequestContext,
  societyId: string,
  moduleKey: ModuleKey,
  settingKey: string,
  adminCanEdit: boolean,
) {
  return rpc(context, 'module_setting_access_set', {
    p_society_id: societyId,
    p_module_key: moduleKey,
    p_setting_key: settingKey,
    p_admin_can_edit: adminCanEdit,
  });
}

export async function setResidentModuleVisibility(
  context: RequestContext,
  societyId: string,
  moduleKey: ModuleKey,
  residentsVisible: boolean,
) {
  return callModuleRpc(
    context,
    'developer_resident_visibility_set',
    {
      p_society_id: z.uuid().parse(societyId),
      p_module_key: moduleKey,
      p_residents_visible: residentsVisible,
      p_request_id: context.requestId,
    },
    z.object({ residentsVisible: z.boolean() }),
    'Resident module visibility could not be saved.',
  );
}

export async function updateQuickActionDefaults(
  context: RequestContext,
  societyId: string | null,
  role: SocietyRole,
  actionKeys: string[],
) {
  return callModuleRpc(
    context,
    'workspace_quick_action_defaults_save',
    {
      p_society_id: societyId,
      p_role: role,
      p_action_keys: actionKeys,
    },
    z.null(),
    'Quick-action defaults could not be saved.',
  );
}

export async function resetQuickActionDefaults(
  context: RequestContext,
  societyId: string,
  role: SocietyRole,
) {
  return rpc(context, 'workspace_quick_action_defaults_reset', {
    p_society_id: societyId,
    p_role: role,
  });
}
