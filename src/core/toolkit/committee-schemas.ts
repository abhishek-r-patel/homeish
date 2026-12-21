// Validate P81 committee terms, handovers, review decisions and private releases.
import { z } from 'zod';
import { version } from './validation-shared';

const date = z.iso.date();
const timestamp = z.string().min(1);
const uuid = z.uuid();
const nullableUuid = uuid.nullable();
const safeSummary = z.record(z.string(), z.unknown());

export const committeeReceiptBodySchema = z.object({
  title: z.string(),
  term_id: uuid,
  cutoff_on: date,
  status: z.enum(['transferred', 'transferred_with_exceptions', 'resolved']),
  inventory_version: version,
  gaps: z.array(
    z.object({
      id: uuid,
      section_id: uuid,
      owner_membership_id: uuid,
      reason: z.string(),
      due_on: date,
      status: z.enum(['open', 'resolved']),
      resolution_kind: z.string().nullable(),
      resolution_note: z.string().nullable(),
      resolved_at: timestamp.nullable(),
    }),
  ),
  parties: z.array(
    z.object({
      membership_id: uuid,
      member_name: z.string(),
      post_name: z.string(),
      party_role: z.enum(['outgoing', 'incoming', 'continuing']),
      management_role: z.enum(['admin', 'committee']),
      access_confirmed_at: timestamp.nullable(),
    }),
  ),
  sections: z.array(
    z.object({
      section_key: z.string(),
      title: z.string(),
      responsible_membership_id: nullableUuid,
      safe_summary: safeSummary,
      state: z.string(),
      items: z.array(
        z.object({
          safe_title: z.string(),
          source_kind: z.string(),
          source_version: z.string().nullable(),
          safe_summary: safeSummary,
          availability: z.string(),
          omission_reason: z.string().nullable(),
        }),
      ),
    }),
  ),
});

export const appointmentStateSchema = z.enum([
  'planned',
  'active',
  'acting',
  'outgoing',
  'continuing',
  'ended',
  'vacant',
]);
export type AppointmentState = z.infer<typeof appointmentStateSchema>;

export const committeeAppointmentSchema = z.object({
  id: uuid,
  term_id: uuid,
  post_name: z.string().min(1).max(80),
  holder_membership_id: nullableUuid,
  holder_name: z.string().nullable(),
  management_role: z.enum(['admin', 'committee']),
  state: appointmentStateSchema,
  authority_kind: z.string().min(1),
  authority_reference: z.string().min(1),
  starts_on: date,
  ends_on: date.nullable(),
  overlap_review_on: date.nullable(),
  access_confirmed_at: timestamp.nullable(),
  note: z.string().nullable(),
  version,
  updated_at: timestamp,
});

export const committeeTermSchema = z.object({
  id: uuid,
  title: z.string().min(1).max(120),
  starts_on: date,
  ends_on: date.nullable(),
  status: z.enum(['planned', 'active', 'closed']),
  authority_kind: z.enum([
    'declared_election',
    'published_decision',
    'dated_record',
    'society_named',
  ]),
  authority_reference: z.string().min(1),
  note: z.string().nullable(),
  version,
  created_at: timestamp,
  updated_at: timestamp,
  appointments: z.array(committeeAppointmentSchema),
});

export const committeeRegisterSchema = z.object({
  can_manage: z.boolean(),
  terms: z.array(committeeTermSchema),
});
export type CommitteeRegisterView = z.infer<typeof committeeRegisterSchema>;
export type CommitteeTerm = z.infer<typeof committeeTermSchema>;
export type CommitteeAppointment = z.infer<typeof committeeAppointmentSchema>;

export const committeeTermSaveInputSchema = z
  .object({
    termId: nullableUuid,
    title: z.string().trim().min(1).max(120),
    startsOn: date,
    endsOn: date.nullable(),
    status: committeeTermSchema.shape.status,
    authorityKind: committeeTermSchema.shape.authority_kind,
    authorityReference: z.string().trim().min(1).max(500),
    note: z.string().trim().max(1000).nullable(),
    expectedVersion: version.nullable(),
    clientRequestId: uuid,
  })
  .strict()
  .superRefine((value, context) => {
    if (value.endsOn && value.endsOn < value.startsOn) {
      context.addIssue({
        code: 'custom',
        path: ['endsOn'],
        message: 'End date cannot be before the start date.',
      });
    }
    if (value.termId === null && value.expectedVersion !== null) {
      context.addIssue({
        code: 'custom',
        path: ['expectedVersion'],
        message: 'A new term cannot have an expected version.',
      });
    }
  });

