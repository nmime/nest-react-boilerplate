export const settingsTabs = ['profile', 'password', 'sessions', 'connections', 'appearance'] as const;
export type SettingsTab = (typeof settingsTabs)[number];
