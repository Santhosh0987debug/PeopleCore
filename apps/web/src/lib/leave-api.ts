import {
  leaveBalanceAdjustmentDataSchema,
  leaveBalanceListDataSchema,
  leaveBalanceTransactionListDataSchema,
  leaveDepartmentReportDataSchema,
  leaveEmployeeListDataSchema,
  leaveEmployeeReportDataSchema,
  leavePendingReportDataSchema,
  leavePolicyAssignmentDetailDataSchema,
  leavePolicyAssignmentListDataSchema,
  leavePolicyDetailDataSchema,
  leavePolicyListDataSchema,
  leaveRequestDetailDataSchema,
  leaveRequestListDataSchema,
  leaveRequestPreviewDataSchema,
  leaveTypeDetailDataSchema,
  leaveTypeListDataSchema,
  leaveUtilizationReportDataSchema,
  type LeaveBalanceAdjustmentData,
  type LeaveBalanceAdjustmentInput,
  type LeaveBalanceListData,
  type LeaveBalanceQuery,
  type LeaveBalanceTransactionListData,
  type LeaveBalanceTransactionQuery,
  type LeaveDepartmentReportData,
  type LeaveEmployeeListData,
  type LeaveEmployeeListQuery,
  type LeaveEmployeeReportData,
  type LeavePendingReportData,
  type LeavePolicyAssignmentCreateInput,
  type LeavePolicyAssignmentDetailData,
  type LeavePolicyAssignmentEndInput,
  type LeavePolicyAssignmentListData,
  type LeavePolicyAssignmentListQuery,
  type LeavePolicyCreateInput,
  type LeavePolicyDetailData,
  type LeavePolicyListData,
  type LeavePolicyStatusInput,
  type LeavePolicyUpdateInput,
  type LeaveReportQuery,
  type LeaveRequestCancelInput,
  type LeaveRequestCreateInput,
  type LeaveRequestDecisionInput,
  type LeaveRequestDetailData,
  type LeaveRequestListData,
  type LeaveRequestListQuery,
  type LeaveRequestPreviewData,
  type LeaveRequestPreviewInput,
  type LeaveSelfRequestListQuery,
  type LeaveTypeCreateInput,
  type LeaveTypeDetailData,
  type LeaveTypeListData,
  type LeaveTypeStatusInput,
  type LeaveTypeUpdateInput,
  type LeaveUtilizationReportData,
} from '@peoplecore/shared';
import { apiRequest } from './api';

type QueryValue = string | number | boolean | undefined;

function queryString(query: object): string {
  const params = new URLSearchParams();

  for (const [key, value] of Object.entries(query) as [string, QueryValue][]) {
    if (value !== undefined && value !== '') {
      params.set(key, String(value));
    }
  }

  const serialized = params.toString();
  return serialized ? `?${serialized}` : '';
}

function signalOptions(signal: AbortSignal | undefined): { signal?: AbortSignal } {
  return signal ? { signal } : {};
}

const base = '/api/organizations/current/leave';
const management = base;

// Self-service ---------------------------------------------------------------

export function fetchMyLeaveBalances(
  query: LeaveBalanceQuery = {},
  signal?: AbortSignal,
): Promise<LeaveBalanceListData> {
  return apiRequest(`${base}/me/balances${queryString(query)}`, leaveBalanceListDataSchema, {
    ...signalOptions(signal),
  });
}

export function fetchMyLeaveTransactions(
  query: Partial<LeaveBalanceTransactionQuery> = {},
  signal?: AbortSignal,
): Promise<LeaveBalanceTransactionListData> {
  return apiRequest(
    `${base}/me/transactions${queryString(query)}`,
    leaveBalanceTransactionListDataSchema,
    { ...signalOptions(signal) },
  );
}

export function fetchMyLeaveRequests(
  query: Partial<LeaveSelfRequestListQuery> = {},
  signal?: AbortSignal,
): Promise<LeaveRequestListData> {
  return apiRequest(`${base}/me/requests${queryString(query)}`, leaveRequestListDataSchema, {
    ...signalOptions(signal),
  });
}

