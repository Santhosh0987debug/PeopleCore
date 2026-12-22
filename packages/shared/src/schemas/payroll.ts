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
 * Phase 7 payroll contracts.
 *
 * Money is persisted as exact PostgreSQL decimals and exposed as numbers in
 * currency units. Calculation snapshots carry the explicit currency, precision,
 * policy, salary segments, attendance/leave summaries, and component lines so
 * finalized payroll never depends on later changes to source records.
 */
export const PAYROLL_COMPONENT_TYPES = ['EARNING', 'DEDUCTION'] as const;
export const payrollComponentTypeSchema = z.enum(PAYROLL_COMPONENT_TYPES);
export type PayrollComponentType = z.infer<typeof payrollComponentTypeSchema>;

export const PAYROLL_CALCULATION_TYPES = ['FIXED', 'PERCENTAGE'] as const;
export const payrollCalculationTypeSchema = z.enum(PAYROLL_CALCULATION_TYPES);
export type PayrollCalculationType = z.infer<typeof payrollCalculationTypeSchema>;

export const PAYROLL_PERCENTAGE_BASES = ['BASIC', 'GROSS_EARNINGS'] as const;
export const payrollPercentageBaseSchema = z.enum(PAYROLL_PERCENTAGE_BASES);
export type PayrollPercentageBase = z.infer<typeof payrollPercentageBaseSchema>;

export const PAYROLL_ROUNDING_MODES = ['HALF_UP', 'HALF_EVEN', 'FLOOR', 'CEIL'] as const;
export const payrollRoundingModeSchema = z.enum(PAYROLL_ROUNDING_MODES);
export type PayrollRoundingMode = z.infer<typeof payrollRoundingModeSchema>;

export const PAYROLL_FREQUENCIES = ['MONTHLY', 'BIWEEKLY', 'WEEKLY'] as const;
export const payrollFrequencySchema = z.enum(PAYROLL_FREQUENCIES);
export type PayrollFrequency = z.infer<typeof payrollFrequencySchema>;

export const PAYROLL_PAY_BASES = ['CALENDAR_DAYS', 'FIXED_30_DAYS'] as const;
export const payrollPayBasisSchema = z.enum(PAYROLL_PAY_BASES);
export type PayrollPayBasis = z.infer<typeof payrollPayBasisSchema>;

export const PAYROLL_RUN_STATUSES = [
  'DRAFT',
  'PROCESSING',
  'REVIEWED',
  'APPROVED',
  'PAID',
  'CANCELLED',
] as const;
export const payrollRunStatusSchema = z.enum(PAYROLL_RUN_STATUSES);
export type PayrollRunStatus = z.infer<typeof payrollRunStatusSchema>;

export const PAYROLL_PAYMENT_STATUSES = ['PENDING', 'PAID', 'FAILED'] as const;
export const payrollPaymentStatusSchema = z.enum(PAYROLL_PAYMENT_STATUSES);
export type PayrollPaymentStatus = z.infer<typeof payrollPaymentStatusSchema>;

export const PAYROLL_ADJUSTMENT_TYPES = ['EARNING', 'DEDUCTION'] as const;
export const payrollAdjustmentTypeSchema = z.enum(PAYROLL_ADJUSTMENT_TYPES);
export type PayrollAdjustmentType = z.infer<typeof payrollAdjustmentTypeSchema>;

export const PAYROLL_ADJUSTMENT_STATUSES = ['ACTIVE', 'REVERSED'] as const;
export const payrollAdjustmentStatusSchema = z.enum(PAYROLL_ADJUSTMENT_STATUSES);
export type PayrollAdjustmentStatus = z.infer<typeof payrollAdjustmentStatusSchema>;

function emptyQueryValueToUndefined(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

const optionalIsoDateQuery = z.preprocess(emptyQueryValueToUndefined, isoDateSchema.optional());
const optionalUuidQuery = z.preprocess(emptyQueryValueToUndefined, uuidSchema.optional());
const currencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, { error: 'Use a three-letter ISO currency code.' });

const paginationShape = {
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
};

// Policy ---------------------------------------------------------------------

