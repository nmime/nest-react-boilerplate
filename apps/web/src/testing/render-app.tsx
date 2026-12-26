import { createAppQueryClient, createI18n } from '@app/client';
import { toast } from '@app/ui';
import { createMemoryHistory } from '@tanstack/react-router';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { App } from '../app';
import { catalogs } from '../i18n/catalogs';
import { type AppContext, createAppRouter } from '../router';

/** The whole app at an address, as `main.tsx` starts it. Call `stubApi` first. */
export async function renderApp(address: string, { telegram = null }: Partial<Pick<AppContext, 'telegram'>> = {}) {
  vi.stubGlobal('scrollTo', vi.fn());
  localStorage.clear();
  const i18n = await createI18n(catalogs);
  const client = createAppQueryClient({ i18n, onError: (message) => toast.error(message) });
  const history = createMemoryHistory({ initialEntries: [address] });
  const router = createAppRouter({ client, i18n, telegram }, history);
  render(<App router={router} />);
  return { user: userEvent.setup(), router, history, address: () => router.state.location.href };
}
