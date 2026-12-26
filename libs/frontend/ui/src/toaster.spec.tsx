import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { Dialog } from './dialog';
import { toast, Toaster } from './toaster';

it('announces a toast and lets it be closed while a dialog is open', async () => {
  const user = userEvent.setup();
  const onOpenChange = vi.fn();
  render(
    <>
      <Toaster label="Messages" closeLabel="Dismiss" />
      <Dialog open onOpenChange={onOpenChange} title="Edit" closeLabel="Close" />
    </>,
  );
  toast.error('Could not save');

  const message = await screen.findByText('Could not save');
  // Found by role, so the open dialog did not hide the region from screen readers.
  const region = screen.getByRole('region', { name: 'Messages' });
  expect(region).toHaveAttribute('aria-live', 'polite');
  expect(region).toContainElement(message);

  await user.click(screen.getByRole('button', { name: 'Dismiss' }));
  await waitFor(() => expect(message).not.toBeInTheDocument());
  expect(onOpenChange).not.toHaveBeenCalled();
});
