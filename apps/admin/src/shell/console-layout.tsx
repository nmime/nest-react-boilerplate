import { type MessageKey, UnsavedChanges, useI18n, useSession } from '@app/client';
import { type Permission, productName } from '@app/contracts';
import { AppShell } from '@app/ui';
import { Link, Outlet } from '@tanstack/react-router';
import type { LucideIcon } from 'lucide-react';
import { AccountMenu } from './account-menu';
import { NoAccess } from './states';

interface PageRoute {
  readonly fullPath: string;
  readonly options: {
    staticData?: { permission?: Permission; nav?: { label: MessageKey; icon: LucideIcon } };
  };
}

export function ConsoleLayout({ pages }: { pages: readonly PageRoute[] }) {
  const { t } = useI18n();
  const { user, can } = useSession();
  // Signed out: the guards are about to open the sign-in page.
  if (!user) return null;
  if (user.permissions.length === 0) return <NoAccess account={user.email ?? user.displayName} />;

  const nav = pages.flatMap(({ fullPath, options: { staticData = {} } }) => {
    const { nav: entry, permission } = staticData;
    if (!entry || (permission && !can(permission))) return [];
    const link = <Link to={fullPath} activeOptions={{ exact: fullPath === '/', includeSearch: false }} />;
    return [{ key: fullPath, label: t(entry.label), icon: <entry.icon aria-hidden />, link }];
  });
  return (
    // Another account starts with a page of its own instead of the data of the previous one.
    <UnsavedChanges key={user.id}>
      <AppShell
        brand={productName}
        nav={nav}
        narrow="sheet"
        labels={{
          skip: t('shell.skip'),
          nav: t('shell.nav'),
          openMenu: t('shell.openMenu'),
          closeMenu: t('common.close'),
        }}
        account={<AccountMenu user={user} />}
      >
        <Outlet />
      </AppShell>
    </UnsavedChanges>
  );
}
