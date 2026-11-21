import {
  attendanceCorrectionDetailDataSchema,
  attendanceCorrectionListDataSchema,
  attendanceDailyDataSchema,
  attendanceEmployeeDetailDataSchema,
  attendanceEmployeeListDataSchema,
  attendanceMissingCheckoutsDataSchema,
  attendancePolicySchema,
  attendanceRecordDetailDataSchema,
  attendanceRecordListDataSchema,
  attendanceSummaryDataSchema,
  attendanceTodayDataSchema,
  holidayDetailDataSchema,
  holidayListDataSchema,
  scheduleAssignmentDetailDataSchema,
  workScheduleDetailDataSchema,
  workScheduleListDataSchema,
  type AttendanceCorrectionCreateInput,
  type AttendanceCorrectionDecisionInput,
  type AttendanceCorrectionDetailData,
  type AttendanceCorrectionListData,
  type AttendanceCorrectionStatus,
  type AttendanceDailyData,
  type AttendanceEmployeeDetailData,
  type AttendanceEmployeeListData,
  type AttendanceEmployeeListQuery,
  type AttendanceListQuery,
  type AttendanceMissingCheckoutsData,
  type AttendancePolicy,
  type AttendancePolicyUpdateInput,
  type AttendanceRecordCreateInput,
  type AttendanceRecordDetailData,
  type AttendanceRecordListData,
  type AttendanceStatus,
  type AttendanceSummaryData,
  type AttendanceTodayData,
  type HolidayCreateInput,
  type HolidayDetailData,
  type HolidayListData,
  type HolidayListQuery,
  type HolidayUpdateInput,
  type ScheduleAssignmentCreateInput,
  type ScheduleAssignmentDetailData,
  type ScheduleAssignmentEndInput,
  type WorkScheduleCreateInput,
  type WorkScheduleDetailData,
  type WorkScheduleListData,
  type WorkScheduleStatusInput,
  type WorkScheduleUpdateInput,
} from '@peoplecore/shared';
import { apiRequest } from './api';

export interface AttendanceRecordQuery {
  from?: string | undefined;
  to?: string | undefined;
  employeeId?: string | undefined;
  departmentId?: string | undefined;
  status?: AttendanceStatus | undefined;
  search?: string | undefined;
  sortBy?: AttendanceListQuery['sortBy'] | undefined;
  sortDirection?: AttendanceListQuery['sortDirection'] | undefined;
  page?: number | undefined;
  pageSize?: number | undefined;
}

export interface SelfAttendanceQuery {
  from?: string | undefined;
  to?: string | undefined;
  page?: number | undefined;
  pageSize?: number | undefined;
}

export interface DailyAttendanceQuery {
  date: string;
  departmentId?: string | undefined;
  status?: AttendanceStatus | undefined;
  search?: string | undefined;
  page?: number | undefined;
  pageSize?: number | undefined;
}

export interface MissingCheckoutsQuery {
  asOf?: string | undefined;
  employeeId?: string | undefined;
  departmentId?: string | undefined;
  page?: number | undefined;
  pageSize?: number | undefined;
}

export interface AttendanceCorrectionQuery {
  status?: AttendanceCorrectionStatus | undefined;
  employeeId?: string | undefined;
  page?: number | undefined;
  pageSize?: number | undefined;
}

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

const base = '/api/organizations/current/attendance';

export function fetchAttendanceToday(signal?: AbortSignal): Promise<AttendanceTodayData> {
  return apiRequest(`${base}/me/today`, attendanceTodayDataSchema, {
    ...(signal ? { signal } : {}),
  });
}

export function selfCheckIn(): Promise<AttendanceRecordDetailData> {
  return apiRequest(`${base}/me/check-in`, attendanceRecordDetailDataSchema, {
    method: 'POST',
    body: {},
  });
}

export function selfCheckOut(): Promise<AttendanceRecordDetailData> {
  return apiRequest(`${base}/me/check-out`, attendanceRecordDetailDataSchema, {
    method: 'POST',
    body: {},
  });
}

export function fetchMyAttendance(
  query: SelfAttendanceQuery = {},
  signal?: AbortSignal,
): Promise<AttendanceRecordListData> {
  return apiRequest(`${base}/me/records${queryString(query)}`, attendanceRecordListDataSchema, {
    ...(signal ? { signal } : {}),
  });
}

