import {
  leaveRequestCancelInputSchema,
  leaveRequestDecisionInputSchema,
  type LeaveRequest,
  type LeaveRequestCancelInput,
  type LeaveRequestDecisionInput,
} from '@peoplecore/shared';
import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { FormAlert } from '../../components/auth/form-alert';
import { LeaveCalculationCard } from '../../components/leave/leave-calculation-card';
import { LeavePageHeader } from '../../components/leave/leave-page-header';
import {
  LeaveCancellationStatusBadge,
  LeaveRequestStatusBadge,
} from '../../components/leave/leave-status-badge';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { ErrorPanel } from '../../components/ui/error-panel';
import { LoadingPanel } from '../../components/ui/loading-panel';
import { useToast } from '../../components/ui/toast';
import { describeApiError } from '../../lib/api-errors';
import { formatDateTimeInTimeZone, formatIsoDate } from '../../lib/attendance';
import {
  approveLeaveCancellation,
  approveLeaveRequest,
  cancelLeaveRequest,
  cancelMyLeaveRequest,
  fetchLeaveRequest,
  fetchMyLeaveRequest,
  rejectLeaveCancellation,
  rejectLeaveRequest,
  submitLeaveRequest,
  submitMyLeaveRequest,
} from '../../lib/leave-api';
import { formatDays, halfDayPeriodLabel } from '../../lib/leave';
import { useAsyncData } from '../../lib/use-async-data';

type BusyAction =
  | 'submit'
  | 'approve'
  | 'reject'
  | 'cancel'
  | 'cancellation-approve'
  | 'cancellation-reject'
  | null;

