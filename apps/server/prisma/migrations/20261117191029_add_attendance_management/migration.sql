-- CreateEnum
CREATE TYPE "attendance_source" AS ENUM ('WEB', 'ADMIN', 'IMPORT');

-- CreateEnum
CREATE TYPE "attendance_status" AS ENUM ('PRESENT', 'LATE', 'HALF_DAY', 'ABSENT', 'ON_LEAVE', 'HOLIDAY', 'WEEKLY_OFF');

-- CreateEnum
CREATE TYPE "attendance_correction_status" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "timezone" VARCHAR(64) NOT NULL DEFAULT 'UTC';

-- CreateTable
CREATE TABLE "work_schedules" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organizationId" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" VARCHAR(500),
    "timezone" VARCHAR(64) NOT NULL,
    "workingDays" INTEGER[],
    "startTime" VARCHAR(5) NOT NULL,
    "endTime" VARCHAR(5) NOT NULL,
    "breakMinutes" INTEGER NOT NULL DEFAULT 60,
    "graceMinutes" INTEGER NOT NULL DEFAULT 10,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "work_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employee_schedule_assignments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organizationId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "scheduleId" UUID NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "effectiveTo" DATE,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "employee_schedule_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "holidays" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organizationId" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "date" DATE NOT NULL,
    "description" VARCHAR(500),
    "departmentId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "holidays_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance_policies" (
    "organizationId" UUID NOT NULL,
    "fullDayMinutes" INTEGER NOT NULL DEFAULT 480,
    "halfDayMinutes" INTEGER NOT NULL DEFAULT 240,
    "allowSelfCheckInOnNonWorkingDays" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "attendance_policies_pkey" PRIMARY KEY ("organizationId")
);

