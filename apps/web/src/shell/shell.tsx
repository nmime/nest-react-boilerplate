import { useI18n, useSession } from '@app/client';
import { productName } from '@app/contracts';
import { AppShell } from '@app/ui';
import { Link, Outlet } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { navigation } from '../navigation';
import { AccountMenu } from './account-menu';
import { CurrentUser } from './current-user';
import { Loading } from './states';

/** The frame of every page that needs an account. */
export function Shell(): ReactNode {
  const { t } = useI18n();
  const { user } = useSession();
  // Signed out a moment ago; the guard is about to replace the page.
  if (!user) return <Loading />;
  return (
    <CurrentUser value={user}>
      <AppShell
        brand={productName}
        nav={navigation.map(({ to, label, icon: Icon }) => ({
          key: to,
          label: t(label),
          icon: <Icon aria-hidden />,
          link: <Link to={to} />,
        }))}
        narrow="bar"
        labels={{
          skip: t('shell.skip'),
          nav: t('shell.navigation'),
          openMenu: t('shell.openMenu'),
          closeMenu: t('common.close'),
        }}
        account={<AccountMenu />}
      >
        <Outlet />
      </AppShell>
    </CurrentUser>
  );
}
