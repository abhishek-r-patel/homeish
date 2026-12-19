// Define vendor actions and shared route states for the admin screens.
'use client';
import type { ServerActionResult } from '@/core/actions/server-action';
import { ModuleDisabledPage } from '@/core/modules/module-disabled-page';
import {
  addPurchaseQuoteAction,
  addVendorDocumentAction,
  approvePurchaseRequestAction,
  archiveVendorDocumentAction,
  cancelPurchaseRequestAction,
  cancelVendorBillAction,
  createVendorWorkOrderAction,
  linkVendorBillPaymentAction,
  overrideQuoteRuleAction,
  prepareVendorDocumentUploadAction,
  prepareVendorQuoteUploadAction,
  rejectPurchaseRequestAction,
  removePurchaseQuoteAction,
  renewVendorContractAction,
  retryPurchaseExpenseDraftAction,
  savePurchaseRequestAction,
  saveVendorAction,
  saveVendorBillAction,
  saveVendorContractAction,
  saveVendorRatingAction,
  saveVendorSettingsAction,
  saveVendorStaffDayCheckAction,
  saveVendorAttendanceBasisAction,
  selectPurchaseQuoteAction,
  setVendorActiveAction,
  setVendorBlacklistedAction,
  setVendorWorkOrderStatusAction,
  submitPurchaseRequestAction,
  terminateVendorContractAction,
  unlinkVendorBillPaymentAction,
  updateVendorWorkOrderAction,
  vendorFileLinkAction,
  confirmVendorOrderLinesAction,
  previewVendorInvoiceSplitAction,
  recordVendorReceiptAction,
  resolveVendorInvoiceDifferenceAction,
  reviewVendorServiceReceiptAction,
  saveVendorInvoiceSplitAction,
  saveVendorOrderLinesAction,
  submitVendorServiceReceiptAction,
} from '@/app/(admin)/admin/vendors/actions';
import { ErrorPanel, Skeleton } from '@/components/ui/feedback';
import {
  ModuleActionForm,
  type ModuleFormAction,
} from '@/components/ui/module-action-form';
import { useUiTranslator } from '@/components/ui/language';

export type PrepareUpload = (
  form: FormData,
) => Promise<ServerActionResult<{ path: string; signedUrl: string }>>;
export type FileLink = (form: FormData) => Promise<
  ServerActionResult<{
    signedUrl: string;
    expiresIn: number;
    fileName: string;
  }>
>;

export type VendorActions = {
  prepareDocumentUpload: PrepareUpload;
  prepareQuoteUpload: PrepareUpload;
  fileLink: FileLink;
  saveSettings: ModuleFormAction;
  saveVendor: ModuleFormAction;
  setActive: ModuleFormAction;
  setBlacklisted: ModuleFormAction;
  addDocument: ModuleFormAction;
  archiveDocument: ModuleFormAction;
  saveRating: ModuleFormAction;
  saveRequest: ModuleFormAction;
  addQuote: ModuleFormAction;
  removeQuote: ModuleFormAction;
  selectQuote: ModuleFormAction;
  overrideRule: ModuleFormAction;
  submit: ModuleFormAction;
  approve: ModuleFormAction;
  reject: ModuleFormAction;
  cancel: ModuleFormAction;
  retryExpense: ModuleFormAction;
  saveContract: ModuleFormAction;
  renewContract: ModuleFormAction;
  terminateContract: ModuleFormAction;
  saveStaffDayCheck: ModuleFormAction;
  saveAttendanceBasis: ModuleFormAction;
  createWorkOrder: ModuleFormAction;
  updateWorkOrder: ModuleFormAction;
  setWorkOrderStatus: ModuleFormAction;
  saveBill: ModuleFormAction;
  cancelBill: ModuleFormAction;
  linkBillPayment: ModuleFormAction;
  unlinkBillPayment: ModuleFormAction;
  saveOrderLines: ModuleFormAction;
  confirmOrderLines: ModuleFormAction;
  recordReceipt: ModuleFormAction;
  submitServiceReceipt: ModuleFormAction;
  reviewServiceReceipt: ModuleFormAction;
  previewInvoiceSplit: ModuleFormAction;
  saveInvoiceSplit: ModuleFormAction;
  resolveInvoiceDifference: ModuleFormAction;
  /** Lets fixtures replace the private storage upload request. */
  uploadRequest?: typeof fetch;
};

