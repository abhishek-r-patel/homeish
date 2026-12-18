// Validate P71A household, schedule, attendance, statement and alert payloads.
import { z } from 'zod';

const uuid = z.uuid();
const date = z.iso.date();
const timestamp = z.iso.datetime({ offset: true });
const weekStart = date.refine((value) => {
  const day = new Date(`${value}T00:00:00Z`).getUTCDay();
  return day === 1;
}, 'Choose the Monday that starts the week.');
const weekdays = z
  .array(z.number().int().min(1).max(7))
  .max(7)
  .refine(
    (values) => new Set(values).size === values.length,
    'Choose each day only once.',
  );
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const reason = z.string().trim().min(1).max(500);
const version = z.number().int().positive();

export const staffCoverSettingsInputSchema = z
  .object({
    delegationEnabled: z.boolean(),
    managerTitle: z.string().trim().min(1).max(80),
    publicationPolicy: z.enum(['manager', 'team', 'admin']),
    strictOverdueClearance: z.boolean(),
  })
  .strict();

export const staffTeamInputSchema = z
  .object({
    teamId: uuid.nullable(),
    name: z.string().trim().min(1).max(80),
    active: z.boolean(),
  })
  .strict();

export const staffDelegationInputSchema = z
  .object({
    membershipId: uuid,
    scope: z.enum(['all', 'selected']),
    title: z.string().trim().min(1).max(80),
    teamIds: z.array(uuid).max(50),
    active: z.boolean(),
  })
  .strict()
  .refine(
    ({ scope, teamIds }) =>
      (scope === 'all' && teamIds.length === 0) ||
      (scope === 'selected' && teamIds.length > 0),
    {
      message: 'Choose teams for a selected-team supervisor.',
      path: ['teamIds'],
    },
  );

export const staffAccountLinkInputSchema = z
  .object({ staffId: uuid, userId: uuid, active: z.boolean() })
  .strict();

export const staffPeriodInputSchema = z
  .object({
    periodId: uuid.nullable(),
    linkId: uuid,
    arrangement: z.enum(['regular', 'temporary']),
    startDate: date,
    endDate: date.nullable(),
    weekdays,
    startsAt: time.nullable(),
    endsAt: time.nullable(),
    expectedVersion: version.nullable(),
  })
  .strict()
  .refine(
    ({ startDate, endDate }) => endDate === null || endDate >= startDate,
    {
      message: 'The end date cannot be before the start date.',
      path: ['endDate'],
    },
  )
  .refine(({ startsAt, endsAt }) => (startsAt === null) === (endsAt === null), {
    message: 'Enter both the usual start and end time.',
    path: ['endsAt'],
  })
  .refine(
    ({ periodId, expectedVersion }) =>
      (periodId === null) === (expectedVersion === null),
    { message: 'Reload the arrangement before saving.', path: ['form'] },
  );

export const staffPeriodPauseInputSchema = z
  .object({
    periodId: uuid,
    startsOn: date,
    endsOn: date.nullable(),
    reason,
  })
  .strict()
  .refine(({ startsOn, endsOn }) => endsOn === null || endsOn >= startsOn, {
    message: 'The pause end cannot be before its start.',
    path: ['endsOn'],
  });

export const staffPeriodResumeInputSchema = z
  .object({ pauseId: uuid })
  .strict();

export const staffPeriodEndInputSchema = z
  .object({ periodId: uuid, endDate: date, expectedVersion: version })
  .strict();

export const staffVerificationReviewInputSchema = z
  .object({
    staffId: uuid,
    reviewedOn: date,
    nextReviewOn: date.nullable(),
    note: z
      .string()
      .trim()
      .max(500)
      .nullable()
      .transform((value) => value || null),
  })
  .strict()
  .refine(
    ({ reviewedOn, nextReviewOn }) =>
      nextReviewOn === null || nextReviewOn >= reviewedOn,
    {
      message: 'The next review cannot be before the review date.',
      path: ['nextReviewOn'],
    },
  );

