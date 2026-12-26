import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MouseEvent } from 'react';
import { expect, it, vi } from 'vitest';
import { Button } from './button';
import { DataTable, type Column, type DataTableProps } from './data-table';
import { ErrorState } from './feedback';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from './menu';

interface User {
  id: string;
  name: string;
  notes: number;
}

const users: User[] = [
  { id: 'u1', name: 'Ada', notes: 3 },
  { id: 'u2', name: 'Grace', notes: 5 },
];
const columns: Column<User>[] = [
  { key: 'name', header: 'Name', cell: (user) => user.name, sortable: true },
  { key: 'notes', header: 'Notes', cell: (user) => user.notes, align: 'end' },
];

function renderTable(props: Partial<DataTableProps<User>> = {}) {
  render(
    <DataTable label="Users" columns={columns} rows={users} rowKey={(user) => user.id} empty="No users" {...props} />,
  );
  return screen.getByRole('table', { name: 'Users' });
}

it('is a table whose first column names the rows', () => {
  const table = renderTable();
  expect(
    within(table)
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent),
  ).toEqual(['Name', 'Notes']);
  expect(
    within(table)
      .getAllByRole('rowheader')
      .map((cell) => cell.textContent),
  ).toEqual(['Ada', 'Grace']);
});

it('announces the sort and asks for the opposite direction', async () => {
  const onSortChange = vi.fn();
  renderTable({ sort: { key: 'name', direction: 'asc' }, onSortChange });
  expect(screen.getByRole('columnheader', { name: 'Name' })).toHaveAttribute('aria-sort', 'ascending');
  expect(screen.getByRole('columnheader', { name: 'Notes' })).not.toHaveAttribute('aria-sort');
  await userEvent.click(screen.getByRole('button', { name: 'Name' }));
  expect(onSortChange).toHaveBeenCalledExactlyOnceWith({ key: 'name', direction: 'desc' });
});

it('shows the empty state only when there is nothing to wait for', () => {
  renderTable({ rows: [] });
  expect(screen.getByText('No users')).toBeVisible();
});

it('shows placeholders instead of the empty state while loading', () => {
  const table = renderTable({ rows: [], loading: true });
  expect(table).toHaveAttribute('aria-busy', 'true');
  expect(screen.queryByText('No users')).not.toBeInTheDocument();
});

it('shows a failed read in place of the rows', () => {
  renderTable({ rows: [], error: <ErrorState title="Could not load" action={<Button>Retry</Button>} /> });
  expect(screen.getByRole('alert')).toHaveTextContent('Could not load');
  expect(screen.getByRole('button', { name: 'Retry' })).toBeVisible();
  expect(screen.queryByText('No users')).not.toBeInTheDocument();
});

it('opens a row by its link or a click beside it, but not by controls inside it', async () => {
  const user = userEvent.setup();
  const opened = vi.fn((event: MouseEvent) => event.preventDefault());
  const actions: Column<User> = {
    key: 'actions',
    header: 'Actions',
    headerHidden: true,
    cell: ({ name }) => (
      <DropdownMenu>
        <DropdownMenuTrigger aria-label={`Actions for ${name}`} />
        <DropdownMenuContent>
          <DropdownMenuItem>Block</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    ),
  };
  renderTable({
    columns: [...columns, actions],
    // eslint-disable-next-line jsx-a11y/anchor-has-content -- the table fills it with the first cell
    rowLink: ({ id }) => <a href={`/users/${id}`} onClick={opened} />,
  });

  await user.tab();
  await user.tab();
  expect(screen.getByRole('link', { name: 'Ada' })).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(opened).toHaveBeenCalledTimes(1);

  await user.click(screen.getByText('5'));
  expect(opened).toHaveBeenCalledTimes(2);

  await user.click(screen.getByRole('button', { name: 'Actions for Ada' }));
  await user.click(await screen.findByRole('menuitem', { name: 'Block' }));
  expect(opened).toHaveBeenCalledTimes(2);
});
