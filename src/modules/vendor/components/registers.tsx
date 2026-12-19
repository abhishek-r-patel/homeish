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
import type { VendorInvoiceReview } from '@/modules/vendor/schemas/invoice-match';
import type { VendorSupplierReview } from '@/modules/vendor/schemas/supplier-review';
import { AgencyChecksView } from './agency-checks-register';
import { BillsView } from './bills-register';
import { ContractsView } from './contracts-register';
import { WorkOrdersView } from './work-orders-register';
import { SupplierReviewView } from './supplier-review';
import {
  RegisterError,
  type RegisterLoad,
  type VendorOption,
} from './register-shared';
import type { VendorActions } from './shared';

export type VendorRegisterLoads = {
  summary: RegisterLoad<VendorSummary>;
  contracts: RegisterLoad<VendorContracts>;
  checks: RegisterLoad<VendorStaffDayChecks>;
  workOrders: RegisterLoad<VendorWorkOrders>;
  bills: RegisterLoad<VendorBills>;
  attendanceComparisons: RegisterLoad<VendorAttendanceComparison[]>;
  invoiceReview: RegisterLoad<VendorInvoiceReview>;
  supplierReview: RegisterLoad<VendorSupplierReview>;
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
        workOrders={registers.workOrders}
        invoiceReview={registers.invoiceReview}
      />
      {registers.supplierReview.ok ? (
        <SupplierReviewView data={registers.supplierReview.data} />
      ) : (
        <RegisterError
          title="Supplier review"
          load={registers.supplierReview}
        />
      )}
    </>
  );
}
