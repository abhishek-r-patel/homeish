// Issue and manage work orders created from approved purchase requests.
'use client';
import { StatusChip } from '@/components/ui/data-display';
import { EmptyState } from '@/components/ui/feedback';
import { ModuleActionForm } from '@/components/ui/module-action-form';
import { Card } from '@/components/ui/record-display';
import { SelectInput } from '@/components/ui/select-input';
import { AmountInput, TextAreaInput } from '@/components/ui/specialized-inputs';
import { TextInput } from '@/components/ui/text-input';
import {
  vendorWorkOrderCreateInputSchema,
  vendorWorkOrderStatusInputSchema,
  vendorWorkOrderUpdateInputSchema,
} from '@/modules/vendor/schemas/register-inputs';
import type {
  VendorWorkOrder,
  VendorWorkOrders,
} from '@/modules/vendor/schemas/register-read-models';
import { useId } from 'react';
import { useVendorPresentation } from './presentation';
import {
  MoreForm,
  RegisterError,
  Row,
  Section,
  VENDOR_REGISTER_ANCHORS,
  optionalRupees,
  text,
  type RegisterLoad,
} from './register-shared';
import {
  VENDOR_BASE_HREF,
  VendorQuickAction,
  type VendorActions,
} from './shared';

function WorkOrderCreateForm({
  data,
  actions,
}: {
  data: VendorWorkOrders;
  actions: VendorActions;
}) {
  const { t, money } = useVendorPresentation();
  const id = useId();
  return (
    <ModuleActionForm
      action={actions.createWorkOrder}
      idempotent
      submitLabel={t('Issue work order')}
      input={(form, clientRequestId) =>
        vendorWorkOrderCreateInputSchema.parse({
          purchaseRequestId: text(form, 'purchaseRequestId'),
          description: text(form, 'description'),
          valuePaise: optionalRupees(form, 'value', 'valuePaise'),
          issuedOn: text(form, 'issuedOn'),
          dueOn: text(form, 'dueOn'),
          clientRequestId,
        })
      }
    >
      <SelectInput
        id={`${id}-request`}
        name="purchaseRequestId"
        label={t('Approved purchase request')}
        required
        options={data.approved_requests.map((request) => ({
          value: request.id,
          label: `${request.title} · ${request.vendor_name} · ${money(request.amount_paise)}`,
        }))}
      />
      <TextAreaInput
        id={`${id}-description`}
        name="description"
        label={t('Description (optional)')}
        helpText={t('Leave blank to use the request title.')}
        maxLength={2000}
      />
      <AmountInput
        id={`${id}-value`}
        name="value"
        label={t('Value (optional)')}
        helpText={t('Leave blank to use the selected quote amount.')}
      />
      <TextInput
        id={`${id}-issued`}
        name="issuedOn"
        type="date"
        label={t('Issue date')}
        required
        defaultValue={data.today}
      />
      <TextInput
        id={`${id}-due`}
        name="dueOn"
        type="date"
        label={t('Due date (optional)')}
      />
    </ModuleActionForm>
  );
}

function WorkOrderManage({
  order,
  today,
  actions,
}: {
  order: VendorWorkOrder;
  today: string;
  actions: VendorActions;
}) {
  const { t } = useVendorPresentation();
  const id = useId();
  return (
    <div className="grid gap-space-2">
      {order.status === 'issued' ? (
        <VendorQuickAction
          action={actions.setWorkOrderStatus}
          input={vendorWorkOrderStatusInputSchema.parse({
            workOrderId: order.id,
            status: 'in_progress',
            completedOn: null,
            reason: null,
            expectedVersion: order.version,
          })}
          label={t('Mark in progress')}
        />
      ) : null}
      <MoreForm label={t('Mark completed')}>
        <ModuleActionForm
          action={actions.setWorkOrderStatus}
          submitLabel={t('Mark completed')}
          input={(form) =>
            vendorWorkOrderStatusInputSchema.parse({
              workOrderId: order.id,
              status: 'completed',
              completedOn: text(form, 'completedOn'),
              reason: null,
              expectedVersion: order.version,
            })
          }
        >
          <TextInput
            id={`${id}-completed`}
            name="completedOn"
            type="date"
            label={t('Completion date')}
            min={order.issued_on}
            max={today}
            required
            defaultValue={today}
          />
        </ModuleActionForm>
      </MoreForm>
      <MoreForm label={t('Edit work order')}>
        <ModuleActionForm
          action={actions.updateWorkOrder}
          submitLabel={t('Save work order')}
          input={(form) =>
            vendorWorkOrderUpdateInputSchema.parse({
              workOrderId: order.id,
              description: text(form, 'description'),
              dueOn: text(form, 'dueOn'),
              expectedVersion: order.version,
            })
          }
        >
          <TextAreaInput
            id={`${id}-description`}
            name="description"
            label={t('Description')}
            required
            maxLength={2000}
            defaultValue={order.description}
          />
          <TextInput
            id={`${id}-due`}
            name="dueOn"
            type="date"
            label={t('Due date (optional)')}
            min={order.issued_on}
            defaultValue={order.due_on ?? ''}
          />
        </ModuleActionForm>
      </MoreForm>
      <MoreForm label={t('Cancel work order')}>
        <ModuleActionForm
          action={actions.setWorkOrderStatus}
          submitLabel={t('Cancel work order')}
          confirmMessage={t(
            'Cancel this work order? It stays in the register with the reason.',
          )}
          input={(form) =>
            vendorWorkOrderStatusInputSchema.parse({
              workOrderId: order.id,
              status: 'cancelled',
              completedOn: null,
              reason: text(form, 'reason'),
              expectedVersion: order.version,
            })
          }
        >
          <TextAreaInput
            id={`${id}-reason`}
            name="reason"
            label={t('Reason for cancelling')}
            helpText={t('This reason is recorded in the audit log.')}
            required
            maxLength={500}
          />
        </ModuleActionForm>
      </MoreForm>
    </div>
  );
}

