// Verify exact paise conversion and shared billing setup validation.
import { describe, expect, it } from 'vitest';
import {
  billingSettingsSchema,
  chargeFormSchema,
  DEFAULT_BILLING_SETTINGS,
  billingInterestRateInputSchema,
  paymentDetailsInputSchema,
  rupeesFromPaise,
  rupeesSchema,
} from '../../src/modules/billing/schemas/validation';
import { billingEstimateInputSchema } from '../../src/modules/billing/schemas/generation-validation';
import {
  billingFineInputSchema,
  billingWaiveInputSchema,
  billingPaymentConfirmInputSchema,
  billingPaymentRecordInputSchema,
  billingPaymentRejectInputSchema,
  billingPaymentSubmitInputSchema,
  billingPaymentSchema,
  billingPaymentCorrectionInputSchema,
  billingChequeReportInputSchema,
} from '../../src/modules/billing/schemas/payment-validation';
import {
  billingPaymentPlanCancelInputSchema,
  billingPaymentPlanInputSchema,
  billingRecoveryActionInputSchema,
  billingCollectionEfficiencyInputSchema,
  billingCollectionEfficiencySchema,
} from '../../src/modules/billing/schemas/recovery-validation';
import {
  billingDuesFollowUpCsv,
  billingMonthlyCollectionTotals,
  billingMonthlyCollectionCsv,
} from '../../src/modules/billing/schemas/collection-validation';

function monthRow(month: string, net: string, collected: string) {
  return {
    month,
    bill_count: 1,
    billed_paise: net,
    waived_paise: '0',
    net_billed_paise: net,
    collected_paise: collected,
    collection_percent: null,
  };
}

describe('P43 monthly collection and dues follow-up', () => {
  it('works the total percentage out from the summed paise, rounding half up', () => {
    // 2 of 3 rupees collected over two months is 66.666…%, shown as 66.7.
    const totals = billingMonthlyCollectionTotals([
      monthRow('2026-01-01', '100', '100'),
      monthRow('2026-02-01', '200', '100'),
    ]);
    expect(totals).toMatchObject({
      net_billed_paise: '300',
      collected_paise: '200',
      collection_percent: 66.7,
    });
    expect(
      billingMonthlyCollectionTotals([monthRow('2026-01-01', '0', '0')])
        .collection_percent,
    ).toBeNull();
  });

  it('adds a total row to the monthly CSV with rupees and a blank percent when nothing is billed', () => {
    const csv = billingMonthlyCollectionCsv([monthRow('2026-01-01', '0', '0')]);
    const lines = csv.trim().split(/\r?\n/);
    expect(lines.at(-2)).toBe('2026-01,1,0.00,0.00,0.00,0.00,');
    expect(lines.at(-1)).toBe('Total,1,0.00,0.00,0.00,0.00,');
  });

  it('neutralises spreadsheet formulas in follow-up contact cells', () => {
    const csv = billingDuesFollowUpCsv([
      {
        unit_id: '00000000-0000-4000-8000-000000000001',
        unit_number: 'A-101',
        name: '=HYPERLINK("x")',
        relationship: 'owner',
        phone: '+919800000000',
        email: null,
        outstanding_paise: '150050',
        oldest_due_date: '2026-01-10',
        months_overdue: 2,
        last_payment_on: null,
        last_payment_paise: null,
        awaiting_confirmation: true,
      },
    ]);
    expect(csv).toContain(`'=HYPERLINK`);
    expect(csv).toContain(`'+919800000000`);
    expect(csv).toContain('1500.50');
    expect(csv.trim().endsWith(',Yes')).toBe(true);
  });
});

