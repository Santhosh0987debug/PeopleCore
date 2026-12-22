import {
  API_ERROR_CODES,
  salaryStructureComponentSchema,
  type SalaryStructureComponentInput,
  type SalaryStructureCreateInput,
  type SalaryStructureDetailData,
  type SalaryStructureListData,
  type SalaryStructureStatusInput,
  type SalaryStructureUpdateInput,
} from '@peoplecore/shared';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { formatIsoDateUtc, parseIsoDateUtc } from '../attendance/time.js';

import { conflict, lockOrganization, notFound } from '../people/common.js';
import { uniqueConstraintTarget } from '../lib/prisma-errors.js';
import { AUDIT_ACTIONS, recordAuditEvent } from '../rbac/audit.js';
import type { OrganizationAccess, RbacDatabase } from '../rbac/authorization.js';

const structureInclude = {
  components: {
    orderBy: [{ sequence: 'asc' as const }, { code: 'asc' as const }],
  },
  _count: { select: { compensations: true } },
  compensations: {
    select: { id: true, effectiveTo: true },
  },
} satisfies Prisma.SalaryStructureInclude;

type StructureRecord = Prisma.SalaryStructureGetPayload<{ include: typeof structureInclude }>;

function toStructure(record: StructureRecord, now = new Date()) {
  const today = formatIsoDateUtc(now);
  return {
    id: record.id,
    organizationId: record.organizationId,
    name: record.name,
    code: record.code,
    description: record.description,
    effectiveFrom: formatIsoDateUtc(record.effectiveFrom),
    effectiveTo: record.effectiveTo ? formatIsoDateUtc(record.effectiveTo) : null,
    isActive: record.isActive,
    components: record.components.map((component) =>
      salaryStructureComponentSchema.parse({
        id: component.id,
        structureId: component.structureId,
        name: component.name,
        code: component.code,
        type: component.type,
        calculationType: component.calculationType,
        amount: Number(component.amount),
        percentage: Number(component.percentage),
        percentageBase: component.percentageBase,
        isBasic: component.isBasic,
        prorationEligible: component.prorationEligible,
        appliesToEmploymentTypes: component.appliesToEmploymentTypes,
        sequence: component.sequence,
        isActive: component.isActive,
        notes: component.notes,
      }),
    ),
    compensationCount: record._count.compensations,
    activeCompensationCount: record.compensations.filter(
      (entry) => entry.effectiveTo === null || formatIsoDateUtc(entry.effectiveTo) >= today,
    ).length,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function componentData(component: SalaryStructureComponentInput) {
  return {
    name: component.name,
    code: component.code,
    type: component.type,
    calculationType: component.calculationType,
    amount: component.amount.toString(),
    percentage: component.percentage.toString(),
    percentageBase: component.percentageBase ?? null,
    isBasic: component.isBasic,
    prorationEligible: component.prorationEligible,
    appliesToEmploymentTypes: component.appliesToEmploymentTypes,
    sequence: component.sequence,
    isActive: component.isActive,
    notes: component.notes ?? null,
  };
}

function parseNullableDate(value: string | null | undefined): Date | null | undefined {
  if (value === undefined) {
    return undefined;
  }
  return value === null ? null : parseIsoDateUtc(value);
}

function mapStructureUniqueError(error: unknown): never {
  const target = uniqueConstraintTarget(error);
  if (target?.includes('code')) {
    conflict(
      API_ERROR_CODES.SALARY_STRUCTURE_CODE_IN_USE,
      'A salary structure with this code already exists.',
    );
  }
  if (target?.includes('name')) {
    conflict(
      API_ERROR_CODES.SALARY_STRUCTURE_NAME_IN_USE,
      'A salary structure with this name already exists.',
    );
  }
  throw error;
}

function assertValidComponentSet(components: SalaryStructureComponentInput[]): void {
  const basic = components.filter((component) => component.isBasic);
  if (basic.length !== 1) {
    conflict(
      API_ERROR_CODES.SALARY_STRUCTURE_BASIC_REQUIRED,
      'A salary structure requires exactly one basic earning component.',
    );
  }
  const codes = components.map((component) => component.code);
  if (new Set(codes).size !== codes.length) {
    conflict(
      API_ERROR_CODES.SALARY_STRUCTURE_COMPONENT_INVALID,
      'Component codes must be unique within a salary structure.',
    );
  }
}

export interface SalaryStructureService {
  list: (access: OrganizationAccess) => Promise<SalaryStructureListData>;
  get: (access: OrganizationAccess, structureId: string) => Promise<SalaryStructureDetailData>;
  create: (
    access: OrganizationAccess,
    input: SalaryStructureCreateInput,
  ) => Promise<SalaryStructureDetailData>;
  update: (
    access: OrganizationAccess,
    structureId: string,
    input: SalaryStructureUpdateInput,
  ) => Promise<SalaryStructureDetailData>;
  setStatus: (
    access: OrganizationAccess,
    structureId: string,
    input: SalaryStructureStatusInput,
  ) => Promise<SalaryStructureDetailData>;
}

async function loadStructure(
  database: RbacDatabase,
  organizationId: string,
  structureId: string,
): Promise<StructureRecord> {
  const record = await database.salaryStructure.findFirst({
    where: { id: structureId, organizationId },
    include: structureInclude,
  });
  if (!record) {
    notFound('Salary structure');
  }
  return record;
}

export function createSalaryStructureService({
  client,
  now = () => new Date(),
}: {
  client: PrismaClient;
  now?: (() => Date) | undefined;
}): SalaryStructureService {
  return {
    async list(access) {
      const rows = await client.salaryStructure.findMany({
        where: { organizationId: access.organizationId },
        include: structureInclude,
        orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
      });
      return { structures: rows.map((row) => toStructure(row, now())) };
    },

    async get(access, structureId) {
      const record = await loadStructure(client, access.organizationId, structureId);
      return { structure: toStructure(record, now()) };
    },

    async create(access, input) {
      assertValidComponentSet(input.components);
      try {
        return await client.$transaction(async (transaction) => {
          await lockOrganization(transaction, access.organizationId);

          const structure = await transaction.salaryStructure.create({
            data: {
              organizationId: access.organizationId,
              name: input.name,
              code: input.code,
              description: input.description ?? null,
              effectiveFrom: parseIsoDateUtc(input.effectiveFrom),
              effectiveTo: input.effectiveTo ? parseIsoDateUtc(input.effectiveTo) : null,
              createdById: access.userId,
              updatedById: access.userId,
              components: {
                create: input.components.map((component) => ({
                  organizationId: access.organizationId,
                  ...componentData(component),
                })),
              },
            },
            include: structureInclude,
          });

          await recordAuditEvent(transaction, {
            organizationId: access.organizationId,
            actorUserId: access.userId,
            action: AUDIT_ACTIONS.SALARY_STRUCTURE_CREATED,
            targetType: 'salary_structure',
            targetId: structure.id,
            metadata: {
              code: structure.code,
              effectiveFrom: input.effectiveFrom,
              effectiveTo: input.effectiveTo ?? null,
              componentCount: structure.components.length,
            },
          });

          return { structure: toStructure(structure, now()) };
        });
      } catch (error) {
        mapStructureUniqueError(error);
      }
    },

    async update(access, structureId, input) {
      if (input.components) {
        assertValidComponentSet(input.components);
      }
      try {
        return await client.$transaction(async (transaction) => {
          await lockOrganization(transaction, access.organizationId);
          const existing = await loadStructure(transaction, access.organizationId, structureId);

          const effectiveFrom =
            input.effectiveFrom !== undefined
              ? input.effectiveFrom
              : formatIsoDateUtc(existing.effectiveFrom);
          const effectiveTo =
            input.effectiveTo === undefined
              ? existing.effectiveTo
                ? formatIsoDateUtc(existing.effectiveTo)
                : null
              : input.effectiveTo;

          if (effectiveTo !== null && effectiveTo < effectiveFrom) {
            conflict(
              API_ERROR_CODES.SALARY_STRUCTURE_INVALID_RANGE,
              'The effective end date cannot be before the start date.',
            );
          }

          if (input.components && existing._count.compensations > 0) {
            conflict(
              API_ERROR_CODES.SALARY_STRUCTURE_IN_USE,
              'This structure is referenced by compensation records. Create a new salary structure version instead of changing its components.',
            );
          }

          if (input.name !== undefined && input.name !== existing.name) {
            const duplicate = await transaction.salaryStructure.findFirst({
              where: {
                organizationId: access.organizationId,
                name: input.name,
                id: { not: structureId },
              },
              select: { id: true },
            });
            if (duplicate) {
              conflict(
                API_ERROR_CODES.SALARY_STRUCTURE_NAME_IN_USE,
                'A salary structure with this name already exists.',
              );
            }
          }

          if (input.components) {
            await transaction.salaryStructureComponent.deleteMany({
              where: { structureId, organizationId: access.organizationId },
            });
            await transaction.salaryStructureComponent.createMany({
              data: input.components.map((component) => ({
                organizationId: access.organizationId,
                structureId,
                ...componentData(component),
              })),
            });
          }

          await transaction.salaryStructure.update({
            where: { id: structureId },
            data: {
              ...(input.name !== undefined ? { name: input.name } : {}),
              ...(input.description !== undefined ? { description: input.description } : {}),
              ...(input.effectiveFrom !== undefined
                ? { effectiveFrom: parseIsoDateUtc(input.effectiveFrom) }
                : {}),
              ...(input.effectiveTo !== undefined
                ? { effectiveTo: parseNullableDate(input.effectiveTo) ?? null }
                : {}),
              updatedById: access.userId,
            },
          });

          const updated = await loadStructure(transaction, access.organizationId, structureId);

          await recordAuditEvent(transaction, {
            organizationId: access.organizationId,
            actorUserId: access.userId,
            action: AUDIT_ACTIONS.SALARY_STRUCTURE_UPDATED,
            targetType: 'salary_structure',
            targetId: structureId,
            metadata: {
              code: updated.code,
              fields: Object.keys(input).filter((key) => key in input),
              componentsReplaced: Boolean(input.components),
              componentCount: updated.components.length,
            },
          });

          return { structure: toStructure(updated, now()) };
        });
      } catch (error) {
        mapStructureUniqueError(error);
      }
    },

    async setStatus(access, structureId, input) {
      return client.$transaction(async (transaction) => {
        await lockOrganization(transaction, access.organizationId);
        const existing = await loadStructure(transaction, access.organizationId, structureId);
        if (existing.isActive === input.isActive) {
          return { structure: toStructure(existing, now()) };
        }

        if (!input.isActive) {
          const today = parseIsoDateUtc(formatIsoDateUtc(now()));
          const activeAssignments = await transaction.employeeCompensation.count({
            where: {
              organizationId: access.organizationId,
              salaryStructureId: structureId,
              OR: [{ effectiveTo: null }, { effectiveTo: { gte: today } }],
            },
          });
          if (activeAssignments > 0) {
            conflict(
              API_ERROR_CODES.SALARY_STRUCTURE_IN_USE,
              'This salary structure is referenced by active compensation assignments. End or revise those assignments before deactivating it.',
            );
          }
        }

        await transaction.salaryStructure.update({
          where: { id: structureId },
          data: { isActive: input.isActive, updatedById: access.userId },
        });

        await recordAuditEvent(transaction, {
          organizationId: access.organizationId,
          actorUserId: access.userId,
          action: AUDIT_ACTIONS.SALARY_STRUCTURE_STATUS_CHANGED,
          targetType: 'salary_structure',
          targetId: structureId,
          metadata: { code: existing.code, isActive: input.isActive },
        });

        const updated = await loadStructure(transaction, access.organizationId, structureId);
        return { structure: toStructure(updated, now()) };
      });
    },
  };
}
