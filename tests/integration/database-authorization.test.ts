// Verify authorization helper stubs fail closed until their backing tables exist.
import { describe, expect, it } from 'vitest';
import {
  createTestDatabase,
  dbError,
  hasDatabase,
  newAuthUser,
} from './support/database';

describe.skipIf(!hasDatabase)('database authorization helpers', () => {
  it('fails closed for missing membership, roles and developer records', async () => {
    const database = await createTestDatabase();
    try {
      const userId = await database.asSuperuser((client) =>
        newAuthUser(client),
      );
      const result = await database.asRole(
        'authenticated',
        { sub: userId },
        (client) =>
          client.query<{
            developer: boolean;
            member: boolean;
            role: boolean;
            core: boolean;
            disabledModule: boolean;
            writable: boolean;
          }>(
            `
              select
                private.is_developer() as developer,
                private.is_member($1) as member,
                private.has_role($1, array['admin']::text[]) as role,
                private.module_enabled($1, 'core') as core,
                private.module_enabled($1, 'visitor') as "disabledModule",
                private.society_writable($1) as writable
            `,
            ['00000000-0000-0000-0000-000000000001'],
          ),
      );

      expect(result.rows[0]).toEqual({
        developer: false,
        member: false,
        role: false,
        core: true,
        disabledModule: false,
        writable: false,
      });
    } finally {
      await database.drop();
    }
  });

  it('does not expose private helpers to anonymous requests', async () => {
    const database = await createTestDatabase();
    try {
      const error = await dbError(
        database.asRole('anon', null, (client) =>
          client.query(
            "select private.is_member('00000000-0000-0000-0000-000000000001')",
          ),
        ),
      );
      expect(error.code).toBe('42501');
    } finally {
      await database.drop();
    }
  });

  it('keeps society guard wrappers authenticated-only', async () => {
    const database = await createTestDatabase();
    try {
      const result = await database.asSuperuser((client) =>
        client.query<{
          public_execute: boolean;
          anon_execute: boolean;
          authenticated_execute: boolean;
          service_role_execute: boolean;
          function_count: number;
        }>(
          `with target(name, args) as (
             values
               ('amenity_capacity_save', 15),
               ('amenity_equipment_hire_transition', 6),
               ('amenity_equipment_transition', 8),
               ('away_cancel', 4),
               ('away_helper_respond', 4),
               ('away_pending_requests_get', 1),
               ('away_schedule_return', 5),
               ('away_settings_get', 1),
               ('away_visit_respond', 5),
               ('away_visit_revoke', 4),
               ('directory_protection_renew', 4),
               ('directory_protections_own_get', 1),
               ('gate_activity_list', 7),
               ('gate_activity_share_list', 1),
               ('gate_activity_share_revoke', 4),
               ('gate_activity_summary', 4),
               ('household_flat_eligibility_get', 2),
               ('owner_residence_report', 5),
               ('owner_residence_submit', 7)
           )
           select
             bool_or(has_function_privilege('anon', p.oid, 'EXECUTE'))
               as anon_execute,
             bool_and(has_function_privilege('authenticated', p.oid, 'EXECUTE'))
               as authenticated_execute,
             bool_or(has_function_privilege('service_role', p.oid, 'EXECUTE'))
               as service_role_execute,
             bool_or(coalesce((
               select true
               from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) as acl
               where acl.grantee = 0 and acl.privilege_type = 'EXECUTE'
             ), false)) as public_execute,
             count(*)::int as function_count
           from pg_proc as p
           join pg_namespace as n on n.oid = p.pronamespace
           join target on target.name = p.proname and target.args = p.pronargs
           where n.nspname = 'public'
          `,
        ),
      );
      expect(result.rows).toEqual([
        {
          public_execute: false,
          anon_execute: false,
          authenticated_execute: true,
          service_role_execute: false,
          function_count: 19,
        },
      ]);
    } finally {
      await database.drop();
    }
  });
});
