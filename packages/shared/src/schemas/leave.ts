import { z } from 'zod';
import {
  boundedStringSchema,
  entityCodeSchema,
  isoDateSchema,
  isoDateTimeSchema,
  uuidSchema,
} from './common.js';
import {
  departmentSummarySchema,
  employeeReferenceSchema,
  employeeUserReferenceSchema,
  employmentTypeSchema,
} from './people.js';

/**
 * Phase 6 leave contracts.
 *
 * Leave dates are date-only calendar values. They are never derived from a
 * browser-local timestamp or converted through a UTC instant. Quantities are
 * day values with a half-day granularity; the API returns them as numbers and
 * persists them as exact PostgreSQL decimals.
 */
export const LEAVE_REQUEST_STATUSES = [
  'DRAFT',
  'PENDING',
  'APPROVED',
  'REJECTED',
  'CANCELLED',
] as const;

export const leaveRequestStatusSchema = z.enum(LEAVE_REQUEST_STATUSES);

export type LeaveRequestStatus = z.infer<typeof leaveRequestStatusSchema>;

export const LEAVE_REQUEST_ACTIVE_STATUSES = ['PENDING', 'APPROVED'] as const;

export const LEAVE_CANCELLATION_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;

export const leaveCancellationStatusSchema = z.enum(LEAVE_CANCELLATION_STATUSES);

export type LeaveCancellationStatus = z.infer<typeof leaveCancellationStatusSchema>;

export const HALF_DAY_PERIODS = ['MORNING', 'AFTERNOON'] as const;

export const halfDayPeriodSchema = z.enum(HALF_DAY_PERIODS);

export type HalfDayPeriod = z.infer<typeof halfDayPeriodSchema>;

export const LEAVE_BALANCE_TRANSACTION_TYPES = [
  'OPENING',
  'GRANT',
  'ADJUSTMENT',
  'CARRY_FORWARD',
  'LEAVE_USED',
  'LEAVE_REVERSAL',
] as const;

export const leaveBalanceTransactionTypeSchema = z.enum(LEAVE_BALANCE_TRANSACTION_TYPES);

export type LeaveBalanceTransactionType = z.infer<typeof leaveBalanceTransactionTypeSchema>;

export const MANUAL_BALANCE_TRANSACTION_TYPES = [
  'OPENING',
  'GRANT',
  'ADJUSTMENT',
  'CARRY_FORWARD',
] as const;

export const manualBalanceTransactionTypeSchema = z.enum(MANUAL_BALANCE_TRANSACTION_TYPES);

export type ManualBalanceTransactionType = z.infer<typeof manualBalanceTransactionTypeSchema>;

export const LEAVE_GRANT_METHODS = ['MANUAL', 'ANNUAL_GRANT'] as const;

export const leaveGrantMethodSchema = z.enum(LEAVE_GRANT_METHODS);

export type LeaveGrantMethod = z.infer<typeof leaveGrantMethodSchema>;

export const leaveYearSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{4}$/, { error: 'Use a leave year such as 2026-2027.' })
  .refine(
    (value) => {
      const [start, end] = value.split('-').map(Number);
      return start !== undefined && end !== undefined && end === start + 1;
    },
    { error: 'The leave year must span consecutive calendar years.' },
  );

export type LeaveYear = z.infer<typeof leaveYearSchema>;

const dayQuantitySchema = z
  .number()
  .finite()
  .min(0, { error: 'Days cannot be negative.' })
  .max(366, { error: 'Use 366 days or fewer.' })
  .multipleOf(0.5, { error: 'Use half-day increments.' });

const signedDayQuantitySchema = z
  .number()
  .finite()
  .min(-366, { error: 'Use -366 days or more.' })
  .max(366, { error: 'Use 366 days or fewer.' })
  .multipleOf(0.5, { error: 'Use half-day increments.' })
  .refine((value) => value !== 0, { error: 'Enter a non-zero quantity.' });

function emptyQueryValueToUndefined(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }

  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

const optionalIsoDateQuery = z.preprocess(emptyQueryValueToUndefined, isoDateSchema.optional());
const optionalUuidQuery = z.preprocess(emptyQueryValueToUndefined, uuidSchema.optional());
const optionalLeaveYearQuery = z.preprocess(emptyQueryValueToUndefined, leaveYearSchema.optional());

