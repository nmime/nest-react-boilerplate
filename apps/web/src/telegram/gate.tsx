import { useAppQueryClient, useErrorMessage, useI18n, useSession } from '@app/client';
import { Button, ErrorState } from '@app/ui';
import { type ReactNode, useEffect, useState } from 'react';
import { Loading } from '../shell/states';
import type { Launch } from './launch';
import { createLaunchSignIn, isTemporary } from './launch-sign-in';

interface GateProps {
  launch: Launch;
  /** Closes the Mini App. */
  onClose: () => void;
  children: ReactNode;
}

/** Shows the app only with a session, and gets one from the launch data at the start and whenever it is lost. */
export function Gate({ launch, onClose, children }: GateProps) {
  const { t } = useI18n();
  const describe = useErrorMessage();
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

  const temporary = isTemporary(error);
  function retry() {
    if (failure) {
      // Before the effect above asks for the same sign-in, which then joins this one.
      signIn({ byHand: true }).catch(() => undefined);
      setFailure(null);
    } else {
      refresh().catch(() => undefined);
    }
  }
  return (
    <ErrorState
      title={t('telegram.failed')}
      description={temporary ? describe(error) : t('telegram.reopen')}
      action={
        <>
          <Button onClick={retry}>{t('common.retry')}</Button>
          <Button variant="secondary" onClick={onClose}>
            {t('common.close')}
          </Button>
        </>
      }
    />
  );
}
