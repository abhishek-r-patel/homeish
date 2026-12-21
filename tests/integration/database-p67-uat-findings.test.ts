// Verify the refreshed demo seed includes broad, attributable change history.
import { describe, expect, it } from 'vitest';
import { createTestDatabase, hasDatabase } from './support/database';

describe.skipIf(!hasDatabase)('database demo seed change history', () => {
  it('records realistic, attributable history for both demo societies', async () => {
    const database = await createTestDatabase();
    try {
      await database.asRole(
        'service_role',
        { role: 'service_role' },
        (client) =>
          client.query('select public.demo_seed_apply($1, $2)', [
            '2026-12-03',
            'demo-v2-history-test',
          ]),
        { commit: true },
      );

      const history = await database.asSuperuser((client) =>
        client.query<{
          slug: string;
          entryCount: number;
          actionCount: number;
          entityTypeCount: number;
          missingActors: number;
          oldestEntry: string;
          newestEntry: string;
        }>(`
          select
            society.slug,
            count(audit.id)::integer as "entryCount",
            count(distinct audit.action)::integer as "actionCount",
            count(distinct audit.entity_type)::integer as "entityTypeCount",
            count(*) filter (
              where audit.actor_id is not null and profile.id is null
            )::integer as "missingActors",
            min(audit.created_at)::text as "oldestEntry",
            max(audit.created_at)::text as "newestEntry"
          from public.societies as society
          left join public.audit_logs as audit
            on audit.society_id = society.id
          left join public.profiles as profile
            on profile.id = audit.actor_id
          where society.is_demo
          group by society.slug
          order by society.slug
        `),
      );

      expect(history.rows).toHaveLength(2);
      for (const row of history.rows) {
        expect(row.entryCount).toBeGreaterThan(100);
        expect(row.actionCount).toBeGreaterThan(20);
        expect(row.entityTypeCount).toBeGreaterThan(10);
        expect(row.missingActors).toBe(0);
        expect(new Date(row.oldestEntry).getTime()).toBeLessThan(
          new Date('2026-06-06T00:00:00Z').getTime(),
        );
        expect(new Date(row.newestEntry).getTime()).toBeGreaterThan(
          new Date('2026-11-26T00:00:00Z').getTime(),
        );
      }
    } finally {
      await database.drop();
    }
  });
});
