import { z } from 'zod';
import {
  boundedStringSchema,
  emailSchema,
  entityCodeSchema,
  isoDateSchema,
  isoDateTimeSchema,
  uuidSchema,
} from './common.js';

/**
 * Phase 4 people-domain contracts. Employees are separate from login identities;
 * all organization structure records are tenant-scoped.
 */
export const EMPLOYMENT_TYPES = ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN'] as const;

export const employmentTypeSchema = z.enum(EMPLOYMENT_TYPES);

export type EmploymentType = z.infer<typeof employmentTypeSchema>;

export const EMPLOYMENT_STATUSES = ['ACTIVE', 'ON_LEAVE', 'TERMINATED'] as const;

export const employmentStatusSchema = z.enum(EMPLOYMENT_STATUSES);

export type EmploymentStatus = z.infer<typeof employmentStatusSchema>;

export const employeeNameSchema = boundedStringSchema(100, 1);

export const phoneSchema = z
  .string()
  .trim()
  .min(3, { error: 'Enter a valid phone number.' })
  .max(32, { error: 'Use 32 characters or fewer.' })
  .regex(/^[0-9+().\-\s]+$/, {
    error: 'Use digits, spaces, and + ( ) - . only.',
  });

export const profileImageUrlSchema = z
  .string()
  .trim()
  .max(500, { error: 'Use 500 characters or fewer.' })
  .pipe(z.url({ error: 'Enter a valid image URL.' }));

function emptyQueryValueToUndefined(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }

  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

