-- CreateEnum
CREATE TYPE "leave_request_status" AS ENUM ('DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "leave_cancellation_status" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "leave_balance_transaction_type" AS ENUM ('OPENING', 'GRANT', 'ADJUSTMENT', 'CARRY_FORWARD', 'LEAVE_USED', 'LEAVE_REVERSAL');

-- CreateEnum
CREATE TYPE "leave_grant_method" AS ENUM ('MANUAL', 'ANNUAL_GRANT');

-- CreateEnum
CREATE TYPE "half_day_period" AS ENUM ('MORNING', 'AFTERNOON');

-- AlterTable
ALTER TABLE "attendance_records" ADD COLUMN     "leaveRequestId" UUID;

-- CreateTable
CREATE TABLE "leave_types" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organizationId" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "code" VARCHAR(24) NOT NULL,
    "description" VARCHAR(500),
    "isPaid" BOOLEAN NOT NULL DEFAULT true,
    "allowHalfDay" BOOLEAN NOT NULL DEFAULT true,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT true,
    "applicableEmploymentTypes" "employment_type"[] DEFAULT ARRAY['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN']::"employment_type"[],
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "leave_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leave_policies" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organizationId" UUID NOT NULL,
    "leaveTypeId" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" VARCHAR(500),
    "leaveYearStartMonth" INTEGER NOT NULL DEFAULT 1,
    "annualEntitlementDays" DECIMAL(7,2) NOT NULL DEFAULT 0,
    "grantMethod" "leave_grant_method" NOT NULL DEFAULT 'MANUAL',
    "carryForwardAllowed" BOOLEAN NOT NULL DEFAULT false,
    "maxCarryForwardDays" DECIMAL(7,2) NOT NULL DEFAULT 0,
    "maxConsecutiveDays" INTEGER NOT NULL DEFAULT 30,
    "allowNegativeBalance" BOOLEAN NOT NULL DEFAULT false,
    "requiresCancellationApproval" BOOLEAN NOT NULL DEFAULT true,
    "effectiveFrom" DATE NOT NULL,
    "effectiveTo" DATE,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "leave_policies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leave_policy_assignments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organizationId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "leaveTypeId" UUID NOT NULL,
    "leavePolicyId" UUID NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "effectiveTo" DATE,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "leave_policy_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leave_balances" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organizationId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "leaveTypeId" UUID NOT NULL,
    "leaveYear" VARCHAR(9) NOT NULL,
    "openingBalance" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "grantedBalance" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "adjustedBalance" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "usedBalance" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "availableBalance" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "pendingBalance" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "leave_balances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leave_balance_transactions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organizationId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "leaveTypeId" UUID NOT NULL,
    "leaveRequestId" UUID,
    "transactionType" "leave_balance_transaction_type" NOT NULL,
    "quantity" DECIMAL(8,2) NOT NULL,
    "effectiveDate" DATE NOT NULL,
    "leaveYear" VARCHAR(9) NOT NULL,
    "reason" VARCHAR(1000) NOT NULL,
    "actorUserId" UUID NOT NULL,
    "reversalOfTransactionId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "leave_balance_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leave_requests" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organizationId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "leaveTypeId" UUID NOT NULL,
    "leavePolicyId" UUID,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "totalDays" DECIMAL(6,2) NOT NULL,
    "isHalfDay" BOOLEAN NOT NULL DEFAULT false,
    "halfDayPeriod" "half_day_period",
    "reason" VARCHAR(1000) NOT NULL,
    "status" "leave_request_status" NOT NULL DEFAULT 'DRAFT',
    "calculation" JSONB NOT NULL,
    "createdById" UUID,
    "submittedById" UUID,
    "submittedAt" TIMESTAMPTZ(3),
    "reviewedById" UUID,
    "reviewedAt" TIMESTAMPTZ(3),
    "reviewNote" VARCHAR(1000),
    "cancelledAt" TIMESTAMPTZ(3),
    "cancellationStatus" "leave_cancellation_status",
    "cancellationReason" VARCHAR(1000),
    "cancellationRequestedAt" TIMESTAMPTZ(3),
    "cancellationRequestedById" UUID,
    "cancellationReviewedAt" TIMESTAMPTZ(3),
    "cancellationReviewedById" UUID,
    "cancellationReviewNote" VARCHAR(1000),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "leave_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "leave_types_organizationId_isActive_idx" ON "leave_types"("organizationId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "leave_types_organizationId_code_key" ON "leave_types"("organizationId", "code");

-- CreateIndex
CREATE INDEX "leave_policies_organizationId_isActive_idx" ON "leave_policies"("organizationId", "isActive");

-- CreateIndex
CREATE INDEX "leave_policies_leaveTypeId_idx" ON "leave_policies"("leaveTypeId");

-- CreateIndex
CREATE UNIQUE INDEX "leave_policies_organizationId_name_key" ON "leave_policies"("organizationId", "name");

-- CreateIndex
CREATE INDEX "leave_policy_assignments_organizationId_employeeId_effectiv_idx" ON "leave_policy_assignments"("organizationId", "employeeId", "effectiveFrom");

-- CreateIndex
CREATE INDEX "leave_policy_assignments_leavePolicyId_effectiveFrom_idx" ON "leave_policy_assignments"("leavePolicyId", "effectiveFrom");

-- CreateIndex
CREATE INDEX "leave_policy_assignments_leaveTypeId_idx" ON "leave_policy_assignments"("leaveTypeId");

-- CreateIndex
CREATE UNIQUE INDEX "leave_policy_assignments_organizationId_employeeId_leaveTyp_key" ON "leave_policy_assignments"("organizationId", "employeeId", "leaveTypeId", "effectiveFrom");

-- CreateIndex
CREATE INDEX "leave_balances_organizationId_leaveYear_idx" ON "leave_balances"("organizationId", "leaveYear");

-- CreateIndex
CREATE INDEX "leave_balances_employeeId_leaveTypeId_idx" ON "leave_balances"("employeeId", "leaveTypeId");

-- CreateIndex
CREATE UNIQUE INDEX "leave_balances_organizationId_employeeId_leaveTypeId_leaveY_key" ON "leave_balances"("organizationId", "employeeId", "leaveTypeId", "leaveYear");

-- CreateIndex
CREATE UNIQUE INDEX "leave_balance_transactions_reversalOfTransactionId_key" ON "leave_balance_transactions"("reversalOfTransactionId");

-- CreateIndex
CREATE INDEX "leave_balance_transactions_organizationId_employeeId_leaveT_idx" ON "leave_balance_transactions"("organizationId", "employeeId", "leaveTypeId", "leaveYear");

-- CreateIndex
CREATE INDEX "leave_balance_transactions_organizationId_effectiveDate_idx" ON "leave_balance_transactions"("organizationId", "effectiveDate");

-- CreateIndex
CREATE INDEX "leave_balance_transactions_leaveRequestId_idx" ON "leave_balance_transactions"("leaveRequestId");

-- CreateIndex
CREATE INDEX "leave_balance_transactions_actorUserId_idx" ON "leave_balance_transactions"("actorUserId");

-- CreateIndex
CREATE UNIQUE INDEX "leave_balance_transactions_leaveRequestId_transactionType_key" ON "leave_balance_transactions"("leaveRequestId", "transactionType");

-- CreateIndex
CREATE INDEX "leave_requests_organizationId_status_createdAt_idx" ON "leave_requests"("organizationId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "leave_requests_organizationId_employeeId_startDate_idx" ON "leave_requests"("organizationId", "employeeId", "startDate");

-- CreateIndex
CREATE INDEX "leave_requests_organizationId_leaveTypeId_status_idx" ON "leave_requests"("organizationId", "leaveTypeId", "status");

-- CreateIndex
CREATE INDEX "leave_requests_leavePolicyId_idx" ON "leave_requests"("leavePolicyId");

-- CreateIndex
CREATE INDEX "leave_requests_reviewedById_idx" ON "leave_requests"("reviewedById");

-- CreateIndex
CREATE INDEX "attendance_records_leaveRequestId_idx" ON "attendance_records"("leaveRequestId");

-- AddForeignKey
ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_leaveRequestId_fkey" FOREIGN KEY ("leaveRequestId") REFERENCES "leave_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_types" ADD CONSTRAINT "leave_types_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_policies" ADD CONSTRAINT "leave_policies_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_policies" ADD CONSTRAINT "leave_policies_leaveTypeId_fkey" FOREIGN KEY ("leaveTypeId") REFERENCES "leave_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_policy_assignments" ADD CONSTRAINT "leave_policy_assignments_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_policy_assignments" ADD CONSTRAINT "leave_policy_assignments_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_policy_assignments" ADD CONSTRAINT "leave_policy_assignments_leaveTypeId_fkey" FOREIGN KEY ("leaveTypeId") REFERENCES "leave_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_policy_assignments" ADD CONSTRAINT "leave_policy_assignments_leavePolicyId_fkey" FOREIGN KEY ("leavePolicyId") REFERENCES "leave_policies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_balances" ADD CONSTRAINT "leave_balances_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_balances" ADD CONSTRAINT "leave_balances_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_balances" ADD CONSTRAINT "leave_balances_leaveTypeId_fkey" FOREIGN KEY ("leaveTypeId") REFERENCES "leave_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_balance_transactions" ADD CONSTRAINT "leave_balance_transactions_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_balance_transactions" ADD CONSTRAINT "leave_balance_transactions_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_balance_transactions" ADD CONSTRAINT "leave_balance_transactions_leaveTypeId_fkey" FOREIGN KEY ("leaveTypeId") REFERENCES "leave_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_balance_transactions" ADD CONSTRAINT "leave_balance_transactions_leaveRequestId_fkey" FOREIGN KEY ("leaveRequestId") REFERENCES "leave_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_balance_transactions" ADD CONSTRAINT "leave_balance_transactions_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_balance_transactions" ADD CONSTRAINT "leave_balance_transactions_reversalOfTransactionId_fkey" FOREIGN KEY ("reversalOfTransactionId") REFERENCES "leave_balance_transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_leaveTypeId_fkey" FOREIGN KEY ("leaveTypeId") REFERENCES "leave_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_leavePolicyId_fkey" FOREIGN KEY ("leavePolicyId") REFERENCES "leave_policies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_cancellationRequestedById_fkey" FOREIGN KEY ("cancellationRequestedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_cancellationReviewedById_fkey" FOREIGN KEY ("cancellationReviewedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Phase 6 hardening: invariants that Prisma cannot express for PostgreSQL ------

-- Only one open-ended policy assignment per employee and leave type.
CREATE UNIQUE INDEX "leave_policy_assignments_one_open_per_type_key"
ON "leave_policy_assignments" ("organizationId", "employeeId", "leaveTypeId")
WHERE "effectiveTo" IS NULL;

-- Only one opening ledger entry per employee, leave type, and leave year.
CREATE UNIQUE INDEX "leave_balance_transactions_one_opening_key"
ON "leave_balance_transactions" ("organizationId", "employeeId", "leaveTypeId", "leaveYear")
WHERE "transactionType" = 'OPENING';

-- Reject a duplicate active request for the same employee, type, date range,
-- and half-day period. Three partial indexes keep half-day periods distinct
-- without relying on a non-immutable enum-to-text expression.
CREATE UNIQUE INDEX "leave_requests_active_duplicate_full_day_key"
ON "leave_requests" ("organizationId", "employeeId", "leaveTypeId", "startDate", "endDate")
WHERE "status" IN ('PENDING', 'APPROVED') AND "isHalfDay" = false;

CREATE UNIQUE INDEX "leave_requests_active_duplicate_morning_key"
ON "leave_requests" ("organizationId", "employeeId", "leaveTypeId", "startDate", "endDate")
WHERE "status" IN ('PENDING', 'APPROVED') AND "halfDayPeriod" = 'MORNING';

CREATE UNIQUE INDEX "leave_requests_active_duplicate_afternoon_key"
ON "leave_requests" ("organizationId", "employeeId", "leaveTypeId", "startDate", "endDate")
WHERE "status" IN ('PENDING', 'APPROVED') AND "halfDayPeriod" = 'AFTERNOON';

ALTER TABLE "leave_types"
  ADD CONSTRAINT "leave_types_code_format_check"
  CHECK ("code" ~ '^[A-Z0-9][A-Z0-9_-]*$'),
  ADD CONSTRAINT "leave_types_employment_types_check"
  CHECK (cardinality("applicableEmploymentTypes") > 0);

ALTER TABLE "leave_policies"
  ADD CONSTRAINT "leave_policies_start_month_check"
  CHECK ("leaveYearStartMonth" BETWEEN 1 AND 12),
  ADD CONSTRAINT "leave_policies_entitlement_check"
  CHECK ("annualEntitlementDays" >= 0),
  ADD CONSTRAINT "leave_policies_carry_forward_check"
  CHECK ("maxCarryForwardDays" >= 0 AND ("carryForwardAllowed" OR "maxCarryForwardDays" = 0)),
  ADD CONSTRAINT "leave_policies_consecutive_check"
  CHECK ("maxConsecutiveDays" > 0),
  ADD CONSTRAINT "leave_policies_effective_range_check"
  CHECK ("effectiveTo" IS NULL OR "effectiveTo" >= "effectiveFrom");

ALTER TABLE "leave_policy_assignments"
  ADD CONSTRAINT "leave_policy_assignments_effective_range_check"
  CHECK ("effectiveTo" IS NULL OR "effectiveTo" >= "effectiveFrom");

ALTER TABLE "leave_balances"
  ADD CONSTRAINT "leave_balances_leave_year_check"
  CHECK ("leaveYear" ~ '^\d{4}-\d{4}$'),
  ADD CONSTRAINT "leave_balances_non_negative_usage_check"
  CHECK ("usedBalance" >= 0 AND "pendingBalance" >= 0);

ALTER TABLE "leave_balance_transactions"
  ADD CONSTRAINT "leave_balance_transactions_quantity_sign_check"
  CHECK (
    ("transactionType" = 'LEAVE_USED' AND "quantity" < 0)
    OR ("transactionType" IN ('OPENING', 'GRANT', 'CARRY_FORWARD') AND "quantity" > 0)
    OR ("transactionType" IN ('ADJUSTMENT', 'LEAVE_REVERSAL') AND "quantity" <> 0)
  ),
  ADD CONSTRAINT "leave_balance_transactions_request_link_check"
  CHECK (
    ("transactionType" IN ('LEAVE_USED', 'LEAVE_REVERSAL') AND "leaveRequestId" IS NOT NULL)
    OR (
      "transactionType" IN ('OPENING', 'GRANT', 'ADJUSTMENT', 'CARRY_FORWARD')
      AND "leaveRequestId" IS NULL
    )
  ),
  ADD CONSTRAINT "leave_balance_transactions_leave_year_check"
  CHECK ("leaveYear" ~ '^\d{4}-\d{4}$');

ALTER TABLE "leave_requests"
  ADD CONSTRAINT "leave_requests_date_range_check"
  CHECK ("endDate" >= "startDate"),
  ADD CONSTRAINT "leave_requests_total_days_check"
  CHECK ("totalDays" > 0),
  ADD CONSTRAINT "leave_requests_half_day_check"
  CHECK (
    ("isHalfDay" AND "startDate" = "endDate" AND "halfDayPeriod" IS NOT NULL)
    OR (NOT "isHalfDay" AND "halfDayPeriod" IS NULL)
  ),
  ADD CONSTRAINT "leave_requests_cancellation_review_check"
  CHECK (
    "cancellationStatus" IS NULL
    OR ("cancellationReason" IS NOT NULL AND "cancellationRequestedAt" IS NOT NULL)
  );
