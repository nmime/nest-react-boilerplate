import { useI18n, useSession } from '@app/client';
import {
  Avatar,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@app/ui';
import { Link } from '@tanstack/react-router';
import { LogOut, Settings } from 'lucide-react';
import { useState } from 'react';
import { useTelegram } from '../telegram/use-telegram';
import { useCurrentUser } from './current-user';
import { LanguageItems, ThemeItems, useChangeLocale } from './preferences';

export function AccountMenu() {
  const { t } = useI18n();
  const { displayName, email } = useCurrentUser();
  const { signOut } = useSession();
  const language = useChangeLocale();
  const telegram = useTelegram();
  const [leaving, setLeaving] = useState(false);

  async function leave() {
    setLeaving(true);
    await signOut();
    setLeaving(false);
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          pending={leaving || language.pending}
          aria-label={t('account.menu')}
          className="-mr-1.5"
        >
          <Avatar name={displayName} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-60">
        <div className="px-2.5 py-1.5">
          <p className="truncate font-medium">{displayName}</p>
          {email && <p className="truncate text-xs text-muted-foreground">{email}</p>}
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/settings">
            <Settings aria-hidden />
            {t('nav.settings')}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{t('theme.label')}</DropdownMenuLabel>
        <ThemeItems />
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{t('language.label')}</DropdownMenuLabel>
        <LanguageItems onChange={language.change} />
        {/* In Telegram the account is the one of Telegram: signing out would sign in again at once. */}
        {!telegram && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => void leave()}>
              <LogOut aria-hidden />
              {t('account.signOut')}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