export function previewMyLeaveRequest(
  input: LeaveRequestPreviewInput,
  signal?: AbortSignal,
): Promise<LeaveRequestPreviewData> {
  return apiRequest(`${base}/me/requests/preview`, leaveRequestPreviewDataSchema, {
    method: 'POST',
    body: input,
    ...signalOptions(signal),
  });
}

export function createMyLeaveRequest(
  input: LeaveRequestCreateInput,
): Promise<LeaveRequestDetailData> {
  return apiRequest(`${base}/me/requests`, leaveRequestDetailDataSchema, {
    method: 'POST',
    body: input,
  });
}

export function fetchMyLeaveRequest(
  requestId: string,
  signal?: AbortSignal,
): Promise<LeaveRequestDetailData> {
  return apiRequest(
    `${base}/me/requests/${encodeURIComponent(requestId)}`,
    leaveRequestDetailDataSchema,
    { ...signalOptions(signal) },
  );
}

export function submitMyLeaveRequest(requestId: string): Promise<LeaveRequestDetailData> {
  return apiRequest(
    `${base}/me/requests/${encodeURIComponent(requestId)}/submit`,
    leaveRequestDetailDataSchema,
    { method: 'POST', body: {} },
  );
}

export function cancelMyLeaveRequest(
  requestId: string,
  input: LeaveRequestCancelInput,
): Promise<LeaveRequestDetailData> {
  return apiRequest(
    `${base}/me/requests/${encodeURIComponent(requestId)}/cancel`,
    leaveRequestDetailDataSchema,
    { method: 'POST', body: input },
  );
}

// Configuration --------------------------------------------------------------

export function fetchLeaveEmployees(
  query: Partial<LeaveEmployeeListQuery> = {},
  signal?: AbortSignal,
): Promise<LeaveEmployeeListData> {
  return apiRequest(`${base}/employees${queryString(query)}`, leaveEmployeeListDataSchema, {
    ...signalOptions(signal),
  });
}

export function fetchLeaveTypes(signal?: AbortSignal): Promise<LeaveTypeListData> {
  return apiRequest(`${base}/types`, leaveTypeListDataSchema, { ...signalOptions(signal) });
}

export function fetchLeaveType(
  leaveTypeId: string,
  signal?: AbortSignal,
): Promise<LeaveTypeDetailData> {
  return apiRequest(`${base}/types/${encodeURIComponent(leaveTypeId)}`, leaveTypeDetailDataSchema, {
    ...signalOptions(signal),
  });
}

export function createLeaveType(input: LeaveTypeCreateInput): Promise<LeaveTypeDetailData> {
  return apiRequest(`${base}/types`, leaveTypeDetailDataSchema, {
    method: 'POST',
    body: input,
  });
}

export function updateLeaveType(
  leaveTypeId: string,
  input: LeaveTypeUpdateInput,
): Promise<LeaveTypeDetailData> {
  return apiRequest(`${base}/types/${encodeURIComponent(leaveTypeId)}`, leaveTypeDetailDataSchema, {
    method: 'PATCH',
    body: input,
  });
}

export function setLeaveTypeStatus(
  leaveTypeId: string,
  input: LeaveTypeStatusInput,
): Promise<LeaveTypeDetailData> {
  return apiRequest(
    `${base}/types/${encodeURIComponent(leaveTypeId)}/status`,
    leaveTypeDetailDataSchema,
    { method: 'PATCH', body: input },
  );
}

export function fetchLeavePolicies(signal?: AbortSignal): Promise<LeavePolicyListData> {
  return apiRequest(`${base}/policies`, leavePolicyListDataSchema, {
    ...signalOptions(signal),
  });
}

export function fetchLeavePolicy(
  policyId: string,
  signal?: AbortSignal,
): Promise<LeavePolicyDetailData> {
  return apiRequest(
    `${base}/policies/${encodeURIComponent(policyId)}`,
    leavePolicyDetailDataSchema,
    { ...signalOptions(signal) },
  );
}

