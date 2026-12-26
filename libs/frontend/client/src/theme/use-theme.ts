import { useSyncExternalStore } from 'react';
import { store } from '../storage';

export type ThemePreference = 'system' | 'light' | 'dark';

// The attributes that bootTheme writes to <html> are the state, so there is no second copy to keep in step.
function subscribe(listener: () => void): () => void {
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, { attributeFilter: ['data-theme', 'data-theme-preference'] });
  return () => observer.disconnect();
}

function readPreference(): ThemePreference {
  const { themePreference } = document.documentElement.dataset;
  return themePreference === 'light' || themePreference === 'dark' ? themePreference : 'system';
}

const readTheme = () => (document.documentElement.dataset['theme'] === 'dark' ? 'dark' : 'light');

function setPreference(preference: ThemePreference): void {
  store('theme', preference);
  window.dispatchEvent(new CustomEvent('themepreference', { detail: preference }));
}

/** `preference` is what the person chose, `theme` what is on the screen. */
export function useTheme() {
  const preference = useSyncExternalStore(subscribe, readPreference);
  const theme = useSyncExternalStore(subscribe, readTheme);
  return { preference, theme, setPreference };
}
