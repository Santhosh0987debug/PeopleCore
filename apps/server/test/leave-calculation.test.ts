import { API_ERROR_CODES } from '@peoplecore/shared';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/http/api-error.js';
import {
  calculateLeave,
  currentLeaveYearRange,
  leaveYearForDate,
  type LeaveCalculationInput,
  type LeaveCalculationPolicy,
  type LeaveCalculationType,
  type LeaveScheduleDay,
} from '../src/leave/calculation.js';

const BASE_TYPE: LeaveCalculationType = {
  id: '00000000-0000-0000-0000-000000000001',
  name: 'Annual leave',
  code: 'ANNUAL',
  isPaid: true,
  allowHalfDay: true,
  requiresApproval: true,
  applicableEmploymentTypes: ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN'],
  isActive: true,
};

const BASE_POLICY: LeaveCalculationPolicy = {
  id: '00000000-0000-0000-0000-000000000002',
  name: 'Annual policy',
  leaveYearStartMonth: 1,
  annualEntitlementDays: 20,
  maxConsecutiveDays: 30,
  allowNegativeBalance: false,
  requiresCancellationApproval: true,
  effectiveFrom: new Date('2024-01-01T00:00:00.000Z'),
  effectiveTo: null,
  isActive: true,
};

function input(overrides: Partial<LeaveCalculationInput> = {}): LeaveCalculationInput {
  const schedule: LeaveScheduleDay = { id: 'schedule-1', workingDays: [1, 2, 3, 4, 5] };

  return {
    startDate: '2026-05-04',
    endDate: '2026-05-08',
    isHalfDay: false,
    halfDayPeriod: null,
    leaveType: BASE_TYPE,
    policy: BASE_POLICY,
    employee: {
      id: 'employee-1',
      status: 'ACTIVE',
      employmentType: 'FULL_TIME',
      joiningDate: new Date('2025-01-01T00:00:00.000Z'),
      employmentEndDate: null,
    },
    scheduleForDate: () => schedule,
    isHoliday: () => false,
    ...overrides,
  };
}

function expectLeaveError(action: () => unknown, code: string): void {
  try {
    action();
  } catch (error) {
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe(code);
    return;
  }

  throw new Error(`Expected leave calculation to fail with ${code}.`);
}

