import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from './button';
import { cn } from './cn';

export interface PaginationProps {
  /** Name of the navigation, for screen readers. */
  label: string;
  previousLabel: ReactNode;
  nextLabel: ReactNode;
  /** Leave out when there is no such page. */
  onPrevious?: (() => void) | undefined;
  onNext?: (() => void) | undefined;
  /** What is shown, for example the number of rows on this page. */
  summary?: ReactNode;
  className?: string;
}

/** For cursor lists: they know a next page, but neither its number nor a total. */
export function Pagination(props: PaginationProps) {
  const { label, previousLabel, nextLabel, onPrevious, onNext, summary, className } = props;
  return (
    <nav aria-label={label} className={cn('flex flex-wrap items-center justify-between gap-3 pt-3', className)}>
      <div aria-live="polite" className="text-xs text-muted-foreground tabular-nums">
        {summary}
      </div>
      <div className="flex gap-2">
        <Button variant="secondary" size="sm" aria-disabled={!onPrevious} onClick={onPrevious}>
          <ChevronLeft aria-hidden className="-ml-1" />
          {previousLabel}
        </Button>
        <Button variant="secondary" size="sm" aria-disabled={!onNext} onClick={onNext}>
          {nextLabel}
          <ChevronRight aria-hidden className="-mr-1" />
        </Button>
      </div>
    </nav>
  );
}
