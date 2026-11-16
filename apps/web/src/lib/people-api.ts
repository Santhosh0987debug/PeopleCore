import {
  departmentDetailDataSchema,
  departmentListDataSchema,
  employeeDetailDataSchema,
  employeeListDataSchema,
  jobTitleDetailDataSchema,
  jobTitleListDataSchema,
  type DepartmentCreateInput,
  type DepartmentDetailData,
  type DepartmentListData,
  type DepartmentStatusInput,
  type DepartmentUpdateInput,
  type EmployeeCreateInput,
  type EmployeeDetailData,
  type EmployeeListData,
  type EmployeeTerminateInput,
  type EmployeeUpdateInput,
  type EmploymentStatus,
  type EmploymentType,
  type JobTitleCreateInput,
  type JobTitleDetailData,
  type JobTitleListData,
  type JobTitleStatusInput,
  type JobTitleUpdateInput,
} from '@peoplecore/shared';
import { apiRequest } from './api';

export interface EmployeeDirectoryQuery {
  search?: string | undefined;
  departmentId?: string | undefined;
  jobTitleId?: string | undefined;
  employmentType?: EmploymentType | undefined;
  status?: EmploymentStatus | undefined;
  sortBy?: 'name' | 'employeeNumber' | 'joiningDate' | 'status' | 'updatedAt' | undefined;
  sortDirection?: 'asc' | 'desc' | undefined;
  page?: number | undefined;
  pageSize?: number | undefined;
}

function queryString(query: EmployeeDirectoryQuery): string {
  const params = new URLSearchParams();

  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') {
      params.set(key, String(value));
    }
  }

  const serialized = params.toString();
  return serialized ? `?${serialized}` : '';
}

const base = '/api/organizations/current';

export function fetchEmployees(
  query: EmployeeDirectoryQuery = {},
  signal?: AbortSignal,
): Promise<EmployeeListData> {
  return apiRequest(`${base}/employees${queryString(query)}`, employeeListDataSchema, {
    ...(signal ? { signal } : {}),
  });
}

export function fetchEmployee(
  employeeId: string,
  signal?: AbortSignal,
): Promise<EmployeeDetailData> {
  return apiRequest(
    `${base}/employees/${encodeURIComponent(employeeId)}`,
    employeeDetailDataSchema,
    { ...(signal ? { signal } : {}) },
  );
}

export function createEmployee(input: EmployeeCreateInput): Promise<EmployeeDetailData> {
  return apiRequest(`${base}/employees`, employeeDetailDataSchema, {
    method: 'POST',
    body: input,
  });
}

export function updateEmployee(
  employeeId: string,
  input: EmployeeUpdateInput,
): Promise<EmployeeDetailData> {
  return apiRequest(
    `${base}/employees/${encodeURIComponent(employeeId)}`,
    employeeDetailDataSchema,
    { method: 'PATCH', body: input },
  );
}

export function terminateEmployee(
  employeeId: string,
  input: EmployeeTerminateInput,
): Promise<EmployeeDetailData> {
  return apiRequest(
    `${base}/employees/${encodeURIComponent(employeeId)}/terminate`,
    employeeDetailDataSchema,
    { method: 'POST', body: input },
  );
}

export function restoreEmployee(employeeId: string): Promise<EmployeeDetailData> {
  return apiRequest(
    `${base}/employees/${encodeURIComponent(employeeId)}/restore`,
    employeeDetailDataSchema,
    { method: 'POST', body: {} },
  );
}

export function fetchDepartments(signal?: AbortSignal): Promise<DepartmentListData> {
  return apiRequest(`${base}/departments`, departmentListDataSchema, {
    ...(signal ? { signal } : {}),
  });
}

export function createDepartment(input: DepartmentCreateInput): Promise<DepartmentDetailData> {
  return apiRequest(`${base}/departments`, departmentDetailDataSchema, {
    method: 'POST',
    body: input,
  });
}

export function updateDepartment(
  departmentId: string,
  input: DepartmentUpdateInput,
): Promise<DepartmentDetailData> {
  return apiRequest(
    `${base}/departments/${encodeURIComponent(departmentId)}`,
    departmentDetailDataSchema,
    { method: 'PATCH', body: input },
  );
}

export function setDepartmentStatus(
  departmentId: string,
  input: DepartmentStatusInput,
): Promise<DepartmentDetailData> {
  return apiRequest(
    `${base}/departments/${encodeURIComponent(departmentId)}/status`,
    departmentDetailDataSchema,
    { method: 'POST', body: input },
  );
}

export function fetchJobTitles(signal?: AbortSignal): Promise<JobTitleListData> {
  return apiRequest(`${base}/job-titles`, jobTitleListDataSchema, {
    ...(signal ? { signal } : {}),
  });
}

export function createJobTitle(input: JobTitleCreateInput): Promise<JobTitleDetailData> {
  return apiRequest(`${base}/job-titles`, jobTitleDetailDataSchema, {
    method: 'POST',
    body: input,
  });
}

export function updateJobTitle(
  jobTitleId: string,
  input: JobTitleUpdateInput,
): Promise<JobTitleDetailData> {
  return apiRequest(
    `${base}/job-titles/${encodeURIComponent(jobTitleId)}`,
    jobTitleDetailDataSchema,
    { method: 'PATCH', body: input },
  );
}

export function setJobTitleStatus(
  jobTitleId: string,
  input: JobTitleStatusInput,
): Promise<JobTitleDetailData> {
  return apiRequest(
    `${base}/job-titles/${encodeURIComponent(jobTitleId)}/status`,
    jobTitleDetailDataSchema,
    { method: 'POST', body: input },
  );
}
