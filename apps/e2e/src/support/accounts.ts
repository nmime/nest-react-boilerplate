import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { authApi, type RequestOf } from '@app/contracts';
import { expect, type Page, request, test } from '@playwright/test';
import { linkIn, readMail } from './mailbox';

type Registration = RequestOf<typeof authApi.register>['body'];
type Credentials = Pick<Registration, 'email' | 'password'>;

/** The accounts of the seed command. Tests share them, so nothing may change them or end their sessions. */
export const owner: Credentials = { email: 'admin@example.com', password: 'password1234' };
export const user: Credentials = { email: 'user@example.com', password: 'password1234' };

const stateFile = (name: string) => fileURLToPath(new URL(`../../test-results/.auth/${name}.json`, import.meta.url));
/** Their sessions, saved by `sign-in.setup.ts`. */
export const signedInAs = { owner: stateFile('owner'), user: stateFile('user') };
export const signedOut = { cookies: [], origins: [] };

/** Details nobody has used before, so tests, workers and retries never meet. */
export function newRegistration(displayName: string): Registration {
  const id = randomUUID();
  return {
    displayName: `${displayName} ${id.slice(0, 8)}`,
    email: `e2e-${id}@example.com`,
    password: `password-${id}`,
    locale: 'en',
  };
}

/**
 * Registers and confirms through the API. Confirming signs in and ends the session the client had, so this never uses
 * the cookies of a test. Each call counts towards the 30 mails per hour that one address may ask for.
 */
export async function createAccount(displayName: string, locale: Registration['locale'] = 'en'): Promise<Registration> {
  const account = { ...newRegistration(displayName), locale };
  const visitor = await request.newContext({ baseURL: test.info().project.use.baseURL, storageState: signedOut });
  await expect(await visitor.post(authApi.register.path, { data: account })).toBeOK();
  const subject = locale === 'ru' ? 'Подтвердите адрес почты' : 'Confirm your e-mail address';
  const token = new URL(linkIn(await readMail(visitor, account.email, subject))).searchParams.get('token');
  await expect(await visitor.post(authApi.verifyEmail.path, { data: { token, password: account.password } })).toBeOK();
  await visitor.dispose();
  return account;
}

/** Fills the sign-in form once it is there. Both apps name the fields alike. */
export async function submitSignIn(page: Page, { email, password }: Credentials): Promise<void> {
  // The page before it can have a field for the address too.
  await expect(page.getByRole('heading', { level: 1, name: /sign[ -]in$/i })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

export const title = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });

/** Signs in to the web app and waits for its first page. */
export async function signIn(page: Page, credentials: Credentials): Promise<void> {
  await page.goto('/sign-in');
  await submitSignIn(page, credentials);
  await expect(title(page, 'Notes')).toBeVisible();
}
