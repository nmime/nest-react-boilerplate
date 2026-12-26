import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SearchField } from './search-field';

const onSearch = vi.fn();
const field = (value: string) => <SearchField label="Search" value={value} onSearch={onSearch} />;
const pause = () => act(() => void vi.advanceTimersByTime(300));

beforeEach(() => {
  onSearch.mockClear();
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => vi.useRealTimers());

it('applies after a pause and keeps what is typed until the address follows', async () => {
  const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
  const { rerender } = render(field(''));
  const input = screen.getByRole('searchbox', { name: 'Search' });
  await user.type(input, 'te ');
  expect(onSearch).not.toHaveBeenCalled();
  pause();
  expect(onSearch).toHaveBeenCalledExactlyOnceWith('te');

  await user.type(input, 'a');
  rerender(field('te'));
  expect(input).toHaveValue('te a');
  await user.keyboard('{Enter}');
  expect(onSearch).toHaveBeenLastCalledWith('te a');
});

it('follows a value that comes from elsewhere', () => {
  const { rerender } = render(field(''));
  rerender(field('from a link'));
  expect(screen.getByRole('searchbox')).toHaveValue('from a link');
  pause();
  expect(onSearch).not.toHaveBeenCalled();
});
