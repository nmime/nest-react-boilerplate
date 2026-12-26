import { type AppQueryClient, type I18n, I18nProvider, QueryViews, useI18n, useSessionGuards } from '@app/client';
import { Toaster } from '@app/ui';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import type { AppRouter } from './router';
import { LoadError, Loading } from './shell/states';

function Routes({ router }: { router: AppRouter }) {
  const { t } = useI18n();
  useSessionGuards(router);
  return (
    <>
      <RouterProvider router={router} />
      <Toaster label={t('common.notifications')} closeLabel={t('common.close')} />
    </>
  );
}

const queryViews = { loading: <Loading />, error: LoadError };

export function App({ i18n, client, router }: { i18n: I18n; client: AppQueryClient; router: AppRouter }) {
  return (
    <QueryClientProvider client={client}>
      <I18nProvider i18n={i18n}>
        <QueryViews value={queryViews}>
          <Routes router={router} />
        </QueryViews>
      </I18nProvider>
    </QueryClientProvider>
  );
}