-- CreateTable
CREATE TABLE "attendance_records" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organizationId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "scheduleId" UUID,
    "attendanceDate" DATE NOT NULL,
    "checkInAt" TIMESTAMPTZ(3),
    "checkOutAt" TIMESTAMPTZ(3),
    "source" "attendance_source" NOT NULL,
    "status" "attendance_status" NOT NULL,
    "workedMinutes" INTEGER NOT NULL DEFAULT 0,
    "breakMinutes" INTEGER NOT NULL DEFAULT 0,
    "lateMinutes" INTEGER NOT NULL DEFAULT 0,
    "notes" VARCHAR(1000),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "attendance_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance_corrections" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organizationId" UUID NOT NULL,
    "attendanceRecordId" UUID NOT NULL,
    "requestedById" UUID NOT NULL,
    "reviewedById" UUID,
    "status" "attendance_correction_status" NOT NULL DEFAULT 'PENDING',
    "reason" VARCHAR(1000) NOT NULL,
    "reviewNote" VARCHAR(1000),
    "originalValues" JSONB NOT NULL,
    "proposedValues" JSONB NOT NULL,
    "reviewedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "attendance_corrections_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "work_schedules_organizationId_isActive_idx" ON "work_schedules"("organizationId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "work_schedules_organizationId_name_key" ON "work_schedules"("organizationId", "name");

-- CreateIndex
CREATE INDEX "employee_schedule_assignments_organizationId_employeeId_eff_idx" ON "employee_schedule_assignments"("organizationId", "employeeId", "effectiveFrom");

-- CreateIndex
CREATE INDEX "employee_schedule_assignments_scheduleId_effectiveFrom_idx" ON "employee_schedule_assignments"("scheduleId", "effectiveFrom");

-- CreateIndex
CREATE INDEX "holidays_organizationId_date_idx" ON "holidays"("organizationId", "date");

-- CreateIndex
CREATE INDEX "holidays_departmentId_idx" ON "holidays"("departmentId");

-- CreateIndex
CREATE INDEX "attendance_records_organizationId_attendanceDate_status_idx" ON "attendance_records"("organizationId", "attendanceDate", "status");

-- CreateIndex
CREATE INDEX "attendance_records_organizationId_checkOutAt_idx" ON "attendance_records"("organizationId", "checkOutAt");

-- CreateIndex
CREATE INDEX "attendance_records_scheduleId_idx" ON "attendance_records"("scheduleId");

-- CreateIndex
CREATE UNIQUE INDEX "attendance_records_organizationId_employeeId_attendanceDate_key" ON "attendance_records"("organizationId", "employeeId", "attendanceDate");

-- CreateIndex
CREATE INDEX "attendance_corrections_organizationId_status_createdAt_idx" ON "attendance_corrections"("organizationId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "attendance_corrections_attendanceRecordId_createdAt_idx" ON "attendance_corrections"("attendanceRecordId", "createdAt");

-- CreateIndex
CREATE INDEX "attendance_corrections_requestedById_idx" ON "attendance_corrections"("requestedById");

-- CreateIndex
CREATE INDEX "attendance_corrections_reviewedById_idx" ON "attendance_corrections"("reviewedById");

-- AddForeignKey
ALTER TABLE "work_schedules" ADD CONSTRAINT "work_schedules_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_schedule_assignments" ADD CONSTRAINT "employee_schedule_assignments_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_schedule_assignments" ADD CONSTRAINT "employee_schedule_assignments_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_schedule_assignments" ADD CONSTRAINT "employee_schedule_assignments_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "work_schedules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "holidays" ADD CONSTRAINT "holidays_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "holidays" ADD CONSTRAINT "holidays_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_policies" ADD CONSTRAINT "attendance_policies_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "work_schedules"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_corrections" ADD CONSTRAINT "attendance_corrections_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_corrections" ADD CONSTRAINT "attendance_corrections_attendanceRecordId_fkey" FOREIGN KEY ("attendanceRecordId") REFERENCES "attendance_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_corrections" ADD CONSTRAINT "attendance_corrections_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_corrections" ADD CONSTRAINT "attendance_corrections_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Working-day arrays are required and limited to ISO weekday numbers.
ALTER TABLE "work_schedules" ALTER COLUMN "workingDays" SET NOT NULL;

-- Database-level guards for the attendance invariants that the services also
-- validate. These stop abnormal writes from bypassing the API.
ALTER TABLE "work_schedules"
  ADD CONSTRAINT "work_schedules_time_order_check" CHECK ("endTime" > "startTime"),
  ADD CONSTRAINT "work_schedules_minutes_check" CHECK (
    "breakMinutes" >= 0 AND "breakMinutes" <= 480 AND
    "graceMinutes" >= 0 AND "graceMinutes" <= 240
  ),
  ADD CONSTRAINT "work_schedules_working_days_check" CHECK (
    array_length("workingDays", 1) >= 1 AND
    "workingDays" <@ ARRAY[0, 1, 2, 3, 4, 5, 6]
  );

ALTER TABLE "employee_schedule_assignments"
  ADD CONSTRAINT "employee_schedule_assignments_date_order_check"
  CHECK ("effectiveTo" IS NULL OR "effectiveTo" >= "effectiveFrom");

ALTER TABLE "attendance_policies"
  ADD CONSTRAINT "attendance_policies_thresholds_check"
  CHECK ("halfDayMinutes" <= "fullDayMinutes");

ALTER TABLE "attendance_records"
  ADD CONSTRAINT "attendance_records_time_order_check"
  CHECK ("checkOutAt" IS NULL OR ("checkInAt" IS NOT NULL AND "checkOutAt" > "checkInAt"));

-- One open-ended assignment per employee inside a tenant. This complements the
-- transaction-level overlap check for ranges that are explicitly ended.
CREATE UNIQUE INDEX "employee_schedule_assignments_open_employee_key"
  ON "employee_schedule_assignments" ("organizationId", "employeeId")
  WHERE "effectiveTo" IS NULL;

-- Duplicate-date protection for organization-wide and department-scoped
-- holidays. PostgreSQL unique constraints treat NULLs as distinct, so partial
-- indexes are required for the organization-wide case.
CREATE UNIQUE INDEX "holidays_organization_date_orgwide_key"
  ON "holidays" ("organizationId", "date")
  WHERE "departmentId" IS NULL;

CREATE UNIQUE INDEX "holidays_organization_date_department_key"
  ON "holidays" ("organizationId", "date", "departmentId")
  WHERE "departmentId" IS NOT NULL;

-- Only one correction may be pending for a record at a time.
CREATE UNIQUE INDEX "attendance_corrections_one_pending_record_key"
  ON "attendance_corrections" ("attendanceRecordId")
  WHERE "status" = 'PENDING';

-- Supports the missing-check-out operational view without scanning history.
CREATE INDEX "attendance_records_open_checkout_idx"
  ON "attendance_records" ("organizationId", "attendanceDate")
  WHERE "checkInAt" IS NOT NULL AND "checkOutAt" IS NULL;

-- Seed the documented policy defaults for organizations that predate Phase 5.
-- New organizations are initialized lazily by the attendance policy service.
INSERT INTO "attendance_policies" ("organizationId", "updatedAt")
SELECT "id", CURRENT_TIMESTAMP
FROM "organizations"
ON CONFLICT ("organizationId") DO NOTHING;

-- Extend the global permission catalog for self-service attendance. The API
-- re-seeds this catalog idempotently at startup as well.
INSERT INTO "permissions" ("key", "module", "description", "updatedAt")
VALUES
  ('attendance.self_check_in', 'attendance', 'Check in and out for your own linked employee record.', CURRENT_TIMESTAMP),
  ('attendance.self_view', 'attendance', 'View your own attendance history and request corrections.', CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO UPDATE SET
  "module" = EXCLUDED."module",
  "description" = EXCLUDED."description",
  "updatedAt" = CURRENT_TIMESTAMP;