export function createLeavePolicy(input: LeavePolicyCreateInput): Promise<LeavePolicyDetailData> {
  return apiRequest(`${base}/policies`, leavePolicyDetailDataSchema, {
    method: 'POST',
    body: input,
  });
}

export function updateLeavePolicy(
  policyId: string,
  input: LeavePolicyUpdateInput,
): Promise<LeavePolicyDetailData> {
  return apiRequest(
    `${base}/policies/${encodeURIComponent(policyId)}`,
    leavePolicyDetailDataSchema,
    { method: 'PATCH', body: input },
  );
}

export function setLeavePolicyStatus(
  policyId: string,
  input: LeavePolicyStatusInput,
): Promise<LeavePolicyDetailData> {
  return apiRequest(
    `${base}/policies/${encodeURIComponent(policyId)}/status`,
    leavePolicyDetailDataSchema,
    { method: 'PATCH', body: input },
  );
}

export function assignLeavePolicy(
  policyId: string,
  input: LeavePolicyAssignmentCreateInput,
): Promise<LeavePolicyAssignmentDetailData> {
  return apiRequest(
    `${base}/policies/${encodeURIComponent(policyId)}/assignments`,
    leavePolicyAssignmentDetailDataSchema,
    { method: 'POST', body: input },
  );
}

export function fetchLeavePolicyAssignments(
  query: Partial<LeavePolicyAssignmentListQuery> = { includeEnded: false },
  signal?: AbortSignal,
): Promise<LeavePolicyAssignmentListData> {
  return apiRequest(
    `${base}/assignments${queryString(query)}`,
    leavePolicyAssignmentListDataSchema,
    { ...signalOptions(signal) },
  );
}

export function endLeavePolicyAssignment(
  assignmentId: string,
  input: LeavePolicyAssignmentEndInput,
): Promise<LeavePolicyAssignmentDetailData> {
  return apiRequest(
    `${base}/assignments/${encodeURIComponent(assignmentId)}/end`,
    leavePolicyAssignmentDetailDataSchema,
    { method: 'PATCH', body: input },
  );
}

// Management balances --------------------------------------------------------

export function adjustLeaveBalance(
  input: LeaveBalanceAdjustmentInput,
): Promise<LeaveBalanceAdjustmentData> {
  return apiRequest(`${base}/balances/adjustments`, leaveBalanceAdjustmentDataSchema, {
    method: 'POST',
    body: input,
  });
}

export function fetchEmployeeLeaveBalances(
  employeeId: string,
  query: LeaveBalanceQuery = {},
  signal?: AbortSignal,
): Promise<LeaveBalanceListData> {
  return apiRequest(
    `${base}/balances/${encodeURIComponent(employeeId)}${queryString(query)}`,
    leaveBalanceListDataSchema,
    { ...signalOptions(signal) },
  );
}

export function fetchEmployeeLeaveTransactions(
  employeeId: string,
  query: Partial<LeaveBalanceTransactionQuery> = {},
  signal?: AbortSignal,
): Promise<LeaveBalanceTransactionListData> {
  return apiRequest(
    `${base}/balances/${encodeURIComponent(employeeId)}/transactions${queryString(query)}`,
    leaveBalanceTransactionListDataSchema,
    { ...signalOptions(signal) },
  );
}

// Management requests --------------------------------------------------------

export function fetchLeaveRequests(
  query: Partial<LeaveRequestListQuery> = {},
  signal?: AbortSignal,
): Promise<LeaveRequestListData> {
  return apiRequest(`${management}/requests${queryString(query)}`, leaveRequestListDataSchema, {
    ...signalOptions(signal),
  });
}

export function previewLeaveRequest(
  input: LeaveRequestPreviewInput,
  signal?: AbortSignal,
): Promise<LeaveRequestPreviewData> {
  return apiRequest(`${management}/requests/preview`, leaveRequestPreviewDataSchema, {
    method: 'POST',
    body: input,
    ...signalOptions(signal),
  });
}

