import {
  API_ERROR_CODES,
  type EmployeeCreateInput,
  type EmployeeDetailData,
  type EmployeeListData,
  type EmployeeListQuery,
  type EmployeeTerminateInput,
  type EmployeeUpdateInput,
} from '@peoplecore/shared';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { ApiError } from '../http/api-error.js';
import { AUDIT_ACTIONS, recordAuditEvent } from '../rbac/audit.js';
import type { OrganizationAccess } from '../rbac/authorization.js';
import {
  assertDateRange,
  assertNoManagerCycle,
  assertActiveMembership,
  conflict,
  employeeInclude,
  findEmployee,
  isUniqueConstraintError,
  lockOrganization,
  nextEmployeeNumber,
  parseIsoDate,
  requireActiveDepartmentForEmployee,
  requireActiveJobTitleForEmployee,
  requireReportingManager,
  toEmployee,
  toIsoDate,
  todayIsoDate,
} from './common.js';

export interface EmployeeService {
  list: (access: OrganizationAccess, query: EmployeeListQuery) => Promise<EmployeeListData>;
  get: (access: OrganizationAccess, employeeId: string) => Promise<EmployeeDetailData>;
  create: (access: OrganizationAccess, input: EmployeeCreateInput) => Promise<EmployeeDetailData>;
  update: (
    access: OrganizationAccess,
    employeeId: string,
    input: EmployeeUpdateInput,
  ) => Promise<EmployeeDetailData>;
  terminate: (
    access: OrganizationAccess,
    employeeId: string,
    input: EmployeeTerminateInput,
  ) => Promise<EmployeeDetailData>;
  restore: (access: OrganizationAccess, employeeId: string) => Promise<EmployeeDetailData>;
}

export interface EmployeeServiceOptions {
  client: PrismaClient;
  now?: () => Date;
}

function buildOrderBy(query: EmployeeListQuery): Prisma.EmployeeOrderByWithRelationInput[] {
  const direction = query.sortDirection;

  switch (query.sortBy) {
    case 'employeeNumber':
      return [{ employeeNumber: direction }, { id: 'asc' }];
    case 'joiningDate':
      return [{ joiningDate: direction }, { id: 'asc' }];
    case 'status':
      return [{ status: direction }, { lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }];
    case 'updatedAt':
      return [{ updatedAt: direction }, { id: 'asc' }];
    case 'name':
    default:
      return [{ lastName: direction }, { firstName: direction }, { id: 'asc' }];
  }
}

type ChangeMap = Record<string, { from: string | null; to: string | null }>;

function setChange(
  changes: ChangeMap,
  field: string,
  from: string | null,
  to: string | null,
): void {
  if (from !== to) {
    changes[field] = { from, to };
  }
}

