import {
  API_ERROR_CODES,
  type DepartmentCreateInput,
  type DepartmentDetailData,
  type DepartmentListData,
  type DepartmentStatusInput,
  type DepartmentUpdateInput,
} from '@peoplecore/shared';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { ApiError } from '../http/api-error.js';
import { AUDIT_ACTIONS, recordAuditEvent } from '../rbac/audit.js';
import type { OrganizationAccess, RbacDatabase } from '../rbac/authorization.js';
import {
  departmentInclude,
  isUniqueConstraintError,
  lockOrganization,
  notFound,
  requireEmployeeForHead,
  toDepartment,
  type DepartmentRecord,
} from './common.js';

export interface DepartmentService {
  list: (access: OrganizationAccess) => Promise<DepartmentListData>;
  get: (access: OrganizationAccess, departmentId: string) => Promise<DepartmentDetailData>;
  create: (
    access: OrganizationAccess,
    input: DepartmentCreateInput,
  ) => Promise<DepartmentDetailData>;
  update: (
    access: OrganizationAccess,
    departmentId: string,
    input: DepartmentUpdateInput,
  ) => Promise<DepartmentDetailData>;
  setStatus: (
    access: OrganizationAccess,
    departmentId: string,
    input: DepartmentStatusInput,
  ) => Promise<DepartmentDetailData>;
}

