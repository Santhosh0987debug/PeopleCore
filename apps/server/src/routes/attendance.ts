import {
  attendanceCorrectionCreateInputSchema,
  attendanceCorrectionDecisionInputSchema,
  attendanceCorrectionListQuerySchema,
  attendanceDailyQuerySchema,
  attendanceEmployeeListQuerySchema,
  attendanceListQuerySchema,
  attendanceMissingCheckoutsQuerySchema,
  attendancePolicyUpdateInputSchema,
  attendanceRecordCreateInputSchema,
  attendanceSelfListQuerySchema,
  attendanceSummaryQuerySchema,
  holidayCreateInputSchema,
  holidayListQuerySchema,
  holidayUpdateInputSchema,
  scheduleAssignmentCreateInputSchema,
  scheduleAssignmentEndInputSchema,
  uuidSchema,
  workScheduleCreateInputSchema,
  workScheduleStatusInputSchema,
  workScheduleUpdateInputSchema,
} from '@peoplecore/shared';
import { Router, type Request } from 'express';
import type { PrismaClient } from '../generated/prisma/client.js';
import { sendSuccess } from '../http/respond.js';
import { requireAnyPermission, requirePermission } from '../middleware/require-organization.js';
import { createAttendanceCorrectionService } from '../attendance/correction-service.js';
import { createAttendancePolicyService } from '../attendance/policy-service.js';
import { createAttendanceRecordService } from '../attendance/record-service.js';
import { createScheduleService } from '../attendance/schedule-service.js';
import { createHolidayService } from '../attendance/holiday-service.js';

export interface AttendanceRouterOptions {
  client: PrismaClient;
  now?: (() => Date) | undefined;
}

function requireOrganizationContext(request: Request) {
  if (!request.organization) {
    throw new Error('Organization context was not resolved before the route handler.');
  }

  return request.organization;
}

function readRouteParam(request: Request, name: string): string {
  const value = request.params[name];

  if (typeof value === 'string') {
    return value;
  }

  return value?.[0] ?? '';
}

function readUuidParam(request: Request, name: string): string {
  return uuidSchema.parse(readRouteParam(request, name));
}

/**
 * Attendance routes, mounted at `/api/organizations/current/attendance`.
 * Authentication and active-membership resolution already happened in the
 * parent organization router; each route applies its own permission check.
 */
