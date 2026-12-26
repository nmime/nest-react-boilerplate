import { useI18n } from '@app/client';
import { productName } from '@app/contracts';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@app/ui';
import { Outlet } from '@tanstack/react-router';
import { SlidersHorizontal } from 'lucide-react';
import type { ReactNode } from 'react';
import { usePageTitle } from '../shell/page';
import { LanguageItems, ThemeItems, useChangeLocale } from '../shell/preferences';

/** The frame of the pages around signing in: one narrow card, with language and theme in the corner. */
export function AuthLayout(): ReactNode {
  const { t } = useI18n();
  const language = useChangeLocale();
  return (
    <div className="flex min-h-(--app-height) flex-col pt-(--safe-top) pr-(--safe-right) pb-(--safe-bottom) pl-(--safe-left)">
      <header className="flex h-13 items-center justify-between px-4 sm:px-6">
        <span className="font-semibold">{productName}</span>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              pending={language.pending}
              aria-label={t('preferences.label')}
              className="-mr-2.5"
            >
              <SlidersHorizontal aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuLabel>{t('language.label')}</DropdownMenuLabel>
            <LanguageItems onChange={language.change} />
            <DropdownMenuSeparator />
            <DropdownMenuLabel>{t('theme.label')}</DropdownMenuLabel>
            <ThemeItems />
          </DropdownMenuContent>
        </DropdownMenu>
      </header>
      <main className="mx-auto w-full max-w-md flex-1 px-4 pt-4 pb-10 sm:pt-[10vh]">
        <Outlet />
      </main>
    </div>
  );
}

interface AuthCardProps {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  /** Links to the neighbouring pages. */
  footer?: ReactNode;
}

export function AuthCard({ title, description, children, footer }: AuthCardProps) {
  usePageTitle(title);
  return (
    <>
      <Card>
        <CardHeader as="h1" title={title} description={description} />
        <CardContent className="grid gap-4">{children}</CardContent>
      </Card>
      {footer && (
        <div className="mt-4 flex flex-wrap justify-center gap-x-1 text-muted-foreground [&_a]:-my-3 [&_a]:py-3 [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-4">
          {footer}
        </div>
      )}
    </>
  );
}
