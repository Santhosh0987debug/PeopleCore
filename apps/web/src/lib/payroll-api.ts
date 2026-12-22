import {
  apiFailureEnvelopeSchema,
  employeeCompensationDetailDataSchema,
  employeeCompensationListDataSchema,
  payrollComponentsReportDataSchema,
  payrollComparisonReportDataSchema,
  payrollDepartmentReportDataSchema,
  payrollEmployeeListDataSchema,
  payrollEmployeeReportDataSchema,
  payrollPaymentReportDataSchema,
  payrollPeriodDetailDataSchema,
  payrollPeriodListDataSchema,
  payrollPolicyDataSchema,
  payrollPreviewDataSchema,
  payrollRunCreateDataSchema,
  payrollRunDetailDataSchema,
  payrollRunListDataSchema,
  payrollSummaryReportDataSchema,
  payslipDetailDataSchema,
  payslipListDataSchema,
  salaryStructureDetailDataSchema,
  salaryStructureListDataSchema,
  type EmployeeCompensationCreateInput,
  type EmployeeCompensationDetailData,
  type EmployeeCompensationEndInput,
  type EmployeeCompensationListData,
  type EmployeeCompensationListQuery,
  type PayrollAdjustmentCreateInput,
  type PayrollAdjustmentReverseInput,
  type PayrollComparisonReportData,
  type PayrollComponentsReportData,
  type PayrollDepartmentReportData,
  type PayrollEmployeeListData,
  type PayrollEmployeeReportData,
  type PayrollPaymentReportData,
  type PayrollPaymentUpdateInput,
  type PayrollPeriodCreateInput,
  type PayrollPeriodDetailData,
  type PayrollPeriodListData,
  type PayrollPolicyData,
  type PayrollPolicyUpdateInput,
  type PayrollPreviewData,
  type PayrollReportQuery,
  type PayrollRunCancelInput,
  type PayrollRunCreateData,
  type PayrollRunCreateInput,
  type PayrollRunDetailData,
  type PayrollRunExclusionInput,
  type PayrollRunListData,
  type PayrollRunListQuery,
  type PayrollRunRejectInput,
  type PayrollRunStatusInput,
  type PayrollSummaryReportData,
  type PayslipDetailData,
  type PayslipListData,
  type PayslipListQuery,
  type SalaryStructureCreateInput,
  type SalaryStructureDetailData,
  type SalaryStructureListData,
  type SalaryStructureStatusInput,
  type SalaryStructureUpdateInput,
} from '@peoplecore/shared';
import { ApiRequestError, apiRequest, apiUrl } from './api';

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

const base = '/api/organizations/current/payroll';

// Policy ----------------------------------------------------------------------

export function fetchPayrollPolicy(signal?: AbortSignal): Promise<PayrollPolicyData> {
  return apiRequest(`${base}/policy`, payrollPolicyDataSchema, { ...signalOptions(signal) });
}

export function updatePayrollPolicy(input: PayrollPolicyUpdateInput): Promise<PayrollPolicyData> {
  return apiRequest(`${base}/policy`, payrollPolicyDataSchema, {
    method: 'PATCH',
    body: input,
  });
}

// Salary structures -----------------------------------------------------------

export function fetchSalaryStructures(signal?: AbortSignal): Promise<SalaryStructureListData> {
  return apiRequest(`${base}/salary-structures`, salaryStructureListDataSchema, {
    ...signalOptions(signal),
  });
}

export function fetchSalaryStructure(
  structureId: string,
  signal?: AbortSignal,
): Promise<SalaryStructureDetailData> {
  return apiRequest(
    `${base}/salary-structures/${encodeURIComponent(structureId)}`,
    salaryStructureDetailDataSchema,
    { ...signalOptions(signal) },
  );
}

export function createSalaryStructure(
  input: SalaryStructureCreateInput,
): Promise<SalaryStructureDetailData> {
  return apiRequest(`${base}/salary-structures`, salaryStructureDetailDataSchema, {
    method: 'POST',
    body: input,
  });
}

