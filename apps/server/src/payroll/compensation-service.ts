import {
  API_ERROR_CODES,
  type EmployeeCompensation,
  type EmployeeCompensationCreateInput,
  type EmployeeCompensationDetailData,
  type EmployeeCompensationEndInput,
  type EmployeeCompensationListData,
  type EmployeeCompensationListQuery,
  type PayrollEmployeeListData,
} from '@peoplecore/shared';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { formatIsoDateUtc, parseIsoDateUtc } from '../attendance/time.js';
import { ApiError } from '../http/api-error.js';
import { conflict, lockOrganization, notFound, userReferenceSelect } from '../people/common.js';
import { AUDIT_ACTIONS, recordAuditEvent } from '../rbac/audit.js';
import type { OrganizationAccess, RbacDatabase } from '../rbac/authorization.js';
import {
  loadOrCreatePayrollPolicy,
  payrollEmployeeSelect,
  toPayrollEmployeeSnapshot,
} from './common.js';

const compensationInclude = {
  employee: { select: payrollEmployeeSelect },
  salaryStructure: {
    select: {
      id: true,
      name: true,
      code: true,
      effectiveFrom: true,
      effectiveTo: true,
      isActive: true,
    },
  },
  createdBy: { select: userReferenceSelect },
} as const;

type CompensationRecord = Prisma.EmployeeCompensationGetPayload<{
  include: typeof compensationInclude;
}>;

