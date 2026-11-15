import { registerInputSchema, toValidationIssues } from '@peoplecore/shared';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/auth-context';
import { AuthShell } from '../components/auth/auth-shell';
import { PasswordField, TextField } from '../components/auth/field';
import { FormAlert } from '../components/auth/form-alert';
import { Icon } from '../components/icons';
import { Button } from '../components/ui/button';
import {
  fieldErrorsFromIssues,
  mapRegistrationError,
  slugifyOrganizationName,
} from '../lib/auth-form';

interface RegisterValues {
  firstName: string;
  lastName: string;
  email: string;
  organizationName: string;
  organizationSlug: string;
  password: string;
  confirmPassword: string;
}

const initialValues: RegisterValues = {
  firstName: '',
  lastName: '',
  email: '',
  organizationName: '',
  organizationSlug: '',
  password: '',
  confirmPassword: '',
};

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [values, setValues] = useState(initialValues);
  const [slugTouched, setSlugTouched] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof RegisterValues, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const clearFieldError = (field: keyof RegisterValues) => {
    setFieldErrors((current) => {
      if (!current[field]) {
        return current;
      }

      const next = { ...current };
      delete next[field];
      return next;
    });
    setFormError(null);
  };

  const handleChange = (field: keyof RegisterValues) => (event: ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value;

    setValues((current) => {
      const next = { ...current, [field]: value };

      if (field === 'organizationName' && !slugTouched) {
        next.organizationSlug = slugifyOrganizationName(value);
      }

      return next;
    });

    if (field === 'organizationSlug') {
      setSlugTouched(true);
    }

    clearFieldError(field);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (isSubmitting) {
      return;
    }

    const result = registerInputSchema.safeParse(values);
    if (!result.success) {
      setFieldErrors(fieldErrorsFromIssues(toValidationIssues(result.error)));
      setFormError('Review the highlighted fields and try again.');
      return;
    }

    setIsSubmitting(true);
    setFormError(null);

    try {
      await register(result.data);
      void navigate('/', { replace: true });
    } catch (error) {
      const mapped = mapRegistrationError(error);
      setFieldErrors(mapped.fieldErrors);
      setFormError(mapped.formError);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthShell>
      <header>
        <p className="font-mono text-[9px] uppercase tracking-[0.22em] text-clay-600">
          New workspace / 01
        </p>
        <h1 className="mt-4 font-display text-[clamp(2.5rem,4.2vw,3.35rem)] leading-[0.94] tracking-[-0.04em] text-ink-950">
          Establish your
          <br />
          <span className="italic text-clay-500">organization.</span>
        </h1>
        <p className="mt-4 max-w-sm text-[12px] leading-6 text-ink-600">
          One account, one workspace, and an owner membership from the first moment. You can add the
          rest of your team when invitations arrive in a later phase.
        </p>
      </header>

      <form
        className="mt-8 space-y-7"
        noValidate
        onSubmit={(event) => {
          void handleSubmit(event);
        }}
      >
        {formError ? <FormAlert message={formError} /> : null}

        <fieldset className="min-w-0 border-0 p-0">
          <legend className="mb-3.5 font-mono text-[8px] uppercase tracking-[0.18em] text-ink-500">
            Your identity
          </legend>
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                id="register-first-name"
                label="First name"
                name="firstName"
                autoComplete="given-name"
                autoFocus
                placeholder="Ada"
                value={values.firstName}
                onChange={handleChange('firstName')}
                error={fieldErrors.firstName}
                disabled={isSubmitting}
                required
              />
              <TextField
                id="register-last-name"
                label="Last name"
                name="lastName"
                autoComplete="family-name"
                placeholder="Lovelace"
                value={values.lastName}
                onChange={handleChange('lastName')}
                error={fieldErrors.lastName}
                disabled={isSubmitting}
                required
              />
            </div>
            <TextField
              id="register-email"
              label="Work email"
              type="email"
              name="email"
              autoComplete="email"
              placeholder="you@organization.com"
              value={values.email}
              onChange={handleChange('email')}
              error={fieldErrors.email}
              disabled={isSubmitting}
              required
            />
          </div>
        </fieldset>

        <fieldset className="min-w-0 border-0 p-0">
          <legend className="mb-3.5 font-mono text-[8px] uppercase tracking-[0.18em] text-ink-500">
            Your organization
          </legend>
          <div className="space-y-4">
            <TextField
              id="register-organization-name"
              label="Organization name"
              name="organizationName"
              autoComplete="organization"
              placeholder="Northwind People"
              value={values.organizationName}
              onChange={handleChange('organizationName')}
              error={fieldErrors.organizationName}
              disabled={isSubmitting}
              required
            />
            <TextField
              id="register-organization-slug"
              label="Workspace slug"
              name="organizationSlug"
              placeholder="northwind-people"
              value={values.organizationSlug}
              onChange={handleChange('organizationSlug')}
              hint="Lowercase letters, numbers, and single hyphens. Generated from the name."
              error={fieldErrors.organizationSlug}
              disabled={isSubmitting}
              spellCheck={false}
              required
            />
          </div>
        </fieldset>

        <fieldset className="min-w-0 border-0 p-0">
          <legend className="mb-3.5 font-mono text-[8px] uppercase tracking-[0.18em] text-ink-500">
            Secure credentials
          </legend>
          <div className="space-y-4">
            <PasswordField
              id="register-password"
              label="Password"
              name="password"
              autoComplete="new-password"
              placeholder="At least 12 characters"
              value={values.password}
              onChange={handleChange('password')}
              hint="Use a passphrase you do not reuse elsewhere."
              error={fieldErrors.password}
              disabled={isSubmitting}
              required
            />
            <PasswordField
              id="register-confirm-password"
              label="Confirm password"
              name="confirmPassword"
              autoComplete="new-password"
              placeholder="Repeat your password"
              value={values.confirmPassword}
              onChange={handleChange('confirmPassword')}
              error={fieldErrors.confirmPassword}
              disabled={isSubmitting}
              required
            />
          </div>
        </fieldset>

        <Button
          type="submit"
          className="w-full"
          disabled={isSubmitting}
          trailingIcon={
            isSubmitting ? (
              <Icon name="refresh" className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Icon name="arrow-right" className="h-3.5 w-3.5" />
            )
          }
        >
          {isSubmitting ? 'Creating workspace…' : 'Create workspace'}
        </Button>
      </form>

      <div className="mt-7 flex flex-col gap-3 border-t border-ink-900/10 pt-5 text-[11px] leading-5 text-ink-600 sm:flex-row sm:items-center sm:justify-between">
        <span>Already have a workspace?</span>
        <Link
          to="/login"
          className="group inline-flex items-center gap-1.5 font-semibold text-ink-900 transition-colors hover:text-clay-600"
        >
          Sign in
          <Icon
            name="arrow-up-right"
            className="h-3.5 w-3.5 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
          />
        </Link>
      </div>

      <p className="mt-6 flex items-start gap-2 font-mono text-[8px] uppercase leading-4 tracking-[0.1em] text-ink-500">
        <Icon name="shield" className="mt-0.5 h-3 w-3 shrink-0 text-sage-600" />
        Passwords are hashed with Argon2id before they reach the database.
      </p>
    </AuthShell>
  );
}