export function updateSalaryStructure(
  structureId: string,
  input: SalaryStructureUpdateInput,
): Promise<SalaryStructureDetailData> {
  return apiRequest(
    `${base}/salary-structures/${encodeURIComponent(structureId)}`,
    salaryStructureDetailDataSchema,
    { method: 'PATCH', body: input },
  );
}

export function setSalaryStructureStatus(
  structureId: string,
  input: SalaryStructureStatusInput,
): Promise<SalaryStructureDetailData> {
  return apiRequest(
    `${base}/salary-structures/${encodeURIComponent(structureId)}/status`,
    salaryStructureDetailDataSchema,
    { method: 'PATCH', body: input },
  );
}

// Employee compensation -------------------------------------------------------

export function fetchCompensationEmployees(signal?: AbortSignal): Promise<PayrollEmployeeListData> {
  return apiRequest(`${base}/employee-compensations/options`, payrollEmployeeListDataSchema, {
    ...signalOptions(signal),
  });
}

export function fetchEmployeeCompensations(
  query: Partial<EmployeeCompensationListQuery> = {},
  signal?: AbortSignal,
): Promise<EmployeeCompensationListData> {
  return apiRequest(
    `${base}/employee-compensations${queryString(query)}`,
    employeeCompensationListDataSchema,
    { ...signalOptions(signal) },
  );
}

export function fetchEmployeeCompensation(
  compensationId: string,
  signal?: AbortSignal,
): Promise<EmployeeCompensationDetailData> {
  return apiRequest(
    `${base}/employee-compensations/${encodeURIComponent(compensationId)}`,
    employeeCompensationDetailDataSchema,
    { ...signalOptions(signal) },
  );
}

export function createEmployeeCompensation(
  input: EmployeeCompensationCreateInput,
): Promise<EmployeeCompensationDetailData> {
  return apiRequest(`${base}/employee-compensations`, employeeCompensationDetailDataSchema, {
    method: 'POST',
    body: input,
  });
}

export function endEmployeeCompensation(
  compensationId: string,
  input: EmployeeCompensationEndInput,
): Promise<EmployeeCompensationDetailData> {
  return apiRequest(
    `${base}/employee-compensations/${encodeURIComponent(compensationId)}/end`,
    employeeCompensationDetailDataSchema,
    { method: 'PATCH', body: input },
  );
}

// Periods and runs ------------------------------------------------------------

export function fetchPayrollPeriods(signal?: AbortSignal): Promise<PayrollPeriodListData> {
  return apiRequest(`${base}/periods`, payrollPeriodListDataSchema, { ...signalOptions(signal) });
}

export function createPayrollPeriod(
  input: PayrollPeriodCreateInput,
): Promise<PayrollPeriodDetailData> {
  return apiRequest(`${base}/periods`, payrollPeriodDetailDataSchema, {
    method: 'POST',
    body: input,
  });
}

export function fetchPayrollPeriod(
  periodId: string,
  signal?: AbortSignal,
): Promise<PayrollPeriodDetailData> {
  return apiRequest(
    `${base}/periods/${encodeURIComponent(periodId)}`,
    payrollPeriodDetailDataSchema,
    { ...signalOptions(signal) },
  );
}

export function fetchPayrollRuns(
  query: Partial<PayrollRunListQuery> = {},
  signal?: AbortSignal,
): Promise<PayrollRunListData> {
  return apiRequest(`${base}/runs${queryString(query)}`, payrollRunListDataSchema, {
    ...signalOptions(signal),
  });
}

export function createPayrollRun(input: PayrollRunCreateInput): Promise<PayrollRunCreateData> {
  return apiRequest(`${base}/runs`, payrollRunCreateDataSchema, { method: 'POST', body: input });
}

export function fetchPayrollRun(
  runId: string,
  signal?: AbortSignal,
): Promise<PayrollRunDetailData> {
  return apiRequest(`${base}/runs/${encodeURIComponent(runId)}`, payrollRunDetailDataSchema, {
    ...signalOptions(signal),
  });
}

export function fetchPayrollRunPreview(
  runId: string,
  signal?: AbortSignal,
): Promise<PayrollPreviewData> {
  return apiRequest(`${base}/runs/${encodeURIComponent(runId)}/preview`, payrollPreviewDataSchema, {
    ...signalOptions(signal),
  });
}