export function WorkOrdersView({
  load,
  scoped = false,
  actions,
}: {
  load: RegisterLoad<VendorWorkOrders>;
  scoped?: boolean;
  actions: VendorActions;
}) {
  const { t, money, date } = useVendorPresentation();
  const title = t('Work orders');
  return (
    <Section id={VENDOR_REGISTER_ANCHORS.workOrders}>
      {!load.ok ? (
        <RegisterError title={title} load={load} />
      ) : (
        <Card
          title={title}
          description={t('Issued from approved purchase requests.')}
        >
          <div className="grid gap-space-4">
            {load.data.work_orders.length === 0 ? (
              <EmptyState
                title={t('No work orders yet')}
                description={t(
                  load.data.can_manage
                    ? 'Issue one below from an approved purchase request.'
                    : 'An admin issues work orders from approved purchase requests.',
                )}
              />
            ) : (
              <ul className="grid gap-space-3">
                {load.data.work_orders.map((order) => (
                  <Row key={order.id}>
                    <div className="flex flex-wrap items-center gap-space-2">
                      <p className="text-body-strong">{order.number}</p>
                      <StatusChip status={`work_order.${order.status}`} />
                    </div>
                    <p className="text-body">{order.description}</p>
                    <p className="text-caption text-ink-muted">
                      <a
                        href={`${VENDOR_BASE_HREF}/requests/${order.purchase_request_id}`}
                        className="text-brand underline"
                      >
                        {order.request_title}
                      </a>
                      {scoped ? '' : ` · ${order.vendor_name}`} ·{' '}
                      {money(order.value_paise)}
                    </p>
                    <p className="text-caption">
                      {t('Issued {date}', { date: date(order.issued_on) })} ·{' '}
                      {order.due_on
                        ? t('Due {date}', { date: date(order.due_on) })
                        : t('No due date')}
                      {order.completed_on
                        ? ` · ${t('Completed {date}', { date: date(order.completed_on) })}`
                        : ''}
                    </p>
                    <p className="text-caption">
                      {order.days_open === null
                        ? null
                        : `${t('{count} days open', { count: order.days_open })} · `}
                      {t('Delay: {delay}', {
                        delay:
                          order.delay_days === null
                            ? '—'
                            : t('{count} days', { count: order.delay_days }),
                      })}
                    </p>
                    {order.cancel_reason ? (
                      <p className="text-caption text-ink-muted">
                        {t('Cancelled: {reason}', {
                          reason: order.cancel_reason,
                        })}
                      </p>
                    ) : null}
                    {load.data.can_manage &&
                    (order.status === 'issued' ||
                      order.status === 'in_progress') ? (
                      <WorkOrderManage
                        order={order}
                        today={load.data.today}
                        actions={actions}
                      />
                    ) : null}
                  </Row>
                ))}
              </ul>
            )}
            {load.data.can_manage ? (
              load.data.approved_requests.length > 0 ? (
                <MoreForm label={t('Issue a work order')}>
                  <WorkOrderCreateForm data={load.data} actions={actions} />
                </MoreForm>
              ) : (
                <p className="text-caption text-ink-muted">
                  {t(
                    'No approved purchase requests are waiting for a work order.',
                  )}
                </p>
              )
            ) : null}
          </div>
        </Card>
      )}
    </Section>
  );
}
