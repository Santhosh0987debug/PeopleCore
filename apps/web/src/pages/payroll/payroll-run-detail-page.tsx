import {
  payrollAdjustmentCreateInputSchema,
  payrollAdjustmentReverseInputSchema,
  payrollPaymentUpdateInputSchema,
  payrollRunCancelInputSchema,
  payrollRunExclusionInputSchema,
  payrollRunRejectInputSchema,
  payrollRunStatusInputSchema,
  toValidationIssues,
  type PayrollAdjustment,
  type PayrollAdjustmentType,
  type PayrollPaymentStatus,
  type PayrollRunDetail,
  type PayrollRunEmployee,
  type PayrollRunExclusion,
} from '@peoplecore/shared';
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { TextField } from '../../components/auth/field';
import { Icon } from '../../components/icons';
import { PayrollActionDialog } from '../../components/payroll/payroll-action-dialog';
import { PayrollCalculationView } from '../../components/payroll/calculation-view';
import { PayrollPageHeader } from '../../components/payroll/payroll-page-header';
import {
  PaymentStatusBadge,
  PayrollRunStatusBadge,
} from '../../components/payroll/payroll-status-badge';
import { Badge } from '../../components/ui/badge';
import { Button, buttonClassName } from '../../components/ui/button';
import { ConfirmDialog } from '../../components/ui/confirm-dialog';
import { EmptyState } from '../../components/ui/empty-state';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { SelectField } from '../../components/ui/select-field';
import { useToast } from '../../components/ui/toast';
import { describeApiError } from '../../lib/api-errors';
import { formatDateTimeInTimeZone, formatIsoDate, todayInTimeZone } from '../../lib/attendance';
import { fieldErrorsFromIssues } from '../../lib/auth-form';
import { formatDays } from '../../lib/leave';
import {
  adjustmentStatusLabel,
  employeeFullName,
  formatMoney,
  formatSignedMoney,
  payBasisLabel,
  paymentStatusLabel,
  payrollFrequencyLabel,
  payrollRunStatusDescription,
  roundingModeLabel,
  PAYSLIP_ADMIN_PERMISSIONS,
} from '../../lib/payroll';
import {
  addPayrollRunExclusion,
  approvePayrollRun,
  cancelPayrollRun,
  createPayrollAdjustment,
  fetchPayrollRun,
  fetchPayrollRunPreview,
  processPayrollRun,
  rejectPayrollRun,
  removePayrollRunExclusion,
  reversePayrollAdjustment,
  reviewPayrollRun,
  updatePayrollRunPayments,
} from '../../lib/payroll-api';
import { useAsyncData } from '../../lib/use-async-data';

type DialogState =
  | { kind: 'process'; recalculate: boolean }
  | { kind: 'review' }
  | { kind: 'approve' }
  | { kind: 'reject' }
  | { kind: 'cancel' }
  | { kind: 'exclusion' }
  | { kind: 'payment'; employee: PayrollRunEmployee }
  | { kind: 'bulk-payment' }
  | { kind: 'adjustment'; employee: PayrollRunEmployee }
  | { kind: 'reverse'; employee: PayrollRunEmployee; adjustment: PayrollAdjustment };

const paymentStatusValues: PayrollPaymentStatus[] = ['PENDING', 'PAID', 'FAILED'];
const adjustmentTypeValues: PayrollAdjustmentType[] = ['EARNING', 'DEDUCTION'];

const textareaClass =
  'mt-2 min-h-[84px] w-full border border-ink-900/20 bg-bone-50 px-3 py-2.5 text-[11px] leading-5 text-ink-900 transition-colors focus:border-ink-900';

export function PayrollRunDetailPage() {
  const { runId } = useParams<{ runId: string }>();

  if (!runId) {
    return (
      <ErrorPanel
        title="Payroll run not found"
        message="The payroll run address is missing an identifier."
      />
    );
  }

  return <PayrollRunDetailView key={runId} runId={runId} />;
}

