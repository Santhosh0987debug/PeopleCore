import {
  API_ERROR_CODES,
  type JobTitleCreateInput,
  type JobTitleDetailData,
  type JobTitleListData,
  type JobTitleStatusInput,
  type JobTitleUpdateInput,
} from '@peoplecore/shared';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { ApiError } from '../http/api-error.js';
import { AUDIT_ACTIONS, recordAuditEvent } from '../rbac/audit.js';
import type { OrganizationAccess, RbacDatabase } from '../rbac/authorization.js';
import {
  isUniqueConstraintError,
  jobTitleInclude,
  lockOrganization,
  notFound,
  requireActiveDepartment,
  toJobTitle,
  type JobTitleRecord,
} from './common.js';

export interface JobTitleService {
  list: (access: OrganizationAccess) => Promise<JobTitleListData>;
  get: (access: OrganizationAccess, jobTitleId: string) => Promise<JobTitleDetailData>;
  create: (access: OrganizationAccess, input: JobTitleCreateInput) => Promise<JobTitleDetailData>;
  update: (
    access: OrganizationAccess,
    jobTitleId: string,
    input: JobTitleUpdateInput,
  ) => Promise<JobTitleDetailData>;
  setStatus: (
    access: OrganizationAccess,
    jobTitleId: string,
    input: JobTitleStatusInput,
  ) => Promise<JobTitleDetailData>;
}

