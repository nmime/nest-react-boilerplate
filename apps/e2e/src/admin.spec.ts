import { usersApi } from '@app/contracts';
import { expect, test } from '@playwright/test';
import { createAccount, signedInAs, signedOut, signIn, submitSignIn, title } from './support/accounts';

test.describe('as the owner', () => {
  test.use({ storageState: signedInAs.owner });

  test('blocking an account ends its session and is recorded', async ({ page, browser, request }) => {
    const account = await createAccount(request, 'Troublemaker');
    const theirs = await browser.newContext({ storageState: signedOut });
    const app = await theirs.newPage();
    await signIn(app, account);

    await page.goto('/admin/');
    await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Users' }).click();
    await page.getByRole('searchbox', { name: 'Email, name or exact id' }).fill(account.email);
    await page.getByRole('table', { name: 'Users' }).getByRole('link', { name: account.email }).click();
    await expect(title(page, account.displayName)).toBeVisible();

    const reason = `Sends spam from ${account.email}`;
    await page.getByRole('button', { name: 'Block', exact: true }).click();
    const dialog = page.getByRole('alertdialog', { name: `Block ${account.displayName}?` });
    await dialog.getByRole('textbox', { name: 'Reason' }).fill(reason);
    await dialog.getByRole('button', { name: 'Block', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Unblock' })).toBeVisible();
    await expect(page.getByText('None active')).toBeVisible();

    await app.reload();
    await expect(title(app, 'Sign in')).toBeVisible();
    await submitSignIn(app, account);
    await expect(app.getByRole('alert')).toContainText('This account cannot be used.');
    await theirs.close();

    await page.getByRole('link', { name: 'Show all' }).click();
    await expect(title(page, 'Audit log')).toBeVisible();
    const entry = page.getByRole('row').filter({ hasText: reason });
    await expect(entry).toHaveCount(1);
    await expect(entry).toContainText('User blocked');
  });
});

test.describe('as a normal user', () => {
  test.use({ storageState: signedInAs.user });

  test('the console stays closed', async ({ page }) => {
    await page.goto('/admin/');
    await expect(title(page, 'No access to the admin console')).toBeVisible();
    await expect(page.getByRole('navigation')).toHaveCount(0);
    expect((await page.request.get(usersApi.list.path)).status()).toBe(403);
  });
});
