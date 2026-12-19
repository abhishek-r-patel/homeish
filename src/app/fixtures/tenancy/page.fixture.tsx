// Exercise moving screens with synthetic records and injected actions; never call hosted Auth or data.
'use client';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { publicEnvironment } from '@/core/config/public-env';
import type { ServerActionResult } from '@/core/actions/server-action';
import {
  tenancyDecisionInputSchema,
  tenancyDocumentInputSchema,
  tenancyMoveInputSchema,
  tenancyProofKindSchema,
  tenancySettingsInputSchema,
  tenancyVersionInputSchema,
  type TenancyMoveDetail,
  type TenancyPage,
  type TenancyStatus,
  type TenancyWorkspace,
} from '@/modules/tenancy/schemas/moves/validation';
import { tenancyProofsReady } from '@/modules/tenancy/server/moves/presentation';
import { certificatePrepareInputSchema } from '@/modules/tenancy/schemas/transfers/validation';
import type { TenancyActions } from '@/modules/tenancy/components/action-config';
import { TransferWorkspaceView } from '@/modules/tenancy/components/transfer-workspace';
import { TenancyMoveView } from '@/modules/tenancy/components/workspace';
import { TenancyWorkspaceView } from '@/modules/tenancy/components/schedule';
import {
  TenancyRouteState,
  type TenancyRouteStateKind,
} from '@/modules/tenancy/components/route-state';
import { Banner } from '@/components/ui/feedback';
import { CheckboxInput } from '@/components/ui/choice-controls';
import { SelectInput } from '@/components/ui/select-input';
import type { PageSize } from '@/components/ui/table-controls';
import { CertificateApplications } from '@/modules/tenancy/components/certificate-applications';
import { PermitReview } from '@/modules/tenancy/components/permit-review';
import { PermitOutcomes } from '@/modules/tenancy/components/permit-outcomes';
import type {
  CertificateApplicationWorkspace,
  CertificateApplication,
} from '@/modules/tenancy/schemas/transfers/application-validation';
import type {
  PermitOutcomeWorkspace,
  PermitWorkspace,
} from '@/modules/tenancy/schemas/transfers/permit-validation';

const SOCIETY_ID = 'c0d55fc3-0751-4b79-86c1-5b3e25942392';
const UNIT_ID = 'd0d55fc3-0751-4b79-86c1-5b3e25942392';
const ADMIN_MEMBER_ID = 'b0d55fc3-0751-4b79-86c1-5b3e25942392';
const TENANT_MEMBER_ID = 'e0d55fc3-0751-4b79-86c1-5b3e25942392';
const OWNER_MEMBER_ID = 'c0d55fc3-0751-4b79-86c1-5b3e25942392';
const TENANT_ID = 'b0d55fc3-0751-4b79-86c1-5b3e25942392';
const MOVE_ID = 'a0d55fc3-0751-4b79-86c1-5b3e25942392';
const DOCUMENT_ID = 'e0d55fc3-0751-4b79-86c1-5b3e25942392';
const CREATED_AT = '2026-11-15T10:00:00Z';
const STORAGE_BASE = publicEnvironment.NEXT_PUBLIC_SUPABASE_URL.replace(
  /\/$/,
  '',
);
const STORAGE_UPLOAD_PATH = `${new URL(STORAGE_BASE).pathname.replace(/\/$/, '')}/storage/v1/object/upload/sign/tenancy-files/`;
const tenancyCompleteInputSchema = tenancyVersionInputSchema.extend({
  overrideOpenHandover: z.boolean().default(false),
});

const requestFiles: typeof fetch = async (resource, options) => {
  if (
    new URLSearchParams(window.location.search).get('fileTransport') ===
    'intercepted'
  ) {
    return fetch(resource, options);
  }
  const url = new URL(
    resource instanceof Request ? resource.url : String(resource),
    window.location.origin,
  );
  if (url.pathname === '/api/files/upload-url' && options?.method === 'POST') {
    const body: unknown = JSON.parse(z.string().parse(options.body));
    const value = z
      .object({
        moveId: z.uuid(),
        kind: tenancyProofKindSchema,
        contentType: z.string(),
      })
      .parse(body);
    const extension =
      value.contentType === 'application/pdf'
        ? 'pdf'
        : value.contentType === 'image/png'
          ? 'png'
          : 'jpg';
    const path = `${SOCIETY_ID}/moves/${value.moveId}/${value.kind}/${crypto.randomUUID()}.${extension}`;
    return Response.json({
      ok: true,
      data: {
        path,
        signedUrl: `${STORAGE_BASE}/storage/v1/object/upload/sign/tenancy-files/${path}?token=synthetic`,
      },
    });
  }
  if (
    url.origin === new URL(publicEnvironment.NEXT_PUBLIC_SUPABASE_URL).origin &&
    url.pathname.startsWith(STORAGE_UPLOAD_PATH) &&
    options?.method === 'PUT'
  ) {
    return new Response(null, { status: 200 });
  }
  if (url.pathname === '/api/files/url' && options?.method === 'POST') {
    return Response.json(
      {
        ok: false,
        error: {
          code: 'FORBIDDEN',
          message:
            'This synthetic fixture does not issue real file links. Automated browser tests simulate private-link responses.',
        },
      },
      { status: 403 },
    );
  }
  throw new Error(
    'Unexpected synthetic file operation. No network request was sent.',
  );
};
const ROLE_NAMES = {
  admin: 'Synthetic Admin',
  owner: 'Synthetic Owner',
  tenant: 'Synthetic Tenant',
  committee: 'Synthetic Committee',
  guard: 'Synthetic Guard',
};
const roleSchema = z.enum(['admin', 'owner', 'tenant', 'committee', 'guard']);
type FixtureRole = z.infer<typeof roleSchema>;
const ROUTE_STATES = [
  'loading',
  'error',
  'disabled',
  'denied',
  'not_found',
  'invalid_filters',
] as const satisfies readonly TenancyRouteStateKind[];
const scenarioSchema = z.enum([
  'workflow',
  'scheduled',
  'pagination',
  'move_out',
  'renewal',
  'empty',
  'transfers',
  'record_transfer',
  'applications',
  'renovation',
  ...ROUTE_STATES,
]);
const duesSchema = z.enum(['not_checked', 'cleared', 'pending']);
type DuesMode = z.infer<typeof duesSchema>;

