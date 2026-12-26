import { CircleAlert, LoaderCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from './cn';

/** Without a label the spinner is decoration; with one it is announced as a status. */
export function Spinner({ label, className }: { label?: string; className?: string }) {
  const icon = <LoaderCircle aria-hidden className={cn('size-4 animate-spin', className)} />;
  if (label === undefined) return icon;
  return (
    <span role="status" className="inline-flex">
      {icon}
      <span className="sr-only">{label}</span>
    </span>
  );
}

/** Give it the size of what will appear, for example `h-5 w-40`. */
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden className={cn('block h-4 animate-pulse rounded-sm bg-accent', className)} />;
}

interface StateProps {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
  className?: string;
}

function StatePanel({ title, description, action, icon, className }: StateProps) {
  return (
    <div className={cn('mx-auto flex max-w-sm flex-col items-center gap-1 px-4 py-10 text-center', className)}>
      {icon && (
        <span className="mb-2 grid size-10 place-items-center rounded-lg border border-border bg-card text-muted-foreground shadow-raised [&_svg]:size-5">
          {icon}
        </span>
      )}
      <p className="font-medium text-foreground">{title}</p>
      {description && <p className="text-muted-foreground">{description}</p>}
      {action && <div className="mt-3 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

/** Nothing here yet, or nothing matches: say which, and offer the next step as `action`. */
export function EmptyState(props: StateProps) {
  return <StatePanel {...props} />;
}

/** A failed read, shown in place of the content. `action` is the retry button. */
export function ErrorState({ icon = <CircleAlert className="text-destructive" />, ...props }: StateProps) {
  return (
    <div role="alert">
      <StatePanel {...props} icon={icon} />
    </div>
  );
}
