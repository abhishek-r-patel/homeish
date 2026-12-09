// Verify visitor lifecycle transactions and role- and unit-scoped access.
import { describe, expect, it } from 'vitest';
import {
  createTestDatabase,
  dbError,
  hasDatabase,
  newAuthUser,
} from './support/database';

describe.skipIf(!hasDatabase)('database visitors', () => {
  it('creates one request, accepts the first approver response, and checks in/out', async () => {
    const database = await createTestDatabase();
    try {
      const fixture = await database.asSuperuser(async (client) => {
        const adminId = await newAuthUser(client, 'admin@example.test');
        const guardId = await newAuthUser(client, 'guard@example.test');
        const residentId = await newAuthUser(client, 'resident@example.test');
        const otherResidentId = await newAuthUser(
          client,
          'other-resident@example.test',
        );
        await client.query(
          `insert into public.profiles (id, email, full_name)
           values ($1, 'admin@example.test', 'Admin'),
                  ($2, 'guard@example.test', 'Guard'),
                  ($3, 'resident@example.test', 'Resident'),
                  ($4, 'other-resident@example.test', 'Other Resident')`,
          [adminId, guardId, residentId, otherResidentId],
        );
        const societyId = (
          await client.query<{ id: string }>(
            `insert into public.societies (name, created_by)
             values ('Visitor Society', $1) returning id`,
            [adminId],
          )
        ).rows[0]?.id;
        if (!societyId) throw new Error('Society fixture was not created.');
        await client.query(
          `insert into public.module_configs (society_id, module_key, enabled, settings)
           values ($1, 'core', true, '{}'::jsonb),
                  ($1, 'visitor', true, '{"approval_timeout_minutes":3}'::jsonb)`,
          [societyId],
        );
        await client.query(
          `insert into public.memberships (society_id, user_id, roles, status)
           values ($1, $2, ARRAY['admin']::text[], 'active'),
                  ($1, $3, ARRAY['guard']::text[], 'active'),
                  ($1, $4, ARRAY['resident']::text[], 'active'),
                  ($1, $5, ARRAY['resident']::text[], 'active')`,
          [societyId, adminId, guardId, residentId, otherResidentId],
        );
        const unitIds = (
          await client.query<{ id: string }>(
            `insert into public.units (society_id, number, created_by)
             values ($1, '1A', $2), ($1, '1B', $2)
             returning id`,
            [societyId, adminId],
          )
        ).rows.map(({ id }) => id);
        const memberships = await client.query<{
          id: string;
          user_id: string;
        }>(
          `select id, user_id from public.memberships
           where society_id = $1 and user_id = any($2::uuid[])`,
          [societyId, [residentId, otherResidentId]],
        );
        const residentMembership = memberships.rows.find(
          (row) => row.user_id === residentId,
        )?.id;
        const otherMembership = memberships.rows.find(
          (row) => row.user_id === otherResidentId,
        )?.id;
        if (
          !unitIds[0] ||
          !unitIds[1] ||
          !residentMembership ||
          !otherMembership
        ) {
          throw new Error('Visitor fixtures were not created.');
        }
        await client.query(
          `insert into public.unit_occupants (
             society_id, unit_id, membership_id, relationship, is_primary,
             is_approver, status, created_by
           )
           values ($1, $2, $3, 'owner', true, true, 'active', $4),
                  ($1, $5, $6, 'owner', true, true, 'active', $4)`,
          [
            societyId,
            unitIds[0],
            residentMembership,
            adminId,
            unitIds[1],
            otherMembership,
          ],
        );
        const guardRosterId = (
          await client.query<{ id: string }>(
            `insert into public.guard_roster (society_id, name, created_by)
             values ($1, 'Gate Guard', $2) returning id`,
            [societyId, adminId],
          )
        ).rows[0]?.id;
        if (!guardRosterId) throw new Error('Guard fixture was not created.');
        return {
          adminId,
          guardId,
          guardRosterId,
          otherResidentId,
          residentId,
          societyId,
          unitId: unitIds[0],
          otherUnitId: unitIds[1],
        };
      });

      const directCall = await dbError(
        database.asRole('authenticated', { sub: fixture.guardId }, (client) =>
          client.query(
            `select * from public.visitor_create_entry(
              $1, $2, $3, $4, 'Test Visitor', null, 'guest', 1,
              null, null, $5, 'visitor-direct-call'
            )`,
            [
              fixture.guardId,
              fixture.societyId,
              fixture.unitId,
              fixture.guardRosterId,
              '5e4d44d0-76a7-45e8-bfa8-83b8e3f8637a',
            ],
          ),
        ),
      );
      expect(directCall.code).toBe('42501');

      const entryId = await database.asRole(
        'service_role',
        null,
        async (client) => {
          const first = await client.query<{ id: string; status: string }>(
            `select id, status
             from public.visitor_create_entry(
               $1, $2, $3, $4, 'Test Visitor', '+919876543210', 'guest', 1,
               null, null, $5, 'visitor-create'
             )`,
            [
              fixture.guardId,
              fixture.societyId,
              fixture.unitId,
              fixture.guardRosterId,
              '5e4d44d0-76a7-45e8-bfa8-83b8e3f8637a',
            ],
          );
          const repeated = await client.query<{ id: string }>(
            `select id
             from public.visitor_create_entry(
               $1, $2, $3, $4, 'Test Visitor', '+919876543210', 'guest', 1,
               null, null, $5, 'visitor-retry'
             )`,
            [
              fixture.guardId,
              fixture.societyId,
              fixture.unitId,
              fixture.guardRosterId,
              '5e4d44d0-76a7-45e8-bfa8-83b8e3f8637a',
            ],
          );
          expect(first.rows[0]?.status).toBe('pending');
          expect(repeated.rows[0]?.id).toBe(first.rows[0]?.id);
          return first.rows[0]?.id;
        },
        { commit: true },
      );
      if (!entryId) throw new Error('Visitor entry was not created.');
      const notifications = await database.asSuperuser((client) =>
        client.query<{ count: string }>(
          `select count(*)::text as count from public.notifications
           where user_id = $1 and type = 'visitor_pending'`,
          [fixture.residentId],
        ),
      );
      expect(notifications.rows[0]?.count).toBe('1');

      const hidden = await database.asRole(
        'authenticated',
        { sub: fixture.otherResidentId },
        (client) =>
          client.query('select id from public.visitor_entries where id = $1', [
            entryId,
          ]),
      );
      expect(hidden.rows).toHaveLength(0);

      const hiddenPhone = await dbError(
        database.asRole('authenticated', { sub: fixture.guardId }, (client) =>
          client.query(
            'select visitor_phone from public.visitor_entries where id = $1',
            [entryId],
          ),
        ),
      );
      expect(hiddenPhone.code).toBe('42501');

      const directPreApprovalRead = await dbError(
        database.asRole('authenticated', { sub: fixture.guardId }, (client) =>
          client.query('select id from public.visitor_pre_approvals limit 1'),
        ),
      );
      expect(directPreApprovalRead.code).toBe('42501');

      await database.asRole(
        'authenticated',
        { sub: fixture.residentId },
        (client) =>
          client.query(
            `select (public.visitor_decide($1, true, 'visitor-approve')).id`,
            [entryId],
          ),
        { commit: true },
      );
      const lateDecision = await dbError(
        database.asRole(
          'authenticated',
          { sub: fixture.residentId },
          (client) =>
            client.query(
              `select (public.visitor_decide($1, false, 'visitor-deny')).id`,
              [entryId],
            ),
        ),
      );
      expect(lateDecision.code).toBe('23505');

      await database.asRole(
        'service_role',
        null,
        async (client) => {
          await client.query(
            `select (public.visitor_check_in($1, $2, $3, 'visitor-check-in')).id`,
            [fixture.guardId, entryId, fixture.guardRosterId],
          );
          await client.query(
            `select (public.visitor_check_out($1, $2, $3, 'visitor-check-out')).id`,
            [fixture.guardId, entryId, fixture.guardRosterId],
          );
          const finalState = await client.query<{ status: string }>(
            'select status from public.visitor_entries where id = $1',
            [entryId],
          );
          expect(finalState.rows[0]?.status).toBe('checked_out');
        },
        { commit: true },
      );

      const expiredEntryId = await database.asRole(
        'service_role',
        null,
        async (client) => {
          const result = await client.query<{ id: string }>(
            `select id
             from public.visitor_create_entry(
               $1, $2, $3, $4, 'Expired Visitor', null, 'guest', 1,
               null, null, $5, 'visitor-expiry-create'
             )`,
            [
              fixture.guardId,
              fixture.societyId,
              fixture.unitId,
              fixture.guardRosterId,
              '6e4d44d0-76a7-45e8-bfa8-83b8e3f8637a',
            ],
          );
          return result.rows[0]?.id;
        },
        { commit: true },
      );
      if (!expiredEntryId) {
        throw new Error('Pending visitor expiry fixture was not created.');
      }
      await database.asSuperuser((client) =>
        client.query(
          `update public.visitor_entries
           set respond_by = clock_timestamp() - interval '1 minute'
           where id = $1`,
          [expiredEntryId],
        ),
      );

      const directExpiry = await dbError(
        database.asRole('authenticated', { sub: fixture.adminId }, (client) =>
          client.query(
            `select public.visitor_expire_run($1, 'visitor-expiry-direct')`,
            [fixture.societyId],
          ),
        ),
      );
      expect(directExpiry.code).toBe('42501');

      const expiryCounts = await database.asRole(
        'service_role',
        null,
        async (client) => {
          const first = await client.query<{ visitor_expire_run: number }>(
            `select public.visitor_expire_run(
              $1, 'visitor-expiry-run'
            )`,
            [fixture.societyId],
          );
          const repeated = await client.query<{
            visitor_expire_run: number;
          }>(
            `select public.visitor_expire_run(
              $1, 'visitor-expiry-retry'
            )`,
            [fixture.societyId],
          );
          return [
            first.rows[0]?.visitor_expire_run,
            repeated.rows[0]?.visitor_expire_run,
          ];
        },
        { commit: true },
      );
      expect(expiryCounts).toEqual([1, 0]);
      const expiredEntry = await database.asSuperuser((client) =>
        client.query<{ status: string }>(
          `select status from public.visitor_entries where id = $1`,
          [expiredEntryId],
        ),
      );
      expect(expiredEntry.rows[0]?.status).toBe('expired');

      const forbiddenUnit = await dbError(
        database.asRole(
          'authenticated',
          { sub: fixture.residentId },
          (client) =>
            client.query(
              `select * from public.visitor_pre_approval_create(
              $1, 'Other Unit Visitor', now(), now() + interval '1 hour',
              null, 'visitor-preapproval-forbidden'
            )`,
              [fixture.otherUnitId],
            ),
        ),
      );
      expect(forbiddenUnit.code).toBe('42501');

      const preApproval = await database.asRole(
        'authenticated',
        { sub: fixture.residentId },
        async (client) => {
          const result = await client.query<{ id: string; code: string }>(
            `select id, code from public.visitor_pre_approval_create(
              $1, 'Pre-approved Guest', now(), now() + interval '1 hour',
              null, 'visitor-preapproval-create'
            )`,
            [fixture.unitId],
          );
          return result.rows[0];
        },
        { commit: true },
      );
      expect(preApproval?.code).toMatch(/^[0-9]{6}$/);
      if (!preApproval)
        throw new Error('Pre-approval fixture was not created.');

      await database.asRole(
        'authenticated',
        { sub: fixture.residentId },
        (client) =>
          client.query(
            `select public.visitor_pre_approval_share_start(
              $1, $2, 'copy', 'visitor-preapproval-share'
            )`,
            [fixture.societyId, preApproval.id],
          ),
        { commit: true },
      );
      const shareAudit = await database.asSuperuser((client) =>
        client.query<{
          action: string;
          actor_id: string;
          after: Record<string, unknown>;
          entity_id: string;
        }>(
          `select action, actor_id, "after", entity_id
           from public.audit_logs
           where society_id = $1
             and action = 'visitor.preapproval.share_started'`,
          [fixture.societyId],
        ),
      );
      expect(shareAudit.rows[0]).toMatchObject({
        action: 'visitor.preapproval.share_started',
        actor_id: fixture.residentId,
        after: {
          channel: 'copy',
          visitor_name: 'Pre-approved Guest',
        },
        entity_id: preApproval.id,
      });

      for (const deniedId of [
        fixture.adminId,
        fixture.guardId,
        fixture.otherResidentId,
      ]) {
        const deniedShare = await dbError(
          database.asRole('authenticated', { sub: deniedId }, (client) =>
            client.query(
              `select public.visitor_pre_approval_share_start(
                $1, $2, 'share_sheet', 'visitor-preapproval-denied'
              )`,
              [fixture.societyId, preApproval.id],
            ),
          ),
        );
        expect(deniedShare.code).toBe('42501');
      }

      const invalidChannel = await dbError(
        database.asRole(
          'authenticated',
          { sub: fixture.residentId },
          (client) =>
            client.query(
              `select public.visitor_pre_approval_share_start(
                $1, $2, 'sms', 'visitor-preapproval-channel'
              )`,
              [fixture.societyId, preApproval.id],
            ),
        ),
      );
      expect(invalidChannel.code).toBe('22023');

      const crossSociety = await dbError(
        database.asRole(
          'authenticated',
          { sub: fixture.residentId },
          (client) =>
            client.query(
              `select public.visitor_pre_approval_share_start(
                '00000000-0000-0000-0000-000000000000', $1,
                'copy', 'visitor-preapproval-cross-society'
              )`,
              [preApproval.id],
            ),
        ),
      );
      expect(crossSociety.code).toBe('42501');

      const validatedCode = await database.asRole(
        'service_role',
        null,
        (client) =>
          client.query<{ reason: string; visitor_name: string }>(
            `select reason, visitor_name
             from public.visitor_pre_approval_validate(
               $1, $2, $3, 'visitor-preapproval-validate'
             )`,
            [fixture.guardId, fixture.societyId, preApproval.code],
          ),
      );
      expect(validatedCode.rows[0]).toMatchObject({
        reason: 'valid',
        visitor_name: 'Pre-approved Guest',
      });

      await database.asSuperuser((client) =>
        client.query(
          `update public.visitor_pre_approvals
           set valid_from = clock_timestamp() + interval '1 hour',
               valid_to = clock_timestamp() + interval '2 hours'
           where id = $1`,
          [preApproval.id],
        ),
      );
      const futureCode = await database.asRole('service_role', null, (client) =>
        client.query<{
          reason: string;
          valid_from: string;
          valid_to: string;
          visitor_name: string | null;
          unit_id: string | null;
          vehicle_no: string | null;
          approval_id: string | null;
        }>(
          `select reason, valid_from, valid_to, visitor_name, unit_id,
                  vehicle_no, approval_id
             from public.visitor_pre_approval_validate(
               $1, $2, $3, 'visitor-preapproval-future'
             )`,
          [fixture.guardId, fixture.societyId, preApproval.code],
        ),
      );
      expect(futureCode.rows[0]).toMatchObject({
        reason: 'expired',
        visitor_name: null,
        unit_id: null,
        vehicle_no: null,
        approval_id: null,
      });
      expect(
        new Date(futureCode.rows[0]!.valid_from).getTime(),
      ).toBeGreaterThan(Date.now());
      expect(futureCode.rows[0]!.valid_to).toBeTruthy();
      for (const role of ['anon', 'authenticated'] as const) {
        const denied = await dbError(
          database.asRole(
            role,
            role === 'authenticated' ? { sub: fixture.guardId } : null,
            (client) =>
              client.query(
                `select public.visitor_pre_approval_validate(
                $1, $2, $3, 'visitor-preapproval-timing-denied'
              )`,
                [fixture.guardId, fixture.societyId, preApproval.code],
              ),
          ),
        );
        expect(denied.code).toBe('42501');
      }

      await database.asSuperuser((client) =>
        client.query(
          `update public.visitor_pre_approvals
           set valid_from = clock_timestamp() - interval '2 hours',
               valid_to = clock_timestamp() - interval '1 hour'
           where id = $1`,
          [preApproval.id],
        ),
      );
      const expiredShare = await dbError(
        database.asRole(
          'authenticated',
          { sub: fixture.residentId },
          (client) =>
            client.query(
              `select public.visitor_pre_approval_share_start(
                $1, $2, 'copy', 'visitor-preapproval-expired'
              )`,
              [fixture.societyId, preApproval.id],
            ),
        ),
      );
      expect(expiredShare.code).toBe('42501');
      const elapsedCode = await database.asRole(
        'service_role',
        null,
        (client) =>
          client.query<{
            reason: string;
            valid_from: string;
            valid_to: string;
            visitor_name: string | null;
            unit_id: string | null;
            vehicle_no: string | null;
            approval_id: string | null;
          }>(
            `select reason, valid_from, valid_to, visitor_name, unit_id,
                    vehicle_no, approval_id
             from public.visitor_pre_approval_validate(
               $1, $2, $3, 'visitor-preapproval-elapsed'
             )`,
            [fixture.guardId, fixture.societyId, preApproval.code],
          ),
      );
      expect(elapsedCode.rows[0]).toMatchObject({
        reason: 'expired',
        visitor_name: null,
        unit_id: null,
        vehicle_no: null,
        approval_id: null,
      });
      expect(new Date(elapsedCode.rows[0]!.valid_to).getTime()).toBeLessThan(
        Date.now(),
      );

      await database.asSuperuser((client) =>
        client.query(
          `update public.module_configs
           set enabled = false
           where society_id = $1 and module_key = 'visitor'`,
          [fixture.societyId],
        ),
      );
      const disabledModuleShare = await dbError(
        database.asRole(
          'authenticated',
          { sub: fixture.residentId },
          (client) =>
            client.query(
              `select public.visitor_pre_approval_share_start(
                $1, $2, 'copy', 'visitor-preapproval-disabled'
              )`,
              [fixture.societyId, preApproval.id],
            ),
        ),
      );
      expect(disabledModuleShare.code).toBe('42501');
      await database.asSuperuser((client) =>
        client.query(
          `update public.module_configs
           set enabled = true
           where society_id = $1 and module_key = 'visitor'`,
          [fixture.societyId],
        ),
      );

      await database.asRole(
        'authenticated',
        { sub: fixture.adminId },
        (client) =>
          client.query(
            `select public.visitor_update_settings(
              $1,
              '{"approval_timeout_minutes":5,"overstay_hours":10,
                "photo_required":true,"guard_override_allowed":true,
                "phone_required":true}'::jsonb,
              'visitor-settings-update'
            )`,
            [fixture.societyId],
          ),
        { commit: true },
      );
      const savedSettings = await database.asSuperuser((client) =>
        client.query<{ settings: Record<string, unknown> }>(
          `select settings from public.module_configs
           where society_id = $1 and module_key = 'visitor'`,
          [fixture.societyId],
        ),
      );
      expect(savedSettings.rows[0]?.settings).toMatchObject({
        approval_timeout_minutes: 5,
        overstay_hours: 10,
        photo_required: true,
        guard_override_allowed: true,
        phone_required: true,
      });

      const blacklistId = await database.asRole(
        'authenticated',
        { sub: fixture.adminId },
        async (client) => {
          const result = await client.query<{ id: string }>(
            `select public.visitor_blacklist_add(
              $1, '+919876500000', 'Blocked Visitor', 'Test reason',
              'visitor-blacklist-add'
            ) as id`,
            [fixture.societyId],
          );
          return result.rows[0]?.id;
        },
        { commit: true },
      );
      expect(blacklistId).toBeTruthy();
      const adminBlacklist = await database.asRole(
        'authenticated',
        { sub: fixture.adminId },
        (client) =>
          client.query<{ phone: string }>(
            'select phone from public.visitor_list_blacklist($1)',
            [fixture.societyId],
          ),
      );
      expect(adminBlacklist.rows[0]?.phone).toBe('+919876500000');
      const guardBlacklist = await database.asRole(
        'authenticated',
        { sub: fixture.guardId },
        (client) =>
          client.query<{ phone: string }>(
            'select phone from public.visitor_list_blacklist($1)',
            [fixture.societyId],
          ),
      );
      expect(guardBlacklist.rows[0]?.phone).toBe('••••0000');

      await database.asSuperuser((client) =>
        client.query(
          `update public.module_configs set enabled = false
           where society_id = $1 and module_key = 'visitor'`,
          [fixture.societyId],
        ),
      );
      const disabledRead = await dbError(
        database.asRole('authenticated', { sub: fixture.guardId }, (client) =>
          client.query(
            `select * from public.visitor_list_entries($1, null, 'all')`,
            [fixture.societyId],
          ),
        ),
      );
      expect(disabledRead.code).toBe('42501');
    } finally {
      await database.drop();
    }
  });
});