// Leave types ---------------------------------------------------------------

export const leaveTypeCreateInputSchema = z.object({
  name: boundedStringSchema(120, 2),
  code: entityCodeSchema,
  description: boundedStringSchema(500).nullable().optional(),
  isPaid: z.boolean().default(true),
  allowHalfDay: z.boolean().default(true),
  requiresApproval: z.boolean().default(true),
  applicableEmploymentTypes: z
    .array(employmentTypeSchema)
    .min(1, { error: 'Select at least one employment type.' })
    .max(4)
    .default(['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN']),
});

export type LeaveTypeCreateInput = z.infer<typeof leaveTypeCreateInputSchema>;

export const leaveTypeUpdateInputSchema = z
  .object({
    name: boundedStringSchema(120, 2).optional(),
    code: entityCodeSchema.optional(),
    description: boundedStringSchema(500).nullable().optional(),
    isPaid: z.boolean().optional(),
    allowHalfDay: z.boolean().optional(),
    requiresApproval: z.boolean().optional(),
    applicableEmploymentTypes: z
      .array(employmentTypeSchema)
      .min(1, { error: 'Select at least one employment type.' })
      .max(4)
      .optional(),
  })
  .superRefine((value, context) => {
    if (!Object.values(value).some((entry) => entry !== undefined)) {
      context.addIssue({
        code: 'custom',
        message: 'Provide at least one field to update.',
      });
    }
  });

export type LeaveTypeUpdateInput = z.infer<typeof leaveTypeUpdateInputSchema>;

export const leaveTypeStatusInputSchema = z.object({
  isActive: z.boolean(),
});

export type LeaveTypeStatusInput = z.infer<typeof leaveTypeStatusInputSchema>;

export const leaveTypeSummarySchema = z.object({
  id: uuidSchema,
  name: z.string().min(1).max(120),
  code: z.string().min(1).max(24),
  isPaid: z.boolean(),
});

export type LeaveTypeSummary = z.infer<typeof leaveTypeSummarySchema>;

