import { locales } from '@app/i18n';
import { z } from 'zod';

export const idSchema = z.uuid();
export const localeSchema = z.enum(locales);

/**
 * The start of every text that comes from outside. PostgreSQL stores neither U+0000 nor half of a surrogate pair, so
 * without this check such a text would be a 500. The browsers of the web apps lack `isWellFormed`.
 */
export const textSchema = () => z.string().refine((text) => !/[\0\p{Cs}]/u.test(text));

/** A server handler returns a Date (or an ISO string); the wire and the clients always see an ISO string. */
export const isoDate = z
  .union([z.date(), z.iso.datetime({ offset: true })])
  .transform((value) => (value instanceof Date ? value.toISOString() : value))
  .pipe(z.iso.datetime({ offset: true }));

/** Trimmed and lower-cased, so an address has exactly one spelling everywhere. */
export const emailSchema = textSchema().trim().toLowerCase().max(254).pipe(z.email());

export const newPasswordSchema = textSchema().min(8).max(128);
export const currentPasswordSchema = textSchema().min(1).max(128);
export const displayNameSchema = textSchema().trim().min(1).max(80);

/** Free text filter of a list; an empty string means "no filter". */
export const searchSchema = textSchema().trim().max(100);

/** Why an administrator did something; stored in the audit log. */
export const reasonSchema = textSchema().trim().min(3).max(500);

/** A path inside the app to return to after sign-in; never another origin. */
export const returnToSchema = textSchema()
  .max(512)
  .regex(/^\/(?![/\\])[^\\\s]*$/, 'Must be a path inside the app');
