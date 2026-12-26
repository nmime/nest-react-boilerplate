import { type QueryErrorProps, useErrorMessage, useI18n } from '@app/client';
import { Button, EmptyState, ErrorState, Spinner, type StateProps } from '@app/ui';
import { type ErrorComponentProps, Link, useRouter } from '@tanstack/react-router';
import { SearchX } from 'lucide-react';
import { usePageTitle } from './page';

export function Loading() {
  const { t } = useI18n();
  return (
    <div className="grid min-h-60 place-items-center">
      <Spinner label={t('common.loading')} className="size-5 text-muted-foreground" />
    </div>
  );
}

/** A failed read, in place of the content. */
export function LoadError({ message, retry, as }: QueryErrorProps & Pick<StateProps, 'as'>) {
  const { t } = useI18n();
  return (
    <ErrorState
      as={as}
      title={t('common.loadFailed')}
      description={message}
      action={
        <Button variant="secondary" onClick={retry}>
          {t('common.retry')}
        </Button>
      }
    />
  );
}

/** A route that could not open: its guard or its code did not load, or the page itself failed. */
export function RouteError({ error }: ErrorComponentProps) {
  const { t } = useI18n();
  const router = useRouter();
  const describe = useErrorMessage();
  usePageTitle(t('common.loadFailed'));
  return (
    <div className="py-12">
      <LoadError as="h1" message={describe(error)} retry={() => void router.invalidate()} />
    </div>
  );
}

export function NotFound() {
  const { t } = useI18n();
  usePageTitle(t('notFound.title'));
  return (
    <div className="py-12">
      <EmptyState
        as="h1"
        icon={<SearchX aria-hidden />}
        title={t('notFound.title')}
        description={t('notFound.description')}
        action={
          <Button asChild variant="secondary">
            <Link to="/">{t('notFound.home')}</Link>
          </Button>
        }
      />
    </div>
  );
}
