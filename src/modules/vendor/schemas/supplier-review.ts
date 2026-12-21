// Validate supplier ageing and fulfilment projections without a payment writer.
import { z } from 'zod';
import { amountOrZero } from './register-common';

export const vendorSupplierReviewSchema = z.object({
  as_of: z.iso.date(),
  can_manage: z.boolean(),
  suppliers: z.array(
    z.object({
      vendor_id: z.uuid(),
      vendor_name: z.string(),
      bill_count: z.number().int().nonnegative(),
      billed_paise: amountOrZero,
      paid_paise: amountOrZero,
      outstanding_paise: amountOrZero,
      not_yet_overdue_paise: amountOrZero,
      overdue_1_30_paise: amountOrZero,
      overdue_31_60_paise: amountOrZero,
      overdue_61_90_paise: amountOrZero,
      overdue_91_plus_paise: amountOrZero,
      open_difference_count: z.number().int().nonnegative(),
      payee_difference_count: z.number().int().nonnegative(),
      on_time_eligible_count: z.number().int().nonnegative(),
      on_time_fulfilled_count: z.number().int().nonnegative(),
      on_time_excluded_count: z.number().int().nonnegative(),
    }),
  ),
});

export type VendorSupplierReview = z.infer<typeof vendorSupplierReviewSchema>;
