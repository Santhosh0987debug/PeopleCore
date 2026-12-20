import {
  API_ERROR_CODES,
  type EmploymentType,
  type HalfDayPeriod,
  type LeaveCalculation,
  type LeaveExcludedDate,
} from '@peoplecore/shared';
import { conflict } from '../people/common.js';
import {
  daysBetweenIsoDates,
  formatIsoDateUtc,
  isoDateInTimeZone,
  weekdayForIsoDate,
} from '../attendance/time.js';

/**
 * Pure leave calendar rules. Every date argument is an ISO calendar date
 * (`YYYY-MM-DD`); no host-local time zone is consulted. Schedules supply the
 * weekly offs, holidays are resolved by the caller for the employee's
 * department, and the leave year comes from the policy's start month.
 */

export interface LeaveCalculationType {
  id: string;
  name: string;
  code: string;
  isPaid: boolean;
  allowHalfDay: boolean;
  requiresApproval: boolean;
  applicableEmploymentTypes: EmploymentType[];
  isActive: boolean;
}

export interface LeaveCalculationPolicy {
  id: string;
  name: string;
  leaveYearStartMonth: number;
  annualEntitlementDays: number;
  maxConsecutiveDays: number;
  allowNegativeBalance: boolean;
  requiresCancellationApproval: boolean;
  effectiveFrom: Date;
  effectiveTo: Date | null;
  isActive: boolean;
}

export interface LeaveCalculationEmployee {
  id: string;
  status: 'ACTIVE' | 'ON_LEAVE' | 'TERMINATED';
  employmentType: EmploymentType;
  joiningDate: Date;
  employmentEndDate: Date | null;
}

export interface LeaveScheduleDay {
  id: string;
  workingDays: number[];
}

export interface LeaveCalculationInput {
  startDate: string;
  endDate: string;
  isHalfDay: boolean;
  halfDayPeriod: HalfDayPeriod | null;
  leaveType: LeaveCalculationType;
  policy: LeaveCalculationPolicy;
  employee: LeaveCalculationEmployee;
  /** Schedule assignment that applies on each calendar date in the range. */
  scheduleForDate: (isoDate: string) => LeaveScheduleDay | null;
  /** True when the date is an organization or department holiday. */
  isHoliday: (isoDate: string) => boolean;
}