export const staffPatternInputSchema = z
  .object({
    patternId: uuid.nullable(),
    staffId: uuid,
    teamId: uuid,
    areaId: uuid.nullable(),
    vendorContractId: uuid.nullable(),
    mode: z.enum(['usual', 'relief_only']),
    weekdays,
    startsAt: time.nullable(),
    endsAt: time.nullable(),
    fixedWeeklyOff: z.number().int().min(1).max(7).nullable(),
    flexibleWeeklyOff: z.boolean(),
    effectiveFrom: date,
    effectiveThrough: date.nullable(),
  })
  .strict()
  .refine(
    ({ mode, weekdays: values, startsAt, endsAt }) =>
      mode === 'relief_only'
        ? values.length === 0 && startsAt === null && endsAt === null
        : values.length > 0 &&
          startsAt !== null &&
          endsAt !== null &&
          startsAt !== endsAt,
    {
      message: 'Enter work days and a non-zero shift interval.',
      path: ['startsAt'],
    },
  )
  .refine(
    ({ fixedWeeklyOff, flexibleWeeklyOff }) =>
      (fixedWeeklyOff === null) === flexibleWeeklyOff,
    {
      message: 'Choose a fixed off day or flexible weekly off.',
      path: ['fixedWeeklyOff'],
    },
  )
  .refine(
    ({ effectiveFrom, effectiveThrough }) =>
      effectiveThrough === null || effectiveThrough >= effectiveFrom,
    {
      message: 'The effective end cannot be before the start.',
      path: ['effectiveThrough'],
    },
  );

export const staffRotaPublishInputSchema = z
  .object({
    teamId: uuid,
    weekStart,
    shortageReason: z
      .string()
      .trim()
      .max(500)
      .nullable()
      .transform((value) => value || null),
  })
  .strict();

export const staffTimeOffInputSchema = z
  .object({
    staffId: uuid,
    startsOn: date,
    endsOn: date,
    kind: z.enum(['leave', 'rest', 'absence']),
    state: z.enum(['proposed', 'confirmed']),
    reason: z
      .string()
      .trim()
      .max(500)
      .nullable()
      .transform((value) => value || null),
  })
  .strict()
  .refine(({ startsOn, endsOn }) => endsOn >= startsOn, {
    message: 'The end date cannot be before the start date.',
    path: ['endsOn'],
  });

export const staffRestInputSchema = z
  .object({ staffId: uuid, restDate: date })
  .strict();

export const staffCoverProposeInputSchema = z
  .object({
    shiftId: uuid,
    replacementStaffId: uuid,
    startsAt: timestamp,
    endsAt: timestamp,
    reason,
  })
  .strict()
  .refine(({ startsAt, endsAt }) => endsAt > startsAt, {
    message: 'The cover end must be after its start.',
    path: ['endsAt'],
  });

export const staffCoverConfirmInputSchema = z
  .object({ coverId: uuid })
  .strict();

export const staffReliefInputSchema = z
  .object({
    staffId: uuid,
    teamId: uuid,
    areaId: uuid.nullable(),
    startsAt: timestamp,
    endsAt: timestamp,
    reason,
  })
  .strict()
  .refine(({ startsAt, endsAt }) => endsAt > startsAt, {
    message: 'The shift end must be after its start.',
    path: ['endsAt'],
  });

export const staffCoverageRuleInputSchema = z
  .object({
    ruleId: uuid.nullable(),
    teamId: uuid,
    areaId: uuid.nullable(),
    weekdays,
    startsAt: time,
    endsAt: time,
    minimumPeople: z.number().int().min(1).max(200),
    active: z.boolean(),
  })
  .strict()
  .refine(({ startsAt, endsAt }) => startsAt !== endsAt, {
    message: 'The coverage end must differ from its start.',
    path: ['endsAt'],
  });

export const staffShiftMarkInputSchema = z
  .object({
    shiftId: uuid,
    status: z.enum(['present', 'absent', 'leave']),
    actualStartedAt: timestamp.nullable(),
    actualFinishedAt: timestamp.nullable(),
    reason: z
      .string()
      .trim()
      .max(500)
      .nullable()
      .transform((value) => value || null),
  })
  .strict()
  .refine(
    ({ actualStartedAt, actualFinishedAt }) =>
      (actualStartedAt === null) === (actualFinishedAt === null),
    {
      message: 'Enter both actual start and finish, or leave both blank.',
      path: ['actualFinishedAt'],
    },
  )
  .refine(
    ({ status, actualStartedAt }) =>
      status === 'present' || actualStartedAt === null,
    {
      message: 'Actual times apply to Present shifts only.',
      path: ['actualStartedAt'],
    },
  );

export const staffDisputeInputSchema = z
  .object({ shiftMarkId: uuid, reason })
  .strict();

export const staffShiftCorrectInputSchema = z
  .object({
    shiftMarkId: uuid,
    status: z.enum(['present', 'absent', 'leave']),
    actualStartedAt: timestamp.nullable(),
    actualFinishedAt: timestamp.nullable(),
    reason,
  })
  .strict();

export const staffDisputeDecideInputSchema = z
  .object({ queryId: uuid, resolution: reason })
  .strict();

export const staffNoWorkExpectedInputSchema = z
  .object({ staffId: uuid, dates: z.array(date).min(1), reason })
  .strict();

export const staffMonthInputSchema = z
  .object({ month: date })
  .strict()
  .refine(({ month }) => month.endsWith('-01'), {
    message: 'Choose the first day of a month.',
    path: ['month'],
  });

