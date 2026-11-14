import { Link } from 'react-router-dom';
import { Icon } from '../components/icons';
import { buttonClassName } from '../components/ui/button';

export function NotFoundPage() {
  return (
    <div className="page-rise flex min-h-[62vh] flex-col justify-center py-10">
      <p className="font-mono text-[9px] uppercase tracking-[0.24em] text-clay-600">
        404 / Not found
      </p>
      <h1 className="mt-5 max-w-2xl font-display text-[clamp(3.5rem,9vw,6.5rem)] leading-[0.88] tracking-[-0.05em] text-ink-950">
        This record
        <br />
        <span className="italic text-clay-500">isn&apos;t here.</span>
      </h1>
      <p className="mt-6 max-w-md text-[12px] leading-7 text-ink-600">
        The page may have moved, or the route may not exist yet. The foundation currently includes
        overview, people, organization, and the design system.
      </p>
      <div className="mt-8">
        <Link to="/" className={buttonClassName({ variant: 'primary' })}>
          Back to overview
          <Icon name="arrow-right" className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}