export const VENDOR_ACTIONS: VendorActions = {
  prepareDocumentUpload: prepareVendorDocumentUploadAction,
  prepareQuoteUpload: prepareVendorQuoteUploadAction,
  fileLink: vendorFileLinkAction,
  saveSettings: saveVendorSettingsAction,
  saveVendor: saveVendorAction,
  setActive: setVendorActiveAction,
  setBlacklisted: setVendorBlacklistedAction,
  addDocument: addVendorDocumentAction,
  archiveDocument: archiveVendorDocumentAction,
  saveRating: saveVendorRatingAction,
  saveRequest: savePurchaseRequestAction,
  addQuote: addPurchaseQuoteAction,
  removeQuote: removePurchaseQuoteAction,
  selectQuote: selectPurchaseQuoteAction,
  overrideRule: overrideQuoteRuleAction,
  submit: submitPurchaseRequestAction,
  approve: approvePurchaseRequestAction,
  reject: rejectPurchaseRequestAction,
  cancel: cancelPurchaseRequestAction,
  retryExpense: retryPurchaseExpenseDraftAction,
  saveContract: saveVendorContractAction,
  renewContract: renewVendorContractAction,
  terminateContract: terminateVendorContractAction,
  saveStaffDayCheck: saveVendorStaffDayCheckAction,
  saveAttendanceBasis: saveVendorAttendanceBasisAction,
  createWorkOrder: createVendorWorkOrderAction,
  updateWorkOrder: updateVendorWorkOrderAction,
  setWorkOrderStatus: setVendorWorkOrderStatusAction,
  saveBill: saveVendorBillAction,
  cancelBill: cancelVendorBillAction,
  linkBillPayment: linkVendorBillPaymentAction,
  unlinkBillPayment: unlinkVendorBillPaymentAction,
  saveOrderLines: saveVendorOrderLinesAction,
  confirmOrderLines: confirmVendorOrderLinesAction,
  recordReceipt: recordVendorReceiptAction,
  submitServiceReceipt: submitVendorServiceReceiptAction,
  reviewServiceReceipt: reviewVendorServiceReceiptAction,
  previewInvoiceSplit: previewVendorInvoiceSplitAction,
  saveInvoiceSplit: saveVendorInvoiceSplitAction,
  resolveInvoiceDifference: resolveVendorInvoiceDifferenceAction,
};

export const VENDOR_BASE_HREF = '/admin/vendors';

export type VendorRouteStateKind =
  'loading' | 'error' | 'disabled' | 'denied' | 'not_found';

export function VendorRouteState({
  kind,
  title = 'Vendors & Purchases',
  returnHref = '/',
  retryHref,
  referenceId,
  message,
}: {
  kind: VendorRouteStateKind;
  title?: string;
  returnHref?: string;
  retryHref?: string;
  referenceId?: string;
  message?: string;
}) {
  const { translate: t, translateFeedback } = useUiTranslator();
  if (kind === 'disabled')
    return (
      <ModuleDisabledPage embedded moduleKey="vendor" returnHref={returnHref} />
    );
  const copy = {
    loading: {
      title: 'Loading vendors and purchases',
      message: 'Loading vendors and purchases.',
    },
    denied: {
      title: 'Vendors & Purchases is for the admin and committee',
      message:
        'You do not have access to this view. Return to your workspace or ask an administrator to review your access.',
    },
    not_found: {
      title: 'Not found',
      message:
        'This vendor or purchase request does not exist in your society.',
    },
    error: {
      title: 'Could not load vendors and purchases',
      message: 'Nothing has changed. Retry in a moment.',
    },
  }[kind];
  return (
    <section className="grid min-w-0 gap-space-4">
      <h1 className="text-title font-semibold">{t(title)}</h1>
      {kind === 'loading' ? (
        <Skeleton label={t(copy.title)} rows={5} />
      ) : (
        <ErrorPanel
          title={t(copy.title)}
          message={message ? translateFeedback(message) : t(copy.message)}
          referenceId={referenceId}
          action={
            <div className="flex flex-wrap gap-space-3">
              {retryHref ? (
                <a
                  href={retryHref}
                  className="inline-flex min-h-12 items-center text-brand underline"
                >
                  {t('Retry')}
                </a>
              ) : null}
              <a
                href={returnHref}
                className="inline-flex min-h-12 items-center text-brand underline"
              >
                {t('Back')}
              </a>
            </div>
          }
        />
      )}
    </section>
  );
}

/** Keep a small one-button action, such as select or approve, consistent everywhere. */
export function VendorQuickAction({
  action,
  input,
  label,
  confirmMessage,
  confirmVariant,
  formId,
  hideSubmitButton,
}: {
  action: ModuleFormAction;
  input: unknown;
  label: string;
  confirmMessage?: string;
  confirmVariant?: 'primary' | 'destructive';
  formId?: string;
  hideSubmitButton?: boolean;
}) {
  return (
    <ModuleActionForm
      action={action}
      input={() => input}
      submitLabel={label}
      confirmMessage={confirmMessage}
      confirmVariant={confirmVariant}
      formId={formId}
      hideSubmitButton={hideSubmitButton}
    >
      {null}
    </ModuleActionForm>
  );
}
