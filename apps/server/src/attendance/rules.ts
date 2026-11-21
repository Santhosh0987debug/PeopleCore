import { ATTENDANCE_NON_WORKING_STATUSES, type AttendanceStatus } from '@peoplecore/shared';
import {
  daysBetweenIsoDates,
  isoDateInTimeZone,
  localMinutesInTimeZone,
  weekdayForIsoDate,
} from './time.js';

/**
 * Centralized attendance rules. The API, admin imports, and correction
 * approvals all call this module so stored minutes and statuses cannot drift
 * based on which endpoint created the record.
 */

export interface ScheduleRule {
  id: string;
  timezone: string;
  workingDays: number[];
  startTime: string;
  endTime: string;
  breakMinutes: number;
  graceMinutes: number;
}

export interface AttendancePolicyRule {
  fullDayMinutes: number;
  halfDayMinutes: number;
  allowSelfCheckInOnNonWorkingDays: boolean;
}

export type DayKind = 'WORKING' | 'WEEKLY_OFF' | 'HOLIDAY';

export interface AttendanceValues {
  status: AttendanceStatus;
  workedMinutes: number;
  breakMinutes: number;
  lateMinutes: number;
}

export const ZERO_ATTENDANCE_VALUES: AttendanceValues = {
  status: 'ABSENT',
  workedMinutes: 0,
  breakMinutes: 0,
  lateMinutes: 0,
};

