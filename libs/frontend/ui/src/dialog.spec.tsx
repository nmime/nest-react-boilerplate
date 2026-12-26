import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import { Button } from './button';
import { ConfirmDialog, Dialog } from './dialog';
import { Field } from './field';
import { Input } from './input';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from './menu';

const texts = {
  title: 'Block user?',
  description: 'They are signed out.',
  confirmLabel: 'Block',
  cancelLabel: 'Cancel',
};

function BlockUser({ onConfirm }: { onConfirm: (reason: string) => void }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  return (
    <>
      <Button onClick={() => setOpen(true)}>Open</Button>
      <ConfirmDialog
        {...texts}
        open={open}
        onOpenChange={setOpen}
        invalid={reason === ''}
        onConfirm={() => onConfirm(reason)}
      >
        <Field label="Reason">
          <Input value={reason} onChange={(event) => setReason(event.target.value)} />
        </Field>
      </ConfirmDialog>
    </>
  );
}

it('stays open while invalid, then confirms and leaves closing to the caller', async () => {
  const user = userEvent.setup();
  const onConfirm = vi.fn();
  render(<BlockUser onConfirm={onConfirm} />);
  await user.click(screen.getByRole('button', { name: 'Open' }));
  const dialog = screen.getByRole('alertdialog', { name: 'Block user?' });
  expect(dialog).toHaveAccessibleDescription('They are signed out.');
  expect(screen.getByRole('textbox', { name: 'Reason' })).toHaveFocus();

  await user.keyboard('{Enter}');
  await user.click(screen.getByRole('button', { name: 'Block' }));
  expect(onConfirm).not.toHaveBeenCalled();
  expect(dialog).toBeVisible();

  await user.type(screen.getByRole('textbox', { name: 'Reason' }), 'Spam{Enter}');
  expect(onConfirm).toHaveBeenCalledExactlyOnceWith('Spam');
  expect(dialog).toBeVisible();

  await user.keyboard('{Escape}');
  await waitFor(() => expect(dialog).not.toBeInTheDocument());
  await waitFor(() => expect(screen.getByRole('button', { name: 'Open' })).toHaveFocus());
});

it('cannot be closed or confirmed twice while pending, and keeps the focus', async () => {
  const user = userEvent.setup();
  const onOpenChange = vi.fn();
  const onConfirm = vi.fn();
  const dialog = (pending: boolean) => (
    <ConfirmDialog {...texts} open onOpenChange={onOpenChange} onConfirm={onConfirm} pending={pending} />
  );
  const { rerender } = render(dialog(false));
  const confirm = screen.getByRole('button', { name: 'Block' });
  await user.click(confirm);
  rerender(dialog(true));

  await user.click(confirm);
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  confirm.focus();
  await user.keyboard('{Enter}{Escape}');
  expect(onConfirm).toHaveBeenCalledOnce();
  expect(onOpenChange).not.toHaveBeenCalled();
  expect(confirm).toHaveFocus();
  expect(confirm).toHaveAttribute('aria-busy', 'true');
});

it('does not submit a form around it', async () => {
  const outer = vi.fn();
  const onConfirm = vi.fn();
  render(
    <form onSubmit={outer}>
      <ConfirmDialog {...texts} open onOpenChange={vi.fn()} onConfirm={onConfirm} />
    </form>,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Block' }));
  expect(onConfirm).toHaveBeenCalledOnce();
  expect(outer).not.toHaveBeenCalled();
});

function MenuWithDialog() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button>Actions</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem disabled>Copy</DropdownMenuItem>
          <DropdownMenuItem>Rename</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setOpen(true)}>Details</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={open} onOpenChange={setOpen} title="Details" closeLabel="Close" />
    </>
  );
}

it('opens from a menu with the keyboard and gives the focus back to the menu button', async () => {
  const user = userEvent.setup();
  render(<MenuWithDialog />);
  await user.tab();
  await user.keyboard('{Enter}');
  // Skips the disabled item.
  await waitFor(() => expect(screen.getByRole('menuitem', { name: 'Rename' })).toHaveFocus());
  await user.keyboard('{ArrowDown}{Enter}');

  await screen.findByRole('dialog', { name: 'Details' });
  await user.click(screen.getByRole('button', { name: 'Close' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  await waitFor(() => expect(screen.getByRole('button', { name: 'Actions' })).toHaveFocus());
});

it('gives the focus to the page when the row it was opened from is gone', async () => {
  const user = userEvent.setup();
  function Row({ onDeleted }: { onDeleted: () => void }) {
    const [open, setOpen] = useState(false);
    return (
      <>
        <Button onClick={() => setOpen(true)}>Delete row</Button>
        <ConfirmDialog {...texts} open={open} onOpenChange={setOpen} onConfirm={onDeleted} />
      </>
    );
  }
  function Page() {
    const [deleted, setDeleted] = useState(false);
    return <main tabIndex={-1}>{!deleted && <Row onDeleted={() => setDeleted(true)} />}</main>;
  }
  render(<Page />);
  await user.click(screen.getByRole('button', { name: 'Delete row' }));
  await user.click(await screen.findByRole('button', { name: 'Block' }));
  await waitFor(() => expect(screen.getByRole('main')).toHaveFocus());
});