function toCompensation(record: CompensationRecord): EmployeeCompensation {
  const employee = toPayrollEmployeeSnapshot(record.employee);
  return {
    id: record.id,
    organizationId: record.organizationId,
    employee: {
      id: employee.id,
      employeeNumber: employee.employeeNumber,
      firstName: employee.firstName,
      lastName: employee.lastName,
      status: employee.status,
      department: employee.department,
    },
    salaryStructure: {
      id: record.salaryStructure.id,
      name: record.salaryStructure.name,
      code: record.salaryStructure.code,
      effectiveFrom: formatIsoDateUtc(record.salaryStructure.effectiveFrom),
      effectiveTo: record.salaryStructure.effectiveTo
        ? formatIsoDateUtc(record.salaryStructure.effectiveTo)
        : null,
      isActive: record.salaryStructure.isActive,
    },
    monthlySalary: Number(record.monthlySalary),
    currency: record.currency,
    effectiveFrom: formatIsoDateUtc(record.effectiveFrom),
    effectiveTo: record.effectiveTo ? formatIsoDateUtc(record.effectiveTo) : null,
    revisionNumber: record.revisionNumber,
    changeReason: record.changeReason,
    notes: record.notes,
    createdBy: record.createdBy
      ? {
          id: record.createdBy.id,
          email: record.createdBy.email,
          firstName: record.createdBy.firstName,
          lastName: record.createdBy.lastName,
        }
      : null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function addIsoDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function rangesOverlap(
  aFrom: string,
  aTo: string | null,
  bFrom: string,
  bTo: string | null,
): boolean {
  return (aTo === null || bFrom <= aTo) && (bTo === null || aFrom <= bTo);
}

async function loadCompensation(
  database: RbacDatabase,
  organizationId: string,
  compensationId: string,
): Promise<CompensationRecord> {
  const record = await database.employeeCompensation.findFirst({
    where: { id: compensationId, organizationId },
    include: compensationInclude,
  });
  if (!record) {
    throw new ApiError(
      404,
      API_ERROR_CODES.EMPLOYEE_COMPENSATION_NOT_FOUND,
      'Employee compensation was not found.',
    );
  }
  return record;
}

export interface EmployeeCompensationService {
  list: (
    access: OrganizationAccess,
    query: EmployeeCompensationListQuery,
  ) => Promise<EmployeeCompensationListData>;
  listEmployees: (access: OrganizationAccess) => Promise<PayrollEmployeeListData>;
  get: (
    access: OrganizationAccess,
    compensationId: string,
  ) => Promise<EmployeeCompensationDetailData>;
  create: (
    access: OrganizationAccess,
    input: EmployeeCompensationCreateInput,
  ) => Promise<EmployeeCompensationDetailData>;
  end: (
    access: OrganizationAccess,
    compensationId: string,
    input: EmployeeCompensationEndInput,
  ) => Promise<EmployeeCompensationDetailData>;
}

export function createEmployeeCompensationService({
  client,
}: {
  client: PrismaClient;
}): EmployeeCompensationService {
  return {
    async list(access, query) {
      const where: Prisma.EmployeeCompensationWhereInput = {
        organizationId: access.organizationId,
      };
      if (query.employeeId) {
        where.employeeId = query.employeeId;
      }
      if (query.salaryStructureId) {
        where.salaryStructureId = query.salaryStructureId;
      }
      if (!query.includeEnded) {
        where.effectiveTo = null;
      }
      const rows = await client.employeeCompensation.findMany({
        where,
        include: compensationInclude,
        orderBy: [
          { employee: { lastName: 'asc' } },
          { employee: { firstName: 'asc' } },
          { effectiveFrom: 'desc' },
          { id: 'asc' },
        ],
      });
      return { compensations: rows.map(toCompensation) };
    },

    async listEmployees(access) {
      const rows = await client.employee.findMany({
        where: {
          organizationId: access.organizationId,
          status: { not: 'TERMINATED' },
        },
        select: payrollEmployeeSelect,
        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }, { id: 'asc' }],
      });
      return { employees: rows.map(toPayrollEmployeeSnapshot) };
    },

    async get(access, compensationId) {
      const record = await loadCompensation(client, access.organizationId, compensationId);
      return { compensation: toCompensation(record) };
    },

    async create(access, input) {
      return client.$transaction(async (transaction) => {
        await lockOrganization(transaction, access.organizationId);

        const employee = await transaction.employee.findFirst({
          where: { id: input.employeeId, organizationId: access.organizationId },
          select: payrollEmployeeSelect,
        });
        if (!employee) {
          notFound('Employee');
        }
        if (employee.status === 'TERMINATED') {
          conflict(
            API_ERROR_CODES.EMPLOYEE_TERMINATED_READ_ONLY,
            'Terminated employees cannot receive new compensation assignments.',
          );
        }

        const joiningDate = formatIsoDateUtc(employee.joiningDate);
        const employmentEndDate = employee.employmentEndDate
          ? formatIsoDateUtc(employee.employmentEndDate)
          : null;
        if (input.effectiveFrom < joiningDate) {
          conflict(
            API_ERROR_CODES.EMPLOYEE_COMPENSATION_OUTSIDE_EMPLOYMENT,
            'Compensation cannot start before the employee joining date.',
          );
        }
        if (
          employmentEndDate !== null &&
          (input.effectiveFrom > employmentEndDate ||
            (input.effectiveTo && input.effectiveTo > employmentEndDate))
        ) {
          conflict(
            API_ERROR_CODES.EMPLOYEE_COMPENSATION_OUTSIDE_EMPLOYMENT,
            'Compensation cannot extend beyond the employee employment end date.',
          );
        }

        const structure = await transaction.salaryStructure.findFirst({
          where: { id: input.salaryStructureId, organizationId: access.organizationId },
        });
        if (!structure) {
          notFound('Salary structure');
        }
        if (!structure.isActive) {
          conflict(
            API_ERROR_CODES.SALARY_STRUCTURE_INACTIVE,
            'Compensation cannot be assigned to an inactive salary structure.',
          );
        }

        const structureFrom = formatIsoDateUtc(structure.effectiveFrom);
        const structureTo = structure.effectiveTo ? formatIsoDateUtc(structure.effectiveTo) : null;
        if (
          input.effectiveFrom < structureFrom ||
          (structureTo !== null && input.effectiveFrom > structureTo)
        ) {
          conflict(
            API_ERROR_CODES.SALARY_STRUCTURE_NOT_EFFECTIVE,
            'The salary structure is not effective on the compensation start date.',
          );
        }
        if (input.effectiveTo && structureTo !== null && input.effectiveTo > structureTo) {
          conflict(
            API_ERROR_CODES.SALARY_STRUCTURE_NOT_EFFECTIVE,
            'Compensation cannot extend beyond the salary structure effective end date.',
          );
        }
        const effectiveTo = input.effectiveTo ?? structureTo;
        if (effectiveTo !== null && effectiveTo < input.effectiveFrom) {
          conflict(
            API_ERROR_CODES.EMPLOYEE_COMPENSATION_INVALID_RANGE,
            'The effective end date cannot be before the start date.',
          );
        }
        if (employmentEndDate !== null && effectiveTo !== null && effectiveTo > employmentEndDate) {
          conflict(
            API_ERROR_CODES.EMPLOYEE_COMPENSATION_OUTSIDE_EMPLOYMENT,
            'Compensation cannot extend beyond the employee employment end date.',
          );
        }

        const existing = await transaction.employeeCompensation.findMany({
          where: { organizationId: access.organizationId, employeeId: employee.id },
          orderBy: { effectiveFrom: 'asc' },
        });
        const open = existing.find((entry) => entry.effectiveTo === null) ?? null;
        let closedPrevious = false;
        let previousEnd: string | null = null;

        if (open) {
          const openFrom = formatIsoDateUtc(open.effectiveFrom);
          if (input.effectiveFrom <= openFrom) {
            conflict(
              API_ERROR_CODES.EMPLOYEE_COMPENSATION_OVERLAP,
              'A new compensation revision must start after the current revision effective date. End the existing assignment or use a later effective date.',
            );
          }
          previousEnd = addIsoDays(input.effectiveFrom, -1);
          if (rangesOverlap(openFrom, previousEnd, input.effectiveFrom, effectiveTo)) {
            conflict(
              API_ERROR_CODES.EMPLOYEE_COMPENSATION_OVERLAP,
              'Compensation effective dates overlap an existing revision.',
            );
          }
        }

        for (const entry of existing) {
          if (open && entry.id === open.id) {
            continue;
          }
          const entryFrom = formatIsoDateUtc(entry.effectiveFrom);
          const entryTo = entry.effectiveTo ? formatIsoDateUtc(entry.effectiveTo) : null;
          if (rangesOverlap(entryFrom, entryTo, input.effectiveFrom, effectiveTo)) {
            conflict(
              API_ERROR_CODES.EMPLOYEE_COMPENSATION_OVERLAP,
              'Compensation effective dates overlap an existing revision.',
            );
          }
        }

        if (open && previousEnd !== null) {
          await transaction.employeeCompensation.update({
            where: { id: open.id },
            data: { effectiveTo: parseIsoDateUtc(previousEnd) },
          });
          closedPrevious = true;
        }

        const policy = await loadOrCreatePayrollPolicy(transaction, access.organizationId);
        const revisionNumber =
          existing.reduce((max, entry) => Math.max(max, entry.revisionNumber), 0) + 1;

        const created = await transaction.employeeCompensation.create({
          data: {
            organizationId: access.organizationId,
            employeeId: employee.id,
            salaryStructureId: structure.id,
            monthlySalary: input.monthlySalary.toString(),
            currency: policy.currency,
            effectiveFrom: parseIsoDateUtc(input.effectiveFrom),
            effectiveTo: effectiveTo ? parseIsoDateUtc(effectiveTo) : null,
            revisionNumber,
            changeReason: input.changeReason ?? null,
            notes: input.notes ?? null,
            createdById: access.userId,
          },
          include: compensationInclude,
        });

        await recordAuditEvent(transaction, {
          organizationId: access.organizationId,
          actorUserId: access.userId,
          action: AUDIT_ACTIONS.EMPLOYEE_COMPENSATION_ASSIGNED,
          targetType: 'employee_compensation',
          targetId: created.id,
          metadata: {
            employeeId: employee.id,
            salaryStructureId: structure.id,
            revisionNumber,
            effectiveFrom: input.effectiveFrom,
            effectiveTo,
            closedPreviousRevision: closedPrevious,
          },
        });

        return { compensation: toCompensation(created) };
      });
    },

    async end(access, compensationId, input) {
      return client.$transaction(async (transaction) => {
        await lockOrganization(transaction, access.organizationId);
        const existing = await loadCompensation(transaction, access.organizationId, compensationId);

        if (existing.effectiveTo !== null) {
          conflict(
            API_ERROR_CODES.EMPLOYEE_COMPENSATION_ALREADY_ENDED,
            'This compensation revision already has an effective end date.',
          );
        }

        const from = formatIsoDateUtc(existing.effectiveFrom);
        if (input.effectiveTo < from) {
          conflict(
            API_ERROR_CODES.EMPLOYEE_COMPENSATION_INVALID_RANGE,
            'The effective end date cannot be before the start date.',
          );
        }

        const next = await transaction.employeeCompensation.findFirst({
          where: {
            organizationId: access.organizationId,
            employeeId: existing.employeeId,
            effectiveFrom: { gt: existing.effectiveFrom },
          },
          orderBy: { effectiveFrom: 'asc' },
          select: { effectiveFrom: true },
        });
        if (next && input.effectiveTo >= formatIsoDateUtc(next.effectiveFrom)) {
          conflict(
            API_ERROR_CODES.EMPLOYEE_COMPENSATION_OVERLAP,
            'The effective end date cannot overlap the next compensation revision.',
          );
        }

        await transaction.employeeCompensation.update({
          where: { id: existing.id },
          data: { effectiveTo: parseIsoDateUtc(input.effectiveTo) },
        });

        await recordAuditEvent(transaction, {
          organizationId: access.organizationId,
          actorUserId: access.userId,
          action: AUDIT_ACTIONS.EMPLOYEE_COMPENSATION_ENDED,
          targetType: 'employee_compensation',
          targetId: existing.id,
          metadata: {
            employeeId: existing.employeeId,
            effectiveFrom: from,
            effectiveTo: input.effectiveTo,
          },
        });

        const updated = await loadCompensation(transaction, access.organizationId, compensationId);
        return { compensation: toCompensation(updated) };
      });
    },
  };
}
