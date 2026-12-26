import { expect, test } from '@playwright/test';
import { owner, signedInAs, signIn, submitSignIn, title, user } from './support/accounts';

test('the owner signs in to the console', async ({ page }) => {
  await page.goto('/admin/users');
  await expect(title(page, 'Admin sign-in')).toBeVisible();
  await submitSignIn(page, owner);
  // The page that was asked for, not the start page.
  await expect(title(page, 'Users')).toBeVisible();
  await page.context().storageState({ path: signedInAs.owner });
});

test('the user signs in to the app', async ({ page }) => {
  await signIn(page, user);
  await page.context().storageState({ path: signedInAs.user });
});
