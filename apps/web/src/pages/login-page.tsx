import { loginInputSchema, toValidationIssues } from '@peoplecore/shared';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/auth-context';
import { AuthShell } from '../components/auth/auth-shell';
import { PasswordField, TextField } from '../components/auth/field';
import { FormAlert } from '../components/auth/form-alert';
import { Icon } from '../components/icons';
import { Button } from '../components/ui/button';
import { fieldErrorsFromIssues, mapLoginError } from '../lib/auth-form';
import { getInternalRedirect } from '../lib/redirect';

interface LoginValues {
  email: string;
  password: string;
}

const initialValues: LoginValues = {
  email: '',
  password: '',
};

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const destination = getInternalRedirect(location.state);
  const [values, setValues] = useState(initialValues);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof LoginValues, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleChange = (field: keyof LoginValues) => (event: ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value;
    setValues((current) => ({ ...current, [field]: value }));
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

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (isSubmitting) {
      return;
    }

    const result = loginInputSchema.safeParse(values);
    if (!result.success) {
      setFieldErrors(fieldErrorsFromIssues(toValidationIssues(result.error)));
      setFormError('Review the highlighted fields and try again.');
      return;
    }

    setIsSubmitting(true);
    setFormError(null);

    try {
      await login(result.data);
      void navigate(destination, { replace: true });
    } catch (error) {
      const mapped = mapLoginError(error);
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
          Secure access / 01
        </p>
        <h1 className="mt-4 font-display text-[clamp(2.6rem,4.4vw,3.5rem)] leading-[0.94] tracking-[-0.04em] text-ink-950">
          Return to your
          <br />
          <span className="italic text-clay-500">workspace.</span>
        </h1>
        <p className="mt-4 max-w-sm text-[12px] leading-6 text-ink-600">
          Sign in with the email address and password attached to your PeopleCore membership.
        </p>
      </header>

      <form
        className="mt-8 space-y-5"
        noValidate
        onSubmit={(event) => {
          void handleSubmit(event);
        }}
      >
        {formError ? <FormAlert message={formError} /> : null}

        <TextField
          id="login-email"
          label="Work email"
          type="email"
          name="email"
          autoComplete="email"
          autoFocus
          placeholder="you@organization.com"
          value={values.email}
          onChange={handleChange('email')}
          error={fieldErrors.email}
          disabled={isSubmitting}
          required
        />

        <PasswordField
          id="login-password"
          label="Password"
          name="password"
          autoComplete="current-password"
          placeholder="Enter your password"
          value={values.password}
          onChange={handleChange('password')}
          error={fieldErrors.password}
          disabled={isSubmitting}
          required
        />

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
          {isSubmitting ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>

      <div className="mt-8 flex flex-col gap-3 border-t border-ink-900/10 pt-5 text-[11px] leading-5 text-ink-600 sm:flex-row sm:items-center sm:justify-between">
        <span>New to PeopleCore?</span>
        <Link
          to="/register"
          className="group inline-flex items-center gap-1.5 font-semibold text-ink-900 transition-colors hover:text-clay-600"
        >
          Create a workspace
          <Icon
            name="arrow-up-right"
            className="h-3.5 w-3.5 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
          />
        </Link>
      </div>

      <p className="mt-6 flex items-start gap-2 font-mono text-[8px] uppercase leading-4 tracking-[0.1em] text-ink-500">
        <Icon name="lock" className="mt-0.5 h-3 w-3 shrink-0 text-sage-600" />
        Session cookies are HTTP-only and never stored in browser storage.
      </p>
    </AuthShell>
  );
}
