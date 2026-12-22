import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { Icon } from '../../components/icons';
import { PayrollCalculationView } from '../../components/payroll/calculation-view';
import { PayrollPageHeader } from '../../components/payroll/payroll-page-header';
import { PaymentStatusBadge } from '../../components/payroll/payroll-status-badge';
import { Badge } from '../../components/ui/badge';
import { Button, buttonClassName } from '../../components/ui/button';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { useToast } from '../../components/ui/toast';
import { describeApiError } from '../../lib/api-errors';
import { formatDateTimeInTimeZone, formatIsoDate } from '../../lib/attendance';
import {
  adjustmentStatusLabel,
  employeeFullName,
  formatMoney,
  formatSignedMoney,
} from '../../lib/payroll';
import {
  fetchMyPayslip,
  fetchPayslip,
  fetchPayslipPdf,
  fetchPayslipPrintHtml,
  type PayslipScope,
} from '../../lib/payroll-api';
import { useAsyncData } from '../../lib/use-async-data';

export function PayslipDetailPage({ scope }: { scope: PayslipScope }) {
  const { payslipId } = useParams<{ payslipId: string }>();

  if (!payslipId) {
    return (
      <ErrorPanel
        title="Payslip not found"
        message="The payslip address is missing an identifier."
      />
    );
  }

  return <PayslipDetailView key={`${scope}:${payslipId}`} scope={scope} payslipId={payslipId} />;
}