export const staffMonthVersionInputSchema = z
  .object({ monthVersionId: uuid, reason })
  .strict();

export const staffGateDaysInputSchema = z
  .object({
    periodId: uuid,
    month: date,
    dates: z.array(date).min(1),
    previewVersion: z.string().min(1).max(40),
  })
  .strict();

export const staffServiceDayInputSchema = z
  .object({
    periodId: uuid,
    serviceDate: date,
    status: z.enum(['visited', 'did_not_visit']),
    expectedVersion: version.nullable(),
  })
  .strict();

export const staffGateErrorInputSchema = z
  .object({ periodId: uuid, attendanceId: uuid, reason })
  .strict();

export const staffGateErrorResolveInputSchema = z
  .object({ queryId: uuid, resolutionNote: reason })
  .strict();

export const staffAlertInputSchema = z
  .object({
    topic: z.enum([
      'staff_helper_access',
      'staff_helper_visit',
      'staff_verification_review',
      'staff_rota_cover',
      'staff_attendance_review',
      'inspection_recheck',
    ]),
    enabled: z.boolean(),
  })
  .strict();

export const staffTopicSchema = z.object({
  topic: z.enum([
    'staff_helper_access',
    'staff_helper_visit',
    'staff_verification_review',
    'staff_rota_cover',
    'staff_attendance_review',
    'inspection_recheck',
  ]),
  push_enabled: z.boolean(),
});
export const staffTopicsSchema = z.array(staffTopicSchema);

export const staffCoverWorkspaceSchema = z.object({
  can_manage: z.boolean(),
  can_plan: z.boolean(),
  settings: z.object({
    delegation_enabled: z.boolean(),
    manager_title: z.string(),
    publication_policy: z.enum(['manager', 'team', 'admin']),
    strict_overdue_clearance: z.boolean(),
  }),
  teams: z.array(z.object({ id: uuid, name: z.string(), active: z.boolean() })),
  areas: z.array(
    z.object({ id: uuid, label: z.string(), active: z.boolean() }),
  ),
  delegations: z.array(
    z.object({
      id: uuid,
      membership_id: uuid,
      name: z.string(),
      scope: z.enum(['all', 'selected']),
      title: z.string(),
      team_ids: z.array(uuid),
      active: z.boolean(),
    }),
  ),
  supervisors: z.array(
    z.object({
      membership_id: uuid,
      name: z.string(),
    }),
  ),
  accounts: z.array(
    z.object({
      user_id: uuid,
      name: z.string(),
    }),
  ),
  staff: z.array(
    z.object({
      id: uuid,
      staff_code: z.string(),
      name: z.string(),
      employment_status: z.enum(['active', 'on_notice', 'left']),
      team_id: uuid.nullable(),
      team_name: z.string().nullable(),
    }),
  ),
  cover_proposals: z.array(
    z.object({
      id: uuid,
      shift_id: uuid,
      replacement_staff_id: uuid,
      replacement_name: z.string(),
      starts_at: timestamp,
      ends_at: timestamp,
      reason: z.string(),
    }),
  ),
  gate_queries: z.array(
    z.object({
      id: uuid,
      staff_name: z.string(),
      unit_label: z.string(),
      reason: z.string(),
      reported_at: timestamp,
    }),
  ),
});

export const staffPeriodSchema = z.object({
  id: uuid,
  staff_id: uuid,
  staff_name: z.string(),
  staff_phone: z.string().nullable(),
  link_id: uuid,
  unit_id: uuid,
  unit_label: z.string(),
  arrangement: z.enum(['regular', 'temporary']),
  start_date: date,
  end_date: date.nullable(),
  weekdays: weekdays,
  starts_at: z.string().nullable(),
  ends_at: z.string().nullable(),
  status: z.enum(['active', 'paused', 'ended']),
  version,
});
export const staffPeriodsSchema = z.array(staffPeriodSchema);

export const staffVisitMonthSchema = z.object({
  month: date,
  visits: z.array(
    z.object({
      id: uuid,
      entry_at: timestamp,
      exit_at: timestamp.nullable(),
      guard_in: z.string().nullable(),
      guard_out: z.string().nullable(),
    }),
  ),
  service_days: z.array(
    z.object({
      date,
      status: z.enum(['visited', 'did_not_visit']),
      source: z.enum(['manual', 'gate_day']),
      version,
    }),
  ),
});

export const staffGateDaysPreviewSchema = z.object({
  month: date,
  version: z.string(),
  days: z.array(
    z.object({
      date,
      entry_count: z.number().int().nonnegative(),
      already_recorded: z.boolean(),
      recorded_status: z.enum(['visited', 'did_not_visit']).nullable(),
    }),
  ),
});

