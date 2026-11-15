import {
  membershipRemovalDataSchema,
  organizationContextDataSchema,
  organizationDetailDataSchema,
  organizationMemberDetailDataSchema,
  organizationMemberListDataSchema,
  organizationRoleDetailDataSchema,
  organizationRoleListDataSchema,
  roleRemovalDataSchema,
  type MembershipRemovalData,
  type OrganizationContextData,
  type OrganizationDetailData,
  type OrganizationMemberDetailData,
  type OrganizationMemberListData,
  type OrganizationRoleDetailData,
  type OrganizationRoleListData,
  type OrganizationUpdateInput,
  type RoleCreateInput,
  type RoleRemovalData,
  type RoleUpdateInput,
} from '@peoplecore/shared';
import { apiRequest } from './api';

export function fetchOrganizationContext(signal?: AbortSignal): Promise<OrganizationContextData> {
  return apiRequest('/api/organizations/current', organizationContextDataSchema, {
    ...(signal ? { signal } : {}),
  });
}

export function updateOrganization(
  input: OrganizationUpdateInput,
): Promise<OrganizationDetailData> {
  return apiRequest('/api/organizations/current', organizationDetailDataSchema, {
    method: 'PATCH',
    body: input,
  });
}

export function fetchOrganizationMembers(
  signal?: AbortSignal,
): Promise<OrganizationMemberListData> {
  return apiRequest('/api/organizations/current/members', organizationMemberListDataSchema, {
    ...(signal ? { signal } : {}),
  });
}

export function fetchOrganizationMember(
  membershipId: string,
  signal?: AbortSignal,
): Promise<OrganizationMemberDetailData> {
  return apiRequest(
    `/api/organizations/current/members/${encodeURIComponent(membershipId)}`,
    organizationMemberDetailDataSchema,
    { ...(signal ? { signal } : {}) },
  );
}

export function assignMemberRole(
  membershipId: string,
  roleId: string,
): Promise<OrganizationMemberDetailData> {
  return apiRequest(
    `/api/organizations/current/members/${encodeURIComponent(membershipId)}`,
    organizationMemberDetailDataSchema,
    { method: 'PATCH', body: { roleId } },
  );
}

export function removeMember(membershipId: string): Promise<MembershipRemovalData> {
  return apiRequest(
    `/api/organizations/current/members/${encodeURIComponent(membershipId)}`,
    membershipRemovalDataSchema,
    { method: 'DELETE' },
  );
}

export function fetchOrganizationRoles(signal?: AbortSignal): Promise<OrganizationRoleListData> {
  return apiRequest('/api/organizations/current/roles', organizationRoleListDataSchema, {
    ...(signal ? { signal } : {}),
  });
}

export function fetchOrganizationRole(
  roleId: string,
  signal?: AbortSignal,
): Promise<OrganizationRoleDetailData> {
  return apiRequest(
    `/api/organizations/current/roles/${encodeURIComponent(roleId)}`,
    organizationRoleDetailDataSchema,
    { ...(signal ? { signal } : {}) },
  );
}

export function createOrganizationRole(
  input: RoleCreateInput,
): Promise<OrganizationRoleDetailData> {
  return apiRequest('/api/organizations/current/roles', organizationRoleDetailDataSchema, {
    method: 'POST',
    body: input,
  });
}

export function updateOrganizationRole(
  roleId: string,
  input: RoleUpdateInput,
): Promise<OrganizationRoleDetailData> {
  return apiRequest(
    `/api/organizations/current/roles/${encodeURIComponent(roleId)}`,
    organizationRoleDetailDataSchema,
    { method: 'PATCH', body: input },
  );
}

export function deleteOrganizationRole(roleId: string): Promise<RoleRemovalData> {
  return apiRequest(
    `/api/organizations/current/roles/${encodeURIComponent(roleId)}`,
    roleRemovalDataSchema,
    { method: 'DELETE' },
  );
}
