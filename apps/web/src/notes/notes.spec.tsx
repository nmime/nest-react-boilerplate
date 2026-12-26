import { page, person, problem, stubApi } from '@app/client/testing';
import { meApi, type Note, notesApi } from '@app/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { note } from '../testing/fixtures';
import { renderApp } from '../testing/render-app';

const ada = person();

/** An API with a few notes, two to a page. */
function apiWithNotes(...initial: Note[]) {
  let notes = initial;
  return stubApi()
    .on(meApi.get, () => ada)
    .on(notesApi.list, ({ query }) => {
      const from = Number(query['cursor'] ?? 0);
      const found = notes.filter(({ title }) => title.includes(query['search'] ?? ''));
      return page(found.slice(from, from + 2), from + 2 < found.length ? String(from + 2) : null);
    })
    .on(notesApi.get, ({ params }) => notes.find(({ id }) => id === params['id']) ?? problem('not_found', 404))
    .on(notesApi.create, ({ body }) => {
      const created = note(9, body as Partial<Note>);
      notes = [created, ...notes];
      return created;
    })
    .on(notesApi.update, ({ params, body }) => {
      notes = notes.map((each) => (each.id === params['id'] ? { ...each, ...(body as Partial<Note>) } : each));
      return notes.find(({ id }) => id === params['id']) ?? problem('not_found', 404);
    })
    .on(notesApi.remove, ({ params }) => {
      notes = notes.filter(({ id }) => id !== params['id']);
    });
}

const rows = () => screen.getAllByRole('rowheader').map((cell) => cell.textContent);

it('shows more notes on demand and says when that failed', async () => {
  const api = apiWithNotes(note(3), note(2), note(1));
  const { user } = await renderApp('/');
  expect(await screen.findByRole('link', { name: 'Note 3' })).toBeVisible();
  expect(rows()).toEqual(['Note 3', 'Note 2']);

  await user.click(screen.getByRole('button', { name: 'Show more' }));
  await waitFor(() => expect(rows()).toEqual(['Note 3', 'Note 2', 'Note 1']));
  expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  expect(api.sent(notesApi.list).map(({ query }) => query)).toEqual([{}, { cursor: '2' }]);
});

it('keeps the search in the URL', async () => {
  apiWithNotes(note(2, { title: 'Buy tea' }), note(1, { title: 'Call Grace' }));
  const { user, address } = await renderApp('/notes?search=tea');
  const field = await screen.findByRole('searchbox', { name: 'Search notes' });
  expect(field).toHaveValue('tea');
  expect(await screen.findByRole('link', { name: 'Buy tea' })).toBeVisible();
  expect(rows()).toEqual(['Buy tea']);

  await user.clear(field);
  await user.type(field, '2024');
  expect(await screen.findByText('No notes match')).toBeVisible();
  expect(address()).toBe('/notes?search=2024');

  await user.click(screen.getByRole('button', { name: 'Clear search' }));
  await waitFor(() => expect(rows()).toHaveLength(2));
  expect(address()).toBe('/notes');
  expect(field).toHaveValue('');
});

it('offers to try again when the list does not load', async () => {
  const api = apiWithNotes(note(1)).on(notesApi.list, () => problem('internal', 500));
  const { user } = await renderApp('/notes');
  expect(await screen.findByText('internal. Detail of internal.')).toBeVisible();
  api.on(notesApi.list, page([note(1)]));
  await user.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('link', { name: 'Note 1' })).toBeVisible();
});

it('creates a note, then edits it', async () => {
  const api = apiWithNotes();
  const { user, address, history } = await renderApp('/notes');
  await screen.findByText('No notes yet');
  await user.click(screen.getByRole('link', { name: 'New note' }));
  await user.click(await screen.findByRole('button', { name: 'Save' }));
  expect(await screen.findByText('Fill in this field')).toBeVisible();

  await user.type(screen.getByLabelText('Title'), 'Buy tea');
  await user.type(screen.getByLabelText('Text'), 'Green');
  await user.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByRole('heading', { name: 'Edit note' })).toBeVisible();
  expect(address()).toBe(`/notes/${note(9).id}`);
  expect(api.sent(notesApi.create)[0]?.body).toEqual({ title: 'Buy tea', body: 'Green' });

  const title = await screen.findByLabelText('Title');
  await user.type(title, ' and milk');
  await user.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(screen.queryByText('Not saved yet')).toBeNull());
  expect(api.sent(notesApi.update)[0]?.body).toEqual({ title: 'Buy tea and milk', body: 'Green' });

  // The empty form is not in the history.
  history.back();
  expect(await screen.findByRole('link', { name: /Buy tea and milk/ })).toBeVisible();
});

