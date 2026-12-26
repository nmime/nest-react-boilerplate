import { useI18n } from '@app/client';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@app/ui';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { Page } from '../shell/page';
import { AppearanceSettings } from './appearance';
import { ConnectionSettings } from './connections';
import { PasswordSettings } from './password';
import { ProfileSettings } from './profile';
import { SessionSettings } from './sessions';
import { type SettingsTab, settingsTabs } from './tabs';

const route = getRouteApi('/account/settings');

// On a phone a link to one of the last tabs would otherwise open with that tab out of sight.
const reveal = (tab: HTMLElement | null) => tab?.scrollIntoView({ block: 'nearest', inline: 'nearest' });

export function SettingsPage() {
  const { t } = useI18n();
  const { tab = 'profile', error } = route.useSearch();
  const navigate = useNavigate();
  const panels: Record<SettingsTab, ReactNode> = {
    profile: <ProfileSettings />,
    password: <PasswordSettings />,
    sessions: <SessionSettings />,
    connections: <ConnectionSettings error={error} />,
    appearance: <AppearanceSettings />,
  };
  const open = (value: string) =>
    void navigate({ to: '/settings', search: { tab: settingsTabs.find((name) => name === value) }, replace: true });
  return (
    <Page title={t('nav.settings')}>
      <Tabs value={tab} onValueChange={open} className="max-w-3xl">
        <TabsList aria-label={t('nav.settings')}>
          {settingsTabs.map((name) => (
            <TabsTrigger key={name} value={name} ref={name === tab ? reveal : undefined}>
              {t(`settings.${name}.title`)}
            </TabsTrigger>
          ))}
        </TabsList>
        {settingsTabs.map((name) => (
          <TabsContent key={name} value={name}>
            {panels[name]}
          </TabsContent>
        ))}
      </Tabs>
    </Page>
  );
}
