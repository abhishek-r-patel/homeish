// Verify P74.1 legacy marking, exact line totals, itemisation confirmation and retry safety.
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  createTestDatabase,
  dbError,
  hasDatabase,
  newAuthUser,
} from './support/database';

describe.skipIf(!hasDatabase)('database vendor order evidence', () => {
  it('marks legacy evidence unknown and confirms a complete fixed line set', async () => {
    const database = await createTestDatabase();
    try {
      const fixture = await database.asSuperuser(async (client) => {
        const admin = await newAuthUser(client, 'p74-admin@example.test');
        const reviewer = await newAuthUser(client, 'p74-reviewer@example.test');
        await client.query(
          `insert into public.profiles (id, email, full_name)
           values ($1, $2, 'P74 Admin'),
                  ($3, $4, 'P74 Reviewer')`,
          [
            admin,
            'p74-admin@example.test',
            reviewer,
            'p74-reviewer@example.test',
          ],
        );
        const societyId = (
          await client.query<{ id: string }>(
            `insert into public.societies (name, created_by)
             values ('P74 Evidence Society', $1) returning id`,
            [admin],
          )
        ).rows[0]!.id;
        await client.query(
          `insert into public.memberships
             (society_id, user_id, roles, status)
           values ($1, $2, ARRAY['admin']::text[], 'active'),
                  ($1, $3, ARRAY['admin']::text[], 'active')`,
          [societyId, admin, reviewer],
        );
        await client.query(
          `insert into public.module_configs
             (society_id, module_key, enabled, settings)
           values ($1, 'core', true, '{}'::jsonb),
                  ($1, 'vendor', true, '{}'::jsonb),
                  ($1, 'major_works', true, '{}'::jsonb)`,
          [societyId],
        );
        const vendorId = (
          await client.query<{ id: string }>(
            `insert into public.vendors
               (society_id, name, category, client_request_id, created_by, updated_by)
             values ($1, 'Fixed Vendor', 'Furniture', $2, $3, $3) returning id`,
            [societyId, randomUUID(), admin],
          )
        ).rows[0]!.id;
        const requestId = (
          await client.query<{ id: string }>(
            `insert into public.vendor_purchase_requests
               (society_id, title, estimated_amount_paise, status,
                client_request_id, created_by, updated_by)
             values ($1, 'Ten chairs', 10000, 'draft', $2, $3, $3)
             returning id`,
            [societyId, randomUUID(), admin],
          )
        ).rows[0]!.id;
        const quoteId = (
          await client.query<{ id: string }>(
            `insert into public.vendor_quotes
               (society_id, request_id, vendor_id, amount_paise,
               client_request_id, created_by)
             values ($1, $2, $3, 10000, $4, $5)
             returning id`,
            [societyId, requestId, vendorId, randomUUID(), admin],
          )
        ).rows[0]!.id;
        await client.query(
          `update public.vendor_purchase_requests
           set selected_quote_id = $1,
               status = 'approved',
               submitted_at = now(),
               submitted_by = $2,
               decided_at = now(),
               decided_by = $2
           where id = $3`,
          [quoteId, admin, requestId],
        );
        const orderId = (
          await client.query<{ id: string }>(
            `insert into public.vendor_work_orders
               (society_id, number, order_year, sequence, purchase_request_id,
                vendor_id, description, value_paise, issued_on, due_on,
                client_request_id, created_by, updated_by)
             values ($1, 'WO-2027-0099', 2027, 99, $2, $3,
                     'Ten chairs', 10000, '2027-01-01', '2027-01-10',
                     $4, $5, $5)
             returning id`,
            [societyId, requestId, vendorId, randomUUID(), admin],
          )
        ).rows[0]!.id;
        await client.query(
          `insert into public.vendor_order_line_sets
             (society_id, work_order_id, revision, state, itemisation_reason,
              created_by)
           values ($1, $2, 1, 'legacy_unitemised',
                   'Synthetic pre-P74 order.', $3)`,
          [societyId, orderId, admin],
        );
        const projectId = (
          await client.query<{ id: string }>(
            `insert into public.major_works_projects
               (society_id, title, location, category, priority, estimate_paise,
                status, typed_budget_paise, client_request_id, created_by, updated_by)
             values ($1, 'Furniture project', 'Clubhouse', 'other', 'medium',
                     20000, 'approved', 20000, $2, $3, $3)
             returning id`,
            [societyId, randomUUID(), admin],
          )
        ).rows[0]!.id;
        return {
          admin,
          reviewer,
          societyId,
          requestId,
          orderId,
          vendorId,
          projectId,
        };
      });
      const asAdmin = (query: string, params: unknown[]) =>
        database.asRole(
          'authenticated',
          { sub: fixture.admin },
          (client) => client.query(query, params),
          { commit: true },
        );
      const legacy = (
        await asAdmin(`select public.vendor_work_orders_get($1) as result`, [
          fixture.societyId,
        ])
      ).rows[0]!.result as {
        work_orders: {
          id: string;
          itemisation_state: string;
          line_set_id: string;
          line_set_revision: number;
          order_lines: unknown[];
        }[];
      };
      const legacyOrder = legacy.work_orders.find(
        ({ id }) => id === fixture.orderId,
      )!;
      expect(legacyOrder).toMatchObject({
        itemisation_state: 'legacy_unitemised',
        line_set_revision: 1,
        order_lines: [],
      });
      const lines = JSON.stringify([
        {
          kind: 'goods',
          description: 'Ten chairs',
          unit: 'chair',
          quantityThousandths: 10_000,
          amountPaise: 6_000,
        },
        {
          kind: 'service',
          description: 'Assembly and placement',
          unit: 'visit',
          quantityThousandths: 1_000,
          amountPaise: 4_000,
        },
      ]);
      const lineSet = (
        await asAdmin(
          `select public.vendor_order_lines_save(
             $1, $2, $3, $4::jsonb, 1, 1,
             'Historic order itemised from approved evidence.',
             $5, 'p74-save'
           ) as result`,
          [
            fixture.societyId,
            fixture.orderId,
            legacyOrder.line_set_id,
            lines,
            randomUUID(),
          ],
        )
      ).rows[0]!.result as {
        line_set_id: string;
        revision: number;
        state: string;
        line_count: number;
        total_paise: number;
      };
      expect(lineSet).toMatchObject({
        state: 'draft',
        line_count: 2,
        total_paise: 10_000,
      });
      const confirmed = (
        await asAdmin(
          `select public.vendor_order_lines_confirm(
             $1, $2, 1, 1, 'p74-confirm'
           ) as result`,
          [fixture.societyId, lineSet.line_set_id],
        )
      ).rows[0]!.result as { state: string };
      expect(confirmed.state).toBe('confirmed');
      const lineRows = (
        await database.asSuperuser((client) =>
          client.query<{ id: string; kind: string }>(
            `select id, kind from public.vendor_order_lines
             where society_id = $1 and line_set_id = $2
             order by ordinal`,
            [fixture.societyId, lineSet.line_set_id],
          ),
        )
      ).rows;
      const lineId = lineRows.find(({ kind }) => kind === 'goods')!.id;
      const serviceLineId = lineRows.find(({ kind }) => kind === 'service')!.id;
      const delivery = (
        await asAdmin(
          `select public.vendor_receipt_record(
             $1, $2, 'goods_delivery', null, null,
             6000, 5000, 1000, 0, null, null, $3, 'delivery'
           ) as result`,
          [fixture.societyId, lineId, randomUUID()],
        )
      ).rows[0]!.result as { id: string };
      const returned = (
        await asAdmin(
          `select public.vendor_receipt_record(
             $1, $2, 'goods_return', $3, null,
             0, 0, 0, 1000, 'Two damaged chairs returned.',
             'GRN-7 / return memo', $4, 'return'
           ) as result`,
          [fixture.societyId, lineId, delivery.id, randomUUID()],
        )
      ).rows[0]!.result as { id: string };
      const lineState = (
        await asAdmin(
          `select public.vendor_receipt_line_get($1, $2) as result`,
          [fixture.societyId, lineId],
        )
      ).rows[0]!.result as {
        accepted_thousandths: number;
        rejected_thousandths: number;
      };
      expect(lineState).toMatchObject({
        accepted_thousandths: 4_000,
        rejected_thousandths: 1_000,
      });
      await asAdmin(
        `select public.vendor_receipt_record(
           $1, $2, 'reversal', null, $3,
           0, 0, 0, 0, 'Return was entered against the wrong note.',
           null, $4, 'reverse-return'
         )`,
        [fixture.societyId, lineId, returned.id, randomUUID()],
      );
      const correctedLine = (
        await asAdmin(
          `select public.vendor_receipt_line_get($1, $2) as result`,
          [fixture.societyId, lineId],
        )
      ).rows[0]!.result as {
        accepted_thousandths: number;
        rejected_thousandths: number;
      };
      expect(correctedLine).toMatchObject({
        accepted_thousandths: 5_000,
        rejected_thousandths: 1_000,
      });
      await expect(
        dbError(
          asAdmin(
            `select public.vendor_receipt_record(
               $1, $2, 'goods_return', $3, null,
               0, 0, 0, 6000, 'Excess return.',
               'return memo', $4, 'excess-return'
             )`,
            [fixture.societyId, lineId, delivery.id, randomUUID()],
          ),
        ),
      ).resolves.toMatchObject({ code: '22023' });
      const submission = (
        await asAdmin(
          `select public.vendor_service_receipt_submit(
             $1, $2, 1000, 'MILESTONE-1',
             'Assembly completed for all chairs.', $3, 'service-submit'
           ) as result`,
          [fixture.societyId, serviceLineId, randomUUID()],
        )
      ).rows[0]!.result as { id: string; status: string };
      expect(submission.status).toBe('pending');
      await expect(
        dbError(
          asAdmin(
            `select public.vendor_service_receipt_review(
               $1, $2, 'accepted', null, 'self-review'
             )`,
            [fixture.societyId, submission.id],
          ),
        ),
      ).resolves.toMatchObject({ code: '42501' });
      const asReviewer = (query: string, params: unknown[]) =>
        database.asRole(
          'authenticated',
          { sub: fixture.reviewer },
          (client) => client.query(query, params),
          { commit: true },
        );
      const reviewed = (
        await asReviewer(
          `select public.vendor_service_receipt_review(
             $1, $2, 'accepted', null, 'review-service'
           ) as result`,
          [fixture.societyId, submission.id],
        )
      ).rows[0]!.result as { status: string };
      expect(reviewed.status).toBe('accepted');
      const serviceState = (
        await asAdmin(
          `select public.vendor_service_receipt_line_get($1, $2) as result`,
          [fixture.societyId, serviceLineId],
        )
      ).rows[0]!.result as { accepted_thousandths: number };
      expect(serviceState.accepted_thousandths).toBe(1_000);
      await asAdmin(
        `select public.vendor_receipt_record(
           $1, $2, 'goods_delivery', null, null,
           5000, 5000, 0, 0, null, null, $3, 'delivery-rest'
         )`,
        [fixture.societyId, lineId, randomUUID()],
      );
      const billId = (
        await asAdmin(
          `select public.vendor_bill_save(
             $1, null, $2, 'INV-P74-1', '2027-01-05', 10000, null,
             $3, 'bill-one'
           ) as id`,
          [fixture.societyId, fixture.vendorId, randomUUID()],
        )
      ).rows[0]!.id as string;
      const allocations = JSON.stringify([
        {
          kind: 'order_line',
          lineId,
          quantityThousandths: 10_000,
          amountPaise: 6_000,
          expectedOrderVersion: 1,
          expectedLineRevision: 1,
        },
        {
          kind: 'order_line',
          lineId: serviceLineId,
          quantityThousandths: 1_000,
          amountPaise: 4_000,
          expectedOrderVersion: 1,
          expectedLineRevision: 1,
        },
      ]);
      const preview = (
        await asAdmin(
          `select public.vendor_invoice_split_preview(
             $1, $2, 1, $3::jsonb, 'split-preview'
           ) as result`,
          [fixture.societyId, billId, allocations],
        )
      ).rows[0]!.result as {
        state: string;
        allocated_paise: number;
        has_differences: boolean;
      };
      expect(preview).toMatchObject({
        state: 'preview',
        allocated_paise: 10_000,
        has_differences: false,
      });
      const splitRequestId = randomUUID();
      const split = (
        await asAdmin(
          `select public.vendor_invoice_split_save(
             $1, $2, 1, null, $3::jsonb, $4, 'split-save'
           ) as result`,
          [fixture.societyId, billId, allocations, splitRequestId],
        )
      ).rows[0]!.result as { split_set_id: string; state: string };
      expect(split.state).toBe('confirmed');
      const retried = (
        await asAdmin(
          `select public.vendor_invoice_split_save(
             $1, $2, 1, null, $3::jsonb, $4, 'split-save-retry'
           ) as result`,
          [fixture.societyId, billId, allocations, splitRequestId],
        )
      ).rows[0]!.result as { split_set_id: string };
      expect(retried.split_set_id).toBe(split.split_set_id);
      await expect(
        dbError(
          asAdmin(
            `select public.vendor_invoice_split_save(
               $1, $2, 1, null, $3::jsonb, $4, 'changed-split-retry'
             )`,
            [
              fixture.societyId,
              billId,
              JSON.stringify([
                {
                  kind: 'non_order',
                  description: 'Changed emergency portion.',
                  amountPaise: 10_000,
                },
              ]),
              splitRequestId,
            ],
          ),
        ),
      ).resolves.toMatchObject({ code: '23505' });
      const changedAllocations = JSON.stringify([
        {
          kind: 'order_line',
          lineId,
          quantityThousandths: 5_000,
          amountPaise: 6_000,
          expectedOrderVersion: 1,
          expectedLineRevision: 1,
        },
        {
          kind: 'order_line',
          lineId: serviceLineId,
          quantityThousandths: 1_000,
          amountPaise: 4_000,
          expectedOrderVersion: 1,
          expectedLineRevision: 1,
        },
      ]);
      const changedSplit = (
        await asAdmin(
          `select public.vendor_invoice_split_save(
             $1, $2, 1, $3, $4::jsonb, $5, 'split-replacement'
           ) as result`,
          [
            fixture.societyId,
            billId,
            split.split_set_id,
            changedAllocations,
            randomUUID(),
          ],
        )
      ).rows[0]!.result as {
        split_set_id: string;
        has_differences: boolean;
      };
      expect(changedSplit.has_differences).toBe(true);
      const review = (
        await asAdmin(
          `select public.vendor_invoice_difference_resolve(
             $1, $2, $3, 'Accepted price is a supplier credit note.',
             'CN-2027-01', $4, 'resolve-difference'
           ) as result`,
          [fixture.societyId, billId, changedSplit.split_set_id, randomUUID()],
        )
      ).rows[0]!.result as { id: string; is_current: boolean };
      expect(review.is_current).toBe(true);
      const reviewsBeforeChange = (
        await asAdmin(
          `select public.vendor_invoice_match_reviews_get($1) as result`,
          [fixture.societyId],
        )
      ).rows[0]!.result as {
        reviews: { id: string; is_current: boolean }[];
      };
      expect(
        reviewsBeforeChange.reviews.find(({ id }) => id === review.id),
      ).toMatchObject({ is_current: true });
      await asAdmin(
        `select public.vendor_receipt_record(
           $1, $2, 'goods_return', $3, null,
           0, 0, 0, 1000, 'One chair later returned.',
           'return-late', $4, 'return-after-review'
         )`,
        [fixture.societyId, lineId, delivery.id, randomUUID()],
      );
      const reviewsAfterChange = (
        await asAdmin(
          `select public.vendor_invoice_match_reviews_get($1) as result`,
          [fixture.societyId],
        )
      ).rows[0]!.result as {
        reviews: { id: string; is_current: boolean }[];
      };
      expect(
        reviewsAfterChange.reviews.find(({ id }) => id === review.id),
      ).toMatchObject({ is_current: false });
      const supplierReview = (
        await asAdmin(
          `select public.vendor_supplier_review_get($1) as result`,
          [fixture.societyId],
        )
      ).rows[0]!.result as {
        suppliers: {
          vendor_id: string;
          outstanding_paise: number;
          open_difference_count: number;
        }[];
      };
      expect(
        supplierReview.suppliers.find(
          ({ vendor_id }) => vendor_id === fixture.vendorId,
        ),
      ).toMatchObject({
        outstanding_paise: 10_000,
        open_difference_count: 1,
      });
      const orderLinkId = (
        await asAdmin(
          `select public.major_works_order_link(
             $1, $2, $3, $4, 'order-link'
           ) as id`,
          [fixture.societyId, fixture.projectId, fixture.orderId, randomUUID()],
        )
      ).rows[0]!.id as string;
      await asAdmin(
        `select public.major_works_variation_save(
           $1, $2, 1000, '2027-01-06', 'VAR-1',
           'Externally approved extra finish.', $3, 'variation'
         )`,
        [fixture.societyId, orderLinkId, randomUUID()],
      );
      const certificateId = (
        await asAdmin(
          `select public.major_works_commitment_event_save(
             $1, $2, 'certificate', null, 5000, '2027-01-07',
             'CERT-1', 'First certified stage.', null, null,
             $3, 'certificate'
           ) as id`,
          [fixture.societyId, orderLinkId, randomUUID()],
        )
      ).rows[0]!.id as string;
      const holdId = (
        await asAdmin(
          `select public.major_works_commitment_event_save(
             $1, $2, 'hold', $3, 500, '2027-01-07',
             'HOLD-1', 'Retention pending snag closure.', null, null,
             $4, 'hold'
           ) as id`,
          [fixture.societyId, orderLinkId, certificateId, randomUUID()],
        )
      ).rows[0]!.id as string;
      await asAdmin(
        `select public.major_works_commitment_event_save(
           $1, $2, 'hold_release', $3, 200, '2027-01-08',
           'HOLD-REL-1', 'Partial snag evidence received.', null, null,
           $4, 'release'
         )`,
        [fixture.societyId, orderLinkId, holdId, randomUUID()],
      );
      const commitments = (
        await asAdmin(
          `select public.major_works_commitments_get($1) as result`,
          [fixture.societyId],
        )
      ).rows[0]!.result as {
        projects: {
          project_id: string;
          committed_paise: number;
          available_paise: number;
          needs_review: boolean;
          orders: {
            certified_paise: number;
            open_hold_paise: number;
            released_hold_paise: number;
          }[];
        }[];
      };
      const project = commitments.projects.find(
        ({ project_id }) => project_id === fixture.projectId,
      )!;
      expect(project).toMatchObject({
        committed_paise: 11_000,
        available_paise: 9_000,
        needs_review: false,
      });
      expect(project.orders[0]).toMatchObject({
        certified_paise: 5_000,
        open_hold_paise: 300,
        released_hold_paise: 200,
      });
      await asAdmin(
        `select public.vendor_work_order_set_status(
           $1, $2, 'cancelled', null, 'Project scope cancelled after evidence.',
           1, 'cancel-order'
         )`,
        [fixture.societyId, fixture.orderId],
      );
      const cancelledCommitments = (
        await asAdmin(
          `select public.major_works_commitments_get($1) as result`,
          [fixture.societyId],
        )
      ).rows[0]!.result as typeof commitments;
      expect(
        cancelledCommitments.projects.find(
          ({ project_id }) => project_id === fixture.projectId,
        ),
      ).toMatchObject({
        available_paise: null,
        needs_review: true,
      });
      const workOrderResult = (
        await asAdmin(`select public.vendor_work_orders_get($1) as result`, [
          fixture.societyId,
        ])
      ).rows[0]!.result as typeof legacy;
      expect(
        workOrderResult.work_orders.find(({ id }) => id === fixture.orderId),
      ).toMatchObject({
        itemisation_state: 'confirmed',
        order_lines: [
          expect.objectContaining({
            quantity_thousandths: 10_000,
            amount_paise: 6_000,
          }),
          expect.objectContaining({
            quantity_thousandths: 1_000,
            amount_paise: 4_000,
          }),
        ],
      });
      await expect(
        dbError(
          asAdmin(
            `select public.vendor_order_lines_save(
               $1, $2, $3, $4::jsonb, 1, 1,
               'Attempt after confirmation.', $5, 'p74-again'
             )`,
            [
              fixture.societyId,
              fixture.orderId,
              legacyOrder.line_set_id,
              lines,
              randomUUID(),
            ],
          ),
        ),
      ).resolves.toMatchObject({ code: '23505' });
    } finally {
      await database.drop();
    }
  });
});
