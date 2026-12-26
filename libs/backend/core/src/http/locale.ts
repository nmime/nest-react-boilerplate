import type { IncomingHttpHeaders } from 'node:http';
import { type Locale, matchLocale } from '@app/i18n';
import { principalOf } from '../principal';

/** The account's language, else the browser's. */
export const localeOf = (request: { headers: IncomingHttpHeaders }): Locale =>
  principalOf(request)?.locale ?? matchLocale(request.headers['accept-language']);
