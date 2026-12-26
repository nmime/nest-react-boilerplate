import { useApiMutation, useI18n } from '@app/client';
import { authApi, meApi } from '@app/contracts';
import { Button } from '@app/ui';
import { getRouteApi, Link } from '@tanstack/react-router';
import { Alert, FormError } from '../shared/forms';
import { AuthCard } from './auth-layout';

const route = getRouteApi('/linked/verify-email');

/** Asks for a click, because mail scanners open links too and the token works only once. */
export function VerifyPage() {
  const { t } = useI18n();
  const { token } = route.useSearch();
  const verify = useApiMutation(authApi.verifyEmail, { silentError: true, invalidates: [meApi.get] });

  if (verify.isSuccess) {
    return (
      <AuthCard title={t('auth.verify.done')}>
        <Button asChild>
          <Link to="/sign-in">{t('common.continue')}</Link>
        </Button>
      </AuthCard>
    );
  }
  return (
    <AuthCard
      title={t('auth.verify.title')}
      description={t('auth.verify.description')}
      footer={<Link to="/check-inbox">{t('auth.signIn.resend')}</Link>}
    >
      <FormError error={verify.error} />
      {token ? (
        <Button pending={verify.isPending} onClick={() => verify.mutate({ body: { token } })}>
          {t('auth.verify.submit')}
        </Button>
      ) : (
        <Alert>{t('errors.token_invalid')}</Alert>
      )}
    </AuthCard>
  );
}
