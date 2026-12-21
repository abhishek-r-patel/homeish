// Edit tenancy proof and conditional-handover settings for authorized admins.
'use client';

import { saveTenancySettingsAction } from '@/app/(resident)/tenancy/actions';
import { CheckboxInput } from '@/components/ui/choice-controls';
import { Banner } from '@/components/ui/feedback';
import type { ModuleFormAction } from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import {
  tenancySettingsInputSchema,
  type TenancyWorkspace,
} from '@/modules/tenancy/schemas/moves/validation';
import { useId, useState } from 'react';
import { z } from 'zod';
import { TenancyConfirmation } from './confirmation-control';
import { useTenancyPresentation } from './presentation';

export function TenancySettingsControl({
  workspace,
  action = saveTenancySettingsAction,
}: {
  workspace: TenancyWorkspace;
  action?: ModuleFormAction;
}) {
  const { t } = useTenancyPresentation();
  const id = useId();
  const [required, setRequired] = useState(
    workspace.police_verification_required,
  );
  const [verificationTracking, setVerificationTracking] = useState(
    workspace.verification_tracking_enabled ?? false,
  );
  const [handoverBasis, setHandoverBasis] = useState(
    workspace.clearance_handover_basis ?? 'bills',
  );
  const [agreementEvidence, setAgreementEvidence] = useState(
    workspace.clearance_agreement_evidence ?? 'admin_note',
  );
  const [transferMode, setTransferMode] = useState(
    workspace.transfer_record_mode ?? 'formal',
  );
  const [finalNocRequired, setFinalNocRequired] = useState(
    workspace.handover_final_noc_required ?? false,
  );
  const changed =
    required !== workspace.police_verification_required ||
    verificationTracking !==
      (workspace.verification_tracking_enabled ?? false) ||
    handoverBasis !== (workspace.clearance_handover_basis ?? 'bills') ||
    agreementEvidence !==
      (workspace.clearance_agreement_evidence ?? 'admin_note') ||
    transferMode !== (workspace.transfer_record_mode ?? 'formal') ||
    finalNocRequired !== (workspace.handover_final_noc_required ?? false);
  return (
    <Card
      title={t('Proof Requirements')}
      description={t(
        'Rental agreements are always required. Police-verification proof is off by default. Never collect Aadhaar or other government ID copies.',
      )}
    >
      <CheckboxInput
        id={id}
        label={t('Require Police-verification Proof')}
        checked={required}
        onChange={(event) => setRequired(event.currentTarget.checked)}
      />
      <CheckboxInput
        id={`${id}-verification`}
        label={t('Track Optional Verification Status')}
        checked={verificationTracking}
        onChange={(event) =>
          setVerificationTracking(event.currentTarget.checked)
        }
        description={t(
          'Stores only pending, verified or rejected, plus a date and reference. It does not establish legal compliance.',
        )}
      />
      <SelectInput
        id={`${id}-basis`}
        label={t('Conditional Handover Basis')}
        value={handoverBasis}
        options={[
          { value: 'bills', label: t('Specific Unpaid Bills (Default)') },
          { value: 'total', label: t('Total Outstanding Unit Balance') },
        ]}
        onChange={(event) =>
          setHandoverBasis(
            z.enum(['bills', 'total']).parse(event.currentTarget.value),
          )
        }
      />
      <SelectInput
        id={`${id}-transfer-mode`}
        label={t('New Ownership Case Process')}
        value={transferMode}
        options={[
          { value: 'formal', label: t('Committee Decision (Default)') },
          { value: 'record_only', label: t('Record Only') },
        ]}
        onChange={(event) =>
          setTransferMode(
            z.enum(['formal', 'record_only']).parse(event.currentTarget.value),
          )
        }
      />
      <CheckboxInput
        id={`${id}-final-noc`}
        label={t('Require a Current Final NOC for the Internal Checklist')}
        checked={finalNocRequired}
        onChange={(event) => setFinalNocRequired(event.currentTarget.checked)}
        description={t(
          'This does not decide or authorise the sale, move or Core ownership change.',
        )}
      />
      <SelectInput
        id={`${id}-evidence`}
        label={t('Handover Agreement Evidence')}
        value={agreementEvidence}
        options={[
          { value: 'admin_note', label: t('Administrator Note (Default)') },
          { value: 'signed_upload', label: t('Uploaded Signed Agreement') },
          {
            value: 'in_app_and_upload',
            label: t('In-app Consent and Upload for Parties Without Accounts'),
          },
        ]}
        onChange={(event) =>
          setAgreementEvidence(
            z
              .enum(['admin_note', 'signed_upload', 'in_app_and_upload'])
              .parse(event.currentTarget.value),
          )
        }
      />
      {changed ? (
        <TenancyConfirmation
          action={action}
          label={t('Save Proof Requirement')}
          description={t(
            required
              ? 'Require police-verification proof before consenting, approving or completing open move-in requests? Existing consent cannot bypass the required proof.'
              : 'Make police-verification proof optional? The rental agreement remains mandatory.',
          )}
          input={() =>
            tenancySettingsInputSchema.parse({
              policeVerificationRequired: required,
              verificationTrackingEnabled: verificationTracking,
              clearanceHandoverBasis: handoverBasis,
              clearanceAgreementEvidence: agreementEvidence,
              transferRecordMode: transferMode,
              handoverFinalNocRequired: finalNocRequired,
            })
          }
        />
      ) : (
        <Banner tone="neutral">
          {t('The current proof requirement is saved.')}
        </Banner>
      )}
    </Card>
  );
}