export interface DepartmentServiceOptions {
  client: PrismaClient;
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

async function findDepartment(
  database: RbacDatabase,
  organizationId: string,
  departmentId: string,
): Promise<DepartmentRecord> {
  const department = await database.department.findFirst({
    where: { id: departmentId, organizationId },
    include: departmentInclude,
  });

  if (!department) {
    notFound('Department');
  }

  return department;
}

async function countActiveEmployees(
  database: RbacDatabase,
  organizationId: string,
  departmentId: string,
): Promise<number> {
  return database.employee.count({
    where: {
      organizationId,
      departmentId,
      status: { not: 'TERMINATED' },
    },
  });
}

export function createDepartmentService({ client }: DepartmentServiceOptions): DepartmentService {
  return {
    async list(access) {
      const [departments, activeGroups] = await Promise.all([
        client.department.findMany({
          where: { organizationId: access.organizationId },
          include: departmentInclude,
          orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
        }),
        client.employee.groupBy({
          by: ['departmentId'],
          where: {
            organizationId: access.organizationId,
            status: { not: 'TERMINATED' },
          },
          _count: { _all: true },
        }),
      ]);

      const activeByDepartment = new Map(
        activeGroups.map((group) => [group.departmentId, group._count._all]),
      );

      return {
        departments: departments.map((department) =>
          toDepartment(department, activeByDepartment.get(department.id) ?? 0),
        ),
      };
    },

    async get(access, departmentId) {
      const department = await findDepartment(client, access.organizationId, departmentId);
      const activeCount = await countActiveEmployees(client, access.organizationId, department.id);
      return { department: toDepartment(department, activeCount) };
    },

    async create(access, input) {
      try {
        return await client.$transaction(async (transaction) => {
          await lockOrganization(transaction, access.organizationId);

          if (input.headEmployeeId) {
            await requireEmployeeForHead(transaction, access.organizationId, input.headEmployeeId);
          }

          const created = await transaction.department.create({
            data: {
              organizationId: access.organizationId,
              name: input.name,
              code: input.code,
              description: input.description ?? null,
              headEmployeeId: input.headEmployeeId ?? null,
            },
            include: departmentInclude,
          });

          await recordAuditEvent(transaction, {
            organizationId: access.organizationId,
            actorUserId: access.userId,
            action: AUDIT_ACTIONS.DEPARTMENT_CREATED,
            targetType: 'department',
            targetId: created.id,
            metadata: {
              code: created.code,
              name: created.name,
              headEmployeeId: created.headEmployeeId,
            },
          });

          return { department: toDepartment(created, 0) };
        });
      } catch (error) {
        if (isUniqueConstraintError(error, 'code')) {
          throw new ApiError(
            409,
            API_ERROR_CODES.DEPARTMENT_CODE_IN_USE,
            'A department with this code already exists in the organization.',
          );
        }

        throw error;
      }
    },

    async update(access, departmentId, input) {
      try {
        return await client.$transaction(async (transaction) => {
          await lockOrganization(transaction, access.organizationId);

          const existing = await findDepartment(transaction, access.organizationId, departmentId);

          const data: Prisma.DepartmentUpdateInput = {};
          const changes: ChangeMap = {};

          if (input.name !== undefined && input.name !== existing.name) {
            data.name = input.name;
            setChange(changes, 'name', existing.name, input.name);
          }

          if (input.code !== undefined && input.code !== existing.code) {
            data.code = input.code;
            setChange(changes, 'code', existing.code, input.code);
          }

          if (input.description !== undefined && input.description !== existing.description) {
            data.description = input.description;
            setChange(changes, 'description', existing.description, input.description);
          }

          if (
            input.headEmployeeId !== undefined &&
            input.headEmployeeId !== existing.headEmployeeId
          ) {
            if (input.headEmployeeId === null) {
              data.headEmployee = { disconnect: true };
            } else {
              await requireEmployeeForHead(
                transaction,
                access.organizationId,
                input.headEmployeeId,
              );
              data.headEmployee = { connect: { id: input.headEmployeeId } };
            }

            setChange(changes, 'headEmployeeId', existing.headEmployeeId, input.headEmployeeId);
          }

          if (Object.keys(changes).length === 0) {
            const activeCount = await countActiveEmployees(
              transaction,
              access.organizationId,
              existing.id,
            );
            return { department: toDepartment(existing, activeCount) };
          }

          const updated = await transaction.department.update({
            where: { id: existing.id },
            data,
            include: departmentInclude,
          });

          await recordAuditEvent(transaction, {
            organizationId: access.organizationId,
            actorUserId: access.userId,
            action: AUDIT_ACTIONS.DEPARTMENT_UPDATED,
            targetType: 'department',
            targetId: updated.id,
            metadata: {
              code: updated.code,
              changes,
            },
          });

          const activeCount = await countActiveEmployees(
            transaction,
            access.organizationId,
            updated.id,
          );

          return { department: toDepartment(updated, activeCount) };
        });
      } catch (error) {
        if (isUniqueConstraintError(error, 'code')) {
          throw new ApiError(
            409,
            API_ERROR_CODES.DEPARTMENT_CODE_IN_USE,
            'A department with this code already exists in the organization.',
          );
        }

        throw error;
      }
    },

    async setStatus(access, departmentId, input) {
      return client.$transaction(async (transaction) => {
        await lockOrganization(transaction, access.organizationId);

        const existing = await findDepartment(transaction, access.organizationId, departmentId);

        if (existing.isActive === input.isActive) {
          const activeCount = await countActiveEmployees(
            transaction,
            access.organizationId,
            existing.id,
          );
          return { department: toDepartment(existing, activeCount) };
        }

        if (!input.isActive) {
          const activeEmployees = await countActiveEmployees(
            transaction,
            access.organizationId,
            existing.id,
          );

          if (activeEmployees > 0) {
            throw new ApiError(
              409,
              API_ERROR_CODES.DEPARTMENT_IN_USE,
              `This department still has ${activeEmployees} active ${
                activeEmployees === 1 ? 'employee' : 'employees'
              }. Reassign or terminate them before deactivating it.`,
            );
          }
        }

        const updated = await transaction.department.update({
          where: { id: existing.id },
          data: { isActive: input.isActive },
          include: departmentInclude,
        });

        await recordAuditEvent(transaction, {
          organizationId: access.organizationId,
          actorUserId: access.userId,
          action: AUDIT_ACTIONS.DEPARTMENT_STATUS_CHANGED,
          targetType: 'department',
          targetId: updated.id,
          metadata: {
            code: updated.code,
            from: existing.isActive,
            to: updated.isActive,
          },
        });

        const activeCount = await countActiveEmployees(
          transaction,
          access.organizationId,
          updated.id,
        );

        return { department: toDepartment(updated, activeCount) };
      });
    },
  };
}
