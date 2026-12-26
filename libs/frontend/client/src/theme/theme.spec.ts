import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { bootTheme } from './boot-theme';
import { useTheme } from './use-theme';

const root = document.documentElement;
let system: { matches: boolean; change: () => void };

beforeEach(() => {
  localStorage.clear();
  delete root.dataset['themePreference'];
  const target = new EventTarget();
  system = Object.assign(target, { matches: false, change: () => target.dispatchEvent(new Event('change')) });
  vi.spyOn(window, 'matchMedia').mockReturnValue(system as unknown as MediaQueryList);
});

it('applies the saved theme, or the one of the system', () => {
  localStorage.setItem('theme', 'dark');
  bootTheme();
  expect(root.dataset['theme']).toBe('dark');
  expect(root.style.colorScheme).toBe('dark');

  delete root.dataset['themePreference'];
  localStorage.setItem('theme', 'nonsense');
  bootTheme();
  expect(root.dataset['theme']).toBe('light');
});

it('runs as an inline script', () => {
  localStorage.setItem('theme', 'dark');
  new Function(`(${bootTheme})()`)();
  expect(root.dataset['theme']).toBe('dark');
});

it('switches, saves, and follows the system only when asked to', async () => {
  bootTheme();
  const { result } = renderHook(() => useTheme());
  expect(result.current).toMatchObject({ preference: 'system', theme: 'light' });

  act(() => result.current.setPreference('light'));
  await waitFor(() => expect(result.current.preference).toBe('light'));
  expect(localStorage.getItem('theme')).toBe('light');
  system.matches = true;
  system.change();
  expect(root.dataset['theme']).toBe('light');

  act(() => result.current.setPreference('system'));
  await waitFor(() => expect(result.current).toMatchObject({ preference: 'system', theme: 'dark' }));
});

it('still switches when storage is blocked', () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('Blocked', 'SecurityError');
  });
  bootTheme();
  const { result } = renderHook(() => useTheme());
  act(() => result.current.setPreference('dark'));
  expect(root.dataset['theme']).toBe('dark');
});
