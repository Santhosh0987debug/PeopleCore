import type { Prisma } from '../generated/prisma/client.js';
import type { RbacDatabase } from './authorization.js';

export const AUDIT_ACTIONS = {
  ORGANIZATION_UPDATED: 'ORGANIZATION_UPDATED',
  MEMBER_ROLE_CHANGED: 'MEMBER_ROLE_CHANGED',
  MEMBER_REMOVED: 'MEMBER_REMOVED',
  ROLE_CREATED: 'ROLE_CREATED',
  ROLE_UPDATED: 'ROLE_UPDATED',
  ROLE_DELETED: 'ROLE_DELETED',
  EMPLOYEE_CREATED: 'EMPLOYEE_CREATED',
  EMPLOYEE_UPDATED: 'EMPLOYEE_UPDATED',
  EMPLOYEE_TERMINATED: 'EMPLOYEE_TERMINATED',
  EMPLOYEE_RESTORED: 'EMPLOYEE_RESTORED',
  DEPARTMENT_CREATED: 'DEPARTMENT_CREATED',
  DEPARTMENT_UPDATED: 'DEPARTMENT_UPDATED',
  DEPARTMENT_STATUS_CHANGED: 'DEPARTMENT_STATUS_CHANGED',
  JOB_TITLE_CREATED: 'JOB_TITLE_CREATED',
  JOB_TITLE_UPDATED: 'JOB_TITLE_UPDATED',
  JOB_TITLE_STATUS_CHANGED: 'JOB_TITLE_STATUS_CHANGED',
  ATTENDANCE_RECORDED: 'ATTENDANCE_RECORDED',
  ATTENDANCE_CHECKED_IN: 'ATTENDANCE_CHECKED_IN',
  ATTENDANCE_CHECKED_OUT: 'ATTENDANCE_CHECKED_OUT',
  ATTENDANCE_CORRECTION_REQUESTED: 'ATTENDANCE_CORRECTION_REQUESTED',
  ATTENDANCE_CORRECTION_APPROVED: 'ATTENDANCE_CORRECTION_APPROVED',
  ATTENDANCE_CORRECTION_REJECTED: 'ATTENDANCE_CORRECTION_REJECTED',
  ATTENDANCE_POLICY_UPDATED: 'ATTENDANCE_POLICY_UPDATED',
  WORK_SCHEDULE_CREATED: 'WORK_SCHEDULE_CREATED',
  WORK_SCHEDULE_UPDATED: 'WORK_SCHEDULE_UPDATED',
  WORK_SCHEDULE_STATUS_CHANGED: 'WORK_SCHEDULE_STATUS_CHANGED',
  SCHEDULE_ASSIGNED: 'SCHEDULE_ASSIGNED',
  SCHEDULE_ASSIGNMENT_ENDED: 'SCHEDULE_ASSIGNMENT_ENDED',
  HOLIDAY_CREATED: 'HOLIDAY_CREATED',
  HOLIDAY_UPDATED: 'HOLIDAY_UPDATED',
} as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS];

export type AuditTargetType =
  | 'organization'
  | 'membership'
  | 'role'
  | 'employee'
  | 'department'
  | 'job_title'
  | 'attendance_record'
  | 'attendance_correction'
  | 'attendance_policy'
  | 'work_schedule'
  | 'schedule_assignment'
  | 'holiday';

export interface AuditEvent {
  organizationId: string;
  actorUserId: string;
  action: AuditAction;
  targetType: AuditTargetType;
  targetId?: string | null;
  metadata?: Prisma.InputJsonValue;
}

/**
 * Append an audit record inside the caller's transaction. The API never
 * exposes update or delete operations for audit entries.
 */
export async function recordAuditEvent(database: RbacDatabase, event: AuditEvent): Promise<void> {
  await database.auditLog.create({
    data: {
      organizationId: event.organizationId,
      actorUserId: event.actorUserId,
      action: event.action,
      targetType: event.targetType,
      targetId: event.targetId ?? null,
      ...(event.metadata === undefined ? {} : { metadata: event.metadata }),
    },
  });
}
