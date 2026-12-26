import { type Note, notesApi } from '@app/contracts';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { useApiInfiniteQuery, useApiQuery } from './api/hooks';
import { QueryBoundary, QueryViews } from './query-boundary';
import { createHarness, json, problem, stubFetch } from './testing/harness';

function Notes() {
  const query = useApiInfiniteQuery(notesApi.list, {});
  return (
    <QueryBoundary query={query} empty={<p>No notes</p>}>
      {(notes) => notes.map((note) => <p key={note.id}>{note.title}</p>)}
    </QueryBoundary>
  );
}

const views = {
  loading: <p>Loading</p>,
  error: ({ message, retry }: { message: string; retry: () => void }) => <button onClick={retry}>{message}</button>,
};

it('goes from loading over an error with retry to the content', async () => {
  const answers = [
    problem('conflict', 409),
    json({ items: [{ id: '1', title: 'First' } satisfies Partial<Note>], nextCursor: null }),
  ];
  stubFetch(() => answers.shift() ?? json({}));
  const { wrapper } = await createHarness();
  render(
    <QueryViews value={views}>
      <Notes />
    </QueryViews>,
    { wrapper },
  );
  expect(screen.getByText('Loading')).toBeInTheDocument();
  await userEvent.click(await screen.findByRole('button', { name: 'Already changed' }));
  expect(await screen.findByText('First')).toBeInTheDocument();
});

it('shows the empty view for an empty list, also inside a page', async () => {
  stubFetch(() => json({ items: [], nextCursor: null }));
  const { wrapper } = await createHarness();
  function FirstPage() {
    const query = useApiQuery(notesApi.list, {});
    return (
      <QueryBoundary query={query} empty="Nothing here">
        {({ items }) => items.length}
      </QueryBoundary>
    );
  }
  render(
    <>
      <Notes />
      <FirstPage />
    </>,
    { wrapper },
  );
  expect(await screen.findByText('No notes')).toBeInTheDocument();
  expect(await screen.findByText('Nothing here')).toBeInTheDocument();
});