export function fetchMyCorrections(
  query: AttendanceCorrectionQuery = {},
  signal?: AbortSignal,
): Promise<AttendanceCorrectionListData> {
  return apiRequest(
    `${base}/me/corrections${queryString(query)}`,
    attendanceCorrectionListDataSchema,
    { ...(signal ? { signal } : {}) },
  );
}

export function fetchAttendanceRecords(
  query: AttendanceRecordQuery = {},
  signal?: AbortSignal,
): Promise<AttendanceRecordListData> {
  return apiRequest(`${base}/records${queryString(query)}`, attendanceRecordListDataSchema, {
    ...(signal ? { signal } : {}),
  });
}

export function fetchAttendanceRecord(
  recordId: string,
  signal?: AbortSignal,
): Promise<AttendanceRecordDetailData> {
  return apiRequest(
    `${base}/records/${encodeURIComponent(recordId)}`,
    attendanceRecordDetailDataSchema,
    { ...(signal ? { signal } : {}) },
  );
}

export function createAttendanceRecord(
  input: AttendanceRecordCreateInput,
): Promise<AttendanceRecordDetailData> {
  return apiRequest(`${base}/records`, attendanceRecordDetailDataSchema, {
    method: 'POST',
    body: input,
  });
}

export function requestAttendanceCorrection(
  recordId: string,
  input: AttendanceCorrectionCreateInput,
): Promise<AttendanceCorrectionDetailData> {
  return apiRequest(
    `${base}/records/${encodeURIComponent(recordId)}/corrections`,
    attendanceCorrectionDetailDataSchema,
    { method: 'POST', body: input },
  );
}

export function fetchAttendanceSummary(
  query: {
    from: string;
    to: string;
    employeeId?: string | undefined;
    departmentId?: string | undefined;
  },
  signal?: AbortSignal,
): Promise<AttendanceSummaryData> {
  return apiRequest(`${base}/summary${queryString(query)}`, attendanceSummaryDataSchema, {
    ...(signal ? { signal } : {}),
  });
}

export function fetchAttendanceDaily(
  query: DailyAttendanceQuery,
  signal?: AbortSignal,
): Promise<AttendanceDailyData> {
  return apiRequest(`${base}/daily${queryString(query)}`, attendanceDailyDataSchema, {
    ...(signal ? { signal } : {}),
  });
}

export function fetchMissingCheckouts(
  query: MissingCheckoutsQuery = {},
  signal?: AbortSignal,
): Promise<AttendanceMissingCheckoutsData> {
  return apiRequest(
    `${base}/missing-checkouts${queryString(query)}`,
    attendanceMissingCheckoutsDataSchema,
    { ...(signal ? { signal } : {}) },
  );
}

export function fetchAttendanceEmployees(
  query: AttendanceEmployeeListQuery = { includeTerminated: false },
  signal?: AbortSignal,
): Promise<AttendanceEmployeeListData> {
  return apiRequest(`${base}/employees${queryString(query)}`, attendanceEmployeeListDataSchema, {
    ...(signal ? { signal } : {}),
  });
}

export function fetchAttendanceEmployee(
  employeeId: string,
  signal?: AbortSignal,
): Promise<AttendanceEmployeeDetailData> {
  return apiRequest(
    `${base}/employees/${encodeURIComponent(employeeId)}`,
    attendanceEmployeeDetailDataSchema,
    { ...(signal ? { signal } : {}) },
  );
}

export function fetchWorkSchedules(signal?: AbortSignal): Promise<WorkScheduleListData> {
  return apiRequest(`${base}/schedules`, workScheduleListDataSchema, {
    ...(signal ? { signal } : {}),
  });
}

export function fetchWorkSchedule(
  scheduleId: string,
  signal?: AbortSignal,
): Promise<WorkScheduleDetailData> {
  return apiRequest(
    `${base}/schedules/${encodeURIComponent(scheduleId)}`,
    workScheduleDetailDataSchema,
    { ...(signal ? { signal } : {}) },
  );
}

export function createWorkSchedule(
  input: WorkScheduleCreateInput,
): Promise<WorkScheduleDetailData> {
  return apiRequest(`${base}/schedules`, workScheduleDetailDataSchema, {
    method: 'POST',
    body: input,
  });
}

