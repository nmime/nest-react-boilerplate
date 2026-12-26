import { expect, test } from '@playwright/test';
import { createAccount, signedInAs, title, user } from './support/accounts';
import { findMails, readMail } from './support/mailbox';

test.use({ storageState: signedInAs.owner });

test('a broadcast reaches its audience and finishes', async ({ page, request }) => {
  // The worker paces the mails, and accounts of earlier runs are in the audience too.
  test.setTimeout(120_000);
  const recipient = await createAccount(request, 'Reader', 'ru');
  const subject = `Maintenance ${recipient.displayName}`;

  await page.goto('/admin/broadcasts');
  await page.getByRole('link', { name: 'New broadcast' }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill(subject);
  await page.getByRole('textbox', { name: 'Text' }).fill('We are back at noon.');
  await expect(page.getByRole('checkbox', { name: 'Email' })).toBeChecked();
  await page.getByRole('combobox', { name: 'Audience' }).click();
  await page.getByRole('option', { name: 'Language: Русский' }).click();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(title(page, subject)).toBeVisible();
  await expect(page.getByText('Draft', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await page
    .getByRole('alertdialog', { name: `Send “${subject}”?` })
    .getByRole('button', { name: 'Send now' })
    .click();
  await expect(page.getByText('Sent', { exact: true })).toBeVisible({ timeout: 60_000 });
  // As many delivered as there are in total.
  await expect(page.getByText(/^([1-9][\d,]*) delivered, 0 failed, \1 in total$/)).toBeVisible();

  expect(await readMail(request, recipient.email, subject)).toContain('We are back at noon.');
  expect(await findMails(request, user.email, subject), 'the seeded user reads English').toEqual([]);
});
