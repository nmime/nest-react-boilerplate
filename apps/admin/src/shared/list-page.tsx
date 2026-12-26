import { useErrorMessage, useI18n } from '@app/client';
import type { Page as ListPage } from '@app/contracts';
import { Button, DataTable, type DataTableProps, EmptyState, Pagination, Select } from '@app/ui';
import type { UseQueryResult } from '@tanstack/react-query';
import { useLocation, useNavigate, useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { LoadError } from '../shell/states';

type Search = Readonly<Record<string, string | undefined>>;

/** The filters and the cursor of a list page live in its URL and nowhere else. */
export function useListSearch() {
  const navigate = useNavigate();
  const { history } = useRouter();
  const search: Search = useLocation({ select: (location) => location.search });
  const paged = useLocation({ select: (location) => location.state.paged === true });
  const { cursor, ...filters } = search;
  const show = (next: Search, options: { replace?: boolean; state?: { paged: boolean } }) =>
    void navigate({ to: '.', search: next, ...options });

  return {
    filtered: Object.values(filters).some(Boolean),
    cursor,
    paged,
    /** Changes some filters and starts again at the first page. */
    setFilters: (change: Search) => show({ ...filters, ...change }, { replace: true }),
    clearFilters: () => show({}, { replace: true }),
    nextPage: (next: string) => show({ ...filters, cursor: next }, { state: { paged: true } }),
    // The API only pages forward. On a page opened by its link there is no previous one to return to.
    previousPage: () => (paged ? history.back() : show(filters, { replace: true })),
  };
}

type TableProps<Row> = Pick<DataTableProps<Row>, 'label' | 'columns' | 'rowLink'>;

interface ListTableProps<Row> extends TableProps<Row> {
  query: UseQueryResult<ListPage<Row>, Error>;
  /** What to say when there is nothing at all, as opposed to nothing that matches the filters. */
  emptyTitle: string;
}

/** The table of a list page with its loading, error and empty states and the paging below it. */
export function ListTable<Row extends { id: string }>({ query, emptyTitle, ...table }: ListTableProps<Row>) {
  const { t } = useI18n();
  const describe = useErrorMessage();
  const { filtered, cursor, paged, clearFilters, nextPage, previousPage } = useListSearch();
  const { data, error, isPending, isPlaceholderData, refetch } = query;
  const rows = data?.items ?? [];
  const next = data?.nextCursor;
  const failed = !data && error;
  const empty = filtered ? (
    <EmptyState
      title={t('list.noMatch')}
      action={
        <Button variant="secondary" onClick={clearFilters}>
          {t('list.clearFilters')}
        </Button>
      }
    />
  ) : (
    <EmptyState title={emptyTitle} />
  );
  return (
    <>
      <DataTable
        {...table}
        rows={rows}
        rowKey={({ id }) => id}
        loading={isPending || isPlaceholderData}
        error={failed && <LoadError message={describe(failed)} retry={() => void refetch()} />}
        empty={empty}
      />
      {(cursor || next) && (
        <Pagination
          label={t('list.pages')}
          previousLabel={t(cursor && !paged ? 'list.first' : 'list.previous')}
          nextLabel={t('list.next')}
          onPrevious={cursor ? previousPage : undefined}
          onNext={next && !isPlaceholderData ? () => nextPage(next) : undefined}
          summary={data && t('list.shown', { count: rows.length })}
        />
      )}
    </>
  );
}

export function Filters({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  return (
    <div role="search" aria-label={t('list.filters')} className="mb-3 flex flex-wrap items-center gap-2">
      {children}
    </div>
  );
}

const all = '*';

interface SelectFilterProps<Value extends string> {
  label: string;
  value: Value | undefined;
  options: readonly { value: Value; label: string }[];
  onChange: (value: Value | undefined) => void;
}

export function SelectFilter<Value extends string>({ label, value, options, onChange }: SelectFilterProps<Value>) {
  const { t } = useI18n();
  return (
    <Select<Value | typeof all>
      aria-label={label}
      value={value ?? all}
      options={[{ value: all, label: t('list.any', { label }) }, ...options]}
      onValueChange={(next) => onChange(next === all ? undefined : next)}
      className="max-sm:flex-1 max-sm:basis-2/5 sm:w-44"
    />
  );
}