describe('leave calendar calculation', () => {
  it('excludes holidays and weekly offs from the consumed days', () => {
    const result = calculateLeave(
      input({
        startDate: '2026-05-04',
        endDate: '2026-05-10',
        isHoliday: (date) => date === '2026-05-06',
      }),
    );

    expect(result.totalDays).toBe(4);
    expect(result.workingDates).toEqual(['2026-05-04', '2026-05-05', '2026-05-07', '2026-05-08']);
    expect(result.excludedDates).toEqual([
      { date: '2026-05-06', reason: 'HOLIDAY' },
      { date: '2026-05-09', reason: 'WEEKLY_OFF' },
      { date: '2026-05-10', reason: 'WEEKLY_OFF' },
    ]);
    expect(result.leaveYear).toBe('2026-2027');
    expect(result.scheduleIds).toEqual(['schedule-1']);
  });

  it('handles half-day requests and rejects them on non-working dates', () => {
    const half = calculateLeave(
      input({
        startDate: '2026-05-04',
        endDate: '2026-05-04',
        isHalfDay: true,
        halfDayPeriod: 'AFTERNOON',
      }),
    );

    expect(half.totalDays).toBe(0.5);
    expect(half.workingDates).toEqual(['2026-05-04']);

    expectLeaveError(
      () =>
        calculateLeave(
          input({
            startDate: '2026-05-09',
            endDate: '2026-05-09',
            isHalfDay: true,
            halfDayPeriod: 'MORNING',
          }),
        ),
      API_ERROR_CODES.LEAVE_NON_WORKING_RANGE,
    );

    expectLeaveError(
      () =>
        calculateLeave(
          input({
            startDate: '2026-05-04',
            endDate: '2026-05-04',
            isHalfDay: true,
            halfDayPeriod: 'MORNING',
            leaveType: { ...BASE_TYPE, allowHalfDay: false },
          }),
        ),
      API_ERROR_CODES.LEAVE_HALF_DAY_NOT_ALLOWED,
    );
  });

  it('computes configurable leave years and rejects requests crossing the boundary', () => {
    expect(leaveYearForDate('2026-03-31', 4)).toEqual({
      label: '2025-2026',
      startDate: '2025-04-01',
      endDate: '2026-03-31',
      startYear: 2025,
    });
    expect(leaveYearForDate('2026-04-01', 4).label).toBe('2026-2027');
    expect(
      currentLeaveYearRange(new Date('2026-04-01T00:30:00.000Z'), 'Asia/Kolkata', 4).label,
    ).toBe('2026-2027');

    expectLeaveError(
      () =>
        calculateLeave(
          input({
            startDate: '2026-03-31',
            endDate: '2026-04-01',
            policy: { ...BASE_POLICY, leaveYearStartMonth: 4 },
          }),
        ),
      API_ERROR_CODES.LEAVE_YEAR_BOUNDARY,
    );
  });

  it('counts the leap day in February 2024', () => {
    const result = calculateLeave(
      input({
        startDate: '2024-02-28',
        endDate: '2024-03-01',
        employee: {
          ...input().employee,
          joiningDate: new Date('2023-01-01T00:00:00.000Z'),
        },
      }),
    );

    expect(result.workingDates).toEqual(['2024-02-28', '2024-02-29', '2024-03-01']);
    expect(result.totalDays).toBe(3);
  });

  it('requires a schedule for every non-holiday date in the range', () => {
    expectLeaveError(
      () =>
        calculateLeave(
          input({
            scheduleForDate: (date) =>
              date === '2026-05-06' ? null : { id: 'schedule-1', workingDays: [1, 2, 3, 4, 5] },
          }),
        ),
      API_ERROR_CODES.LEAVE_NO_SCHEDULE,
    );

    const holidayWithoutSchedule = calculateLeave(
      input({
        startDate: '2026-05-05',
        endDate: '2026-05-06',
        isHoliday: (date) => date === '2026-05-06',
        scheduleForDate: (date) =>
          date === '2026-05-06' ? null : { id: 'schedule-1', workingDays: [1, 2, 3, 4, 5] },
      }),
    );
    expect(holidayWithoutSchedule.totalDays).toBe(1);
    expect(holidayWithoutSchedule.excludedDates).toEqual([
      { date: '2026-05-06', reason: 'HOLIDAY' },
    ]);
  });

  it('enforces employment dates, applicability, policy dates, and limits', () => {
    expectLeaveError(
      () =>
        calculateLeave(
          input({
            startDate: '2024-12-31',
            endDate: '2024-12-31',
          }),
        ),
      API_ERROR_CODES.LEAVE_BEFORE_JOINING_DATE,
    );

    expectLeaveError(
      () =>
        calculateLeave(
          input({
            employee: {
              ...input().employee,
              status: 'TERMINATED',
            },
          }),
        ),
      API_ERROR_CODES.LEAVE_EMPLOYEE_TERMINATED,
    );

    expectLeaveError(
      () =>
        calculateLeave(
          input({
            employee: {
              ...input().employee,
              employmentEndDate: new Date('2026-05-06T00:00:00.000Z'),
            },
          }),
        ),
      API_ERROR_CODES.LEAVE_AFTER_EMPLOYMENT_END,
    );

    expectLeaveError(
      () =>
        calculateLeave(
          input({
            employee: { ...input().employee, employmentType: 'INTERN' },
            leaveType: { ...BASE_TYPE, applicableEmploymentTypes: ['FULL_TIME'] },
          }),
        ),
      API_ERROR_CODES.LEAVE_TYPE_NOT_APPLICABLE,
    );

    expectLeaveError(
      () =>
        calculateLeave(
          input({
            policy: { ...BASE_POLICY, effectiveFrom: new Date('2026-05-06T00:00:00.000Z') },
          }),
        ),
      API_ERROR_CODES.LEAVE_POLICY_NOT_EFFECTIVE,
    );

    expectLeaveError(
      () =>
        calculateLeave(
          input({
            policy: { ...BASE_POLICY, maxConsecutiveDays: 4 },
          }),
        ),
      API_ERROR_CODES.LEAVE_MAX_CONSECUTIVE_EXCEEDED,
    );

    expectLeaveError(
      () =>
        calculateLeave(
          input({
            startDate: '2026-01-01',
            endDate: '2027-01-02',
          }),
        ),
      API_ERROR_CODES.LEAVE_DATE_RANGE_TOO_LONG,
    );
  });
});