export interface LeaveYearRange {
  label: string;
  startDate: string;
  endDate: string;
  startYear: number;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function roundDays(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Add whole calendar days to an ISO date without using local time. */
export function addIsoDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function leaveYearForDate(isoDate: string, startMonth: number): LeaveYearRange {
  const year = Number(isoDate.slice(0, 4));
  const month = Number(isoDate.slice(5, 7));
  const startYear = month >= startMonth ? year : year - 1;
  const startDate = `${String(startYear).padStart(4, '0')}-${pad2(startMonth)}-01`;
  const end = new Date(Date.UTC(startYear + 1, startMonth - 1, 0));
  const endDate = end.toISOString().slice(0, 10);

  return {
    label: `${String(startYear).padStart(4, '0')}-${String(startYear + 1).padStart(4, '0')}`,
    startDate,
    endDate,
    startYear,
  };
}

export function currentLeaveYearRange(
  now: Date,
  timeZone: string,
  startMonth: number,
): LeaveYearRange {
  return leaveYearForDate(isoDateInTimeZone(now, timeZone), startMonth);
}

export function currentLeaveYearLabel(
  now: Date,
  timeZone: string,
  startMonth: number,
): LeaveYearRange {
  return currentLeaveYearRange(now, timeZone, startMonth);
}

export function previousLeaveYearLabel(label: string): string {
  const startYear = Number(label.slice(0, 4));
  return `${String(startYear - 1).padStart(4, '0')}-${String(startYear).padStart(4, '0')}`;
}

export function isIsoDateInLeaveYear(isoDate: string, startMonth: number, label: string): boolean {
  return leaveYearForDate(isoDate, startMonth).label === label;
}

function assertScheduleCoversRange(
  scheduleForDate: (isoDate: string) => LeaveScheduleDay | null,
  isHoliday: (isoDate: string) => boolean,
  startDate: string,
  endDate: string,
): void {
  let current = startDate;

  while (current <= endDate) {
    if (!isHoliday(current) && scheduleForDate(current) === null) {
      conflict(
        API_ERROR_CODES.LEAVE_NO_SCHEDULE,
        `No work schedule is assigned for ${current}. Assign a schedule before requesting leave.`,
      );
    }

    current = addIsoDays(current, 1);
  }
}

export function assertLeaveEmployeeEligible(input: {
  startDate: string;
  endDate: string;
  leaveType: LeaveCalculationType;
  employee: LeaveCalculationEmployee;
}): void {
  const { startDate, endDate, leaveType, employee } = input;

  if (employee.status === 'TERMINATED') {
    conflict(
      API_ERROR_CODES.LEAVE_EMPLOYEE_TERMINATED,
      'A terminated employee cannot submit a leave request.',
    );
  }

  const joiningDate = formatIsoDateUtc(employee.joiningDate);
  const employmentEndDate = employee.employmentEndDate
    ? formatIsoDateUtc(employee.employmentEndDate)
    : null;

  if (startDate < joiningDate) {
    conflict(
      API_ERROR_CODES.LEAVE_BEFORE_JOINING_DATE,
      'Leave cannot be requested before the employee joining date.',
    );
  }

  if (employmentEndDate !== null && endDate > employmentEndDate) {
    conflict(
      API_ERROR_CODES.LEAVE_AFTER_EMPLOYMENT_END,
      'Leave cannot be requested after the employee employment end date.',
    );
  }

  if (!leaveType.isActive) {
    conflict(API_ERROR_CODES.LEAVE_TYPE_INACTIVE, 'This leave type is inactive.');
  }

  if (!leaveType.applicableEmploymentTypes.includes(employee.employmentType)) {
    conflict(
      API_ERROR_CODES.LEAVE_TYPE_NOT_APPLICABLE,
      'This leave type does not apply to the employee employment type.',
    );
  }
}

export function calculateLeave(input: LeaveCalculationInput): LeaveCalculation {
  const { startDate, endDate, leaveType, policy, employee } = input;

  if (endDate < startDate) {
    conflict(
      API_ERROR_CODES.LEAVE_DATE_RANGE_INVALID,
      'The leave end date cannot be before the start date.',
    );
  }

  if (daysBetweenIsoDates(startDate, endDate) > 365) {
    conflict(
      API_ERROR_CODES.LEAVE_DATE_RANGE_TOO_LONG,
      'A single leave request cannot span more than 366 calendar days.',
    );
  }

  assertLeaveEmployeeEligible({ startDate, endDate, leaveType, employee });

  if (!policy.isActive) {
    conflict(API_ERROR_CODES.LEAVE_POLICY_INACTIVE, 'The assigned leave policy is inactive.');
  }

  const policyFrom = formatIsoDateUtc(policy.effectiveFrom);
  const policyTo = policy.effectiveTo ? formatIsoDateUtc(policy.effectiveTo) : null;

  if (policyFrom > startDate || (policyTo !== null && policyTo < endDate)) {
    conflict(
      API_ERROR_CODES.LEAVE_POLICY_NOT_EFFECTIVE,
      'The assigned leave policy is not effective for the requested dates.',
    );
  }

  if (input.isHalfDay) {
    if (!leaveType.allowHalfDay) {
      conflict(
        API_ERROR_CODES.LEAVE_HALF_DAY_NOT_ALLOWED,
        'This leave type does not allow half-day requests.',
      );
    }

    if (!input.halfDayPeriod || startDate !== endDate) {
      conflict(
        API_ERROR_CODES.LEAVE_HALF_DAY_INVALID,
        'A half-day request must cover one date with a morning or afternoon period.',
      );
    }
  }

  const startYear = leaveYearForDate(startDate, policy.leaveYearStartMonth);
  const endYear = leaveYearForDate(endDate, policy.leaveYearStartMonth);

  if (startYear.label !== endYear.label) {
    conflict(
      API_ERROR_CODES.LEAVE_YEAR_BOUNDARY,
      `This request crosses the leave year boundary (${startYear.label} to ${endYear.label}). Split it into separate requests.`,
    );
  }

  assertScheduleCoversRange(input.scheduleForDate, input.isHoliday, startDate, endDate);

  const workingDates: string[] = [];
  const excludedDates: LeaveExcludedDate[] = [];
  const scheduleIds = new Set<string>();
  let current = startDate;

  while (current <= endDate) {
    if (input.isHoliday(current)) {
      excludedDates.push({ date: current, reason: 'HOLIDAY' });
      current = addIsoDays(current, 1);
      continue;
    }

    const schedule = input.scheduleForDate(current);

    if (schedule === null) {
      // assertScheduleCoversRange already rejected this path.
      conflict(API_ERROR_CODES.LEAVE_NO_SCHEDULE, `No work schedule is assigned for ${current}.`);
    }

    if (!schedule.workingDays.includes(weekdayForIsoDate(current))) {
      excludedDates.push({ date: current, reason: 'WEEKLY_OFF' });
      current = addIsoDays(current, 1);
      continue;
    }

    workingDates.push(current);
    scheduleIds.add(schedule.id);
    current = addIsoDays(current, 1);
  }

  const totalDays = input.isHalfDay ? workingDates.length * 0.5 : workingDates.length;

  if (totalDays === 0) {
    conflict(
      API_ERROR_CODES.LEAVE_NON_WORKING_RANGE,
      'The selected dates contain no working days for this employee.',
    );
  }

  if (input.isHalfDay && workingDates.length !== 1) {
    conflict(
      API_ERROR_CODES.LEAVE_HALF_DAY_INVALID,
      'A half-day request must resolve to exactly one working day.',
    );
  }

  if (totalDays > policy.maxConsecutiveDays) {
    conflict(
      API_ERROR_CODES.LEAVE_MAX_CONSECUTIVE_EXCEEDED,
      `This request covers ${totalDays} day(s), which exceeds the policy maximum of ${policy.maxConsecutiveDays}.`,
    );
  }

  return {
    version: 1,
    leaveYear: startYear.label,
    totalDays: roundDays(totalDays),
    workingDates,
    excludedDates,
    leaveType: {
      id: leaveType.id,
      name: leaveType.name,
      code: leaveType.code,
      isPaid: leaveType.isPaid,
    },
    policy: {
      id: policy.id,
      name: policy.name,
      annualEntitlementDays: policy.annualEntitlementDays,
      allowNegativeBalance: policy.allowNegativeBalance,
      requiresCancellationApproval: policy.requiresCancellationApproval,
    },
    scheduleIds: [...scheduleIds],
  };
}