export const payrollPolicySchema = z.object({
  organizationId: uuidSchema,
  currency: z.string().regex(/^[A-Z]{3}$/),
  currencyPrecision: z.number().int().min(0).max(4),
  roundingMode: payrollRoundingModeSchema,
  frequency: payrollFrequencySchema,
  payBasis: payrollPayBasisSchema,
  fixedMonthDays: z.number().int().min(1).max(31),
  absenceDeductionEnabled: z.boolean(),
  lateDeductionEnabled: z.boolean(),
  lateGraceMinutes: z.number().int().min(0).max(600),
  lateOccurrencesPerDay: z.number().int().min(1).max(31),
  unpaidLeaveDeductionEnabled: z.boolean(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type PayrollPolicy = z.infer<typeof payrollPolicySchema>;

export const payrollPolicyUpdateInputSchema = z
  .object({
    currency: currencySchema.optional(),
    currencyPrecision: z.number().int().min(0).max(4).optional(),
    roundingMode: payrollRoundingModeSchema.optional(),
    frequency: payrollFrequencySchema.optional(),
    payBasis: payrollPayBasisSchema.optional(),
    fixedMonthDays: z.number().int().min(1).max(31).optional(),
    absenceDeductionEnabled: z.boolean().optional(),
    lateDeductionEnabled: z.boolean().optional(),
    lateGraceMinutes: z.number().int().min(0).max(600).optional(),
    lateOccurrencesPerDay: z.number().int().min(1).max(31).optional(),
    unpaidLeaveDeductionEnabled: z.boolean().optional(),
  })
  .superRefine((value, context) => {
    if (!Object.values(value).some((entry) => entry !== undefined)) {
      context.addIssue({ code: 'custom', message: 'Provide at least one field to update.' });
    }
  });
export type PayrollPolicyUpdateInput = z.infer<typeof payrollPolicyUpdateInputSchema>;

export const payrollPolicyDataSchema = z.object({ policy: payrollPolicySchema });
export type PayrollPolicyData = z.infer<typeof payrollPolicyDataSchema>;

// Salary structures ----------------------------------------------------------

const amountSchema = z
  .number()
  .finite()
  .min(0, { error: 'Amount cannot be negative.' })
  .max(1_000_000_000, { error: 'Amount is too large.' });

const percentageSchema = z
  .number()
  .finite()
  .min(0, { error: 'Percentage cannot be negative.' })
  .max(100, { error: 'Percentage cannot exceed 100.' });

export const salaryStructureComponentInputSchema = z
  .object({
    name: boundedStringSchema(120, 2),
    code: entityCodeSchema,
    type: payrollComponentTypeSchema,
    calculationType: payrollCalculationTypeSchema,
    amount: amountSchema.default(0),
    percentage: percentageSchema.default(0),
    percentageBase: payrollPercentageBaseSchema.nullable().optional(),
    isBasic: z.boolean().default(false),
    prorationEligible: z.boolean().default(true),
    appliesToEmploymentTypes: z
      .array(employmentTypeSchema)
      .min(1, { error: 'Select at least one employment type.' })
      .max(4)
      .default(['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN']),
    sequence: z.number().int().min(0).max(999).default(0),
    isActive: z.boolean().default(true),
    notes: boundedStringSchema(500).nullable().optional(),
  })
  .superRefine((value, context) => {
    if (value.isBasic && (value.type !== 'EARNING' || value.calculationType !== 'FIXED')) {
      context.addIssue({
        code: 'custom',
        path: ['isBasic'],
        message: 'Basic salary must be a fixed earning component.',
      });
    }
    if (value.calculationType === 'FIXED' && value.percentageBase) {
      context.addIssue({
        code: 'custom',
        path: ['percentageBase'],
        message: 'Fixed components cannot have a percentage base.',
      });
    }
    if (value.calculationType === 'PERCENTAGE') {
      if (!value.percentageBase) {
        context.addIssue({
          code: 'custom',
          path: ['percentageBase'],
          message: 'Select the base for a percentage component.',
        });
      }
      if (value.percentage <= 0) {
        context.addIssue({
          code: 'custom',
          path: ['percentage'],
          message: 'Enter a percentage greater than zero.',
        });
      }
      if (value.type === 'EARNING' && value.percentageBase === 'GROSS_EARNINGS') {
        context.addIssue({
          code: 'custom',
          path: ['percentageBase'],
          message: 'Percentage earnings must be based on basic salary.',
        });
      }
    }
  });
export type SalaryStructureComponentInput = z.infer<typeof salaryStructureComponentInputSchema>;

export const salaryStructureComponentSchema = z.object({
  id: uuidSchema,
  structureId: uuidSchema,
  name: z.string().min(1).max(120),
  code: z.string().min(1).max(24),
  type: payrollComponentTypeSchema,
  calculationType: payrollCalculationTypeSchema,
  amount: z.number().nonnegative(),
  percentage: z.number().nonnegative(),
  percentageBase: payrollPercentageBaseSchema.nullable(),
  isBasic: z.boolean(),
  prorationEligible: z.boolean(),
  appliesToEmploymentTypes: z.array(employmentTypeSchema),
  sequence: z.number().int().nonnegative(),
  isActive: z.boolean(),
  notes: z.string().max(500).nullable(),
});
export type SalaryStructureComponent = z.infer<typeof salaryStructureComponentSchema>;

export const salaryStructureCreateInputSchema = z
  .object({
    name: boundedStringSchema(120, 2),
    code: entityCodeSchema,
    description: boundedStringSchema(500).nullable().optional(),
    effectiveFrom: isoDateSchema,
    effectiveTo: isoDateSchema.nullable().optional(),
    components: z
      .array(salaryStructureComponentInputSchema)
      .min(1, { error: 'Add at least one salary component.' })
      .max(40),
  })
  .superRefine((value, context) => {
    if (value.effectiveTo && value.effectiveTo < value.effectiveFrom) {
      context.addIssue({
        code: 'custom',
        path: ['effectiveTo'],
        message: 'The effective end date cannot be before the start date.',
      });
    }
    const basicCount = value.components.filter((component) => component.isBasic).length;
    if (basicCount !== 1) {
      context.addIssue({
        code: 'custom',
        path: ['components'],
        message: 'A salary structure requires exactly one basic earning component.',
      });
    }
    const codes = value.components.map((component) => component.code);
    if (new Set(codes).size !== codes.length) {
      context.addIssue({
        code: 'custom',
        path: ['components'],
        message: 'Component codes must be unique within a structure.',
      });
    }
  });
export type SalaryStructureCreateInput = z.infer<typeof salaryStructureCreateInputSchema>;

export const salaryStructureUpdateInputSchema = z
  .object({
    name: boundedStringSchema(120, 2).optional(),
    description: boundedStringSchema(500).nullable().optional(),
    effectiveFrom: isoDateSchema.optional(),
    effectiveTo: isoDateSchema.nullable().optional(),
    components: z.array(salaryStructureComponentInputSchema).min(1).max(40).optional(),
  })
  .superRefine((value, context) => {
    if (!Object.values(value).some((entry) => entry !== undefined)) {
      context.addIssue({ code: 'custom', message: 'Provide at least one field to update.' });
    }
    if (value.effectiveFrom && value.effectiveTo && value.effectiveTo < value.effectiveFrom) {
      context.addIssue({
        code: 'custom',
        path: ['effectiveTo'],
        message: 'The effective end date cannot be before the start date.',
      });
    }
    if (value.components) {
      const basicCount = value.components.filter((component) => component.isBasic).length;
      if (basicCount !== 1) {
        context.addIssue({
          code: 'custom',
          path: ['components'],
          message: 'A salary structure requires exactly one basic earning component.',
        });
      }
      const codes = value.components.map((component) => component.code);
      if (new Set(codes).size !== codes.length) {
        context.addIssue({
          code: 'custom',
          path: ['components'],
          message: 'Component codes must be unique within a structure.',
        });
      }
    }
  });
export type SalaryStructureUpdateInput = z.infer<typeof salaryStructureUpdateInputSchema>;

export const salaryStructureStatusInputSchema = z.object({ isActive: z.boolean() });
export type SalaryStructureStatusInput = z.infer<typeof salaryStructureStatusInputSchema>;

export const salaryStructureSchema = z.object({
  id: uuidSchema,
  organizationId: uuidSchema,
  name: z.string().min(1).max(120),
  code: z.string().min(1).max(24),
  description: z.string().max(500).nullable(),
  effectiveFrom: isoDateSchema,
  effectiveTo: isoDateSchema.nullable(),
  isActive: z.boolean(),
  components: z.array(salaryStructureComponentSchema),
  compensationCount: z.number().int().nonnegative(),
  activeCompensationCount: z.number().int().nonnegative(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type SalaryStructure = z.infer<typeof salaryStructureSchema>;

export const salaryStructureListDataSchema = z.object({
  structures: z.array(salaryStructureSchema),
});
export type SalaryStructureListData = z.infer<typeof salaryStructureListDataSchema>;

export const salaryStructureDetailDataSchema = z.object({
  structure: salaryStructureSchema,
});
export type SalaryStructureDetailData = z.infer<typeof salaryStructureDetailDataSchema>;

// Employee compensation ------------------------------------------------------

const positiveMoneySchema = z
  .number()
  .finite()
  .gt(0, { error: 'Monthly salary must be greater than zero.' })
  .max(1_000_000_000, { error: 'Monthly salary is too large.' })
  .refine((value) => Math.abs(Math.round(value * 10000) - value * 10000) < 1e-6, {
    error: 'Use at most four decimal places.',
  });

export const employeeCompensationCreateInputSchema = z
  .object({
    employeeId: uuidSchema,
    salaryStructureId: uuidSchema,
    monthlySalary: positiveMoneySchema,
    effectiveFrom: isoDateSchema,
    effectiveTo: isoDateSchema.nullable().optional(),
    changeReason: boundedStringSchema(500).optional(),
    notes: boundedStringSchema(1000).nullable().optional(),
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
export type EmployeeCompensationCreateInput = z.infer<typeof employeeCompensationCreateInputSchema>;

export const employeeCompensationEndInputSchema = z.object({ effectiveTo: isoDateSchema });
export type EmployeeCompensationEndInput = z.infer<typeof employeeCompensationEndInputSchema>;

export const employeeCompensationSchema = z.object({
  id: uuidSchema,
  organizationId: uuidSchema,
  employee: employeeReferenceSchema.extend({ department: departmentSummarySchema }),
  salaryStructure: z.object({
    id: uuidSchema,
    name: z.string().min(1).max(120),
    code: z.string().min(1).max(24),
    effectiveFrom: isoDateSchema,
    effectiveTo: isoDateSchema.nullable(),
    isActive: z.boolean(),
  }),
  monthlySalary: z.number().positive(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  effectiveFrom: isoDateSchema,
  effectiveTo: isoDateSchema.nullable(),
  revisionNumber: z.number().int().positive(),
  changeReason: z.string().max(500).nullable(),
  notes: z.string().max(1000).nullable(),
  createdBy: employeeUserReferenceSchema.nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type EmployeeCompensation = z.infer<typeof employeeCompensationSchema>;

export const employeeCompensationListQuerySchema = z.object({
  employeeId: optionalUuidQuery,
  salaryStructureId: optionalUuidQuery,
  includeEnded: z
    .preprocess(emptyQueryValueToUndefined, z.enum(['true', 'false']).optional())
    .transform((value) => value !== 'false'),
});
export type EmployeeCompensationListQuery = z.infer<typeof employeeCompensationListQuerySchema>;

export const employeeCompensationListDataSchema = z.object({
  compensations: z.array(employeeCompensationSchema),
});
export type EmployeeCompensationListData = z.infer<typeof employeeCompensationListDataSchema>;

export const employeeCompensationDetailDataSchema = z.object({
  compensation: employeeCompensationSchema,
});
export type EmployeeCompensationDetailData = z.infer<typeof employeeCompensationDetailDataSchema>;

// Payroll periods ------------------------------------------------------------

export const payrollPeriodCreateInputSchema = z
  .object({
    name: boundedStringSchema(120, 2),
    startDate: isoDateSchema,
    endDate: isoDateSchema,
    payDate: isoDateSchema,
    frequency: payrollFrequencySchema.optional(),
    notes: boundedStringSchema(1000).nullable().optional(),
  })
  .superRefine((value, context) => {
    if (value.endDate < value.startDate) {
      context.addIssue({
        code: 'custom',
        path: ['endDate'],
        message: 'The end date cannot be before the start date.',
      });
    }
    if (value.payDate < value.startDate) {
      context.addIssue({
        code: 'custom',
        path: ['payDate'],
        message: 'The pay date cannot be before the period starts.',
      });
    }
  });
export type PayrollPeriodCreateInput = z.infer<typeof payrollPeriodCreateInputSchema>;

export const payrollPeriodSchema = z.object({
  id: uuidSchema,
  organizationId: uuidSchema,
  name: z.string().min(1).max(120),
  startDate: isoDateSchema,
  endDate: isoDateSchema,
  payDate: isoDateSchema,
  frequency: payrollFrequencySchema,
  notes: z.string().max(1000).nullable(),
  runCount: z.number().int().nonnegative(),
  activeRunId: uuidSchema.nullable(),
  createdBy: employeeUserReferenceSchema.nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type PayrollPeriod = z.infer<typeof payrollPeriodSchema>;

export const payrollPeriodListDataSchema = z.object({
  periods: z.array(payrollPeriodSchema),
});
export type PayrollPeriodListData = z.infer<typeof payrollPeriodListDataSchema>;

export const payrollPeriodDetailDataSchema = z.object({ period: payrollPeriodSchema });
export type PayrollPeriodDetailData = z.infer<typeof payrollPeriodDetailDataSchema>;

// Calculation snapshot -------------------------------------------------------

export const payrollCalculationLineSchema = z.object({
  componentId: uuidSchema.nullable(),
  code: z.string().min(1).max(24),
  name: z.string().min(1).max(120),
  type: payrollComponentTypeSchema,
  calculationType: payrollCalculationTypeSchema,
  amount: z.number().nonnegative(),
  baseAmount: z.number().nonnegative().nullable(),
  rate: z.number().nonnegative().nullable(),
  isBasic: z.boolean(),
  prorationEligible: z.boolean(),
  prorated: z.boolean(),
  sequence: z.number().int().nonnegative(),
});
export type PayrollCalculationLine = z.infer<typeof payrollCalculationLineSchema>;

export const payrollEmployeeSnapshotSchema = employeeReferenceSchema.extend({
  department: departmentSummarySchema,
  employmentType: employmentTypeSchema,
  joiningDate: isoDateSchema,
  employmentEndDate: isoDateSchema.nullable(),
});
export type PayrollEmployeeSnapshot = z.infer<typeof payrollEmployeeSnapshotSchema>;

export const payrollEmployeeListDataSchema = z.object({
  employees: z.array(payrollEmployeeSnapshotSchema),
});
export type PayrollEmployeeListData = z.infer<typeof payrollEmployeeListDataSchema>;

export const payrollCalculationSchema = z.object({
  version: z.literal(1),
  currency: z.string().regex(/^[A-Z]{3}$/),
  precision: z.number().int().min(0).max(4),
  roundingMode: payrollRoundingModeSchema,
  period: z.object({
    startDate: isoDateSchema,
    endDate: isoDateSchema,
    payDate: isoDateSchema,
  }),
  policy: payrollPolicySchema.omit({
    organizationId: true,
    createdAt: true,
    updatedAt: true,
  }),
  employee: payrollEmployeeSnapshotSchema,
  segments: z.array(
    z.object({
      compensationId: uuidSchema,
      structureId: uuidSchema,
      structureName: z.string().min(1),
      structureCode: z.string().min(1),
      effectiveFrom: isoDateSchema,
      effectiveTo: isoDateSchema,
      monthlySalary: z.number().positive(),
      segmentDays: z.number().int().positive(),
      segmentUnits: z.number().positive(),
    }),
  ),
  attendance: z.object({
    employedDays: z.number().int().nonnegative(),
    presentDays: z.number().int().nonnegative(),
    absentDays: z.number().nonnegative(),
    halfDays: z.number().nonnegative(),
    lateOccurrences: z.number().int().nonnegative(),
    lateDeductedDays: z.number().nonnegative(),
    paidLeaveDays: z.number().nonnegative(),
    unpaidLeaveDays: z.number().nonnegative(),
    holidayDays: z.number().int().nonnegative(),
    weeklyOffDays: z.number().int().nonnegative(),
    unpaidDayUnits: z.number().nonnegative(),
    payableDays: z.number().nonnegative(),
    denominatorDays: z.number().positive(),
  }),
  earnings: z.array(payrollCalculationLineSchema),
  deductions: z.array(payrollCalculationLineSchema),
  grossEarnings: z.number().nonnegative(),
  totalDeductions: z.number().nonnegative(),
  netPay: z.number().nonnegative(),
  warnings: z.array(z.string().max(300)),
});
export type PayrollCalculation = z.infer<typeof payrollCalculationSchema>;

// Runs -----------------------------------------------------------------------

export const payrollRunCreateInputSchema = z.object({ periodId: uuidSchema });
export type PayrollRunCreateInput = z.infer<typeof payrollRunCreateInputSchema>;

export const payrollRunStatusInputSchema = z.object({
  note: boundedStringSchema(1000).nullable().optional(),
});
export type PayrollRunStatusInput = z.infer<typeof payrollRunStatusInputSchema>;

export const payrollRunRejectInputSchema = z.object({ reason: boundedStringSchema(1000, 3) });
export type PayrollRunRejectInput = z.infer<typeof payrollRunRejectInputSchema>;

export const payrollRunCancelInputSchema = z.object({ reason: boundedStringSchema(1000, 3) });
export type PayrollRunCancelInput = z.infer<typeof payrollRunCancelInputSchema>;

export const payrollRunExclusionInputSchema = z.object({
  employeeId: uuidSchema,
  reason: boundedStringSchema(500, 3),
});
export type PayrollRunExclusionInput = z.infer<typeof payrollRunExclusionInputSchema>;

export const payrollRunExclusionSchema = z.object({
  id: uuidSchema,
  employee: employeeReferenceSchema.extend({ department: departmentSummarySchema }),
  reason: z.string().min(1).max(500),
  createdBy: employeeUserReferenceSchema.nullable(),
  createdAt: isoDateTimeSchema,
});
export type PayrollRunExclusion = z.infer<typeof payrollRunExclusionSchema>;

export const payrollAdjustmentCreateInputSchema = z.object({
  type: payrollAdjustmentTypeSchema,
  amount: positiveMoneySchema,
  reason: boundedStringSchema(1000, 3),
});
export type PayrollAdjustmentCreateInput = z.infer<typeof payrollAdjustmentCreateInputSchema>;

export const payrollAdjustmentReverseInputSchema = z.object({
  reason: boundedStringSchema(1000, 3),
});
export type PayrollAdjustmentReverseInput = z.infer<typeof payrollAdjustmentReverseInputSchema>;

export const payrollAdjustmentSchema = z.object({
  id: uuidSchema,
  runId: uuidSchema,
  employeeId: uuidSchema,
  runEmployeeId: uuidSchema,
  type: payrollAdjustmentTypeSchema,
  amount: z.number().positive(),
  reason: z.string().min(1).max(1000),
  status: payrollAdjustmentStatusSchema,
  reversalOfAdjustmentId: uuidSchema.nullable(),
  createdBy: employeeUserReferenceSchema.nullable(),
  createdAt: isoDateTimeSchema,
});
export type PayrollAdjustment = z.infer<typeof payrollAdjustmentSchema>;

export const payrollRunEmployeeSchema = z.object({
  id: uuidSchema,
  runId: uuidSchema,
  employee: payrollEmployeeSnapshotSchema,
  calculation: payrollCalculationSchema,
  payableDays: z.number().nonnegative(),
  grossEarnings: z.number().nonnegative(),
  totalDeductions: z.number().nonnegative(),
  netPay: z.number().nonnegative(),
  adjustmentsNet: z.number(),
  adjustedNetPay: z.number(),
  paymentStatus: payrollPaymentStatusSchema,
  paymentDate: isoDateSchema.nullable(),
  paymentReference: z.string().max(120).nullable(),
  paymentNotes: z.string().max(500).nullable(),
  adjustments: z.array(payrollAdjustmentSchema),
  payslipId: uuidSchema.nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type PayrollRunEmployee = z.infer<typeof payrollRunEmployeeSchema>;

export const payrollRunSchema = z.object({
  id: uuidSchema,
  organizationId: uuidSchema,
  period: payrollPeriodSchema,
  runNumber: z.number().int().positive(),
  status: payrollRunStatusSchema,
  currency: z.string().regex(/^[A-Z]{3}$/),
  currencyPrecision: z.number().int().min(0).max(4),
  roundingMode: payrollRoundingModeSchema,
  totalGross: z.number().nonnegative(),
  totalDeductions: z.number().nonnegative(),
  totalNet: z.number().nonnegative(),
  employeeCount: z.number().int().nonnegative(),
  calculationVersion: z.number().int().nonnegative(),
  exclusions: z.array(payrollRunExclusionSchema),
  createdBy: employeeUserReferenceSchema.nullable(),
  processedBy: employeeUserReferenceSchema.nullable(),
  processedAt: isoDateTimeSchema.nullable(),
  reviewedBy: employeeUserReferenceSchema.nullable(),
  reviewedAt: isoDateTimeSchema.nullable(),
  reviewedNote: z.string().max(1000).nullable(),
  approvedBy: employeeUserReferenceSchema.nullable(),
  approvedAt: isoDateTimeSchema.nullable(),
  approvalNote: z.string().max(1000).nullable(),
  rejectionReason: z.string().max(1000).nullable(),
  cancelledBy: employeeUserReferenceSchema.nullable(),
  cancelledAt: isoDateTimeSchema.nullable(),
  cancellationReason: z.string().max(1000).nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type PayrollRun = z.infer<typeof payrollRunSchema>;

export const payrollRunDetailSchema = payrollRunSchema.extend({
  employees: z.array(payrollRunEmployeeSchema),
  payslipCount: z.number().int().nonnegative(),
});
export type PayrollRunDetail = z.infer<typeof payrollRunDetailSchema>;

export const payrollRunListQuerySchema = z.object({
  periodId: optionalUuidQuery,
  status: z.preprocess(emptyQueryValueToUndefined, payrollRunStatusSchema.optional()),
  ...paginationShape,
});
export type PayrollRunListQuery = z.infer<typeof payrollRunListQuerySchema>;

export const payrollRunListDataSchema = z.object({
  runs: z.array(payrollRunSchema),
  pagination: z.object({
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1).max(100),
    total: z.number().int().nonnegative(),
    totalPages: z.number().int().nonnegative(),
  }),
});
export type PayrollRunListData = z.infer<typeof payrollRunListDataSchema>;

export const payrollRunDetailDataSchema = z.object({ run: payrollRunDetailSchema });
export type PayrollRunDetailData = z.infer<typeof payrollRunDetailDataSchema>;

export const payrollRunCreateDataSchema = z.object({ run: payrollRunSchema });
export type PayrollRunCreateData = z.infer<typeof payrollRunCreateDataSchema>;

export const payrollValidationIssueSchema = z.object({
  employeeId: uuidSchema.nullable(),
  employeeName: z.string().max(200).nullable(),
  code: z.string().min(1).max(80),
  message: z.string().min(1).max(500),
});
export type PayrollValidationIssue = z.infer<typeof payrollValidationIssueSchema>;

export const payrollPreviewEmployeeSchema = z.object({
  employee: payrollEmployeeSnapshotSchema,
  included: z.boolean(),
  exclusionReason: z.string().max(500).nullable(),
  error: z.string().max(500).nullable(),
  calculation: payrollCalculationSchema.nullable(),
});

export const payrollPreviewDataSchema = z.object({
  period: payrollPeriodSchema,
  policy: payrollPolicySchema,
  employees: z.array(payrollPreviewEmployeeSchema),
  errors: z.array(payrollValidationIssueSchema),
  warnings: z.array(payrollValidationIssueSchema),
  totals: z.object({
    employeeCount: z.number().int().nonnegative(),
    grossEarnings: z.number().nonnegative(),
    totalDeductions: z.number().nonnegative(),
    netPay: z.number().nonnegative(),
  }),
  canProcess: z.boolean(),
});
export type PayrollPreviewData = z.infer<typeof payrollPreviewDataSchema>;

// Payments -------------------------------------------------------------------

export const payrollPaymentItemInputSchema = z
  .object({
    employeeId: uuidSchema,
    paymentStatus: payrollPaymentStatusSchema,
    paymentDate: isoDateSchema.nullable().optional(),
    paymentReference: boundedStringSchema(120).nullable().optional(),
    paymentNotes: boundedStringSchema(500).nullable().optional(),
  })
  .superRefine((value, context) => {
    if (value.paymentStatus === 'PAID') {
      if (!value.paymentDate) {
        context.addIssue({
          code: 'custom',
          path: ['paymentDate'],
          message: 'A payment date is required when marking an employee paid.',
        });
      }
      if (!value.paymentReference) {
        context.addIssue({
          code: 'custom',
          path: ['paymentReference'],
          message: 'A payment reference is required when marking an employee paid.',
        });
      }
    }
    if (value.paymentStatus === 'FAILED' && !value.paymentDate && !value.paymentNotes) {
      context.addIssue({
        code: 'custom',
        path: ['paymentNotes'],
        message: 'Provide a date or note explaining the failed payment.',
      });
    }
  });
export type PayrollPaymentItemInput = z.infer<typeof payrollPaymentItemInputSchema>;

export const payrollPaymentUpdateInputSchema = z.object({
  payments: z.array(payrollPaymentItemInputSchema).min(1).max(500),
});
export type PayrollPaymentUpdateInput = z.infer<typeof payrollPaymentUpdateInputSchema>;

// Payslips -------------------------------------------------------------------

export const payslipSummarySchema = z.object({
  id: uuidSchema,
  payslipNumber: z.string().min(1).max(48),
  organizationId: uuidSchema,
  employee: payrollEmployeeSnapshotSchema,
  runId: uuidSchema,
  runNumber: z.number().int().positive(),
  period: z.object({
    id: uuidSchema,
    name: z.string().min(1).max(120),
    startDate: isoDateSchema,
    endDate: isoDateSchema,
    payDate: isoDateSchema,
  }),
  currency: z.string().regex(/^[A-Z]{3}$/),
  precision: z.number().int().min(0).max(4),
  grossEarnings: z.number().nonnegative(),
  totalDeductions: z.number().nonnegative(),
  netPay: z.number().nonnegative(),
  adjustmentsNet: z.number(),
  adjustedNetPay: z.number(),
  paymentStatus: payrollPaymentStatusSchema,
  paymentDate: isoDateSchema.nullable(),
  paymentReference: z.string().max(120).nullable(),
  issuedBy: employeeUserReferenceSchema.nullable(),
  issuedAt: isoDateTimeSchema,
});
export type PayslipSummary = z.infer<typeof payslipSummarySchema>;

export const payslipDetailSchema = payslipSummarySchema.extend({
  calculation: payrollCalculationSchema,
  adjustments: z.array(payrollAdjustmentSchema),
});
export type PayslipDetail = z.infer<typeof payslipDetailSchema>;

export const payslipSnapshotSchema = z.object({
  calculation: payrollCalculationSchema,
  employee: payrollEmployeeSnapshotSchema,
  period: z.object({
    id: uuidSchema,
    name: z.string().min(1).max(120),
    startDate: isoDateSchema,
    endDate: isoDateSchema,
    payDate: isoDateSchema,
    frequency: payrollFrequencySchema,
  }),
  runNumber: z.number().int().positive(),
});
export type PayslipSnapshot = z.infer<typeof payslipSnapshotSchema>;

export const payslipListQuerySchema = z.object({
  employeeId: optionalUuidQuery,
  runId: optionalUuidQuery,
  ...paginationShape,
});
export type PayslipListQuery = z.infer<typeof payslipListQuerySchema>;

export const payslipListDataSchema = z.object({
  payslips: z.array(payslipSummarySchema),
  pagination: z.object({
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1).max(100),
    total: z.number().int().nonnegative(),
    totalPages: z.number().int().nonnegative(),
  }),
});
export type PayslipListData = z.infer<typeof payslipListDataSchema>;

export const payslipDetailDataSchema = z.object({ payslip: payslipDetailSchema });
export type PayslipDetailData = z.infer<typeof payslipDetailDataSchema>;

// Reports --------------------------------------------------------------------

export const payrollReportQuerySchema = z
  .object({
    periodId: optionalUuidQuery,
    from: optionalIsoDateQuery,
    to: optionalIsoDateQuery,
    runIds: z.preprocess(emptyQueryValueToUndefined, z.string().trim().max(500).optional()),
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
export type PayrollReportQuery = z.infer<typeof payrollReportQuerySchema>;

export const payrollReportRunRowSchema = z.object({
  runId: uuidSchema,
  runNumber: z.number().int().positive(),
  periodId: uuidSchema,
  periodName: z.string(),
  startDate: isoDateSchema,
  endDate: isoDateSchema,
  payDate: isoDateSchema,
  status: payrollRunStatusSchema,
  employeeCount: z.number().int().nonnegative(),
  grossEarnings: z.number().nonnegative(),
  totalDeductions: z.number().nonnegative(),
  netPay: z.number().nonnegative(),
  paidCount: z.number().int().nonnegative(),
  pendingCount: z.number().int().nonnegative(),
});
export type PayrollReportRunRow = z.infer<typeof payrollReportRunRowSchema>;

const payrollReportTotalsSchema = z.object({
  runs: z.number().int().nonnegative(),
  employees: z.number().int().nonnegative(),
  grossEarnings: z.number().nonnegative(),
  totalDeductions: z.number().nonnegative(),
  netPay: z.number().nonnegative(),
  paidAmount: z.number().nonnegative(),
  pendingAmount: z.number().nonnegative(),
});

export const payrollSummaryReportDataSchema = z.object({
  rows: z.array(payrollReportRunRowSchema),
  totals: payrollReportTotalsSchema,
});
export type PayrollSummaryReportData = z.infer<typeof payrollSummaryReportDataSchema>;

export const payrollEmployeeReportDataSchema = z.object({
  rows: z.array(
    z.object({
      employee: payrollEmployeeSnapshotSchema,
      periods: z.number().int().nonnegative(),
      grossEarnings: z.number().nonnegative(),
      totalDeductions: z.number().nonnegative(),
      netPay: z.number().nonnegative(),
      paidAmount: z.number().nonnegative(),
      pendingAmount: z.number().nonnegative(),
    }),
  ),
  totals: z.object({
    employees: z.number().int().nonnegative(),
    grossEarnings: z.number().nonnegative(),
    totalDeductions: z.number().nonnegative(),
    netPay: z.number().nonnegative(),
    paidAmount: z.number().nonnegative(),
    pendingAmount: z.number().nonnegative(),
  }),
});
export type PayrollEmployeeReportData = z.infer<typeof payrollEmployeeReportDataSchema>;

export const payrollDepartmentReportDataSchema = z.object({
  rows: z.array(
    z.object({
      department: departmentSummarySchema.nullable(),
      employees: z.number().int().nonnegative(),
      grossEarnings: z.number().nonnegative(),
      totalDeductions: z.number().nonnegative(),
      netPay: z.number().nonnegative(),
      paidAmount: z.number().nonnegative(),
    }),
  ),
  totals: z.object({
    employees: z.number().int().nonnegative(),
    grossEarnings: z.number().nonnegative(),
    totalDeductions: z.number().nonnegative(),
    netPay: z.number().nonnegative(),
    paidAmount: z.number().nonnegative(),
  }),
});
export type PayrollDepartmentReportData = z.infer<typeof payrollDepartmentReportDataSchema>;

export const payrollComponentsReportDataSchema = z.object({
  earnings: z.array(
    z.object({
      code: z.string(),
      name: z.string(),
      amount: z.number().nonnegative(),
      occurrences: z.number().int().nonnegative(),
    }),
  ),
  deductions: z.array(
    z.object({
      code: z.string(),
      name: z.string(),
      amount: z.number().nonnegative(),
      occurrences: z.number().int().nonnegative(),
    }),
  ),
  totals: z.object({
    grossEarnings: z.number().nonnegative(),
    totalDeductions: z.number().nonnegative(),
    netPay: z.number().nonnegative(),
  }),
});
export type PayrollComponentsReportData = z.infer<typeof payrollComponentsReportDataSchema>;

export const payrollPaymentReportDataSchema = z.object({
  rows: z.array(
    z.object({
      paymentStatus: payrollPaymentStatusSchema,
      employees: z.number().int().nonnegative(),
      netPay: z.number().nonnegative(),
      adjustedNetPay: z.number().nonnegative(),
    }),
  ),
  totals: z.object({
    employees: z.number().int().nonnegative(),
    netPay: z.number().nonnegative(),
    adjustedNetPay: z.number().nonnegative(),
  }),
});
export type PayrollPaymentReportData = z.infer<typeof payrollPaymentReportDataSchema>;

export const payrollComparisonReportDataSchema = z.object({
  rows: z.array(payrollReportRunRowSchema),
  deltas: z.array(
    z.object({
      fromRunId: uuidSchema,
      toRunId: uuidSchema,
      grossDelta: z.number(),
      deductionsDelta: z.number(),
      netDelta: z.number(),
      employeeDelta: z.number().int(),
    }),
  ),
});
export type PayrollComparisonReportData = z.infer<typeof payrollComparisonReportDataSchema>;