export const employeeListQuerySchema = z.object({
  search: z.preprocess(
    emptyQueryValueToUndefined,
    z.string().trim().max(120, { error: 'Use 120 characters or fewer.' }).optional(),
  ),
  departmentId: z.preprocess(emptyQueryValueToUndefined, uuidSchema.optional()),
  jobTitleId: z.preprocess(emptyQueryValueToUndefined, uuidSchema.optional()),
  employmentType: z.preprocess(emptyQueryValueToUndefined, employmentTypeSchema.optional()),
  status: z.preprocess(emptyQueryValueToUndefined, employmentStatusSchema.optional()),
  sortBy: z.enum(['name', 'employeeNumber', 'joiningDate', 'status', 'updatedAt']).default('name'),
  sortDirection: z.enum(['asc', 'desc']).default('asc'),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type EmployeeListQuery = z.infer<typeof employeeListQuerySchema>;

export type EmployeeListQueryInput = z.input<typeof employeeListQuerySchema>;

function validateDateRange(
  value: { joiningDate?: string | undefined; employmentEndDate?: string | null | undefined },
  context: z.RefinementCtx,
): void {
  if (
    value.joiningDate !== undefined &&
    typeof value.employmentEndDate === 'string' &&
    value.employmentEndDate < value.joiningDate
  ) {
    context.addIssue({
      code: 'custom',
      path: ['employmentEndDate'],
      message: 'The employment end date cannot be before the joining date.',
    });
  }
}

const employeeCreateShape = {
  firstName: employeeNameSchema,
  lastName: employeeNameSchema,
  workEmail: emailSchema,
  phone: phoneSchema.nullable().optional(),
  profileImageUrl: profileImageUrlSchema.nullable().optional(),
  departmentId: uuidSchema,
  jobTitleId: uuidSchema,
  managerId: uuidSchema.nullable().optional(),
  employmentType: employmentTypeSchema,
  joiningDate: isoDateSchema,
  employmentEndDate: isoDateSchema.nullable().optional(),
  workLocation: boundedStringSchema(160, 2),
  userId: uuidSchema.nullable().optional(),
};

export const employeeCreateInputSchema = z
  .object(employeeCreateShape)
  .superRefine(validateDateRange);

export type EmployeeCreateInput = z.infer<typeof employeeCreateInputSchema>;

export const employeeUpdateInputSchema = z
  .object({
    firstName: employeeNameSchema.optional(),
    lastName: employeeNameSchema.optional(),
    workEmail: emailSchema.optional(),
    phone: phoneSchema.nullable().optional(),
    profileImageUrl: profileImageUrlSchema.nullable().optional(),
    departmentId: uuidSchema.optional(),
    jobTitleId: uuidSchema.optional(),
    managerId: uuidSchema.nullable().optional(),
    employmentType: employmentTypeSchema.optional(),
    joiningDate: isoDateSchema.optional(),
    employmentEndDate: isoDateSchema.nullable().optional(),
    workLocation: boundedStringSchema(160, 2).optional(),
    status: z.enum(['ACTIVE', 'ON_LEAVE']).optional(),
    userId: uuidSchema.nullable().optional(),
  })
  .superRefine((value, context) => {
    if (!Object.values(value).some((entry) => entry !== undefined)) {
      context.addIssue({
        code: 'custom',
        message: 'Provide at least one field to update.',
      });
    }

    validateDateRange(value, context);
  });

export type EmployeeUpdateInput = z.infer<typeof employeeUpdateInputSchema>;

export const employeeTerminateInputSchema = z.object({
  employmentEndDate: isoDateSchema.optional(),
});

export type EmployeeTerminateInput = z.infer<typeof employeeTerminateInputSchema>;

export const employeeReferenceSchema = z.object({
  id: uuidSchema,
  employeeNumber: z.string().min(1).max(24),
  firstName: z.string().min(1).max(100),
  lastName: z.string().min(1).max(100),
  status: employmentStatusSchema,
});

export type EmployeeReference = z.infer<typeof employeeReferenceSchema>;

export const employeeUserReferenceSchema = z.object({
  id: uuidSchema,
  email: z.string().min(1).max(320),
  firstName: z.string().min(1).max(100),
  lastName: z.string().min(1).max(100),
});

export type EmployeeUserReference = z.infer<typeof employeeUserReferenceSchema>;

export const departmentSummarySchema = z.object({
  id: uuidSchema,
  name: z.string().min(1).max(120),
  code: z.string().min(1).max(24),
  isActive: z.boolean(),
});

export type DepartmentSummary = z.infer<typeof departmentSummarySchema>;

export const jobTitleSummarySchema = z.object({
  id: uuidSchema,
  title: z.string().min(1).max(120),
  code: z.string().min(1).max(24),
  departmentId: uuidSchema.nullable(),
  isActive: z.boolean(),
});

export type JobTitleSummary = z.infer<typeof jobTitleSummarySchema>;

export const employeeSchema = z.object({
  id: uuidSchema,
  organizationId: uuidSchema,
  employeeNumber: z.string().min(1).max(24),
  firstName: z.string().min(1).max(100),
  lastName: z.string().min(1).max(100),
  workEmail: z.string().min(1).max(320),
  phone: z.string().max(32).nullable(),
  profileImageUrl: z.string().max(500).nullable(),
  department: departmentSummarySchema,
  jobTitle: jobTitleSummarySchema,
  manager: employeeReferenceSchema.nullable(),
  employmentType: employmentTypeSchema,
  status: employmentStatusSchema,
  joiningDate: isoDateSchema,
  employmentEndDate: isoDateSchema.nullable(),
  workLocation: z.string().min(1).max(160),
  user: employeeUserReferenceSchema.nullable(),
  createdBy: employeeUserReferenceSchema.nullable(),
  updatedBy: employeeUserReferenceSchema.nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export type Employee = z.infer<typeof employeeSchema>;

export const employeePaginationSchema = z.object({
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1).max(100),
  total: z.number().int().nonnegative(),
  totalPages: z.number().int().nonnegative(),
});

export type EmployeePagination = z.infer<typeof employeePaginationSchema>;

export const employeeListDataSchema = z.object({
  employees: z.array(employeeSchema),
  pagination: employeePaginationSchema,
});

export type EmployeeListData = z.infer<typeof employeeListDataSchema>;

export const employeeDetailDataSchema = z.object({
  employee: employeeSchema,
});

export type EmployeeDetailData = z.infer<typeof employeeDetailDataSchema>;

export const departmentSchema = z.object({
  id: uuidSchema,
  organizationId: uuidSchema,
  name: z.string().min(1).max(120),
  code: z.string().min(1).max(24),
  description: z.string().max(500).nullable(),
  headEmployee: employeeReferenceSchema.nullable(),
  isActive: z.boolean(),
  employeeCount: z.number().int().nonnegative(),
  activeEmployeeCount: z.number().int().nonnegative(),
  jobTitleCount: z.number().int().nonnegative(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export type Department = z.infer<typeof departmentSchema>;

export const departmentListDataSchema = z.object({
  departments: z.array(departmentSchema),
});

export type DepartmentListData = z.infer<typeof departmentListDataSchema>;

export const departmentDetailDataSchema = z.object({
  department: departmentSchema,
});

export type DepartmentDetailData = z.infer<typeof departmentDetailDataSchema>;

export const departmentCreateInputSchema = z.object({
  name: boundedStringSchema(120, 2),
  code: entityCodeSchema,
  description: boundedStringSchema(500).nullable().optional(),
  headEmployeeId: uuidSchema.nullable().optional(),
});

export type DepartmentCreateInput = z.infer<typeof departmentCreateInputSchema>;

export const departmentUpdateInputSchema = z
  .object({
    name: boundedStringSchema(120, 2).optional(),
    code: entityCodeSchema.optional(),
    description: boundedStringSchema(500).nullable().optional(),
    headEmployeeId: uuidSchema.nullable().optional(),
  })
  .superRefine((value, context) => {
    if (!Object.values(value).some((entry) => entry !== undefined)) {
      context.addIssue({
        code: 'custom',
        message: 'Provide at least one field to update.',
      });
    }
  });

export type DepartmentUpdateInput = z.infer<typeof departmentUpdateInputSchema>;

export const departmentStatusInputSchema = z.object({
  isActive: z.boolean(),
});

export type DepartmentStatusInput = z.infer<typeof departmentStatusInputSchema>;

export const jobTitleSchema = z.object({
  id: uuidSchema,
  organizationId: uuidSchema,
  title: z.string().min(1).max(120),
  code: z.string().min(1).max(24),
  description: z.string().max(500).nullable(),
  department: departmentSummarySchema.nullable(),
  isActive: z.boolean(),
  employeeCount: z.number().int().nonnegative(),
  activeEmployeeCount: z.number().int().nonnegative(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export type JobTitle = z.infer<typeof jobTitleSchema>;

export const jobTitleListDataSchema = z.object({
  jobTitles: z.array(jobTitleSchema),
});

export type JobTitleListData = z.infer<typeof jobTitleListDataSchema>;

export const jobTitleDetailDataSchema = z.object({
  jobTitle: jobTitleSchema,
});

export type JobTitleDetailData = z.infer<typeof jobTitleDetailDataSchema>;

export const jobTitleCreateInputSchema = z.object({
  title: boundedStringSchema(120, 2),
  code: entityCodeSchema,
  description: boundedStringSchema(500).nullable().optional(),
  departmentId: uuidSchema.nullable().optional(),
});

export type JobTitleCreateInput = z.infer<typeof jobTitleCreateInputSchema>;

export const jobTitleUpdateInputSchema = z
  .object({
    title: boundedStringSchema(120, 2).optional(),
    code: entityCodeSchema.optional(),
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

export type JobTitleUpdateInput = z.infer<typeof jobTitleUpdateInputSchema>;

export const jobTitleStatusInputSchema = z.object({
  isActive: z.boolean(),
});

export type JobTitleStatusInput = z.infer<typeof jobTitleStatusInputSchema>;
