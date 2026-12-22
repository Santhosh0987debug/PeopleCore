import {
  API_ERROR_CODES,
  payslipSnapshotSchema,
  type PayslipDetail,
  type PayslipDetailData,
  type PayslipListData,
  type PayslipListQuery,
  type PayslipSummary,
} from '@peoplecore/shared';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { formatIsoDateUtc } from '../attendance/time.js';
import { ApiError } from '../http/api-error.js';
import { userReferenceSelect } from '../people/common.js';
import { scaledToNumber, parseDecimalToScaled } from './calculation.js';
import { adjustmentInclude, toPayrollAdjustment } from './common.js';
import type { OrganizationAccess, RbacDatabase } from '../rbac/authorization.js';

const payslipInclude = {
  run: { select: { id: true, runNumber: true } },
  runEmployee: {
    include: {
      adjustments: { include: adjustmentInclude, orderBy: { createdAt: 'asc' as const } },
    },
  },
  issuedBy: { select: userReferenceSelect },
} as const;

type PayslipRecord = Prisma.PayslipGetPayload<{ include: typeof payslipInclude }>;

function parseSnapshot(record: PayslipRecord) {
  const parsed = payslipSnapshotSchema.safeParse(record.snapshot);
  if (!parsed.success) {
    throw new ApiError(
      500,
      API_ERROR_CODES.INTERNAL_ERROR,
      'The stored payslip snapshot could not be read.',
    );
  }
  return parsed.data;
}

function toSummary(record: PayslipRecord): PayslipSummary {
  const snapshot = parseSnapshot(record);
  return {
    id: record.id,
    payslipNumber: record.payslipNumber,
    organizationId: record.organizationId,
    employee: snapshot.employee,
    runId: record.runId,
    runNumber: record.run.runNumber,
    period: {
      id: snapshot.period.id,
      name: snapshot.period.name,
      startDate: snapshot.period.startDate,
      endDate: snapshot.period.endDate,
      payDate: snapshot.period.payDate,
    },
    currency: record.currency,
    precision: record.precision,
    grossEarnings: Number(record.grossEarnings),
    totalDeductions: Number(record.totalDeductions),
    netPay: Number(record.netPay),
    adjustmentsNet: Number(record.runEmployee.adjustmentsNet),
    adjustedNetPay: scaledToNumber(
      parseDecimalToScaled(String(record.netPay)) +
        parseDecimalToScaled(String(record.runEmployee.adjustmentsNet)),
      record.precision,
    ),
    paymentStatus: record.runEmployee.paymentStatus,
    paymentDate: record.runEmployee.paymentDate
      ? formatIsoDateUtc(record.runEmployee.paymentDate)
      : null,
    paymentReference: record.runEmployee.paymentReference,
    issuedBy: record.issuedBy
      ? {
          id: record.issuedBy.id,
          email: record.issuedBy.email,
          firstName: record.issuedBy.firstName,
          lastName: record.issuedBy.lastName,
        }
      : null,
    issuedAt: record.issuedAt.toISOString(),
  };
}

function toDetail(record: PayslipRecord): PayslipDetail {
  const snapshot = parseSnapshot(record);
  return {
    ...toSummary(record),
    calculation: snapshot.calculation,
    adjustments: record.runEmployee.adjustments.map((adjustment) =>
      toPayrollAdjustment(adjustment),
    ),
  };
}

function selfPayrollAccessDenied(): never {
  throw new ApiError(
    403,
    API_ERROR_CODES.PAYSLIP_SELF_ACCESS_DENIED,
    'You can only access your own payslips.',
  );
}

async function requireLinkedEmployee(
  database: RbacDatabase,
  access: OrganizationAccess,
): Promise<{ id: string }> {
  const employee = await database.employee.findFirst({
    where: { organizationId: access.organizationId, userId: access.userId },
    select: { id: true },
  });
  if (!employee) {
    throw new ApiError(
      403,
      API_ERROR_CODES.PAYSLIP_SELF_NOT_LINKED,
      'Your user account is not linked to an employee record in this organization.',
    );
  }
  return employee;
}

function pagination(page: number, pageSize: number, total: number) {
  return {
    page,
    pageSize,
    total,
    totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
  };
}

async function listRecords(
  database: RbacDatabase,
  where: Prisma.PayslipWhereInput,
  query: PayslipListQuery,
): Promise<PayslipListData> {
  const [total, rows] = await Promise.all([
    database.payslip.count({ where }),
    database.payslip.findMany({
      where,
      include: payslipInclude,
      orderBy: [{ periodStart: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
  ]);
  return {
    payslips: rows.map(toSummary),
    pagination: pagination(query.page, query.pageSize, total),
  };
}

export interface PayslipService {
  list: (access: OrganizationAccess, query: PayslipListQuery) => Promise<PayslipListData>;
  get: (access: OrganizationAccess, payslipId: string) => Promise<PayslipDetailData>;
  listSelf: (access: OrganizationAccess, query: PayslipListQuery) => Promise<PayslipListData>;
  getSelf: (access: OrganizationAccess, payslipId: string) => Promise<PayslipDetailData>;
}

export function createPayslipService({ client }: { client: PrismaClient }): PayslipService {
  async function load(
    database: RbacDatabase,
    organizationId: string,
    payslipId: string,
  ): Promise<PayslipRecord> {
    const record = await database.payslip.findFirst({
      where: { id: payslipId, organizationId },
      include: payslipInclude,
    });
    if (!record) {
      throw new ApiError(404, API_ERROR_CODES.PAYSLIP_NOT_FOUND, 'Payslip was not found.');
    }
    return record;
  }

  return {
    async list(access, query) {
      const where: Prisma.PayslipWhereInput = { organizationId: access.organizationId };
      if (query.employeeId) {
        where.employeeId = query.employeeId;
      }
      if (query.runId) {
        where.runId = query.runId;
      }
      return listRecords(client, where, query);
    },

    async get(access, payslipId) {
      const record = await load(client, access.organizationId, payslipId);
      return { payslip: toDetail(record) };
    },

    async listSelf(access, query) {
      const employee = await requireLinkedEmployee(client, access);
      if (query.employeeId && query.employeeId !== employee.id) {
        selfPayrollAccessDenied();
      }
      const where: Prisma.PayslipWhereInput = {
        organizationId: access.organizationId,
        employeeId: employee.id,
      };
      if (query.runId) {
        where.runId = query.runId;
      }
      return listRecords(client, where, query);
    },

    async getSelf(access, payslipId) {
      const employee = await requireLinkedEmployee(client, access);
      const record = await load(client, access.organizationId, payslipId);
      if (record.employeeId !== employee.id) {
        selfPayrollAccessDenied();
      }
      return { payslip: toDetail(record) };
    },
  };
}
