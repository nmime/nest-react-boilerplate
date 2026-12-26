import { authApi } from '@app/contracts';
import { expect, test } from '@playwright/test';

/** What Telegram puts into the address, complete but with a signature that no bot has made. */
const launch = new URLSearchParams({
  tgWebAppData: new URLSearchParams({
    user: JSON.stringify({ id: 1000001, first_name: 'Ada', language_code: 'en' }),
    auth_date: String(Math.floor(Date.now() / 1000)),
    signature: 'A'.repeat(86),
    hash: '0'.repeat(64),
  }).toString(),
  tgWebAppVersion: '9.0',
  tgWebAppPlatform: 'ios',
  tgWebAppThemeParams: JSON.stringify({ bg_color: '#17212b', text_color: '#f5f5f5' }),
});

test('a Mini App that cannot sign in says so and offers another try', async ({ page }) => {
  await page.goto(`/#${launch}`);
  const heading = page.getByRole('heading', { level: 1, name: 'Could not sign in with Telegram' });
  const failure = page.getByRole('alert').filter({ has: heading });
  await expect(failure).toBeVisible();
  // This stack has no bot, so the API does not offer the sign-in at all. Its reason is shown as it is.
  await expect(failure).toContainText('Not found.');
  // Not the page for a browser.
  await expect(page.getByLabel('Password')).toHaveCount(0);
  expect(new URL(page.url()).pathname).toBe('/');

  const again = page.waitForRequest((request) => request.url().endsWith(authApi.telegramMiniApp.path));
  await failure.getByRole('button', { name: 'Try again' }).click();
  await again;
  await expect(failure).toBeVisible();
});
