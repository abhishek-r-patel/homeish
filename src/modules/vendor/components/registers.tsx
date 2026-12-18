// Compose the vendor contract, agency-check, work-order and bill registers.
'use client';
import type {
  VendorBills,
  VendorContracts,
  VendorStaffDayChecks,
  VendorAttendanceComparison,
  VendorSummary,
  VendorWorkOrders,
} from '@/modules/vendor/schemas/register-read-models';
import { AgencyChecksView } from './agency-checks-register';
import { BillsView } from './bills-register';
import { ContractsView } from './contracts-register';
import { WorkOrdersView } from './work-orders-register';
import type { RegisterLoad, VendorOption } from './register-shared';
import type { VendorActions } from './shared';

export type VendorRegisterLoads = {
  summary: RegisterLoad<VendorSummary>;
  contracts: RegisterLoad<VendorContracts>;
  checks: RegisterLoad<VendorStaffDayChecks>;
  workOrders: RegisterLoad<VendorWorkOrders>;
  bills: RegisterLoad<VendorBills>;
  attendanceComparisons: RegisterLoad<VendorAttendanceComparison[]>;
};

export function VendorRegisters({
  registers,
  vendors,
  vendorId,
  actions,
}: {
  registers: VendorRegisterLoads;
  vendors?: VendorOption[];
  vendorId?: string;
  actions: VendorActions;
}) {
  const contracts = registers.contracts.ok
    ? registers.contracts.data.contracts
    : [];
  return (
    <>
      <ContractsView
        load={registers.contracts}
        vendors={vendors}
        vendorId={vendorId}
        actions={actions}
      />
      <AgencyChecksView
        load={registers.checks}
        contracts={contracts}
        actions={actions}
        attendanceComparisons={registers.attendanceComparisons}
      />
      <WorkOrdersView
        load={registers.workOrders}
        scoped={Boolean(vendorId)}
        actions={actions}
      />
      <BillsView
        load={registers.bills}
        vendors={vendors}
        vendorId={vendorId}
        actions={actions}
      />
    </>
  );
}
