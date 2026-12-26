import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MouseEvent } from 'react';
import { expect, it, vi } from 'vitest';
import { AppShell, type NavItem } from './app-shell';

const labels = { skip: 'Skip to content', nav: 'Main', openMenu: 'Open menu', closeMenu: 'Close menu' };

function renderShell(narrow: 'sheet' | 'bar') {
  const navigate = vi.fn((event: MouseEvent) => event.preventDefault());
  const nav: NavItem[] = [
    // eslint-disable-next-line jsx-a11y/anchor-has-content -- the shell fills it with icon and label
    { key: 'notes', label: 'Notes', icon: null, link: <a href="/notes" aria-current="page" onClick={navigate} /> },
    // eslint-disable-next-line jsx-a11y/anchor-has-content -- the shell fills it with icon and label
    { key: 'settings', label: 'Settings', icon: null, link: <a href="/settings" onClick={navigate} /> },
  ];
  render(
    <AppShell brand="Product" nav={nav} narrow={narrow} labels={labels} account={<button type="button">Ada</button>}>
      <h1>Notes page</h1>
    </AppShell>,
  );
  return navigate;
}

it('opens the navigation in a sheet, follows a link and closes', async () => {
  const user = userEvent.setup();
  const navigate = renderShell('sheet');
  const menuButton = screen.getByRole('button', { name: 'Open menu' });
  await user.click(menuButton);
  const sheet = await screen.findByRole('dialog', { name: 'Product' });
  expect(within(sheet).getByRole('link', { name: 'Notes' })).toHaveAttribute('aria-current', 'page');

  await user.click(within(sheet).getByRole('link', { name: 'Settings' }));
  expect(navigate).toHaveBeenCalledOnce();
  await waitFor(() => expect(sheet).not.toBeInTheDocument());
  await waitFor(() => expect(menuButton).toHaveFocus());
});

it('shows a second navigation at the bottom instead of the menu button', () => {
  renderShell('bar');
  expect(screen.queryByRole('button', { name: 'Open menu' })).not.toBeInTheDocument();
  // The styles, not loaded here, show one of them at a time: the sidebar or the bar.
  const [, bar] = screen.getAllByRole('navigation', { name: 'Main' });
  expect(
    within(bar!)
      .getAllByRole('link')
      .map((link) => link.textContent),
  ).toEqual(['Notes', 'Settings']);
});

it('moves the focus past the navigation', async () => {
  const user = userEvent.setup();
  renderShell('sheet');
  await user.tab();
  expect(screen.getByRole('button', { name: 'Skip to content' })).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(screen.getByRole('main')).toHaveFocus();
});