describe('billing money and setup validation', () => {
  it.each([
    ['0.01', 1],
    ['1', 100],
    ['1.25', 125],
    ['001.20', 120],
    ['123456.78', 12345678],
    ['90071992547409.91', Number.MAX_SAFE_INTEGER],
  ])('converts %s to exactly %i paise', (rupees, paise) => {
    expect(rupeesSchema.parse(rupees)).toBe(paise);
    expect(rupeesSchema.parse(rupeesFromPaise(paise))).toBe(paise);
  });

  it.each([
    '',
    '0',
    '-1',
    '1.001',
    '1e3',
    '1,000',
    'NaN',
    'Infinity',
    '90071992547409.92',
  ])('rejects invalid or unsafe monetary input %s', (input) =>
    expect(rupeesSchema.safeParse(input).success).toBe(false),
  );

  it('keeps formatting exact and rejects values that cannot safely represent paise', () => {
    expect(rupeesFromPaise(0)).toBe('0.00');
    expect(rupeesFromPaise(101)).toBe('1.01');
    expect(() => rupeesFromPaise(1.5)).toThrow(RangeError);
    expect(() => rupeesFromPaise(Number.MAX_SAFE_INTEGER + 1)).toThrow(
      RangeError,
    );
  });

  it('requires an amount for fixed and per-square-foot charges, and none for custom', () => {
    const form = {
      id: null,
      name: ' Monthly maintenance ',
      method: 'fixed',
      amountRupees: '1234.56',
      active: true,
      expectedUpdatedAt: null,
    };
    expect(chargeFormSchema.parse(form)).toMatchObject({
      name: 'Monthly maintenance',
      amountPaise: 123456,
    });
    expect(
      chargeFormSchema.parse({
        ...form,
        method: 'per_sqft',
        amountRupees: '1.25',
      }).amountPaise,
    ).toBe(125);
    expect(
      chargeFormSchema.parse({ ...form, method: 'custom', amountRupees: '' })
        .amountPaise,
    ).toBeNull();
    expect(
      chargeFormSchema.safeParse({ ...form, amountRupees: '' }).success,
    ).toBe(false);
    expect(
      chargeFormSchema.safeParse({ ...form, method: 'custom' }).success,
    ).toBe(false);
    expect(
      chargeFormSchema.safeParse({ ...form, societyId: 'untrusted' }).success,
    ).toBe(false);
  });

  it('requires a separate base and accepts only exact rates up to 100 percent', () => {
    const form = {
      id: null,
      name: 'Surcharge',
      method: 'percent_of_charge',
      amountRupees: '',
      active: true,
      expectedUpdatedAt: null,
      eligibility: 'tenant',
      baseChargeTypeId: '4a696d6f-774c-41d1-ae47-6254d4a8f4cf',
      percentRate: '12.34',
    };
    expect(chargeFormSchema.parse(form)).toMatchObject({
      amountPaise: null,
      percentBasisPoints: 1234,
      eligibility: 'tenant',
    });
    for (const percentRate of ['0', '100.01', '0.001']) {
      expect(chargeFormSchema.safeParse({ ...form, percentRate }).success).toBe(
        false,
      );
    }
    expect(
      chargeFormSchema.safeParse({ ...form, id: form.baseChargeTypeId })
        .success,
    ).toBe(false);
  });

  it('validates the estimate scenario without taking a real unit ID', () => {
    const input = {
      areaSqft: '1250.25',
      occupancy: 'vacant',
      customAmounts: [],
    };
    expect(billingEstimateInputSchema.parse(input)).toMatchObject({
      areaSqft: 1250.25,
      occupancy: 'vacant',
      months: 1,
    });
    expect(
      billingEstimateInputSchema.safeParse({ ...input, areaSqft: '0' }).success,
    ).toBe(false);
    expect(
      billingEstimateInputSchema.safeParse({ ...input, unitId: 'unexpected' })
        .success,
    ).toBe(false);
    expect(
      billingEstimateInputSchema.safeParse({ ...input, months: 13 }).success,
    ).toBe(false);
  });

  it('validates payment identifiers without accepting unrelated or browser-supplied ownership', () => {
    const input = {
      upiId: ' homeish-test@example ',
      payeeName: ' Test Society ',
      qrPath: null,
      expectedUpdatedAt: null,
    };
    expect(paymentDetailsInputSchema.parse(input)).toMatchObject({
      upiId: 'homeish-test@example',
      payeeName: 'Test Society',
    });
    for (const upiId of [
      'not-a-upi-id',
      'a@b',
      'name@',
      '@bank',
      'name @bank',
      'name@/bank',
      '.@bank',
    ]) {
      expect(
        paymentDetailsInputSchema.safeParse({ ...input, upiId }).success,
      ).toBe(false);
    }
    expect(
      paymentDetailsInputSchema.safeParse({ ...input, actorId: 'untrusted' })
        .success,
    ).toBe(false);
  });

  it('keeps late fees off by default and enforces the approved percentage precision and cap', () => {
    expect(DEFAULT_BILLING_SETTINGS.late_fee).toBeNull();
    expect(DEFAULT_BILLING_SETTINGS.bill_email_on_publish).toBe(true);
    expect(billingSettingsSchema.parse({})).toEqual({});
    expect(
      billingSettingsSchema.parse({
        late_fee: { type: 'percent', value: 2.5 },
        reminders: { before_due_days: 3, on_due: true, overdue_every_days: 7 },
      }).late_fee,
    ).toEqual({ type: 'percent', value: 2.5 });
    for (const value of [0, -1, 0.001, 2.555, 100.01, Infinity]) {
      expect(
        billingSettingsSchema.safeParse({
          late_fee: { type: 'percent', value },
        }).success,
      ).toBe(false);
    }
    expect(
      billingSettingsSchema.safeParse({
        late_fee: { type: 'flat', value: 1.5 },
      }).success,
    ).toBe(false);
    expect(
      billingSettingsSchema.safeParse({ due_day_of_month: 32 }).success,
    ).toBe(false);
    expect(billingSettingsSchema.safeParse({ grace_days: -1 }).success).toBe(
      false,
    );
    expect(
      billingSettingsSchema.safeParse({ pending_confirmation_alert_days: 0 })
        .success,
    ).toBe(false);
    expect(
      billingSettingsSchema.safeParse({
        reminders: { before_due_days: 3, on_due: true, overdue_every_days: 0 },
      }).success,
    ).toBe(false);
    expect(
      billingSettingsSchema.safeParse({ upi_id: 'homeish-test@example' })
        .success,
    ).toBe(false);
  });

  it('bounds yearly simple interest rates and requires them for interest modes', () => {
    const input = {
      mode: 'interest',
      ratePercent: '12.50',
      effectiveDate: '2026-12-01',
      societyDecisionReference: 'AGM resolution 4',
      clientRequestId: '4a696d6f-774c-41d1-ae47-6254d4a8f4cf',
    };
    expect(billingInterestRateInputSchema.parse(input).ratePercent).toBe(1250);
    expect(
      billingInterestRateInputSchema.safeParse({
        ...input,
        ratePercent: '24.01',
      }).success,
    ).toBe(false);
    expect(
      billingInterestRateInputSchema.safeParse({
        ...input,
        mode: 'late_fee',
      }).success,
    ).toBe(false);
    expect(
      billingInterestRateInputSchema.safeParse({
        ...input,
        mode: 'late_fee',
        ratePercent: null,
      }).success,
    ).toBe(true);
    expect(
      billingInterestRateInputSchema.safeParse({
        ...input,
        societyDecisionReference: '   ',
      }).success,
    ).toBe(false);
  });

  it('validates correction authority evidence and cheque intake money', () => {
    const correction = {
      paymentId: '00000000-0000-4000-8000-000000000001',
      replacementUnitId: '00000000-0000-4000-8000-000000000002',
      replacementAmountRupees: '800.00',
      effectiveOn: '2026-12-01',
      reason: 'Wrong flat',
      evidenceReference: 'bank case 42',
      previewHash: 'a'.repeat(32),
      clientRequestId: '00000000-0000-4000-8000-000000000003',
    };
    expect(billingPaymentCorrectionInputSchema.parse(correction)).toMatchObject(
      { replacement_amount_paise: 80000 },
    );
    expect(
      billingChequeReportInputSchema.parse({
        unitId: correction.paymentId,
        amountRupees: '800.00',
        chequeNumber: ' ab123 ',
        chequeDate: '2026-12-01',
        clientRequestId: correction.clientRequestId,
      }),
    ).toMatchObject({ amount_paise: 80000, cheque_number: 'AB123' });
  });

  it('validates resident payment submissions and converts rupees exactly', () => {
    const request = {
      unitId: '00000000-0000-4000-8000-000000000001',
      amountRupees: '123.45',
      reference: ' abc123456 ',
      paidOn: '2027-02-01',
      proofPath: null,
      clientRequestId: '00000000-0000-4000-8000-000000000002',
    };
    expect(billingPaymentSubmitInputSchema.parse(request)).toMatchObject({
      amount_paise: 12345,
      reference: 'ABC123456',
      paid_on: '2027-02-01',
    });

    expect(
      billingPaymentSubmitInputSchema.safeParse({
        ...request,
        amountRupees: '1.001',
      }).success,
    ).toBe(false);
    const invalidReference = billingPaymentSubmitInputSchema.safeParse({
      ...request,
      reference: 'bad ref',
    });
    expect(invalidReference.success).toBe(false);
    if (!invalidReference.success) {
      expect(invalidReference.error.issues[0]?.message).toBe(
        'Enter 6 to 30 letters or numbers.',
      );
    }
    expect(
      billingPaymentSubmitInputSchema.safeParse({
        ...request,
        unitId: 'another-unit',
      }).success,
    ).toBe(false);
  });

  it('accepts payment records without unit labels in RPC results', () => {
    expect(
      billingPaymentSchema.safeParse({
        id: '00000000-0000-4000-8000-000000000001',
        unit_id: '00000000-0000-4000-8000-000000000002',
        amount_paise: 100,
        mode: 'upi',
        source: 'resident_submitted',
        reference: 'ABC123',
        paid_on: '2027-02-01',
        status: 'awaiting_confirmation',
        submitted_by: '00000000-0000-4000-8000-000000000003',
        confirmed_by: null,
        confirmed_at: null,
        rejected_at: null,
        reject_reason: null,
        receipt_no: null,
        proof_path: null,
        created_at: '2027-02-01T00:00:00Z',
      }).success,
    ).toBe(true);
  });

  it('validates admin-recorded payment modes and confirm/reject inputs', () => {
    const input = {
      unitId: '00000000-0000-4000-8000-000000000001',
      amountRupees: '50.00',
      mode: 'cash',
      reference: '',
      paidOn: '2027-02-01',
      clientRequestId: '00000000-0000-4000-8000-000000000002',
    };
    expect(billingPaymentRecordInputSchema.parse(input)).toMatchObject({
      amount_paise: 5000,
      reference: null,
      mode: 'cash',
    });
    expect(
      billingPaymentRecordInputSchema.safeParse({
        ...input,
        mode: 'cash',
        reference: 'CASH123',
      }).success,
    ).toBe(false);
    expect(
      billingPaymentRecordInputSchema.safeParse({
        ...input,
        mode: 'cheque',
        reference: 'CHK123456',
      }).success,
    ).toBe(true);
    expect(
      billingPaymentConfirmInputSchema.parse({
        paymentId: input.clientRequestId,
        correctedAmountRupees: '49.99',
      }).corrected_amount_paise,
    ).toBe(4999);
    expect(
      billingPaymentConfirmInputSchema.parse({
        paymentId: input.clientRequestId,
        correctedAmountRupees: '',
      }).corrected_amount_paise,
    ).toBeNull();
    expect(
      billingPaymentRejectInputSchema.safeParse({
        paymentId: input.clientRequestId,
        reason: '  ',
      }).success,
    ).toBe(false);
  });
});

