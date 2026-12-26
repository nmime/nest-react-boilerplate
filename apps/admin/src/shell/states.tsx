import { type QueryErrorProps, useErrorMessage, useI18n, useSession } from '@app/client';
import { Button, Card, CardContent, CardHeader, ErrorState, Spinner } from '@app/ui';
import { type ErrorComponentProps, Link, useRouter } from '@tanstack/react-router';
import { Page } from '../shared/page';

/** Thrown by the guard of a page whose permission the account does not hold. */
export class ForbiddenError extends Error {}

export function Loading() {
  const { t } = useI18n();
  return (
    <div className="grid place-items-center py-16">
      <Spinner label={t('common.loading')} className="size-5" />
    </div>
  );
}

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

function HomeLink() {
  const { t } = useI18n();
  return (
    <Button asChild variant="secondary">
      <Link to="/">{t('common.toDashboard')}</Link>
    </Button>
  );
}

export function RouteError({ error }: ErrorComponentProps) {
  const { t } = useI18n();
  const describe = useErrorMessage();
  const router = useRouter();
  if (error instanceof ForbiddenError) {
    return (
      <Page title={t('forbidden.title')} description={t('forbidden.text')}>
        <HomeLink />
      </Page>
    );
  }
  return (
    <div role="alert">
      <Page title={t('common.loadFailed')} description={describe(error)}>
        <Button variant="secondary" onClick={() => void router.invalidate()}>
          {t('common.retry')}
        </Button>
      </Page>
    </div>
  );
}

export function NotFound() {
  const { t } = useI18n();
  return (
    <main className="mx-auto max-w-xl px-4 py-16">
      <Page title={t('notFound.title')} description={t('notFound.text')}>
        <HomeLink />
      </Page>
    </main>
  );
}

/** For an account that is signed in but holds no permission of the console. */
export function NoAccess({ account }: { account: string }) {
  const { t } = useI18n();
  const { signOut } = useSession();
  return (
    <main className="mx-auto grid min-h-(--app-height) max-w-md content-center px-4 py-8">
      <Card>
        <CardHeader as="h1" title={t('noAccess.title')} description={t('noAccess.text', { account })} />
        <CardContent className="flex flex-wrap gap-2">
          <Button onClick={() => void signOut()}>{t('account.signOut')}</Button>
          <Button asChild variant="secondary">
            <a href="/">{t('noAccess.openApp')}</a>
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}