export function clockTimeToMinutes(value: string): number {
  const [hours, minutes] = value.split(':').map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

export function isNonWorkingStatus(status: AttendanceStatus): boolean {
  return (ATTENDANCE_NON_WORKING_STATUSES as readonly string[]).includes(status);
}

export function isTimeBasedStatus(status: AttendanceStatus): boolean {
  return status === 'PRESENT' || status === 'LATE' || status === 'HALF_DAY';
}

/** Resolve whether a calendar date is a holiday, a weekly off, or a work day. */
export function resolveDayKind(input: {
  attendanceDate: string;
  schedule: ScheduleRule | null;
  hasHoliday: boolean;
}): DayKind {
  if (input.hasHoliday) {
    return 'HOLIDAY';
  }

  if (
    input.schedule &&
    !input.schedule.workingDays.includes(weekdayForIsoDate(input.attendanceDate))
  ) {
    return 'WEEKLY_OFF';
  }

  return 'WORKING';
}

export function defaultStatusForDay(dayKind: DayKind): AttendanceStatus {
  switch (dayKind) {
    case 'HOLIDAY':
      return 'HOLIDAY';
    case 'WEEKLY_OFF':
      return 'WEEKLY_OFF';
    case 'WORKING':
    default:
      return 'ABSENT';
  }
}

/**
 * Lateness compares the employee's local clock time against the schedule's
 * local start time. The grace period is subtracted before reporting, and a
 * check-in after midnight is counted as additional elapsed time.
 */
export function calculateLateMinutes(input: {
  attendanceDate: string;
  checkInAt: Date;
  schedule: ScheduleRule | null;
}): number {
  if (!input.schedule) {
    return 0;
  }

  const checkInLocalMinutes = localMinutesInTimeZone(input.checkInAt, input.schedule.timezone);
  const localDate = isoDateInTimeZone(input.checkInAt, input.schedule.timezone);
  const dayOffset = daysBetweenIsoDates(input.attendanceDate, localDate);
  const elapsed =
    dayOffset * 1_440 + checkInLocalMinutes - clockTimeToMinutes(input.schedule.startTime);
  const late = elapsed - input.schedule.graceMinutes;

  return Math.max(0, Math.round(late));
}

export interface MinuteTotals {
  workedMinutes: number;
  breakMinutes: number;
}

/**
 * Gross elapsed minutes minus the schedule's configured break. The applied
 * break is clipped to the elapsed time, so a very short attendance cannot
 * produce a negative worked duration.
 */
export function calculateMinuteTotals(input: {
  checkInAt: Date;
  checkOutAt: Date;
  schedule: ScheduleRule | null;
}): MinuteTotals {
  const elapsedMinutes = Math.max(
    0,
    Math.floor((input.checkOutAt.getTime() - input.checkInAt.getTime()) / 60_000),
  );
  const configuredBreak = Math.max(0, input.schedule?.breakMinutes ?? 0);
  const breakMinutes = Math.min(configuredBreak, elapsedMinutes);

  return {
    workedMinutes: elapsedMinutes - breakMinutes,
    breakMinutes,
  };
}

/**
 * Derive a record's status and minute totals from its instants. A completed
 * attendance below the full-day threshold is `HALF_DAY`; `ABSENT` is reserved
 * for administrative/imported no-show records and is never derived from a
 * completed check-in/check-out pair.
 */
export function evaluateAttendanceValues(input: {
  attendanceDate: string;
  checkInAt: Date | null;
  checkOutAt: Date | null;
  schedule: ScheduleRule | null;
  policy: AttendancePolicyRule;
  dayKind: DayKind;
  requestedStatus?: AttendanceStatus | undefined;
}): AttendanceValues {
  if (!input.checkInAt) {
    const status =
      input.requestedStatus && isNonWorkingStatus(input.requestedStatus)
        ? input.requestedStatus
        : defaultStatusForDay(input.dayKind);

    return {
      status,
      workedMinutes: 0,
      breakMinutes: 0,
      lateMinutes: 0,
    };
  }

  const lateMinutes = calculateLateMinutes({
    attendanceDate: input.attendanceDate,
    checkInAt: input.checkInAt,
    schedule: input.schedule,
  });

  if (!input.checkOutAt) {
    return {
      status: lateMinutes > 0 ? 'LATE' : 'PRESENT',
      workedMinutes: 0,
      breakMinutes: 0,
      lateMinutes,
    };
  }

  const { workedMinutes, breakMinutes } = calculateMinuteTotals({
    checkInAt: input.checkInAt,
    checkOutAt: input.checkOutAt,
    schedule: input.schedule,
  });

  // Any completed attendance below the full-day threshold is HALF_DAY.
  // `halfDayMinutes` remains the configurable half-day boundary for reporting
  // and future leave/payroll consumers; ABSENT is reserved for no-shows.
  const status: AttendanceStatus =
    workedMinutes < input.policy.fullDayMinutes ? 'HALF_DAY' : 'PRESENT';

  return {
    status: status === 'PRESENT' && lateMinutes > 0 ? 'LATE' : status,
    workedMinutes,
    breakMinutes,
    lateMinutes,
  };
}

/**
 * Explain why self-service check-in is unavailable. Returns `null` when
 * check-in is allowed. The caller supplies domain facts so this rule can be
 * unit tested without a database.
 */
export function selfCheckInBlockedReason(input: {
  employeeStatus: 'ACTIVE' | 'ON_LEAVE' | 'TERMINATED';
  isBeforeJoining: boolean;
  isAfterEmploymentEnd: boolean;
  hasSchedule: boolean;
  dayKind: DayKind;
  policy: AttendancePolicyRule;
  hasPreviousOpenRecord: boolean;
}): string | null {
  if (input.employeeStatus === 'TERMINATED') {
    return 'Terminated employees cannot record attendance.';
  }

  if (input.isBeforeJoining) {
    return 'Attendance cannot be recorded before the joining date.';
  }

  if (input.isAfterEmploymentEnd) {
    return 'Attendance cannot be recorded after the employment end date.';
  }

  if (!input.hasSchedule) {
    return 'No work schedule is assigned for today. Ask an administrator to assign one.';
  }

  if (input.dayKind !== 'WORKING' && !input.policy.allowSelfCheckInOnNonWorkingDays) {
    return input.dayKind === 'HOLIDAY'
      ? 'Today is a holiday. Self check-in is disabled on non-working days.'
      : 'Today is a weekly off. Self check-in is disabled on non-working days.';
  }

  if (input.hasPreviousOpenRecord) {
    return 'A previous attendance record is still open. Ask an administrator to correct it first.';
  }

  return null;
}
