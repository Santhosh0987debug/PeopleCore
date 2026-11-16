import type { EmploymentStatus, EmploymentType } from '@peoplecore/shared';
import { Badge, type BadgeTone } from '../ui/badge';
import { employmentStatusLabel, employmentTypeLabel } from '../../lib/people';

const statusTones: Record<EmploymentStatus, BadgeTone> = {
  ACTIVE: 'sage',
  ON_LEAVE: 'brass',
  TERMINATED: 'danger',
};

const typeTones: Record<EmploymentType, BadgeTone> = {
  FULL_TIME: 'neutral',
  PART_TIME: 'neutral',
  CONTRACT: 'outline',
  INTERN: 'outline',
};

export function EmploymentStatusBadge({ status }: { status: EmploymentStatus }) {
  return <Badge tone={statusTones[status]}>{employmentStatusLabel(status)}</Badge>;
}

export function EmploymentTypeBadge({ type }: { type: EmploymentType }) {
  return <Badge tone={typeTones[type]}>{employmentTypeLabel(type)}</Badge>;
}
