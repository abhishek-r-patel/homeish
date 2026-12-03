// Developer-only operations for society, module and operations consoles.
import type { Database } from '../db/database.types';
import { AppError } from '../errors';
import type { RequestContext } from '../tenancy/request-context';

import { requireDeveloperContext, rpc } from './operation-context';
import { type AuditFilters, type ErrorFilters } from './schemas';

export async function setErrorStatus(
  context: RequestContext,
  errorId: string,
  status: 'resolved' | 'ignored',
  note: string | null,
) {
  return rpc(context, 'developer_set_error_status', {
    p_error_id: errorId,
    p_status: status,
    p_note: note ?? '',
    p_request_id: context.requestId,
  });
}

export async function listDeveloperErrors(filters: ErrorFilters) {
  const context = await requireDeveloperContext();
  const client = context.db;
  if (filters.referenceId) {
    const { data, error } = await client
      .from('error_logs')
      .select('*')
      .eq('reference_id', filters.referenceId)
      .maybeSingle();
    if (error)
      throw new Error('Could not look up the error.', { cause: error });
    return {
      rows: data ? [errorRowWithProblemLabel(data)] : [],
      total: data ? 1 : 0,
    };
  }

  let query = client
    .from('error_logs')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .order('id', { ascending: false });
  if (filters.societyId) query = query.eq('society_id', filters.societyId);
  if (filters.moduleKey) query = query.eq('module_key', filters.moduleKey);
  if (filters.severity) query = query.eq('severity', filters.severity);
  if (filters.status) query = query.eq('status', filters.status);
  if (filters.source) query = query.eq('source', filters.source);
  if (filters.userId) query = query.eq('user_id', filters.userId);
  if (filters.from) query = query.gte('created_at', istMidnight(filters.from));
  if (filters.before) {
    query = query.lt('created_at', istMidnight(filters.before));
  }
  if (filters.text) {
    const literal = filters.text.replace(/[\\%_]/g, '\\$&');
    query = query.ilike('message', `%${literal}%`);
  }
  const start = (filters.page - 1) * filters.pageSize;
  const { data, error, count } = await query.range(
    start,
    start + filters.pageSize - 1,
  );
  if (error) throw new Error('Could not load error logs.', { cause: error });
  return {
    rows: (data ?? []).map(errorRowWithProblemLabel),
    total: count ?? 0,
  };
}

export function errorRowWithProblemLabel<
  Row extends Database['public']['Tables']['error_logs']['Row'],
>(row: Row) {
  const problemLabel =
    'problem_label' in row && typeof row.problem_label === 'string'
      ? row.problem_label
      : null;
  return { ...row, problem_label: problemLabel };
}

export function istMidnight(date: string): string {
  return new Date(`${date}T00:00:00+05:30`).toISOString();
}

export async function getDeveloperError(errorId: string) {
  const context = await requireDeveloperContext();
  const { data, error } = await context.db
    .from('error_logs')
    .select('*')
    .eq('id', errorId)
    .maybeSingle();
  if (error)
    throw new Error('Could not load the error details.', { cause: error });
  if (!data) throw new AppError('NOT_FOUND');
  return errorRowWithProblemLabel(data);
}

export async function listDeveloperAudit(filters: AuditFilters) {
  const context = await requireDeveloperContext();
  const client = context.db;
  let query = client
    .from('audit_logs')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .order('id', { ascending: false });
  if (filters.societyId) query = query.eq('society_id', filters.societyId);
  if (filters.actorId) query = query.eq('actor_id', filters.actorId);
  if (filters.action) query = query.eq('action', filters.action);
  if (filters.entityType) query = query.eq('entity_type', filters.entityType);
  if (filters.from) query = query.gte('created_at', istMidnight(filters.from));
  if (filters.before) {
    query = query.lt('created_at', istMidnight(filters.before));
  }
  const start = (filters.page - 1) * filters.pageSize;
  const { data, error, count } = await query.range(
    start,
    start + filters.pageSize - 1,
  );
  if (error) throw new Error('Could not load audit logs.', { cause: error });
  const rows = data ?? [];
  const societyIds = [
    ...new Set(
      rows
        .map(({ society_id }) => society_id)
        .filter((societyId): societyId is string => societyId !== null),
    ),
  ];
  const actorIds = [
    ...new Set(
      rows
        .map(({ actor_id }) => actor_id)
        .filter((actorId): actorId is string => actorId !== null),
    ),
  ];
  const [societiesResult, profilesResult] = await Promise.all([
    societyIds.length > 0
      ? client.from('societies').select('id, name').in('id', societyIds)
      : Promise.resolve({ data: [], error: null }),
    actorIds.length > 0
      ? client.from('profiles').select('id, full_name').in('id', actorIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (societiesResult.error) {
    throw new Error('Could not load audit society names.', {
      cause: societiesResult.error,
    });
  }
  if (profilesResult.error) {
    throw new Error('Could not load audit actor names.', {
      cause: profilesResult.error,
    });
  }
  const societyNames = new Map(
    (societiesResult.data ?? []).map(({ id, name }) => [id, name]),
  );
  const actorNames = new Map(
    (profilesResult.data ?? []).map(({ id, full_name }) => [id, full_name]),
  );
  return {
    rows: rows.map((row) => ({
      ...row,
      societyName: row.society_id
        ? (societyNames.get(row.society_id) ?? 'Unknown')
        : 'Platform',
      actorName: row.actor_id
        ? (actorNames.get(row.actor_id) ?? 'Unknown')
        : 'System',
    })),
    total: count ?? 0,
  };
}

export async function getDeveloperHealthSummary() {
  const context = await requireDeveloperContext();
  return rpc(context, 'developer_health_summary', {});
}

export async function getDeveloperDailyJobHealthSummary() {
  const context = await requireDeveloperContext();
  return rpc(context, 'daily_job_health_summary', {});
}
