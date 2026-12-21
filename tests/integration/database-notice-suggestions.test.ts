// Verify private suggestion intake, replay and the society-local daily race limit.
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  createTestDatabase,
  dbError,
  hasDatabase,
  newAuthUser,
} from './support/database';

describe.skipIf(!hasDatabase)('database notice suggestions', () => {
  it('serialises the five-per-day limit without exposing another resident history', async () => {
    const database = await createTestDatabase();
    try {
      const fixture = await database.asSuperuser(async (client) => {
        const admin = await newAuthUser(client, 'suggest-admin@example.test');
        const resident = await newAuthUser(
          client,
          'suggest-resident@example.test',
        );
        const other = await newAuthUser(client, 'suggest-other@example.test');
        await client.query(
          `insert into public.profiles (id, email, full_name)
           values ($1, $2, 'Suggestion Admin'),
                  ($3, $4, 'Suggestion Resident'),
                  ($5, $6, 'Other Resident')`,
          [
            admin,
            'suggest-admin@example.test',
            resident,
            'suggest-resident@example.test',
            other,
            'suggest-other@example.test',
          ],
        );
        const society = (
          await client.query<{ id: string }>(
            `insert into public.societies (name, created_by)
             values ('Suggestion Society', $1) returning id`,
            [admin],
          )
        ).rows[0]!.id;
        await client.query(
          `insert into public.module_configs
             (society_id, module_key, enabled, settings)
           values ($1, 'core', true, '{}'::jsonb),
                  ($1, 'notice', true, '{}'::jsonb)`,
          [society],
        );
        const memberships = (
          await client.query<{ id: string; user_id: string }>(
            `insert into public.memberships
               (society_id, user_id, roles, status)
             values ($1, $2, ARRAY['admin']::text[], 'active'),
                    ($1, $3, ARRAY['resident']::text[], 'active'),
                    ($1, $4, ARRAY['resident']::text[], 'active')
             returning id, user_id`,
            [society, admin, resident, other],
          )
        ).rows;
        const residentMembership = memberships.find(
          (row) => row.user_id === resident,
        )!.id;
        const block = (
          await client.query<{ id: string }>(
            `insert into public.blocks (society_id, name, created_by)
             values ($1, 'A', $2) returning id`,
            [society, admin],
          )
        ).rows[0]!.id;
        const unit = (
          await client.query<{ id: string }>(
            `insert into public.units
               (society_id, block_id, number, created_by)
             values ($1, $2, '101', $3) returning id`,
            [society, block, admin],
          )
        ).rows[0]!.id;
        const occupant = (
          await client.query<{ id: string }>(
            `insert into public.unit_occupants
               (society_id, unit_id, membership_id, relationship, is_primary,
                status, created_by)
             values ($1, $2, $3, 'owner', true, 'active', $4)
             returning id`,
            [society, unit, residentMembership, admin],
          )
        ).rows[0]!.id;
        return { society, admin, resident, other, occupant };
      });
      const submit = (requestId: string, text: string) =>
        database.asRole(
          'authenticated',
          { sub: fixture.resident },
          (client) =>
            client.query(
              `select public.notice_suggestion_submit(
                 $1, $2, $3, 'suggest-submit'
               ) as result`,
              [fixture.society, text, requestId],
            ),
          { commit: true },
        );
      const requestIds = Array.from({ length: 6 }, () => randomUUID());
      for (let index = 0; index < 4; index += 1) {
        const result = await submit(requestIds[index]!, `Suggestion ${index}`);
        expect(result.rows[0]!.result).toMatchObject({
          status: 'new',
          text: `Suggestion ${index}`,
        });
      }
      const racing = await Promise.allSettled([
        submit(requestIds[4]!, 'Fifth suggestion'),
        submit(requestIds[5]!, 'Sixth suggestion'),
      ]);
      expect(
        racing.filter(({ status }) => status === 'fulfilled'),
      ).toHaveLength(1);
      const rejected = racing.find(({ status }) => status === 'rejected');
      const error = rejected?.status === 'rejected' ? rejected.reason : null;
      expect(error?.cause?.code ?? error?.code).toBe('54000');

      const winner =
        racing[0]?.status === 'fulfilled' ? requestIds[4]! : requestIds[5]!;
      const winnerText =
        winner === requestIds[4] ? 'Fifth suggestion' : 'Sixth suggestion';
      const replay = await submit(winner, winnerText);
      expect(replay.rows[0]!.result).toMatchObject({ status: 'new' });
      await expect(
        dbError(submit(winner, 'Changed text must conflict')),
      ).resolves.toMatchObject({ code: '23505' });
      const own = await database.asRole(
        'authenticated',
        { sub: fixture.resident },
        (client) =>
          client.query(`select public.notice_suggestions_own($1, 50)`, [
            fixture.society,
          ]),
      );
      expect(own.rows[0]!.notice_suggestions_own).toHaveLength(5);
      const toAnswer = own.rows[0]!.notice_suggestions_own[0] as {
        id: string;
      };
      const asAdmin = (query: string, params: unknown[]) =>
        database.asRole(
          'authenticated',
          { sub: fixture.admin },
          (client) => client.query(query, params),
          { commit: true },
        );
      await asAdmin(`select public.notice_suggestion_review($1, $2, $3)`, [
        fixture.society,
        toAnswer.id,
        'review',
      ]);
      const draft = (
        await asAdmin(
          `select public.notice_suggestion_answer_save(
             $1, $2, 'We will discuss the safer arrangement.', null, $3
           ) as result`,
          [fixture.society, toAnswer.id, 'answer-draft'],
        )
      ).rows[0]!.result as { updated_at: string };
      const queue = (
        await asAdmin(
          `select public.notice_suggestions_queue($1, 100) as result`,
          [fixture.society],
        )
      ).rows[0]!.result as {
        id: string;
        draft_answer: { text: string } | null;
      }[];
      expect(
        queue.find(({ id }) => id === toAnswer.id)?.draft_answer?.text,
      ).toBe('We will discuss the safer arrangement.');
      await asAdmin(`select public.notice_suggestion_release($1, $2, $3, $4)`, [
        fixture.society,
        toAnswer.id,
        draft.updated_at,
        'answer-release',
      ]);
      const answeredOwn = await database.asRole(
        'authenticated',
        { sub: fixture.resident },
        (client) =>
          client.query(`select public.notice_suggestions_own($1, 50)`, [
            fixture.society,
          ]),
      );
      const answered = (
        answeredOwn.rows[0]!.notice_suggestions_own as {
          id: string;
          answer: { text: string } | null;
        }[]
      ).find(({ id }) => id === toAnswer.id);
      expect(answered?.answer?.text).toBe(
        'We will discuss the safer arrangement.',
      );
      const outcome = (
        await asAdmin(
          `select public.notice_suggestion_publish_outcome(
             $1, $2, 'Bicycle lock arrangement',
             'The society will keep bicycle parking access clear.',
             'all', ARRAY[]::uuid[], true, $3, $4
           ) as result`,
          [fixture.society, toAnswer.id, randomUUID(), 'outcome'],
        )
      ).rows[0]!.result as { id: string; body: string };
      expect(outcome.body).not.toContain('Suggestion Resident');
      expect(outcome.body).not.toContain('We will discuss');
      const linked = (
        await asAdmin(
          `select public.notice_suggestions_queue($1, 100) as result`,
          [fixture.society],
        )
      ).rows[0]!.result as {
        id: string;
        public_outcome_notice_id: string | null;
      }[];
      expect(
        linked.find(({ id }) => id === toAnswer.id)?.public_outcome_notice_id,
      ).toBe(outcome.id);
      const toClose = (
        own.rows[0]!.notice_suggestions_own as { id: string }[]
      ).find(({ id }) => id !== toAnswer.id)!;
      await asAdmin(
        `select public.notice_suggestion_close(
           $1, $2, 'Handled through the existing repair workflow.', $3
         )`,
        [fixture.society, toClose.id, 'suggestion-close'],
      );
      const closedOwn = (
        await database.asRole(
          'authenticated',
          { sub: fixture.resident },
          (client) =>
            client.query(`select public.notice_suggestions_own($1, 50)`, [
              fixture.society,
            ]),
        )
      ).rows[0]!.notice_suggestions_own as {
        id: string;
        status: string;
        closure_reason: string | null;
      }[];
      expect(closedOwn.find(({ id }) => id === toClose.id)).toMatchObject({
        status: 'closed',
        closure_reason: null,
      });

      const other = await database.asRole(
        'authenticated',
        { sub: fixture.other },
        (client) =>
          client.query(`select public.notice_suggestions_own($1, 50)`, [
            fixture.society,
          ]),
      );
      expect(other.rows[0]!.notice_suggestions_own).toEqual([]);

      await database.asSuperuser((client) =>
        client.query(
          `update public.notice_suggestions
           set closed_at = now() - interval '4 years'
           where id = $1`,
          [toAnswer.id],
        ),
      );
      await database.asRole(
        'service_role',
        null,
        (client) =>
          client.query(
            `select public.notice_suggestion_retention_run(
               (now() at time zone 'Asia/Kolkata')::date,
               'suggestion-retention'
             )`,
          ),
        { commit: true },
      );
      const retainedNotice = await database.asSuperuser((client) =>
        client.query(`select id from public.notices where id = $1`, [
          outcome.id,
        ]),
      );
      expect(retainedNotice.rows).toHaveLength(1);

      await database.asSuperuser((client) =>
        client.query(
          `update public.unit_occupants set status = 'ended' where id = $1`,
          [fixture.occupant],
        ),
      );
      await expect(
        dbError(submit(randomUUID(), 'After departure')),
      ).resolves.toMatchObject({ code: '42501' });
    } finally {
      await database.drop();
    }
  });
});
