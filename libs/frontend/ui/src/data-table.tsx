/* eslint-disable jsx-a11y/no-redundant-roles, jsx-a11y/no-interactive-element-to-noninteractive-role --
   Safari drops the implicit table roles once the narrow layout changes `display`, so they are written out. */
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import { cloneElement, type HTMLAttributes, type MouseEvent, type ReactElement, type ReactNode } from 'react';
import { cn } from './cn';
import { Skeleton } from './feedback';

export interface TableSort {
  key: string;
  direction: 'asc' | 'desc';
}

export interface Column<Row> {
  key: string;
  header: ReactNode;
  cell: (row: Row) => ReactNode;
  sortable?: boolean;
  /** Numbers and row actions belong at the end of the cell. */
  align?: 'start' | 'end';
  /** Keeps the header for screen readers only, for example above row actions. */
  headerHidden?: boolean;
  /** Applied to the header and the cells, for example `w-40` or `max-sm:hidden`. */
  className?: string;
}

type RowLink = ReactElement<HTMLAttributes<HTMLElement> & { 'data-row-link'?: '' }>;

export interface DataTableProps<Row> {
  /** Name of the table, for screen readers. */
  label: string;
  /** The first column names the row: it is the row header and the title of the card on narrow screens. */
  columns: readonly Column<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  /** An empty router link to the row. It wraps the first cell; a click anywhere else in the row follows it too. */
  rowLink?: (row: Row) => ReactElement;
  sort?: TableSort | undefined;
  onSortChange?: (sort: TableSort) => void;
  /** Without rows shows placeholders; with rows keeps them, dimmed, until the new ones arrive. */
  loading?: boolean;
  /** An ErrorState, shown instead of the rows. */
  error?: ReactNode;
  /** An EmptyState. */
  empty: ReactNode;
}

const placeholderRows = [0, 1, 2, 3, 4];
const cellClass = 'px-4 align-middle max-sm:p-0 sm:h-11 sm:py-2';

/** Follows the link of the row unless the click was meant for something inside it. */
function openRow(event: MouseEvent<HTMLTableRowElement>) {
  const row = event.currentTarget;
  const { target } = event;
  // A menu or dialog opened from the row lives in a portal: React reports its clicks here, the DOM does not.
  if (!(target instanceof Element) || !row.contains(target)) return;
  if (target.closest('a, button, input, select, textarea, label') || window.getSelection()?.toString()) return;
  const { ctrlKey, metaKey, shiftKey } = event;
  row
    .querySelector('[data-row-link]')
    ?.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey, metaKey, shiftKey }));
}

function HeaderCell<Row>({ column, sort, onSortChange }: { column: Column<Row> } & SortProps) {
  const direction = sort?.key === column.key ? sort.direction : undefined;
  const className = cn(
    'h-9 px-4 text-xs font-medium whitespace-nowrap text-muted-foreground max-sm:h-auto max-sm:px-0',
    column.align === 'end' ? 'text-right' : 'text-left',
    // On narrow screens the header row only offers sorting; the cells carry their labels.
    !column.sortable && 'max-sm:sr-only',
    column.className,
  );
  if (!column.sortable) {
    return (
      <th role="columnheader" scope="col" className={className}>
        {column.headerHidden ? <span className="sr-only">{column.header}</span> : column.header}
      </th>
    );
  }
  const Icon = direction === 'asc' ? ArrowUp : direction === 'desc' ? ArrowDown : ChevronsUpDown;
  const ariaSort = direction === 'asc' ? 'ascending' : direction === 'desc' ? 'descending' : 'none';
  return (
    <th role="columnheader" scope="col" aria-sort={ariaSort} className={className}>
      <button
        type="button"
        onClick={() => onSortChange?.({ key: column.key, direction: direction === 'asc' ? 'desc' : 'asc' })}
        className={cn(
          'inline-flex min-h-9 items-center gap-1 rounded-sm transition-colors hover:text-foreground sm:min-h-7',
          column.align === 'end' && 'sm:flex-row-reverse',
          direction && 'text-foreground',
        )}
      >
        {column.header}
        <Icon aria-hidden className={cn('size-3.5 shrink-0', direction && 'text-primary')} />
      </button>
    </th>
  );
}

