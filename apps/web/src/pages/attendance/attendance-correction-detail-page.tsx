import type { AttendanceCorrectionValues } from '@peoplecore/shared';
import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import {
  AttendanceStatusBadge,
  CorrectionStatusBadge,
} from '../../components/attendance/attendance-status-badge';
import { FormAlert } from '../../components/auth/form-alert';
import { Icon } from '../../components/icons';
import { Badge } from '../../components/ui/badge';
import { Button, buttonClassName } from '../../components/ui/button';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { useToast } from '../../components/ui/toast';
import { describeApiError } from '../../lib/api-errors';
import {
  attendanceStatusLabel,
  formatDateTimeInTimeZone,
  formatIsoDate,
  formatMinutes,
  formatTimeInTimeZone,
} from '../../lib/attendance';
import {
  approveAttendanceCorrection,
  fetchAttendanceCorrection,
  rejectAttendanceCorrection,
} from '../../lib/attendance-api';
import { useAsyncData } from '../../lib/use-async-data';

export function AttendanceCorrectionDetailPage() {
  const { correctionId } = useParams<{ correctionId: string }>();
  const { activeMembership, hasPermission } = useAuth();
  const organizationId = activeMembership?.organization.id ?? 'none';
  const timezone = activeMembership?.organization.timezone ?? 'UTC';
  const canManage = hasPermission('attendance.manage');

  const resource = useAsyncData(
    `attendance-correction:${organizationId}:${correctionId ?? 'missing'}`,
    (signal) =>
      correctionId
        ? fetchAttendanceCorrection(correctionId, signal)
        : Promise.reject(new Error('Correction identifier is missing.')),
  );

  if (resource.status === 'loading') {
    return <LoadingPanel label="Loading correction" />;
  }

  if (resource.status === 'error') {
    return (
      <div className="space-y-5">
        <ErrorPanel
          title="Correction unavailable"
          message={describeApiError(
            resource.error,
            'That correction could not be found in this organization.',
          )}
          onRetry={resource.reload}
        />
        <Link
          to="/attendance/corrections"
          className={buttonClassName({ variant: 'secondary', size: 'sm' })}
        >
          Back to correction inbox
        </Link>
      </div>
    );
  }

  return (
    <CorrectionDetailView
      key={`${resource.data.correction.id}:${resource.data.correction.updatedAt}`}
      data={resource.data}
      timezone={timezone}
      canManage={canManage}
      onChanged={resource.reload}
    />
  );
}