export function updateWorkSchedule(
  scheduleId: string,
  input: WorkScheduleUpdateInput,
): Promise<WorkScheduleDetailData> {
  return apiRequest(
    `${base}/schedules/${encodeURIComponent(scheduleId)}`,
    workScheduleDetailDataSchema,
    { method: 'PATCH', body: input },
  );
}

export function setWorkScheduleStatus(
  scheduleId: string,
  input: WorkScheduleStatusInput,
): Promise<WorkScheduleDetailData> {
  return apiRequest(
    `${base}/schedules/${encodeURIComponent(scheduleId)}/status`,
    workScheduleDetailDataSchema,
    { method: 'POST', body: input },
  );
}

export function createScheduleAssignment(
  scheduleId: string,
  input: ScheduleAssignmentCreateInput,
): Promise<ScheduleAssignmentDetailData> {
  return apiRequest(
    `${base}/schedules/${encodeURIComponent(scheduleId)}/assignments`,
    scheduleAssignmentDetailDataSchema,
    { method: 'POST', body: input },
  );
}

export function endScheduleAssignment(
  scheduleId: string,
  assignmentId: string,
  input: ScheduleAssignmentEndInput,
): Promise<ScheduleAssignmentDetailData> {
  return apiRequest(
    `${base}/schedules/${encodeURIComponent(scheduleId)}/assignments/${encodeURIComponent(assignmentId)}/end`,
    scheduleAssignmentDetailDataSchema,
    { method: 'POST', body: input },
  );
}

export function fetchHolidays(
  query: HolidayListQuery = {},
  signal?: AbortSignal,
): Promise<HolidayListData> {
  return apiRequest(`${base}/holidays${queryString(query)}`, holidayListDataSchema, {
    ...(signal ? { signal } : {}),
  });
}

export function createHoliday(input: HolidayCreateInput): Promise<HolidayDetailData> {
  return apiRequest(`${base}/holidays`, holidayDetailDataSchema, {
    method: 'POST',
    body: input,
  });
}

export function updateHoliday(
  holidayId: string,
  input: HolidayUpdateInput,
): Promise<HolidayDetailData> {
  return apiRequest(`${base}/holidays/${encodeURIComponent(holidayId)}`, holidayDetailDataSchema, {
    method: 'PATCH',
    body: input,
  });
}

export function fetchAttendancePolicy(signal?: AbortSignal): Promise<AttendancePolicy> {
  return apiRequest(`${base}/policy`, attendancePolicySchema, {
    ...(signal ? { signal } : {}),
  });
}

export function updateAttendancePolicy(
  input: AttendancePolicyUpdateInput,
): Promise<AttendancePolicy> {
  return apiRequest(`${base}/policy`, attendancePolicySchema, {
    method: 'PATCH',
    body: input,
  });
}

export function fetchAttendanceCorrections(
  query: AttendanceCorrectionQuery = {},
  signal?: AbortSignal,
): Promise<AttendanceCorrectionListData> {
  return apiRequest(
    `${base}/corrections${queryString(query)}`,
    attendanceCorrectionListDataSchema,
    { ...(signal ? { signal } : {}) },
  );
}

export function fetchAttendanceCorrection(
  correctionId: string,
  signal?: AbortSignal,
): Promise<AttendanceCorrectionDetailData> {
  return apiRequest(
    `${base}/corrections/${encodeURIComponent(correctionId)}`,
    attendanceCorrectionDetailDataSchema,
    { ...(signal ? { signal } : {}) },
  );
}

export function approveAttendanceCorrection(
  correctionId: string,
  input: AttendanceCorrectionDecisionInput,
): Promise<AttendanceCorrectionDetailData> {
  return apiRequest(
    `${base}/corrections/${encodeURIComponent(correctionId)}/approve`,
    attendanceCorrectionDetailDataSchema,
    { method: 'POST', body: input },
  );
}

export function rejectAttendanceCorrection(
  correctionId: string,
  input: AttendanceCorrectionDecisionInput,
): Promise<AttendanceCorrectionDetailData> {
  return apiRequest(
    `${base}/corrections/${encodeURIComponent(correctionId)}/reject`,
    attendanceCorrectionDetailDataSchema,
    { method: 'POST', body: input },
  );
}