export const committeeAppointmentSaveInputSchema = z
  .object({
    appointmentId: nullableUuid,
    termId: uuid,
    postName: z.string().trim().min(1).max(80),
    holderMembershipId: nullableUuid,
    managementRole: z.enum(['admin', 'committee']),
    state: appointmentStateSchema,
    authorityKind: z.enum([
      'term',
      'election',
      're_elected',
      'mid_term',
      'acting',
      'replacement',
      'swap',
      'vacancy',
    ]),
    authorityReference: z.string().trim().min(1).max(500),
    startsOn: date,
    endsOn: date.nullable(),
    overlapReviewOn: date.nullable(),
    note: z.string().trim().max(1000).nullable(),
    expectedVersion: version.nullable(),
    clientRequestId: uuid,
  })
  .strict()
  .superRefine((value, context) => {
    if (value.endsOn && value.endsOn < value.startsOn) {
      context.addIssue({
        code: 'custom',
        path: ['endsOn'],
        message: 'End date cannot be before the start date.',
      });
    }
    if (value.state === 'vacant' && value.holderMembershipId !== null) {
      context.addIssue({
        code: 'custom',
        path: ['holderMembershipId'],
        message: 'A vacant post cannot have a holder.',
      });
    }
    if (value.state !== 'vacant' && value.holderMembershipId === null) {
      context.addIssue({
        code: 'custom',
        path: ['holderMembershipId'],
        message: 'Choose the post holder.',
      });
    }
    if (value.state === 'outgoing' && value.overlapReviewOn === null) {
      context.addIssue({
        code: 'custom',
        path: ['overlapReviewOn'],
        message: 'Enter the outgoing access review date.',
      });
    }
  });

const transferPartySchema = z.object({
  appointmentId: uuid,
  membershipId: uuid,
  partyRole: z.enum(['outgoing', 'incoming', 'continuing']),
});

export const committeeTransferOpenInputSchema = z
  .object({
    termId: uuid,
    title: z.string().trim().min(1).max(120),
    cutoffOn: date,
    parties: z.array(transferPartySchema).min(2).max(30),
    clientRequestId: uuid,
  })
  .strict()
  .superRefine((value, context) => {
    if (!value.parties.some((party) => party.partyRole === 'outgoing')) {
      context.addIssue({
        code: 'custom',
        path: ['parties'],
        message: 'Choose at least one outgoing party.',
      });
    }
    if (
      !value.parties.some(
        (party) =>
          party.partyRole === 'incoming' || party.partyRole === 'continuing',
      )
    ) {
      context.addIssue({
        code: 'custom',
        path: ['parties'],
        message: 'Choose at least one incoming or continuing party.',
      });
    }
  });

export const committeeTransferPartySchema = z.object({
  id: uuid,
  appointment_id: uuid,
  membership_id: uuid,
  party_role: z.enum(['outgoing', 'incoming', 'continuing']),
  member_name: z.string(),
  post_name: z.string(),
  management_role: z.enum(['admin', 'committee']),
  access_confirmed_at: timestamp.nullable(),
  acknowledged_at: timestamp.nullable(),
  is_current_user: z.boolean(),
});

export const committeeInventoryItemSchema = z.object({
  id: uuid,
  source_kind: z.string(),
  source_id: z.string().nullable(),
  safe_title: z.string(),
  safe_summary: safeSummary,
  source_version: z.string().nullable(),
  availability: z.enum(['available', 'unavailable', 'restricted', 'omitted']),
  omission_reason: z.string().nullable(),
  version,
});

export const committeeTransferSectionSchema = z.object({
  id: uuid,
  section_key: z.enum([
    'finance',
    'open_work',
    'assets',
    'contracts',
    'records',
    'custody',
    'access',
  ]),
  title: z.string(),
  responsible_membership_id: nullableUuid,
  responsible_name: z.string().nullable(),
  safe_summary: safeSummary,
  state: z.enum(['draft', 'offered', 'received', 'disputed', 'resolved']),
  version,
  items: z.array(committeeInventoryItemSchema),
});

export const committeeTransferSchema = z.object({
  id: uuid,
  term_id: uuid,
  title: z.string(),
  cutoff_on: date,
  status: z.enum([
    'draft',
    'circulated',
    'transferred',
    'transferred_with_exceptions',
    'resolved',
  ]),
  inventory_version: version,
  inventory_prepared_at: timestamp.nullable(),
  version,
  can_manage: z.boolean(),
  parties: z.array(committeeTransferPartySchema),
  sections: z.array(committeeTransferSectionSchema),
  replies: z.array(
    z.object({
      id: uuid,
      section_id: uuid,
      party_id: uuid,
      section_version: version,
      decision: z.enum(['received', 'disputed']),
      note: z.string().nullable(),
      replied_at: timestamp,
    }),
  ),
  gaps: z.array(
    z.object({
      id: uuid,
      section_id: uuid,
      owner_membership_id: uuid,
      reason: z.string(),
      due_on: date,
      status: z.enum(['open', 'resolved']),
      resolution_kind: z.string().nullable(),
      resolution_note: z.string().nullable(),
      resolved_at: timestamp.nullable(),
      version,
    }),
  ),
});
export type CommitteeTransferView = z.infer<typeof committeeTransferSchema>;

