import { ApiError, useAppQueryClient, useErrorMessage, useI18n, useSession } from '@app/client';
import { Button, ErrorState } from '@app/ui';
import { type ReactNode, useEffect, useState } from 'react';
import { usePageTitle } from '../shell/page';
import { Loading } from '../shell/states';
import type { Launch } from './launch';
import { createLaunchSignIn } from './launch-sign-in';

interface GateProps {
  launch: Launch;
  /** Closes the Mini App. */
  onClose: () => void;
  children: ReactNode;
}

/** Shows the app only with a session, and gets one from the launch data at the start and whenever it is lost. */
export function Gate({ launch, onClose, children }: GateProps) {
  const client = useAppQueryClient();
  const { status, error: sessionError, refresh } = useSession();
  const [signIn] = useState(() => createLaunchSignIn(client, launch));
  // A new launch may come from another Telegram account than the cookie, so it always signs in.
  const [launched, setLaunched] = useState(!launch.fresh);
  const [failure, setFailure] = useState<Error | null>(null);
  const needed = !launched || status === 'signed-out';

  useEffect(() => {
    if (needed && !failure) signIn().then(() => setLaunched(true), setFailure);
  }, [needed, failure, signIn]);

  if (launched && status === 'signed-in') return children;
  const error = failure ?? (needed ? null : sessionError);
  if (!error) return <Loading />;

  function retry() {
    if (failure) {
      // Before the effect above asks for the same sign-in, which then joins this one.
      signIn({ byHand: true }).catch(() => undefined);
      setFailure(null);
    } else {
      refresh().catch(() => undefined);
    }
  }
  return <SignInFailed error={error} onRetry={retry} onClose={onClose} />;
}

function SignInFailed({ error, onRetry, onClose }: { error: Error; onRetry: () => void; onClose: () => void }) {
  const { t } = useI18n();
  const describe = useErrorMessage();
  usePageTitle(t('telegram.failed'));
  // New launch data helps only when this one was refused; everything else the API or the client explains itself.
  const refused = !(error instanceof ApiError) || error.code === 'sign_in_failed';
  return (
    <main>
      <ErrorState
        as="h1"
        title={t('telegram.failed')}
        description={refused ? t('telegram.reopen') : describe(error)}
        action={
          <>
            <Button onClick={onRetry}>{t('common.retry')}</Button>
            <Button variant="secondary" onClick={onClose}>
              {t('common.close')}
            </Button>
          </>
        }
      />
    </main>
  );
}