describe('billing fine and waiver validation', () => {
  const unitId = '5b696d6f-774c-41d1-ae47-6254d4a8f4cf';
  const billId = '6c696d6f-774c-41d1-ae47-6254d4a8f4cf';

  it('requires a positive fine amount and a reason', () => {
    expect(
      billingFineInputSchema.parse({
        unitId,
        amountRupees: ' 250.50 ',
        reason: 'Parking violation',
        fineDate: '2026-11-05',
      }),
    ).toEqual({
      unit_id: unitId,
      amount_paise: 25050,
      reason: 'Parking violation',
      fine_date: '2026-11-05',
    });

    for (const amountRupees of ['', '0', '-1', 'abc']) {
      expect(
        billingFineInputSchema.safeParse({
          unitId,
          amountRupees,
          reason: 'Parking violation',
          fineDate: '2026-11-05',
        }).success,
      ).toBe(false);
    }
  });

  it('treats a blank waiver amount as the full outstanding amount', () => {
    expect(
      billingWaiveInputSchema.parse({
        billId,
        amountRupees: '',
        reason: 'Committee approved',
        cancel: false,
      }),
    ).toEqual({
      bill_id: billId,
      amount_paise: null,
      reason: 'Committee approved',
      cancel: false,
    });
    expect(
      billingWaiveInputSchema.parse({
        billId,
        amountRupees: '100',
        reason: 'Committee approved',
        cancel: false,
      }).amount_paise,
    ).toBe(10000);
  });

  it('rejects cancellation with a partial amount or a missing reason', () => {
    expect(
      billingWaiveInputSchema.safeParse({
        billId,
        amountRupees: '100',
        reason: 'Duplicate bill',
        cancel: true,
      }).success,
    ).toBe(false);
    expect(
      billingWaiveInputSchema.safeParse({
        billId,
        amountRupees: '',
        reason: ' ',
        cancel: true,
      }).success,
    ).toBe(false);
  });
});

