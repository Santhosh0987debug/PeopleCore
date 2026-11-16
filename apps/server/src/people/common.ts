import {
  API_ERROR_CODES,
  type Department as SharedDepartment,
  type DepartmentSummary,
  type Employee as SharedEmployee,
  type EmployeeReference,
  type EmployeeUserReference,
  type JobTitle as SharedJobTitle,
  type JobTitleSummary,
} from '@peoplecore/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { ApiError } from '../http/api-error.js';
import { uniqueConstraintTarget } from '../lib/prisma-errors.js';
import type { RbacDatabase } from '../rbac/authorization.js';

export const employeeReferenceSelect = {
  id: true,
  employeeNumber: true,
  firstName: true,
  lastName: true,
  status: true,
} as const;

export const userReferenceSelect = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
} as const;

export const departmentSummarySelect = {
  id: true,
  name: true,
  code: true,
  isActive: true,
} as const;

export const jobTitleSummarySelect = {
  id: true,
  title: true,
  code: true,
  departmentId: true,
  isActive: true,
} as const;

export const employeeInclude = {
  department: { select: departmentSummarySelect },
  jobTitle: { select: jobTitleSummarySelect },
  manager: { select: employeeReferenceSelect },
  user: { select: userReferenceSelect },
  createdBy: { select: userReferenceSelect },
  updatedBy: { select: userReferenceSelect },
} as const;

export type EmployeeRecord = Prisma.EmployeeGetPayload<{ include: typeof employeeInclude }>;

export const departmentInclude = {
  headEmployee: { select: employeeReferenceSelect },
  _count: { select: { employees: true, jobTitles: true } },
} as const;

export type DepartmentRecord = Prisma.DepartmentGetPayload<{ include: typeof departmentInclude }>;

export const jobTitleInclude = {
  department: { select: departmentSummarySelect },
  _count: { select: { employees: true } },
} as const;

export type JobTitleRecord = Prisma.JobTitleGetPayload<{ include: typeof jobTitleInclude }>;

export function toIsoDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export function parseIsoDate(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

export function todayIsoDate(now: Date): string {
  return now.toISOString().slice(0, 10);
}

function toIsoDateTime(value: Date): string {
  return value.toISOString();
}

export function toEmployeeReference(employee: {
  id: string;
  employeeNumber: string;
  firstName: string;
  lastName: string;
  status: 'ACTIVE' | 'ON_LEAVE' | 'TERMINATED';
}): EmployeeReference {
  return {
    id: employee.id,
    employeeNumber: employee.employeeNumber,
    firstName: employee.firstName,
    lastName: employee.lastName,
    status: employee.status,
  };
}

function toUserReference(user: {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
}): EmployeeUserReference {
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
  };
}

export function toDepartmentSummary(department: {
  id: string;
  name: string;
  code: string;
  isActive: boolean;
}): DepartmentSummary {
  return {
    id: department.id,
    name: department.name,
    code: department.code,
    isActive: department.isActive,
  };
}

export function toJobTitleSummary(jobTitle: {
  id: string;
  title: string;
  code: string;
  departmentId: string | null;
  isActive: boolean;
}): JobTitleSummary {
  return {
    id: jobTitle.id,
    title: jobTitle.title,
    code: jobTitle.code,
    departmentId: jobTitle.departmentId,
    isActive: jobTitle.isActive,
  };
}

export function toEmployee(record: EmployeeRecord): SharedEmployee {
  return {
    id: record.id,
    organizationId: record.organizationId,
    employeeNumber: record.employeeNumber,
    firstName: record.firstName,
    lastName: record.lastName,
    workEmail: record.workEmail,
    phone: record.phone,
    profileImageUrl: record.profileImageUrl,
    department: toDepartmentSummary(record.department),
    jobTitle: toJobTitleSummary(record.jobTitle),
    manager: record.manager ? toEmployeeReference(record.manager) : null,
    employmentType: record.employmentType,
    status: record.status,
    joiningDate: toIsoDate(record.joiningDate),
    employmentEndDate: record.employmentEndDate ? toIsoDate(record.employmentEndDate) : null,
    workLocation: record.workLocation,
    user: record.user ? toUserReference(record.user) : null,
    createdBy: record.createdBy ? toUserReference(record.createdBy) : null,
    updatedBy: record.updatedBy ? toUserReference(record.updatedBy) : null,
    createdAt: toIsoDateTime(record.createdAt),
    updatedAt: toIsoDateTime(record.updatedAt),
  };
}