export interface JobTitleServiceOptions {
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

async function findJobTitle(
  database: RbacDatabase,
  organizationId: string,
  jobTitleId: string,
): Promise<JobTitleRecord> {
  const jobTitle = await database.jobTitle.findFirst({
    where: { id: jobTitleId, organizationId },
    include: jobTitleInclude,
  });

  if (!jobTitle) {
    notFound('Job title');
  }

  return jobTitle;
}

async function countActiveEmployees(
  database: RbacDatabase,
  organizationId: string,
  jobTitleId: string,
): Promise<number> {
  return database.employee.count({
    where: {
      organizationId,
      jobTitleId,
      status: { not: 'TERMINATED' },
    },
  });
}

export function createJobTitleService({ client }: JobTitleServiceOptions): JobTitleService {
  return {
    async list(access) {
      const [jobTitles, activeGroups] = await Promise.all([
        client.jobTitle.findMany({
          where: { organizationId: access.organizationId },
          include: jobTitleInclude,
          orderBy: [{ isActive: 'desc' }, { title: 'asc' }],
        }),
        client.employee.groupBy({
          by: ['jobTitleId'],
          where: {
            organizationId: access.organizationId,
            status: { not: 'TERMINATED' },
          },
          _count: { _all: true },
        }),
      ]);

      const activeByJobTitle = new Map(
        activeGroups.map((group) => [group.jobTitleId, group._count._all]),
      );

      return {
        jobTitles: jobTitles.map((jobTitle) =>
          toJobTitle(jobTitle, activeByJobTitle.get(jobTitle.id) ?? 0),
        ),
      };
    },

    async get(access, jobTitleId) {
      const jobTitle = await findJobTitle(client, access.organizationId, jobTitleId);
      const activeCount = await countActiveEmployees(client, access.organizationId, jobTitle.id);
      return { jobTitle: toJobTitle(jobTitle, activeCount) };
    },

    async create(access, input) {
      try {
        return await client.$transaction(async (transaction) => {
          await lockOrganization(transaction, access.organizationId);

          if (input.departmentId) {
            await requireActiveDepartment(transaction, access.organizationId, input.departmentId);
          }

          const created = await transaction.jobTitle.create({
            data: {
              organizationId: access.organizationId,
              title: input.title,
              code: input.code,
              description: input.description ?? null,
              departmentId: input.departmentId ?? null,
            },
            include: jobTitleInclude,
          });

          await recordAuditEvent(transaction, {
            organizationId: access.organizationId,
            actorUserId: access.userId,
            action: AUDIT_ACTIONS.JOB_TITLE_CREATED,
            targetType: 'job_title',
            targetId: created.id,
            metadata: {
              code: created.code,
              title: created.title,
              departmentId: created.departmentId,
            },
          });

          return { jobTitle: toJobTitle(created, 0) };
        });
      } catch (error) {
        if (isUniqueConstraintError(error, 'code')) {
          throw new ApiError(
            409,
            API_ERROR_CODES.JOB_TITLE_CODE_IN_USE,
            'A job title with this code already exists in the organization.',
          );
        }

        throw error;
      }
    },

    async update(access, jobTitleId, input) {
      try {
        return await client.$transaction(async (transaction) => {
          await lockOrganization(transaction, access.organizationId);

          const existing = await findJobTitle(transaction, access.organizationId, jobTitleId);

          const data: Prisma.JobTitleUpdateInput = {};
          const changes: ChangeMap = {};

          if (input.title !== undefined && input.title !== existing.title) {
            data.title = input.title;
            setChange(changes, 'title', existing.title, input.title);
          }

          if (input.code !== undefined && input.code !== existing.code) {
            data.code = input.code;
            setChange(changes, 'code', existing.code, input.code);
          }

          if (input.description !== undefined && input.description !== existing.description) {
            data.description = input.description;
            setChange(changes, 'description', existing.description, input.description);
          }

          if (input.departmentId !== undefined && input.departmentId !== existing.departmentId) {
            if (input.departmentId === null) {
              data.department = { disconnect: true };
            } else {
              await requireActiveDepartment(transaction, access.organizationId, input.departmentId);
              data.department = { connect: { id: input.departmentId } };
            }

            setChange(changes, 'departmentId', existing.departmentId, input.departmentId);
          }

          if (Object.keys(changes).length === 0) {
            const activeCount = await countActiveEmployees(
              transaction,
              access.organizationId,
              existing.id,
            );
            return { jobTitle: toJobTitle(existing, activeCount) };
          }

          const updated = await transaction.jobTitle.update({
            where: { id: existing.id },
            data,
            include: jobTitleInclude,
          });

          await recordAuditEvent(transaction, {
            organizationId: access.organizationId,
            actorUserId: access.userId,
            action: AUDIT_ACTIONS.JOB_TITLE_UPDATED,
            targetType: 'job_title',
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

          return { jobTitle: toJobTitle(updated, activeCount) };
        });
      } catch (error) {
        if (isUniqueConstraintError(error, 'code')) {
          throw new ApiError(
            409,
            API_ERROR_CODES.JOB_TITLE_CODE_IN_USE,
            'A job title with this code already exists in the organization.',
          );
        }

        throw error;
      }
    },

    async setStatus(access, jobTitleId, input) {
      return client.$transaction(async (transaction) => {
        await lockOrganization(transaction, access.organizationId);

        const existing = await findJobTitle(transaction, access.organizationId, jobTitleId);

        if (existing.isActive === input.isActive) {
          const activeCount = await countActiveEmployees(
            transaction,
            access.organizationId,
            existing.id,
          );
          return { jobTitle: toJobTitle(existing, activeCount) };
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
              API_ERROR_CODES.JOB_TITLE_IN_USE,
              `This job title is still assigned to ${activeEmployees} active ${
                activeEmployees === 1 ? 'employee' : 'employees'
              }. Reassign or terminate them before deactivating it.`,
            );
          }
        }

        const updated = await transaction.jobTitle.update({
          where: { id: existing.id },
          data: { isActive: input.isActive },
          include: jobTitleInclude,
        });

        await recordAuditEvent(transaction, {
          organizationId: access.organizationId,
          actorUserId: access.userId,
          action: AUDIT_ACTIONS.JOB_TITLE_STATUS_CHANGED,
          targetType: 'job_title',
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

        return { jobTitle: toJobTitle(updated, activeCount) };
      });
    },
  };
}