function input(data: FormData): unknown {
  const raw = data.get('input');
  if (typeof raw !== 'string')
    throw new Error('Missing synthetic moving input.');
  return JSON.parse(raw);
}
function failure(message: string): ServerActionResult<unknown> {
  return { ok: false, code: 'CONFLICT', message };
}
function dues(mode: DuesMode): TenancyMoveDetail['dues'] {
  return mode === 'not_checked'
    ? { status: mode, balance_paise: null, checked_at: null }
    : {
        status: mode,
        balance_paise: mode === 'pending' ? '12345' : '0',
        checked_at: CREATED_AT,
      };
}
function sampleMove(
  kind: 'move_in' | 'move_out' = 'move_in',
): TenancyMoveDetail {
  return {
    move: {
      id: MOVE_ID,
      unit_id: UNIT_ID,
      unit_number: 'A-101',
      kind,
      status: kind === 'move_in' ? 'awaiting_consent' : 'pending_review',
      starts_at: '2026-11-16T03:30:00Z',
      ends_at: '2026-11-16T04:30:00Z',
      version: 1,
      can_view_details: true,
    },
    tenant_membership_id: TENANT_ID,
    tenant_name: ROLE_NAMES.tenant,
    agreement_expires_on: kind === 'move_in' ? '2027-11-15' : null,
    amenity_booking_id: null,
    completed_at: null,
    owner_consent_valid: kind === 'move_out',
    police_verification_required: false,
    can_manage: false,
    can_consent: false,
    can_cancel: false,
    documents: [],
    dues: kind === 'move_out' ? dues('not_checked') : null,
    events: [
      {
        id: DOCUMENT_ID,
        action: 'created',
        status: kind === 'move_in' ? 'awaiting_consent' : 'pending_review',
        reason: null,
        actor_name: ROLE_NAMES.admin,
        created_at: CREATED_AT,
      },
    ],
  };
}

