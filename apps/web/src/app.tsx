import { I18nProvider, type QueryErrorProps, QueryViews, useI18n } from '@app/client';
import { Toaster } from '@app/ui';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import type { AppRouter } from './router';
import { Loading, LoadError } from './shell/states';

const queryViews = { loading: <Loading />, error: (props: QueryErrorProps) => <LoadError {...props} /> };

function Messages() {
  const { t } = useI18n();
  return <Toaster label={t('common.messages')} closeLabel={t('common.close')} />;
}

export function App({ router }: { router: AppRouter }) {
  const { client, i18n, telegram } = router.options.context;
  const pages = <RouterProvider router={router} />;
  return (
    <QueryClientProvider client={client}>
      <I18nProvider i18n={i18n}>
        <QueryViews value={queryViews}>{telegram ? <telegram.Gate>{pages}</telegram.Gate> : pages}</QueryViews>
        <Messages />
      </I18nProvider>
    </QueryClientProvider>
  );
}