export function createEmployeeService({
  client,
  now = () => new Date(),
}: EmployeeServiceOptions): EmployeeService {
  return {
    async list(access, query) {
      const where: Prisma.EmployeeWhereInput = {
        organizationId: access.organizationId,
      };

      if (query.departmentId) {
        where.departmentId = query.departmentId;
      }

      if (query.jobTitleId) {
        where.jobTitleId = query.jobTitleId;
      }

      if (query.employmentType) {
        where.employmentType = query.employmentType;
      }

      if (query.status) {
        where.status = query.status;
      }

      if (query.search) {
        where.OR = [
          { firstName: { contains: query.search, mode: 'insensitive' } },
          { lastName: { contains: query.search, mode: 'insensitive' } },
          { workEmail: { contains: query.search, mode: 'insensitive' } },
          { employeeNumber: { contains: query.search, mode: 'insensitive' } },
          { department: { name: { contains: query.search, mode: 'insensitive' } } },
          { department: { code: { contains: query.search, mode: 'insensitive' } } },
          { jobTitle: { title: { contains: query.search, mode: 'insensitive' } } },
          { jobTitle: { code: { contains: query.search, mode: 'insensitive' } } },
        ];
      }

      const offset = (query.page - 1) * query.pageSize;

      const [total, employees] = await client.$transaction([
        client.employee.count({ where }),
        client.employee.findMany({
          where,
          include: employeeInclude,
          orderBy: buildOrderBy(query),
          skip: offset,
          take: query.pageSize,
        }),
      ]);

      return {
        employees: employees.map(toEmployee),
        pagination: {
          page: query.page,
          pageSize: query.pageSize,
          total,
          totalPages: total === 0 ? 0 : Math.ceil(total / query.pageSize),
        },
      };
    },

    async get(access, employeeId) {
      const employee = await findEmployee(client, access.organizationId, employeeId);
      return { employee: toEmployee(employee) };
    },

    async create(access, input) {
      try {
        return await client.$transaction(async (transaction) => {
          await lockOrganization(transaction, access.organizationId);

          const department = await requireActiveDepartmentForEmployee(
            transaction,
            access.organizationId,
            input.departmentId,
          );
          const jobTitle = await requireActiveJobTitleForEmployee(
            transaction,
            access.organizationId,
            input.jobTitleId,
          );

          if (input.managerId) {
            await requireReportingManager(transaction, access.organizationId, input.managerId);
          }

          if (input.userId) {
            await assertActiveMembership(transaction, access.organizationId, input.userId);
          }

          const joiningDate = parseIsoDate(input.joiningDate);
          const employmentEndDate = input.employmentEndDate
            ? parseIsoDate(input.employmentEndDate)
            : null;
          assertDateRange(joiningDate, employmentEndDate);

          const employeeNumber = await nextEmployeeNumber(transaction, access.organizationId);

          const created = await transaction.employee.create({
            data: {
              organizationId: access.organizationId,
              employeeNumber,
              firstName: input.firstName,
              lastName: input.lastName,
              workEmail: input.workEmail,
              phone: input.phone ?? null,
              profileImageUrl: input.profileImageUrl ?? null,
              departmentId: input.departmentId,
              jobTitleId: input.jobTitleId,
              managerId: input.managerId ?? null,
              employmentType: input.employmentType,
              status: 'ACTIVE',
              joiningDate,
              employmentEndDate,
              workLocation: input.workLocation,
              userId: input.userId ?? null,
              createdById: access.userId,
              updatedById: access.userId,
            },
            include: employeeInclude,
          });

          await recordAuditEvent(transaction, {
            organizationId: access.organizationId,
            actorUserId: access.userId,
            action: AUDIT_ACTIONS.EMPLOYEE_CREATED,
            targetType: 'employee',
            targetId: created.id,
            metadata: {
              employeeNumber: created.employeeNumber,
              firstName: created.firstName,
              lastName: created.lastName,
              workEmail: created.workEmail,
              departmentCode: department.code,
              jobTitleCode: jobTitle.code,
              employmentType: created.employmentType,
              status: created.status,
            },
          });

          return { employee: toEmployee(created) };
        });
      } catch (error) {
        if (isUniqueConstraintError(error, 'workEmail')) {
          throw new ApiError(
            409,
            API_ERROR_CODES.WORK_EMAIL_IN_USE,
            'An employee with this work email already exists in the organization.',
          );
        }

        if (isUniqueConstraintError(error, 'employeeNumber')) {
          throw new ApiError(
            409,
            API_ERROR_CODES.EMPLOYEE_NUMBER_CONFLICT,
            'The generated employee number conflicts with an existing record. Try again.',
          );
        }

        if (isUniqueConstraintError(error, 'userId')) {
          throw new ApiError(
            409,
            API_ERROR_CODES.EMPLOYEE_USER_INVALID,
            'This user is already linked to another employee in the organization.',
          );
        }

        throw error;
      }
    },

    async update(access, employeeId, input) {
      try {
        return await client.$transaction(async (transaction) => {
          await lockOrganization(transaction, access.organizationId);

          const existing = await findEmployee(transaction, access.organizationId, employeeId);

          if (existing.status === 'TERMINATED') {
            conflict(
              API_ERROR_CODES.EMPLOYEE_TERMINATED_READ_ONLY,
              'Terminated employee records are read-only. Restore the employee before editing.',
            );
          }

          const data: Prisma.EmployeeUpdateInput = {
            updatedBy: { connect: { id: access.userId } },
          };
          const changes: ChangeMap = {};

          if (input.firstName !== undefined && input.firstName !== existing.firstName) {
            data.firstName = input.firstName;
            setChange(changes, 'firstName', existing.firstName, input.firstName);
          }

          if (input.lastName !== undefined && input.lastName !== existing.lastName) {
            data.lastName = input.lastName;
            setChange(changes, 'lastName', existing.lastName, input.lastName);
          }

          if (input.workEmail !== undefined && input.workEmail !== existing.workEmail) {
            data.workEmail = input.workEmail;
            setChange(changes, 'workEmail', existing.workEmail, input.workEmail);
          }

          if (input.phone !== undefined && input.phone !== existing.phone) {
            data.phone = input.phone;
            setChange(changes, 'phone', existing.phone, input.phone);
          }

          if (
            input.profileImageUrl !== undefined &&
            input.profileImageUrl !== existing.profileImageUrl
          ) {
            data.profileImageUrl = input.profileImageUrl;
            setChange(changes, 'profileImageUrl', existing.profileImageUrl, input.profileImageUrl);
          }

          if (input.departmentId !== undefined && input.departmentId !== existing.departmentId) {
            await requireActiveDepartmentForEmployee(
              transaction,
              access.organizationId,
              input.departmentId,
            );
            data.department = { connect: { id: input.departmentId } };
            setChange(changes, 'departmentId', existing.departmentId, input.departmentId);
          }

          if (input.jobTitleId !== undefined && input.jobTitleId !== existing.jobTitleId) {
            await requireActiveJobTitleForEmployee(
              transaction,
              access.organizationId,
              input.jobTitleId,
            );
            data.jobTitle = { connect: { id: input.jobTitleId } };
            setChange(changes, 'jobTitleId', existing.jobTitleId, input.jobTitleId);
          }

          if (input.managerId !== undefined && input.managerId !== existing.managerId) {
            if (input.managerId === null) {
              data.manager = { disconnect: true };
            } else {
              await requireReportingManager(
                transaction,
                access.organizationId,
                input.managerId,
                existing.id,
              );
              await assertNoManagerCycle(
                transaction,
                access.organizationId,
                existing.id,
                input.managerId,
              );
              data.manager = { connect: { id: input.managerId } };
            }

            setChange(changes, 'managerId', existing.managerId, input.managerId);
          }

          if (
            input.employmentType !== undefined &&
            input.employmentType !== existing.employmentType
          ) {
            data.employmentType = input.employmentType;
            setChange(changes, 'employmentType', existing.employmentType, input.employmentType);
          }

          if (input.status !== undefined && input.status !== existing.status) {
            data.status = input.status;
            setChange(changes, 'status', existing.status, input.status);
          }

          if (input.workLocation !== undefined && input.workLocation !== existing.workLocation) {
            data.workLocation = input.workLocation;
            setChange(changes, 'workLocation', existing.workLocation, input.workLocation);
          }

          const joiningDate =
            input.joiningDate === undefined
              ? existing.joiningDate
              : parseIsoDate(input.joiningDate);
          const employmentEndDate =
            input.employmentEndDate === undefined
              ? existing.employmentEndDate
              : input.employmentEndDate === null
                ? null
                : parseIsoDate(input.employmentEndDate);

          assertDateRange(joiningDate, employmentEndDate);

          if (input.joiningDate !== undefined) {
            data.joiningDate = joiningDate;
            setChange(
              changes,
              'joiningDate',
              toIsoDate(existing.joiningDate),
              toIsoDate(joiningDate),
            );
          }

          if (input.employmentEndDate !== undefined) {
            data.employmentEndDate = employmentEndDate;
            setChange(
              changes,
              'employmentEndDate',
              existing.employmentEndDate ? toIsoDate(existing.employmentEndDate) : null,
              employmentEndDate ? toIsoDate(employmentEndDate) : null,
            );
          }

          if (input.userId !== undefined && input.userId !== existing.userId) {
            if (input.userId !== null) {
              await assertActiveMembership(transaction, access.organizationId, input.userId);
            }

            data.user =
              input.userId === null ? { disconnect: true } : { connect: { id: input.userId } };
            setChange(changes, 'userId', existing.userId, input.userId);
          }

          if (Object.keys(changes).length === 0) {
            return { employee: toEmployee(existing) };
          }

          const updated = await transaction.employee.update({
            where: { id: existing.id },
            data,
            include: employeeInclude,
          });

          await recordAuditEvent(transaction, {
            organizationId: access.organizationId,
            actorUserId: access.userId,
            action: AUDIT_ACTIONS.EMPLOYEE_UPDATED,
            targetType: 'employee',
            targetId: updated.id,
            metadata: {
              employeeNumber: updated.employeeNumber,
              changes,
            },
          });

          return { employee: toEmployee(updated) };
        });
      } catch (error) {
        if (isUniqueConstraintError(error, 'workEmail')) {
          throw new ApiError(
            409,
            API_ERROR_CODES.WORK_EMAIL_IN_USE,
            'An employee with this work email already exists in the organization.',
          );
        }

        if (isUniqueConstraintError(error, 'userId')) {
          throw new ApiError(
            409,
            API_ERROR_CODES.EMPLOYEE_USER_INVALID,
            'This user is already linked to another employee in the organization.',
          );
        }

        throw error;
      }
    },

    async terminate(access, employeeId, input) {
      return client.$transaction(async (transaction) => {
        await lockOrganization(transaction, access.organizationId);

        const existing = await findEmployee(transaction, access.organizationId, employeeId);

        if (existing.status === 'TERMINATED') {
          conflict(API_ERROR_CODES.EMPLOYEE_TERMINATED, 'This employee is already terminated.');
        }

        const endDate = input.employmentEndDate
          ? parseIsoDate(input.employmentEndDate)
          : parseIsoDate(todayIsoDate(now()));
        assertDateRange(existing.joiningDate, endDate);

        const updated = await transaction.employee.update({
          where: { id: existing.id },
          data: {
            status: 'TERMINATED',
            employmentEndDate: endDate,
            updatedBy: { connect: { id: access.userId } },
          },
          include: employeeInclude,
        });

        const releasedDepartments = await transaction.department.updateMany({
          where: {
            organizationId: access.organizationId,
            headEmployeeId: existing.id,
          },
          data: { headEmployeeId: null },
        });

        await recordAuditEvent(transaction, {
          organizationId: access.organizationId,
          actorUserId: access.userId,
          action: AUDIT_ACTIONS.EMPLOYEE_TERMINATED,
          targetType: 'employee',
          targetId: updated.id,
          metadata: {
            employeeNumber: updated.employeeNumber,
            previousStatus: existing.status,
            employmentEndDate: toIsoDate(endDate),
            releasedDepartmentHeads: releasedDepartments.count,
          },
        });

        return { employee: toEmployee(updated) };
      });
    },

    async restore(access, employeeId) {
      return client.$transaction(async (transaction) => {
        await lockOrganization(transaction, access.organizationId);

        const existing = await findEmployee(transaction, access.organizationId, employeeId);

        if (existing.status !== 'TERMINATED') {
          conflict(
            API_ERROR_CODES.EMPLOYEE_NOT_TERMINATED,
            'Only terminated employees can be restored.',
          );
        }

        if (!existing.department.isActive) {
          conflict(
            API_ERROR_CODES.EMPLOYEE_DEPARTMENT_INACTIVE,
            'Activate the employee’s department before restoring them.',
          );
        }

        if (!existing.jobTitle.isActive) {
          conflict(
            API_ERROR_CODES.EMPLOYEE_JOB_TITLE_INACTIVE,
            'Activate the employee’s job title before restoring them.',
          );
        }

        let managerId = existing.managerId;
        let managerCleared = false;

        if (managerId) {
          const manager = await transaction.employee.findFirst({
            where: { id: managerId, organizationId: access.organizationId },
            select: { id: true, status: true },
          });

          if (!manager || manager.status === 'TERMINATED') {
            managerId = null;
            managerCleared = true;
          }
        }

        const updated = await transaction.employee.update({
          where: { id: existing.id },
          data: {
            status: 'ACTIVE',
            employmentEndDate: null,
            manager: managerId ? { connect: { id: managerId } } : { disconnect: true },
            updatedBy: { connect: { id: access.userId } },
          },
          include: employeeInclude,
        });

        await recordAuditEvent(transaction, {
          organizationId: access.organizationId,
          actorUserId: access.userId,
          action: AUDIT_ACTIONS.EMPLOYEE_RESTORED,
          targetType: 'employee',
          targetId: updated.id,
          metadata: {
            employeeNumber: updated.employeeNumber,
            previousEmploymentEndDate: existing.employmentEndDate
              ? toIsoDate(existing.employmentEndDate)
              : null,
            managerCleared,
          },
        });

        return { employee: toEmployee(updated) };
      });
    },
  };
}
