import { useApiInfiniteQuery, useErrorMessage, useFormatters, useI18n } from '@app/client';
import { type Note, notesApi } from '@app/contracts';
import { Button, type Column, DataTable, EmptyState } from '@app/ui';
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router';
import { Plus, SearchX, StickyNote } from 'lucide-react';
import { useCallback } from 'react';
import { Page } from '../shell/page';
import { LoadError } from '../shell/states';
import { DeleteNote } from './delete-note';
import { SearchField } from './search-field';

const route = getRouteApi('/account/notes');

function useColumns(): Column<Note>[] {
  const { t } = useI18n();
  const { dateTime, relative } = useFormatters();
  return [
    {
      key: 'title',
      header: t('notes.field.title'),
      // Without a width of its own the text decides nothing and is cut off instead of stretching the table.
      className: 'min-w-0 sm:w-full sm:max-w-0',
      cell: ({ title, body }) => (
        <>
          <span className="block truncate">{title}</span>
          {body && <span className="block truncate font-normal text-muted-foreground">{body.slice(0, 200)}</span>}
        </>
      ),
    },
    {
      key: 'updated',
      header: t('notes.updated'),
      className: 'whitespace-nowrap text-muted-foreground',
      cell: ({ updatedAt }) => (
        <time dateTime={updatedAt} title={dateTime(updatedAt)}>
          {relative(updatedAt)}
        </time>
      ),
    },
    {
      key: 'actions',
      header: t('common.actions'),
      headerHidden: true,
      align: 'end',
      cell: (note) => <DeleteNote note={note} compact />,
    },
  ];
}

export function NotesPage() {
  const { t } = useI18n();
  const describe = useErrorMessage();
  const columns = useColumns();
  const { search } = route.useSearch();
  const navigate = useNavigate();
  const notes = useApiInfiniteQuery(notesApi.list, { query: { search } });
  const applySearch = useCallback(
    (value: string) => void navigate({ to: '/notes', search: { search: value || undefined }, replace: true }),
    [navigate],
  );

  const newNote = (
    <Button asChild>
      <Link to="/notes/new">
        <Plus aria-hidden />
        {t('notes.new')}
      </Link>
    </Button>
  );
  const empty = search ? (
    <EmptyState
      icon={<SearchX aria-hidden />}
      title={t('notes.noMatch')}
      description={t('notes.noMatchHint')}
      action={
        <Button variant="secondary" onClick={() => applySearch('')}>
          {t('notes.clearSearch')}
        </Button>
      }
    />
  ) : (
    <EmptyState
      icon={<StickyNote aria-hidden />}
      title={t('notes.empty')}
      description={t('notes.emptyHint')}
      action={newNote}
    />
  );

  return (
    <Page title={t('notes.title')} actions={newNote}>
      <div className="grid gap-3">
        <SearchField label={t('notes.search')} value={search ?? ''} onSearch={applySearch} />
        <DataTable
          label={t('notes.title')}
          columns={columns}
          rows={notes.data ?? []}
          rowKey={({ id }) => id}
          rowLink={({ id }) => <Link to="/notes/$id" params={{ id }} />}
          loading={notes.isPending}
          error={
            notes.isLoadingError && <LoadError message={describe(notes.error)} retry={() => void notes.refetch()} />
          }
          empty={empty}
        />
        {notes.isFetchNextPageError && (
          <p role="alert" className="text-center text-destructive">
            {describe(notes.error)}
          </p>
        )}
        {notes.hasNextPage && (
          <Button
            variant="secondary"
            className="justify-self-center"
            pending={notes.isFetchingNextPage}
            onClick={() => void notes.fetchNextPage()}
          >
            {t('common.showMore')}
          </Button>
        )}
      </div>
    </Page>
  );
}
