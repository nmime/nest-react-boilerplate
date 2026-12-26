import './styles.css';
import { createAppQueryClient, createI18n } from '@app/client';
import { toast } from '@app/ui';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app';
import { catalogs } from './i18n/catalogs';
import { createAppRouter } from './router';

/** A failure here reaches the boot shell as an unhandled rejection. */
async function start() {
  const root = document.getElementById('root');
  if (!root) throw new Error('Missing #root');

  const i18n = await createI18n(catalogs);
  const client = createAppQueryClient({ i18n, onError: (message) => toast.error(message) });
  createRoot(root).render(
    <StrictMode>
      <App i18n={i18n} client={client} router={createAppRouter(client)} />
    </StrictMode>,
  );
}

void start();
