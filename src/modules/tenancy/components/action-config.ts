// Configure injectable tenancy mutations for screens and fixtures.
import {
  attachTenancyProofAction,
  completeTenancyAction,
  consentTenancyAction,
  createTenancyAction,
  decideTenancyAction,
  issueTenancyNocAction,
  saveTenancySettingsAction,
} from '@/app/(resident)/tenancy/actions';
import type { ModuleFormAction } from '@/components/ui/module-action-form';

export type TenancyActions = {
  create: ModuleFormAction;
  attach: ModuleFormAction;
  consent: ModuleFormAction;
  decide: ModuleFormAction;
  complete: ModuleFormAction;
  issue: ModuleFormAction;
  settings: ModuleFormAction;
};

export const DEFAULT_TENANCY_ACTIONS: TenancyActions = {
  create: createTenancyAction,
  attach: attachTenancyProofAction,
  consent: consentTenancyAction,
  decide: decideTenancyAction,
  complete: completeTenancyAction,
  issue: issueTenancyNocAction,
  settings: saveTenancySettingsAction,
};
