import { Button } from '../ui/button';

interface LeavePaginationProps {
  page: number;
  totalPages: number;
  total: number;
  itemLabel: string;
  onPageChange: (page: number) => void;
}

export function LeavePagination({
  page,
  totalPages,
  total,
  itemLabel,
  onPageChange,
}: LeavePaginationProps) {
  return (
    <div className="flex flex-col gap-3 border border-t-0 border-ink-900/15 bg-bone-200/35 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
      <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-500">
        Page {page} of {Math.max(totalPages, 1)} · {total} {itemLabel}
      </p>
      <div className="flex gap-2">
        <Button
          variant="secondary"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
        >
          Previous
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  );
}
