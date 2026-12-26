import { createAppQueryClient, createI18n } from '@app/client';
import { toast } from '@app/ui';
import { createMemoryHistory } from '@tanstack/react-router';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../app';
import { catalogs } from '../i18n/catalogs';
import { createAppRouter } from '../router';

/** The whole console at a path, as a browser would open it. Call `stubApi` first. */
export async function renderApp(path: string) {
  localStorage.clear();
  const i18n = await createI18n(catalogs);
  const client = createAppQueryClient({ i18n, onError: (message) => toast.error(message) });
  const router = createAppRouter(client, createMemoryHistory({ initialEntries: [`/admin${path}`] }));
  render(<App i18n={i18n} client={client} router={router} />);
  return {
    user: userEvent.setup(),
    router,
    /** Path and query as in the address bar, without the base path. */
    url: () => router.state.location.href,
  };
}
