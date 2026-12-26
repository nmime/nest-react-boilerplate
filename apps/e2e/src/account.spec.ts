import { expect, test } from '@playwright/test';
import { createAccount, newRegistration, signIn, submitSignIn, title } from './support/accounts';
import { linkIn, readMail } from './support/mailbox';

test('a visitor registers, confirms the address, signs in and out', async ({ page, request }) => {
  const account = newRegistration('Ada');
  await page.goto('/register');
  await page.getByLabel('Name', { exact: true }).fill(account.displayName);
  await page.getByLabel('Email', { exact: true }).fill(account.email);
  await page.getByLabel('Password', { exact: true }).fill(account.password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(title(page, 'Check your inbox')).toBeVisible();

  await page.getByRole('link', { name: 'Back to sign in' }).click();
  await submitSignIn(page, account);
  await expect(page.getByRole('alert')).toHaveText(/Confirm your email first/);

  await page.goto(linkIn(await readMail(request, account.email, 'Confirm your e-mail address')));
  await page.getByRole('button', { name: 'Confirm email' }).click();
  await expect(title(page, 'Email confirmed')).toBeVisible();
  await page.getByRole('link', { name: 'Continue' }).click();
  await submitSignIn(page, account);
  await expect(title(page, 'Notes')).toBeVisible();
  await expect(page.getByText('No notes yet')).toBeVisible();

  await page.getByRole('button', { name: 'Account', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(title(page, 'Sign in')).toBeVisible();
  await page.goto('/settings');
  await expect(title(page, 'Sign in')).toBeVisible();
});

test('a forgotten password is replaced through the mail', async ({ page, request }) => {
  const account = await createAccount(request, 'Forgetful');
  await page.goto('/sign-in');
  await page.getByRole('link', { name: 'Forgot password?' }).click();
  await page.getByLabel('Email', { exact: true }).fill(account.email);
  await page.getByRole('button', { name: 'Send link' }).click();
  await expect(title(page, 'Check your inbox')).toBeVisible();

  const { password } = newRegistration('Forgetful');
  await page.goto(linkIn(await readMail(request, account.email, 'Set a new password')));
  await page.getByLabel('New password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(title(page, 'Password changed')).toBeVisible();

  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await submitSignIn(page, account);
  await expect(page.getByRole('alert')).toHaveText('Wrong email or password.');
  await signIn(page, { ...account, password });
});
