import type { AttendanceCorrectionStatus, AttendanceStatus } from '@peoplecore/shared';
import { Badge, type BadgeTone } from '../ui/badge';
import { attendanceStatusLabel } from '../../lib/attendance';

const statusTones: Record<AttendanceStatus, BadgeTone> = {
  PRESENT: 'sage',
  LATE: 'brass',
  HALF_DAY: 'clay',
  ABSENT: 'danger',
  ON_LEAVE: 'brass',
  HOLIDAY: 'outline',
  WEEKLY_OFF: 'neutral',
};

const correctionTones: Record<AttendanceCorrectionStatus, BadgeTone> = {
  PENDING: 'brass',
  APPROVED: 'sage',
  REJECTED: 'danger',
};

export function AttendanceStatusBadge({ status }: { status: AttendanceStatus }) {
  return <Badge tone={statusTones[status]}>{attendanceStatusLabel(status)}</Badge>;
}

const correctionLabels: Record<AttendanceCorrectionStatus, string> = {
  PENDING: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
};

export function CorrectionStatusBadge({ status }: { status: AttendanceCorrectionStatus }) {
  return <Badge tone={correctionTones[status]}>{correctionLabels[status]}</Badge>;
}
