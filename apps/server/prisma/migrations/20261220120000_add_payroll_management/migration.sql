-- CreateEnum
CREATE TYPE "payroll_component_type" AS ENUM ('EARNING', 'DEDUCTION');

-- CreateEnum
CREATE TYPE "payroll_calculation_type" AS ENUM ('FIXED', 'PERCENTAGE');

-- CreateEnum
CREATE TYPE "payroll_percentage_base" AS ENUM ('BASIC', 'GROSS_EARNINGS');

-- CreateEnum
CREATE TYPE "payroll_rounding_mode" AS ENUM ('HALF_UP', 'HALF_EVEN', 'FLOOR', 'CEIL');

-- CreateEnum
CREATE TYPE "payroll_frequency" AS ENUM ('MONTHLY', 'BIWEEKLY', 'WEEKLY');

-- CreateEnum
CREATE TYPE "payroll_pay_basis" AS ENUM ('CALENDAR_DAYS', 'FIXED_30_DAYS');

-- CreateEnum
CREATE TYPE "payroll_run_status" AS ENUM ('DRAFT', 'PROCESSING', 'REVIEWED', 'APPROVED', 'PAID', 'CANCELLED');

-- CreateEnum
CREATE TYPE "payroll_payment_status" AS ENUM ('PENDING', 'PAID', 'FAILED');

-- CreateEnum
CREATE TYPE "payroll_adjustment_type" AS ENUM ('EARNING', 'DEDUCTION');

-- CreateEnum
CREATE TYPE "payroll_adjustment_status" AS ENUM ('ACTIVE', 'REVERSED');

-- CreateTable
CREATE TABLE "payroll_policies" (
    "organizationId" UUID NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "currencyPrecision" INTEGER NOT NULL DEFAULT 2,
    "roundingMode" "payroll_rounding_mode" NOT NULL DEFAULT 'HALF_UP',
    "frequency" "payroll_frequency" NOT NULL DEFAULT 'MONTHLY',
    "payBasis" "payroll_pay_basis" NOT NULL DEFAULT 'CALENDAR_DAYS',
    "fixedMonthDays" INTEGER NOT NULL DEFAULT 30,
    "absenceDeductionEnabled" BOOLEAN NOT NULL DEFAULT true,
    "lateDeductionEnabled" BOOLEAN NOT NULL DEFAULT false,
    "lateGraceMinutes" INTEGER NOT NULL DEFAULT 10,
    "lateOccurrencesPerDay" INTEGER NOT NULL DEFAULT 3,
    "unpaidLeaveDeductionEnabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payroll_policies_pkey" PRIMARY KEY ("organizationId")
);