export function createLeaveRequest(
  input: LeaveRequestCreateInput,
): Promise<LeaveRequestDetailData> {
  return apiRequest(`${management}/requests`, leaveRequestDetailDataSchema, {
    method: 'POST',
    body: input,
  });
}

export function fetchLeaveRequest(
  requestId: string,
  signal?: AbortSignal,
): Promise<LeaveRequestDetailData> {
  return apiRequest(
    `${management}/requests/${encodeURIComponent(requestId)}`,
    leaveRequestDetailDataSchema,
    { ...signalOptions(signal) },
  );
}

export function submitLeaveRequest(requestId: string): Promise<LeaveRequestDetailData> {
  return apiRequest(
    `${management}/requests/${encodeURIComponent(requestId)}/submit`,
    leaveRequestDetailDataSchema,
    { method: 'POST', body: {} },
  );
}

export function approveLeaveRequest(
  requestId: string,
  input: LeaveRequestDecisionInput,
): Promise<LeaveRequestDetailData> {
  return apiRequest(
    `${management}/requests/${encodeURIComponent(requestId)}/approve`,
    leaveRequestDetailDataSchema,
    { method: 'POST', body: input },
  );
}

export function rejectLeaveRequest(
  requestId: string,
  input: LeaveRequestDecisionInput,
): Promise<LeaveRequestDetailData> {
  return apiRequest(
    `${management}/requests/${encodeURIComponent(requestId)}/reject`,
    leaveRequestDetailDataSchema,
    { method: 'POST', body: input },
  );
}

export function cancelLeaveRequest(
  requestId: string,
  input: LeaveRequestCancelInput,
): Promise<LeaveRequestDetailData> {
  return apiRequest(
    `${management}/requests/${encodeURIComponent(requestId)}/cancel`,
    leaveRequestDetailDataSchema,
    { method: 'POST', body: input },
  );
}

export function approveLeaveCancellation(
  requestId: string,
  input: LeaveRequestDecisionInput,
): Promise<LeaveRequestDetailData> {
  return apiRequest(
    `${management}/requests/${encodeURIComponent(requestId)}/cancellation/approve`,
    leaveRequestDetailDataSchema,
    { method: 'POST', body: input },
  );
}

export function rejectLeaveCancellation(
  requestId: string,
  input: LeaveRequestDecisionInput,
): Promise<LeaveRequestDetailData> {
  return apiRequest(
    `${management}/requests/${encodeURIComponent(requestId)}/cancellation/reject`,
    leaveRequestDetailDataSchema,
    { method: 'POST', body: input },
  );
}

// Reports --------------------------------------------------------------------

export function fetchLeaveEmployeeReport(
  query: LeaveReportQuery,
  signal?: AbortSignal,
): Promise<LeaveEmployeeReportData> {
  return apiRequest(
    `${base}/reports/employees${queryString(query)}`,
    leaveEmployeeReportDataSchema,
    {
      ...signalOptions(signal),
    },
  );
}

export function fetchLeaveDepartmentReport(
  query: LeaveReportQuery,
  signal?: AbortSignal,
): Promise<LeaveDepartmentReportData> {
  return apiRequest(
    `${base}/reports/departments${queryString(query)}`,
    leaveDepartmentReportDataSchema,
    { ...signalOptions(signal) },
  );
}

export function fetchLeaveUtilizationReport(
  query: LeaveReportQuery,
  signal?: AbortSignal,
): Promise<LeaveUtilizationReportData> {
  return apiRequest(
    `${base}/reports/utilization${queryString(query)}`,
    leaveUtilizationReportDataSchema,
    { ...signalOptions(signal) },
  );
}

export function fetchLeavePendingReport(signal?: AbortSignal): Promise<LeavePendingReportData> {
  return apiRequest(`${base}/reports/pending`, leavePendingReportDataSchema, {
    ...signalOptions(signal),
  });
}