export function processPayrollRun(runId: string): Promise<PayrollRunDetailData> {
  return apiRequest(
    `${base}/runs/${encodeURIComponent(runId)}/process`,
    payrollRunDetailDataSchema,
    { method: 'POST', body: {} },
  );
}

export function addPayrollRunExclusion(
  runId: string,
  input: PayrollRunExclusionInput,
): Promise<PayrollRunDetailData> {
  return apiRequest(
    `${base}/runs/${encodeURIComponent(runId)}/exclusions`,
    payrollRunDetailDataSchema,
    { method: 'POST', body: input },
  );
}

export function removePayrollRunExclusion(
  runId: string,
  employeeId: string,
): Promise<PayrollRunDetailData> {
  return apiRequest(
    `${base}/runs/${encodeURIComponent(runId)}/exclusions/${encodeURIComponent(employeeId)}`,
    payrollRunDetailDataSchema,
    { method: 'DELETE' },
  );
}

export function reviewPayrollRun(
  runId: string,
  input: PayrollRunStatusInput,
): Promise<PayrollRunDetailData> {
  return apiRequest(
    `${base}/runs/${encodeURIComponent(runId)}/review`,
    payrollRunDetailDataSchema,
    { method: 'POST', body: input },
  );
}

export function rejectPayrollRun(
  runId: string,
  input: PayrollRunRejectInput,
): Promise<PayrollRunDetailData> {
  return apiRequest(
    `${base}/runs/${encodeURIComponent(runId)}/reject`,
    payrollRunDetailDataSchema,
    { method: 'POST', body: input },
  );
}

export function approvePayrollRun(
  runId: string,
  input: PayrollRunStatusInput,
): Promise<PayrollRunDetailData> {
  return apiRequest(
    `${base}/runs/${encodeURIComponent(runId)}/approve`,
    payrollRunDetailDataSchema,
    { method: 'POST', body: input },
  );
}

export function cancelPayrollRun(
  runId: string,
  input: PayrollRunCancelInput,
): Promise<PayrollRunDetailData> {
  return apiRequest(
    `${base}/runs/${encodeURIComponent(runId)}/cancel`,
    payrollRunDetailDataSchema,
    { method: 'POST', body: input },
  );
}

export function updatePayrollRunPayments(
  runId: string,
  input: PayrollPaymentUpdateInput,
): Promise<PayrollRunDetailData> {
  return apiRequest(
    `${base}/runs/${encodeURIComponent(runId)}/payments`,
    payrollRunDetailDataSchema,
    { method: 'PATCH', body: input },
  );
}

export function createPayrollAdjustment(
  runId: string,
  employeeId: string,
  input: PayrollAdjustmentCreateInput,
): Promise<PayrollRunDetailData> {
  return apiRequest(
    `${base}/runs/${encodeURIComponent(runId)}/employees/${encodeURIComponent(employeeId)}/adjustments`,
    payrollRunDetailDataSchema,
    { method: 'POST', body: input },
  );
}

export function reversePayrollAdjustment(
  runId: string,
  adjustmentId: string,
  input: PayrollAdjustmentReverseInput,
): Promise<PayrollRunDetailData> {
  return apiRequest(
    `${base}/runs/${encodeURIComponent(runId)}/adjustments/${encodeURIComponent(adjustmentId)}/reverse`,
    payrollRunDetailDataSchema,
    { method: 'POST', body: input },
  );
}

// Payslips --------------------------------------------------------------------

export function fetchPayslips(
  query: Partial<PayslipListQuery> = {},
  signal?: AbortSignal,
): Promise<PayslipListData> {
  return apiRequest(`${base}/payslips${queryString(query)}`, payslipListDataSchema, {
    ...signalOptions(signal),
  });
}

export function fetchPayslip(payslipId: string, signal?: AbortSignal): Promise<PayslipDetailData> {
  return apiRequest(`${base}/payslips/${encodeURIComponent(payslipId)}`, payslipDetailDataSchema, {
    ...signalOptions(signal),
  });
}