-- CreateTable
CREATE TABLE "salary_structures" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organizationId" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "code" VARCHAR(24) NOT NULL,
    "description" VARCHAR(500),
    "effectiveFrom" DATE NOT NULL,
    "effectiveTo" DATE,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" UUID,
    "updatedById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "salary_structures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "salary_structure_components" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organizationId" UUID NOT NULL,
    "structureId" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "code" VARCHAR(24) NOT NULL,
    "type" "payroll_component_type" NOT NULL,
    "calculationType" "payroll_calculation_type" NOT NULL DEFAULT 'FIXED',
    "amount" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "percentage" DECIMAL(9,4) NOT NULL DEFAULT 0,
    "percentageBase" "payroll_percentage_base",
    "isBasic" BOOLEAN NOT NULL DEFAULT false,
    "prorationEligible" BOOLEAN NOT NULL DEFAULT true,
    "appliesToEmploymentTypes" "employment_type"[] DEFAULT ARRAY['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN']::"employment_type"[],
    "sequence" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "notes" VARCHAR(500),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "salary_structure_components_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employee_compensations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organizationId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "salaryStructureId" UUID NOT NULL,
    "monthlySalary" DECIMAL(14,4) NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "effectiveTo" DATE,
    "revisionNumber" INTEGER NOT NULL,
    "changeReason" VARCHAR(500),
    "notes" VARCHAR(1000),
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "employee_compensations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_periods" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organizationId" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "payDate" DATE NOT NULL,
    "frequency" "payroll_frequency" NOT NULL DEFAULT 'MONTHLY',
    "notes" VARCHAR(1000),
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payroll_periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_runs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organizationId" UUID NOT NULL,
    "periodId" UUID NOT NULL,
    "runNumber" INTEGER NOT NULL,
    "status" "payroll_run_status" NOT NULL DEFAULT 'DRAFT',
    "currency" VARCHAR(3) NOT NULL,
    "currencyPrecision" INTEGER NOT NULL,
    "roundingMode" "payroll_rounding_mode" NOT NULL,
    "policySnapshot" JSONB,
    "periodSnapshot" JSONB,
    "totalGross" DECIMAL(16,4) NOT NULL DEFAULT 0,
    "totalDeductions" DECIMAL(16,4) NOT NULL DEFAULT 0,
    "totalNet" DECIMAL(16,4) NOT NULL DEFAULT 0,
    "employeeCount" INTEGER NOT NULL DEFAULT 0,
    "calculationVersion" INTEGER NOT NULL DEFAULT 0,
    "createdById" UUID,
    "processedById" UUID,
    "processedAt" TIMESTAMPTZ(3),
    "reviewedById" UUID,
    "reviewedAt" TIMESTAMPTZ(3),
    "reviewedNote" VARCHAR(1000),
    "approvedById" UUID,
    "approvedAt" TIMESTAMPTZ(3),
    "approvalNote" VARCHAR(1000),
    "rejectionReason" VARCHAR(1000),
    "cancelledById" UUID,
    "cancelledAt" TIMESTAMPTZ(3),
    "cancellationReason" VARCHAR(1000),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payroll_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_run_exclusions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organizationId" UUID NOT NULL,
    "runId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payroll_run_exclusions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_run_employees" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organizationId" UUID NOT NULL,
    "runId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "calculation" JSONB NOT NULL,
    "payableDays" DECIMAL(8,2) NOT NULL,
    "denominatorDays" DECIMAL(8,2) NOT NULL,
    "grossEarnings" DECIMAL(16,4) NOT NULL,
    "totalDeductions" DECIMAL(16,4) NOT NULL,
    "netPay" DECIMAL(16,4) NOT NULL,
    "adjustmentsNet" DECIMAL(16,4) NOT NULL DEFAULT 0,
    "paymentStatus" "payroll_payment_status" NOT NULL DEFAULT 'PENDING',
    "paymentDate" DATE,
    "paymentReference" VARCHAR(120),
    "paymentNotes" VARCHAR(500),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payroll_run_employees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_adjustments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organizationId" UUID NOT NULL,
    "runId" UUID NOT NULL,
    "runEmployeeId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "type" "payroll_adjustment_type" NOT NULL,
    "amount" DECIMAL(14,4) NOT NULL,
    "reason" VARCHAR(1000) NOT NULL,
    "status" "payroll_adjustment_status" NOT NULL DEFAULT 'ACTIVE',
    "reversalOfAdjustmentId" UUID,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payroll_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payslips" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organizationId" UUID NOT NULL,
    "runId" UUID NOT NULL,
    "runEmployeeId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "payslipNumber" VARCHAR(48) NOT NULL,
    "periodStart" DATE NOT NULL,
    "periodEnd" DATE NOT NULL,
    "payDate" DATE NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "precision" INTEGER NOT NULL,
    "grossEarnings" DECIMAL(16,4) NOT NULL,
    "totalDeductions" DECIMAL(16,4) NOT NULL,
    "netPay" DECIMAL(16,4) NOT NULL,
    "snapshot" JSONB NOT NULL,
    "issuedById" UUID,
    "issuedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payslips_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "salary_structures_organizationId_isActive_idx" ON "salary_structures"("organizationId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "salary_structures_organizationId_code_key" ON "salary_structures"("organizationId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "salary_structures_organizationId_name_key" ON "salary_structures"("organizationId", "name");

-- CreateIndex
CREATE INDEX "salary_structure_components_organizationId_structureId_sequ_idx" ON "salary_structure_components"("organizationId", "structureId", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "salary_structure_components_structureId_code_key" ON "salary_structure_components"("structureId", "code");

-- CreateIndex
CREATE INDEX "employee_compensations_organizationId_employeeId_effectiveF_idx" ON "employee_compensations"("organizationId", "employeeId", "effectiveFrom");

-- CreateIndex
CREATE INDEX "employee_compensations_salaryStructureId_idx" ON "employee_compensations"("salaryStructureId");

-- CreateIndex
CREATE UNIQUE INDEX "employee_compensations_organizationId_employeeId_effectiveF_key" ON "employee_compensations"("organizationId", "employeeId", "effectiveFrom");

-- CreateIndex
CREATE INDEX "payroll_periods_organizationId_startDate_idx" ON "payroll_periods"("organizationId", "startDate");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_periods_organizationId_name_key" ON "payroll_periods"("organizationId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_periods_organizationId_startDate_endDate_key" ON "payroll_periods"("organizationId", "startDate", "endDate");

-- CreateIndex
CREATE INDEX "payroll_runs_organizationId_status_idx" ON "payroll_runs"("organizationId", "status");

-- CreateIndex
CREATE INDEX "payroll_runs_organizationId_periodId_idx" ON "payroll_runs"("organizationId", "periodId");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_runs_periodId_runNumber_key" ON "payroll_runs"("periodId", "runNumber");

-- CreateIndex
CREATE INDEX "payroll_run_exclusions_organizationId_runId_idx" ON "payroll_run_exclusions"("organizationId", "runId");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_run_exclusions_runId_employeeId_key" ON "payroll_run_exclusions"("runId", "employeeId");

-- CreateIndex
CREATE INDEX "payroll_run_employees_organizationId_employeeId_idx" ON "payroll_run_employees"("organizationId", "employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_run_employees_runId_employeeId_key" ON "payroll_run_employees"("runId", "employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_adjustments_reversalOfAdjustmentId_key" ON "payroll_adjustments"("reversalOfAdjustmentId");

-- CreateIndex
CREATE INDEX "payroll_adjustments_organizationId_runId_employeeId_idx" ON "payroll_adjustments"("organizationId", "runId", "employeeId");

-- CreateIndex
CREATE INDEX "payroll_adjustments_runEmployeeId_idx" ON "payroll_adjustments"("runEmployeeId");

-- CreateIndex
CREATE UNIQUE INDEX "payslips_runEmployeeId_key" ON "payslips"("runEmployeeId");

-- CreateIndex
CREATE INDEX "payslips_organizationId_employeeId_periodStart_idx" ON "payslips"("organizationId", "employeeId", "periodStart");

-- CreateIndex
CREATE INDEX "payslips_organizationId_runId_idx" ON "payslips"("organizationId", "runId");

-- CreateIndex
CREATE UNIQUE INDEX "payslips_organizationId_payslipNumber_key" ON "payslips"("organizationId", "payslipNumber");

-- AddForeignKey
ALTER TABLE "payroll_policies" ADD CONSTRAINT "payroll_policies_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_structures" ADD CONSTRAINT "salary_structures_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_structures" ADD CONSTRAINT "salary_structures_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_structures" ADD CONSTRAINT "salary_structures_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_structure_components" ADD CONSTRAINT "salary_structure_components_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_structure_components" ADD CONSTRAINT "salary_structure_components_structureId_fkey" FOREIGN KEY ("structureId") REFERENCES "salary_structures"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_compensations" ADD CONSTRAINT "employee_compensations_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_compensations" ADD CONSTRAINT "employee_compensations_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_compensations" ADD CONSTRAINT "employee_compensations_salaryStructureId_fkey" FOREIGN KEY ("salaryStructureId") REFERENCES "salary_structures"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_compensations" ADD CONSTRAINT "employee_compensations_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_periods" ADD CONSTRAINT "payroll_periods_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_periods" ADD CONSTRAINT "payroll_periods_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "payroll_periods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_processedById_fkey" FOREIGN KEY ("processedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_cancelledById_fkey" FOREIGN KEY ("cancelledById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_run_exclusions" ADD CONSTRAINT "payroll_run_exclusions_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_run_exclusions" ADD CONSTRAINT "payroll_run_exclusions_runId_fkey" FOREIGN KEY ("runId") REFERENCES "payroll_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_run_exclusions" ADD CONSTRAINT "payroll_run_exclusions_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_run_exclusions" ADD CONSTRAINT "payroll_run_exclusions_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_run_employees" ADD CONSTRAINT "payroll_run_employees_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_run_employees" ADD CONSTRAINT "payroll_run_employees_runId_fkey" FOREIGN KEY ("runId") REFERENCES "payroll_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_run_employees" ADD CONSTRAINT "payroll_run_employees_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_adjustments" ADD CONSTRAINT "payroll_adjustments_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_adjustments" ADD CONSTRAINT "payroll_adjustments_runId_fkey" FOREIGN KEY ("runId") REFERENCES "payroll_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_adjustments" ADD CONSTRAINT "payroll_adjustments_runEmployeeId_fkey" FOREIGN KEY ("runEmployeeId") REFERENCES "payroll_run_employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_adjustments" ADD CONSTRAINT "payroll_adjustments_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_adjustments" ADD CONSTRAINT "payroll_adjustments_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_adjustments" ADD CONSTRAINT "payroll_adjustments_reversalOfAdjustmentId_fkey" FOREIGN KEY ("reversalOfAdjustmentId") REFERENCES "payroll_adjustments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payslips" ADD CONSTRAINT "payslips_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payslips" ADD CONSTRAINT "payslips_runId_fkey" FOREIGN KEY ("runId") REFERENCES "payroll_runs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payslips" ADD CONSTRAINT "payslips_runEmployeeId_fkey" FOREIGN KEY ("runEmployeeId") REFERENCES "payroll_run_employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payslips" ADD CONSTRAINT "payslips_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payslips" ADD CONSTRAINT "payslips_issuedById_fkey" FOREIGN KEY ("issuedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Phase 7 hardening: invariants that Prisma cannot express for PostgreSQL ------

-- One active (non-cancelled) run per payroll period.
CREATE UNIQUE INDEX "payroll_runs_one_active_per_period_key"
ON "payroll_runs" ("periodId")
WHERE "status" <> 'CANCELLED';

-- Only one open-ended compensation revision per employee.
CREATE UNIQUE INDEX "employee_compensations_one_open_per_employee_key"
ON "employee_compensations" ("organizationId", "employeeId")
WHERE "effectiveTo" IS NULL;

ALTER TABLE "payroll_policies"
  ADD CONSTRAINT "payroll_policies_currency_check"
  CHECK ("currency" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "payroll_policies_precision_check"
  CHECK ("currencyPrecision" BETWEEN 0 AND 4),
  ADD CONSTRAINT "payroll_policies_fixed_days_check"
  CHECK ("fixedMonthDays" BETWEEN 1 AND 31),
  ADD CONSTRAINT "payroll_policies_late_check"
  CHECK ("lateGraceMinutes" >= 0 AND "lateOccurrencesPerDay" BETWEEN 1 AND 31);

ALTER TABLE "salary_structures"
  ADD CONSTRAINT "salary_structures_code_format_check"
  CHECK ("code" ~ '^[A-Z0-9][A-Z0-9_-]*$'),
  ADD CONSTRAINT "salary_structures_effective_range_check"
  CHECK ("effectiveTo" IS NULL OR "effectiveTo" >= "effectiveFrom");

ALTER TABLE "salary_structure_components"
  ADD CONSTRAINT "salary_structure_components_code_format_check"
  CHECK ("code" ~ '^[A-Z0-9][A-Z0-9_-]*$'),
  ADD CONSTRAINT "salary_structure_components_values_check"
  CHECK ("amount" >= 0 AND "percentage" >= 0 AND "sequence" >= 0),
  ADD CONSTRAINT "salary_structure_components_employment_types_check"
  CHECK (cardinality("appliesToEmploymentTypes") > 0),
  ADD CONSTRAINT "salary_structure_components_calculation_check"
  CHECK (
    ("calculationType" = 'FIXED' AND "percentageBase" IS NULL)
    OR ("calculationType" = 'PERCENTAGE' AND "percentageBase" IS NOT NULL)
  ),
  ADD CONSTRAINT "salary_structure_components_basic_check"
  CHECK (NOT "isBasic" OR ("type" = 'EARNING' AND "calculationType" = 'FIXED'));

ALTER TABLE "employee_compensations"
  ADD CONSTRAINT "employee_compensations_salary_check"
  CHECK ("monthlySalary" > 0),
  ADD CONSTRAINT "employee_compensations_currency_check"
  CHECK ("currency" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "employee_compensations_effective_range_check"
  CHECK ("effectiveTo" IS NULL OR "effectiveTo" >= "effectiveFrom"),
  ADD CONSTRAINT "employee_compensations_revision_check"
  CHECK ("revisionNumber" > 0);

ALTER TABLE "payroll_periods"
  ADD CONSTRAINT "payroll_periods_date_range_check"
  CHECK ("endDate" >= "startDate" AND "payDate" >= "startDate");

ALTER TABLE "payroll_runs"
  ADD CONSTRAINT "payroll_runs_numbers_check"
  CHECK ("runNumber" > 0 AND "currencyPrecision" BETWEEN 0 AND 4 AND "employeeCount" >= 0),
  ADD CONSTRAINT "payroll_runs_totals_check"
  CHECK ("totalGross" >= 0 AND "totalDeductions" >= 0 AND "totalNet" >= 0),
  ADD CONSTRAINT "payroll_runs_cancellation_check"
  CHECK ("status" <> 'CANCELLED' OR ("cancelledAt" IS NOT NULL AND "cancellationReason" IS NOT NULL));

ALTER TABLE "payroll_run_employees"
  ADD CONSTRAINT "payroll_run_employees_amounts_check"
  CHECK ("payableDays" >= 0 AND "grossEarnings" >= 0 AND "totalDeductions" >= 0 AND "netPay" >= 0),
  ADD CONSTRAINT "payroll_run_employees_paid_check"
  CHECK ("paymentStatus" <> 'PAID' OR "paymentDate" IS NOT NULL);

ALTER TABLE "payroll_adjustments"
  ADD CONSTRAINT "payroll_adjustments_amount_check"
  CHECK ("amount" > 0);

ALTER TABLE "payslips"
  ADD CONSTRAINT "payslips_amounts_check"
  CHECK ("grossEarnings" >= 0 AND "totalDeductions" >= 0 AND "netPay" >= 0),
  ADD CONSTRAINT "payslips_range_check"
  CHECK ("periodEnd" >= "periodStart");

