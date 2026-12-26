import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createHarness } from '../testing/harness';
import { submitTo, useZodForm } from './form';

const schema = z.object({ title: z.string().trim().min(1), body: z.string() });
type Content = z.output<typeof schema>;

function Editor({ saved, save }: { saved: Content; save: (content: Content) => Promise<unknown> }) {
  const form = useZodForm(schema, saved);
  const { errors, isDirty } = form.formState;
  return (
    <form onSubmit={submitTo(form, save)}>
      <input aria-label="Title" {...form.register('title')} />
      <input aria-label="Body" {...form.register('body')} />
      <button>Save</button>
      <output>{isDirty ? 'changed' : 'saved'}</output>
      <p role="alert">{errors.title?.message}</p>
    </form>
  );
}

async function open(save: (content: Content) => Promise<unknown> = async () => undefined) {
  const { wrapper, i18n } = await createHarness();
  const editor = (saved: Content) => <Editor saved={saved} save={save} />;
  const { rerender } = render(editor({ title: 'One', body: 'Text' }), { wrapper });
  return {
    i18n,
    user: userEvent.setup(),
    show: (saved: Content) => rerender(editor(saved)),
    title: screen.getByLabelText('Title'),
    body: screen.getByLabelText('Body'),
    state: screen.getByRole('status'),
  };
}

it('follows what is saved, but keeps what somebody has typed and still counts it as a change', async () => {
  const { user, show, title, body, state } = await open();
  await user.type(title, '!');
  show({ title: 'Two', body: 'New text' });
  expect(title).toHaveValue('One!');
  expect(body).toHaveValue('New text');
  expect(state).toHaveTextContent('changed');

  await user.clear(title);
  await user.type(title, 'Two');
  expect(state).toHaveTextContent('saved');
});

it('keeps what is typed while a save runs, as an unsaved change', async () => {
  let finish = (): void => undefined;
  const save = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
  const { user, show, title, body, state } = await open(save);
  await user.type(title, ' more ');
  await user.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(save).toHaveBeenCalledWith({ title: 'One more', body: 'Text' }));
  await user.type(body, '!');
  // The list and the object reload before the mutation ends.
  show({ title: 'One more', body: 'Text' });
  await act(async () => finish());

  await waitFor(() => expect(title).toHaveValue('One more'));
  expect(body).toHaveValue('Text!');
  expect(state).toHaveTextContent('changed');
  await user.keyboard('{Backspace}');
  expect(state).toHaveTextContent('saved');
});

it('changes nothing when the save fails', async () => {
  const { user, title, state } = await open(() => Promise.reject(new Error('No')));
  await user.type(title, '!');
  await user.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(title).toHaveValue('One!'));
  expect(state).toHaveTextContent('changed');
});

it('words the errors that are shown in the new language', async () => {
  const { user, title, i18n } = await open();
  await user.clear(title);
  await user.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Fill in'));
  await act(() => i18n.setLocale('ru'));
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Заполните'));
});
