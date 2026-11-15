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
    'Organization members and their roles are managed today under Organization. Employee profiles, invitations, and employment workflows remain deliberately deferred.',
  schemaNote:
    'Built on User and Membership, with organization-scoped status and role assignment already enforced.',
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
      detail: 'Employee views that always respect the active organization boundary.',
    },
  ],
};
