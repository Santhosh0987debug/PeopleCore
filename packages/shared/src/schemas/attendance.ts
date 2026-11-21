import { z } from 'zod';
import {
  boundedStringSchema,
  isoDateSchema,
  isoDateTimeSchema,
  timeZoneSchema,
  uuidSchema,
} from './common.js';
import {
  departmentSummarySchema,
  employeeReferenceSchema,
  employeeUserReferenceSchema,
} from './people.js';

/**
 * Phase 5 attendance contracts. All timestamps are UTC instants; date-only
 * values are calendar dates in the owning organization's time zone.
 */
export const ATTENDANCE_SOURCES = ['WEB', 'ADMIN', 'IMPORT'] as const;

export const attendanceSourceSchema = z.enum(ATTENDANCE_SOURCES);

export type AttendanceSource = z.infer<typeof attendanceSourceSchema>;

export const ATTENDANCE_STATUSES = [
  'PRESENT',
  'LATE',
  'HALF_DAY',
  'ABSENT',
  'ON_LEAVE',
  'HOLIDAY',
  'WEEKLY_OFF',
] as const;

export const attendanceStatusSchema = z.enum(ATTENDANCE_STATUSES);

export type AttendanceStatus = z.infer<typeof attendanceStatusSchema>;

export const ATTENDANCE_TIME_STATUSES = ['PRESENT', 'LATE', 'HALF_DAY'] as const;

export const ATTENDANCE_NON_WORKING_STATUSES = [
  'ABSENT',
  'ON_LEAVE',
  'HOLIDAY',
  'WEEKLY_OFF',
] as const;

export const CORRECTION_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;

export const attendanceCorrectionStatusSchema = z.enum(CORRECTION_STATUSES);

export type AttendanceCorrectionStatus = z.infer<typeof attendanceCorrectionStatusSchema>;

export const WEEKDAY_LABELS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

export const clockTimeSchema = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, {
    error: 'Use a 24-hour time such as 09:00.',
  });

export const workingDaysSchema = z
  .array(z.number().int().min(0).max(6))
  .min(1, { error: 'Select at least one working day.' })
  .max(7)
  .superRefine((days, context) => {
    if (new Set(days).size !== days.length) {
      context.addIssue({
        code: 'custom',
        message: 'Each working day can only appear once.',
      });
    }
  });