export function LeaveRequestDetailPage() {
  const { requestId = '' } = useParams();
  const { activeMembership, permissions, user } = useAuth();
  const { notify } = useToast();
  const organizationId = activeMembership?.organization.id ?? 'none';
  const timezone = activeMembership?.organization.timezone ?? 'UTC';

  const canSelfView =
    permissions.includes('leave.self_view') || permissions.includes('leave.self_request');
  const canSelfRequest = permissions.includes('leave.self_request');
  const canMgmtView =
    permissions.includes('leave.requests.view') ||
    permissions.includes('leave.view') ||
    permissions.includes('leave.manage') ||
    permissions.includes('leave.requests.approve');
  const canMgmtCreate =
    permissions.includes('leave.requests.create') || permissions.includes('leave.manage');
  const canMgmtApprove =
    permissions.includes('leave.requests.approve') || permissions.includes('leave.manage');
  const canMgmtCancel =
    permissions.includes('leave.requests.cancel') || permissions.includes('leave.manage');

  const mode: 'management' | 'self' = canMgmtView ? 'management' : 'self';

  const resource = useAsyncData(
    `leave-request-detail:${organizationId}:${requestId}:${mode}:${canSelfView ? 'self' : 'none'}`,
    (signal): Promise<{ request: LeaveRequest | null }> => {
      if (mode === 'management') {
        return fetchLeaveRequest(requestId, signal);
      }
      if (canSelfView) {
        return fetchMyLeaveRequest(requestId, signal);
      }
      return Promise.resolve({ request: null });
    },
  );

  const [updated, setUpdated] = useState<{ id: string; request: LeaveRequest } | null>(null);
  const [busy, setBusy] = useState<BusyAction>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [decisionError, setDecisionError] = useState<string | undefined>(undefined);
  const [reviewNote, setReviewNote] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [cancelReasonError, setCancelReasonError] = useState<string | undefined>(undefined);

  const loadedRequest =
    mode === 'management' || canSelfView
      ? resource.status === 'ready' && resource.data.request !== null
        ? resource.data.request
        : null
      : null;
  const request = updated && updated.id === requestId ? updated.request : loadedRequest;

  const applyResult = (result: { request: LeaveRequest }, message: string) => {
    setUpdated({ id: requestId, request: result.request });
    setActionError(null);
    setDecisionError(undefined);
    setCancelReason('');
    setCancelReasonError(undefined);
    setReviewNote('');
    notify({
      tone: 'success',
      title: 'Leave request updated',
      description: message,
    });
  };

  const submitDraft = async () => {
    if (!request || busy !== null) {
      return;
    }
    setBusy('submit');
    setActionError(null);
    try {
      const useSelfEndpoint = mode === 'self' || !canMgmtCreate;
      const result = useSelfEndpoint
        ? await submitMyLeaveRequest(request.id)
        : await submitLeaveRequest(request.id);
      const message =
        result.request.status === 'APPROVED'
          ? 'Auto-approved under the leave type rules.'
          : 'Submitted for review.';
      applyResult(result, message);
    } catch (error) {
      setActionError(describeApiError(error, 'The leave request could not be submitted.'));
    } finally {
      setBusy(null);
    }
  };

  const parseDecision = (): LeaveRequestDecisionInput | null => {
    const parsed = leaveRequestDecisionInputSchema.safeParse({
      reviewNote: reviewNote.trim() === '' ? null : reviewNote,
    });
    if (!parsed.success) {
      setDecisionError(parsed.error.issues[0]?.message ?? 'Check the review note.');
      return null;
    }
    setDecisionError(undefined);
    return parsed.data;
  };

  const decideRequest = async (decision: 'approve' | 'reject') => {
    if (!request || busy !== null) {
      return;
    }
    const input = parseDecision();
    if (!input) {
      return;
    }
    setBusy(decision);
    setActionError(null);
    try {
      const result =
        decision === 'approve'
          ? await approveLeaveRequest(request.id, input)
          : await rejectLeaveRequest(request.id, input);
      applyResult(
        result,
        decision === 'approve'
          ? 'Leave approved and usage recorded in the ledger.'
          : 'Leave request rejected.',
      );
    } catch (error) {
      setActionError(
        describeApiError(
          error,
          decision === 'approve'
            ? 'The leave request could not be approved.'
            : 'The leave request could not be rejected.',
        ),
      );
    } finally {
      setBusy(null);
    }
  };

  const decideCancellation = async (decision: 'approve' | 'reject') => {
    if (!request || busy !== null) {
      return;
    }
    const input = parseDecision();
    if (!input) {
      return;
    }
    setBusy(decision === 'approve' ? 'cancellation-approve' : 'cancellation-reject');
    setActionError(null);
    try {
      const result =
        decision === 'approve'
          ? await approveLeaveCancellation(request.id, input)
          : await rejectLeaveCancellation(request.id, input);
      applyResult(
        result,
        decision === 'approve'
          ? 'Cancellation approved and the leave usage reversed.'
          : 'Cancellation request rejected, so the leave remains approved.',
      );
    } catch (error) {
      setActionError(
        describeApiError(
          error,
          decision === 'approve'
            ? 'The cancellation could not be approved.'
            : 'The cancellation could not be rejected.',
        ),
      );
    } finally {
      setBusy(null);
    }
  };

  const cancelRequest = async () => {
    if (!request || busy !== null) {
      return;
    }
    const parsed = leaveRequestCancelInputSchema.safeParse({ reason: cancelReason });
    if (!parsed.success) {
      setCancelReasonError(
        parsed.error.issues[0]?.message ?? 'Enter a cancellation reason of at least 5 characters.',
      );
      return;
    }
    setCancelReasonError(undefined);
    setBusy('cancel');
    setActionError(null);
    try {
      const useSelfEndpoint = mode === 'self' || !canMgmtCancel;
      const input: LeaveRequestCancelInput = parsed.data;
      const result = useSelfEndpoint
        ? await cancelMyLeaveRequest(request.id, input)
        : await cancelLeaveRequest(request.id, input);
      const message =
        result.request.status === 'CANCELLED'
          ? 'Leave cancelled.'
          : 'Cancellation requested; the leave remains approved until a reviewer decides.';
      applyResult({ request: result.request }, message);
    } catch (error) {
      setActionError(describeApiError(error, 'The leave request could not be cancelled.'));
    } finally {
      setBusy(null);
    }
  };

  const historyBackTo = mode === 'management' ? '/leave/inbox' : '/leave/requests';
  const historyBackLabel = mode === 'management' ? 'Leave inbox' : 'My requests';

  if (request === null && mode === 'management' && resource.status === 'loading') {
    return (
      <div className="space-y-6">
        <LeavePageHeader
          eyebrow="Leave request"
          title="Loading request…"
          description="Fetching the request, its calculation snapshot, and attendance context."
          backTo={historyBackTo}
          backLabel={historyBackLabel}
        />
        <LoadingPanel label="Loading leave request" />
      </div>
    );
  }

  if (request === null && resource.status === 'loading') {
    return (
      <div className="space-y-6">
        <LeavePageHeader
          eyebrow="My leave request"
          title="Loading request…"
          description="Fetching the request, its calculation snapshot, and attendance context."
          backTo={historyBackTo}
          backLabel={historyBackLabel}
        />
        <LoadingPanel label="Loading leave request" />
      </div>
    );
  }

  if (request === null && resource.status === 'error') {
    return (
      <div className="space-y-6">
        <LeavePageHeader
          eyebrow="Leave request"
          title="Leave request unavailable"
          description="The request could not be loaded for the active organization."
          backTo={historyBackTo}
          backLabel={historyBackLabel}
        />
        <ErrorPanel
          title="This leave request could not be loaded"
          message={describeApiError(
            resource.error,
            'The request may have been removed or belongs to another organization.',
          )}
          onRetry={resource.reload}
        />
      </div>
    );
  }

  if (request === null) {
    return (
      <div className="space-y-6">
        <LeavePageHeader
          eyebrow="Leave request"
          title="Leave request unavailable"
          description="The request could not be loaded for the active organization."
          backTo={historyBackTo}
          backLabel={historyBackLabel}
        />
        <ErrorPanel
          title="This leave request could not be loaded"
          message="Your role cannot view this request, or self-service leave requires a linked employee profile."
        />
      </div>
    );
  }

  const canSubmitDraft =
    request.status === 'DRAFT' &&
    ((mode === 'management' && canMgmtCreate) ||
      (canSelfRequest && (mode === 'self' || request.createdBy?.id === user?.id)));
  const canDecidePending = request.status === 'PENDING' && mode === 'management' && canMgmtApprove;
  const canReviewCancellation =
    request.status === 'APPROVED' &&
    request.cancellationStatus === 'PENDING' &&
    mode === 'management' &&
    canMgmtApprove;
  const cancellationPending =
    request.status === 'APPROVED' && request.cancellationStatus === 'PENDING';

  const canCancel =
    !cancellationPending &&
    (request.status === 'DRAFT' || request.status === 'PENDING' || request.status === 'APPROVED') &&
    ((mode === 'management' && canMgmtCancel) ||
      (canSelfRequest && (mode === 'self' || request.createdBy?.id === user?.id)));
  const cancelNeedsApproval = request.calculation.policy?.requiresCancellationApproval ?? true;
  const cancellationLabel =
    request.status === 'APPROVED' && cancelNeedsApproval
      ? 'Request cancellation'
      : request.status === 'APPROVED'
        ? 'Cancel approved leave'
        : 'Cancel request';
  const hasActionPanel = canSubmitDraft || canDecidePending || canReviewCancellation || canCancel;
  const policySource = request.policy ?? request.calculation.policy;
  const policy = policySource
    ? {
        name: policySource.name,
        annualEntitlementDays: policySource.annualEntitlementDays,
        allowNegativeBalance: request.calculation.policy?.allowNegativeBalance ?? false,
        requiresCancellationApproval:
          request.calculation.policy?.requiresCancellationApproval ?? true,
      }
    : null;

  return (
    <div className="space-y-6">
      <LeavePageHeader
        eyebrow="Leave request"
        title={`${request.leaveType.name} · ${request.employee.firstName} ${request.employee.lastName}`}
        description="A single view of the request, its immutable calculation snapshot, approval trail, and attendance conflicts."
        backTo={historyBackTo}
        backLabel={historyBackLabel}
        meta={
          <>
            <LeaveRequestStatusBadge status={request.status} />
            {request.cancellationStatus ? (
              <LeaveCancellationStatusBadge status={request.cancellationStatus} />
            ) : null}
            <Badge tone="neutral">{timezone}</Badge>
          </>
        }
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(300px,0.75fr)]">
        <section className="border border-ink-900/15 bg-bone-50/70 p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-mono text-[8px] uppercase tracking-[0.18em] text-clay-600">
                Request summary
              </p>
              <h3 className="mt-2 font-display text-[28px] leading-tight tracking-[-0.03em] text-ink-950">
                {request.employee.firstName} {request.employee.lastName}
              </h3>
              <p className="mt-1 font-mono text-[8px] uppercase tracking-[0.08em] text-ink-500">
                {request.employee.employeeNumber} · {request.employee.department.name}
              </p>
            </div>
            <div className="text-right">
              <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-500">
                Calculated days
              </p>
              <p className="mt-1 font-display text-[32px] leading-none tracking-[-0.03em] text-ink-950">
                {formatDays(request.totalDays)}
              </p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Badge tone="outline">{request.leaveType.name}</Badge>
            <span className="font-mono text-[8px] uppercase tracking-[0.1em] text-ink-400">
              {request.leaveType.code}
            </span>
            {request.leaveType.isPaid ? (
              <Badge tone="sage">Paid</Badge>
            ) : (
              <Badge tone="neutral">Unpaid</Badge>
            )}
            {request.isHalfDay && request.halfDayPeriod ? (
              <Badge tone="brass">{halfDayPeriodLabel(request.halfDayPeriod)} half day</Badge>
            ) : null}
            {request.attendanceConflicts.length > 0 ? (
              <Badge tone="danger">
                {request.attendanceConflicts.length}{' '}
                {request.attendanceConflicts.length === 1
                  ? 'attendance conflict'
                  : 'attendance conflicts'}
              </Badge>
            ) : null}
          </div>

          <dl className="mt-5 grid gap-3 border-t border-ink-900/10 pt-4 sm:grid-cols-2">
            <SummaryItem
              label="Dates"
              value={
                request.startDate === request.endDate
                  ? formatIsoDate(request.startDate)
                  : `${formatIsoDate(request.startDate)} – ${formatIsoDate(request.endDate)}`
              }
            />
            <SummaryItem label="Leave year" value={request.calculation.leaveYear} />
            <SummaryItem
              label="Employee status"
              value={request.employee.status.replace('_', ' ').toLowerCase()}
            />
            <SummaryItem
              label="Submitted"
              value={
                request.submittedAt
                  ? formatDateTimeInTimeZone(request.submittedAt, timezone)
                  : 'Not submitted yet'
              }
            />
            <div className="sm:col-span-2">
              <dt className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-400">
                Reason
              </dt>
              <dd className="mt-1.5 whitespace-pre-wrap text-[11px] leading-6 text-ink-800">
                {request.reason}
              </dd>
            </div>
            {request.reviewedAt ? (
              <div className="sm:col-span-2">
                <dt className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-400">
                  Reviewer note
                </dt>
                <dd className="mt-1.5 text-[11px] leading-6 text-ink-700">
                  {request.reviewNote ?? 'No note provided.'}
                </dd>
              </div>
            ) : null}
            {request.cancellationStatus || request.cancellationReason ? (
              <div className="sm:col-span-2 border-t border-ink-900/10 pt-3">
                <dt className="flex flex-wrap items-center gap-2 font-mono text-[8px] uppercase tracking-[0.12em] text-ink-400">
                  Cancellation
                  {request.cancellationStatus ? (
                    <LeaveCancellationStatusBadge status={request.cancellationStatus} />
                  ) : null}
                </dt>
                <dd className="mt-1.5 text-[11px] leading-6 text-ink-700">
                  {request.cancellationReason ?? 'No cancellation reason recorded.'}
                </dd>
              </div>
            ) : null}
          </dl>
        </section>

        <section className="border border-ink-900/15 bg-bone-200/30 p-5 sm:p-6">
          <p className="font-mono text-[8px] uppercase tracking-[0.18em] text-clay-600">Status</p>
          <div className="mt-3 space-y-3">
            <StatusLine
              label="Request"
              badge={<LeaveRequestStatusBadge status={request.status} />}
            />
            <StatusLine
              label="Cancellation"
              badge={
                request.cancellationStatus ? (
                  <LeaveCancellationStatusBadge status={request.cancellationStatus} />
                ) : (
                  <span className="text-[10px] text-ink-500">Not requested</span>
                )
              }
            />
            <StatusLine
              label="Attendance sync"
              badge={
                request.attendanceConflicts.length > 0 ? (
                  <Badge tone="danger">Conflicts flagged</Badge>
                ) : request.status === 'APPROVED' ? (
                  <Badge tone="sage">Synced</Badge>
                ) : (
                  <Badge tone="outline">Pending approval</Badge>
                )
              }
            />
          </div>
          <p className="mt-4 border-t border-ink-900/10 pt-3 text-[10px] leading-5 text-ink-600">
            Statuses move through explicit transitions only. Decisions and cancellations are
            recorded in the organization audit trail with the reviewer identity and timestamp.
          </p>
        </section>
      </div>

      {hasActionPanel ? (
        <section className="space-y-4 border border-ink-900/20 bg-bone-200/35 p-5 sm:p-6">
          <div>
            <p className="font-mono text-[8px] uppercase tracking-[0.18em] text-clay-600">
              Actions
            </p>
            <h3 className="mt-2 font-display text-[26px] leading-tight tracking-[-0.025em] text-ink-950">
              {canSubmitDraft
                ? 'Submit this draft'
                : canReviewCancellation
                  ? 'Review cancellation request'
                  : canDecidePending
                    ? 'Approve or reject this request'
                    : 'Manage cancellation'}
            </h3>
          </div>

          {actionError ? <FormAlert message={actionError} /> : null}

          {canSubmitDraft ? (
            <div className="flex flex-wrap items-center gap-3">
              <Button
                size="sm"
                disabled={busy !== null}
                onClick={() => {
                  void submitDraft();
                }}
              >
                {busy === 'submit' ? 'Submitting…' : 'Submit request'}
              </Button>
              <p className="text-[10px] leading-5 text-ink-500">
                Submission recalculates the leave days from current schedules, holidays, and policy
                rules before checking balance and overlap.
              </p>
            </div>
          ) : null}

          {canDecidePending || canReviewCancellation ? (
            <div className="space-y-3 border-t border-ink-900/10 pt-4">
              <label
                htmlFor="leave-review-note"
                className="text-[11px] font-semibold tracking-[-0.005em] text-ink-800"
              >
                {canReviewCancellation ? 'Cancellation review note' : 'Review note'} (optional)
              </label>
              <textarea
                id="leave-review-note"
                value={reviewNote}
                onChange={(event) => setReviewNote(event.target.value)}
                rows={2}
                maxLength={1000}
                placeholder="Add context for the employee and audit trail"
                aria-invalid={decisionError ? true : undefined}
                aria-describedby={decisionError ? 'leave-review-note-error' : undefined}
                className={`w-full border bg-bone-50 px-3 py-2.5 text-[12px] text-ink-900 transition-colors placeholder:text-ink-400 hover:border-ink-900/35 focus:border-ink-900 ${
                  decisionError ? 'border-clay-500' : 'border-ink-900/20'
                }`}
              />
              {decisionError ? (
                <p
                  id="leave-review-note-error"
                  role="alert"
                  className="text-[10px] leading-4 text-clay-600"
                >
                  {decisionError}
                </p>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  disabled={busy !== null}
                  onClick={() => {
                    if (canReviewCancellation) {
                      void decideCancellation('approve');
                    } else {
                      void decideRequest('approve');
                    }
                  }}
                >
                  {busy === 'approve' || busy === 'cancellation-approve'
                    ? 'Approving…'
                    : canReviewCancellation
                      ? 'Approve cancellation'
                      : 'Approve request'}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  className="border-clay-500/40 text-clay-700 hover:border-clay-600"
                  disabled={busy !== null}
                  onClick={() => {
                    if (canReviewCancellation) {
                      void decideCancellation('reject');
                    } else {
                      void decideRequest('reject');
                    }
                  }}
                >
                  {busy === 'reject' || busy === 'cancellation-reject'
                    ? 'Rejecting…'
                    : canReviewCancellation
                      ? 'Reject cancellation'
                      : 'Reject request'}
                </Button>
              </div>
              {!canReviewCancellation ? (
                <p className="text-[10px] leading-5 text-ink-500">
                  Approval records leave usage in the ledger and creates ON_LEAVE attendance rows
                  only where no attendance record exists. You cannot approve or review your own
                  request.
                </p>
              ) : (
                <p className="text-[10px] leading-5 text-ink-500">
                  Approving a cancellation creates a compensating reversal in the ledger, preserves
                  attendance rows with corrections, and removes only untouched auto-created ON_LEAVE
                  rows.
                </p>
              )}
            </div>
          ) : null}

          {canCancel ? (
            <div className="space-y-3 border-t border-ink-900/10 pt-4">
              <label
                htmlFor="leave-cancel-reason"
                className="text-[11px] font-semibold tracking-[-0.005em] text-ink-800"
              >
                Cancellation reason
              </label>
              <textarea
                id="leave-cancel-reason"
                value={cancelReason}
                onChange={(event) => setCancelReason(event.target.value)}
                rows={2}
                maxLength={1000}
                placeholder="Explain why this leave should be cancelled (at least 5 characters)"
                aria-invalid={cancelReasonError ? true : undefined}
                aria-describedby={cancelReasonError ? 'leave-cancel-reason-error' : undefined}
                className={`w-full border bg-bone-50 px-3 py-2.5 text-[12px] text-ink-900 transition-colors placeholder:text-ink-400 hover:border-ink-900/35 focus:border-ink-900 ${
                  cancelReasonError ? 'border-clay-500' : 'border-ink-900/20'
                }`}
              />
              {cancelReasonError ? (
                <p
                  id="leave-cancel-reason-error"
                  role="alert"
                  className="text-[10px] leading-4 text-clay-600"
                >
                  {cancelReasonError}
                </p>
              ) : null}
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  size="sm"
                  variant="secondary"
                  className="border-clay-500/40 text-clay-700 hover:border-clay-600"
                  disabled={busy !== null}
                  onClick={() => {
                    void cancelRequest();
                  }}
                >
                  {busy === 'cancel' ? 'Working…' : cancellationLabel}
                </Button>
                <p className="max-w-xl text-[10px] leading-5 text-ink-500">
                  {request.status === 'APPROVED'
                    ? cancelNeedsApproval
                      ? 'The assigned policy requires approval for cancelling approved leave. The request stays approved until a reviewer decides.'
                      : 'The assigned policy allows direct cancellation. Approval reverses the ledger usage and removes untouched ON_LEAVE attendance rows.'
                    : request.status === 'PENDING'
                      ? 'Cancelling a pending request releases its reserved pending days immediately.'
                      : 'Cancelling a draft closes the request.'}
                </p>
              </div>
            </div>
          ) : null}
        </section>
      ) : request.status === 'CANCELLED' || request.status === 'REJECTED' ? (
        <div className="border border-ink-900/15 bg-bone-200/30 px-4 py-3.5 text-[10px] leading-5 text-ink-600">
          This request is final and no further actions are available. Its history remains in the
          audit trail.
        </div>
      ) : null}

      <section className="space-y-4">
        <div>
          <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
            Calculation snapshot
          </p>
          <h3 className="mt-1.5 font-display text-[24px] leading-tight tracking-[-0.02em] text-ink-950">
            Leave days at submission
          </h3>
        </div>
        <LeaveCalculationCard calculation={request.calculation} />
      </section>

      {policy ? (
        <section className="border border-ink-900/15 bg-bone-50/60 p-5 sm:p-6">
          <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
            Policy snapshot
          </p>
          <h3 className="mt-2 font-display text-[24px] leading-tight tracking-[-0.02em] text-ink-950">
            {policy.name}
          </h3>
          <dl className="mt-4 grid gap-3 border-t border-ink-900/10 pt-4 sm:grid-cols-3">
            <SummaryItem
              label="Annual entitlement"
              value={formatDays(policy.annualEntitlementDays)}
            />
            <SummaryItem
              label="Negative balance"
              value={policy.allowNegativeBalance ? 'Allowed' : 'Not allowed'}
            />
            <SummaryItem
              label="Cancellation approval"
              value={policy.requiresCancellationApproval ? 'Required' : 'Not required'}
            />
          </dl>
        </section>
      ) : null}

      <section className="border border-ink-900/15 bg-bone-50/60 p-5 sm:p-6">
        <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">
          Attendance integration
        </p>
        <h3 className="mt-2 font-display text-[24px] leading-tight tracking-[-0.02em] text-ink-950">
          Existing records and conflicts
        </h3>
        {request.attendanceConflicts.length === 0 ? (
          <p className="mt-3 max-w-3xl text-[10px] leading-5 text-ink-600">
            No attendance conflicts were flagged. Approval creates ON_LEAVE attendance rows only for
            working dates without an existing record. Existing check-ins, check-outs, and
            corrections are never overwritten.
          </p>
        ) : (
          <>
            <p className="mt-3 max-w-3xl text-[10px] leading-5 text-ink-600">
              These working dates already have attendance records that will not be overwritten.
              Review the records separately; approval leaves them untouched and keeps the conflict
              flag visible.
            </p>
            <ul className="mt-4 divide-y divide-ink-900/10 border border-ink-900/15">
              {request.attendanceConflicts.map((conflict) => (
                <li
                  key={`${conflict.attendanceRecordId}:${conflict.date}`}
                  className="flex flex-col gap-2 bg-bone-50/50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="font-mono text-[10px] font-semibold text-ink-900">
                      {formatIsoDate(conflict.date)}
                    </p>
                    <p className="mt-1 font-mono text-[8px] uppercase tracking-[0.08em] text-ink-500">
                      Record {conflict.attendanceRecordId.slice(0, 8)} · status{' '}
                      {conflict.status.toLowerCase()}
                    </p>
                  </div>
                  <div className="text-left sm:text-right">
                    <p className="font-mono text-[8px] uppercase tracking-[0.08em] text-ink-400">
                      Check in / out
                    </p>
                    <p className="mt-1 font-mono text-[9px] text-ink-700">
                      {conflict.checkInAt
                        ? formatDateTimeInTimeZone(conflict.checkInAt, timezone)
                        : 'No check-in'}{' '}
                      ·{' '}
                      {conflict.checkOutAt
                        ? formatDateTimeInTimeZone(conflict.checkOutAt, timezone)
                        : 'No check-out'}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className="border border-ink-900/15 bg-bone-50/60 p-5 sm:p-6">
        <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-clay-600">History</p>
        <h3 className="mt-2 font-display text-[24px] leading-tight tracking-[-0.02em] text-ink-950">
          Request and reviewer trail
        </h3>
        <ol className="mt-4 space-y-3 border-l border-ink-900/15 pl-4">
          <HistoryEntry
            label="Created"
            actor={actorName(request.createdBy)}
            at={formatDateTimeInTimeZone(request.createdAt, timezone)}
          />
          {request.submittedAt ? (
            <HistoryEntry
              label="Submitted"
              actor={actorName(request.submittedBy)}
              at={formatDateTimeInTimeZone(request.submittedAt, timezone)}
            />
          ) : null}
          {request.reviewedAt ? (
            <HistoryEntry
              label="Review decision"
              actor={actorName(request.reviewedBy)}
              at={formatDateTimeInTimeZone(request.reviewedAt, timezone)}
              note={request.reviewNote}
            />
          ) : null}
          {request.cancellationRequestedAt ? (
            <HistoryEntry
              label="Cancellation requested"
              actor={actorName(request.cancellationRequestedBy)}
              at={formatDateTimeInTimeZone(request.cancellationRequestedAt, timezone)}
              note={request.cancellationReason}
            />
          ) : null}
          {request.cancellationReviewedAt ? (
            <HistoryEntry
              label="Cancellation review"
              actor={actorName(request.cancellationReviewedBy)}
              at={formatDateTimeInTimeZone(request.cancellationReviewedAt, timezone)}
              note={request.cancellationReviewNote}
            />
          ) : null}
          {request.cancelledAt ? (
            <HistoryEntry
              label="Cancelled"
              actor="Request lifecycle"
              at={formatDateTimeInTimeZone(request.cancelledAt, timezone)}
            />
          ) : null}
        </ol>
        <div className="mt-4 border-t border-ink-900/10 pt-3">
          <Link
            to={historyBackTo}
            className="font-mono text-[8px] uppercase tracking-[0.12em] text-clay-600 hover:text-ink-900"
          >
            {mode === 'management' ? 'Open leave inbox' : 'Open my requests'}
          </Link>
          {request.submittedAt ? (
            <span className="ml-3 font-mono text-[8px] uppercase tracking-[0.12em] text-ink-400">
              Request ID {request.id.slice(0, 8)}
            </span>
          ) : null}
        </div>
      </section>
    </div>
  );
}

function actorName(actor: LeaveRequest['createdBy']): string {
  if (!actor) {
    return 'System';
  }

  return `${actor.firstName} ${actor.lastName} (${actor.email})`;
}

function SummaryItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-400">{label}</dt>
      <dd className="mt-1 text-[11px] font-semibold capitalize text-ink-800">{value}</dd>
    </div>
  );
}

function StatusLine({ label, badge }: { label: string; badge: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-ink-900/10 pb-2 last:border-b-0 last:pb-0">
      <span className="font-mono text-[8px] uppercase tracking-[0.1em] text-ink-500">{label}</span>
      {badge}
    </div>
  );
}

function HistoryEntry({
  label,
  actor,
  at,
  note,
}: {
  label: string;
  actor: string;
  at: string;
  note?: string | null;
}) {
  return (
    <li className="relative">
      <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full border border-ink-900/20 bg-bone-50" />
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-[11px] font-semibold text-ink-900">{label}</p>
        <p className="font-mono text-[8px] uppercase tracking-[0.08em] text-ink-500">{at}</p>
      </div>
      <p className="mt-1 text-[10px] leading-5 text-ink-600">{actor}</p>
      {note ? (
        <p className="mt-1 border-l-2 border-ink-900/10 pl-2.5 text-[10px] leading-5 text-ink-700">
          {note}
        </p>
      ) : null}
    </li>
  );
}
