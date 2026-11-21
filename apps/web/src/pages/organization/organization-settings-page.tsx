import {
  organizationUpdateInputSchema,
  toValidationIssues,
  type OrganizationContextData,
} from '@peoplecore/shared';
import { useState, type FormEvent } from 'react';
import { useAuth } from '../../auth/auth-context';
import { TextField } from '../../components/auth/field';
import { FormAlert } from '../../components/auth/form-alert';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { SelectField } from '../../components/ui/select-field';
import { useToast } from '../../components/ui/toast';
import { ApiRequestError } from '../../lib/api';
import { describeApiError } from '../../lib/api-errors';
import { supportedTimeZones } from '../../lib/attendance';
import { fieldErrorsFromIssues } from '../../lib/auth-form';
import { updateOrganization } from '../../lib/organization-api';
import { useOrganizationOutlet } from './organization-layout';

const timeZoneOptions = supportedTimeZones();

export function OrganizationSettingsPage() {
  const { context } = useOrganizationOutlet();

  return (
    <SettingsForm
      key={`${context.organization.id}:${context.organization.updatedAt}`}
      context={context}
    />
  );
}

function SettingsForm({ context }: { context: OrganizationContextData }) {
  const { hasPermission, refreshSession } = useAuth();
  const { refresh } = useOrganizationOutlet();
  const { notify } = useToast();
  const canUpdate = hasPermission('organization.update');
  const [name, setName] = useState(context.organization.name);
  const [slug, setSlug] = useState(context.organization.slug);
  const [timezone, setTimezone] = useState(context.organization.timezone);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!canUpdate || saving) {
      return;
    }

    setError(null);
    setFieldErrors({});

    const parsed = organizationUpdateInputSchema.safeParse({ name, slug, timezone });
    if (!parsed.success) {
      setFieldErrors(fieldErrorsFromIssues(toValidationIssues(parsed.error)));
      return;
    }

    setSaving(true);
    try {
      const result = await updateOrganization(parsed.data);
      setName(result.organization.name);
      setSlug(result.organization.slug);
      setTimezone(result.organization.timezone);
      refresh();
      await refreshSession().catch(() => {});
      notify({
        tone: 'success',
        title: 'Organization settings saved',
        description: 'The workspace identity was updated for every member.',
      });
    } catch (cause) {
      setFieldErrors(cause instanceof ApiRequestError ? fieldErrorsFromIssues(cause.issues) : {});
      setError(describeApiError(cause, 'The organization could not be updated.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(280px,0.75fr)]">
      <section className="border border-ink-900/15 bg-bone-50/70 p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
            Workspace identity
          </p>
          <Badge tone={canUpdate ? 'sage' : 'neutral'}>
            {canUpdate ? 'Editable' : 'Read only'}
          </Badge>
        </div>
        <h2 className="mt-4 font-display text-[34px] leading-[1] tracking-[-0.03em] text-ink-950">
          Organization settings.
        </h2>
        <p className="mt-3 max-w-xl text-[11px] leading-6 text-ink-600">
          The display name appears across the workspace. The slug is the stable identifier used in
          links and should remain recognizable.
        </p>

        {!canUpdate ? (
          <p className="mt-5 border-l-2 border-brass-500 bg-brass-400/10 px-3.5 py-3 text-[10px] leading-5 text-ink-700">
            Your role can view these settings but cannot change them. Ask an owner or administrator
            for the organization.update permission.
          </p>
        ) : null}

        <form className="mt-7 space-y-5" onSubmit={(event) => void handleSubmit(event)}>
          {error ? <FormAlert message={error} /> : null}

          <TextField
            id="organization-name"
            label="Organization name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            disabled={!canUpdate || saving}
            autoComplete="organization"
            error={fieldErrors.name}
            hint="2–160 characters"
            required
          />

          <TextField
            id="organization-slug"
            label="Slug"
            value={slug}
            onChange={(event) => setSlug(event.target.value)}
            disabled={!canUpdate || saving}
            error={fieldErrors.slug}
            hint="Lowercase letters, numbers, and single hyphens"
            required
          />

          <SelectField
            id="organization-timezone"
            label="Organization time zone"
            value={timezone}
            disabled={!canUpdate || saving}
            error={fieldErrors.timezone}
            hint="Attendance dates and daily boundaries use this IANA time zone"
            onChange={(event) => setTimezone(event.target.value)}
          >
            {timeZoneOptions.map((zone) => (
              <option key={zone} value={zone}>
                {zone}
              </option>
            ))}
          </SelectField>

          <div className="flex flex-wrap items-center gap-3 border-t border-ink-900/10 pt-5">
            <Button type="submit" disabled={!canUpdate || saving}>
              {saving ? 'Saving…' : 'Save settings'}
            </Button>
            <Button
              variant="ghost"
              disabled={!canUpdate || saving}
              onClick={() => {
                setName(context.organization.name);
                setSlug(context.organization.slug);
                setTimezone(context.organization.timezone);
                setFieldErrors({});
                setError(null);
              }}
            >
              Reset
            </Button>
          </div>
        </form>
      </section>

      <aside className="space-y-5">
        <section className="border border-ink-900/15 bg-bone-200/45 p-6">
          <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
            Change policy
          </p>
          <ul className="mt-4 space-y-3 text-[10px] leading-5 text-ink-700">
            <li className="flex gap-2.5">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-clay-500" />
              Settings changes are recorded in the organization audit log.
            </li>
            <li className="flex gap-2.5">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-clay-500" />
              Slugs must be unique across PeopleCore; a conflict is rejected.
            </li>
            <li className="flex gap-2.5">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-clay-500" />
              Only members with organization.update can submit changes.
            </li>
          </ul>
        </section>

        <section className="border border-ink-900/15 bg-bone-50/60 p-6">
          <p className="font-mono text-[8px] uppercase tracking-[0.22em] text-clay-600">
            Tenant boundary
          </p>
          <p className="mt-2 break-all font-mono text-[9px] leading-4 text-ink-600">
            {context.organization.id}
          </p>
          <p className="mt-3 text-[10px] leading-5 text-ink-500">
            This identifier is resolved from your authenticated session and verified membership,
            never from a browser-supplied organization value.
          </p>
        </section>
      </aside>
    </div>
  );
}