export default function TenancyFixturePage() {
  const [role, setRole] = useState<FixtureRole>('admin');
  const [scenario, setScenario] =
    useState<z.infer<typeof scenarioSchema>>('workflow');
  const [moves, setMoves] = useState<readonly TenancyMoveDetail[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [required, setRequired] = useState(false);
  const [readOnly, setReadOnly] = useState(false);
  const [duesMode, setDuesMode] = useState<DuesMode>('not_checked');
  const [financialFailure, setFinancialFailure] = useState(false);
  const [attachmentFailure, setAttachmentFailure] = useState(false);
  const [lostResponse, setLostResponse] = useState(false);
  const [occupancyActive, setOccupancyActive] = useState(false);
  const [attempts, setAttempts] = useState(0);
  const [uniqueKeys, setUniqueKeys] = useState(0);
  const [status, setStatus] = useState<TenancyStatus | null>(null);
  const [offset, setOffset] = useState(0);
  const [limit, setLimit] = useState<PageSize>(10);
  const creations = useRef(new Map<string, string>());
  const [creators, setCreators] = useState<ReadonlyMap<string, FixtureRole>>(
    () => new Map(),
  );
  const responseLost = useRef(false);
  const privateRole = role === 'admin' || role === 'owner' || role === 'tenant';
  const canManage = role === 'admin';
  const audience =
    role === 'guard'
      ? 'guard'
      : role === 'committee' || role === 'admin'
        ? 'management'
        : 'resident';

  useEffect(() => {
    const change = () => {
      if (!privateRole) {
        setSelected(null);
        return;
      }
      const match = /^#move-(.+)$/.exec(window.location.hash);
      setSelected(match ? z.uuid().parse(match[1]) : null);
    };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, [privateRole]);

  const workspace: TenancyWorkspace = {
    today: '2026-11-15',
    timezone: 'Asia/Kolkata',
    unit_label: 'Flat',
    can_manage: canManage,
    can_create: privateRole,
    can_write: !readOnly,
    police_verification_required: required,
    amenity_enabled: false,
    units: privateRole ? [{ id: UNIT_ID, number: 'A-101' }] : [],
    tenants: privateRole
      ? [{ id: TENANT_ID, name: ROLE_NAMES.tenant, status: 'active' }]
      : [],
    occupancies: privateRole
      ? [
          {
            unit_id: UNIT_ID,
            membership_id: TENANT_ID,
            is_tenant: true,
            status: occupancyActive ? 'active' : 'pending',
          },
        ]
      : [],
    bookings: [],
  };
  const found = moves.find((move) => move.move.id === selected);
  const detail: TenancyMoveDetail | null =
    found && privateRole
      ? {
          ...found,
          can_manage: canManage,
          can_consent:
            role === 'owner' && found.move.status === 'awaiting_consent',
          can_cancel: canManage || creators.get(found.move.id) === role,
          police_verification_required: required,
          dues: found.move.kind === 'move_out' ? dues(duesMode) : null,
        }
      : null;
  const visible =
    scenario === 'empty'
      ? []
      : moves.filter(
          (record) =>
            (!status || record.move.status === status) &&
            (role !== 'guard' ||
              ['approved', 'completed', 'cancelled'].includes(
                record.move.status,
              )),
        );
  const page: TenancyPage = {
    items: visible
      .slice(offset, offset + limit)
      .map((record) => ({ ...record.move, can_view_details: privateRole })),
    total: visible.length,
    limit,
    offset,
  };
  const applicationWorkspace: CertificateApplicationWorkspace = {
    today: '2026-12-19',
    can_manage: canManage,
    can_apply: role === 'owner' || role === 'tenant',
    can_write: !readOnly,
    occupancies:
      role === 'owner' || role === 'tenant'
        ? [
            {
              id: OWNER_MEMBER_ID,
              unit_id: UNIT_ID,
              unit_number: 'A-101',
              applicant_type: role,
            },
          ]
        : [],
    rules: [
      {
        id: '20d55fc3-0751-4b79-86c1-5b3e25942392',
        purpose: 'address',
        eligible_applicants: ['owner', 'tenant'],
        evidence_checklist: ['Current address reference'],
        expires_in_days: 30,
        active: true,
        rule_version: 1,
      },
      {
        id: '21d55fc3-0751-4b79-86c1-5b3e25942392',
        purpose: 'renovation',
        eligible_applicants: ['owner', 'tenant'],
        evidence_checklist: ['Approved work evidence'],
        expires_in_days: null,
        active: true,
        rule_version: 1,
      },
    ],
    applications: [
      {
        id: '22d55fc3-0751-4b79-86c1-5b3e25942392',
        occupancy_id: OWNER_MEMBER_ID,
        unit_id: UNIT_ID,
        unit_number: 'A-101',
        applicant_name:
          role === 'committee' ? 'Private applicant' : 'Synthetic Owner',
        purpose: scenario === 'renovation' ? 'renovation' : 'address',
        explanation: role === 'committee' ? null : 'Bank address update',
        references: role === 'committee' ? null : 'Authorised address record',
        status: 'approved',
        reason: null,
        policy_snapshot: {
          rule_id:
            scenario === 'renovation'
              ? '21d55fc3-0751-4b79-86c1-5b3e25942392'
              : '20d55fc3-0751-4b79-86c1-5b3e25942392',
          rule_version: 1,
          eligible_applicants: ['owner', 'tenant'],
          evidence_checklist:
            scenario === 'renovation'
              ? ['Approved work evidence']
              : ['Current address reference'],
          expires_in_days: scenario === 'renovation' ? null : 30,
        },
        submission_version: 1,
        version: 2,
        created_at: CREATED_AT,
        updated_at: CREATED_AT,
        can_edit: false,
        files: role === 'committee' ? [] : [],
        certificates:
          scenario === 'renovation'
            ? []
            : [
                {
                  id: '23d55fc3-0751-4b79-86c1-5b3e25942392',
                  number: 'NOC/2026-27/0001',
                  path:
                    role === 'committee'
                      ? ''
                      : `${SOCIETY_ID}/tenancy-certificates/23d55fc3-0751-4b79-86c1-5b3e25942392.pdf`,
                  issued_at: CREATED_AT,
                  expires_on: '2026-12-15',
                  revoked_at: null,
                  superseded_by: null,
                },
              ],
        events: [],
      } satisfies CertificateApplication,
    ],
  };
  const permitWorkspace: PermitWorkspace = {
    today: '2026-12-19',
    visitor_enabled: true,
    can_manage: canManage,
    can_apply: role === 'owner' || role === 'tenant',
    can_write: !readOnly,
    households: [
      {
        membership_id: OWNER_MEMBER_ID,
        unit_id: UNIT_ID,
        name: 'Synthetic Owner',
        relationship: 'owner',
      },
      {
        membership_id: TENANT_MEMBER_ID,
        unit_id: UNIT_ID,
        name: 'Synthetic Tenant',
        relationship: 'tenant',
      },
    ],
    permits: [
      {
        id: '24d55fc3-0751-4b79-86c1-5b3e25942392',
        application_id: '22d55fc3-0751-4b79-86c1-5b3e25942392',
        unit_id: UNIT_ID,
        unit_number: 'A-101',
        applicant_membership_id: OWNER_MEMBER_ID,
        scope: 'Replace kitchen tiles',
        starts_on: '2026-12-19',
        ends_on: '2026-12-21',
        allowed_start_time: '09:00:00',
        allowed_end_time: '17:00:00',
        allowed_weekdays: [1, 2, 3, 4, 5, 6],
        excluded_dates: [],
        debris_terms: 'Protect the corridor and remove debris daily.',
        restrictions: 'No balcony work.',
        status: 'approved',
        version: 3,
        can_manage: canManage,
        can_confirm: role === 'owner' || role === 'tenant',
        payer_confirmed: true,
        owner_notified: true,
        tenant_schedule_confirmed: true,
        before_inspection_passed: true,
        work_closed: false,
        held_paise: '1000000',
        disputed_paise: '0',
        workers: [
          {
            id: '25d55fc3-0751-4b79-86c1-5b3e25942392',
            name: 'Synthetic Worker',
            trade: 'Tiler',
            active: true,
            version: 2,
          },
        ],
        visits: [
          {
            id: '26d55fc3-0751-4b79-86c1-5b3e25942392',
            worker_id: '25d55fc3-0751-4b79-86c1-5b3e25942392',
            approval_id: '27d55fc3-0751-4b79-86c1-5b3e25942392',
            visit_on: '2026-12-19',
            code: '482901',
            state: 'ready',
            checked_in_at: null,
            checked_out_at: null,
          },
        ],
      },
    ],
  };
  const permitOutcomes: PermitOutcomeWorkspace = {
    can_manage: canManage,
    can_inspect: canManage,
    can_dispute: role === 'owner' || role === 'tenant',
    my_membership_id: role === 'admin' ? ADMIN_MEMBER_ID : null,
    supervisors: canManage
      ? [
          {
            membership_id: '28d55fc3-0751-4b79-86c1-5b3e25942392',
            name: 'Synthetic Supervisor',
          },
        ]
      : [],
    permits: [
      {
        id: permitWorkspace.permits[0]!.id,
        unit_number: 'A-101',
        scope: permitWorkspace.permits[0]!.scope,
        status: 'approved',
        version: 3,
        work_closed: false,
        held_paise: '1000000',
        disputed_paise: '0',
        inspections: [
          {
            id: '29d55fc3-0751-4b79-86c1-5b3e25942392',
            permit_id: permitWorkspace.permits[0]!.id,
            phase: 'before',
            result: 'passed',
            notes: 'Common area was clear before work.',
            evidence_path: null,
            assigned_membership_id: '28d55fc3-0751-4b79-86c1-5b3e25942392',
            created_at: CREATED_AT,
          },
        ],
        disputes: [],
        deposit_events: [
          {
            id: '2ad55fc3-0751-4b79-86c1-5b3e25942392',
            permit_id: permitWorkspace.permits[0]!.id,
            kind: 'receipt',
            amount_paise: '1000000',
            effective_on: '2026-12-19',
            external_reference: 'EXT-100',
            reason: null,
            evidence_path: null,
            created_at: CREATED_AT,
          },
        ],
      },
    ],
  };

  function current(data: FormData) {
    const version = tenancyCompleteInputSchema.parse(input(data));
    const record = moves.find((move) => move.move.id === version.moveId);
    if (!record || record.move.version !== version.expectedVersion)
      throw new Error('The synthetic request changed. Reload the fixture.');
    return record;
  }
  function save(
    next: TenancyMoveDetail,
    action: TenancyMoveDetail['events'][number]['action'],
    reason: string | null = null,
  ) {
    setMoves((rows) =>
      rows.map((row) =>
        row.move.id !== next.move.id
          ? row
          : {
              ...next,
              move: { ...next.move, version: row.move.version + 1 },
              events: [
                ...row.events,
                {
                  id: crypto.randomUUID(),
                  action,
                  status: next.move.status,
                  reason,
                  actor_name: ROLE_NAMES[role],
                  created_at: next.completed_at ?? CREATED_AT,
                },
              ],
            },
      ),
    );
  }
  const actions: TenancyActions = {
    create: async (data) => {
      const parsed = tenancyMoveInputSchema.parse(input(data));
      setAttempts((value) => value + 1);
      const existing = creations.current.get(parsed.clientRequestId);
      let id = existing;
      if (!id) {
        const createdId = crypto.randomUUID();
        id = createdId;
        creations.current.set(parsed.clientRequestId, id);
        setCreators((values) => new Map(values).set(createdId, role));
        const record = sampleMove(parsed.kind);
        record.move = {
          ...record.move,
          id,
          starts_at: parsed.startsAt,
          ends_at: parsed.endsAt,
        };
        record.agreement_expires_on = parsed.agreementExpiresOn;
        record.events = record.events.map((event) => ({
          ...event,
          actor_name: ROLE_NAMES[role],
        }));
        setMoves((rows) => [...rows, record]);
      }
      setUniqueKeys(creations.current.size);
      if (lostResponse && !responseLost.current) {
        responseLost.current = true;
        throw new Error('Synthetic lost response after saving.');
      }
      return { ok: true, data: id, message: 'Move request created.' };
    },
    attach: async (data) => {
      const parsed = tenancyDocumentInputSchema.parse(input(data));
      if (attachmentFailure) {
        setAttachmentFailure(false);
        return {
          ok: false,
          code: 'INTERNAL_ERROR',
          referenceId: 'ERR-A1B2C3D4E5',
          message:
            'The proof was uploaded but not attached. No proof metadata was saved; retry attachment.',
        };
      }
      const record = moves.find((move) => move.move.id === parsed.moveId);
      if (!record || record.move.version !== parsed.expectedVersion)
        return failure('The request changed. Refresh and retry.');
      save(
        {
          ...record,
          documents: [
            ...record.documents,
            {
              id: crypto.randomUUID(),
              kind: parsed.kind,
              path: parsed.path,
              content_type: 'application/pdf',
              size_bytes: 32,
              created_at: CREATED_AT,
            },
          ],
        },
        'document_attached',
      );
      return { ok: true, message: 'Private proof attached.' };
    },
    consent: async (data) => {
      const record = current(data);
      if (
        role !== 'owner' ||
        !tenancyProofsReady({
          ...record,
          police_verification_required: required,
        })
      )
        return failure(
          'An active owner must consent after all required proofs are attached.',
        );
      save(
        {
          ...record,
          owner_consent_valid: true,
          move: { ...record.move, status: 'pending_review' },
        },
        'consented',
      );
      return {
        ok: true,
        message: 'Owner consent recorded. Access is unchanged.',
      };
    },
    decide: async (data) => {
      const parsed = tenancyDecisionInputSchema.parse(input(data));
      const record = moves.find((move) => move.move.id === parsed.moveId);
      if (!record || record.move.version !== parsed.expectedVersion)
        return failure('The request changed. Refresh and retry.');
      if (
        parsed.decision === 'approved' &&
        (!canManage ||
          !record.owner_consent_valid ||
          !tenancyProofsReady({
            ...record,
            police_verification_required: required,
          }))
      )
        return failure(
          'Approval requires administrator access, required proof and owner consent.',
        );
      save(
        { ...record, move: { ...record.move, status: parsed.decision } },
        parsed.decision,
        parsed.reason,
      );
      return {
        ok: true,
        message: 'Schedule decision saved. Access is unchanged.',
      };
    },
    complete: async (data) => {
      const record = current(data);
      if (financialFailure && record.move.kind === 'move_out') {
        setFinancialFailure(false);
        return {
          ok: false,
          code: 'INTERNAL_ERROR',
          referenceId: 'ERR-F1A2B3C4D5',
          message:
            'Dues could not be checked. The move was not completed; retry.',
        };
      }
      if (
        !canManage ||
        record.move.status !== 'approved' ||
        (record.move.kind === 'move_out' && duesMode === 'pending')
      )
        return failure(
          'This move cannot be completed. Check approval and current dues.',
        );
      save(
        {
          ...record,
          completed_at: new Date(
            (Date.parse(record.move.starts_at) +
              Date.parse(record.move.ends_at)) /
              2,
          ).toISOString(),
          move: { ...record.move, status: 'completed' },
        },
        'completed',
      );
      setOccupancyActive(record.move.kind === 'move_in');
      return {
        ok: true,
        message: 'Actual move completed. Core occupancy changed.',
      };
    },
    issue: async (data) => {
      const record = current(data);
      if (financialFailure) {
        setFinancialFailure(false);
        return {
          ok: false,
          code: 'INTERNAL_ERROR',
          referenceId: 'ERR-F1A2B3C4D5',
          message: 'Dues could not be checked. No NOC was issued; retry.',
        };
      }
      if (
        !canManage ||
        record.move.status !== 'completed' ||
        duesMode === 'pending'
      )
        return failure('Current positive dues block NOC issue.');
      save(
        {
          ...record,
          documents: [
            ...record.documents,
            {
              id: DOCUMENT_ID,
              kind: 'noc',
              path: `${SOCIETY_ID}/moves/${record.move.id}/noc/${DOCUMENT_ID}.pdf`,
              content_type: 'application/pdf',
              size_bytes: 256,
              created_at: record.completed_at ?? CREATED_AT,
            },
          ],
        },
        'noc_issued',
      );
      return { ok: true, message: 'Approved move-out NOC issued.' };
    },
    settings: async (data) => {
      const parsed = tenancySettingsInputSchema.parse(input(data));
      setRequired(parsed.policeVerificationRequired);
      return { ok: true, message: 'Proof requirement saved.' };
    },
  };

  const issueCertificate = async (data: FormData) => {
    const parsed = certificatePrepareInputSchema.parse(input(data));
    const record = moves.find((move) => move.move.id === parsed.moveId);
    if (!record) throw new Error('The synthetic move was not found.');
    if (financialFailure) {
      setFinancialFailure(false);
      return {
        ok: false as const,
        code: 'INTERNAL_ERROR' as const,
        referenceId: 'ERR-F1A2B3C4D5',
        message: 'Dues could not be checked. No NOC was issued; retry.',
      };
    }
    if (
      !canManage ||
      record.move.status !== 'completed' ||
      duesMode === 'pending'
    )
      return failure('Current positive dues block certificate issue.');
    save(
      {
        ...record,
        documents: [
          ...record.documents,
          {
            id: DOCUMENT_ID,
            kind: 'noc',
            path: `${SOCIETY_ID}/moves/${record.move.id}/noc/${DOCUMENT_ID}.pdf`,
            content_type: 'application/pdf',
            size_bytes: 256,
            created_at: record.completed_at ?? CREATED_AT,
          },
        ],
      },
      'noc_issued',
    );
    return {
      ok: true as const,
      message: 'Numbered tenancy certificate issued.',
    };
  };

  function changeScenario(value: z.infer<typeof scenarioSchema>) {
    setScenario(value);
    setSelected(null);
    setStatus(null);
    setOffset(0);
    setDuesMode('not_checked');
    setOccupancyActive(value === 'move_out');
    if (value === 'move_out') {
      setMoves([sampleMove('move_out')]);
      setSelected(MOVE_ID);
    } else if (value === 'renewal') {
      const record = sampleMove();
      record.move.status = 'completed';
      record.completed_at = CREATED_AT;
      record.owner_consent_valid = true;
      record.documents = [
        {
          id: DOCUMENT_ID,
          kind: 'rental_agreement',
          path: `${SOCIETY_ID}/moves/${MOVE_ID}/rental_agreement/${DOCUMENT_ID}.pdf`,
          content_type: 'application/pdf',
          size_bytes: 32,
          created_at: CREATED_AT,
        },
      ];
      setMoves([record]);
      setOccupancyActive(true);
      setSelected(MOVE_ID);
    } else if (value === 'scheduled' || value === 'pagination') {
      setMoves(
        Array.from({ length: value === 'pagination' ? 27 : 1 }, (_, index) => {
          const record = sampleMove();
          const moveId = index === 0 ? MOVE_ID : crypto.randomUUID();
          const documentId = index === 0 ? DOCUMENT_ID : crypto.randomUUID();
          record.move = {
            ...record.move,
            id: moveId,
            unit_id: index === 0 ? UNIT_ID : crypto.randomUUID(),
            unit_number: `A-${101 + index}`,
            status: index % 2 ? 'awaiting_consent' : 'approved',
          };
          record.owner_consent_valid = record.move.status === 'approved';
          record.documents = [
            {
              id: documentId,
              kind: 'rental_agreement',
              path: `${SOCIETY_ID}/moves/${moveId}/rental_agreement/${documentId}.pdf`,
              content_type: 'application/pdf',
              size_bytes: 32,
              created_at: CREATED_AT,
            },
          ];
          return record;
        }),
      );
    } else setMoves([]);
  }
  const routeState = ROUTE_STATES.find((state) => state === scenario);
  return (
    <>
      <title>Tenancy fixture | Homeish</title>
      <header className="mx-auto grid w-full max-w-content-default gap-space-4 px-space-4 pt-space-5">
        <Banner title="Synthetic tenancy fixture" tone="info">
          Development-only records and injected actions. No hosted Auth or
          database writes. Files stay in this browser; automated tests
          explicitly use intercepted file HTTP. Completion simulates entering
          the approved moving window. Reload to reset.
        </Banner>
        <div className="grid gap-space-4 medium:grid-cols-2">
          <SelectInput
            id="fixture-role"
            label="Fixture role"
            value={role}
            options={roleSchema.options.map((value) => ({
              value,
              label: ROLE_NAMES[value],
            }))}
            onChange={(event) => {
              const next = roleSchema.parse(event.currentTarget.value);
              setRole(next);
              if (next === 'guard' || next === 'committee') {
                setSelected(null);
                window.location.hash = 'schedule';
              }
            }}
          />
          <SelectInput
            id="fixture-scenario"
            label="Fixture scenario"
            value={scenario}
            options={scenarioSchema.options.map((value) => ({
              value,
              label: value.replaceAll('_', ' '),
            }))}
            onChange={(event) =>
              changeScenario(scenarioSchema.parse(event.currentTarget.value))
            }
          />
          <SelectInput
            id="fixture-dues"
            label="Fixture dues"
            value={duesMode}
            options={[
              { value: 'not_checked', label: 'Billing disabled' },
              { value: 'cleared', label: 'Cleared' },
              { value: 'pending', label: 'Positive balance' },
            ]}
            onChange={(event) =>
              setDuesMode(duesSchema.parse(event.currentTarget.value))
            }
          />
          <div className="grid gap-space-2">
            <CheckboxInput
              id="fixture-read-only"
              label="Read-only society"
              checked={readOnly}
              onChange={(event) => setReadOnly(event.currentTarget.checked)}
            />
            <CheckboxInput
              id="fixture-lost-response"
              label="Lose first creation response"
              checked={lostResponse}
              onChange={(event) => setLostResponse(event.currentTarget.checked)}
            />
            <CheckboxInput
              id="fixture-attachment-failure"
              label="Fail next proof attachment"
              checked={attachmentFailure}
              onChange={(event) =>
                setAttachmentFailure(event.currentTarget.checked)
              }
            />
            <CheckboxInput
              id="fixture-dues-failure"
              label="Fail next financial check"
              checked={financialFailure}
              onChange={(event) =>
                setFinancialFailure(event.currentTarget.checked)
              }
            />
          </div>
        </div>
        <p className="text-caption text-ink-muted" role="status">
          Synthetic Core tenant occupancy:{' '}
          {occupancyActive ? 'active' : 'not active'}. Creation attempts:{' '}
          {attempts}. Unique creation keys: {uniqueKeys}.
        </p>
      </header>
      <main
        className="mx-auto grid min-h-dvh w-full max-w-content-default gap-space-5 px-space-4 py-space-6 text-ink"
        data-storage-origin={
          new URL(publicEnvironment.NEXT_PUBLIC_SUPABASE_URL).origin
        }
      >
        {scenario === 'applications' || scenario === 'renovation' ? (
          <h1 className="text-title font-semibold">
            {scenario === 'applications'
              ? 'Private Certificates'
              : 'Renovation Workflow'}
          </h1>
        ) : null}
        {scenario === 'applications' ? (
          <CertificateApplications workspace={applicationWorkspace} />
        ) : scenario === 'renovation' ? (
          <>
            <PermitReview
              applications={applicationWorkspace}
              workspace={permitWorkspace}
            />
            <PermitOutcomes workspace={permitOutcomes} />
          </>
        ) : scenario === 'transfers' || scenario === 'record_transfer' ? (
          <TransferWorkspaceView
            detail={
              scenario === 'record_transfer'
                ? {
                    case: {
                      id: 'f0d55fc3-0751-4b79-86c1-5b3e25942392',
                      unit_id: UNIT_ID,
                      stage: 'completed',
                      received_on: '2026-11-15',
                      documents_checked_on: '2026-11-15',
                      committee_decision_on: null,
                      dues_settled_on: '2026-11-15',
                      completed_on: '2026-11-15',
                      rejected_on: null,
                      withdrawn_on: null,
                      closing_reason: null,
                      transfer_record_mode: 'record_only',
                      handover_final_noc_required: true,
                      ownership_reported_on: '2026-11-15',
                      ownership_document_reference: 'Registry receipt 481',
                      ownership_admin_attestation:
                        'Checked as a record-only society process.',
                      internal_checklist_completed_at: null,
                      internal_checklist_completed_by: null,
                      internal_checklist_certificate_id: null,
                      version: 5,
                    },
                    parties: [
                      {
                        id: '11d55fc3-0751-4b79-86c1-5b3e25942392',
                        role: 'seller',
                        membership_id: OWNER_MEMBER_ID,
                        name: 'Synthetic Owner',
                        phone: null,
                        email: null,
                        active: true,
                      },
                      {
                        id: '12d55fc3-0751-4b79-86c1-5b3e25942392',
                        role: 'buyer',
                        membership_id: null,
                        name: 'Synthetic Buyer',
                        phone: null,
                        email: null,
                        active: true,
                      },
                    ],
                    decision: null,
                    handovers: [],
                    files: [],
                    certificates: [],
                    revisions: [],
                  }
                : null
            }
            dues={null}
            certificates={[]}
            acknowledgement={
              role === 'admin'
                ? { acknowledged: false, acknowledged_at: null }
                : null
            }
            mode={
              role === 'committee'
                ? 'committee'
                : role === 'admin'
                  ? 'admin'
                  : 'own'
            }
            page={{
              items: [
                {
                  id: 'f0d55fc3-0751-4b79-86c1-5b3e25942392',
                  unit_id: UNIT_ID,
                  unit_number: 'A-101',
                  stage: 'received',
                  received_on: '2026-11-15',
                  version: 1,
                  buyers: [
                    {
                      id: '10d55fc3-0751-4b79-86c1-5b3e25942392',
                      name: 'Synthetic Buyer',
                    },
                  ],
                },
              ],
              total: 1,
              limit: 25,
              offset: 0,
            }}
            workspace={workspace}
            ownershipComparison={
              scenario === 'record_transfer'
                ? {
                    case_id: 'f0d55fc3-0751-4b79-86c1-5b3e25942392',
                    case_version: 5,
                    transfer_record_mode: 'record_only',
                    handover_final_noc_required: true,
                    current_owners: [
                      {
                        membership_id: OWNER_MEMBER_ID,
                        name: 'Synthetic Owner',
                      },
                    ],
                    active_tenants: [
                      {
                        membership_id: TENANT_MEMBER_ID,
                        name: 'Synthetic Tenant',
                      },
                    ],
                    expected_sellers: [
                      {
                        membership_id: OWNER_MEMBER_ID,
                        name: 'Synthetic Owner',
                      },
                    ],
                    expected_buyer: {
                      membership_id: null,
                      name: 'Synthetic Buyer',
                      has_verified_link: false,
                    },
                    seller_access_mismatch: false,
                  }
                : undefined
            }
          />
        ) : (
          <>
            {routeState ? (
              <TenancyRouteState
                kind={routeState}
                returnHref="/fixtures/tenancy"
                referenceId={
                  routeState === 'error' ? 'ERR-F1A2B3C4D5' : undefined
                }
                onRetry={
                  routeState === 'error'
                    ? () => changeScenario('workflow')
                    : undefined
                }
              />
            ) : detail ? (
              <TenancyMoveView
                detail={detail}
                progress={{
                  move_id: detail.move.id,
                  version: detail.move.version,
                  steps: [
                    {
                      key: 'request_recorded',
                      state: 'complete',
                      at: CREATED_AT,
                    },
                    {
                      key: 'owner_consent',
                      state:
                        detail.move.kind === 'move_out'
                          ? 'not_required'
                          : detail.owner_consent_valid
                            ? 'complete'
                            : 'pending',
                      at: detail.owner_consent_valid ? CREATED_AT : null,
                    },
                    {
                      key: 'required_proofs',
                      state:
                        detail.move.kind === 'move_out'
                          ? 'not_required'
                          : 'pending',
                      at: null,
                    },
                    {
                      key: 'verification',
                      state: 'not_required',
                      at: null,
                    },
                    {
                      key: 'admin_scheduled',
                      state:
                        detail.move.status === 'approved' ||
                        detail.move.status === 'completed'
                          ? 'complete'
                          : 'pending',
                      at:
                        detail.move.status === 'approved' ||
                        detail.move.status === 'completed'
                          ? CREATED_AT
                          : null,
                    },
                    {
                      key: 'actual_completion',
                      state:
                        detail.move.status === 'completed'
                          ? 'complete'
                          : 'pending',
                      at: detail.completed_at,
                    },
                    {
                      key: 'core_occupancy',
                      state:
                        detail.move.status === 'completed'
                          ? 'complete'
                          : 'pending',
                      at: detail.completed_at,
                    },
                  ],
                  verification_tracking_enabled: false,
                  verification: {
                    status: null,
                    checked_on: null,
                    reference: null,
                  },
                  agreement: {
                    type: detail.move.kind === 'move_in' ? 'rental' : null,
                    starts_on:
                      detail.move.kind === 'move_in' ? '2026-11-15' : null,
                    expires_on: detail.agreement_expires_on,
                  },
                }}
                workspace={workspace}
                audience={audience === 'guard' ? 'resident' : audience}
                baseHref="/fixtures/tenancy"
                backHref="#schedule"
                actions={actions}
                certificateAction={issueCertificate}
                fileRequest={requestFiles}
                transitionReview={{
                  review_id: null,
                  review_version: 0,
                  can_manage: audience === 'management',
                  party_projection: audience !== 'management',
                  admins:
                    audience === 'management'
                      ? [{ id: ADMIN_MEMBER_ID, name: 'Synthetic Admin' }]
                      : [],
                  unit_id: UNIT_ID,
                  move_id: detail.move.id,
                  case_id: null,
                  kind: detail.move.kind,
                  state: detail.move.status,
                  parties: [
                    {
                      membership_id: TENANT_MEMBER_ID,
                      role: 'tenant',
                      name: 'Synthetic Tenant',
                    },
                  ],
                  checks: [
                    {
                      key: 'actual_completion',
                      state: detail.completed_at ? 'cleared' : 'pending',
                    },
                    { key: 'handover', state: 'not_checked' },
                    { key: 'dues', state: 'not_checked' },
                  ],
                  dues: null,
                  sources: [
                    {
                      key: 'future_invitations',
                      state: 'not_checked',
                      count: 0,
                    },
                    {
                      key: 'parcels',
                      state: 'cleared',
                      count: 0,
                    },
                  ],
                }}
                transitionFollowups={[]}
                renewalOccupancyId={
                  scenario === 'renewal' ? TENANT_MEMBER_ID : undefined
                }
                renewals={
                  scenario === 'renewal'
                    ? [
                        {
                          id: DOCUMENT_ID,
                          unit_id: UNIT_ID,
                          occupancy_id: TENANT_MEMBER_ID,
                          source_move_id: MOVE_ID,
                          tenant_membership_id: TENANT_MEMBER_ID,
                          proposed_starts_on: '2026-12-01',
                          proposed_expires_on: '2027-11-30',
                          agreement_type: 'rental',
                          agreement_path: `${SOCIETY_ID}/renewals/${TENANT_MEMBER_ID}/${DOCUMENT_ID}.pdf`,
                          status: 'pending',
                          reason: null,
                          version: 1,
                          created_at: CREATED_AT,
                          approved_at: null,
                          tenant_confirmed: true,
                          owner_confirmed: true,
                        },
                      ]
                    : []
                }
              />
            ) : (
              <TenancyWorkspaceView
                workspace={workspace}
                page={page}
                status={status}
                audience={audience}
                baseHref="/fixtures/tenancy"
                actions={actions}
                getMoveHref={(id) => `#move-${id}`}
                onCreated={setSelected}
                onStatusChange={(next) => {
                  setStatus(next);
                  setOffset(0);
                }}
                onPageChange={(nextOffset, nextLimit) => {
                  setOffset(nextOffset);
                  setLimit(nextLimit);
                }}
              />
            )}
          </>
        )}
      </main>
    </>
  );
}