function PayslipDetailView({ scope, payslipId }: { scope: PayslipScope; payslipId: string }) {
  const { activeMembership } = useAuth();
  const { notify } = useToast();
  const organizationId = activeMembership?.organization.id ?? 'none';
  const timezone = activeMembership?.organization.timezone ?? 'UTC';
  const isAdmin = scope === 'admin';

  const [downloading, setDownloading] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const resource = useAsyncData(`payslip:${scope}:${organizationId}:${payslipId}`, (signal) =>
    isAdmin ? fetchPayslip(payslipId, signal) : fetchMyPayslip(payslipId, signal),
  );

  const payslip = resource.status === 'ready' ? resource.data.payslip : null;

  const downloadPdf = async () => {
    if (!payslip || downloading) {
      return;
    }
    setDownloading(true);
    setActionError(null);
    try {
      const blob = await fetchPayslipPdf(scope, payslipId);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${payslip.payslipNumber}.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      notify({
        tone: 'success',
        title: 'PDF payslip downloaded',
        description: `${payslip.payslipNumber} · ${payslip.period.name}`,
      });
    } catch (error) {
      const message = describeApiError(error, 'The PDF payslip could not be downloaded.');
      setActionError(message);
      notify({ tone: 'error', title: 'Download failed', description: message });
    } finally {
      setDownloading(false);
    }
  };

  const openPrintView = async () => {
    if (!payslip || printing) {
      return;
    }
    setPrinting(true);
    setActionError(null);
    const printWindow = window.open('about:blank', '_blank');
    try {
      const html = await fetchPayslipPrintHtml(scope, payslipId);
      if (!printWindow) {
        throw new Error('Allow pop-ups for PeopleCore to open the print view.');
      }
      printWindow.document.open();
      printWindow.document.write(html);
      printWindow.document.close();
      printWindow.focus();
      printWindow.setTimeout(() => {
        try {
          printWindow.print();
        } catch {
          // The viewer's print dialog may be blocked; the in-page Print button remains.
        }
      }, 350);
    } catch (error) {
      printWindow?.close();
      const message = describeApiError(error, 'The print view could not be opened.');
      setActionError(message);
      notify({ tone: 'error', title: 'Print view failed', description: message });
    } finally {
      setPrinting(false);
    }
  };

  if (resource.status === 'loading') {
    return <LoadingPanel label="Loading payslip" />;
  }

  if (resource.status === 'error' || !payslip) {
    return (
      <ErrorPanel
        title="Payslip could not be loaded"
        message={describeApiError(
          resource.status === 'error' ? resource.error : null,
          isAdmin
            ? 'The payslip is unavailable for your role or organization.'
            : 'This payslip does not belong to your linked employee record or is unavailable.',
        )}
        onRetry={resource.reload}
      />
    );
  }

  const { precision, currency } = payslip;

  return (
    <div className="space-y-6">
      <PayrollPageHeader
        eyebrow={`Payslip ${payslip.payslipNumber}`}
        title={payslip.period.name}
        description={`${formatIsoDate(payslip.period.startDate)} → ${formatIsoDate(
          payslip.period.endDate,
        )} · pay date ${formatIsoDate(payslip.period.payDate)} · run #${payslip.runNumber} · issued ${formatDateTimeInTimeZone(
          payslip.issuedAt,
          timezone,
        )}`}
        backTo={isAdmin ? '/payroll/payslips' : '/payroll/me/payslips'}
        backLabel={isAdmin ? 'Payslips' : 'My payslips'}
        meta={
          <>
            <PaymentStatusBadge status={payslip.paymentStatus} />
            <Badge tone="outline">
              {payslip.currency} · {payslip.precision} dp
            </Badge>
            <Badge tone={isAdmin ? 'outline' : 'sage'}>
              {isAdmin ? 'Administrator view' : 'Own record'}
            </Badge>
          </>
        }
        actions={
          <>
            <Button
              size="sm"
              variant="secondary"
              disabled={downloading}
              onClick={() => {
                void downloadPdf();
              }}
            >
              <Icon name="arrow-right" className="h-3.5 w-3.5 rotate-90" />
              {downloading ? 'Preparing PDF…' : 'Download PDF'}
            </Button>
            <Button
              size="sm"
              disabled={printing}
              onClick={() => {
                void openPrintView();
              }}
            >
              {printing ? 'Opening…' : 'Print payslip'}
            </Button>
          </>
        }
      />

      {actionError ? (
        <p
          role="alert"
          className="border-l-2 border-clay-500 bg-clay-500/[0.07] px-4 py-3 text-[10px] leading-5 text-ink-800"
        >
          {actionError}
        </p>
      ) : null}

      <section className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
        <div className="border border-ink-900/15 bg-bone-50/70 p-5 sm:p-6">
          <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
            Employee snapshot
          </p>
          <h2 className="mt-2 font-display text-[28px] leading-tight tracking-[-0.025em] text-ink-950">
            {employeeFullName(payslip.employee)}
          </h2>
          <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.08em] text-ink-400">
            {payslip.employee.employeeNumber} · {payslip.employee.department.name} ·{' '}
            {payslip.employee.employmentType}
          </p>
          <dl className="mt-4 grid gap-3 border-t border-ink-900/10 pt-4 text-[10px] sm:grid-cols-2">
            <div>
              <dt className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
                Joined
              </dt>
              <dd className="mt-1 font-mono text-[10px] text-ink-800">
                {payslip.employee.joiningDate}
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
                Employment end
              </dt>
              <dd className="mt-1 font-mono text-[10px] text-ink-800">
                {payslip.employee.employmentEndDate ?? '—'}
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
                Issued by
              </dt>
              <dd className="mt-1 text-[10px] text-ink-800">
                {payslip.issuedBy
                  ? `${payslip.issuedBy.firstName} ${payslip.issuedBy.lastName}`
                  : 'System'}
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
                Immutability
              </dt>
              <dd className="mt-1 text-[10px] leading-4 text-ink-700">
                Snapshot frozen at approval; later changes do not alter it.
              </dd>
            </div>
          </dl>
        </div>

        <div className="border border-ink-900/15 bg-bone-200/45 p-5 sm:p-6">
          <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
            Payment status
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <PaymentStatusBadge status={payslip.paymentStatus} />
            {payslip.paymentDate ? <Badge tone="outline">Paid {payslip.paymentDate}</Badge> : null}
          </div>
          <dl className="mt-4 space-y-2.5 border-t border-ink-900/10 pt-4 text-[10px] leading-5">
            <div className="flex justify-between gap-3">
              <dt className="text-ink-500">Payment date</dt>
              <dd className="font-mono text-ink-900">{payslip.paymentDate ?? 'Not recorded'}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-ink-500">Reference</dt>
              <dd className="max-w-[220px] truncate text-right font-mono text-ink-900">
                {payslip.paymentReference ?? '—'}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-ink-500">Calculated net</dt>
              <dd className="font-mono font-semibold text-ink-900">
                {formatMoney(payslip.netPay, currency, precision)}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-ink-500">Adjustments net</dt>
              <dd className="font-mono text-ink-900">
                {formatSignedMoney(payslip.adjustmentsNet, currency, precision)}
              </dd>
            </div>
            <div className="flex justify-between gap-3 border-t border-ink-900/10 pt-2.5">
              <dt className="font-semibold text-ink-900">Adjusted net pay</dt>
              <dd className="font-mono font-semibold text-ink-950">
                {formatMoney(payslip.adjustedNetPay, currency, precision)}
              </dd>
            </div>
          </dl>
          <p className="mt-3 text-[9px] leading-4 text-ink-500">
            Payment status and post-approval adjustments reflect the latest entries on this run; the
            underlying calculation remains unchanged.
          </p>
        </div>
      </section>

      <section className="border border-ink-900/15 bg-bone-50/70 p-5 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
              Immutable calculation snapshot
            </p>
            <h2 className="mt-1.5 font-display text-[26px] leading-tight tracking-[-0.025em] text-ink-950">
              Earnings, deductions &amp; calculation inputs
            </h2>
          </div>
          <div className="text-right">
            <p className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">
              Gross / deductions / net
            </p>
            <p className="mt-1 font-mono text-[10px] text-ink-700">
              {formatMoney(payslip.grossEarnings, currency, precision)} ·{' '}
              {formatMoney(payslip.totalDeductions, currency, precision)} ·{' '}
              <span className="font-semibold text-ink-950">
                {formatMoney(payslip.netPay, currency, precision)}
              </span>
            </p>
          </div>
        </div>
        <div className="mt-4">
          <PayrollCalculationView calculation={payslip.calculation} />
        </div>
      </section>

      <section className="border border-ink-900/15 bg-bone-50/70 p-5 sm:p-6">
        <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
          Post-approval adjustments
        </p>
        <h2 className="mt-1.5 font-display text-[24px] leading-tight tracking-[-0.02em] text-ink-950">
          Adjustment trail
        </h2>
        {payslip.adjustments.length === 0 ? (
          <p className="mt-4 border border-ink-900/10 bg-bone-200/25 px-4 py-4 text-[10px] leading-5 text-ink-500">
            No adjustments were recorded against this payslip after approval.
          </p>
        ) : (
          <ul className="mt-4 space-y-2">
            {payslip.adjustments.map((adjustment) => {
              const isReversal = adjustment.reversalOfAdjustmentId !== null;
              return (
                <li
                  key={adjustment.id}
                  className="border border-ink-900/12 bg-bone-200/25 px-4 py-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-ink-900">
                        {adjustment.type === 'EARNING' ? '+' : '−'}
                        {formatMoney(adjustment.amount, currency, precision)}{' '}
                        <span className="font-normal text-ink-500">
                          {adjustment.type === 'EARNING'
                            ? 'Earning adjustment'
                            : 'Deduction adjustment'}
                        </span>
                      </p>
                      <p className="mt-1 text-[10px] leading-5 text-ink-600">{adjustment.reason}</p>
                      <p className="mt-1 font-mono text-[8px] uppercase tracking-[0.06em] text-ink-400">
                        {adjustment.createdBy
                          ? `${adjustment.createdBy.firstName} ${adjustment.createdBy.lastName} · `
                          : ''}
                        {formatDateTimeInTimeZone(adjustment.createdAt, timezone)}
                        {isReversal ? ' · reversal entry' : ''}
                      </p>
                    </div>
                    <Badge tone={adjustment.status === 'ACTIVE' ? 'sage' : 'neutral'}>
                      {adjustmentStatusLabel(adjustment.status)}
                    </Badge>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-900/15 pt-5 text-[10px] text-ink-500">
        <p>
          {isAdmin
            ? 'This payslip snapshot is immutable. Corrections use audited adjustments or reversals on the payroll run.'
            : 'Only you and authorized payroll administrators can view this payslip.'}
        </p>
        <Link
          to={isAdmin ? '/payroll/payslips' : '/payroll/me/payslips'}
          className={buttonClassName({ variant: 'ghost', size: 'sm' })}
        >
          Back to {isAdmin ? 'payslips' : 'my payslips'}
        </Link>
      </div>
    </div>
  );
}
