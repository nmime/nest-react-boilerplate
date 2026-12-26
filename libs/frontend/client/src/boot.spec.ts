import { beforeEach, expect, it, vi } from 'vitest';
import { configureZod, watchBoot } from './boot';

beforeEach(() => localStorage.clear());

it('replaces the spinner with a message in one language when the app does not start', () => {
  vi.useFakeTimers();
  localStorage.setItem('locale', 'ru');
  document.body.innerHTML = `<div data-boot><i data-boot-wait></i><div data-boot-failed hidden>
    <p lang="en">Not loaded</p><p lang="ru">Не загрузилось</p><button></button></div></div>`;
  watchBoot();
  const message = document.querySelector('[data-boot-failed]');
  expect(message).not.toBeVisible();
  document.head.append(document.createElement('script'));
  document.querySelector('script')?.dispatchEvent(new Event('error'));
  expect(document.querySelector('[data-boot-wait]')).not.toBeVisible();
  expect(document.querySelector('[lang=ru]')).toBeVisible();
  expect(document.querySelector('[lang=en]')).not.toBeVisible();
  vi.useRealTimers();
});

it('lets zod check objects without evaluating code', async () => {
  const evaluate = vi.fn();
  // Runs as the inline script does, before anything has loaded zod.
  new Function(`(${configureZod})()`)();
  vi.stubGlobal('Function', evaluate);
  vi.resetModules();
  const { z } = await import('zod');
  expect(z.object({ name: z.string() }).safeParse({ name: 'Ada' }).success).toBe(true);
  expect(evaluate).not.toHaveBeenCalled();
});
