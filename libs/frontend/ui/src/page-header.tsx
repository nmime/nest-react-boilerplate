import type { ReactNode } from 'react';
import { cn } from './cn';

export interface PageHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  /** Link to the parent page, above the title. */
  back?: ReactNode;
  /** State of the shown object, for example a Badge, next to the title. */
  status?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

/** Holds the only `h1` of a page. */
export function PageHeader({ title, description, back, status, actions, className }: PageHeaderProps) {
  return (
    <div className={cn('mb-5 grid gap-1.5', className)}>
      {back && <div className="text-muted-foreground">{back}</div>}
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="min-w-0 text-xl font-semibold">{title}</h1>
          {status}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {description && <p className="max-w-prose text-muted-foreground">{description}</p>}
    </div>
  );
}
