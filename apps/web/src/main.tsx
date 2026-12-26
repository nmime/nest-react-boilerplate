import './styles.css';
import { createAppQueryClient, createI18n, importWithRetry } from '@app/client';
import { toast } from '@app/ui';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app';
import { catalogs } from './i18n/catalogs';
import { createAppRouter } from './router';
import { readLaunch } from './telegram/launch';

/** A failure here reaches the boot shell as an unhandled rejection. */
async function start() {
  const root = document.getElementById('root');
  if (!root) throw new Error('Missing #root');

  const launch = readLaunch();
  const [i18n, telegram] = await Promise.all([
    createI18n(catalogs, { launchLocale: launch?.language ?? null }),
    launch && importWithRetry(() => import('./telegram/telegram')).then((module) => module.startTelegram(launch)),
  ]);
  const client = createAppQueryClient({ i18n, onError: (message) => toast.error(message) });
  const router = createAppRouter({ client, i18n, telegram });
  telegram?.connectBackButton(router);

  createRoot(root).render(
    <StrictMode>
      <App router={router} />
    </StrictMode>,
  );
}

void start();
