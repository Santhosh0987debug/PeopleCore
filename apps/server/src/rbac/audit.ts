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
} as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS];

export type AuditTargetType =
  'organization' | 'membership' | 'role' | 'employee' | 'department' | 'job_title';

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
