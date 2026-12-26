import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { useApiInfiniteQuery, useApiQuery } from './api/hooks';
import { QueryBoundary, QueryViews } from './query-boundary';
import { page, problem, stubApi } from './testing/api';
import { createHarness } from './testing/harness';
import { thingsApi } from './testing/things';

function Things() {
  const query = useApiInfiniteQuery(thingsApi.list, {});
  return (
    <QueryBoundary query={query} empty={<p>No things</p>}>
      {(things) => things.map(({ id, title }) => <p key={id}>{title}</p>)}
    </QueryBoundary>
  );
}

const views = {
  loading: <p>Loading</p>,
  error: ({ message, retry }: { message: string; retry: () => void }) => <button onClick={retry}>{message}</button>,
};

it('goes from loading over an error with retry to the content', async () => {
  const api = stubApi().on(thingsApi.list, problem('conflict', 409));
  const { wrapper } = await createHarness();
  render(
    <QueryViews value={views}>
      <Things />
    </QueryViews>,
    { wrapper },
  );
  expect(screen.getByText('Loading')).toBeInTheDocument();
  const retry = await screen.findByRole('button', { name: 'conflict. Detail of conflict.' });
  api.on(thingsApi.list, page([{ id: '1', title: 'First' }]));
  await userEvent.click(retry);
  expect(await screen.findByText('First')).toBeInTheDocument();
});

it('shows the empty view for an empty list, also inside a page', async () => {
  stubApi().on(thingsApi.list, page([]));
  const { wrapper } = await createHarness();
  function FirstPage() {
    const query = useApiQuery(thingsApi.list, {});
    return (
      <QueryBoundary query={query} empty="Nothing here">
        {({ items }) => items.length}
      </QueryBoundary>
    );
  }
  render(
    <>
      <Things />
      <FirstPage />
    </>,
    { wrapper },
  );
  expect(await screen.findByText('No things')).toBeInTheDocument();
  expect(await screen.findByText('Nothing here')).toBeInTheDocument();
});

it('shows nothing while loading when told so, not the default of the app', async () => {
  stubApi().on(thingsApi.list, page([]));
  const { wrapper } = await createHarness();
  function Quiet() {
    const query = useApiQuery(thingsApi.list, {});
    return (
      <QueryBoundary query={query} loading={null}>
        {() => 'Loaded'}
      </QueryBoundary>
    );
  }
  render(
    <QueryViews value={views}>
      <Quiet />
    </QueryViews>,
    { wrapper },
  );
  expect(screen.queryByText('Loading')).not.toBeInTheDocument();
  expect(await screen.findByText('Loaded')).toBeInTheDocument();
});