function PayrollRunDetailView({ runId }: { runId: string }) {
  const { activeMembership, hasPermission } = useAuth();
  const { notify } = useToast();
  const organizationId = activeMembership?.organization.id ?? 'none';
  const timezone = activeMembership?.organization.timezone ?? 'UTC';

  const canManage = hasPermission('payroll.manage');
  const canProcess = hasPermission('payroll.process');
  const canReview = hasPermission('payroll.review');
  const canApprove = hasPermission('payroll.approve');
  const canPay = hasPermission('payroll.pay');
  const canAdjust = hasPermission('payroll.manage');
  const canExclude = canManage || canProcess;
  const canPreview = canManage || canProcess || canReview;
  const canViewPayslips = PAYSLIP_ADMIN_PERMISSIONS.some((permission) => hasPermission(permission));

  const [liveRun, setLiveRun] = useState<PayrollRunDetail | null>(null);
  const [previewVersion, setPreviewVersion] = useState(0);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const [paymentStatus, setPaymentStatus] = useState<PayrollPaymentStatus>('PAID');
  const [paymentDate, setPaymentDate] = useState('');
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [adjustmentType, setAdjustmentType] = useState<PayrollAdjustmentType>('EARNING');
  const [adjustmentAmount, setAdjustmentAmount] = useState('');
  const [exclusionEmployeeId, setExclusionEmployeeId] = useState('');
  const [selectedPaymentIds, setSelectedPaymentIds] = useState<string[]>([]);
  const [expandedEmployeeIds, setExpandedEmployeeIds] = useState<string[]>([]);
  const [pendingRemoveExclusion, setPendingRemoveExclusion] = useState<PayrollRunExclusion | null>(
    null,
  );
  const [removeBusy, setRemoveBusy] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const resource = useAsyncData(`payroll-run:${organizationId}:${runId}`, (signal) =>
    fetchPayrollRun(runId, signal),
  );

  const run = useMemo(() => {
    if (liveRun && liveRun.id === runId && liveRun.organizationId === organizationId) {
      return liveRun;
    }
    return resource.status === 'ready' ? resource.data.run : null;
  }, [liveRun, organizationId, resource.data, resource.status, runId]);

  const previewable =
    run !== null && canPreview && (run.status === 'DRAFT' || run.status === 'PROCESSING');

  const previewResource = useAsyncData(
    `payroll-preview:${organizationId}:${runId}:${previewable ? 'yes' : 'no'}:${previewVersion}`,
    (signal) => (previewable ? fetchPayrollRunPreview(runId, signal) : Promise.resolve(null)),
  );
  const preview = previewResource.status === 'ready' ? previewResource.data : null;

  const applyRun = (next: PayrollRunDetail) => {
    setLiveRun(next);
  };

  const refreshAll = () => {
    setLiveRun(null);
    resource.reload();
    setPreviewVersion((current) => current + 1);
  };

  const bumpPreview = () => {
    setPreviewVersion((current) => current + 1);
  };

  const openDialog = (next: DialogState) => {
    setDialog(next);
    setActionError(null);
    setNote('');
    setReason('');
    const today = todayInTimeZone(timezone);
    if (next.kind === 'payment' || next.kind === 'bulk-payment') {
      setPaymentStatus('PAID');
      setPaymentDate(next.kind === 'payment' ? (next.employee.paymentDate ?? today) : today);
      setPaymentReference(next.kind === 'payment' ? (next.employee.paymentReference ?? '') : '');
      setPaymentNotes(next.kind === 'payment' ? (next.employee.paymentNotes ?? '') : '');
    }
    if (next.kind === 'adjustment') {
      setAdjustmentType('EARNING');
      setAdjustmentAmount('');
    }
    if (next.kind === 'exclusion') {
      setExclusionEmployeeId('');
    }
  };

  const closeDialog = () => {
    if (!actionBusy) {
      setDialog(null);
      setActionError(null);
    }
  };

  const confirmDialog = async () => {
    if (!dialog || actionBusy) {
      return;
    }
    setActionError(null);

    const fail = (message: string) => {
      setActionError(message);
    };

    setActionBusy(true);
    try {
      if (dialog.kind === 'process') {
        const result = await processPayrollRun(runId);
        applyRun(result.run);
        bumpPreview();
        notify({
          tone: 'success',
          title: dialog.recalculate ? 'Payroll recalculated' : 'Payroll calculated',
          description: `${result.run.employeeCount} employees stored as calculation v${result.run.calculationVersion}. Review the breakdown before approval.`,
        });
      } else if (dialog.kind === 'review') {
        const parsed = payrollRunStatusInputSchema.safeParse({
          note: note.trim() === '' ? null : note.trim(),
        });
        if (!parsed.success) {
          fail(parsed.error.issues[0]?.message ?? 'Review note is invalid.');
          return;
        }
        const result = await reviewPayrollRun(runId, parsed.data);
        applyRun(result.run);
        bumpPreview();
        notify({
          tone: 'success',
          title: 'Payroll marked reviewed',
          description: 'An authorized approver can now finalize and issue payslips.',
        });
      } else if (dialog.kind === 'approve') {
        const parsed = payrollRunStatusInputSchema.safeParse({
          note: note.trim() === '' ? null : note.trim(),
        });
        if (!parsed.success) {
          fail(parsed.error.issues[0]?.message ?? 'Approval note is invalid.');
          return;
        }
        const result = await approvePayrollRun(runId, parsed.data);
        applyRun(result.run);
        notify({
          tone: 'success',
          title: 'Payroll approved & finalized',
          description: `${result.run.payslipCount} immutable payslips issued. Record payments to mark the run paid.`,
        });
      } else if (dialog.kind === 'reject') {
        const parsed = payrollRunRejectInputSchema.safeParse({ reason: reason.trim() });
        if (!parsed.success) {
          fail(parsed.error.issues[0]?.message ?? 'Provide a rejection reason.');
          return;
        }
        const result = await rejectPayrollRun(runId, parsed.data);
        applyRun(result.run);
        bumpPreview();
        notify({
          tone: 'success',
          title: 'Payroll run returned to draft',
          description: 'The rejection reason was recorded. Stored calculations were cleared.',
        });
      } else if (dialog.kind === 'cancel') {
        const parsed = payrollRunCancelInputSchema.safeParse({ reason: reason.trim() });
        if (!parsed.success) {
          fail(parsed.error.issues[0]?.message ?? 'Provide a cancellation reason.');
          return;
        }
        const result = await cancelPayrollRun(runId, parsed.data);
        applyRun(result.run);
        notify({
          tone: 'success',
          title: 'Payroll run cancelled',
          description: 'The period is free for a new run; the cancelled run stays in history.',
        });
      } else if (dialog.kind === 'exclusion') {
        const parsed = payrollRunExclusionInputSchema.safeParse({
          employeeId: exclusionEmployeeId,
          reason: reason.trim(),
        });
        if (!parsed.success) {
          const fields = fieldErrorsFromIssues(toValidationIssues(parsed.error));
          fail(
            fields.employeeId ??
              fields.reason ??
              parsed.error.issues[0]?.message ??
              'Choose an employee and reason.',
          );
          return;
        }
        const result = await addPayrollRunExclusion(runId, parsed.data);
        applyRun(result.run);
        bumpPreview();
        notify({
          tone: 'success',
          title: 'Employee excluded from draft run',
          description:
            'They will be skipped when the run is processed until the exclusion is removed.',
        });
      } else if (dialog.kind === 'payment') {
        const parsed = payrollPaymentUpdateInputSchema.safeParse({
          payments: [
            {
              employeeId: dialog.employee.employee.id,
              paymentStatus,
              paymentDate: paymentDate || null,
              paymentReference: paymentReference.trim() === '' ? null : paymentReference.trim(),
              paymentNotes: paymentNotes.trim() === '' ? null : paymentNotes.trim(),
            },
          ],
        });
        if (!parsed.success) {
          fail(
            parsed.error.issues[0]?.message ??
              'Check the payment status, date, reference, and notes.',
          );
          return;
        }
        const result = await updatePayrollRunPayments(runId, parsed.data);
        applyRun(result.run);
        notify({
          tone: 'success',
          title: 'Payment details updated',
          description: `${employeeFullName(dialog.employee.employee)} marked ${paymentStatusLabel(paymentStatus).toLowerCase()}.`,
        });
      } else if (dialog.kind === 'bulk-payment') {
        if (!run) {
          fail('The payroll run is unavailable.');
          return;
        }
        const targets = run.employees.filter(
          (entry) =>
            selectedPaymentIds.includes(entry.employee.id) && entry.paymentStatus !== 'PAID',
        );
        if (targets.length === 0) {
          fail('Select at least one unpaid employee.');
          return;
        }
        const parsed = payrollPaymentUpdateInputSchema.safeParse({
          payments: targets.map((entry) => ({
            employeeId: entry.employee.id,
            paymentStatus,
            paymentDate: paymentDate || null,
            paymentReference: paymentReference.trim() === '' ? null : paymentReference.trim(),
            paymentNotes: paymentNotes.trim() === '' ? null : paymentNotes.trim(),
          })),
        });
        if (!parsed.success) {
          fail(
            parsed.error.issues[0]?.message ??
              'Provide the required payment date, reference, and notes for bulk status.',
          );
          return;
        }
        const result = await updatePayrollRunPayments(runId, parsed.data);
        applyRun(result.run);
        setSelectedPaymentIds([]);
        notify({
          tone: 'success',
          title: `Payments updated for ${targets.length} employees`,
          description:
            result.run.status === 'PAID'
              ? 'Every employee is paid; the run is now marked paid.'
              : 'Remaining employees still have pending payments.',
        });
      } else if (dialog.kind === 'adjustment') {
        const parsed = payrollAdjustmentCreateInputSchema.safeParse({
          type: adjustmentType,
          amount: adjustmentAmount.trim() === '' ? Number.NaN : Number(adjustmentAmount),
          reason: reason.trim(),
        });
        if (!parsed.success) {
          fail(
            parsed.error.issues[0]?.message ??
              'Provide a valid adjustment type, amount, and reason.',
          );
          return;
        }
        const result = await createPayrollAdjustment(
          runId,
          dialog.employee.employee.id,
          parsed.data,
        );
        applyRun(result.run);
        notify({
          tone: 'success',
          title: 'Adjustment recorded',
          description: `${adjustmentType === 'EARNING' ? 'Earning' : 'Deduction'} adjustment of ${formatMoney(
            parsed.data.amount,
            result.run.currency,
            result.run.currencyPrecision,
          )} added with an audit trail.`,
        });
      } else if (dialog.kind === 'reverse') {
        const parsed = payrollAdjustmentReverseInputSchema.safeParse({
          reason: reason.trim(),
        });
        if (!parsed.success) {
          fail(parsed.error.issues[0]?.message ?? 'Provide a reversal reason.');
          return;
        }
        const result = await reversePayrollAdjustment(runId, dialog.adjustment.id, parsed.data);
        applyRun(result.run);
        notify({
          tone: 'success',
          title: 'Adjustment reversed',
          description:
            'An offsetting reversal entry was recorded; the original adjustment is marked reversed.',
        });
      }
      setDialog(null);
    } catch (error) {
      setActionError(describeApiError(error, 'The payroll action could not be completed.'));
    } finally {
      setActionBusy(false);
    }
  };

  const confirmRemoveExclusion = async () => {
    if (!pendingRemoveExclusion || removeBusy) {
      return;
    }
    setRemoveBusy(true);
    setRemoveError(null);
    try {
      const result = await removePayrollRunExclusion(runId, pendingRemoveExclusion.employee.id);
      applyRun(result.run);
      bumpPreview();
      notify({
        tone: 'success',
        title: 'Exclusion removed',
        description: `${employeeFullName(pendingRemoveExclusion.employee)} is included again for processing.`,
      });
      setPendingRemoveExclusion(null);
    } catch (error) {
      setRemoveError(describeApiError(error, 'The exclusion could not be removed.'));
    } finally {
      setRemoveBusy(false);
    }
  };

  if (resource.status === 'loading' && !run) {
    return <LoadingPanel label="Loading payroll run" />;
  }

  if (resource.status === 'error' && !run) {
    return (
      <ErrorPanel
        title="Payroll run could not be loaded"
        message={describeApiError(
          resource.error,
          'The payroll run is unavailable for your role or organization.',
        )}
        onRetry={resource.reload}
      />
    );
  }

  if (!run) {
    return <LoadingPanel label="Loading payroll run" />;
  }

  const currencyPrecision = run.currencyPrecision;
  const employees = run.employees;
  const storedHasPaymentStatus = employees.length > 0;
  const unpaidEmployees = employees.filter((entry) => entry.paymentStatus !== 'PAID');
  const selectedUnpaidIds = selectedPaymentIds.filter((id) =>
    unpaidEmployees.some((entry) => entry.employee.id === id),
  );
  const excludedEmployeeIds = new Set(run.exclusions.map((entry) => entry.employee.id));
  const exclusionCandidates =
    preview?.employees.filter(
      (entry) => entry.included && !excludedEmployeeIds.has(entry.employee.id),
    ) ?? [];
  const canBulkPay = canPay && run.status === 'APPROVED' && unpaidEmployees.length > 0;
  const isLocked = run.status === 'APPROVED' || run.status === 'PAID';

  const toggleEmployeeExpanded = (employeeId: string) => {
    setExpandedEmployeeIds((current) =>
      current.includes(employeeId)
        ? current.filter((value) => value !== employeeId)
        : [...current, employeeId],
    );
  };

  const togglePaymentSelection = (employeeId: string) => {
    setSelectedPaymentIds((current) =>
      current.includes(employeeId)
        ? current.filter((value) => value !== employeeId)
        : [...current, employeeId],
    );
  };

  const dialogTitle = (() => {
    if (!dialog) {
      return '';
    }
    switch (dialog.kind) {
      case 'process':
        return dialog.recalculate ? 'Recalculate payroll?' : 'Process payroll?';
      case 'review':
        return 'Mark payroll as reviewed?';
      case 'approve':
        return 'Approve and finalize payroll?';
      case 'reject':
        return 'Reject run back to draft?';
      case 'cancel':
        return 'Cancel payroll run?';
      case 'exclusion':
        return 'Exclude an employee from this draft run?';
      case 'payment':
        return `Record payment for ${employeeFullName(dialog.employee.employee)}`;
      case 'bulk-payment':
        return `Update ${selectedUnpaidIds.length} selected payment${
          selectedUnpaidIds.length === 1 ? '' : 's'
        }`;
      case 'adjustment':
        return `Add adjustment for ${employeeFullName(dialog.employee.employee)}`;
      case 'reverse':
        return 'Reverse this adjustment?';
    }
    return '';
  })();

  const dialogTone: 'primary' | 'danger' = (() => {
    if (!dialog) {
      return 'primary';
    }
    if (
      dialog.kind === 'reject' ||
      dialog.kind === 'cancel' ||
      dialog.kind === 'reverse' ||
      dialog.kind === 'exclusion'
    ) {
      return 'danger';
    }
    return 'primary';
  })();

  const dialogConfirmLabel = (() => {
    if (!dialog) {
      return 'Confirm';
    }
    switch (dialog.kind) {
      case 'process':
        return dialog.recalculate ? 'Recalculate payroll' : 'Process payroll';
      case 'review':
        return 'Mark reviewed';
      case 'approve':
        return 'Approve & issue payslips';
      case 'reject':
        return 'Reject to draft';
      case 'cancel':
        return 'Cancel run';
      case 'exclusion':
        return 'Exclude employee';
      case 'payment':
        return 'Save payment';
      case 'bulk-payment':
        return `Save ${selectedUnpaidIds.length} payment${selectedUnpaidIds.length === 1 ? '' : 's'}`;
      case 'adjustment':
        return 'Record adjustment';
      case 'reverse':
        return 'Reverse adjustment';
    }
    return 'Confirm';
  })();

  return (
    <div className="space-y-6">
      <PayrollPageHeader
        eyebrow={`Payroll run #${run.runNumber}`}
        title={run.period.name}
        description={`Period ${formatIsoDate(run.period.startDate)} → ${formatIsoDate(run.period.endDate)} · pay date ${formatIsoDate(run.period.payDate)} · ${payrollFrequencyLabel(run.period.frequency)}. ${payrollRunStatusDescription(run.status)}`}
        backTo="/payroll/runs"
        backLabel="Periods & runs"
        meta={
          <>
            <PayrollRunStatusBadge status={run.status} />
            <Badge tone="outline">
              {run.currency} · {currencyPrecision} dp
            </Badge>
            {run.calculationVersion > 0 ? (
              <Badge tone="brass">calc v{run.calculationVersion}</Badge>
            ) : (
              <Badge tone="neutral">Not calculated</Badge>
            )}
          </>
        }
        actions={
          <Button size="sm" variant="secondary" onClick={refreshAll}>
            <Icon name="refresh" className="h-3.5 w-3.5" />
            Refresh
          </Button>
        }
      />

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="border border-ink-900/15 bg-bone-50/70 px-4 py-4">
          <p className="font-mono text-[7px] uppercase tracking-[0.14em] text-ink-400">
            Employees calculated
          </p>
          <p className="mt-2 font-mono text-[18px] font-semibold text-ink-950">
            {run.employeeCount}
          </p>
          <p className="mt-1 text-[9px] leading-4 text-ink-500">
            {run.exclusions.length} excluded · {run.payslipCount} payslips issued
          </p>
        </div>
        <div className="border border-ink-900/15 bg-bone-50/70 px-4 py-4">
          <p className="font-mono text-[7px] uppercase tracking-[0.14em] text-ink-400">
            Total gross earnings
          </p>
          <p className="mt-2 font-mono text-[18px] font-semibold text-ink-950">
            {formatMoney(run.totalGross, run.currency, currencyPrecision)}
          </p>
          <p className="mt-1 text-[9px] leading-4 text-ink-500">Sum of calculated earnings lines</p>
        </div>
        <div className="border border-ink-900/15 bg-bone-50/70 px-4 py-4">
          <p className="font-mono text-[7px] uppercase tracking-[0.14em] text-ink-400">
            Total deductions
          </p>
          <p className="mt-2 font-mono text-[18px] font-semibold text-ink-950">
            {formatMoney(run.totalDeductions, run.currency, currencyPrecision)}
          </p>
          <p className="mt-1 text-[9px] leading-4 text-ink-500">Configured deductions only</p>
        </div>
        <div className="border border-ink-900/15 bg-bone-50/70 px-4 py-4">
          <p className="font-mono text-[7px] uppercase tracking-[0.14em] text-ink-400">
            Total calculated net
          </p>
          <p className="mt-2 font-mono text-[18px] font-semibold text-ink-950">
            {formatMoney(run.totalNet, run.currency, currencyPrecision)}
          </p>
          <p className="mt-1 text-[9px] leading-4 text-ink-500">
            Excludes post-approval adjustments
          </p>
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(300px,0.6fr)]">
        <div className="space-y-5">
          <section className="border border-ink-900/15 bg-bone-50/70 p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
                  Workflow
                </p>
                <h3 className="mt-1.5 font-display text-[25px] leading-tight tracking-[-0.02em] text-ink-950">
                  {run.status === 'DRAFT'
                    ? 'Draft run'
                    : run.status === 'PROCESSING'
                      ? 'Calculated · awaiting review'
                      : run.status === 'REVIEWED'
                        ? 'Reviewed · awaiting approval'
                        : run.status === 'APPROVED'
                          ? 'Approved & finalized'
                          : run.status === 'PAID'
                            ? 'Paid'
                            : 'Cancelled'}
                </h3>
                <p className="mt-1.5 max-w-2xl text-[10px] leading-5 text-ink-600">
                  {payrollRunStatusDescription(run.status)}
                  {run.status === 'DRAFT'
                    ? ' Preview validates compensation, attendance, and approved leave before storing any calculations.'
                    : null}
                  {run.status === 'PROCESSING'
                    ? ' Recalculation replaces the stored calculation snapshot and resets review.'
                    : null}
                  {run.status === 'REVIEWED'
                    ? ' Approval creates immutable employee snapshots and issues payslips.'
                    : null}
                  {run.status === 'APPROVED'
                    ? ' Calculations are frozen. Record payment status or post audited adjustments.'
                    : null}
                  {run.status === 'CANCELLED'
                    ? ' Cancelled runs cannot be modified or reopened; start a new run for the period instead.'
                    : null}
                </p>
              </div>
              <PayrollRunStatusBadge status={run.status} />
            </div>

            <div className="mt-4 flex flex-wrap gap-2 border-t border-ink-900/10 pt-4">
              {(run.status === 'DRAFT' || run.status === 'PROCESSING') && canProcess ? (
                <Button
                  size="sm"
                  onClick={() =>
                    openDialog({
                      kind: 'process',
                      recalculate: run.status === 'PROCESSING',
                    })
                  }
                >
                  {run.status === 'PROCESSING' ? 'Recalculate payroll' : 'Process payroll'}
                </Button>
              ) : null}
              {run.status === 'PROCESSING' && canReview ? (
                <Button size="sm" onClick={() => openDialog({ kind: 'review' })}>
                  Mark reviewed
                </Button>
              ) : null}
              {run.status === 'REVIEWED' && canApprove ? (
                <Button size="sm" onClick={() => openDialog({ kind: 'approve' })}>
                  Approve &amp; finalize
                </Button>
              ) : null}
              {(run.status === 'PROCESSING' || run.status === 'REVIEWED') && canReview ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => openDialog({ kind: 'reject' })}
                >
                  Reject to draft
                </Button>
              ) : null}
              {run.status !== 'APPROVED' &&
              run.status !== 'PAID' &&
              run.status !== 'CANCELLED' &&
              (canManage || canProcess) ? (
                <Button
                  size="sm"
                  variant="secondary"
                  className="border-clay-500/40 text-clay-700 hover:border-clay-600"
                  onClick={() => openDialog({ kind: 'cancel' })}
                >
                  Cancel run
                </Button>
              ) : null}
              {run.status === 'APPROVED' && canPay ? (
                <p className="inline-flex items-center gap-2 border border-brass-500/35 bg-brass-400/[0.07] px-3 py-2 text-[10px] leading-5 text-ink-700">
                  Record employee payments in the calculated employee list below. The run becomes
                  paid when every employee is marked paid.
                </p>
              ) : null}
              {run.status === 'APPROVED' && !canPay ? (
                <p className="text-[10px] leading-5 text-ink-500">
                  Recording payments requires{' '}
                  <span className="font-mono text-[9px]">payroll.pay</span>. Approved calculations
                  remain viewable.
                </p>
              ) : null}
              {run.status === 'PAID' && canPay ? (
                <p className="text-[10px] leading-5 text-ink-500">
                  All employees are paid. Payment entries cannot be reverted; corrections require
                  adjustments.
                </p>
              ) : null}
              {isLocked && canAdjust ? (
                <p className="text-[10px] leading-5 text-ink-500">
                  Post-approval corrections use the adjustment and reversal controls on each
                  employee below.
                </p>
              ) : null}
              {run.status === 'REVIEWED' && !canApprove ? (
                <p className="text-[10px] leading-5 text-ink-500">
                  Approval requires <span className="font-mono text-[9px]">payroll.approve</span>. A
                  reviewer cannot approve the same run, and non-owner approvers cannot approve a run
                  containing their own linked employee record.
                </p>
              ) : null}
            </div>
          </section>

          <section className="border border-ink-900/15 bg-bone-50/70 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
                  Inclusions &amp; exclusions
                </p>
                <h3 className="mt-1.5 font-display text-[24px] leading-tight tracking-[-0.02em] text-ink-950">
                  Employees included in this run
                </h3>
                <p className="mt-1.5 max-w-2xl text-[10px] leading-5 text-ink-500">
                  Eligible employees are those employed during the period. Exclusions can only be
                  edited while the run is draft; excluded employees are skipped during processing
                  and their reasons remain on the run.
                </p>
              </div>
              {run.status === 'DRAFT' && canExclude ? (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!preview || exclusionCandidates.length === 0}
                  onClick={() => openDialog({ kind: 'exclusion' })}
                >
                  <Icon name="plus" className="h-3.5 w-3.5" />
                  Add exclusion
                </Button>
              ) : null}
            </div>

            {run.status === 'DRAFT' && canExclude && !preview ? (
              <p className="mt-3 text-[9px] leading-4 text-ink-500">
                Exclusions use the preview employee list. Wait for the preview to load, or resolve
                preview errors, before excluding an employee.
              </p>
            ) : null}

            {run.exclusions.length === 0 ? (
              <p className="mt-4 border border-ink-900/12 bg-bone-200/30 px-4 py-4 text-[10px] leading-5 text-ink-600">
                No employees are excluded. All eligible employees with valid compensation will be
                calculated.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-ink-900/10 border border-ink-900/12 bg-bone-50">
                {run.exclusions.map((exclusion) => (
                  <li
                    key={exclusion.id}
                    className="flex flex-wrap items-start justify-between gap-3 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-ink-900">
                        {employeeFullName(exclusion.employee)}{' '}
                        <span className="font-mono text-[8px] font-normal text-ink-400">
                          {exclusion.employee.employeeNumber} · {exclusion.employee.department.name}
                        </span>
                      </p>
                      <p className="mt-1 text-[10px] leading-5 text-ink-600">{exclusion.reason}</p>
                      <p className="mt-1 font-mono text-[8px] uppercase tracking-[0.06em] text-ink-400">
                        {exclusion.createdBy
                          ? `${exclusion.createdBy.firstName} ${exclusion.createdBy.lastName} · `
                          : ''}
                        {formatDateTimeInTimeZone(exclusion.createdAt, timezone)}
                      </p>
                    </div>
                    {run.status === 'DRAFT' && canExclude ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setPendingRemoveExclusion(exclusion);
                          setRemoveError(null);
                        }}
                      >
                        Remove exclusion
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {canPreview && (run.status === 'DRAFT' || run.status === 'PROCESSING') ? (
            <section className="border border-ink-900/15 bg-bone-50/70 p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
                    Calculation preview
                  </p>
                  <h3 className="mt-1.5 font-display text-[24px] leading-tight tracking-[-0.02em] text-ink-950">
                    Live preview from current records
                  </h3>
                  <p className="mt-1.5 max-w-2xl text-[10px] leading-5 text-ink-500">
                    Preview re-reads effective compensation revisions, salary structures,
                    attendance, approved leave, and the current payroll policy. It does not store
                    anything until you process the run.
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={bumpPreview}
                  disabled={previewResource.status === 'loading'}
                >
                  <Icon name="refresh" className="h-3.5 w-3.5" />
                  Refresh preview
                </Button>
              </div>

              {previewResource.status === 'loading' ? (
                <div className="mt-4">
                  <LoadingPanel label="Calculating payroll preview" />
                </div>
              ) : null}

              {previewResource.status === 'error' ? (
                <div className="mt-4">
                  <ErrorPanel
                    title="Payroll preview could not be calculated"
                    message={describeApiError(
                      previewResource.error,
                      'Preview is unavailable for your role or the run state.',
                    )}
                    onRetry={bumpPreview}
                  />
                </div>
              ) : null}

              {preview ? (
                <div className="mt-5 space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    <div className="border border-ink-900/12 bg-bone-200/30 px-3.5 py-3">
                      <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
                        Included employees
                      </p>
                      <p className="mt-1.5 font-mono text-[12px] font-semibold text-ink-950">
                        {preview.totals.employeeCount}
                      </p>
                    </div>
                    <div className="border border-ink-900/12 bg-bone-200/30 px-3.5 py-3">
                      <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
                        Preview gross
                      </p>
                      <p className="mt-1.5 font-mono text-[12px] font-semibold text-ink-950">
                        {formatMoney(
                          preview.totals.grossEarnings,
                          preview.policy.currency,
                          preview.policy.currencyPrecision,
                        )}
                      </p>
                    </div>
                    <div className="border border-ink-900/12 bg-bone-200/30 px-3.5 py-3">
                      <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
                        Preview deductions
                      </p>
                      <p className="mt-1.5 font-mono text-[12px] font-semibold text-ink-950">
                        {formatMoney(
                          preview.totals.totalDeductions,
                          preview.policy.currency,
                          preview.policy.currencyPrecision,
                        )}
                      </p>
                    </div>
                    <div className="border border-ink-900/12 bg-bone-200/30 px-3.5 py-3">
                      <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
                        Preview net pay
                      </p>
                      <p className="mt-1.5 font-mono text-[12px] font-semibold text-ink-950">
                        {formatMoney(
                          preview.totals.netPay,
                          preview.policy.currency,
                          preview.policy.currencyPrecision,
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {preview.canProcess ? (
                      <Badge tone="sage">Ready to process</Badge>
                    ) : (
                      <Badge tone="danger">Blocked by validation errors</Badge>
                    )}
                    <span className="text-[9px] text-ink-500">
                      Policy: {preview.policy.currency} · {preview.policy.currencyPrecision} dp ·{' '}
                      {roundingModeLabel(preview.policy.roundingMode)} ·{' '}
                      {payBasisLabel(preview.policy.payBasis)}
                      {preview.policy.payBasis === 'FIXED_30_DAYS'
                        ? ` (${preview.policy.fixedMonthDays} days)`
                        : ''}
                    </span>
                  </div>

                  {preview.errors.length > 0 ? (
                    <div className="border border-danger-500/30 bg-danger-500/[0.05] px-4 py-3">
                      <p className="font-mono text-[8px] uppercase tracking-[0.14em] text-danger-600">
                        Blocking validation errors
                      </p>
                      <ul className="mt-2 space-y-1.5">
                        {preview.errors.map((issue, index) => (
                          <li
                            key={`${issue.code}:${issue.employeeId ?? 'run'}:${index}`}
                            className="text-[10px] leading-5 text-ink-700"
                          >
                            {issue.employeeName ? (
                              <span className="font-semibold text-ink-900">
                                {issue.employeeName}:{' '}
                              </span>
                            ) : null}
                            {issue.message}{' '}
                            <span className="font-mono text-[8px] text-ink-400">{issue.code}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {preview.warnings.length > 0 ? (
                    <div className="border border-brass-500/35 bg-brass-400/[0.07] px-4 py-3">
                      <p className="font-mono text-[8px] uppercase tracking-[0.14em] text-brass-600">
                        Warnings · {preview.warnings.length}
                      </p>
                      <ul className="mt-2 space-y-1.5">
                        {preview.warnings.map((issue, index) => (
                          <li
                            key={`${issue.code}:${issue.employeeId ?? 'run'}:${index}`}
                            className="text-[10px] leading-5 text-ink-700"
                          >
                            {issue.employeeName ? (
                              <span className="font-semibold text-ink-900">
                                {issue.employeeName}:{' '}
                              </span>
                            ) : null}
                            {issue.message}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  <div className="space-y-2">
                    <p className="font-mono text-[8px] uppercase tracking-[0.14em] text-ink-500">
                      Employee breakdown · {preview.employees.length}
                    </p>
                    {preview.employees.length === 0 ? (
                      <p className="border border-ink-900/12 bg-bone-200/30 px-4 py-4 text-[10px] text-ink-600">
                        No employees are eligible for this period.
                      </p>
                    ) : (
                      <ul className="space-y-2">
                        {preview.employees.map((entry) => {
                          const calculation = entry.calculation;
                          const fullName = employeeFullName(entry.employee);
                          if (!entry.included) {
                            return (
                              <li
                                key={entry.employee.id}
                                className="flex flex-wrap items-center justify-between gap-2 border border-ink-900/12 bg-bone-200/30 px-4 py-3"
                              >
                                <div>
                                  <p className="text-[10px] font-semibold text-ink-800">
                                    {fullName}{' '}
                                    <span className="font-mono text-[8px] font-normal text-ink-400">
                                      {entry.employee.employeeNumber} ·{' '}
                                      {entry.employee.department.name}
                                    </span>
                                  </p>
                                  <p className="mt-0.5 text-[9px] leading-4 text-ink-500">
                                    Excluded: {entry.exclusionReason ?? 'No reason recorded'}
                                  </p>
                                </div>
                                <Badge tone="neutral">Excluded</Badge>
                              </li>
                            );
                          }
                          if (entry.error || !calculation) {
                            return (
                              <li
                                key={entry.employee.id}
                                className="border border-danger-500/30 bg-danger-500/[0.04] px-4 py-3"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-[10px] font-semibold text-ink-900">
                                    {fullName}{' '}
                                    <span className="font-mono text-[8px] font-normal text-ink-400">
                                      {entry.employee.employeeNumber} ·{' '}
                                      {entry.employee.department.name}
                                    </span>
                                  </p>
                                  <Badge tone="danger">Calculation error</Badge>
                                </div>
                                <p className="mt-1.5 text-[10px] leading-5 text-ink-700">
                                  {entry.error ?? 'Calculation could not be produced.'}
                                </p>
                              </li>
                            );
                          }
                          return (
                            <li key={entry.employee.id}>
                              <details className="group border border-ink-900/12 bg-bone-50">
                                <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-4 py-3 transition-colors hover:bg-bone-200/35 [&::-webkit-details-marker]:hidden">
                                  <div className="min-w-0">
                                    <p className="text-[10px] font-semibold text-ink-900">
                                      {fullName}{' '}
                                      <span className="font-mono text-[8px] font-normal text-ink-400">
                                        {entry.employee.employeeNumber} ·{' '}
                                        {entry.employee.department.name} ·{' '}
                                        {entry.employee.employmentType}
                                      </span>
                                    </p>
                                    <p className="mt-0.5 font-mono text-[8px] uppercase tracking-[0.06em] text-ink-500">
                                      {formatDays(calculation.attendance.payableDays)} payable ·{' '}
                                      {calculation.earnings.length} earnings ·{' '}
                                      {calculation.deductions.length} deductions
                                      {calculation.warnings.length > 0
                                        ? ` · ${calculation.warnings.length} warning${
                                            calculation.warnings.length === 1 ? '' : 's'
                                          }`
                                        : ''}
                                    </p>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-mono text-[9px] text-ink-500">
                                      Gross{' '}
                                      {formatMoney(
                                        calculation.grossEarnings,
                                        calculation.currency,
                                        calculation.precision,
                                      )}
                                    </span>
                                    <span className="font-mono text-[10px] font-semibold text-ink-950">
                                      Net{' '}
                                      {formatMoney(
                                        calculation.netPay,
                                        calculation.currency,
                                        calculation.precision,
                                      )}
                                    </span>
                                    <Icon
                                      name="arrow-right"
                                      className="h-3.5 w-3.5 rotate-90 text-ink-400 transition-transform group-open:-rotate-90"
                                    />
                                  </div>
                                </summary>
                                <div className="border-t border-ink-900/10 p-4">
                                  <PayrollCalculationView calculation={calculation} dense />
                                </div>
                              </details>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </div>
              ) : null}
            </section>
          ) : null}

          <section className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
                  {isLocked ? 'Immutable payroll snapshot' : 'Stored calculation'}
                </p>
                <h3 className="mt-1.5 font-display text-[26px] leading-tight tracking-[-0.025em] text-ink-950">
                  {isLocked ? 'Finalized employee breakdown' : 'Processed employees'}
                </h3>
                <p className="mt-1.5 max-w-2xl text-[10px] leading-5 text-ink-500">
                  {isLocked
                    ? 'Approval froze each employee calculation, component values, attendance/leave inputs, and policy. Later salary, attendance, or leave changes do not alter this run; corrections use adjustments and reversals.'
                    : 'Stored calculations reflect the data at processing time. Recalculate from the workflow panel to replace them with current records.'}
                </p>
              </div>
              {storedHasPaymentStatus ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={run.status === 'PAID' ? 'sage' : 'outline'}>
                    {run.status === 'PAID'
                      ? 'All paid'
                      : `${unpaidEmployees.length} awaiting payment`}
                  </Badge>
                </div>
              ) : null}
            </div>

            {employees.length === 0 ? (
              <EmptyState
                icon="briefcase"
                title={
                  run.status === 'CANCELLED'
                    ? 'This run was cancelled.'
                    : run.status === 'DRAFT'
                      ? 'No calculations stored yet.'
                      : 'No employee calculations are stored.'
                }
                description={
                  run.status === 'CANCELLED'
                    ? (run.cancellationReason ?? 'No cancellation reason was recorded.')
                    : canProcess && run.status === 'DRAFT'
                      ? 'Review the live preview and resolve any blocking errors, then process the run to store employee calculations for review.'
                      : 'A draft or processing run with a valid preview produces employee calculations here.'
                }
              />
            ) : (
              <>
                {canBulkPay ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 border border-ink-900/15 bg-bone-200/35 px-4 py-3">
                    <p className="text-[10px] leading-5 text-ink-600">
                      Selected {selectedUnpaidIds.length} of {unpaidEmployees.length} unpaid
                      employees. Bulk updates apply one status, date, and reference; paid entries
                      cannot be reverted.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      {selectedUnpaidIds.length < unpaidEmployees.length ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setSelectedPaymentIds(unpaidEmployees.map((entry) => entry.employee.id))
                          }
                        >
                          Select all unpaid
                        </Button>
                      ) : null}
                      {selectedUnpaidIds.length > 0 ? (
                        <Button size="sm" variant="ghost" onClick={() => setSelectedPaymentIds([])}>
                          Clear
                        </Button>
                      ) : null}
                      <Button
                        size="sm"
                        disabled={selectedUnpaidIds.length === 0}
                        onClick={() => openDialog({ kind: 'bulk-payment' })}
                      >
                        Update selected payments
                      </Button>
                    </div>
                  </div>
                ) : null}

                {!canBulkPay && run.status === 'APPROVED' && !canPay ? (
                  <p className="border border-ink-900/15 bg-bone-200/30 px-4 py-3 text-[10px] leading-5 text-ink-500">
                    Recording payments requires{' '}
                    <span className="font-mono text-[9px]">payroll.pay</span>.
                  </p>
                ) : null}

                <ul className="space-y-3">
                  {employees.map((entry) => {
                    const expanded = expandedEmployeeIds.includes(entry.id);
                    const selectable = canBulkPay && entry.paymentStatus !== 'PAID';
                    return (
                      <li key={entry.id} className="border border-ink-900/15 bg-bone-50/70">
                        <div className="flex flex-col gap-3 p-4 sm:p-5">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="flex min-w-0 items-start gap-3">
                              {selectable ? (
                                <input
                                  type="checkbox"
                                  aria-label={`Select ${employeeFullName(entry.employee)} for bulk payment`}
                                  checked={selectedUnpaidIds.includes(entry.employee.id)}
                                  onChange={() => togglePaymentSelection(entry.employee.id)}
                                  className="mt-1 h-4 w-4 shrink-0 accent-clay-600"
                                />
                              ) : null}
                              <div className="min-w-0">
                                <p className="text-[12px] font-semibold text-ink-950">
                                  {employeeFullName(entry.employee)}
                                </p>
                                <p className="mt-0.5 font-mono text-[8px] uppercase tracking-[0.08em] text-ink-400">
                                  {entry.employee.employeeNumber} · {entry.employee.department.name}{' '}
                                  · {entry.employee.employmentType}
                                </p>
                                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                  <PaymentStatusBadge status={entry.paymentStatus} />
                                  {entry.paymentDate ? (
                                    <Badge tone="outline">Paid {entry.paymentDate}</Badge>
                                  ) : null}
                                  {entry.adjustmentsNet !== 0 ? (
                                    <Badge tone="brass">
                                      Adjusted{' '}
                                      {formatSignedMoney(
                                        entry.adjustmentsNet,
                                        run.currency,
                                        currencyPrecision,
                                      )}
                                    </Badge>
                                  ) : null}
                                  {entry.payslipId ? (
                                    <Badge tone="sage">Payslip issued</Badge>
                                  ) : null}
                                </div>
                              </div>
                            </div>
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => toggleEmployeeExpanded(entry.id)}
                            >
                              {expanded ? 'Hide details' : 'Breakdown & payments'}
                            </Button>
                          </div>

                          <div className="grid gap-3 border-t border-ink-900/10 pt-3 sm:grid-cols-2 xl:grid-cols-5">
                            <div>
                              <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
                                Payable days
                              </p>
                              <p className="mt-1 font-mono text-[11px] font-semibold text-ink-900">
                                {formatDays(entry.payableDays)}
                              </p>
                            </div>
                            <div>
                              <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
                                Gross earnings
                              </p>
                              <p className="mt-1 font-mono text-[11px] font-semibold text-ink-900">
                                {formatMoney(entry.grossEarnings, run.currency, currencyPrecision)}
                              </p>
                            </div>
                            <div>
                              <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
                                Total deductions
                              </p>
                              <p className="mt-1 font-mono text-[11px] font-semibold text-ink-900">
                                {formatMoney(
                                  entry.totalDeductions,
                                  run.currency,
                                  currencyPrecision,
                                )}
                              </p>
                            </div>
                            <div>
                              <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
                                Calculated net
                              </p>
                              <p className="mt-1 font-mono text-[11px] font-semibold text-ink-900">
                                {formatMoney(entry.netPay, run.currency, currencyPrecision)}
                              </p>
                            </div>
                            <div>
                              <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-clay-600">
                                Adjusted net pay
                              </p>
                              <p className="mt-1 font-mono text-[12px] font-semibold text-ink-950">
                                {formatMoney(entry.adjustedNetPay, run.currency, currencyPrecision)}
                              </p>
                              {entry.adjustmentsNet !== 0 ? (
                                <p className="mt-0.5 font-mono text-[8px] text-brass-600">
                                  Calculated{' '}
                                  {formatMoney(entry.netPay, run.currency, currencyPrecision)} ·{' '}
                                  {formatSignedMoney(
                                    entry.adjustmentsNet,
                                    run.currency,
                                    currencyPrecision,
                                  )}{' '}
                                  adjustments
                                </p>
                              ) : null}
                            </div>
                          </div>

                          {entry.paymentReference || entry.paymentNotes ? (
                            <div className="border-t border-ink-900/10 pt-3 text-[9px] leading-4 text-ink-500">
                              {entry.paymentReference ? (
                                <span>
                                  Reference:{' '}
                                  <span className="font-mono text-ink-700">
                                    {entry.paymentReference}
                                  </span>
                                </span>
                              ) : null}
                              {entry.paymentNotes ? (
                                <span className="block">Notes: {entry.paymentNotes}</span>
                              ) : null}
                            </div>
                          ) : null}
                        </div>

                        {expanded ? (
                          <div className="space-y-4 border-t border-ink-900/10 bg-bone-200/20 p-4 sm:p-5">
                            <PayrollCalculationView calculation={entry.calculation} dense />

                            <div className="border border-ink-900/12 bg-bone-50 p-4">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <p className="font-mono text-[8px] uppercase tracking-[0.14em] text-clay-600">
                                    Adjustments &amp; corrections
                                  </p>
                                  <p className="mt-1 text-[9px] leading-4 text-ink-500">
                                    Adjustments are recorded separately from the immutable
                                    calculation and update adjusted net pay only.
                                  </p>
                                </div>
                                {isLocked && canAdjust ? (
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() =>
                                      openDialog({ kind: 'adjustment', employee: entry })
                                    }
                                  >
                                    <Icon name="plus" className="h-3.5 w-3.5" />
                                    Add adjustment
                                  </Button>
                                ) : null}
                              </div>

                              {entry.adjustments.length === 0 ? (
                                <p className="mt-3 border border-ink-900/10 bg-bone-200/25 px-3 py-3 text-[10px] leading-5 text-ink-500">
                                  {isLocked
                                    ? 'No post-approval adjustments recorded for this employee.'
                                    : 'Adjustments become available after approval.'}
                                </p>
                              ) : (
                                <ul className="mt-3 space-y-2">
                                  {entry.adjustments.map((adjustment) => {
                                    const isReversal = adjustment.reversalOfAdjustmentId !== null;
                                    const canReverse =
                                      isLocked &&
                                      canAdjust &&
                                      !isReversal &&
                                      adjustment.status === 'ACTIVE';
                                    return (
                                      <li
                                        key={adjustment.id}
                                        className="border border-ink-900/12 bg-bone-200/25 px-3 py-2.5"
                                      >
                                        <div className="flex flex-wrap items-start justify-between gap-2">
                                          <div className="min-w-0">
                                            <p className="text-[10px] font-semibold text-ink-900">
                                              {adjustment.type === 'EARNING' ? '+' : '−'}
                                              {formatMoney(
                                                adjustment.amount,
                                                run.currency,
                                                currencyPrecision,
                                              )}{' '}
                                              <span className="font-normal text-ink-500">
                                                {adjustment.type === 'EARNING'
                                                  ? 'Earning adjustment'
                                                  : 'Deduction adjustment'}
                                              </span>
                                            </p>
                                            <p className="mt-1 text-[10px] leading-5 text-ink-600">
                                              {adjustment.reason}
                                            </p>
                                            <p className="mt-1 font-mono text-[8px] uppercase tracking-[0.06em] text-ink-400">
                                              {adjustment.createdBy
                                                ? `${adjustment.createdBy.firstName} ${adjustment.createdBy.lastName} · `
                                                : ''}
                                              {formatDateTimeInTimeZone(
                                                adjustment.createdAt,
                                                timezone,
                                              )}
                                              {isReversal ? ' · reversal entry' : ''}
                                            </p>
                                          </div>
                                          <div className="flex flex-wrap items-center gap-2">
                                            <Badge
                                              tone={
                                                adjustment.status === 'ACTIVE' ? 'sage' : 'neutral'
                                              }
                                            >
                                              {adjustmentStatusLabel(adjustment.status)}
                                            </Badge>
                                            {canReverse ? (
                                              <Button
                                                size="sm"
                                                variant="secondary"
                                                onClick={() =>
                                                  openDialog({
                                                    kind: 'reverse',
                                                    employee: entry,
                                                    adjustment,
                                                  })
                                                }
                                              >
                                                Reverse
                                              </Button>
                                            ) : null}
                                          </div>
                                        </div>
                                      </li>
                                    );
                                  })}
                                </ul>
                              )}

                              {isLocked && !canAdjust ? (
                                <p className="mt-3 text-[9px] leading-4 text-ink-500">
                                  Managing adjustments requires{' '}
                                  <span className="font-mono text-[8px]">payroll.manage</span>.
                                </p>
                              ) : null}
                            </div>

                            <div className="border border-ink-900/12 bg-bone-50 p-4">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <p className="font-mono text-[8px] uppercase tracking-[0.14em] text-clay-600">
                                    Payment tracking
                                  </p>
                                  <p className="mt-1 text-[10px] leading-5 text-ink-600">
                                    Status {paymentStatusLabel(entry.paymentStatus).toLowerCase()}
                                    {entry.paymentDate ? ` on ${entry.paymentDate}` : ''}
                                    {entry.paymentReference
                                      ? ` · ref ${entry.paymentReference}`
                                      : ''}
                                  </p>
                                  {entry.paymentNotes ? (
                                    <p className="mt-0.5 text-[9px] leading-4 text-ink-500">
                                      {entry.paymentNotes}
                                    </p>
                                  ) : null}
                                </div>
                                {canPay &&
                                run.status === 'APPROVED' &&
                                entry.paymentStatus !== 'PAID' ? (
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => openDialog({ kind: 'payment', employee: entry })}
                                  >
                                    Record payment
                                  </Button>
                                ) : null}
                              </div>
                              {run.status === 'APPROVED' && entry.paymentStatus === 'PAID' ? (
                                <p className="mt-3 text-[9px] leading-4 text-ink-500">
                                  Paid entries cannot be reverted. If a correction is needed, post
                                  an audited adjustment instead.
                                </p>
                              ) : null}
                              {run.status === 'PAID' ? (
                                <p className="mt-3 text-[9px] leading-4 text-ink-500">
                                  The run is fully paid. Payment details are retained with the
                                  historical payslip.
                                </p>
                              ) : null}
                            </div>
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </section>
        </div>

        <aside className="space-y-4">
          <section className="border border-ink-900/15 bg-bone-50/70 p-5">
            <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
              Calculation settings
            </p>
            <dl className="mt-3 space-y-2.5 text-[10px] leading-5">
              <div className="flex justify-between gap-3">
                <dt className="text-ink-500">Currency</dt>
                <dd className="font-mono text-ink-900">
                  {run.currency} · {currencyPrecision} dp
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-ink-500">Rounding</dt>
                <dd className="text-ink-900">{roundingModeLabel(run.roundingMode)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-ink-500">Frequency</dt>
                <dd className="text-ink-900">{payrollFrequencyLabel(run.period.frequency)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-ink-500">Period</dt>
                <dd className="font-mono text-ink-900">
                  {run.period.startDate} → {run.period.endDate}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-ink-500">Pay date</dt>
                <dd className="font-mono text-ink-900">{run.period.payDate}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-ink-500">Created</dt>
                <dd className="text-right text-ink-900">
                  {run.createdBy
                    ? `${run.createdBy.firstName} ${run.createdBy.lastName}`
                    : 'System'}
                  <span className="block font-mono text-[8px] text-ink-400">
                    {formatDateTimeInTimeZone(run.createdAt, timezone)}
                  </span>
                </dd>
              </div>
            </dl>
          </section>

          <section className="border border-ink-900/15 bg-bone-50/70 p-5">
            <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
              Lifecycle trail
            </p>
            <ol className="mt-3 space-y-3 text-[10px] leading-5">
              <li>
                <p className="font-semibold text-ink-900">Processed</p>
                <p className="text-ink-500">
                  {run.processedBy
                    ? `${run.processedBy.firstName} ${run.processedBy.lastName}`
                    : 'Not yet'}
                  {run.processedAt
                    ? ` · ${formatDateTimeInTimeZone(run.processedAt, timezone)}`
                    : ''}
                </p>
              </li>
              <li>
                <p className="font-semibold text-ink-900">Reviewed</p>
                <p className="text-ink-500">
                  {run.reviewedBy
                    ? `${run.reviewedBy.firstName} ${run.reviewedBy.lastName}`
                    : 'Not yet'}
                  {run.reviewedAt ? ` · ${formatDateTimeInTimeZone(run.reviewedAt, timezone)}` : ''}
                </p>
                {run.reviewedNote ? (
                  <p className="mt-0.5 text-[9px] text-ink-600">Note: {run.reviewedNote}</p>
                ) : null}
              </li>
              <li>
                <p className="font-semibold text-ink-900">Approved &amp; finalized</p>
                <p className="text-ink-500">
                  {run.approvedBy
                    ? `${run.approvedBy.firstName} ${run.approvedBy.lastName}`
                    : 'Not yet'}
                  {run.approvedAt ? ` · ${formatDateTimeInTimeZone(run.approvedAt, timezone)}` : ''}
                </p>
                {run.approvalNote ? (
                  <p className="mt-0.5 text-[9px] text-ink-600">Note: {run.approvalNote}</p>
                ) : null}
              </li>
              {run.rejectionReason ? (
                <li className="border-l-2 border-clay-500 pl-3">
                  <p className="font-semibold text-ink-900">Last rejection reason</p>
                  <p className="text-ink-600">{run.rejectionReason}</p>
                </li>
              ) : null}
              {run.cancelledAt ? (
                <li className="border-l-2 border-danger-500 pl-3">
                  <p className="font-semibold text-ink-900">Cancelled</p>
                  <p className="text-ink-500">
                    {run.cancelledBy
                      ? `${run.cancelledBy.firstName} ${run.cancelledBy.lastName} · `
                      : ''}
                    {formatDateTimeInTimeZone(run.cancelledAt, timezone)}
                  </p>
                  {run.cancellationReason ? (
                    <p className="mt-0.5 text-[9px] text-ink-600">{run.cancellationReason}</p>
                  ) : null}
                </li>
              ) : null}
            </ol>
          </section>

          {isLocked && canViewPayslips ? (
            <section className="border border-ink-900/15 bg-bone-50/70 p-5">
              <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
                Payslips
              </p>
              <p className="mt-2 text-[10px] leading-5 text-ink-600">
                {run.payslipCount} immutable payslips were issued on approval. Employees can view
                their own payslips under My payslips.
              </p>
              <Link
                to={`/payroll/payslips?runId=${run.id}`}
                className={buttonClassName({ variant: 'secondary', size: 'sm', className: 'mt-3' })}
              >
                Open payslips for this run
              </Link>
            </section>
          ) : null}

          <section className="border border-ink-900/15 bg-bone-200/35 p-5">
            <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
              Historical integrity
            </p>
            <p className="mt-2 text-[10px] leading-5 text-ink-600">
              Finalization copies the full calculation, employee details, period, and policy into
              each payslip snapshot. Changing salary structures, compensation, attendance, approved
              leave, or the payroll policy later never rewrites an approved or paid run.
            </p>
            <p className="mt-2 text-[9px] leading-4 text-ink-500">
              Statutory deductions are organization-configured. PeopleCore does not embed tax slabs,
              wage ceilings, or filing rules; confirm rates with a qualified professional.
            </p>
          </section>
        </aside>
      </div>

      <PayrollActionDialog
        open={dialog !== null}
        eyebrow={
          dialog?.kind === 'process' ||
          dialog?.kind === 'review' ||
          dialog?.kind === 'approve' ||
          dialog?.kind === 'reject' ||
          dialog?.kind === 'cancel'
            ? 'Payroll workflow'
            : dialog?.kind === 'payment' || dialog?.kind === 'bulk-payment'
              ? 'Payment tracking'
              : dialog?.kind === 'adjustment' || dialog?.kind === 'reverse'
                ? 'Post-approval adjustment'
                : 'Draft exclusion'
        }
        title={dialogTitle}
        description={renderDialogDescription(dialog, run)}
        confirmLabel={dialogConfirmLabel}
        tone={dialogTone}
        busy={actionBusy}
        error={actionError}
        confirmDisabled={dialog?.kind === 'bulk-payment' && selectedUnpaidIds.length === 0}
        onConfirm={() => {
          void confirmDialog();
        }}
        onCancel={closeDialog}
      >
        {dialog?.kind === 'review' || dialog?.kind === 'approve' ? (
          <div>
            <label htmlFor="payroll-dialog-note" className="text-[11px] font-semibold text-ink-800">
              {dialog.kind === 'review' ? 'Review note (optional)' : 'Approval note (optional)'}
            </label>
            <textarea
              id="payroll-dialog-note"
              value={note}
              maxLength={1000}
              onChange={(event) => setNote(event.target.value)}
              className={textareaClass}
              placeholder="Context for the audit trail…"
            />
          </div>
        ) : null}

        {dialog?.kind === 'reject' || dialog?.kind === 'cancel' || dialog?.kind === 'reverse' ? (
          <div>
            <label
              htmlFor="payroll-dialog-reason"
              className="text-[11px] font-semibold text-ink-800"
            >
              Reason (required, 3 characters minimum)
            </label>
            <textarea
              id="payroll-dialog-reason"
              value={reason}
              maxLength={1000}
              onChange={(event) => setReason(event.target.value)}
              className={textareaClass}
              placeholder="Explain this decision for the audit trail…"
            />
          </div>
        ) : null}

        {dialog?.kind === 'exclusion' ? (
          <>
            <SelectField
              id="payroll-exclusion-employee"
              label="Employee"
              value={exclusionEmployeeId}
              onChange={(event) => setExclusionEmployeeId(event.target.value)}
              hint="Candidates come from the current preview; already excluded employees are omitted."
            >
              <option value="">Select an employee</option>
              {exclusionCandidates.map((entry) => (
                <option key={entry.employee.id} value={entry.employee.id}>
                  {employeeFullName(entry.employee)} · {entry.employee.employeeNumber} ·{' '}
                  {entry.employee.department.name}
                </option>
              ))}
            </SelectField>
            <div>
              <label
                htmlFor="payroll-dialog-reason"
                className="text-[11px] font-semibold text-ink-800"
              >
                Exclusion reason (required)
              </label>
              <textarea
                id="payroll-dialog-reason"
                value={reason}
                maxLength={500}
                onChange={(event) => setReason(event.target.value)}
                className={textareaClass}
                placeholder="Why should this employee be excluded from this run?"
              />
            </div>
          </>
        ) : null}

        {dialog?.kind === 'payment' || dialog?.kind === 'bulk-payment' ? (
          <>
            <SelectField
              id="payroll-payment-status"
              label="Payment status"
              value={paymentStatus}
              onChange={(event) => setPaymentStatus(event.target.value as PayrollPaymentStatus)}
              hint="Paid requires a payment date and reference. Failed requires a date or note."
            >
              {paymentStatusValues.map((value) => (
                <option key={value} value={value}>
                  {paymentStatusLabel(value)}
                </option>
              ))}
            </SelectField>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                id="payroll-payment-date"
                label="Payment date"
                type="date"
                value={paymentDate}
                onChange={(event) => setPaymentDate(event.target.value)}
              />
              <TextField
                id="payroll-payment-reference"
                label="Payment reference"
                value={paymentReference}
                maxLength={120}
                onChange={(event) => setPaymentReference(event.target.value)}
                placeholder="Bank / advice reference"
              />
            </div>
            <div>
              <label
                htmlFor="payroll-payment-notes"
                className="text-[11px] font-semibold text-ink-800"
              >
                Payment notes (optional)
              </label>
              <textarea
                id="payroll-payment-notes"
                value={paymentNotes}
                maxLength={500}
                onChange={(event) => setPaymentNotes(event.target.value)}
                className={textareaClass}
                placeholder="Optional context for failed or pending payments…"
              />
            </div>
            <p className="text-[9px] leading-4 text-ink-500">
              PeopleCore records payment status only; no banking or payment gateway is integrated.
            </p>
          </>
        ) : null}

        {dialog?.kind === 'adjustment' ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                id="payroll-adjustment-type"
                label="Adjustment type"
                value={adjustmentType}
                onChange={(event) => setAdjustmentType(event.target.value as PayrollAdjustmentType)}
              >
                {adjustmentTypeValues.map((value) => (
                  <option key={value} value={value}>
                    {value === 'EARNING' ? 'Earning (increase net)' : 'Deduction (reduce net)'}
                  </option>
                ))}
              </SelectField>
              <TextField
                id="payroll-adjustment-amount"
                label={`Amount (${run.currency})`}
                type="number"
                min={0}
                step="0.0001"
                value={adjustmentAmount}
                onChange={(event) => setAdjustmentAmount(event.target.value)}
                required
              />
            </div>
            <div>
              <label
                htmlFor="payroll-dialog-reason"
                className="text-[11px] font-semibold text-ink-800"
              >
                Reason (required)
              </label>
              <textarea
                id="payroll-dialog-reason"
                value={reason}
                maxLength={1000}
                onChange={(event) => setReason(event.target.value)}
                className={textareaClass}
                placeholder="E.g. arrears correction, reimbursement, or post-approval adjustment…"
              />
            </div>
            <p className="text-[9px] leading-4 text-ink-500">
              Amounts are rounded to {run.currency} precision ({currencyPrecision} dp) using{' '}
              {roundingModeLabel(run.roundingMode)}. Deduction adjustments cannot reduce adjusted
              net pay below zero.
            </p>
          </>
        ) : null}
      </PayrollActionDialog>

      <ConfirmDialog
        open={pendingRemoveExclusion !== null}
        title={`Remove exclusion for ${pendingRemoveExclusion ? employeeFullName(pendingRemoveExclusion.employee) : 'employee'}?`}
        description="This employee will be included again the next time the draft run is previewed or processed. Exclusions cannot be changed once processing is stored."
        confirmLabel="Remove exclusion"
        busy={removeBusy}
        error={removeError}
        onConfirm={() => {
          void confirmRemoveExclusion();
        }}
        onCancel={() => {
          if (!removeBusy) {
            setPendingRemoveExclusion(null);
            setRemoveError(null);
          }
        }}
      />
    </div>
  );
}

function renderDialogDescription(dialog: DialogState | null, run: PayrollRunDetail) {
  if (!dialog) {
    return null;
  }
  const currency = run.currency;
  const precision = run.currencyPrecision;
  switch (dialog.kind) {
    case 'process':
      return dialog.recalculate
        ? `Recalculation discards the stored calculation snapshot for this run and recalculates every included employee from current compensation, attendance, approved leave, and payroll policy. Review is reset.`
        : `Processing calculates every included employee from effective compensation, attendance, approved leave, and payroll policy, then stores the breakdown for review. No payslips are issued until approval.`;
    case 'review':
      return `Mark this calculated run as reviewed so an authorized approver can finalize it. The stored calculation is not changed.`;
    case 'approve':
      return `Approval freezes the stored calculations, stores immutable employee snapshots, issues ${run.employeeCount} payslip${run.employeeCount === 1 ? '' : 's'}, and makes payment tracking available. Later salary, attendance, leave, or policy changes cannot alter this run; corrections require adjustments and reversals.`;
    case 'reject':
      return `Rejecting returns the run to draft and clears stored employee calculations and review metadata. The reason is recorded on the run and in the audit log.`;
    case 'cancel':
      return `Cancelling permanently closes this draft/processing/reviewed run with a mandatory reason. The period remains available for a new run; cancelled runs are retained in history. Approved or paid runs cannot be cancelled.`;
    case 'exclusion':
      return `Excluding an employee skips them during preview and processing. They can be re-included only while the run is draft. The reason is audited.`;
    case 'payment': {
      const employee = dialog.employee;
      return (
        <span>
          {employeeFullName(employee.employee)} · calculated net{' '}
          {formatMoney(employee.netPay, currency, precision)}
          {employee.adjustmentsNet !== 0
            ? ` · adjusted net ${formatMoney(employee.adjustedNetPay, currency, precision)}`
            : ''}
          . Payment status, date, reference, and notes are audited with this run.
        </span>
      );
    }
    case 'bulk-payment':
      return `Apply one payment status, date, reference, and note set to the selected unpaid employees. Already paid employees are never modified and paid status cannot be reverted.`;
    case 'adjustment':
      return (
        <span>
          Record a manual adjustment for {employeeFullName(dialog.employee.employee)}. The frozen
          calculated net of {formatMoney(dialog.employee.netPay, currency, precision)} stays
          unchanged; the adjustment updates adjusted net pay (
          {formatMoney(dialog.employee.adjustedNetPay, currency, precision)} currently). Both the
          adjustment and its reason are audited.
        </span>
      );
    case 'reverse': {
      const adjustment = dialog.adjustment;
      return (
        <span>
          Reverse the {adjustment.type === 'EARNING' ? 'earning' : 'deduction'} adjustment of{' '}
          {formatMoney(adjustment.amount, currency, precision)} (
          <span className="italic">{adjustment.reason}</span>
          ). An offsetting entry is recorded, the original is marked reversed, and the adjustment
          trail remains intact. Reversal entries cannot be reversed.
        </span>
      );
    }
  }
  return null;
}
