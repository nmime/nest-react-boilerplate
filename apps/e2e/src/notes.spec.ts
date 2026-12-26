import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { signedInAs, title } from './support/accounts';

test.use({ storageState: signedInAs.user });

const noteLink = (page: Page, name: string) => page.getByRole('table', { name: 'Notes' }).getByRole('link', { name });

test('a note is created, found, edited and deleted', async ({ page }) => {
  const id = randomUUID().slice(0, 8);
  const draft = `Draft ${id}`;
  const final = `Final ${id}`;

  await page.goto('/notes');
  await page.getByRole('link', { name: 'New note' }).click();
  await page.getByLabel('Title', { exact: true }).fill(draft);
  await page.getByLabel('Text', { exact: true }).fill('First line\nSecond line');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Note created')).toBeVisible();
  await expect(title(page, 'Edit note')).toBeVisible();
  const address = page.url();

  await page.goto('/notes');
  await page.getByRole('searchbox', { name: 'Search notes' }).fill(id);
  await expect(page).toHaveURL(`/notes?search=${id}`);
  await expect(noteLink(page, draft)).toBeVisible();
  await expect(page.getByRole('rowheader')).toHaveCount(1);

  await noteLink(page, draft).click();
  await expect(page).toHaveURL(address);
  await page.getByLabel('Title', { exact: true }).fill(final);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Note saved')).toBeVisible();
  await expect(page.getByText('Not saved yet')).toBeHidden();
  await page.reload();
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue(final);
  await expect(page.getByLabel('Text', { exact: true })).toHaveValue('First line\nSecond line');

  // The search is a link that can be shared.
  await page.goto(`/notes?search=${id}`);
  await expect(page.getByRole('searchbox', { name: 'Search notes' })).toHaveValue(id);
  await expect(noteLink(page, final)).toBeVisible();
  await page.getByRole('button', { name: `Delete “${final}”` }).click();
  await page.getByRole('alertdialog', { name: 'Delete this note?' }).getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('No notes match')).toBeVisible();
  await page.goto(address);
  await expect(page.getByText(/This does not exist, or it has been deleted/)).toBeVisible();
});
