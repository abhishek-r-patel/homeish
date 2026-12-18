// Verify private P69 proof upload, attachment, viewing and expiry boundaries.
import { describe, expect, it } from 'vitest';
import {
  createTestDatabase,
  dbError,
  hasDatabase,
  newAuthUser,
} from './support/database';

describe.skipIf(!hasDatabase)('Core Duties proof files', () => {
  it('requires verified files for required proof and protects the audience', async () => {
    const database = await createTestDatabase();
    try {
      const fixture = await database.asSuperuser(async (client) => {
        const roles = ['worker', 'reviewer', 'resident'] as const;
        const users: Record<(typeof roles)[number], string> = {} as never;
        for (const role of roles) {
          users[role] = await newAuthUser(client);
          await client.query(
            'insert into public.profiles (id, email, full_name) values ($1, $2, $3)',
            [users[role], `${role}@example.test`, role],
          );
        }
        const society = await client.query<{ id: string }>(
          `insert into public.societies (name, created_by)
           values ('Proof Test', $1) returning id`,
          [users.worker],
        );
        const societyId = society.rows[0]!.id;
        const memberships = await client.query<{ id: string; user_id: string }>(
          `insert into public.memberships
             (society_id, user_id, roles, status, joined_at)
           values
             ($1, $2, array['admin']::text[], 'active', now()),
             ($1, $3, array['committee']::text[], 'active', now()),
             ($1, $4, array['resident']::text[], 'active', now())
           returning id, user_id`,
          [societyId, users.worker, users.reviewer, users.resident],
        );
        const worker = memberships.rows.find(
          (row) => row.user_id === users.worker,
        )!.id;
        const reviewer = memberships.rows.find(
          (row) => row.user_id === users.reviewer,
        )!.id;
        await client.query(
          `insert into public.duty_settings (
             society_id, enabled, created_by, updated_by
           ) values ($1, true, $2, $2)`,
          [societyId, users.worker],
        );
        const series = await client.query<{ id: string }>(
          `insert into public.duty_series (
             society_id, title, instructions, schedule,
             worker_membership_id, reviewer_membership_id,
             proof_rule, created_by, updated_by
           ) values (
             $1, 'Required proof', 'Record and attach the reading.',
             '{"kind":"one_off","startDate":"2027-01-01","endDate":null,"holiday":"keep"}'::jsonb,
             $2, $3, 'required', $4, $4
           ) returning id`,
          [societyId, worker, reviewer, users.worker],
        );
        const occurrence = await client.query<{ id: string }>(
          `insert into public.duty_occurrences (
             society_id, series_id, occurrence_key, nominal_date,
             due_at, worker_membership_id, reviewer_membership_id,
             created_by, updated_by
           ) values (
             $1, $2, '2027-01-01:default', '2027-01-01',
             '2027-01-01 11:30:00+00', $3, $4, $5, $5
           ) returning id`,
          [societyId, series.rows[0]!.id, worker, reviewer, users.worker],
        );
        return {
          societyId,
          users,
          workerMembership: worker,
          occurrenceId: occurrence.rows[0]!.id,
        };
      });
      const submissionId = '4f05ab7e-17d6-4d74-8a8b-3b37304c8602';

      const missingProof = await dbError(
        database.asRole(
          'authenticated',
          { sub: fixture.users.worker },
          (client) =>
            client.query(
              `select public.duties_change(
                 $1, $2, 'submit', 'Completed.', null, null, null, 1,
                 $3, false
               )`,
              [fixture.societyId, fixture.occurrenceId, submissionId],
            ),
        ),
      );
      expect(missingProof.code).toBe('22023');

      const prepared = await database.asRole(
        'authenticated',
        { sub: fixture.users.worker },
        (client) =>
          client.query<{
            file: {
              id: string;
              path: string;
              content_type: string;
              size_bytes: number;
            };
          }>(
            `select public.duties_file_prepare(
               $1, $2, 'application/pdf', 8, $3, $4
             ) as file`,
            [
              fixture.societyId,
              fixture.occurrenceId,
              submissionId,
              '4f05ab7e-17d6-4d74-8a8b-3b37304c8610',
            ],
          ),
        { commit: true },
      );
      const file = prepared.rows[0]!.file;
      const replayed = await database.asRole(
        'authenticated',
        { sub: fixture.users.worker },
        (client) =>
          client.query<{ file: { id: string; path: string } }>(
            `select public.duties_file_prepare(
               $1, $2, 'application/pdf', 8, $3, $4
             ) as file`,
            [
              fixture.societyId,
              fixture.occurrenceId,
              submissionId,
              '4f05ab7e-17d6-4d74-8a8b-3b37304c8610',
            ],
          ),
      );
      expect(replayed.rows[0]?.file).toEqual({
        id: file.id,
        path: file.path,
        content_type: 'application/pdf',
        size_bytes: 8,
      });
      await database.asSuperuser((client) =>
        client.query(
          `insert into storage.objects (bucket_id, name, owner, metadata)
           values (
             'duty-files', $1, $2,
             '{"mimetype":"application/pdf","size":8}'::jsonb
           )`,
          [file.path, fixture.users.worker],
        ),
      );
      const verified = await database.asRole(
        'authenticated',
        { sub: fixture.users.worker },
        (client) =>
          client.query<{ result: { verified: boolean } }>(
            'select public.duties_file_verify($1, $2) as result',
            [fixture.societyId, file.id],
          ),
        { commit: true },
      );
      expect(verified.rows[0]?.result.verified).toBe(true);

      const submitted = await database.asRole(
        'authenticated',
        { sub: fixture.users.worker },
        (client) =>
          client.query<{ result: { state: string } }>(
            `select public.duties_change(
               $1, $2, 'submit', 'Completed.', null, null, null, 1,
               $3, false
             ) as result`,
            [fixture.societyId, fixture.occurrenceId, submissionId],
          ),
        { commit: true },
      );
      expect(submitted.rows[0]?.result.state).toBe('submitted');

      const reviewerView = await database.asRole(
        'authenticated',
        { sub: fixture.users.reviewer },
        (client) =>
          client.query<{ result: { path: string } }>(
            'select public.duties_file_authorize($1, $2, null, $3) as result',
            [
              fixture.societyId,
              file.id,
              '4f05ab7e-17d6-4d74-8a8b-3b37304c8603',
            ],
          ),
      );
      expect(reviewerView.rows[0]?.result.path).toBe(file.path);

      const residentView = await dbError(
        database.asRole(
          'authenticated',
          { sub: fixture.users.resident },
          (client) =>
            client.query(
              'select public.duties_file_authorize($1, $2, null, $3)',
              [
                fixture.societyId,
                file.id,
                '4f05ab7e-17d6-4d74-8a8b-3b37304c8604',
              ],
            ),
        ),
      );
      expect(residentView.code).toBe('42501');

      await database.asSuperuser((client) =>
        client.query(
          `update public.duty_files
           set expires_at = now() - interval '1 second'
           where id = $1`,
          [file.id],
        ),
      );
      const expired = await dbError(
        database.asRole(
          'authenticated',
          { sub: fixture.users.reviewer },
          (client) =>
            client.query(
              'select public.duties_file_authorize($1, $2, null, $3)',
              [
                fixture.societyId,
                file.id,
                '4f05ab7e-17d6-4d74-8a8b-3b37304c8605',
              ],
            ),
        ),
      );
      expect(expired.code).toBe('P0002');
    } finally {
      await database.drop();
    }
  });
});
