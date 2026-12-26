import { defineCatalogs } from '@app/client';

export const catalogs = defineCatalogs({
  en: () => import('./en.json'),
  ru: () => import('./ru.json'),
});

declare module '@app/client' {
  interface Register {
    catalogs: typeof catalogs;
  }
}
