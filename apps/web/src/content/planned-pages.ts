export interface PlannedItem {
  title: string;
  detail: string;
}

export interface PlannedPageContent {
  eyebrow: string;
  title: string;
  description: string;
  schemaNote: string;
  planned: PlannedItem[];
}

export const peoplePageContent: PlannedPageContent = {
  eyebrow: 'People directory',
  title: 'People, in full context.',
  description:
    'The shell for your people directory is ready. Profiles, invitations, and employment workflows are intentionally deferred until the next implementation phase.',
  schemaNote:
    'Built on User and Membership, with organization-scoped status and optional role assignment.',
  planned: [
    {
      title: 'Employee profiles',
      detail: 'A durable record built on the global User and tenant-local Membership models.',
    },
    {
      title: 'Invitation lifecycle',
      detail: 'Status transitions for invited, active, and suspended memberships.',
    },
    {
      title: 'Tenant-scoped directory',
      detail: 'Views that always respect the active organization boundary.',
    },
  ],
};

export const organizationPageContent: PlannedPageContent = {
  eyebrow: 'Organization',
  title: 'The shape of your organization.',
  description:
    'Organization settings, membership administration, and role definitions will live here once the foundation is extended into working tenant management.',
  schemaNote:
    'Organization, Membership, and Role establish the tenant boundary without enforcing permissions yet.',
  planned: [
    {
      title: 'Workspace identity',
      detail: 'Organization profile, slug, and local workspace settings.',
    },
    {
      title: 'Membership administration',
      detail: 'Assign people and roles inside a single organization.',
    },
    {
      title: 'Role definitions',
      detail: 'Organization-scoped roles; permission checks remain future work.',
    },
  ],
};