export const leaveTypeSchema = z.object({
  id: uuidSchema,
  organizationId: uuidSchema,
  name: z.string().min(1).max(120),
  code: z.string().min(1).max(24),
  description: z.string().max(500).nullable(),
  isPaid: z.boolean(),
  allowHalfDay: z.boolean(),
  requiresApproval: z.boolean(),
  applicableEmploymentTypes: z.array(employmentTypeSchema),
  isActive: z.boolean(),
  policyCount: z.number().int().nonnegative(),
  activePolicyCount: z.number().int().nonnegative(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export type LeaveType = z.infer<typeof leaveTypeSchema>;

export const leaveTypeListDataSchema = z.object({
  leaveTypes: z.array(leaveTypeSchema),
});

export type LeaveTypeListData = z.infer<typeof leaveTypeListDataSchema>;

export const leaveTypeDetailDataSchema = z.object({
  leaveType: leaveTypeSchema,
});

export type LeaveTypeDetailData = z.infer<typeof leaveTypeDetailDataSchema>;

// Leave policies ------------------------------------------------------------

export const leavePolicyCreateInputSchema = z
  .object({
    leaveTypeId: uuidSchema,
    name: boundedStringSchema(120, 2),
    description: boundedStringSchema(500).nullable().optional(),
    leaveYearStartMonth: z.number().int().min(1).max(12).default(1),
    annualEntitlementDays: dayQuantitySchema,
    grantMethod: leaveGrantMethodSchema.default('MANUAL'),
    carryForwardAllowed: z.boolean().default(false),
    maxCarryForwardDays: dayQuantitySchema.default(0),
    maxConsecutiveDays: z.number().int().min(1).max(366).default(30),
    allowNegativeBalance: z.boolean().default(false),
    requiresCancellationApproval: z.boolean().default(true),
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

    if (!value.carryForwardAllowed && value.maxCarryForwardDays > 0) {
      context.addIssue({
        code: 'custom',
        path: ['maxCarryForwardDays'],
        message: 'Enable carry forward before setting a maximum.',
      });
    }
  });

export type LeavePolicyCreateInput = z.infer<typeof leavePolicyCreateInputSchema>;

export const leavePolicyUpdateInputSchema = z
  .object({
    name: boundedStringSchema(120, 2).optional(),
    description: boundedStringSchema(500).nullable().optional(),
    leaveYearStartMonth: z.number().int().min(1).max(12).optional(),
    annualEntitlementDays: dayQuantitySchema.optional(),
    grantMethod: leaveGrantMethodSchema.optional(),
    carryForwardAllowed: z.boolean().optional(),
    maxCarryForwardDays: dayQuantitySchema.optional(),
    maxConsecutiveDays: z.number().int().min(1).max(366).optional(),
    allowNegativeBalance: z.boolean().optional(),
    requiresCancellationApproval: z.boolean().optional(),
    effectiveFrom: isoDateSchema.optional(),
    effectiveTo: isoDateSchema.nullable().optional(),
  })
  .superRefine((value, context) => {
    if (!Object.values(value).some((entry) => entry !== undefined)) {
      context.addIssue({
        code: 'custom',
        message: 'Provide at least one field to update.',
      });
    }

    if (value.effectiveFrom && value.effectiveTo && value.effectiveTo < value.effectiveFrom) {
      context.addIssue({
        code: 'custom',
        path: ['effectiveTo'],
        message: 'The effective end date cannot be before the start date.',
      });
    }
  });

export type LeavePolicyUpdateInput = z.infer<typeof leavePolicyUpdateInputSchema>;

export const leavePolicyStatusInputSchema = z.object({
  isActive: z.boolean(),
});

export type LeavePolicyStatusInput = z.infer<typeof leavePolicyStatusInputSchema>;

export const leavePolicySummarySchema = z.object({
  id: uuidSchema,
  name: z.string().min(1).max(120),
  leaveType: leaveTypeSummarySchema,
  annualEntitlementDays: z.number().nonnegative(),
  leaveYearStartMonth: z.number().int().min(1).max(12),
  effectiveFrom: isoDateSchema,
  effectiveTo: isoDateSchema.nullable(),
  isActive: z.boolean(),
});

export type LeavePolicySummary = z.infer<typeof leavePolicySummarySchema>;

export const leavePolicySchema = z.object({
  id: uuidSchema,
  organizationId: uuidSchema,
  name: z.string().min(1).max(120),
  description: z.string().max(500).nullable(),
  leaveType: leaveTypeSummarySchema,
  leaveYearStartMonth: z.number().int().min(1).max(12),
  annualEntitlementDays: z.number().nonnegative(),
  grantMethod: leaveGrantMethodSchema,
  carryForwardAllowed: z.boolean(),
  maxCarryForwardDays: z.number().nonnegative(),
  maxConsecutiveDays: z.number().int().positive(),
  allowNegativeBalance: z.boolean(),
  requiresCancellationApproval: z.boolean(),
  effectiveFrom: isoDateSchema,
  effectiveTo: isoDateSchema.nullable(),
  isActive: z.boolean(),
  assignmentCount: z.number().int().nonnegative(),
  activeAssignmentCount: z.number().int().nonnegative(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export type LeavePolicy = z.infer<typeof leavePolicySchema>;

export const leavePolicyListDataSchema = z.object({
  policies: z.array(leavePolicySchema),
});

export type LeavePolicyListData = z.infer<typeof leavePolicyListDataSchema>;

export const leavePolicyDetailDataSchema = z.object({
  policy: leavePolicySchema,
  assignments: z.array(z.lazy(() => leavePolicyAssignmentSchema)),
});

export type LeavePolicyDetailData = z.infer<typeof leavePolicyDetailDataSchema>;

// Policy assignments --------------------------------------------------------

export const leavePolicyAssignmentCreateInputSchema = z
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

export type LeavePolicyAssignmentCreateInput = z.infer<
  typeof leavePolicyAssignmentCreateInputSchema
>;

export const leavePolicyAssignmentEndInputSchema = z.object({
  effectiveTo: isoDateSchema,
});

export type LeavePolicyAssignmentEndInput = z.infer<typeof leavePolicyAssignmentEndInputSchema>;

export const leavePolicyAssignmentListQuerySchema = z.object({
  employeeId: optionalUuidQuery,
  leaveTypeId: optionalUuidQuery,
  includeEnded: z
    .preprocess(emptyQueryValueToUndefined, z.enum(['true', 'false']).optional())
    .transform((value) => value === 'true'),
});

export type LeavePolicyAssignmentListQuery = z.infer<typeof leavePolicyAssignmentListQuerySchema>;

export const leavePolicyAssignmentSchema = z.object({
  id: uuidSchema,
  organizationId: uuidSchema,
  employee: employeeReferenceSchema,
  policy: leavePolicySummarySchema,
  effectiveFrom: isoDateSchema,
  effectiveTo: isoDateSchema.nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export type LeavePolicyAssignment = z.infer<typeof leavePolicyAssignmentSchema>;

export const leavePolicyAssignmentDetailDataSchema = z.object({
  assignment: leavePolicyAssignmentSchema,
});

export type LeavePolicyAssignmentDetailData = z.infer<typeof leavePolicyAssignmentDetailDataSchema>;

export const leavePolicyAssignmentListDataSchema = z.object({
  assignments: z.array(leavePolicyAssignmentSchema),
});

export type LeavePolicyAssignmentListData = z.infer<typeof leavePolicyAssignmentListDataSchema>;

// Balances ------------------------------------------------------------------

export const leaveBalanceSchema = z.object({
  id: uuidSchema,
  organizationId: uuidSchema,
  employee: employeeReferenceSchema.extend({
    department: departmentSummarySchema,
  }),
  leaveType: leaveTypeSummarySchema,
  leaveYear: leaveYearSchema,
  openingBalance: z.number(),
  grantedBalance: z.number(),
  adjustedBalance: z.number(),
  usedBalance: z.number().nonnegative(),
  availableBalance: z.number(),
  pendingBalance: z.number().nonnegative(),
  remainingBalance: z.number(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export type LeaveBalance = z.infer<typeof leaveBalanceSchema>;

export const leaveBalanceListDataSchema = z.object({
  employee: employeeReferenceSchema.extend({
    department: departmentSummarySchema,
  }),
  leaveYear: leaveYearSchema,
  balances: z.array(leaveBalanceSchema),
  assignments: z.array(leavePolicyAssignmentSchema),
});

export type LeaveBalanceListData = z.infer<typeof leaveBalanceListDataSchema>;

export const leaveBalanceAdjustmentInputSchema = z.object({
  employeeId: uuidSchema,
  leaveTypeId: uuidSchema,
  effectiveDate: isoDateSchema,
  transactionType: manualBalanceTransactionTypeSchema,
  quantity: signedDayQuantitySchema,
  reason: boundedStringSchema(1000, 5),
});

export type LeaveBalanceAdjustmentInput = z.infer<typeof leaveBalanceAdjustmentInputSchema>;

export const leaveBalanceTransactionSchema = z.object({
  id: uuidSchema,
  organizationId: uuidSchema,
  employee: employeeReferenceSchema,
  leaveType: leaveTypeSummarySchema,
  leaveYear: leaveYearSchema,
  leaveRequestId: uuidSchema.nullable(),
  transactionType: leaveBalanceTransactionTypeSchema,
  quantity: z.number(),
  effectiveDate: isoDateSchema,
  reason: z.string().min(1).max(1000),
  actor: employeeUserReferenceSchema.nullable(),
  reversalOfTransactionId: uuidSchema.nullable(),
  createdAt: isoDateTimeSchema,
});

export type LeaveBalanceTransaction = z.infer<typeof leaveBalanceTransactionSchema>;

export const leaveBalanceAdjustmentDataSchema = z.object({
  transaction: leaveBalanceTransactionSchema,
  balance: leaveBalanceSchema,
});

export type LeaveBalanceAdjustmentData = z.infer<typeof leaveBalanceAdjustmentDataSchema>;

export const leaveBalanceTransactionListDataSchema = z.object({
  balance: leaveBalanceSchema.nullable(),
  transactions: z.array(leaveBalanceTransactionSchema),
  pagination: z.object({
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1).max(100),
    total: z.number().int().nonnegative(),
    totalPages: z.number().int().nonnegative(),
  }),
});

export type LeaveBalanceTransactionListData = z.infer<typeof leaveBalanceTransactionListDataSchema>;

export const leaveBalanceTransactionQuerySchema = z.object({
  leaveYear: optionalLeaveYearQuery,
  leaveTypeId: optionalUuidQuery,
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type LeaveBalanceTransactionQuery = z.infer<typeof leaveBalanceTransactionQuerySchema>;

export const leaveBalanceQuerySchema = z.object({
  leaveYear: optionalLeaveYearQuery,
});

export type LeaveBalanceQuery = z.infer<typeof leaveBalanceQuerySchema>;

// Requests ------------------------------------------------------------------

const halfDayFields = {
  isHalfDay: z.boolean().default(false),
  halfDayPeriod: halfDayPeriodSchema.nullable().optional(),
};

function validateHalfDay(
  value: {
    startDate?: string | undefined;
    endDate?: string | undefined;
    isHalfDay?: boolean | undefined;
    halfDayPeriod?: string | null | undefined;
  },
  context: z.RefinementCtx,
): void {
  if (value.isHalfDay) {
    if (
      value.startDate !== undefined &&
      value.endDate !== undefined &&
      value.startDate !== value.endDate
    ) {
      context.addIssue({
        code: 'custom',
        path: ['endDate'],
        message: 'A half-day request must start and end on the same date.',
      });
    }

    if (!value.halfDayPeriod) {
      context.addIssue({
        code: 'custom',
        path: ['halfDayPeriod'],
        message: 'Select morning or afternoon for a half-day request.',
      });
    }
  } else if (value.halfDayPeriod) {
    context.addIssue({
      code: 'custom',
      path: ['halfDayPeriod'],
      message: 'A half-day period is only valid for a half-day request.',
    });
  }

  if (
    value.startDate !== undefined &&
    value.endDate !== undefined &&
    value.endDate < value.startDate
  ) {
    context.addIssue({
      code: 'custom',
      path: ['endDate'],
      message: 'The end date cannot be before the start date.',
    });
  }
}

export const leaveRequestCreateInputSchema = z
  .object({
    leaveTypeId: uuidSchema,
    employeeId: uuidSchema.optional(),
    startDate: isoDateSchema,
    endDate: isoDateSchema,
    ...halfDayFields,
    reason: boundedStringSchema(1000, 5),
    submitNow: z.boolean().default(true),
  })
  .superRefine(validateHalfDay);

export type LeaveRequestCreateInput = z.infer<typeof leaveRequestCreateInputSchema>;

export const leaveRequestPreviewInputSchema = z
  .object({
    leaveTypeId: uuidSchema,
    employeeId: uuidSchema.optional(),
    startDate: isoDateSchema,
    endDate: isoDateSchema,
    ...halfDayFields,
  })
  .superRefine(validateHalfDay);

export type LeaveRequestPreviewInput = z.infer<typeof leaveRequestPreviewInputSchema>;

export const leaveRequestDecisionInputSchema = z.object({
  reviewNote: boundedStringSchema(1000).nullable().optional(),
});

export type LeaveRequestDecisionInput = z.infer<typeof leaveRequestDecisionInputSchema>;

export const leaveRequestCancelInputSchema = z.object({
  reason: boundedStringSchema(1000, 5),
});

export type LeaveRequestCancelInput = z.infer<typeof leaveRequestCancelInputSchema>;

export const leaveRequestCancellationRequestInputSchema = z.object({
  reason: boundedStringSchema(1000, 5),
});

export type LeaveRequestCancellationRequestInput = z.infer<
  typeof leaveRequestCancellationRequestInputSchema
>;

export const leaveRequestSubmitInputSchema = z.object({});

export type LeaveRequestSubmitInput = z.infer<typeof leaveRequestSubmitInputSchema>;

export const leaveExcludedDateSchema = z.object({
  date: isoDateSchema,
  reason: z.enum(['HOLIDAY', 'WEEKLY_OFF']),
});

export type LeaveExcludedDate = z.infer<typeof leaveExcludedDateSchema>;

export const leaveCalculationSchema = z.object({
  version: z.literal(1),
  leaveYear: leaveYearSchema,
  totalDays: z.number().nonnegative(),
  workingDates: z.array(isoDateSchema),
  excludedDates: z.array(leaveExcludedDateSchema),
  leaveType: leaveTypeSummarySchema,
  policy: z
    .object({
      id: uuidSchema,
      name: z.string().min(1).max(120),
      annualEntitlementDays: z.number().nonnegative(),
      allowNegativeBalance: z.boolean(),
      requiresCancellationApproval: z.boolean(),
    })
    .nullable(),
  scheduleIds: z.array(uuidSchema),
});

export type LeaveCalculation = z.infer<typeof leaveCalculationSchema>;

export const leaveRequestPreviewDataSchema = z.object({
  leaveType: leaveTypeSummarySchema,
  calculation: leaveCalculationSchema,
  balance: z
    .object({
      availableBalance: z.number(),
      pendingBalance: z.number().nonnegative(),
      remainingBalance: z.number(),
    })
    .nullable(),
  projectedBalance: z.number().nullable(),
  sufficientBalance: z.boolean(),
  requiresApproval: z.boolean(),
  warnings: z.array(z.string().max(300)),
});

export type LeaveRequestPreviewData = z.infer<typeof leaveRequestPreviewDataSchema>;

export const leaveAttendanceConflictSchema = z.object({
  attendanceRecordId: uuidSchema,
  date: isoDateSchema,
  status: z.string().min(1).max(40),
  checkInAt: isoDateTimeSchema.nullable(),
  checkOutAt: isoDateTimeSchema.nullable(),
});

export type LeaveAttendanceConflict = z.infer<typeof leaveAttendanceConflictSchema>;

export const leaveRequestSchema = z.object({
  id: uuidSchema,
  organizationId: uuidSchema,
  employee: employeeReferenceSchema.extend({
    department: departmentSummarySchema,
  }),
  leaveType: leaveTypeSummarySchema,
  policy: leavePolicySummarySchema.nullable(),
  startDate: isoDateSchema,
  endDate: isoDateSchema,
  totalDays: z.number().positive(),
  isHalfDay: z.boolean(),
  halfDayPeriod: halfDayPeriodSchema.nullable(),
  reason: z.string().min(1).max(1000),
  status: leaveRequestStatusSchema,
  calculation: leaveCalculationSchema,
  createdBy: employeeUserReferenceSchema.nullable(),
  submittedBy: employeeUserReferenceSchema.nullable(),
  submittedAt: isoDateTimeSchema.nullable(),
  reviewedBy: employeeUserReferenceSchema.nullable(),
  reviewedAt: isoDateTimeSchema.nullable(),
  reviewNote: z.string().max(1000).nullable(),
  cancelledAt: isoDateTimeSchema.nullable(),
  cancellationStatus: leaveCancellationStatusSchema.nullable(),
  cancellationReason: z.string().max(1000).nullable(),
  cancellationRequestedAt: isoDateTimeSchema.nullable(),
  cancellationRequestedBy: employeeUserReferenceSchema.nullable(),
  cancellationReviewedAt: isoDateTimeSchema.nullable(),
  cancellationReviewedBy: employeeUserReferenceSchema.nullable(),
  cancellationReviewNote: z.string().max(1000).nullable(),
  attendanceConflicts: z.array(leaveAttendanceConflictSchema),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export type LeaveRequest = z.infer<typeof leaveRequestSchema>;

export const leaveRequestListDataSchema = z.object({
  requests: z.array(leaveRequestSchema),
  pagination: z.object({
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1).max(100),
    total: z.number().int().nonnegative(),
    totalPages: z.number().int().nonnegative(),
  }),
});

export type LeaveRequestListData = z.infer<typeof leaveRequestListDataSchema>;

export const leaveRequestDetailDataSchema = z.object({
  request: leaveRequestSchema,
});

export type LeaveRequestDetailData = z.infer<typeof leaveRequestDetailDataSchema>;

export const leaveRequestListQuerySchema = z
  .object({
    status: z.preprocess(emptyQueryValueToUndefined, leaveRequestStatusSchema.optional()),
    employeeId: optionalUuidQuery,
    departmentId: optionalUuidQuery,
    leaveTypeId: optionalUuidQuery,
    from: optionalIsoDateQuery,
    to: optionalIsoDateQuery,
    search: z.preprocess(
      emptyQueryValueToUndefined,
      z.string().trim().max(120, { error: 'Use 120 characters or fewer.' }).optional(),
    ),
    sortBy: z.enum(['submittedAt', 'startDate', 'employeeName', 'status']).default('submittedAt'),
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

export type LeaveRequestListQuery = z.infer<typeof leaveRequestListQuerySchema>;

export const leaveSelfRequestListQuerySchema = z.object({
  status: z.preprocess(emptyQueryValueToUndefined, leaveRequestStatusSchema.optional()),
  leaveTypeId: optionalUuidQuery,
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type LeaveSelfRequestListQuery = z.infer<typeof leaveSelfRequestListQuerySchema>;

export const leaveEmployeeListQuerySchema = z.object({
  search: z.preprocess(
    emptyQueryValueToUndefined,
    z.string().trim().max(120, { error: 'Use 120 characters or fewer.' }).optional(),
  ),
  departmentId: optionalUuidQuery,
  includeTerminated: z
    .preprocess(emptyQueryValueToUndefined, z.enum(['true', 'false']).optional())
    .transform((value) => value === 'true'),
});

export type LeaveEmployeeListQuery = z.infer<typeof leaveEmployeeListQuerySchema>;

export const leaveEmployeeSchema = employeeReferenceSchema.extend({
  department: departmentSummarySchema,
});

export type LeaveEmployee = z.infer<typeof leaveEmployeeSchema>;

export const leaveEmployeeListDataSchema = z.object({
  employees: z.array(leaveEmployeeSchema),
});

export type LeaveEmployeeListData = z.infer<typeof leaveEmployeeListDataSchema>;

// Reports -------------------------------------------------------------------

export const leaveReportQuerySchema = z
  .object({
    from: isoDateSchema,
    to: isoDateSchema,
    departmentId: optionalUuidQuery,
    leaveTypeId: optionalUuidQuery,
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

export type LeaveReportQuery = z.infer<typeof leaveReportQuerySchema>;

export const leaveEmployeeReportDataSchema = z.object({
  from: isoDateSchema,
  to: isoDateSchema,
  rows: z.array(
    z.object({
      employee: employeeReferenceSchema.extend({
        department: departmentSummarySchema,
      }),
      approvedDays: z.number().nonnegative(),
      pendingDays: z.number().nonnegative(),
      approvedRequests: z.number().int().nonnegative(),
      pendingRequests: z.number().int().nonnegative(),
    }),
  ),
});

export type LeaveEmployeeReportData = z.infer<typeof leaveEmployeeReportDataSchema>;

export const leaveDepartmentReportDataSchema = z.object({
  from: isoDateSchema,
  to: isoDateSchema,
  rows: z.array(
    z.object({
      department: departmentSummarySchema.nullable(),
      approvedDays: z.number().nonnegative(),
      pendingDays: z.number().nonnegative(),
      employees: z.number().int().nonnegative(),
    }),
  ),
});

export type LeaveDepartmentReportData = z.infer<typeof leaveDepartmentReportDataSchema>;

export const leaveUtilizationReportDataSchema = z.object({
  from: isoDateSchema,
  to: isoDateSchema,
  rows: z.array(
    z.object({
      leaveType: leaveTypeSummarySchema,
      approvedDays: z.number().nonnegative(),
      approvedRequests: z.number().int().nonnegative(),
      employees: z.number().int().nonnegative(),
    }),
  ),
});

export type LeaveUtilizationReportData = z.infer<typeof leaveUtilizationReportDataSchema>;

export const leavePendingReportDataSchema = z.object({
  asOf: isoDateSchema,
  totals: z.object({
    requests: z.number().int().nonnegative(),
    days: z.number().nonnegative(),
  }),
  byLeaveType: z.array(
    z.object({
      leaveType: leaveTypeSummarySchema,
      requests: z.number().int().nonnegative(),
      days: z.number().nonnegative(),
    }),
  ),
  byDepartment: z.array(
    z.object({
      department: departmentSummarySchema.nullable(),
      requests: z.number().int().nonnegative(),
      days: z.number().nonnegative(),
    }),
  ),
  requests: z.array(leaveRequestSchema),
});

export type LeavePendingReportData = z.infer<typeof leavePendingReportDataSchema>;
