import { expect, test } from '@playwright/test';
import { createAccount, signIn, title } from './support/accounts';

const firefox = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0';

test('the language belongs to the account and the theme to the device', async ({ page, request }) => {
  await signIn(page, await createAccount(request, 'Polyglot'));
  const html = page.locator('html');

  await page.goto('/settings');
  await page.getByRole('combobox', { name: 'Language' }).click();
  await page.getByRole('option', { name: 'Русский' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(title(page, 'Настройки')).toBeVisible();
  await page.reload();
  await expect(title(page, 'Настройки')).toBeVisible();
  await expect(html).toHaveAttribute('lang', 'ru');

  await page.getByRole('combobox', { name: 'Язык' }).click();
  await page.getByRole('option', { name: 'English' }).click();
  await page.getByRole('button', { name: 'Сохранить' }).click();
  await expect(title(page, 'Settings')).toBeVisible();

  await page.getByRole('tab', { name: 'Appearance' }).click();
  await expect(html).toHaveAttribute('data-theme', 'light');
  await page.getByRole('combobox', { name: 'Theme' }).click();
  await page.getByRole('option', { name: 'Dark' }).click();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.getByRole('combobox', { name: 'Theme' })).toHaveText('Dark');
  await expect(html).toHaveAttribute('data-theme', 'dark');
});

test('another session is listed and can be ended', async ({ page, browser, request }) => {
  const account = await createAccount(request, 'Traveller');
  const elsewhere = await browser.newContext({ userAgent: firefox });
  const other = await elsewhere.newPage();
  await signIn(other, account);
  await signIn(page, account);

  await page.goto('/settings?tab=sessions');
  await expect(page.getByRole('listitem').filter({ hasText: 'This device' })).toHaveCount(1);
  await page.getByRole('button', { name: 'Sign out Firefox, Windows' }).click();
  await expect(page.getByText('Firefox, Windows')).toBeHidden();

  await other.reload();
  await expect(title(other, 'Sign in')).toBeVisible();
  await page.reload();
  await expect(page.getByText('This device')).toBeVisible();
  await elsewhere.close();
});