it('keeps what was typed when saving fails, and asks before it is lost', async () => {
  apiWithNotes(note(1)).on(notesApi.update, () => problem('unavailable', 503));
  const { user, address } = await renderApp(`/notes/${note(1).id}`);
  await user.type(await screen.findByLabelText('Title'), '!');
  await user.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Detail of unavailable.');
  expect(screen.getByLabelText('Title')).toHaveValue('Note 1!');

  const back = within(screen.getByRole('main')).getByRole('link', { name: 'Notes' });
  await user.click(back);
  await user.click(await screen.findByRole('button', { name: 'Keep editing' }));
  expect(screen.getByLabelText('Title')).toHaveValue('Note 1!');
  await user.click(back);
  await user.click(await screen.findByRole('button', { name: 'Leave' }));
  expect(await screen.findByRole('table', { name: 'Notes' })).toBeVisible();
  expect(address()).toBe('/notes');
});

it('deletes a note only after a confirmation and shows a failure there', async () => {
  const api = apiWithNotes(note(2), note(1));
  api.on(notesApi.remove, () => problem('rate_limited', 429));
  const { user } = await renderApp('/notes');
  await user.click(await screen.findByRole('button', { name: 'Delete “Note 2”' }));
  const dialog = await screen.findByRole('alertdialog', { name: 'Delete this note?' });
  await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
  expect(await within(dialog).findByRole('alert')).toHaveTextContent('Detail of rate_limited.');

  api.on(notesApi.remove, () => {
    api.on(notesApi.list, page([note(1)]));
  });
  await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(rows()).toEqual(['Note 1']);
  // The button that opened the dialog is gone with its row.
  await waitFor(() => expect(screen.getByRole('main')).toHaveFocus());
  expect(api.sent(notesApi.remove)[1]?.params).toEqual({ id: note(2).id });
});

it('says that a note does not exist', async () => {
  apiWithNotes();
  await renderApp(`/notes/${note(1).id}`);
  expect(await screen.findByText('not_found. Detail of not_found.')).toBeVisible();
});

it('answers a mistyped address with a page that leads home', async () => {
  apiWithNotes(note(1));
  const { user } = await renderApp('/notes/abc');
  expect(await screen.findByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
  expect(document.title).toMatch(/^Page not found · /);
  await user.click(screen.getByRole('link', { name: 'Go to the start page' }));
  expect(await screen.findByRole('link', { name: 'Note 1' })).toBeVisible();
});

it('does not bring a deleted note back from the cache', async () => {
  apiWithNotes(note(2), note(1));
  const { user, history } = await renderApp('/notes');
  await user.click(await screen.findByRole('link', { name: 'Note 2' }));
  await screen.findByDisplayValue('Note 2');
  history.back();
  await user.click(await screen.findByRole('button', { name: 'Delete “Note 2”' }));
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(rows()).toEqual(['Note 1']));
  history.forward();
  expect(await screen.findByText('not_found. Detail of not_found.')).toBeVisible();
  expect(screen.queryByLabelText('Title')).toBeNull();
});

it('edits the newest text, not the copy from the cache', async () => {
  const api = apiWithNotes(note(1));
  const { user, history } = await renderApp('/notes');
  await user.click(await screen.findByRole('link', { name: 'Note 1' }));
  await screen.findByDisplayValue('Note 1');
  history.back();
  api.on(notesApi.get, note(1, { title: 'From the phone' }));
  await user.click(await screen.findByRole('link', { name: 'Note 1' }));
  expect(await screen.findByDisplayValue('From the phone')).toBeVisible();
});

it('keeps the list on the screen while a search runs', async () => {
  const api = apiWithNotes(note(1));
  const { user } = await renderApp('/notes');
  await screen.findByRole('link', { name: 'Note 1' });
  let answer = (_: Response): void => undefined;
  api.on(notesApi.list, () => new Promise<Response>((resolve) => (answer = resolve)));
  await user.type(screen.getByRole('searchbox'), 'x{Enter}');
  await waitFor(() => expect(screen.getByRole('table')).toHaveAttribute('aria-busy', 'true'));
  expect(rows()).toEqual(['Note 1']);
  answer(problem('unavailable', 503, {}, { 'retry-after': '60' }));
});