interface SortProps {
  sort: TableSort | undefined;
  onSortChange: ((sort: TableSort) => void) | undefined;
}

function Cell({ column, first, children }: { column: Column<never>; first: boolean; children: ReactNode }) {
  const end = column.align === 'end';
  if (first) {
    return (
      <th
        role="rowheader"
        scope="row"
        className={cn(cellClass, 'text-left font-medium max-sm:col-start-1 max-sm:row-start-1', column.className)}
      >
        {children}
      </th>
    );
  }
  return (
    <td
      role="cell"
      className={cn(
        cellClass,
        // Row actions sit beside the title of the card, everything else is a line of label and value.
        column.headerHidden
          ? 'max-sm:col-start-2 max-sm:row-start-1'
          : 'max-sm:col-span-2 max-sm:flex max-sm:items-baseline max-sm:justify-between max-sm:gap-4',
        end && 'tabular-nums sm:text-right',
        column.className,
      )}
    >
      {!column.headerHidden && (
        <span aria-hidden className="shrink-0 text-xs text-muted-foreground sm:hidden">
          {column.header}
        </span>
      )}
      <div className="min-w-0 max-sm:text-right">{children}</div>
    </td>
  );
}

/** A table on wide screens and a list of cards below 640 px, from the same markup. Sorting is up to the caller. */
export function DataTable<Row>(props: DataTableProps<Row>) {
  const { label, columns, rows, rowKey, rowLink, sort, onSortChange, loading = false, error, empty } = props;
  const placeholders = loading && !error && rows.length === 0;
  const message = error || (rows.length === 0 && !loading && empty);
  const rowClass =
    'border-t border-border max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:gap-x-3 max-sm:gap-y-1.5 max-sm:px-4 max-sm:py-3 max-sm:first:border-t-0 sm:first:border-t-0';
  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-card">
      <table role="table" aria-label={label} aria-busy={loading} className="w-full max-sm:block">
        <thead
          role="rowgroup"
          className={cn(
            'border-b border-border bg-muted max-sm:block',
            !columns.some((column) => column.sortable) && 'max-sm:sr-only',
          )}
        >
          <tr role="row" className="max-sm:flex max-sm:flex-wrap max-sm:gap-x-4 max-sm:px-4">
            {columns.map((column) => (
              <HeaderCell key={column.key} column={column} sort={sort} onSortChange={onSortChange} />
            ))}
          </tr>
        </thead>
        <tbody
          role="rowgroup"
          className={cn('transition-opacity max-sm:block', loading && !placeholders && 'opacity-60')}
        >
          {message ? (
            <tr role="row" className="max-sm:block">
              <td role="cell" colSpan={columns.length} className="max-sm:block">
                {message}
              </td>
            </tr>
          ) : placeholders ? (
            placeholderRows.map((row) => (
              <tr key={row} role="row" className={rowClass}>
                {columns.map((column, index) => (
                  <Cell key={column.key} column={column} first={index === 0}>
                    <Skeleton className={cn('w-24', column.align === 'end' && 'ml-auto w-12')} />
                  </Cell>
                ))}
              </tr>
            ))
          ) : (
            rows.map((row) => (
              // The keyboard uses the real link in the first cell; this only widens its target for the mouse.
              <tr
                key={rowKey(row)}
                role="row"
                onClick={rowLink && openRow}
                className={cn(rowClass, rowLink && 'cursor-pointer transition-colors hover:bg-muted')}
              >
                {columns.map((column, index) => (
                  <Cell key={column.key} column={column} first={index === 0}>
                    {index === 0 && rowLink
                      ? cloneElement(rowLink(row) as RowLink, {
                          'data-row-link': '',
                          className: 'rounded-sm hover:text-primary',
                          children: column.cell(row),
                        })
                      : column.cell(row)}
                  </Cell>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
