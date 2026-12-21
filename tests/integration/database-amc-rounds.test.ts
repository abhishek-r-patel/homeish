// Verify fixed AMC date preview and legacy last-visit projection stay distinct.
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  createTestDatabase,
  dbError,
  hasDatabase,
  newAuthUser,
} from './support/database';

describe.skipIf(!hasDatabase)('database AMC service plans', () => {
  it('previews inclusive anchored dates while preserving the legacy estimate', async () => {
    const db = await createTestDatabase();
    try {
      const fixture = await db.asSuperuser(async (client) => {
        const admin = await newAuthUser(client, 'amc-plan-admin@example.test');
        await client.query(
          `insert into public.profiles (id, email, full_name)
           values ($1, $2, 'AMC Plan Admin')`,
          [admin, 'amc-plan-admin@example.test'],
        );
        const societyId = (
          await client.query<{ id: string }>(
            `insert into public.societies (name, created_by)
             values ('AMC Plan Society', $1) returning id`,
            [admin],
          )
        ).rows[0]!.id;
        const membershipId = (
          await client.query<{ id: string }>(
            `insert into public.memberships
               (society_id, user_id, roles, status)
             values ($1, $2, ARRAY['admin']::text[], 'active')
             returning id`,
            [societyId, admin],
          )
        ).rows[0]!.id;
        await client.query(
          `insert into public.module_configs
             (society_id, module_key, enabled, settings)
           values ($1, 'core', true, '{}'::jsonb),
                  ($1, 'amc', true, '{}'::jsonb)`,
          [societyId],
        );
        const contractId = (
          await client.query<{ id: string }>(
            `insert into public.amc_contracts
               (society_id, asset_label, vendor_name, vendor_contact,
                start_date, end_date, cost_paise, payment_terms,
                visit_frequency, created_by, updated_by, client_request_id,
                services_per_year)
             values ($1, 'Lift', 'Vendor', 'Private contact',
                     '2026-12-18', '2027-12-31', 120000, 'Annual',
                     'Quarterly', $2, $2, $3, 4)
             returning id`,
            [societyId, admin, randomUUID()],
          )
        ).rows[0]!.id;
        await client.query(
          `insert into public.module_configs
             (society_id, module_key, enabled, settings)
           values ($1, 'asset', true, '{}'::jsonb)`,
          [societyId],
        );
        const categoryId = (
          await client.query<{ id: string }>(
            `insert into public.asset_categories
               (society_id, name, client_request_id, created_by, updated_by)
             values ($1, 'Lifts', $2, $3, $3)
             returning id`,
            [societyId, randomUUID(), admin],
          )
        ).rows[0]!.id;
        const assetId = (
          await client.query<{ id: string }>(
            `insert into public.assets
               (society_id, category_id, name, location, status,
                amc_contract_id, client_request_id, created_by, updated_by)
             values ($1, $2, 'Lift A', 'Tower A', 'active', $3, $4, $5, $5)
             returning id`,
            [societyId, categoryId, contractId, randomUUID(), admin],
          )
        ).rows[0]!.id;
        await client.query(
          `insert into public.amc_visits
             (society_id, contract_id, visit_date, summary, technician,
              created_by, updated_by, client_request_id)
           values ($1, $2, '2026-12-01', 'Initial visit', 'Technician',
                   $3, $3, $4)`,
          [societyId, contractId, admin, randomUUID()],
        );
        return { admin, membershipId, societyId, contractId, assetId };
      });
      const preview = (
        await db.asRole('authenticated', { sub: fixture.admin }, (client) =>
          client.query(
            `select public.amc_service_plan_preview(
                 $1, $2, '2027-01-15', 4, 30
               ) as result`,
            [fixture.societyId, fixture.contractId],
          ),
        )
      ).rows[0]!.result as {
        dates: string[];
        notice_deadline: string;
        assets: {
          id: string;
          warranty_overlap: boolean;
          missing_warranty: boolean;
        }[];
      };
      expect(preview.dates).toEqual([
        '2027-01-15',
        '2027-04-16',
        '2027-07-17',
        '2027-10-16',
      ]);
      expect(preview.notice_deadline).toBe('2027-12-01');
      expect(preview.assets).toEqual([
        expect.objectContaining({
          id: fixture.assetId,
          missing_warranty: true,
          warranty_overlap: false,
        }),
      ]);
      const contractVersion = (
        await db.asSuperuser((client) =>
          client.query(
            `select updated_at::text as updated_at
               from public.amc_contracts
               where society_id = $1 and id = $2`,
            [fixture.societyId, fixture.contractId],
          ),
        )
      ).rows[0]!.updated_at;
      await expect(
        dbError(
          db.asRole(
            'authenticated',
            { sub: fixture.admin },
            (client) =>
              client.query(
                `select public.amc_service_plan_confirm(
                   $1, $2, '2027-01-15', 4, 30,
                   ARRAY['2027-01-15','2027-04-16']::date[],
                   false, ARRAY[$3]::uuid[], 'Synthetic plan',
                   $4::timestamptz, $5, 'confirm-stale'
                 )`,
                [
                  fixture.societyId,
                  fixture.contractId,
                  fixture.assetId,
                  contractVersion,
                  randomUUID(),
                ],
              ),
            { commit: true },
          ),
        ),
      ).resolves.toMatchObject({ code: '23505' });
      const confirmed = (
        await db.asRole(
          'authenticated',
          { sub: fixture.admin },
          (client) =>
            client.query(
              `select public.amc_service_plan_confirm(
                 $1, $2, '2027-01-15', 4, 30, $3::date[],
                 false, ARRAY[$4]::uuid[], 'Synthetic plan',
                 $5::timestamptz, $6, 'confirm-plan'
               ) as result`,
              [
                fixture.societyId,
                fixture.contractId,
                preview.dates,
                fixture.assetId,
                contractVersion,
                randomUUID(),
              ],
            ),
          { commit: true },
        )
      ).rows[0]!.result as {
        plan_id: string;
        round_count: number;
        stop_count: number;
      };
      expect(confirmed).toMatchObject({ round_count: 4, stop_count: 4 });
      const workspace = (
        await db.asRole('authenticated', { sub: fixture.admin }, (client) =>
          client.query(`select public.amc_workspace($1) as result`, [
            fixture.societyId,
          ]),
        )
      ).rows[0]!.result as {
        contracts: { schedule_mode: string; next_service_date: string }[];
      };
      expect(workspace.contracts[0]).toMatchObject({
        schedule_mode: 'fixed',
        next_service_date: '2027-01-15',
      });
      const stops = await db.asSuperuser((client) =>
        client.query(
          `select count(distinct round_id)::integer as rounds,
                  count(*)::integer as stops
           from public.amc_service_stops
           where society_id = $1 and plan_id = $2`,
          [fixture.societyId, confirmed.plan_id],
        ),
      );
      expect(stops.rows[0]).toMatchObject({ rounds: 4, stops: 4 });
      const firstRound = (
        await db.asSuperuser((client) =>
          client.query<{ round_id: string; stop_id: string }>(
            `select round_id, id as stop_id
             from public.amc_service_stops
             where society_id = $1 and plan_id = $2
             order by round_id
             limit 1`,
            [fixture.societyId, confirmed.plan_id],
          ),
        )
      ).rows[0]!;
      const firstRequestId = randomUUID();
      const report = (
        await db.asRole(
          'authenticated',
          { sub: fixture.admin },
          (client) =>
            client.query(
              `select public.amc_service_visit_record(
                 $1, $2, (now() at time zone 'Asia/Kolkata')::date,
                 'Technician checked the lift.', 'Technician', null,
                 $3::jsonb, $4, 'shared-report'
               ) as result`,
              [
                fixture.societyId,
                firstRound.round_id,
                JSON.stringify([
                  {
                    stopId: firstRound.stop_id,
                    workState: 'partial',
                    detail: 'One part remains.',
                  },
                ]),
                firstRequestId,
              ],
            ),
          { commit: true },
        )
      ).rows[0]!.result as {
        visit_id: string;
        attempts: { attempt_number: number; stop_id: string }[];
      };
      expect(report.attempts).toEqual([
        expect.objectContaining({
          attempt_number: 1,
          stop_id: firstRound.stop_id,
        }),
      ]);
      const replay = (
        await db.asRole(
          'authenticated',
          { sub: fixture.admin },
          (client) =>
            client.query(
              `select public.amc_service_visit_record(
                 $1, $2, (now() at time zone 'Asia/Kolkata')::date,
                 'Technician checked the lift.', 'Technician', null,
                 $3::jsonb, $4, 'shared-report-retry'
               ) as result`,
              [
                fixture.societyId,
                firstRound.round_id,
                JSON.stringify([
                  {
                    stopId: firstRound.stop_id,
                    workState: 'partial',
                    detail: 'One part remains.',
                  },
                ]),
                firstRequestId,
              ],
            ),
          { commit: true },
        )
      ).rows[0]!.result as { visit_id: string };
      expect(replay.visit_id).toBe(report.visit_id);
      const repeat = (
        await db.asRole(
          'authenticated',
          { sub: fixture.admin },
          (client) =>
            client.query(
              `select public.amc_service_visit_record(
                 $1, $2, (now() at time zone 'Asia/Kolkata')::date,
                 'Follow-up completed the remaining part.', 'Technician', null,
                 $3::jsonb, $4, 'shared-report-repeat'
               ) as result`,
              [
                fixture.societyId,
                firstRound.round_id,
                JSON.stringify([
                  {
                    stopId: firstRound.stop_id,
                    workState: 'completed',
                    detail: 'Replacement completed.',
                  },
                ]),
                randomUUID(),
              ],
            ),
          { commit: true },
        )
      ).rows[0]!.result as {
        attempts: { attempt_number: number }[];
      };
      expect(repeat.attempts[0]!.attempt_number).toBe(2);
      const repeatAttemptId = (
        await db.asSuperuser((client) =>
          client.query<{ id: string }>(
            `select id
             from public.amc_service_attempts
             where society_id = $1
               and stop_id = $2
               and attempt_number = 2`,
            [fixture.societyId, firstRound.stop_id],
          ),
        )
      ).rows[0]!.id;
      const accepted = (
        await db.asRole(
          'authenticated',
          { sub: fixture.admin },
          (client) =>
            client.query(
              `select public.amc_service_attempt_review(
                 $1, $2, 'accepted', null, null, null, 'accept-stop'
               ) as result`,
              [fixture.societyId, repeatAttemptId],
            ),
          { commit: true },
        )
      ).rows[0]!.result as { decision: string };
      expect(accepted.decision).toBe('accepted');
      const futureDate = '2099-01-01';
      const disputed = (
        await db.asRole(
          'authenticated',
          { sub: fixture.admin },
          (client) =>
            client.query(
              `select public.amc_service_attempt_review(
                 $1, $2, 'disputed', 'Noise returned.', $3, $4::date,
                 'dispute-stop'
               ) as result`,
              [
                fixture.societyId,
                repeatAttemptId,
                fixture.membershipId,
                futureDate,
              ],
            ),
          { commit: true },
        )
      ).rows[0]!.result as { decision: string };
      expect(disputed.decision).toBe('disputed');
      const reassigned = (
        await db.asRole(
          'authenticated',
          { sub: fixture.admin },
          (client) =>
            client.query(
              `select public.amc_service_attempt_reassign(
                 $1, $2, $3, $4::date, 'Replacement follow-up owner',
                 'reassign-stop'
               ) as result`,
              [
                fixture.societyId,
                repeatAttemptId,
                fixture.membershipId,
                futureDate,
              ],
            ),
          { commit: true },
        )
      ).rows[0]!.result as { responsible_membership_id: string };
      expect(reassigned.responsible_membership_id).toBe(fixture.membershipId);
      const visit = (
        await db.asSuperuser((client) =>
          client.query<{ updated_at: string }>(
            `select updated_at::text as updated_at
             from public.amc_visits where id = $1`,
            [report.visit_id],
          ),
        )
      ).rows[0]!;
      await db.asRole(
        'authenticated',
        { sub: fixture.admin },
        (client) =>
          client.query(
            `select public.amc_visit_save(
               $1, $2, $3, (now() at time zone 'Asia/Kolkata')::date,
               'Corrected shared report.', 'Technician', null,
               $4::timestamptz, $5, 'correct-report'
             )`,
            [
              fixture.societyId,
              fixture.contractId,
              report.visit_id,
              visit.updated_at,
              firstRequestId,
            ],
          ),
        { commit: true },
      );
      const invalidation = await db.asSuperuser((client) =>
        client.query(
          `select count(*)::integer as total
           from public.amc_service_attempt_events event
           join public.amc_service_attempts attempt
             on attempt.society_id = event.society_id
            and attempt.id = event.attempt_id
           where attempt.visit_id = $1
             and event.event_kind = 'invalidated'`,
          [report.visit_id],
        ),
      );
      expect(invalidation.rows[0]!.total).toBe(1);
      const revisions = await db.asSuperuser((client) =>
        client.query(
          `select count(*)::integer as total
           from public.amc_visit_revisions
           where visit_id = $1`,
          [report.visit_id],
        ),
      );
      expect(revisions.rows[0]!.total).toBe(1);
      const assetHistory = (
        await db.asRole('authenticated', { sub: fixture.admin }, (client) =>
          client.query(`select public.asset_incidents_get($1, $2) as result`, [
            fixture.societyId,
            fixture.assetId,
          ]),
        )
      ).rows[0]!.result as {
        fixed_attempts: { stop_id: string; visit_id: string }[];
        fixed_visit_ids: string[];
      };
      expect(assetHistory.fixed_attempts).toEqual([
        expect.objectContaining({ stop_id: firstRound.stop_id }),
      ]);
      expect(assetHistory.fixed_visit_ids).toContain(report.visit_id);
      const screenRounds = (
        await db.asRole('authenticated', { sub: fixture.admin }, (client) =>
          client.query(
            `select public.amc_service_rounds_get($1, $2) as result`,
            [fixture.societyId, fixture.contractId],
          ),
        )
      ).rows[0]!.result as {
        id: string;
        caller_membership_id: string | null;
        stops: { id: string; attempts: { id: string }[] }[];
      }[];
      expect(screenRounds[0]).toMatchObject({
        caller_membership_id: fixture.membershipId,
      });
      expect(
        screenRounds
          .flatMap((round) => round.stops)
          .some(
            (stop) =>
              stop.id === firstRound.stop_id && stop.attempts.length === 2,
          ),
      ).toBe(true);
      const protectedPastRound = await db.asSuperuser((client) =>
        client.query(
          `update public.amc_service_rounds
           set due_date = (
             now() at time zone 'Asia/Kolkata'
           )::date - 1
           where society_id = $1
             and plan_id = $2
             and id = $3`,
          [fixture.societyId, confirmed.plan_id, firstRound.round_id],
        ),
      );
      expect(protectedPastRound.rowCount).toBe(1);
      const contractVersionAfterConfirm = (
        await db.asSuperuser((client) =>
          client.query(
            `select updated_at::text as updated_at
             from public.amc_contracts
             where society_id = $1 and id = $2`,
            [fixture.societyId, fixture.contractId],
          ),
        )
      ).rows[0]!.updated_at;
      await expect(
        dbError(
          db.asRole(
            'authenticated',
            { sub: fixture.admin },
            (client) =>
              client.query(
                `select public.amc_service_plan_revise(
                   $1, $2, $3, '2027-02-15', 4, 30,
                   ARRAY['2027-02-15','2027-05-17','2027-08-17','2027-11-16']::date[],
                   false, ARRAY[$4]::uuid[], 'Move the future rounds',
                   $5::timestamptz, 'revise-elapsed'
                 )`,
                [
                  fixture.societyId,
                  fixture.contractId,
                  confirmed.plan_id,
                  fixture.assetId,
                  contractVersionAfterConfirm,
                ],
              ),
            { commit: true },
          ),
        ),
      ).resolves.toMatchObject({ code: '23505' });
      const finalWorkspace = (
        await db.asRole('authenticated', { sub: fixture.admin }, (client) =>
          client.query(`select public.amc_workspace($1) as result`, [
            fixture.societyId,
          ]),
        )
      ).rows[0]!.result as {
        contracts: {
          due_rounds: number;
          accepted_rounds: number;
          late_rounds: number;
          missed_rounds: number;
          unresolved_rounds: number;
          fulfilment_percent: number;
        }[];
      };
      expect(finalWorkspace.contracts[0]).toMatchObject({
        due_rounds: 1,
        accepted_rounds: 0,
        late_rounds: 0,
        missed_rounds: 1,
        unresolved_rounds: 1,
        fulfilment_percent: 0,
      });
      await db.asRole(
        'authenticated',
        { sub: fixture.admin },
        (client) =>
          client.query(
            `select public.amc_service_attempt_review(
               $1, $2, 'accepted', null, null, null, 'recheck-passed'
             )`,
            [fixture.societyId, repeatAttemptId],
          ),
        { commit: true },
      );
      const effectiveStop = await db.asSuperuser((client) =>
        client.query<{ accepted: boolean }>(
          `select private.amc_service_stop_accepted($1) as accepted`,
          [firstRound.stop_id],
        ),
      );
      expect(effectiveStop.rows[0]!.accepted).toBe(true);
      const roundState = await db.asSuperuser((client) =>
        client.query<{ result: Record<string, unknown> }>(
          `select private.amc_round_fulfilment(round) as result
           from public.amc_service_rounds round
           where round.id = $1`,
          [firstRound.round_id],
        ),
      );
      expect(roundState.rows[0]!.result).toMatchObject({
        required: 1,
        accepted: 1,
        fulfilled: true,
      });
      const allRoundStates = await db.asSuperuser((client) =>
        client.query(
          `select round.due_date,
                  private.amc_round_fulfilment(round) as result
           from public.amc_service_rounds round
           where round.plan_id = $1 and round.superseded_at is null
           order by round.id`,
          [confirmed.plan_id],
        ),
      );
      expect(
        allRoundStates.rows.map(
          ({ result }) => (result as { fulfilled: boolean }).fulfilled,
        ),
      ).toEqual([true, false, false, false]);
      const contractSchedule = await db.asSuperuser((client) =>
        client.query<{ result: Record<string, unknown> }>(
          `select private.amc_contract_schedule(contract) as result
           from public.amc_contracts contract
           where contract.id = $1`,
          [fixture.contractId],
        ),
      );
      expect(contractSchedule.rows[0]!.result).toMatchObject({
        accepted_rounds: 1,
        due_rounds: 1,
      });
      const recoveredWorkspace = (
        await db.asRole('authenticated', { sub: fixture.admin }, (client) =>
          client.query(`select public.amc_workspace($1) as result`, [
            fixture.societyId,
          ]),
        )
      ).rows[0]!.result as typeof finalWorkspace;
      expect(recoveredWorkspace.contracts[0]).toMatchObject({
        due_rounds: 1,
        accepted_rounds: 1,
        late_rounds: 1,
        missed_rounds: 0,
        unresolved_rounds: 0,
        fulfilment_percent: 100,
      });
      await expect(
        dbError(
          db.asRole(
            'authenticated',
            { sub: fixture.admin },
            (client) =>
              client.query(
                `select public.amc_contract_save(
                   $1, $2, 'Lift', 'Vendor', 'Private contact',
                   '2026-12-18', '2028-12-31', 120000, 'Annual',
                   'Quarterly', null, null, $3::timestamptz,
                   $4, 'extend-fixed-contract'
                 )`,
                [
                  fixture.societyId,
                  fixture.contractId,
                  contractVersionAfterConfirm,
                  randomUUID(),
                ],
              ),
            { commit: true },
          ),
        ),
      ).resolves.toMatchObject({ code: '23505' });
      await expect(
        dbError(
          db.asRole('authenticated', { sub: fixture.admin }, (client) =>
            client.query(
              `select public.amc_service_plan_preview(
                   $1, $2, '2028-01-01', 4, 30
                 )`,
              [fixture.societyId, fixture.contractId],
            ),
          ),
        ),
      ).resolves.toMatchObject({ code: '22023' });
    } finally {
      await db.drop();
    }
  });
});