export const committeeTransferListSchema = z.object({
  can_manage: z.boolean(),
  items: z.array(
    z.object({
      id: uuid,
      term_id: uuid,
      title: z.string(),
      cutoff_on: date,
      status: committeeTransferSchema.shape.status,
      version,
      inventory_version: version,
      inventory_prepared_at: timestamp.nullable(),
      open_gaps: z.number().int().min(0),
      party_roles: z.array(
        z.object({
          membership_id: uuid,
          party_role: z.enum(['outgoing', 'incoming', 'continuing']),
          post_name: z.string(),
        }),
      ),
    }),
  ),
});
export type CommitteeTransferList = z.infer<typeof committeeTransferListSchema>;

export const committeeReceiptSchema = z.object({
  id: uuid,
  transfer_id: uuid,
  receipt_number: z.string(),
  transfer_status: z.enum([
    'transferred',
    'transferred_with_exceptions',
    'resolved',
  ]),
  inventory_version: version,
  body: committeeReceiptBodySchema,
  issued_at: timestamp,
});
export type CommitteeReceipt = z.infer<typeof committeeReceiptSchema>;

export const committeeReceiptListSchema = z.array(
  committeeReceiptSchema.omit({ body: true, transfer_id: true }).extend({
    supersedes_receipt_id: nullableUuid,
  }),
);

export const committeeReleasesSchema = z.array(
  z.object({
    id: uuid,
    receipt_id: uuid,
    status: z.enum([
      'preview',
      'pending_review',
      'released',
      'revoked',
      'expired',
    ]),
    selected_files: z.number().int().min(0).max(25),
    selected_bytes: z.number().int().min(0),
    expires_at: timestamp.nullable(),
    version,
    recipient_party_id: uuid,
    items: z.array(
      z.object({
        id: uuid,
        item_kind: z.enum(['receipt_pdf', 'index_pdf', 'document']),
        file_name: z.string(),
        content_type: z.enum(['application/pdf', 'image/jpeg', 'image/png']),
        size_bytes: z.number().int().min(0),
        position: z.number().int().min(1).max(25),
      }),
    ),
  }),
);

export const committeeReleaseItemSchema = z.object({
  release_id: uuid,
  item_id: uuid,
  item_kind: z.enum(['receipt_pdf', 'index_pdf', 'document']),
  document_version_id: nullableUuid,
  bucket: z.string().nullable(),
  path: z.string().nullable(),
  file_name: z.string(),
  content_type: z.enum(['application/pdf', 'image/jpeg', 'image/png']),
  source_version: z.string().nullable(),
  receipt_id: uuid,
  transfer_id: uuid,
  expires_at: timestamp,
});

export const committeeSectionSaveInputSchema = z
  .object({
    sectionId: uuid,
    responsibleMembershipId: uuid,
    safeSummary: safeSummary,
    expectedVersion: version,
  })
  .strict();

export const committeeItemSaveInputSchema = z
  .object({
    itemId: nullableUuid,
    sectionId: uuid,
    sourceKind: z.enum([
      'manual',
      'billing',
      'expense',
      'meeting',
      'meeting_action',
      'document',
      'service_request',
      'major_work',
      'asset',
      'vendor_contract',
      'deposit',
      'claim',
      'compliance',
      'custody',
    ]),
    sourceId: z.string().trim().max(100).nullable(),
    safeTitle: z.string().trim().min(1).max(120),
    safeSummary: safeSummary,
    sourceVersion: z.string().trim().max(100).nullable(),
    availability: z.enum(['available', 'unavailable', 'restricted', 'omitted']),
    omissionReason: z.string().trim().max(500).nullable(),
    expectedVersion: version.nullable(),
    clientRequestId: uuid,
  })
  .strict()
  .superRefine((value, context) => {
    if (value.sourceKind === 'manual' && value.sourceId !== null) {
      context.addIssue({
        code: 'custom',
        path: ['sourceId'],
        message: 'Manual items cannot have a source reference.',
      });
    }
    if (value.sourceKind !== 'manual' && !value.sourceId) {
      context.addIssue({
        code: 'custom',
        path: ['sourceId'],
        message: 'Choose the source reference.',
      });
    }
    if (value.availability === 'available' && value.omissionReason) {
      context.addIssue({
        code: 'custom',
        path: ['omissionReason'],
        message: 'Available items do not need an omission reason.',
      });
    }
    if (value.availability !== 'available' && !value.omissionReason) {
      context.addIssue({
        code: 'custom',
        path: ['omissionReason'],
        message: 'Explain why the item is not available.',
      });
    }
  });