export function fetchMyPayslips(
  query: Partial<PayslipListQuery> = {},
  signal?: AbortSignal,
): Promise<PayslipListData> {
  return apiRequest(`${base}/me/payslips${queryString(query)}`, payslipListDataSchema, {
    ...signalOptions(signal),
  });
}

export function fetchMyPayslip(
  payslipId: string,
  signal?: AbortSignal,
): Promise<PayslipDetailData> {
  return apiRequest(
    `${base}/me/payslips/${encodeURIComponent(payslipId)}`,
    payslipDetailDataSchema,
    { ...signalOptions(signal) },
  );
}

export type PayslipScope = 'admin' | 'self';

function payslipBasePath(scope: PayslipScope, payslipId: string): string {
  const prefix = scope === 'admin' ? 'payslips' : 'me/payslips';
  return `${base}/${prefix}/${encodeURIComponent(payslipId)}`;
}

async function fetchRaw(path: string, signal?: AbortSignal): Promise<Response> {
  const response = await fetch(apiUrl(path), {
    method: 'GET',
    credentials: 'include',
    headers: { Accept: 'application/pdf, text/html' },
    ...signalOptions(signal),
  });

  if (response.ok) {
    return response;
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  const parsed = apiFailureEnvelopeSchema.safeParse(body);
  if (parsed.success) {
    throw new ApiRequestError(parsed.data.error.message, response.status, {
      code: parsed.data.error.code,
    });
  }
  throw new ApiRequestError(`The API responded with HTTP ${response.status}.`, response.status);
}

export async function fetchPayslipPdf(
  scope: PayslipScope,
  payslipId: string,
  signal?: AbortSignal,
): Promise<Blob> {
  const response = await fetchRaw(`${payslipBasePath(scope, payslipId)}/pdf`, signal);
  return response.blob();
}

export async function fetchPayslipPrintHtml(
  scope: PayslipScope,
  payslipId: string,
  signal?: AbortSignal,
): Promise<string> {
  const response = await fetchRaw(`${payslipBasePath(scope, payslipId)}/print`, signal);
  return response.text();
}

// Reports ---------------------------------------------------------------------

export function fetchPayrollSummaryReport(
  query: PayrollReportQuery = {},
  signal?: AbortSignal,
): Promise<PayrollSummaryReportData> {
  return apiRequest(
    `${base}/reports/summary${queryString(query)}`,
    payrollSummaryReportDataSchema,
    {
      ...signalOptions(signal),
    },
  );
}

export function fetchPayrollEmployeeReport(
  query: PayrollReportQuery = {},
  signal?: AbortSignal,
): Promise<PayrollEmployeeReportData> {
  return apiRequest(
    `${base}/reports/employees${queryString(query)}`,
    payrollEmployeeReportDataSchema,
    { ...signalOptions(signal) },
  );
}

export function fetchPayrollDepartmentReport(
  query: PayrollReportQuery = {},
  signal?: AbortSignal,
): Promise<PayrollDepartmentReportData> {
  return apiRequest(
    `${base}/reports/departments${queryString(query)}`,
    payrollDepartmentReportDataSchema,
    { ...signalOptions(signal) },
  );
}

export function fetchPayrollComponentsReport(
  query: PayrollReportQuery = {},
  signal?: AbortSignal,
): Promise<PayrollComponentsReportData> {
  return apiRequest(
    `${base}/reports/components${queryString(query)}`,
    payrollComponentsReportDataSchema,
    { ...signalOptions(signal) },
  );
}

export function fetchPayrollPaymentReport(
  query: PayrollReportQuery = {},
  signal?: AbortSignal,
): Promise<PayrollPaymentReportData> {
  return apiRequest(
    `${base}/reports/payments${queryString(query)}`,
    payrollPaymentReportDataSchema,
    { ...signalOptions(signal) },
  );
}

export function fetchPayrollComparisonReport(
  query: PayrollReportQuery = {},
  signal?: AbortSignal,
): Promise<PayrollComparisonReportData> {
  return apiRequest(
    `${base}/reports/comparison${queryString(query)}`,
    payrollComparisonReportDataSchema,
    { ...signalOptions(signal) },
  );
}
