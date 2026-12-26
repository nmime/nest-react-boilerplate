import { useI18n, useTheme } from '@app/client';
import { Card, CardContent, Field, Select } from '@app/ui';
import { themePreferences } from '../shell/preferences';

export function AppearanceSettings() {
  const { t } = useI18n();
  const { preference, setPreference } = useTheme();
  return (
    <Card>
      <CardContent className="sm:max-w-md">
        <Field label={t('theme.label')} hint={t('settings.appearance.hint')}>
          <Select
            options={themePreferences.map((value) => ({ value, label: t(`theme.${value}`) }))}
            value={preference}
            onValueChange={setPreference}
          />
        </Field>
      </CardContent>
    </Card>
  );
}