export const committeePrepareInputSchema = z
  .object({
    transferId: uuid,
    expectedVersion: version,
  })
  .strict();

export const committeeCirculateInputSchema = committeePrepareInputSchema;

export const committeeReplyInputSchema = z
  .object({
    transferId: uuid,
    sectionId: uuid,
    partyId: uuid,
    decision: z.enum(['received', 'disputed']),
    note: z.string().trim().max(1000).nullable(),
    expectedSectionVersion: version,
    clientRequestId: uuid,
  })
  .strict()
  .superRefine((value, context) => {
    if (value.decision === 'disputed' && !value.note) {
      context.addIssue({
        code: 'custom',
        path: ['note'],
        message: 'Explain the dispute.',
      });
    }
  });

export const committeeGapOpenInputSchema = z
  .object({
    transferId: uuid,
    sectionId: uuid,
    replyId: nullableUuid,
    ownerMembershipId: uuid,
    reason: z.string().trim().min(5).max(500),
    dueOn: date,
    clientRequestId: uuid,
  })
  .strict();

export const committeeGapResolveInputSchema = z
  .object({
    gapId: uuid,
    resolutionKind: z.enum(['recovered', 'replaced', 'lost']),
    resolutionNote: z.string().trim().min(5).max(1000),
    expectedVersion: version,
    clientRequestId: uuid,
  })
  .strict();

export const committeeGapReassignInputSchema = z
  .object({
    gapId: uuid,
    ownerMembershipId: uuid,
    reason: z.string().trim().min(5).max(500),
    expectedVersion: version,
    clientRequestId: uuid,
  })
  .strict();

export const committeeAccessConfirmInputSchema = z
  .object({ transferId: uuid, partyId: uuid })
  .strict();

export const committeeCompleteInputSchema = committeePrepareInputSchema;

export const committeeReceiptIssueInputSchema = z
  .object({
    transferId: uuid,
    expectedVersion: version,
    clientRequestId: uuid,
  })
  .strict();

export const committeeSettingPreviewInputSchema = z
  .object({ requestedValue: z.boolean() })
  .strict();

export const committeeSettingSaveInputSchema = z
  .object({
    requestedValue: z.boolean(),
    reason: z.string().trim().min(5).max(500),
    expectedVersion: version,
    confirmedImpact: z.array(z.unknown()).nullable(),
    clientRequestId: uuid,
  })
  .strict();

export const committeeReviewDecisionInputSchema = z
  .object({
    reviewId: uuid,
    approve: z.boolean(),
    note: z.string().trim().max(500).nullable(),
  })
  .strict();

export const committeeCustodyRecordInputSchema = z
  .object({
    checkId: uuid,
    result: z.enum(['checked', 'missing']),
    finding: z.string().trim().min(5).max(1000),
    expectedVersion: version,
    clientRequestId: uuid,
  })
  .strict();

export const committeeReleasePrepareInputSchema = z
  .object({
    transferId: uuid,
    receiptId: uuid,
    recipientPartyId: uuid,
    selectedInventoryIds: z.array(uuid).max(25),
    includeReceipt: z.boolean(),
    includeIndex: z.boolean(),
    clientRequestId: uuid,
  })
  .strict();

export const committeeReleaseStartInputSchema = z
  .object({
    releaseId: uuid,
    reason: z.string().trim().min(5).max(500),
    expectedVersion: version,
    clientRequestId: uuid,
  })
  .strict();

export const committeeReleaseRevokeInputSchema = z
  .object({
    releaseId: uuid,
    reason: z.string().trim().min(5).max(500),
    expectedVersion: version,
  })
  .strict();

export const committeeSettingsSchema = z.object({
  require_independent_review: z.boolean(),
  version,
  pending_reviews: z.array(
    z.object({
      id: uuid,
      kind: z.enum([
        'setting_change',
        'exception_close',
        'release',
        'custody',
        're_election',
      ]),
      target_id: uuid,
      requested_value: z.boolean().nullable(),
      reason: z.string(),
      initiated_by: uuid,
      created_at: timestamp,
    }),
  ),
  can_manage: z.boolean(),
});
export type CommitteeSettingsView = z.infer<typeof committeeSettingsSchema>;

export const committeeCustodyChecksSchema = z.array(
  z.object({
    id: uuid,
    appointment_id: uuid,
    transfer_id: nullableUuid,
    post_name: z.string(),
    holder_name: z.string().nullable(),
    period_key: z.string(),
    item_scope: z.string(),
    checked_on: date,
    due_on: date,
    status: z.enum(['pending', 'pending_review', 'checked', 'missing']),
    finding: z.string().nullable(),
    version,
    recorded_at: timestamp.nullable(),
  }),
);
export type CommitteeCustodyChecks = z.infer<
  typeof committeeCustodyChecksSchema
>;
