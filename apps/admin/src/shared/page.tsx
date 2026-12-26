import { useFormatters } from '@app/client';
import { productName } from '@app/contracts';
import { PageHeader, type PageHeaderProps } from '@app/ui';
import { Link, type LinkProps } from '@tanstack/react-router';
import { ChevronLeft } from 'lucide-react';
import { type ReactNode, useEffect } from 'react';

/** Stands in a table or a list of facts where there is nothing to show. */
export const noValue = '–';

export function usePageTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · ${productName}`;
  }, [title]);
}

/** Heading, browser tab title and content of a page. */
export function Page({ title, children, ...header }: PageHeaderProps & { title: string; children: ReactNode }) {
  usePageTitle(title);
  return (
    <>
      <PageHeader title={title} {...header} />
      {children}
    </>
  );
}

/** The way from an object to the list it belongs to. */
export function BackLink({ to, children }: Pick<LinkProps, 'to'> & { children: ReactNode }) {
  return (
    <Link to={to} className="-ml-1 inline-flex min-h-11 items-center gap-1 hover:text-foreground sm:min-h-6">
      <ChevronLeft aria-hidden className="size-4" />
      {children}
    </Link>
  );
}

/** "5 minutes ago" with the exact time as a tooltip, or the exact time itself. */
export function Time({ value, exact = false }: { value: string; exact?: boolean }) {
  const { dateTime, relative } = useFormatters();
  return (
    <time dateTime={value} title={dateTime(value)} className="whitespace-nowrap">
      {exact ? dateTime(value) : relative(value)}
    </time>
  );
}

/** Label and value pairs of one object. */
export function Facts({ items }: { items: readonly (readonly [label: string, value: ReactNode])[] }) {
  return (
    <dl className="grid gap-y-2 sm:grid-cols-[minmax(7rem,auto)_minmax(0,1fr)] sm:gap-x-6">
      {items.map(([label, value]) => (
        <div key={label} className="grid gap-x-6 max-sm:grid-cols-[minmax(7rem,2fr)_3fr] sm:contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="min-w-0">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