describe('billing arrears validation', () => {
  const billId = '6c696d6f-774c-41d1-ae47-6254d4a8f4cf';
  const planId = '7c696d6f-774c-41d1-ae47-6254d4a8f4cf';
  const unitId = '5b696d6f-774c-41d1-ae47-6254d4a8f4cf';

  it('converts plan terms to paise and rejects duplicate or unbalanced selections', () => {
    expect(
      billingPaymentPlanInputSchema.parse({
        id: null,
        billIds: [billId],
        downPaymentRupees: '0',
        installmentCount: '12',
        firstDueDate: '2026-12-01',
        remarks: '',
      }),
    ).toEqual({
      plan_id: null,
      bill_ids: [billId],
      down_payment_paise: 0,
      installment_count: 12,
      first_due_date: '2026-12-01',
      remarks: null,
    });
    expect(
      billingPaymentPlanInputSchema.safeParse({
        id: null,
        billIds: [billId, billId],
        downPaymentRupees: '0',
        installmentCount: '12',
        firstDueDate: '2026-12-01',
        remarks: '',
      }).success,
    ).toBe(false);
    expect(
      billingPaymentPlanInputSchema.safeParse({
        id: null,
        billIds: [billId],
        downPaymentRupees: '-1',
        installmentCount: '12',
        firstDueDate: '2026-12-01',
        remarks: '',
      }).success,
    ).toBe(false);
    expect(
      billingPaymentPlanInputSchema.safeParse({
        id: null,
        billIds: [billId],
        downPaymentRupees: '0',
        installmentCount: '2147483648',
        firstDueDate: '2026-12-01',
        remarks: '',
      }).success,
    ).toBe(false);
  });

  it('requires a reason to cancel and keeps recovery action choices closed', () => {
    expect(
      billingPaymentPlanCancelInputSchema.parse({
        planId,
        reason: 'Replacing selected bills',
      }),
    ).toEqual({ plan_id: planId, reason: 'Replacing selected bills' });
    expect(
      billingPaymentPlanCancelInputSchema.safeParse({
        planId,
        reason: ' ',
      }).success,
    ).toBe(false);
    expect(
      billingRecoveryActionInputSchema.safeParse({
        id: null,
        unitId,
        actionDate: '2026-11-25',
        actionType: 'legal_notice',
        outcome: 'reached',
        nextActionDate: '2026-12-01',
        assignedAdminUserId: null,
        status: 'open',
      }).success,
    ).toBe(false);
  });

  it('validates the collection-efficiency cutoff and output shape', () => {
    expect(
      billingCollectionEfficiencyInputSchema.parse({
        asOfDate: '2026-11-25',
      }),
    ).toEqual({ as_of_date: '2026-11-25' });
    expect(
      billingCollectionEfficiencySchema.safeParse({
        as_of_date: '2026-11-25',
        collected_paise: '0',
        billed_paise: '100',
        collection_percent: 0,
      }).success,
    ).toBe(true);
    expect(
      billingCollectionEfficiencySchema.safeParse({
        as_of_date: '2026-11-25',
        collected_paise: '100',
        billed_paise: '100',
        collection_percent: 101,
      }).success,
    ).toBe(false);
  });
});