export function createAttendanceRouter({ client, now }: AttendanceRouterOptions): Router {
  const router = Router();
  const records = createAttendanceRecordService({ client, now });
  const schedules = createScheduleService({ client, now });
  const holidays = createHolidayService({ client });
  const policy = createAttendancePolicyService({ client });
  const corrections = createAttendanceCorrectionService({ client, now });

  const viewAny = requireAnyPermission('attendance.view', 'attendance.manage');
  const selfAny = requireAnyPermission('attendance.self_view', 'attendance.self_check_in');

  // Self-service endpoints -------------------------------------------------
  router.get('/me/today', selfAny, async (request, response) => {
    sendSuccess(request, response, await records.selfToday(requireOrganizationContext(request)));
  });

  router.post(
    '/me/check-in',
    requirePermission('attendance.self_check_in'),
    async (request, response) => {
      sendSuccess(
        request,
        response,
        await records.checkIn(requireOrganizationContext(request)),
        201,
      );
    },
  );

  router.post(
    '/me/check-out',
    requirePermission('attendance.self_check_in'),
    async (request, response) => {
      sendSuccess(request, response, await records.checkOut(requireOrganizationContext(request)));
    },
  );

  router.get('/me/records', selfAny, async (request, response) => {
    const query = attendanceSelfListQuerySchema.parse(request.query);
    sendSuccess(
      request,
      response,
      await records.selfHistory(requireOrganizationContext(request), query),
    );
  });

  router.get('/me/corrections', selfAny, async (request, response) => {
    const query = attendanceCorrectionListQuerySchema.parse(request.query);
    sendSuccess(
      request,
      response,
      await corrections.selfList(requireOrganizationContext(request), query),
    );
  });

  // Attendance records -----------------------------------------------------
  router.get('/records', requirePermission('attendance.view'), async (request, response) => {
    const query = attendanceListQuerySchema.parse(request.query);
    sendSuccess(request, response, await records.list(requireOrganizationContext(request), query));
  });

  router.post('/records', requirePermission('attendance.manage'), async (request, response) => {
    const input = attendanceRecordCreateInputSchema.parse(request.body);
    sendSuccess(
      request,
      response,
      await records.create(requireOrganizationContext(request), input),
      201,
    );
  });

  router.get('/records/:recordId', viewAny, async (request, response) => {
    sendSuccess(
      request,
      response,
      await records.get(requireOrganizationContext(request), readUuidParam(request, 'recordId')),
    );
  });

  router.post(
    '/records/:recordId/corrections',
    requireAnyPermission('attendance.self_view', 'attendance.manage'),
    async (request, response) => {
      const input = attendanceCorrectionCreateInputSchema.parse(request.body);
      sendSuccess(
        request,
        response,
        await corrections.create(
          requireOrganizationContext(request),
          readUuidParam(request, 'recordId'),
          input,
        ),
        201,
      );
    },
  );

  router.get('/summary', requirePermission('attendance.view'), async (request, response) => {
    const query = attendanceSummaryQuerySchema.parse(request.query);
    sendSuccess(
      request,
      response,
      await records.summary(requireOrganizationContext(request), query),
    );
  });

  router.get('/daily', requirePermission('attendance.view'), async (request, response) => {
    const query = attendanceDailyQuerySchema.parse(request.query);
    sendSuccess(request, response, await records.daily(requireOrganizationContext(request), query));
  });

  router.get(
    '/missing-checkouts',
    requirePermission('attendance.view'),
    async (request, response) => {
      const query = attendanceMissingCheckoutsQuerySchema.parse(request.query);
      sendSuccess(
        request,
        response,
        await records.missingCheckouts(requireOrganizationContext(request), query),
      );
    },
  );

  // Employee directory for schedule assignment ----------------------------
  router.get('/employees', viewAny, async (request, response) => {
    const query = attendanceEmployeeListQuerySchema.parse(request.query);
    sendSuccess(
      request,
      response,
      await schedules.listEmployees(requireOrganizationContext(request), query),
    );
  });

  router.get('/employees/:employeeId', viewAny, async (request, response) => {
    sendSuccess(
      request,
      response,
      await schedules.getEmployee(
        requireOrganizationContext(request),
        readUuidParam(request, 'employeeId'),
      ),
    );
  });

  // Work schedules ---------------------------------------------------------
  router.get('/schedules', viewAny, async (request, response) => {
    sendSuccess(request, response, await schedules.list(requireOrganizationContext(request)));
  });

  router.post('/schedules', requirePermission('attendance.manage'), async (request, response) => {
    const input = workScheduleCreateInputSchema.parse(request.body);
    sendSuccess(
      request,
      response,
      await schedules.create(requireOrganizationContext(request), input),
      201,
    );
  });

  router.get('/schedules/:scheduleId', viewAny, async (request, response) => {
    sendSuccess(
      request,
      response,
      await schedules.get(
        requireOrganizationContext(request),
        readUuidParam(request, 'scheduleId'),
      ),
    );
  });

  router.patch(
    '/schedules/:scheduleId',
    requirePermission('attendance.manage'),
    async (request, response) => {
      const input = workScheduleUpdateInputSchema.parse(request.body);
      sendSuccess(
        request,
        response,
        await schedules.update(
          requireOrganizationContext(request),
          readUuidParam(request, 'scheduleId'),
          input,
        ),
      );
    },
  );

  router.post(
    '/schedules/:scheduleId/status',
    requirePermission('attendance.manage'),
    async (request, response) => {
      const input = workScheduleStatusInputSchema.parse(request.body);
      sendSuccess(
        request,
        response,
        await schedules.setStatus(
          requireOrganizationContext(request),
          readUuidParam(request, 'scheduleId'),
          input,
        ),
      );
    },
  );

  router.get('/schedules/:scheduleId/assignments', viewAny, async (request, response) => {
    sendSuccess(
      request,
      response,
      await schedules.listAssignments(
        requireOrganizationContext(request),
        readUuidParam(request, 'scheduleId'),
      ),
    );
  });

  router.post(
    '/schedules/:scheduleId/assignments',
    requirePermission('attendance.manage'),
    async (request, response) => {
      const input = scheduleAssignmentCreateInputSchema.parse(request.body);
      sendSuccess(
        request,
        response,
        await schedules.assign(
          requireOrganizationContext(request),
          readUuidParam(request, 'scheduleId'),
          input,
        ),
        201,
      );
    },
  );

  router.post(
    '/schedules/:scheduleId/assignments/:assignmentId/end',
    requirePermission('attendance.manage'),
    async (request, response) => {
      const input = scheduleAssignmentEndInputSchema.parse(request.body);
      sendSuccess(
        request,
        response,
        await schedules.endAssignment(
          requireOrganizationContext(request),
          readUuidParam(request, 'scheduleId'),
          readUuidParam(request, 'assignmentId'),
          input,
        ),
      );
    },
  );

  // Holidays ---------------------------------------------------------------
  router.get('/holidays', viewAny, async (request, response) => {
    const query = holidayListQuerySchema.parse(request.query);
    sendSuccess(request, response, await holidays.list(requireOrganizationContext(request), query));
  });

  router.post('/holidays', requirePermission('attendance.manage'), async (request, response) => {
    const input = holidayCreateInputSchema.parse(request.body);
    sendSuccess(
      request,
      response,
      await holidays.create(requireOrganizationContext(request), input),
      201,
    );
  });

  router.get('/holidays/:holidayId', viewAny, async (request, response) => {
    sendSuccess(
      request,
      response,
      await holidays.get(requireOrganizationContext(request), readUuidParam(request, 'holidayId')),
    );
  });

  router.patch(
    '/holidays/:holidayId',
    requirePermission('attendance.manage'),
    async (request, response) => {
      const input = holidayUpdateInputSchema.parse(request.body);
      sendSuccess(
        request,
        response,
        await holidays.update(
          requireOrganizationContext(request),
          readUuidParam(request, 'holidayId'),
          input,
        ),
      );
    },
  );

  // Attendance policy ------------------------------------------------------
  router.get('/policy', viewAny, async (request, response) => {
    sendSuccess(request, response, await policy.get(requireOrganizationContext(request)));
  });

  router.patch('/policy', requirePermission('attendance.manage'), async (request, response) => {
    const input = attendancePolicyUpdateInputSchema.parse(request.body);
    sendSuccess(request, response, await policy.update(requireOrganizationContext(request), input));
  });

  // Correction review inbox ------------------------------------------------
  router.get('/corrections', requirePermission('attendance.manage'), async (request, response) => {
    const query = attendanceCorrectionListQuerySchema.parse(request.query);
    sendSuccess(
      request,
      response,
      await corrections.list(requireOrganizationContext(request), query),
    );
  });

  router.get('/corrections/:correctionId', viewAny, async (request, response) => {
    sendSuccess(
      request,
      response,
      await corrections.get(
        requireOrganizationContext(request),
        readUuidParam(request, 'correctionId'),
      ),
    );
  });

  router.post(
    '/corrections/:correctionId/approve',
    requirePermission('attendance.manage'),
    async (request, response) => {
      const input = attendanceCorrectionDecisionInputSchema.parse(request.body ?? {});
      sendSuccess(
        request,
        response,
        await corrections.approve(
          requireOrganizationContext(request),
          readUuidParam(request, 'correctionId'),
          input,
        ),
      );
    },
  );

  router.post(
    '/corrections/:correctionId/reject',
    requirePermission('attendance.manage'),
    async (request, response) => {
      const input = attendanceCorrectionDecisionInputSchema.parse(request.body ?? {});
      sendSuccess(
        request,
        response,
        await corrections.reject(
          requireOrganizationContext(request),
          readUuidParam(request, 'correctionId'),
          input,
        ),
      );
    },
  );

  return router;
}
