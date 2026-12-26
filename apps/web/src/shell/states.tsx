import { type QueryErrorProps, useErrorMessage, useI18n } from '@app/client';
import { Button, EmptyState, ErrorState, Spinner } from '@app/ui';
import { type ErrorComponentProps, Link, useRouter } from '@tanstack/react-router';
import { SearchX } from 'lucide-react';

export function Loading() {
  const { t } = useI18n();
  return (
    <div className="grid min-h-60 place-items-center">
      <Spinner label={t('common.loading')} className="size-5 text-muted-foreground" />
    </div>
  );
}

/** A failed read, in place of the content. */
export function LoadError({ message, retry }: QueryErrorProps) {
  const { t } = useI18n();
  return (
    <ErrorState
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
  const router = useRouter();
  const describe = useErrorMessage();
  return (
    <div className="py-12">
      <LoadError message={describe(error)} retry={() => void router.invalidate()} />
    </div>
  );
}

export function NotFound() {
  const { t } = useI18n();
  return (
    <div className="py-12">
      <EmptyState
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