export function toDepartment(
  record: DepartmentRecord,
  activeEmployeeCount: number,
): SharedDepartment {
  return {
    id: record.id,
    organizationId: record.organizationId,
    name: record.name,
    code: record.code,
    description: record.description,
    headEmployee: record.headEmployee ? toEmployeeReference(record.headEmployee) : null,
    isActive: record.isActive,
    employeeCount: record._count.employees,
    activeEmployeeCount,
    jobTitleCount: record._count.jobTitles,
    createdAt: toIsoDateTime(record.createdAt),
    updatedAt: toIsoDateTime(record.updatedAt),
  };
}

export function toJobTitle(record: JobTitleRecord, activeEmployeeCount: number): SharedJobTitle {
  return {
    id: record.id,
    organizationId: record.organizationId,
    title: record.title,
    code: record.code,
    description: record.description,
    department: record.department ? toDepartmentSummary(record.department) : null,
    isActive: record.isActive,
    employeeCount: record._count.employees,
    activeEmployeeCount,
    createdAt: toIsoDateTime(record.createdAt),
    updatedAt: toIsoDateTime(record.updatedAt),
  };
}

export function notFound(resource: string): never {
  throw new ApiError(404, API_ERROR_CODES.NOT_FOUND, `${resource} was not found.`);
}

export function conflict(code: string, message: string): never {
  throw new ApiError(409, code, message);
}

export function isUniqueConstraintError(error: unknown, field: string): boolean {
  const target = uniqueConstraintTarget(error);
  return target !== null && target.includes(field);
}

export function assertDateRange(
  joiningDate: Date | string,
  employmentEndDate: Date | string | null,
): void {
  if (employmentEndDate === null) {
    return;
  }

  const joining = typeof joiningDate === 'string' ? joiningDate : toIsoDate(joiningDate);
  const end =
    typeof employmentEndDate === 'string' ? employmentEndDate : toIsoDate(employmentEndDate);

  if (end < joining) {
    conflict(
      API_ERROR_CODES.EMPLOYEE_DATE_RANGE_INVALID,
      'The employment end date cannot be before the joining date.',
    );
  }
}

/**
 * Serialize structural and reporting-line changes for one tenant. This prevents
 * concurrent requests from creating a manager cycle or assigning an employee to
 * a department that another request is deactivating at the same time.
 */