export const staffShiftSchema = z.object({
  id: uuid,
  staff_id: uuid,
  staff_name: z.string(),
  team_id: uuid,
  team_name: z.string(),
  area_id: uuid.nullable(),
  area: z.string().nullable(),
  source: z.enum(['pattern', 'rota', 'relief']),
  original_date: date,
  starts_at: timestamp,
  ends_at: timestamp,
  state: z.enum(['draft', 'planned', 'started', 'complete', 'cancelled']),
  rota_version_id: uuid.nullable(),
  added_reason: z.string().nullable(),
});
export const staffWeekPreviewSchema = z.object({
  week_start: weekStart,
  cutover_date: date,
  shifts: z.array(staffShiftSchema),
});

export const staffShiftRegisterSchema = z.array(
  z.object({
    shift_id: uuid,
    staff_id: uuid,
    staff_name: z.string(),
    team_id: uuid,
    team_name: z.string(),
    area: z.string().nullable(),
    starts_at: timestamp,
    ends_at: timestamp,
    original_date: date,
    mark_id: uuid.nullable(),
    status: z.enum(['present', 'absent', 'leave']).nullable(),
    actual_started_at: timestamp.nullable(),
    actual_finished_at: timestamp.nullable(),
    dispute_state: z.enum(['none', 'open', 'resolved']),
    self_correction: z.boolean(),
  }),
);

export const staffCoverageSchema = z.object({
  from: z.string(),
  through: z.string(),
  segments: z.array(
    z.object({
      team_id: uuid,
      area_id: uuid.nullable(),
      starts_at: timestamp,
      ends_at: timestamp,
      minimum_people: z.number().int(),
      planned_people: z.number().int(),
      confirmed_people: z.number().int(),
      missing_people: z.number().int(),
    }),
  ),
});

export const staffMonthReviewSchema = z.object({
  month: date,
  version: z
    .object({
      id: uuid,
      number: z.number().int(),
      status: z.enum(['draft', 'signed', 'reopened']),
      signed_at: timestamp.nullable(),
    })
    .nullable(),
  total_shifts: z.number().int().nonnegative(),
  present_shifts: z.number().int().nonnegative(),
  missing_shifts: z.array(
    z.object({
      shift_id: uuid,
      staff_id: uuid,
      staff_name: z.string(),
      starts_at: timestamp,
      ends_at: timestamp,
    }),
  ),
  open_disputes: z.array(
    z.object({
      shift_id: uuid,
      query_id: uuid,
      staff_name: z.string(),
      reason: z.string(),
    }),
  ),
  outstanding_rest: z.array(
    z.object({
      staff_id: uuid,
      staff_name: z.string(),
      weeks: z.number().int().nonnegative(),
      oldest_week: date,
    }),
  ),
  unconfigured_dates: z.array(
    z.object({
      staff_id: uuid,
      staff_name: z.string(),
      date,
      decided: z.boolean(),
      reason: z.string().nullable(),
    }),
  ),
  can_sign: z.boolean(),
  month_ended: z.boolean(),
});

export const staffStatementRowSchema = z.object({
  version: z.number().int(),
  start_date: date,
  staff_code: z.string(),
  staff_name: z.string(),
  team: z.string(),
  area: z.string().nullable(),
  planned_start: timestamp,
  planned_end: timestamp,
  status: z.enum(['present', 'absent', 'leave']),
  actual_start: timestamp.nullable(),
  actual_end: timestamp.nullable(),
  actual_minutes: z.number().int().nullable(),
  cover_for_shift: uuid.nullable(),
  corrected: z.boolean(),
});
export const staffStatementRowsSchema = z.array(staffStatementRowSchema);

export const staffVisitsExportRowsSchema = z.array(
  z.object({
    date,
    entry_count: z.number().int().nonnegative(),
    first_entry: timestamp.nullable(),
    last_exit: timestamp.nullable(),
    open_visit: z.boolean(),
    service_status: z.enum(['visited', 'did_not_visit', 'not_recorded']),
  }),
);

export const staffComparisonInputSchema = z
  .object({ contractId: uuid, month: date })
  .strict()
  .refine(({ month }) => month.endsWith('-01'), {
    message: 'Choose the first day of a month.',
    path: ['month'],
  });

export const staffComparisonSchema = z.object({
  contract_id: uuid,
  contract_scope: z.string(),
  month: date,
  comparison_basis: z.enum(['worker_day', 'attended_shift']),
  worker_days: z.number().int(),
  attended_shifts: z.number().int(),
  selected_actual: z.number().int(),
  known_actual_hours: z.number(),
  unknown_hour_shifts: z.number().int(),
  agency_check_id: uuid.nullable(),
  agency_actual_days: z.number().int().nullable(),
  comparison_only: z.literal(true),
});