function timeToMinutes(value: string): number {
  const [hours, minutes] = value.split(':').map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

function validateScheduleTimes(
  value: { startTime?: string | undefined; endTime?: string | undefined },
  context: z.RefinementCtx,
): void {
  if (
    value.startTime !== undefined &&
    value.endTime !== undefined &&
    timeToMinutes(value.endTime) <= timeToMinutes(value.startTime)
  ) {
    context.addIssue({
      code: 'custom',
      path: ['endTime'],
      message:
        'The end time must be later than the start time. Overnight schedules are not supported.',
    });
  }
}

export const workScheduleCreateInputSchema = z
  .object({
    name: boundedStringSchema(120, 2),
    description: boundedStringSchema(500).nullable().optional(),
    timezone: timeZoneSchema,
    workingDays: workingDaysSchema,
    startTime: clockTimeSchema,
    endTime: clockTimeSchema,
    breakMinutes: z.number().int().min(0).max(480).default(60),
    graceMinutes: z.number().int().min(0).max(240).default(10),
  })
  .superRefine(validateScheduleTimes);

export type WorkScheduleCreateInput = z.infer<typeof workScheduleCreateInputSchema>;

export const workScheduleUpdateInputSchema = z
  .object({
    name: boundedStringSchema(120, 2).optional(),
    description: boundedStringSchema(500).nullable().optional(),
    timezone: timeZoneSchema.optional(),
    workingDays: workingDaysSchema.optional(),
    startTime: clockTimeSchema.optional(),
    endTime: clockTimeSchema.optional(),
    breakMinutes: z.number().int().min(0).max(480).optional(),
    graceMinutes: z.number().int().min(0).max(240).optional(),
  })
  .superRefine((value, context) => {
    if (!Object.values(value).some((entry) => entry !== undefined)) {
      context.addIssue({
        code: 'custom',
        message: 'Provide at least one field to update.',
      });
    }

    validateScheduleTimes(value, context);
  });

export type WorkScheduleUpdateInput = z.infer<typeof workScheduleUpdateInputSchema>;

export const workScheduleStatusInputSchema = z.object({
  isActive: z.boolean(),
});

export type WorkScheduleStatusInput = z.infer<typeof workScheduleStatusInputSchema>;

export const workScheduleSummarySchema = z.object({
  id: uuidSchema,
  name: z.string().min(1).max(120),
  timezone: timeZoneSchema,
  startTime: clockTimeSchema,
  endTime: clockTimeSchema,
  isActive: z.boolean(),
});

export type WorkScheduleSummary = z.infer<typeof workScheduleSummarySchema>;

export const workScheduleSchema = z.object({
  id: uuidSchema,
  organizationId: uuidSchema,
  name: z.string().min(1).max(120),
  description: z.string().max(500).nullable(),
  timezone: timeZoneSchema,
  workingDays: z.array(z.number().int().min(0).max(6)),
  startTime: clockTimeSchema,
  endTime: clockTimeSchema,
  breakMinutes: z.number().int().nonnegative(),
  graceMinutes: z.number().int().nonnegative(),
  isActive: z.boolean(),
  assignmentCount: z.number().int().nonnegative(),
  activeAssignmentCount: z.number().int().nonnegative(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export type WorkSchedule = z.infer<typeof workScheduleSchema>;

export const workScheduleListDataSchema = z.object({
  schedules: z.array(workScheduleSchema),
});

export type WorkScheduleListData = z.infer<typeof workScheduleListDataSchema>;

export const scheduleAssignmentCreateInputSchema = z
  .object({
    employeeId: uuidSchema,
    effectiveFrom: isoDateSchema,
    effectiveTo: isoDateSchema.nullable().optional(),
  })
  .superRefine((value, context) => {
    if (value.effectiveTo && value.effectiveTo < value.effectiveFrom) {
      context.addIssue({
        code: 'custom',
        path: ['effectiveTo'],
        message: 'The effective end date cannot be before the start date.',
      });
    }
  });

export type ScheduleAssignmentCreateInput = z.infer<typeof scheduleAssignmentCreateInputSchema>;

export const scheduleAssignmentEndInputSchema = z.object({
  effectiveTo: isoDateSchema,
});

export type ScheduleAssignmentEndInput = z.infer<typeof scheduleAssignmentEndInputSchema>;

export const scheduleAssignmentSchema = z.object({
  id: uuidSchema,
  organizationId: uuidSchema,
  employee: employeeReferenceSchema,
  schedule: workScheduleSummarySchema,
  effectiveFrom: isoDateSchema,
  effectiveTo: isoDateSchema.nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export type ScheduleAssignment = z.infer<typeof scheduleAssignmentSchema>;

export const scheduleAssignmentListDataSchema = z.object({
  assignments: z.array(scheduleAssignmentSchema),
});

export type ScheduleAssignmentListData = z.infer<typeof scheduleAssignmentListDataSchema>;

export const scheduleAssignmentDetailDataSchema = z.object({
  assignment: scheduleAssignmentSchema,
});

export type ScheduleAssignmentDetailData = z.infer<typeof scheduleAssignmentDetailDataSchema>;

export const workScheduleDetailDataSchema = z.object({
  schedule: workScheduleSchema,
  assignments: z.array(scheduleAssignmentSchema),
});

export type WorkScheduleDetailData = z.infer<typeof workScheduleDetailDataSchema>;

export const holidayCreateInputSchema = z.object({
  name: boundedStringSchema(120, 2),
  date: isoDateSchema,
  description: boundedStringSchema(500).nullable().optional(),
  departmentId: uuidSchema.nullable().optional(),
});

export type HolidayCreateInput = z.infer<typeof holidayCreateInputSchema>;

export const holidayUpdateInputSchema = z
  .object({
    name: boundedStringSchema(120, 2).optional(),
    date: isoDateSchema.optional(),
    description: boundedStringSchema(500).nullable().optional(),
    departmentId: uuidSchema.nullable().optional(),
  })
  .superRefine((value, context) => {
    if (!Object.values(value).some((entry) => entry !== undefined)) {
      context.addIssue({
        code: 'custom',
        message: 'Provide at least one field to update.',
      });
    }
  });

export type HolidayUpdateInput = z.infer<typeof holidayUpdateInputSchema>;

export const holidaySummarySchema = z.object({
  id: uuidSchema,
  name: z.string().min(1).max(120),
  date: isoDateSchema,
  departmentId: uuidSchema.nullable(),
});

export type HolidaySummary = z.infer<typeof holidaySummarySchema>;

export const holidaySchema = z.object({
  id: uuidSchema,
  organizationId: uuidSchema,
  name: z.string().min(1).max(120),
  date: isoDateSchema,
  description: z.string().max(500).nullable(),
  department: departmentSummarySchema.nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export type Holiday = z.infer<typeof holidaySchema>;

export const holidayListDataSchema = z.object({
  holidays: z.array(holidaySchema),
});

export type HolidayListData = z.infer<typeof holidayListDataSchema>;

export const holidayDetailDataSchema = z.object({
  holiday: holidaySchema,
});

export type HolidayDetailData = z.infer<typeof holidayDetailDataSchema>;

export const attendancePolicySchema = z.object({
  organizationId: uuidSchema,
  fullDayMinutes: z.number().int().positive(),
  halfDayMinutes: z.number().int().positive(),
  allowSelfCheckInOnNonWorkingDays: z.boolean(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export type AttendancePolicy = z.infer<typeof attendancePolicySchema>;

export const attendancePolicyUpdateInputSchema = z
  .object({
    fullDayMinutes: z.number().int().min(60).max(1440).optional(),
    halfDayMinutes: z.number().int().min(30).max(1440).optional(),
    allowSelfCheckInOnNonWorkingDays: z.boolean().optional(),
  })
  .superRefine((value, context) => {
    if (!Object.values(value).some((entry) => entry !== undefined)) {
      context.addIssue({
        code: 'custom',
        message: 'Provide at least one policy field to update.',
      });
    }

    if (
      value.fullDayMinutes !== undefined &&
      value.halfDayMinutes !== undefined &&
      value.halfDayMinutes > value.fullDayMinutes
    ) {
      context.addIssue({
        code: 'custom',
        path: ['halfDayMinutes'],
        message: 'The half-day threshold cannot exceed the full-day threshold.',
      });
    }
  });

export type AttendancePolicyUpdateInput = z.infer<typeof attendancePolicyUpdateInputSchema>;

export const attendanceEmployeeSchema = employeeReferenceSchema.extend({
  department: departmentSummarySchema,
});

export type AttendanceEmployee = z.infer<typeof attendanceEmployeeSchema>;

export const attendanceEmployeeListDataSchema = z.object({
  employees: z.array(attendanceEmployeeSchema),
});

export type AttendanceEmployeeListData = z.infer<typeof attendanceEmployeeListDataSchema>;

export const attendanceEmployeeDetailDataSchema = z.object({
  employee: attendanceEmployeeSchema,
  assignments: z.array(scheduleAssignmentSchema),
});

export type AttendanceEmployeeDetailData = z.infer<typeof attendanceEmployeeDetailDataSchema>;

function validateProposedTimes(
  value: { checkInAt?: string | null | undefined; checkOutAt?: string | null | undefined },
  context: z.RefinementCtx,
): void {
  if (value.checkOutAt && !value.checkInAt) {
    context.addIssue({
      code: 'custom',
      path: ['checkInAt'],
      message: 'A check-out time requires a check-in time.',
    });
  }

  if (
    value.checkInAt &&
    value.checkOutAt &&
    new Date(value.checkOutAt).getTime() <= new Date(value.checkInAt).getTime()
  ) {
    context.addIssue({
      code: 'custom',
      path: ['checkOutAt'],
      message: 'The check-out time must be later than the check-in time.',
    });
  }
}

function isTimeStatus(status: string | undefined): boolean {
  return status === 'PRESENT' || status === 'LATE' || status === 'HALF_DAY';
}

function isNonWorkingStatus(status: string | undefined): boolean {
  return (
    status === 'ABSENT' || status === 'ON_LEAVE' || status === 'HOLIDAY' || status === 'WEEKLY_OFF'
  );
}

export const attendanceRecordCreateInputSchema = z
  .object({
    employeeId: uuidSchema,
    attendanceDate: isoDateSchema,
    source: z.enum(['ADMIN', 'IMPORT']).default('ADMIN'),
    checkInAt: isoDateTimeSchema.nullable().optional(),
    checkOutAt: isoDateTimeSchema.nullable().optional(),
    status: attendanceStatusSchema.optional(),
    notes: boundedStringSchema(1000).nullable().optional(),
  })
  .superRefine((value, context) => {
    validateProposedTimes(value, context);

    if (isNonWorkingStatus(value.status) && (value.checkInAt || value.checkOutAt)) {
      context.addIssue({
        code: 'custom',
        path: ['status'],
        message: 'A non-working status cannot include check-in or check-out times.',
      });
    }

    if (isTimeStatus(value.status) && !value.checkInAt) {
      context.addIssue({
        code: 'custom',
        path: ['checkInAt'],
        message: 'A time-based status requires a check-in time.',
      });
    }
  });

export type AttendanceRecordCreateInput = z.infer<typeof attendanceRecordCreateInputSchema>;

export const attendanceRecordSchema = z.object({
  id: uuidSchema,
  organizationId: uuidSchema,
  employee: attendanceEmployeeSchema,
  attendanceDate: isoDateSchema,
  checkInAt: isoDateTimeSchema.nullable(),
  checkOutAt: isoDateTimeSchema.nullable(),
  source: attendanceSourceSchema,
  status: attendanceStatusSchema,
  workedMinutes: z.number().int().nonnegative(),
  breakMinutes: z.number().int().nonnegative(),
  lateMinutes: z.number().int().nonnegative(),
  notes: z.string().max(1000).nullable(),
  schedule: workScheduleSummarySchema.nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export type AttendanceRecord = z.infer<typeof attendanceRecordSchema>;

export const attendancePaginationSchema = z.object({
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1).max(100),
  total: z.number().int().nonnegative(),
  totalPages: z.number().int().nonnegative(),
});

export type AttendancePagination = z.infer<typeof attendancePaginationSchema>;

export const attendanceRecordListDataSchema = z.object({
  records: z.array(attendanceRecordSchema),
  pagination: attendancePaginationSchema,
});

export type AttendanceRecordListData = z.infer<typeof attendanceRecordListDataSchema>;

export const attendanceRecordDetailDataSchema = z.object({
  record: attendanceRecordSchema,
});

export type AttendanceRecordDetailData = z.infer<typeof attendanceRecordDetailDataSchema>;

export const attendanceStatusCountsSchema = z.record(
  attendanceStatusSchema,
  z.number().int().nonnegative(),
);

export type AttendanceStatusCounts = z.infer<typeof attendanceStatusCountsSchema>;

export const attendanceSummaryDataSchema = z.object({
  from: isoDateSchema,
  to: isoDateSchema,
  totals: z.object({
    recordedDays: z.number().int().nonnegative(),
    workedMinutes: z.number().int().nonnegative(),
    lateMinutes: z.number().int().nonnegative(),
  }),
  byStatus: attendanceStatusCountsSchema,
});

export type AttendanceSummaryData = z.infer<typeof attendanceSummaryDataSchema>;

export const attendanceDailyDataSchema = z.object({
  date: isoDateSchema,
  records: z.array(attendanceRecordSchema),
  pagination: attendancePaginationSchema,
  totals: z.object({
    recordedDays: z.number().int().nonnegative(),
    workedMinutes: z.number().int().nonnegative(),
    lateMinutes: z.number().int().nonnegative(),
  }),
  byStatus: attendanceStatusCountsSchema,
});

export type AttendanceDailyData = z.infer<typeof attendanceDailyDataSchema>;

export const attendanceMissingCheckoutsDataSchema = z.object({
  asOf: isoDateSchema,
  records: z.array(attendanceRecordSchema),
  pagination: attendancePaginationSchema,
});

export type AttendanceMissingCheckoutsData = z.infer<typeof attendanceMissingCheckoutsDataSchema>;

export const attendanceTodayDataSchema = z.object({
  date: isoDateSchema,
  timezone: timeZoneSchema,
  schedule: workScheduleSummarySchema.nullable(),
  holiday: holidaySummarySchema.nullable(),
  isWeeklyOff: z.boolean(),
  record: attendanceRecordSchema.nullable(),
  openRecord: attendanceRecordSchema.nullable(),
  policy: attendancePolicySchema,
  canCheckIn: z.boolean(),
  canCheckOut: z.boolean(),
  blockedReason: z.string().max(300).nullable(),
});

export type AttendanceTodayData = z.infer<typeof attendanceTodayDataSchema>;

export const attendanceCorrectionValuesSchema = z.object({
  checkInAt: isoDateTimeSchema.nullable(),
  checkOutAt: isoDateTimeSchema.nullable(),
  status: attendanceStatusSchema,
  notes: z.string().max(1000).nullable(),
});

export type AttendanceCorrectionValues = z.infer<typeof attendanceCorrectionValuesSchema>;

export const attendanceCorrectionCreateInputSchema = z
  .object({
    checkInAt: isoDateTimeSchema.nullable(),
    checkOutAt: isoDateTimeSchema.nullable(),
    status: attendanceStatusSchema,
    notes: boundedStringSchema(1000).nullable(),
    reason: boundedStringSchema(1000, 5),
  })
  .superRefine((value, context) => {
    validateProposedTimes(value, context);

    if (isNonWorkingStatus(value.status) && (value.checkInAt || value.checkOutAt)) {
      context.addIssue({
        code: 'custom',
        path: ['status'],
        message: 'A non-working status cannot include check-in or check-out times.',
      });
    }

    if (isTimeStatus(value.status) && !value.checkInAt) {
      context.addIssue({
        code: 'custom',
        path: ['checkInAt'],
        message: 'A time-based status requires a check-in time.',
      });
    }
  });

export type AttendanceCorrectionCreateInput = z.infer<typeof attendanceCorrectionCreateInputSchema>;

export const attendanceCorrectionDecisionInputSchema = z.object({
  reviewNote: boundedStringSchema(1000).nullable().optional(),
});

export type AttendanceCorrectionDecisionInput = z.infer<
  typeof attendanceCorrectionDecisionInputSchema
>;

export const attendanceCorrectionSchema = z.object({
  id: uuidSchema,
  organizationId: uuidSchema,
  attendanceRecordId: uuidSchema,
  attendanceDate: isoDateSchema,
  employee: attendanceEmployeeSchema,
  status: attendanceCorrectionStatusSchema,
  reason: z.string().min(1).max(1000),
  reviewNote: z.string().max(1000).nullable(),
  originalValues: attendanceCorrectionValuesSchema,
  proposedValues: attendanceCorrectionValuesSchema,
  requestedBy: employeeUserReferenceSchema,
  reviewedBy: employeeUserReferenceSchema.nullable(),
  reviewedAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export type AttendanceCorrection = z.infer<typeof attendanceCorrectionSchema>;

export const attendanceCorrectionListDataSchema = z.object({
  corrections: z.array(attendanceCorrectionSchema),
  pagination: attendancePaginationSchema,
});

export type AttendanceCorrectionListData = z.infer<typeof attendanceCorrectionListDataSchema>;

export const attendanceCorrectionDetailDataSchema = z.object({
  correction: attendanceCorrectionSchema,
  record: attendanceRecordSchema,
});

export type AttendanceCorrectionDetailData = z.infer<typeof attendanceCorrectionDetailDataSchema>;

function emptyQueryValueToUndefined(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }

  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

const optionalIsoDateQuery = z.preprocess(emptyQueryValueToUndefined, isoDateSchema.optional());

export const attendanceListQuerySchema = z
  .object({
    from: optionalIsoDateQuery,
    to: optionalIsoDateQuery,
    employeeId: z.preprocess(emptyQueryValueToUndefined, uuidSchema.optional()),
    departmentId: z.preprocess(emptyQueryValueToUndefined, uuidSchema.optional()),
    status: z.preprocess(emptyQueryValueToUndefined, attendanceStatusSchema.optional()),
    search: z.preprocess(
      emptyQueryValueToUndefined,
      z.string().trim().max(120, { error: 'Use 120 characters or fewer.' }).optional(),
    ),
    sortBy: z
      .enum(['attendanceDate', 'checkInAt', 'employeeName', 'status'])
      .default('attendanceDate'),
    sortDirection: z.enum(['asc', 'desc']).default('desc'),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
  })
  .superRefine((value, context) => {
    if (value.from && value.to && value.to < value.from) {
      context.addIssue({
        code: 'custom',
        path: ['to'],
        message: 'The end date cannot be before the start date.',
      });
    }
  });

export type AttendanceListQuery = z.infer<typeof attendanceListQuerySchema>;

export const attendanceSelfListQuerySchema = z
  .object({
    from: optionalIsoDateQuery,
    to: optionalIsoDateQuery,
    page: z.coerce.number().int().min(1).max(100000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
  })
  .superRefine((value, context) => {
    if (value.from && value.to && value.to < value.from) {
      context.addIssue({
        code: 'custom',
        path: ['to'],
        message: 'The end date cannot be before the start date.',
      });
    }
  });

export type AttendanceSelfListQuery = z.infer<typeof attendanceSelfListQuerySchema>;

export const attendanceSummaryQuerySchema = z
  .object({
    from: isoDateSchema,
    to: isoDateSchema,
    employeeId: z.preprocess(emptyQueryValueToUndefined, uuidSchema.optional()),
    departmentId: z.preprocess(emptyQueryValueToUndefined, uuidSchema.optional()),
  })
  .superRefine((value, context) => {
    if (value.to < value.from) {
      context.addIssue({
        code: 'custom',
        path: ['to'],
        message: 'The end date cannot be before the start date.',
      });
    }
  });

export type AttendanceSummaryQuery = z.infer<typeof attendanceSummaryQuerySchema>;

export const attendanceDailyQuerySchema = z.object({
  date: isoDateSchema,
  departmentId: z.preprocess(emptyQueryValueToUndefined, uuidSchema.optional()),
  status: z.preprocess(emptyQueryValueToUndefined, attendanceStatusSchema.optional()),
  search: z.preprocess(
    emptyQueryValueToUndefined,
    z.string().trim().max(120, { error: 'Use 120 characters or fewer.' }).optional(),
  ),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type AttendanceDailyQuery = z.infer<typeof attendanceDailyQuerySchema>;

export const attendanceMissingCheckoutsQuerySchema = z.object({
  asOf: optionalIsoDateQuery,
  employeeId: z.preprocess(emptyQueryValueToUndefined, uuidSchema.optional()),
  departmentId: z.preprocess(emptyQueryValueToUndefined, uuidSchema.optional()),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type AttendanceMissingCheckoutsQuery = z.infer<typeof attendanceMissingCheckoutsQuerySchema>;

export const attendanceEmployeeListQuerySchema = z.object({
  search: z.preprocess(
    emptyQueryValueToUndefined,
    z.string().trim().max(120, { error: 'Use 120 characters or fewer.' }).optional(),
  ),
  departmentId: z.preprocess(emptyQueryValueToUndefined, uuidSchema.optional()),
  includeTerminated: z
    .preprocess(emptyQueryValueToUndefined, z.enum(['true', 'false']).optional())
    .transform((value) => value === 'true'),
});

export type AttendanceEmployeeListQuery = z.infer<typeof attendanceEmployeeListQuerySchema>;

export const attendanceCorrectionListQuerySchema = z.object({
  status: z.preprocess(emptyQueryValueToUndefined, attendanceCorrectionStatusSchema.optional()),
  employeeId: z.preprocess(emptyQueryValueToUndefined, uuidSchema.optional()),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type AttendanceCorrectionListQuery = z.infer<typeof attendanceCorrectionListQuerySchema>;

export const holidayListQuerySchema = z
  .object({
    from: optionalIsoDateQuery,
    to: optionalIsoDateQuery,
    departmentId: z.preprocess(emptyQueryValueToUndefined, uuidSchema.optional()),
  })
  .superRefine((value, context) => {
    if (value.from && value.to && value.to < value.from) {
      context.addIssue({
        code: 'custom',
        path: ['to'],
        message: 'The end date cannot be before the start date.',
      });
    }
  });

export type HolidayListQuery = z.infer<typeof holidayListQuerySchema>;