export async function lockOrganization(
  transaction: Prisma.TransactionClient,
  organizationId: string,
): Promise<void> {
  // `pg_advisory_xact_lock` returns `void`, which Prisma cannot deserialize from
  // `$queryRaw`. Use `$executeRaw` so the statement is executed without a result
  // set and the transaction-scoped lock is still released on commit/rollback.
  await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${organizationId}::text, 0))`;
}

/**
 * Atomically claim the next employee number. The ON CONFLICT update locks the
 * counter row until the surrounding transaction commits, so concurrent creates
 * cannot receive the same sequence value.
 */
export async function nextEmployeeNumber(
  transaction: Prisma.TransactionClient,
  organizationId: string,
): Promise<string> {
  const rows = await transaction.$queryRaw<Array<{ lastNumber: number | string }>>`
    INSERT INTO "employee_number_counters" ("organizationId", "lastNumber", "updatedAt")
    VALUES (${organizationId}::uuid, 1, CURRENT_TIMESTAMP)
    ON CONFLICT ("organizationId")
    DO UPDATE SET
      "lastNumber" = "employee_number_counters"."lastNumber" + 1,
      "updatedAt" = CURRENT_TIMESTAMP
    RETURNING "lastNumber"
  `;

  const raw = rows[0]?.lastNumber;
  const sequence = typeof raw === 'number' ? raw : Number(raw);

  if (!Number.isInteger(sequence) || sequence < 1) {
    throw new Error('Employee number generation returned an invalid sequence value.');
  }

  return `EMP-${String(sequence).padStart(4, '0')}`;
}

export async function findEmployee(
  database: RbacDatabase,
  organizationId: string,
  employeeId: string,
): Promise<EmployeeRecord> {
  const employee = await database.employee.findFirst({
    where: { id: employeeId, organizationId },
    include: employeeInclude,
  });

  if (!employee) {
    notFound('Employee');
  }

  return employee;
}

export async function requireActiveDepartmentForEmployee(
  database: RbacDatabase,
  organizationId: string,
  departmentId: string,
): Promise<{ id: string; name: string; code: string; isActive: boolean }> {
  const department = await database.department.findFirst({
    where: { id: departmentId, organizationId },
    select: departmentSummarySelect,
  });

  if (!department) {
    notFound('Department');
  }

  if (!department.isActive) {
    conflict(
      API_ERROR_CODES.EMPLOYEE_DEPARTMENT_INACTIVE,
      'Employees cannot be assigned to an inactive department.',
    );
  }

  return department;
}

export async function requireActiveJobTitleForEmployee(
  database: RbacDatabase,
  organizationId: string,
  jobTitleId: string,
): Promise<{
  id: string;
  title: string;
  code: string;
  isActive: boolean;
  departmentId: string | null;
}> {
  const jobTitle = await database.jobTitle.findFirst({
    where: { id: jobTitleId, organizationId },
    select: { ...jobTitleSummarySelect, title: true },
  });

  if (!jobTitle) {
    notFound('Job title');
  }

  if (!jobTitle.isActive) {
    conflict(
      API_ERROR_CODES.EMPLOYEE_JOB_TITLE_INACTIVE,
      'Employees cannot be assigned to an inactive job title.',
    );
  }

  return jobTitle;
}

export async function requireActiveDepartment(
  database: RbacDatabase,
  organizationId: string,
  departmentId: string,
): Promise<{ id: string; name: string; code: string; isActive: boolean }> {
  const department = await database.department.findFirst({
    where: { id: departmentId, organizationId },
    select: departmentSummarySelect,
  });

  if (!department) {
    notFound('Department');
  }

  if (!department.isActive) {
    conflict(
      API_ERROR_CODES.DEPARTMENT_INACTIVE,
      'Job titles cannot be associated with an inactive department.',
    );
  }

  return department;
}

export async function requireReportingManager(
  database: RbacDatabase,
  organizationId: string,
  managerId: string,
  employeeId?: string,
): Promise<{ id: string; status: 'ACTIVE' | 'ON_LEAVE' | 'TERMINATED' }> {
  if (employeeId !== undefined && managerId === employeeId) {
    conflict(API_ERROR_CODES.EMPLOYEE_SELF_MANAGER, 'An employee cannot report to themselves.');
  }

  const manager = await database.employee.findFirst({
    where: { id: managerId, organizationId },
    select: { id: true, status: true },
  });

  if (!manager) {
    notFound('Employee');
  }

  if (manager.status === 'TERMINATED') {
    conflict(
      API_ERROR_CODES.EMPLOYEE_MANAGER_INACTIVE,
      'A terminated employee cannot be selected as a reporting manager.',
    );
  }

  return manager;
}

export async function assertNoManagerCycle(
  database: RbacDatabase,
  organizationId: string,
  employeeId: string,
  managerId: string | null,
): Promise<void> {
  if (managerId === null) {
    return;
  }

  const seen = new Set<string>();
  let currentId: string | null = managerId;

  while (currentId) {
    if (currentId === employeeId) {
      conflict(
        API_ERROR_CODES.EMPLOYEE_MANAGER_CYCLE,
        'This reporting line would create a manager cycle.',
      );
    }

    if (seen.has(currentId)) {
      break;
    }

    seen.add(currentId);

    const current: { managerId: string | null } | null = await database.employee.findFirst({
      where: { id: currentId, organizationId },
      select: { managerId: true },
    });

    currentId = current?.managerId ?? null;
  }
}

export async function assertActiveMembership(
  database: RbacDatabase,
  organizationId: string,
  userId: string,
): Promise<void> {
  const membership = await database.membership.findFirst({
    where: { organizationId, userId, status: 'ACTIVE' },
    select: { id: true },
  });

  if (!membership) {
    conflict(
      API_ERROR_CODES.EMPLOYEE_USER_INVALID,
      'A linked user must have an active membership in this organization.',
    );
  }
}

export async function requireEmployeeForHead(
  database: RbacDatabase,
  organizationId: string,
  employeeId: string,
): Promise<{ id: string }> {
  const employee = await database.employee.findFirst({
    where: { id: employeeId, organizationId },
    select: { id: true, status: true },
  });

  if (!employee) {
    notFound('Employee');
  }

  if (employee.status === 'TERMINATED') {
    conflict(
      API_ERROR_CODES.EMPLOYEE_TERMINATED,
      'A terminated employee cannot be assigned as a department head.',
    );
  }

  return { id: employee.id };
}