function CorrectionDetailView({
  data,
  timezone,
  canManage,
  onChanged,
}: {
  data: Awaited<ReturnType<typeof fetchAttendanceCorrection>>;
  timezone: string;
  canManage: boolean;
  onChanged: () => void;
}) {
  const { notify } = useToast();
  const { correction, record } = data;
  const [reviewNote, setReviewNote] = useState('');
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const decide = async (decision: 'approve' | 'reject') => {
    if (busy) {
      return;
    }

    setBusy(decision);
    setError(null);
    try {
      const input = { reviewNote: reviewNote.trim() === '' ? null : reviewNote };
      const result =
        decision === 'approve'
          ? await approveAttendanceCorrection(correction.id, input)
          : await rejectAttendanceCorrection(correction.id, input);

      notify({
        tone: 'success',
        title: decision === 'approve' ? 'Correction approved' : 'Correction rejected',
        description:
          decision === 'approve'
            ? `Attendance for ${formatIsoDate(result.correction.attendanceDate)} now reflects the approved values.`
            : 'The original attendance record is unchanged.',
      });
      setReviewNote('');
      onChanged();
    } catch (cause) {
      setError(
        describeApiError(
          cause,
          decision === 'approve'
            ? 'The correction could not be approved.'
            : 'The correction could not be rejected.',
        ),
      );
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-ink-900/15 pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <Link
            to="/attendance/corrections"
            className="inline-flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.16em] text-ink-500 transition-colors hover:text-clay-600"
          >
            <Icon name="arrow-right" className="h-3 w-3 rotate-180" />
            Correction inbox
          </Link>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <h2 className="font-display text-[32px] leading-none tracking-[-0.03em] text-ink-950">
              {formatIsoDate(correction.attendanceDate)}
            </h2>
            <CorrectionStatusBadge status={correction.status} />
          </div>
          <p className="mt-2 text-[11px] leading-6 text-ink-600">
            {correction.employee.firstName} {correction.employee.lastName} ·{' '}
            {correction.employee.employeeNumber} · {correction.employee.department.name}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral">{timezone}</Badge>
          <Link
            to={`/attendance/records/${record.id}`}
            className={buttonClassName({ variant: 'secondary', size: 'sm' })}
          >
            Open attendance record
          </Link>
        </div>
      </div>

      <section className="grid gap-4 lg:grid-cols-2">
        <ValueCard
          eyebrow="Original record"
          values={correction.originalValues}
          timezone={timezone}
          tone="neutral"
        />
        <ValueCard
          eyebrow="Proposed values"
          values={correction.proposedValues}
          timezone={timezone}
          tone="clay"
        />
      </section>

      <section className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(280px,0.8fr)]">
        <div className="border border-ink-900/15 bg-bone-50/70 p-5 sm:p-6">
          <p className="font-mono text-[8px] uppercase tracking-[0.18em] text-clay-600">
            Request reason
          </p>
          <p className="mt-3 whitespace-pre-wrap text-[11px] leading-6 text-ink-800">
            {correction.reason}
          </p>
          <dl className="mt-5 grid gap-3 border-t border-ink-900/10 pt-4 sm:grid-cols-2">
            <DetailTerm label="Requested by">
              {correction.requestedBy.firstName} {correction.requestedBy.lastName}
            </DetailTerm>
            <DetailTerm label="Submitted">
              {formatDateTimeInTimeZone(correction.createdAt, timezone)}
            </DetailTerm>
            <DetailTerm label="Record source">{record.source}</DetailTerm>
            <DetailTerm label="Record updated">
              {formatDateTimeInTimeZone(record.updatedAt, timezone)}
            </DetailTerm>
          </dl>
        </div>

        <div className="border border-ink-900/15 bg-bone-200/35 p-5 sm:p-6">
          <p className="font-mono text-[8px] uppercase tracking-[0.18em] text-clay-600">
            Current record
          </p>
          <dl className="mt-4 space-y-3">
            <div className="flex items-center justify-between gap-3 border-b border-ink-900/10 pb-2.5">
              <dt className="text-[10px] text-ink-500">Status</dt>
              <dd>
                <AttendanceStatusBadge status={record.status} />
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 border-b border-ink-900/10 pb-2.5">
              <dt className="text-[10px] text-ink-500">Worked</dt>
              <dd className="font-mono text-[10px] text-ink-800">
                {formatMinutes(record.workedMinutes)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 border-b border-ink-900/10 pb-2.5">
              <dt className="text-[10px] text-ink-500">Late</dt>
              <dd className="font-mono text-[10px] text-ink-800">
                {record.lateMinutes > 0 ? `${record.lateMinutes} minutes` : 'None'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-[10px] text-ink-500">Schedule</dt>
              <dd className="text-[10px] font-semibold text-ink-800">
                {record.schedule?.name ?? 'None'}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {correction.status === 'PENDING' ? (
        canManage ? (
          <section className="border border-ink-900/15 bg-bone-50/70 p-5 sm:p-6">
            <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
              Reviewer decision
            </p>
            <h3 className="mt-2 font-display text-[26px] leading-tight tracking-[-0.025em] text-ink-950">
              Approve or reject this correction
            </h3>
            <p className="mt-2 max-w-2xl text-[10px] leading-5 text-ink-500">
              Approval recalculates worked, break, and late minutes from the proposed times using
              the centralized attendance rules. Decisions are final and audited; self-approval is
              blocked by the API.
            </p>

            {error ? (
              <div className="mt-4">
                <FormAlert message={error} />
              </div>
            ) : null}

            <div className="mt-4">
              <label
                htmlFor="correction-review-note"
                className="text-[11px] font-semibold tracking-[-0.005em] text-ink-800"
              >
                Review note
              </label>
              <textarea
                id="correction-review-note"
                value={reviewNote}
                onChange={(event) => setReviewNote(event.target.value)}
                rows={3}
                placeholder="Optional context retained with the decision"
                className="mt-2 w-full border border-ink-900/20 bg-bone-50 px-3 py-2.5 text-[12px] text-ink-900 transition-colors placeholder:text-ink-400 hover:border-ink-900/35 focus:border-ink-900"
              />
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-ink-900/10 pt-4">
              <Button size="sm" disabled={busy !== null} onClick={() => void decide('approve')}>
                <Icon name="check" className="h-3.5 w-3.5" />
                {busy === 'approve' ? 'Approving…' : 'Approve correction'}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={busy !== null}
                onClick={() => void decide('reject')}
              >
                {busy === 'reject' ? 'Rejecting…' : 'Reject correction'}
              </Button>
            </div>
          </section>
        ) : (
          <p className="border border-ink-900/15 bg-bone-200/35 px-5 py-4 text-[10px] leading-5 text-ink-600">
            This request is waiting for a member with the attendance.manage permission.
          </p>
        )
      ) : (
        <section className="border border-ink-900/15 bg-bone-200/35 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-mono text-[8px] uppercase tracking-[0.18em] text-clay-600">
                Decision recorded
              </p>
              <p className="mt-2 text-[11px] font-semibold text-ink-900">
                {correction.status === 'APPROVED'
                  ? 'The proposed values were applied.'
                  : 'The original record was retained.'}
              </p>
            </div>
            <CorrectionStatusBadge status={correction.status} />
          </div>
          <dl className="mt-4 grid gap-3 border-t border-ink-900/10 pt-4 sm:grid-cols-2">
            <DetailTerm label="Reviewed by">
              {correction.reviewedBy
                ? `${correction.reviewedBy.firstName} ${correction.reviewedBy.lastName}`
                : 'Not recorded'}
            </DetailTerm>
            <DetailTerm label="Reviewed at">
              {formatDateTimeInTimeZone(correction.reviewedAt, timezone)}
            </DetailTerm>
          </dl>
          {correction.reviewNote ? (
            <p className="mt-4 whitespace-pre-wrap border-l-2 border-clay-500 bg-clay-500/[0.05] px-3.5 py-3 text-[10px] leading-5 text-ink-700">
              {correction.reviewNote}
            </p>
          ) : null}
        </section>
      )}
    </div>
  );
}

function ValueCard({
  eyebrow,
  values,
  timezone,
  tone,
}: {
  eyebrow: string;
  values: AttendanceCorrectionValues;
  timezone: string;
  tone: 'neutral' | 'clay';
}) {
  return (
    <div
      className={
        tone === 'clay'
          ? 'border border-clay-500/35 bg-clay-500/[0.04] p-5 sm:p-6'
          : 'border border-ink-900/15 bg-bone-50/70 p-5 sm:p-6'
      }
    >
      <p className="font-mono text-[8px] uppercase tracking-[0.18em] text-clay-600">{eyebrow}</p>
      <div className="mt-3 flex items-center gap-2">
        <AttendanceStatusBadge status={values.status} />
        <span className="font-mono text-[8px] uppercase tracking-[0.08em] text-ink-500">
          {attendanceStatusLabel(values.status)}
        </span>
      </div>
      <dl className="mt-4 space-y-2.5">
        <div className="flex items-center justify-between gap-3 border-b border-ink-900/10 pb-2">
          <dt className="text-[10px] text-ink-500">Check in</dt>
          <dd className="font-mono text-[10px] text-ink-800">
            {formatTimeInTimeZone(values.checkInAt, timezone)}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-3 border-b border-ink-900/10 pb-2">
          <dt className="text-[10px] text-ink-500">Check out</dt>
          <dd className="font-mono text-[10px] text-ink-800">
            {formatTimeInTimeZone(values.checkOutAt, timezone)}
          </dd>
        </div>
        <div>
          <dt className="text-[10px] text-ink-500">Notes</dt>
          <dd className="mt-1 whitespace-pre-wrap text-[10px] leading-5 text-ink-700">
            {values.notes ?? '—'}
          </dd>
        </div>
      </dl>
    </div>
  );
}

function DetailTerm({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="font-mono text-[7px] uppercase tracking-[0.12em] text-ink-400">{label}</dt>
      <dd className="mt-1 text-[10px] font-semibold text-ink-800">{children}</dd>
    </div>
  );
}
